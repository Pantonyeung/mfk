package com.morefunos.smt.storekernel.business;

import com.morefunos.smt.storekernel.StoreKernelContract;
import com.morefunos.smt.storekernel.StoreKernelTransactionCoordinator;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.function.LongSupplier;

/**
 * Canonical Store Kernel runtime capacity authority.
 *
 * Admin owns eligibility/policy only. Runtime enabled state, opening quantity,
 * remaining quantity, deductions, restores and manual adjustments live only in
 * the existing Store Kernel aggregate table.
 */
public final class FormalRuntimeCapacityAuthority implements FormalBusinessCommandRouter.Handler {
    public static final String AGGREGATE_TYPE = "RUNTIME_CAPACITY";
    public static final String SCHEMA = "mfp.runtime-capacity.v1";
    public static final String READ_SCHEMA = "mfp.runtime-capacity.read.v1";

    private static final String COMMAND_SET = "CAPACITY_RUNTIME_SET";
    private static final String COMMAND_CORRECT = "CAPACITY_POOL_CORRECT";
    private static final String COMMAND_OVERRIDE = "CAPACITY_OVERRIDE_CREATE";

    private final StoreKernelTransactionCoordinator coordinator;
    private final LongSupplier clock;

    public FormalRuntimeCapacityAuthority(
        StoreKernelTransactionCoordinator coordinator,
        LongSupplier clock
    ) {
        if (coordinator == null || clock == null) {
            throw new IllegalArgumentException("MFP_RUNTIME_CAPACITY_DEPENDENCY_REQUIRED");
        }
        this.coordinator = coordinator;
        this.clock = clock;
    }

    public record PoolView(
        String poolId,
        String name,
        String businessDayId,
        String businessDate,
        String resetAt,
        long revision,
        long initialQuantity,
        long usedQuantity,
        long remainingQuantity,
        List<String> boundProductIds,
        List<ProductQuantity> consumptionByProduct,
        long thirdPartyThreshold,
        long ownPlatformThreshold,
        boolean thirdPartyAccepting,
        boolean ownPlatformAccepting,
        List<String> stoppedChannels,
        long overrideRemaining,
        List<AuditView> audit
    ) {
        public PoolView {
            boundProductIds = List.copyOf(boundProductIds);
            consumptionByProduct = List.copyOf(consumptionByProduct);
            stoppedChannels = List.copyOf(stoppedChannels);
            audit = List.copyOf(audit);
        }
    }

    public record ProductQuantity(String productId, long quantity) { }

    public record AuditView(
        String auditId,
        String type,
        String actorId,
        String occurredAt,
        long quantity,
        String scope
    ) { }

    public record ReadModel(
        String storeId,
        String businessDayId,
        String businessDate,
        String resetAt,
        long revision,
        boolean initialized,
        List<PoolView> pools
    ) {
        public ReadModel {
            pools = List.copyOf(pools);
        }
    }

    static final class AdmissionPlan {
        final JSONObject mutation;
        final List<StoreKernelContract.AggregateReadDependency> dependencies;
        final JSONObject orderEvidence;
        final long validUntilEpochMs;

        AdmissionPlan(
            JSONObject mutation,
            List<StoreKernelContract.AggregateReadDependency> dependencies,
            JSONObject orderEvidence,
            long validUntilEpochMs
        ) {
            this.mutation = mutation;
            this.dependencies = List.copyOf(dependencies);
            this.orderEvidence = orderEvidence == null ? null : new JSONObject(orderEvidence.toString());
            this.validUntilEpochMs = validUntilEpochMs;
        }
    }

    static final class RestorePlan {
        final JSONObject mutation;
        final StoreKernelContract.AggregateReadDependency dependency;

        RestorePlan(JSONObject mutation, StoreKernelContract.AggregateReadDependency dependency) {
            this.mutation = mutation;
            this.dependency = dependency;
        }
    }

    private record Day(String id, String date, String resetAt, long validUntilEpochMs) { }

    private record PoolPolicy(
        String id,
        String name,
        List<String> productIds,
        long ownPlatformThreshold,
        long thirdPartyThreshold
    ) {
        PoolPolicy {
            productIds = List.copyOf(productIds);
        }
    }

    private record Eligibility(
        long adminRevision,
        String adminStateHash,
        String fingerprint,
        Day day,
        List<PoolPolicy> pools
    ) {
        Eligibility {
            pools = List.copyOf(pools);
        }

        StoreKernelContract.AggregateReadDependency dependency(String storeId) {
            return new StoreKernelContract.AggregateReadDependency(
                FormalAdminConfigProducer.AGGREGATE_TYPE,
                storeId,
                adminRevision
            );
        }
    }

    private record Loaded(
        Eligibility eligibility,
        StoreKernelTransactionCoordinator.AggregateSnapshotItem capacity,
        JSONObject state,
        boolean fresh
    ) {
        long revision() {
            return capacity.found ? capacity.revision : 0L;
        }
    }

    @Override
    public CompletableFuture<FormalBusinessCommandRouter.Outcome> prepare(
        FormalBusinessCommandContract.CommandEnvelope command
    ) {
        if (command == null) return failed("MFP_RUNTIME_CAPACITY_COMMAND_REQUIRED");
        if (!Set.of(COMMAND_SET, COMMAND_CORRECT, COMMAND_OVERRIDE).contains(command.commandType)) {
            return CompletableFuture.completedFuture(
                FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_COMMAND_INVALID")
            );
        }
        return load(command.storeId).thenApply(loaded -> {
            try {
                if (COMMAND_SET.equals(command.commandType)) return setRuntime(command, loaded);
                if (!loaded.capacity.found) {
                    return FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_UNINITIALIZED");
                }
                if (!loaded.fresh) {
                    return FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_STALE");
                }
                if (COMMAND_CORRECT.equals(command.commandType)) return correct(command, loaded);
                return override(command, loaded);
            } catch (JSONException error) {
                throw failure("MFP_RUNTIME_CAPACITY_ENCODING_FAILED", error);
            } catch (IllegalArgumentException error) {
                return FormalBusinessCommandRouter.Outcome.rejected(stable(error, "MFP_RUNTIME_CAPACITY_REJECTED"));
            } catch (RuntimeException error) {
                throw error;
            }
        });
    }

