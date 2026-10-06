package com.morefunos.smt.storekernel.business;

import com.morefunos.smt.storekernel.StoreKernelContract;
import com.morefunos.smt.storekernel.StoreKernelTransactionCoordinator;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.function.LongSupplier;

/** Cancels one canonical Order and restores its recorded runtime-capacity deduction atomically. */
public final class FormalOrderCancelHandler implements FormalBusinessCommandRouter.Handler {
    private final StoreKernelTransactionCoordinator coordinator;
    private final FormalRuntimeCapacityAuthority capacity;
    private final LongSupplier clock;

    public FormalOrderCancelHandler(
        StoreKernelTransactionCoordinator coordinator,
        FormalRuntimeCapacityAuthority capacity,
        LongSupplier clock
    ) {
        if (coordinator == null || capacity == null || clock == null) {
            throw new IllegalArgumentException("MFP_ORDER_CANCEL_DEPENDENCY_REQUIRED");
        }
        this.coordinator = coordinator;
        this.capacity = capacity;
        this.clock = clock;
    }

    @Override
    public CompletableFuture<FormalBusinessCommandRouter.Outcome> prepare(
        FormalBusinessCommandContract.CommandEnvelope command
    ) {
        if (command == null || !"ORDER_CANCEL".equals(command.commandType)) {
            return CompletableFuture.completedFuture(
                FormalBusinessCommandRouter.Outcome.rejected("MFP_ORDER_CANCEL_COMMAND_INVALID")
            );
        }
        final String orderId;
        final String reason;
        try {
            orderId = text(command.payload.opt("orderId"), "MFP_ORDER_CANCEL_ID_INVALID");
            reason = text(command.payload.opt("reason"), "MFP_ORDER_CANCEL_REASON_REQUIRED");
        } catch (IllegalArgumentException invalid) {
            return CompletableFuture.completedFuture(
                FormalBusinessCommandRouter.Outcome.rejected(invalid.getMessage())
            );
        }
        return coordinator.snapshot(snapshot(
            command.storeId,
            "MFP-ORDER-CANCEL-READ-" + command.submissionId,
            List.of(new Key(FormalCanonicalOrderReadProducer.AGGREGATE_TYPE, orderId))
        )).thenCompose(first -> {
            try {
                if (first.items.size() != 1) throw failure("MFP_ORDER_CANCEL_READ_INVALID");
                final StoreKernelTransactionCoordinator.AggregateSnapshotItem initialOrder = first.items.get(0);
                final JSONObject initialState = validatedOrder(command, orderId, initialOrder);
                final JSONObject capacityRef = initialState.optJSONObject("capacity");
                if (capacityRef == null) {
                    return CompletableFuture.completedFuture(commit(
                        command, orderId, reason, initialOrder, initialState, null
                    ));
                }
                final String capacityAggregateId = text(
                    capacityRef.opt("aggregateId"),
                    "MFP_ORDER_CANCEL_CAPACITY_REFERENCE_INVALID"
                );
                return coordinator.snapshot(snapshot(
                    command.storeId,
                    "MFP-ORDER-CANCEL-PAIR-" + command.submissionId,
                    List.of(
                        new Key(FormalCanonicalOrderReadProducer.AGGREGATE_TYPE, orderId),
                        new Key(FormalRuntimeCapacityAuthority.AGGREGATE_TYPE, capacityAggregateId)
                    )
                )).thenApply(pair -> {
                    if (pair.items.size() != 2) throw failure("MFP_ORDER_CANCEL_READ_INVALID");
                    final StoreKernelTransactionCoordinator.AggregateSnapshotItem order = pair.items.get(0);
                    final StoreKernelTransactionCoordinator.AggregateSnapshotItem capacityItem = pair.items.get(1);
                    if (order.revision != initialOrder.revision
                        || !order.stateHash.equals(initialOrder.stateHash)) {
                        throw failure("STORE_KERNEL_READ_DEPENDENCY_REVISION_CONFLICT");
                    }
                    final JSONObject orderState = validatedOrder(command, orderId, order);
                    final FormalRuntimeCapacityAuthority.RestorePlan restore =
                        capacity.prepareCancellationRestore(
                            command.storeId,
                            orderId,
                            command.staffSessionRef,
                            Instant.ofEpochMilli(now()).toString(),
                            capacityItem
                        );
                    if (restore.mutation == null) {
                        throw failure("MFP_RUNTIME_CAPACITY_RESTORE_ALREADY_APPLIED");
                    }
                    return commit(command, orderId, reason, order, orderState, restore);
                });
            } catch (RuntimeException invalid) {
                return CompletableFuture.completedFuture(
                    FormalBusinessCommandRouter.Outcome.rejected(stable(invalid, "MFP_ORDER_CANCEL_REJECTED"))
                );
            }
        });
    }

    private JSONObject validatedOrder(
        FormalBusinessCommandContract.CommandEnvelope command,
        String orderId,
        StoreKernelTransactionCoordinator.AggregateSnapshotItem item
    ) {
        if (item == null || !item.found
            || !FormalCanonicalOrderReadProducer.AGGREGATE_TYPE.equals(item.aggregateType)
            || !orderId.equals(item.aggregateId)) {
            throw failure("MFP_ORDER_CANCEL_ORDER_NOT_FOUND");
        }
        final FormalCanonicalOrderReadProducer.CanonicalOrder canonical =
            FormalCanonicalOrderReadProducer.parse(command.storeId, orderId, item.revision, item.stateJson);
        final long expected = expectedRevision(command.expectedRevision);
        if (expected != item.revision) throw failure("STORE_KERNEL_AGGREGATE_REVISION_CONFLICT");
        if ("CANCELLED".equals(canonical.lifecycleState())
            || "CANCELLED".equals(canonical.fulfillmentState())) {
            throw failure("MFP_ORDER_ALREADY_CANCELLED");
        }
        try {
            return new JSONObject(item.stateJson);
        } catch (JSONException invalid) {
            throw failure("MFP_ORDER_CANCEL_ORDER_INVALID", invalid);
        }
    }