    public CompletableFuture<ReadModel> readModel(String storeId) {
        return load(storeId).thenApply(loaded -> {
            if (loaded.capacity.found && !loaded.fresh) {
                throw failure("MFP_RUNTIME_CAPACITY_STALE");
            }
            if (!loaded.capacity.found) {
                return new ReadModel(
                    storeId,
                    loaded.eligibility.day.id,
                    loaded.eligibility.day.date,
                    loaded.eligibility.day.resetAt,
                    0L,
                    false,
                    List.of()
                );
            }
            return project(loaded);
        });
    }

    AdmissionPlan prepareOwnPlatformAdmission(
        FormalBusinessCommandContract.CommandEnvelope command,
        String orderId,
        String normalizedIntentJson
    ) {
        try {
        final Loaded loaded = join(load(command.storeId));
        if (!loaded.capacity.found) {
            final Map<String, Long> demand = demand(normalizedIntentJson);
            if (touchesEligible(demand, loaded.eligibility.pools)) {
                throw failure("MFP_RUNTIME_CAPACITY_UNINITIALIZED");
            }
            return new AdmissionPlan(
                null,
                List.of(loaded.eligibility.dependency(command.storeId)),
                null,
                loaded.eligibility.day.validUntilEpochMs
            );
        }
        if (!loaded.fresh) throw failure("MFP_RUNTIME_CAPACITY_STALE");

        final Map<String, Long> demand = demand(normalizedIntentJson);
        final JSONObject next = new JSONObject(loaded.state.toString());
        final JSONArray pools = requiredArray(next, "pools", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
        final Map<String, PoolPolicy> policyById = policies(loaded.eligibility.pools);
        final Map<String, JSONObject> stateById = poolObjects(pools);
        boolean changed = false;
        final JSONArray orderDeductions = new JSONArray();

        for (PoolPolicy policy : loaded.eligibility.pools) {
            final Map<String, Long> matchedProducts = matchedDemand(demand, policy.productIds);
            final long quantity = sum(matchedProducts.values());
            if (quantity == 0) continue;
            final JSONObject pool = stateById.get(policy.id);
            if (pool == null) throw failure("MFP_RUNTIME_CAPACITY_UNINITIALIZED");
            if (!pool.optBoolean("enabled", false)) continue;

            final long remaining = safeWhole(pool.opt("remainingQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final long threshold = safeWhole(pool.opt("ownPlatformThreshold"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            if (remaining <= threshold) throw failure("MFP_CUSTOMER_CHANNEL_STOPPED");
            if (quantity > remaining) throw failure("MFP_RUNTIME_CAPACITY_EXHAUSTED");

            final long used = safeWhole(pool.opt("usedQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            pool.put("remainingQuantity", remaining - quantity);
            pool.put("usedQuantity", safeAdd(used, quantity));
            applyConsumption(pool, matchedProducts, true);
            final JSONObject deduction = new JSONObject()
                .put("orderId", orderId)
                .put("admissionId", command.submissionId)
                .put("quantity", quantity)
                .put("restored", false)
                .put("products", productArray(matchedProducts));
            requiredArray(pool, "orderDeductions", "MFP_RUNTIME_CAPACITY_STATE_INVALID").put(deduction);
            appendAudit(pool, "DEDUCT", command.staffSessionRef, command.createdAt, quantity, "ORDER:" + orderId);
            orderDeductions.put(new JSONObject()
                .put("poolId", policy.id)
                .put("quantity", quantity)
                .put("products", productArray(matchedProducts)));
            changed = true;
        }

        final List<StoreKernelContract.AggregateReadDependency> dependencies = List.of(
            loaded.eligibility.dependency(command.storeId),
            new StoreKernelContract.AggregateReadDependency(
                AGGREGATE_TYPE,
                loaded.eligibility.day.id,
                loaded.capacity.revision
            )
        );
        if (!changed) {
            return new AdmissionPlan(
                null,
                dependencies,
                null,
                loaded.eligibility.day.validUntilEpochMs
            );
        }

        final long nextRevision = safeNext(loaded.capacity.revision);
        next.put("revision", nextRevision).put("updatedAt", command.createdAt);
        final JSONObject evidence = new JSONObject()
            .put("aggregateType", AGGREGATE_TYPE)
            .put("aggregateId", loaded.eligibility.day.id)
            .put("businessDayId", loaded.eligibility.day.id)
            .put("sourceRevision", loaded.capacity.revision)
            .put("committedRevision", nextRevision)
            .put("deductions", orderDeductions);
        return new AdmissionPlan(
            mutation(loaded.eligibility.day.id, loaded.capacity.revision, next),
            dependencies,
            evidence,
            loaded.eligibility.day.validUntilEpochMs
        );
        } catch (JSONException error) {
            throw failure("MFP_RUNTIME_CAPACITY_ADMISSION_ENCODING_FAILED", error);
        }
    }

    RestorePlan prepareCancellationRestore(
        String storeId,
        String orderId,
        String actorId,
        String occurredAt,
        StoreKernelTransactionCoordinator.AggregateSnapshotItem item
    ) {
        try {
        if (item == null || !item.found || !AGGREGATE_TYPE.equals(item.aggregateType)) {
            throw failure("MFP_RUNTIME_CAPACITY_RESTORE_SOURCE_MISSING");
        }
        final JSONObject state = parseState(storeId, item, null, false);
        final JSONArray pools = requiredArray(state, "pools", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
        boolean restoredAny = false;
        for (int i = 0; i < pools.length(); i++) {
            final JSONObject pool = pools.optJSONObject(i);
            if (pool == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final JSONArray deductions = requiredArray(pool, "orderDeductions", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            for (int d = 0; d < deductions.length(); d++) {
                final JSONObject deduction = deductions.optJSONObject(d);
                if (deduction == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
                if (!orderId.equals(requiredText(deduction.opt("orderId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"))) continue;
                if (deduction.optBoolean("restored", false)) continue;

                final long quantity = safeWhole(deduction.opt("quantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
                final long remaining = safeWhole(pool.opt("remainingQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
                final long used = safeWhole(pool.opt("usedQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
                if (quantity > used) throw failure("MFP_RUNTIME_CAPACITY_RESTORE_UNDERFLOW");
                pool.put("remainingQuantity", safeAdd(remaining, quantity));
                pool.put("usedQuantity", used - quantity);
                applyConsumption(pool, productMap(deduction.optJSONArray("products")), false);
                deduction.put("restored", true).put("restoredAt", occurredAt);
                appendAudit(pool, "RESTORE", actorId, occurredAt, quantity, "ORDER:" + orderId);
                restoredAny = true;
            }
        }
        if (!restoredAny) return new RestorePlan(null,
            new StoreKernelContract.AggregateReadDependency(AGGREGATE_TYPE, item.aggregateId, item.revision));

        final long nextRevision = safeNext(item.revision);
        state.put("revision", nextRevision).put("updatedAt", occurredAt);
        return new RestorePlan(
            mutation(item.aggregateId, item.revision, state),
            new StoreKernelContract.AggregateReadDependency(AGGREGATE_TYPE, item.aggregateId, item.revision)
        );
        } catch (JSONException error) {
            throw failure("MFP_RUNTIME_CAPACITY_RESTORE_ENCODING_FAILED", error);
        }
    }

    private FormalBusinessCommandRouter.Outcome setRuntime(
        FormalBusinessCommandContract.CommandEnvelope command,
        Loaded loaded
    ) throws JSONException {
        final String poolId = requiredText(command.payload.opt("poolId"), "MFP_CAPACITY_POOL_ID_REQUIRED");
        final PoolPolicy policy = policies(loaded.eligibility.pools).get(poolId);
        if (policy == null) return FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_NOT_ELIGIBLE");
        final boolean enabled = requiredBoolean(command.payload.opt("enabled"), "MFP_RUNTIME_CAPACITY_ENABLED_REQUIRED");
        final long initial = safeWhole(command.payload.opt("initialQuantity"), "MFP_CAPACITY_QUANTITY_INVALID");
        assertExpectedRevision(command.expectedRevision, loaded.revision());

        final JSONObject next = loaded.capacity.found
            ? new JSONObject(loaded.state.toString())
            : emptyState(command.storeId, loaded.eligibility, command.createdAt);
        next.put("eligibilityFingerprint", loaded.eligibility.fingerprint)
            .put("adminSourceRevision", loaded.eligibility.adminRevision)
            .put("businessDayId", loaded.eligibility.day.id)
            .put("businessDate", loaded.eligibility.day.date)
            .put("resetAt", loaded.eligibility.day.resetAt);

        final JSONArray reconciled = reconcile(next.optJSONArray("pools"), loaded.eligibility.pools);
        next.put("pools", reconciled);
        final Map<String, JSONObject> byId = poolObjects(reconciled);
        JSONObject pool = byId.get(poolId);
        if (pool == null) {
            pool = newPool(policy, enabled, initial);
            reconciled.put(pool);
            appendAudit(pool, enabled ? "ENABLE" : "DISABLE", command.staffSessionRef, command.createdAt, initial, "RUNTIME_SET");
        } else {
            final JSONArray deductions = requiredArray(pool, "orderDeductions", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final long oldInitial = safeWhole(pool.opt("initialQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            if (oldInitial != initial && deductions.length() > 0) {
                return FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_INITIAL_LOCKED");
            }
            if (oldInitial != initial) {
                pool.put("initialQuantity", initial)
                    .put("remainingQuantity", initial)
                    .put("usedQuantity", 0)
                    .put("overrideRemaining", 0)
                    .put("consumptionByProduct", new JSONArray());
            }
            pool.put("name", policy.name)
                .put("boundProductIds", strings(policy.productIds))
                .put("ownPlatformThreshold", policy.ownPlatformThreshold)
                .put("thirdPartyThreshold", policy.thirdPartyThreshold)
                .put("enabled", enabled);
            appendAudit(pool, enabled ? "ENABLE" : "DISABLE", command.staffSessionRef, command.createdAt, initial, "RUNTIME_SET");
        }

        final long nextRevision = safeNext(loaded.revision());
        next.put("revision", nextRevision).put("updatedAt", command.createdAt);
        return commitOutcome(
            command,
            loaded.eligibility.day.id,
            loaded.revision(),
            next,
            List.of(
                loaded.eligibility.dependency(command.storeId),
                new StoreKernelContract.AggregateReadDependency(
                    AGGREGATE_TYPE,
                    loaded.eligibility.day.id,
                    loaded.revision()
                )
            ),
            nextRevision
        );
    }

    private FormalBusinessCommandRouter.Outcome correct(
        FormalBusinessCommandContract.CommandEnvelope command,
        Loaded loaded
    ) throws JSONException {
        assertExpectedRevision(command.expectedRevision, loaded.capacity.revision);
        final String poolId = requiredText(command.payload.opt("poolId"), "MFP_CAPACITY_POOL_ID_REQUIRED");
        final long target = safeWhole(command.payload.opt("remainingQuantity"), "MFP_CAPACITY_QUANTITY_INVALID");
        final String reason = requiredText(command.payload.opt("reason"), "MFP_CAPACITY_REASON_REQUIRED");
        final JSONObject next = new JSONObject(loaded.state.toString());
        final JSONObject pool = poolObjects(requiredArray(next, "pools", "MFP_RUNTIME_CAPACITY_STATE_INVALID")).get(poolId);
        if (pool == null) return FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_POOL_NOT_INITIALIZED");
        final long before = safeWhole(pool.opt("remainingQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
        pool.put("remainingQuantity", target);
        appendAudit(pool, "MANUAL_CORRECTION", command.staffSessionRef, command.createdAt,
            Math.abs(target - before), reason);
        final long nextRevision = safeNext(loaded.capacity.revision);
        next.put("revision", nextRevision).put("updatedAt", command.createdAt);
        return commitOutcome(command, loaded.capacity.aggregateId, loaded.capacity.revision, next,
            dependencies(command.storeId, loaded), nextRevision);
    }

    private FormalBusinessCommandRouter.Outcome override(
        FormalBusinessCommandContract.CommandEnvelope command,
        Loaded loaded
    ) throws JSONException {
        assertExpectedRevision(command.expectedRevision, loaded.capacity.revision);
        final String poolId = requiredText(command.payload.opt("poolId"), "MFP_CAPACITY_POOL_ID_REQUIRED");
        final long quantity = positive(command.payload.opt("quantity"), "MFP_CAPACITY_OVERRIDE_QUANTITY_INVALID");
        final String reason = requiredText(command.payload.opt("reason"), "MFP_CAPACITY_REASON_REQUIRED");
        final String scope = requiredText(command.payload.opt("scope"), "MFP_CAPACITY_SCOPE_REQUIRED");
        final JSONObject next = new JSONObject(loaded.state.toString());
        final JSONObject pool = poolObjects(requiredArray(next, "pools", "MFP_RUNTIME_CAPACITY_STATE_INVALID")).get(poolId);
        if (pool == null) return FormalBusinessCommandRouter.Outcome.rejected("MFP_RUNTIME_CAPACITY_POOL_NOT_INITIALIZED");
        pool.put("remainingQuantity", safeAdd(safeWhole(pool.opt("remainingQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"), quantity));
        pool.put("overrideRemaining", safeAdd(safeWhole(pool.opt("overrideRemaining"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"), quantity));
        appendAudit(pool, "OVERRIDE", command.staffSessionRef, command.createdAt, quantity, scope + ":" + reason);
        final long nextRevision = safeNext(loaded.capacity.revision);
        next.put("revision", nextRevision).put("updatedAt", command.createdAt);
        return commitOutcome(command, loaded.capacity.aggregateId, loaded.capacity.revision, next,
            dependencies(command.storeId, loaded), nextRevision);
    }

    private FormalBusinessCommandRouter.Outcome commitOutcome(
        FormalBusinessCommandContract.CommandEnvelope command,
        String aggregateId,
        long expectedRevision,
        JSONObject state,
        List<StoreKernelContract.AggregateReadDependency> dependencies,
        long canonicalRevision
    ) {
        try {
            final FormalBusinessCommandContract.Result result = FormalBusinessCommandContract.Result.committed(
                command.submissionId,
                "capacity:" + aggregateId + ":" + canonicalRevision,
                canonicalRevision,
                null
            );
            final JSONObject raw = new JSONObject()
                .put("protocolVersion", StoreKernelContract.PROTOCOL_VERSION)
                .put("type", StoreKernelContract.COMMIT)
                .put("requestId", command.requestId)
                .put("commandId", command.submissionId)
                .put("storeId", command.storeId)
                .put("operationId", FormalBusinessCommandRouter.OPERATION_ID)
                .put("idempotencyKey", command.idempotencyKey)
                .put("requestFingerprint", command.requestFingerprint)
                .put("result", new JSONObject(result.toStoredJson()))
                .put("traceId", "runtime-capacity:" + aggregateId)
                .put("committedAt", command.createdAt)
                .put("mutations", new JSONArray().put(mutation(aggregateId, expectedRevision, state)))
                .put("outbox", new JSONArray());
            return FormalBusinessCommandRouter.Outcome.commit(
                StoreKernelContract.parseCommit(raw).withReadDependencies(dependencies)
            );
        } catch (JSONException error) {
            throw failure("MFP_RUNTIME_CAPACITY_COMMIT_ENCODING_FAILED", error);
        }
    }

    private CompletableFuture<Loaded> load(String storeId) {
        final String acceptedStore = requiredText(storeId, "MFP_RUNTIME_CAPACITY_STORE_ID_INVALID");
        return coordinator.snapshot(snapshot(
            acceptedStore,
            "MFP-CAPACITY-ADMIN-READ",
            List.of(new Key(FormalAdminConfigProducer.AGGREGATE_TYPE, acceptedStore))
        )).thenCompose(first -> {
            if (first.items.size() != 1) return failed("MFP_RUNTIME_CAPACITY_ADMIN_READ_INVALID");
            final StoreKernelTransactionCoordinator.AggregateSnapshotItem admin = first.items.get(0);
            if (!admin.found) return failed("MFP_RUNTIME_CAPACITY_ADMIN_SOURCE_MISSING");
            final Eligibility eligibility = eligibility(acceptedStore, admin);
            return coordinator.snapshot(snapshot(
                acceptedStore,
                "MFP-CAPACITY-PAIR-READ",
                List.of(
                    new Key(FormalAdminConfigProducer.AGGREGATE_TYPE, acceptedStore),
                    new Key(AGGREGATE_TYPE, eligibility.day.id)
                )
            )).thenApply(pair -> {
                if (pair.items.size() != 2) throw failure("MFP_RUNTIME_CAPACITY_SNAPSHOT_INVALID");
                final StoreKernelTransactionCoordinator.AggregateSnapshotItem confirmedAdmin = pair.items.get(0);
                final StoreKernelTransactionCoordinator.AggregateSnapshotItem capacity = pair.items.get(1);
                if (!confirmedAdmin.found
                    || confirmedAdmin.revision != admin.revision
                    || !confirmedAdmin.stateHash.equals(admin.stateHash)) {
                    throw failure("MFP_RUNTIME_CAPACITY_ADMIN_SOURCE_CHANGED");
                }
                if (!AGGREGATE_TYPE.equals(capacity.aggregateType)
                    || !eligibility.day.id.equals(capacity.aggregateId)) {
                    throw failure("MFP_RUNTIME_CAPACITY_SNAPSHOT_INVALID");
                }
                if (!capacity.found) return new Loaded(eligibility, capacity, null, true);
                final JSONObject state = parseState(acceptedStore, capacity, eligibility, false);
                final boolean fresh = eligibility.fingerprint.equals(state.optString("eligibilityFingerprint", ""));
                return new Loaded(eligibility, capacity, state, fresh);
            });
        });
    }

    private ReadModel project(Loaded loaded) {
        final JSONArray source = requiredArray(loaded.state, "pools", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
        final List<PoolView> pools = new ArrayList<>();
        for (int i = 0; i < source.length(); i++) {
            final JSONObject pool = source.optJSONObject(i);
            if (pool == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final boolean enabled = pool.optBoolean("enabled", false);
            final long remaining = safeWhole(pool.opt("remainingQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final long own = safeWhole(pool.opt("ownPlatformThreshold"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final long third = safeWhole(pool.opt("thirdPartyThreshold"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final List<String> stopped = new ArrayList<>();
            if (enabled && remaining <= own) stopped.add("OWN_PLATFORM");
            if (enabled && remaining <= third) stopped.add("THIRD_PARTY");
            final List<AuditView> audit = new ArrayList<>();
            final JSONArray audits = requiredArray(pool, "audit", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            for (int a = 0; a < audits.length(); a++) {
                final JSONObject row = audits.optJSONObject(a);
                if (row == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
                final String type = requiredText(row.opt("type"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
                if (!"MANUAL_CORRECTION".equals(type) && !"OVERRIDE".equals(type)) continue;
                audit.add(new AuditView(
                    requiredText(row.opt("auditId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                    type,
                    requiredText(row.opt("actorId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                    requiredText(row.opt("occurredAt"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                    safeWhole(row.opt("quantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                    requiredText(row.opt("scope"), "MFP_RUNTIME_CAPACITY_STATE_INVALID")
                ));
            }
            pools.add(new PoolView(
                requiredText(pool.opt("poolId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                requiredText(pool.opt("name"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                loaded.eligibility.day.id,
                loaded.eligibility.day.date,
                loaded.eligibility.day.resetAt,
                loaded.capacity.revision,
                safeWhole(pool.opt("initialQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                safeWhole(pool.opt("usedQuantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                remaining,
                stringList(pool.optJSONArray("boundProductIds"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                productList(pool.optJSONArray("consumptionByProduct")),
                third,
                own,
                !enabled || remaining > third,
                !enabled || remaining > own,
                stopped,
                safeWhole(pool.opt("overrideRemaining"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
                audit
            ));
        }
        return new ReadModel(
            requiredText(loaded.state.opt("storeId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID"),
            loaded.eligibility.day.id,
            loaded.eligibility.day.date,
            loaded.eligibility.day.resetAt,
            loaded.capacity.revision,
            true,
            pools
        );
    }

    public static JSONObject toJson(ReadModel model) {
        try {
            final JSONArray pools = new JSONArray();
            for (PoolView pool : model.pools) {
                final JSONArray consumption = new JSONArray();
                for (ProductQuantity row : pool.consumptionByProduct) {
                    consumption.put(new JSONObject().put("productId", row.productId).put("quantity", row.quantity));
                }
                final JSONArray audit = new JSONArray();
                for (AuditView row : pool.audit) {
                    audit.put(new JSONObject()
                        .put("auditId", row.auditId)
                        .put("type", row.type)
                        .put("actorId", row.actorId)
                        .put("occurredAt", row.occurredAt)
                        .put("quantity", row.quantity)
                        .put("scope", row.scope));
                }
                pools.put(new JSONObject()
                    .put("poolId", pool.poolId)
                    .put("name", pool.name)
                    .put("businessDayId", pool.businessDayId)
                    .put("businessDate", pool.businessDate)
                    .put("resetAt", pool.resetAt)
                    .put("revision", pool.revision)
                    .put("initialQuantity", pool.initialQuantity)
                    .put("usedQuantity", pool.usedQuantity)
                    .put("remainingQuantity", pool.remainingQuantity)
                    .put("boundProductIds", strings(pool.boundProductIds))
                    .put("consumptionByProduct", consumption)
                    .put("thirdPartyThreshold", pool.thirdPartyThreshold)
                    .put("ownPlatformThreshold", pool.ownPlatformThreshold)
                    .put("thirdPartyAccepting", pool.thirdPartyAccepting)
                    .put("ownPlatformAccepting", pool.ownPlatformAccepting)
                    .put("stoppedChannels", strings(pool.stoppedChannels))
                    .put("overrideRemaining", pool.overrideRemaining)
                    .put("audit", audit));
            }
            return new JSONObject()
                .put("schema", READ_SCHEMA)
                .put("storeId", model.storeId)
                .put("businessDayId", model.businessDayId)
                .put("businessDate", model.businessDate)
                .put("resetAt", model.resetAt)
                .put("revision", model.revision)
                .put("initialized", model.initialized)
                .put("pools", pools);
        } catch (JSONException impossible) {
            throw new IllegalStateException("MFP_RUNTIME_CAPACITY_READ_ENCODING_FAILED", impossible);
        }
    }

    private Eligibility eligibility(
        String storeId,
        StoreKernelTransactionCoordinator.AggregateSnapshotItem admin
    ) {
        try {
            final JSONObject root = new JSONObject(admin.stateJson);
            if (!FormalAdminConfigProducer.SCHEMA.equals(root.optString("schema", null))
                || !storeId.equals(root.optString("storeId", null))) {
                throw failure("MFP_RUNTIME_CAPACITY_ADMIN_SOURCE_INVALID");
            }
            final JSONObject snapshot = root.getJSONObject("snapshot");
            final JSONObject settings = snapshot.optJSONObject("storeSettings");
            final JSONObject businessDay = snapshot.optJSONObject("businessDay");
            if (settings == null || businessDay == null) throw failure("MFP_RUNTIME_CAPACITY_BUSINESS_DAY_UNBOUND");
            final ZoneId zone = ZoneId.of(requiredText(settings.opt("timezone"), "MFP_RUNTIME_CAPACITY_TIMEZONE_INVALID"));
            final LocalTime cutoff = LocalTime.parse(requiredText(businessDay.opt("cutoff"), "MFP_RUNTIME_CAPACITY_CUTOFF_INVALID"));
            final long now = clock.getAsLong();
            if (now < 0) throw failure("MFP_RUNTIME_CAPACITY_CLOCK_INVALID");
            final ZonedDateTime local = Instant.ofEpochMilli(now).atZone(zone);
            final boolean before = local.toLocalTime().isBefore(cutoff);
            final LocalDate date = before ? local.toLocalDate().minusDays(1) : local.toLocalDate();
            final LocalDate resetDate = before ? local.toLocalDate() : local.toLocalDate().plusDays(1);
            final long validUntil = resetDate.atTime(cutoff).atZone(zone).toInstant().toEpochMilli();
            if (validUntil <= now) throw failure("MFP_RUNTIME_CAPACITY_CLOCK_INVALID");
            final Day day = new Day(
                "BUSINESS-DAY-" + date,
                date.toString(),
                resetDate.atTime(cutoff).atZone(zone).toInstant().toString(),
                validUntil
            );

            final List<PoolPolicy> pools = new ArrayList<>();
            final JSONObject capacity = snapshot.optJSONObject("capacity");
            if (capacity != null) {
                final JSONArray rawPools = capacity.optJSONArray("pools");
                if (rawPools == null) throw failure("MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID");
                final Set<String> ids = new HashSet<>();
                for (int i = 0; i < rawPools.length(); i++) {
                    final JSONObject pool = rawPools.optJSONObject(i);
                    if (pool == null) throw failure("MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID");
                    if (!pool.optBoolean("active", false)) continue;
                    final String id = requiredText(pool.opt("id"), "MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID");
                    if (!ids.add(id)) throw failure("MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID");
                    final List<String> productIds = stringList(pool.optJSONArray("productIds"), "MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID");
                    if (productIds.isEmpty()) throw failure("MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID");
                    pools.add(new PoolPolicy(
                        id,
                        requiredText(pool.opt("name"), "MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID"),
                        productIds,
                        safeWhole(pool.opt("firstPartyStopAt"), "MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID"),
                        safeWhole(pool.opt("thirdPartyStopAt"), "MFP_RUNTIME_CAPACITY_ADMIN_ELIGIBILITY_INVALID")
                    ));
                }
            }
            pools.sort(Comparator.comparing(PoolPolicy::id));
            final String fingerprint = fingerprint(pools);
            return new Eligibility(admin.revision, admin.stateHash, fingerprint, day, pools);
        } catch (JSONException error) {
            throw failure("MFP_RUNTIME_CAPACITY_ADMIN_SOURCE_INVALID", error);
        }
    }

    private static JSONObject parseState(
        String storeId,
        StoreKernelTransactionCoordinator.AggregateSnapshotItem item,
        Eligibility eligibility,
        boolean requireFresh
    ) {
        try {
            final JSONObject state = new JSONObject(item.stateJson);
            if (!SCHEMA.equals(state.optString("schema", null))
                || !storeId.equals(state.optString("storeId", null))
                || item.revision != safeWhole(state.opt("revision"), "MFP_RUNTIME_CAPACITY_STATE_INVALID")
                || !item.aggregateId.equals(state.optString("businessDayId", ""))) {
                throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            }
            requiredText(state.opt("businessDate"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            requiredText(state.opt("resetAt"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            requiredArray(state, "pools", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            if (eligibility != null) {
                if (!eligibility.day.id.equals(state.optString("businessDayId", ""))
                    || !eligibility.day.date.equals(state.optString("businessDate", ""))) {
                    throw failure("MFP_RUNTIME_CAPACITY_BUSINESS_DAY_STALE");
                }
                if (requireFresh && !eligibility.fingerprint.equals(state.optString("eligibilityFingerprint", ""))) {
                    throw failure("MFP_RUNTIME_CAPACITY_STALE");
                }
            }
            return state;
        } catch (JSONException error) {
            throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID", error);
        }
    }

    private static JSONObject emptyState(String storeId, Eligibility eligibility, String at) {
        try {
            return new JSONObject()
                .put("schema", SCHEMA)
                .put("storeId", storeId)
                .put("businessDayId", eligibility.day.id)
                .put("businessDate", eligibility.day.date)
                .put("resetAt", eligibility.day.resetAt)
                .put("revision", 0)
                .put("eligibilityFingerprint", eligibility.fingerprint)
                .put("adminSourceRevision", eligibility.adminRevision)
                .put("createdAt", at)
                .put("updatedAt", at)
                .put("pools", new JSONArray());
        } catch (JSONException impossible) {
            throw new IllegalStateException("MFP_RUNTIME_CAPACITY_STATE_ENCODING_FAILED", impossible);
        }
    }

    private static JSONObject newPool(PoolPolicy policy, boolean enabled, long initial) {
        try {
            return new JSONObject()
                .put("poolId", policy.id)
                .put("name", policy.name)
                .put("enabled", enabled)
                .put("initialQuantity", initial)
                .put("usedQuantity", 0)
                .put("remainingQuantity", initial)
                .put("boundProductIds", strings(policy.productIds))
                .put("ownPlatformThreshold", policy.ownPlatformThreshold)
                .put("thirdPartyThreshold", policy.thirdPartyThreshold)
                .put("overrideRemaining", 0)
                .put("consumptionByProduct", new JSONArray())
                .put("orderDeductions", new JSONArray())
                .put("audit", new JSONArray());
        } catch (JSONException impossible) {
            throw new IllegalStateException("MFP_RUNTIME_CAPACITY_STATE_ENCODING_FAILED", impossible);
        }
    }

    private static JSONArray reconcile(JSONArray raw, List<PoolPolicy> policies) {
        final Map<String, PoolPolicy> policyById = policies(policies);
        final JSONArray next = new JSONArray();
        if (raw == null) return next;
        for (int i = 0; i < raw.length(); i++) {
            final JSONObject pool = raw.optJSONObject(i);
            if (pool == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final String id = requiredText(pool.opt("poolId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final PoolPolicy policy = policyById.get(id);
            if (policy == null) continue;
            try {
                final JSONObject copy = new JSONObject(pool.toString());
                copy.put("name", policy.name)
                    .put("boundProductIds", strings(policy.productIds))
                    .put("ownPlatformThreshold", policy.ownPlatformThreshold)
                    .put("thirdPartyThreshold", policy.thirdPartyThreshold);
                next.put(copy);
            } catch (JSONException impossible) {
                throw new IllegalStateException(impossible);
            }
        }
        return next;
    }

    private static Map<String, Long> demand(String normalizedIntentJson) {
        try {
            final JSONObject intent = new JSONObject(normalizedIntentJson);
            final JSONArray lines = intent.getJSONArray("lines");
            final Map<String, Long> result = new LinkedHashMap<>();
            for (int i = 0; i < lines.length(); i++) {
                final JSONObject line = lines.getJSONObject(i);
                final long quantity = positive(line.opt("quantity"), "MFP_RUNTIME_CAPACITY_INTENT_INVALID");
                final String kind = requiredText(line.opt("kind"), "MFP_RUNTIME_CAPACITY_INTENT_INVALID");
                if ("PRODUCT".equals(kind)) {
                    addDemand(result, requiredText(line.opt("productId"), "MFP_RUNTIME_CAPACITY_INTENT_INVALID"), quantity);
                } else if ("COMBO".equals(kind)) {
                    final JSONArray choices = requiredArray(line, "comboSelections", "MFP_RUNTIME_CAPACITY_INTENT_INVALID");
                    for (int c = 0; c < choices.length(); c++) {
                        final JSONObject choice = choices.getJSONObject(c);
                        if ("PRODUCT".equals(choice.optString("choiceType", ""))) {
                            addDemand(result, requiredText(choice.opt("productId"), "MFP_RUNTIME_CAPACITY_INTENT_INVALID"), quantity);
                        }
                    }
                } else {
                    throw failure("MFP_RUNTIME_CAPACITY_INTENT_INVALID");
                }
            }
            return result;
        } catch (JSONException error) {
            throw failure("MFP_RUNTIME_CAPACITY_INTENT_INVALID", error);
        }
    }

    private static void addDemand(Map<String, Long> demand, String productId, long quantity) {
        demand.put(productId, safeAdd(demand.getOrDefault(productId, 0L), quantity));
    }

    private static boolean touchesEligible(Map<String, Long> demand, List<PoolPolicy> policies) {
        for (PoolPolicy policy : policies) {
            for (String productId : policy.productIds) {
                if (demand.getOrDefault(productId, 0L) > 0) return true;
            }
        }
        return false;
    }

    private static Map<String, Long> matchedDemand(Map<String, Long> demand, List<String> productIds) {
        final Map<String, Long> result = new LinkedHashMap<>();
        for (String productId : productIds) {
            final long quantity = demand.getOrDefault(productId, 0L);
            if (quantity > 0) result.put(productId, quantity);
        }
        return result;
    }

    private static void applyConsumption(JSONObject pool, Map<String, Long> quantities, boolean add) {
        final Map<String, Long> current = productMap(pool.optJSONArray("consumptionByProduct"));
        for (Map.Entry<String, Long> entry : quantities.entrySet()) {
            final long before = current.getOrDefault(entry.getKey(), 0L);
            final long after = add ? safeAdd(before, entry.getValue()) : before - entry.getValue();
            if (after < 0) throw failure("MFP_RUNTIME_CAPACITY_CONSUMPTION_UNDERFLOW");
            if (after == 0) current.remove(entry.getKey()); else current.put(entry.getKey(), after);
        }
        try {
            pool.put("consumptionByProduct", productArray(current));
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static Map<String, Long> productMap(JSONArray rows) {
        final Map<String, Long> result = new LinkedHashMap<>();
        if (rows == null) return result;
        for (int i = 0; i < rows.length(); i++) {
            final JSONObject row = rows.optJSONObject(i);
            if (row == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final String productId = requiredText(row.opt("productId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final long quantity = safeWhole(row.opt("quantity"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            if (result.putIfAbsent(productId, quantity) != null) {
                throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            }
        }
        return result;
    }

    private static List<ProductQuantity> productList(JSONArray rows) {
        final List<ProductQuantity> result = new ArrayList<>();
        for (Map.Entry<String, Long> entry : productMap(rows).entrySet()) {
            result.add(new ProductQuantity(entry.getKey(), entry.getValue()));
        }
        return result;
    }

    private static JSONArray productArray(Map<String, Long> quantities) {
        try {
            final JSONArray result = new JSONArray();
            for (Map.Entry<String, Long> entry : quantities.entrySet()) {
                result.put(new JSONObject().put("productId", entry.getKey()).put("quantity", entry.getValue()));
            }
            return result;
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static void appendAudit(
        JSONObject pool,
        String type,
        String actorId,
        String occurredAt,
        long quantity,
        String scope
    ) {
        try {
            final JSONArray audit = requiredArray(pool, "audit", "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            audit.put(new JSONObject()
                .put("auditId", "CAP-" + type + "-" + sha256(
                    requiredText(pool.opt("poolId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID")
                        + "\n" + actorId + "\n" + occurredAt + "\n" + audit.length()
                ).substring(0, 24))
                .put("type", type)
                .put("actorId", requiredText(actorId, "MFP_RUNTIME_CAPACITY_ACTOR_INVALID"))
                .put("occurredAt", requiredInstant(occurredAt, "MFP_RUNTIME_CAPACITY_TIME_INVALID"))
                .put("quantity", quantity)
                .put("scope", requiredText(scope, "MFP_RUNTIME_CAPACITY_SCOPE_INVALID")));
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static JSONObject mutation(String aggregateId, long expectedRevision, JSONObject state) {
        try {
            return new JSONObject()
                .put("aggregateType", AGGREGATE_TYPE)
                .put("aggregateId", aggregateId)
                .put("expectedRevision", expectedRevision)
                .put("state", state);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static StoreKernelContract.AggregateSnapshotRequest snapshot(
        String storeId,
        String requestId,
        List<Key> keys
    ) {
        try {
            final JSONArray array = new JSONArray();
            for (Key key : keys) array.put(new JSONObject()
                .put("aggregateType", key.type)
                .put("aggregateId", key.id));
            return StoreKernelContract.parseAggregateSnapshot(new JSONObject()
                .put("protocolVersion", StoreKernelContract.PROTOCOL_VERSION)
                .put("type", StoreKernelContract.AGGREGATE_SNAPSHOT)
                .put("requestId", requestId)
                .put("storeId", storeId)
                .put("keys", array));
        } catch (JSONException impossible) {
            throw new IllegalStateException("MFP_RUNTIME_CAPACITY_SNAPSHOT_ENCODING_FAILED", impossible);
        }
    }

    private record Key(String type, String id) { }

    private static List<StoreKernelContract.AggregateReadDependency> dependencies(
        String storeId,
        Loaded loaded
    ) {
        return List.of(
            loaded.eligibility.dependency(storeId),
            new StoreKernelContract.AggregateReadDependency(
                AGGREGATE_TYPE,
                loaded.capacity.aggregateId,
                loaded.capacity.revision
            )
        );
    }

    private static Map<String, PoolPolicy> policies(List<PoolPolicy> values) {
        final Map<String, PoolPolicy> result = new LinkedHashMap<>();
        for (PoolPolicy value : values) result.put(value.id, value);
        return result;
    }

    private static Map<String, JSONObject> poolObjects(JSONArray values) {
        final Map<String, JSONObject> result = new LinkedHashMap<>();
        for (int i = 0; i < values.length(); i++) {
            final JSONObject pool = values.optJSONObject(i);
            if (pool == null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
            final String id = requiredText(pool.opt("poolId"), "MFP_RUNTIME_CAPACITY_STATE_INVALID");
            if (result.putIfAbsent(id, pool) != null) throw failure("MFP_RUNTIME_CAPACITY_STATE_INVALID");
        }
        return result;
    }

    private static JSONArray strings(List<String> values) {
        final JSONArray result = new JSONArray();
        for (String value : values) result.put(value);
        return result;
    }

    private static List<String> stringList(JSONArray values, String code) {
        if (values == null) throw failure(code);
        final List<String> result = new ArrayList<>();
        final Set<String> seen = new LinkedHashSet<>();
        for (int i = 0; i < values.length(); i++) {
            final String value = requiredText(values.opt(i), code);
            if (!seen.add(value)) throw failure(code);
            result.add(value);
        }
        return result;
    }

    private static JSONArray requiredArray(JSONObject value, String key, String code) {
        final JSONArray array = value.optJSONArray(key);
        if (array == null) throw failure(code);
        return array;
    }

    private static boolean requiredBoolean(Object raw, String code) {
        if (!(raw instanceof Boolean)) throw failure(code);
        return (Boolean) raw;
    }

    private static String requiredText(Object raw, String code) {
        if (!(raw instanceof String)) throw failure(code);
        final String value = ((String) raw).trim();
        if (!value.equals(raw) || value.isEmpty() || value.length() > 240) throw failure(code);
        for (int i = 0; i < value.length(); i++) if (Character.isISOControl(value.charAt(i))) throw failure(code);
        return value;
    }

    private static String requiredInstant(String raw, String code) {
        final String value = requiredText(raw, code);
        try {
            Instant.parse(value);
            return value;
        } catch (RuntimeException invalid) {
            throw failure(code, invalid);
        }
    }

    private static long safeWhole(Object raw, String code) {
        if (!(raw instanceof Number)) throw failure(code);
        try {
            final long value = new BigDecimal(raw.toString()).longValueExact();
            if (value < 0 || value > FormalCheckoutRecords.MAX_SAFE_INTEGER) throw new ArithmeticException();
            return value;
        } catch (RuntimeException invalid) {
            throw failure(code, invalid);
        }
    }

    private static long positive(Object raw, String code) {
        final long value = safeWhole(raw, code);
        if (value < 1) throw failure(code);
        return value;
    }

    private static void assertExpectedRevision(Object raw, long actual) {
        final long expected = safeWhole(raw, "MFP_RUNTIME_CAPACITY_EXPECTED_REVISION_INVALID");
        if (expected != actual) throw failure("STORE_KERNEL_AGGREGATE_REVISION_CONFLICT");
    }

    private static long safeAdd(long left, long right) {
        try {
            final long value = Math.addExact(left, right);
            if (value > FormalCheckoutRecords.MAX_SAFE_INTEGER) throw new ArithmeticException();
            return value;
        } catch (ArithmeticException invalid) {
            throw failure("MFP_RUNTIME_CAPACITY_QUANTITY_OVERFLOW", invalid);
        }
    }

    private static long safeNext(long revision) {
        return safeAdd(revision, 1L);
    }

    private static long sum(Iterable<Long> values) {
        long result = 0;
        for (Long value : values) result = safeAdd(result, value == null ? 0 : value);
        return result;
    }

    private static String fingerprint(List<PoolPolicy> pools) {
        final StringBuilder value = new StringBuilder("MFP_RUNTIME_CAPACITY_ELIGIBILITY_V1");
        for (PoolPolicy pool : pools) {
            value.append('\n').append(pool.id).append('|').append(pool.name)
                .append('|').append(pool.ownPlatformThreshold).append('|').append(pool.thirdPartyThreshold);
            final List<String> products = new ArrayList<>(pool.productIds);
            Collections.sort(products);
            for (String product : products) value.append('|').append(product);
        }
        return "sha256:" + sha256(value.toString());
    }

    private static String sha256(String value) {
        try {
            final byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(value.getBytes(StandardCharsets.UTF_8));
            final StringBuilder output = new StringBuilder(64);
            for (byte item : digest) output.append(String.format(java.util.Locale.ROOT, "%02x", item & 0xff));
            return output.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("MFP_RUNTIME_CAPACITY_HASH_UNAVAILABLE", impossible);
        }
    }

    private static String stable(Throwable error, String fallback) {
        Throwable current = error;
        while (current.getCause() != null
            && (current instanceof java.util.concurrent.CompletionException
                || current instanceof java.util.concurrent.ExecutionException)) {
            current = current.getCause();
        }
        final String code = current.getMessage();
        return code != null && code.matches("^[A-Z0-9_:-]{1,160}$") ? code : fallback;
    }

    private static RuntimeException failure(String code) {
        return new IllegalArgumentException(code);
    }

    private static RuntimeException failure(String code, Throwable cause) {
        return new IllegalArgumentException(code, cause);
    }

    private static <T> CompletableFuture<T> failed(String code) {
        final CompletableFuture<T> future = new CompletableFuture<>();
        future.completeExceptionally(failure(code));
        return future;
    }

    private static <T> T join(CompletableFuture<T> future) {
        try {
            return future.join();
        } catch (java.util.concurrent.CompletionException error) {
            final Throwable cause = error.getCause();
            if (cause instanceof RuntimeException) throw (RuntimeException) cause;
            throw error;
        }
    }
}