    private FormalBusinessCommandRouter.Outcome commit(
        FormalBusinessCommandContract.CommandEnvelope command,
        String orderId,
        String reason,
        StoreKernelTransactionCoordinator.AggregateSnapshotItem order,
        JSONObject orderState,
        FormalRuntimeCapacityAuthority.RestorePlan restore
    ) {
        try {
            final long nextOrderRevision = next(order.revision);
            final String cancelledAt = Instant.ofEpochMilli(now()).toString();
            final JSONObject cancelled = new JSONObject(orderState.toString())
                .put("revision", nextOrderRevision)
                .put("lifecycleState", "CANCELLED")
                .put("fulfillmentState", "CANCELLED")
                .put("cancelledAt", cancelledAt)
                .put("cancelReason", reason)
                .put("cancelNoticeIntent", "CANCEL_NOTICE_REQUIRED");

            final JSONArray mutations = new JSONArray()
                .put(new JSONObject()
                    .put("aggregateType", FormalCanonicalOrderReadProducer.AGGREGATE_TYPE)
                    .put("aggregateId", orderId)
                    .put("expectedRevision", order.revision)
                    .put("state", cancelled));
            final List<StoreKernelContract.AggregateReadDependency> dependencies = new ArrayList<>();
            dependencies.add(new StoreKernelContract.AggregateReadDependency(
                FormalCanonicalOrderReadProducer.AGGREGATE_TYPE,
                orderId,
                order.revision
            ));
            if (restore != null) {
                mutations.put(restore.mutation);
                dependencies.add(restore.dependency);
            }

            final FormalBusinessCommandContract.Result result =
                FormalBusinessCommandContract.Result.committed(
                    command.submissionId,
                    "cancel:" + orderId + ":" + nextOrderRevision,
                    nextOrderRevision,
                    orderId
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
                .put("traceId", "formal-order-cancel:" + orderId)
                .put("committedAt", cancelledAt)
                .put("mutations", mutations)
                .put("outbox", new JSONArray());
            return FormalBusinessCommandRouter.Outcome.commit(
                StoreKernelContract.parseCommit(raw).withReadDependencies(dependencies)
            );
        } catch (JSONException invalid) {
            throw failure("MFP_ORDER_CANCEL_COMMIT_ENCODING_FAILED", invalid);
        }
    }

    private long now() {
        final long value = clock.getAsLong();
        if (value < 0) throw failure("MFP_ORDER_CANCEL_CLOCK_INVALID");
        return value;
    }

    private static long expectedRevision(Object raw) {
        if (!(raw instanceof Number)) throw failure("MFP_ORDER_CANCEL_EXPECTED_REVISION_INVALID");
        try {
            final long value = new BigDecimal(raw.toString()).longValueExact();
            if (value < 1) throw new ArithmeticException();
            return value;
        } catch (RuntimeException invalid) {
            throw failure("MFP_ORDER_CANCEL_EXPECTED_REVISION_INVALID", invalid);
        }
    }

    private static long next(long value) {
        try {
            return Math.addExact(value, 1L);
        } catch (ArithmeticException exhausted) {
            throw failure("MFP_ORDER_CANCEL_REVISION_EXHAUSTED", exhausted);
        }
    }

    private static StoreKernelContract.AggregateSnapshotRequest snapshot(
        String storeId,
        String requestId,
        List<Key> keys
    ) {
        try {
            final JSONArray values = new JSONArray();
            for (Key key : keys) {
                values.put(new JSONObject()
                    .put("aggregateType", key.type)
                    .put("aggregateId", key.id));
            }
            return StoreKernelContract.parseAggregateSnapshot(new JSONObject()
                .put("protocolVersion", StoreKernelContract.PROTOCOL_VERSION)
                .put("type", StoreKernelContract.AGGREGATE_SNAPSHOT)
                .put("requestId", requestId)
                .put("storeId", storeId)
                .put("keys", values));
        } catch (JSONException impossible) {
            throw new IllegalStateException("MFP_ORDER_CANCEL_READ_ENCODING_FAILED", impossible);
        }
    }

    private record Key(String type, String id) { }

    private static String text(Object raw, String code) {
        if (!(raw instanceof String)) throw failure(code);
        final String value = ((String) raw).trim();
        if (!value.equals(raw) || value.isEmpty() || value.length() > 240) throw failure(code);
        return value;
    }

    private static String stable(Throwable error, String fallback) {
        Throwable current = error;
        while (current instanceof java.util.concurrent.CompletionException && current.getCause() != null) {
            current = current.getCause();
        }
        final String code = current.getMessage();
        return code != null && code.matches("^[A-Z0-9_:-]{1,160}$") ? code : fallback;
    }

    private static IllegalArgumentException failure(String code) {
        return new IllegalArgumentException(code);
    }

    private static IllegalArgumentException failure(String code, Throwable cause) {
        return new IllegalArgumentException(code, cause);
    }
}
