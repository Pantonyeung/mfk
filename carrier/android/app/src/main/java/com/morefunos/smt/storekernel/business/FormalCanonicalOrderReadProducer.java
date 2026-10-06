package com.morefunos.smt.storekernel.business;

import com.morefunos.smt.storekernel.StoreKernelContract;
import com.morefunos.smt.storekernel.StoreKernelTransactionCoordinator;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

/**
 * Read-only native projection of one canonical Store Kernel Order.
 * It neither enumerates Orders nor owns Dining state or mutations.
 */
public final class FormalCanonicalOrderReadProducer {
    public static final String AGGREGATE_TYPE = "ORDER";
    public static final String SCHEMA = "mfp.canonical-order.v1";

    public record Revision(String text, Long number) {
        public Revision {
            if ((text == null) == (number == null)) throw invalid("MFP_ORDER_READBACK_INVALID");
            if (text != null) requiredText(text);
            if (number != null) safeNonnegative(number);
        }
    }

    public record OptionSelection(String optionSetId, List<String> optionIds) {
        public OptionSelection {
            optionSetId = requiredText(optionSetId);
            optionIds = immutable(optionIds);
        }
    }

    public record ComboSelection(
        String poolId,
        String groupId,
        String subPoolId,
        String choiceId,
        String choiceType,
        String productId,
        List<OptionSelection> optionSelections
    ) {
        public ComboSelection {
            optionSelections = optionSelections == null ? null : immutable(optionSelections);
        }
    }

    public record Item(
        String lineId,
        String productId,
        String name,
        long quantity,
        Long settledQuantity,
        long unitMinor,
        List<String> options,
        String combo,
        String note,
        List<OptionSelection> optionSelections,
        List<ComboSelection> comboSelections
    ) {
        public Item {
            options = options == null ? null : immutable(options);
            optionSelections = optionSelections == null ? null : immutable(optionSelections);
            comboSelections = comboSelections == null ? null : immutable(comboSelections);
        }
    }

    public record Adjustment(
        String adjustmentId,
        String type,
        String status,
        Long amountMinor,
        String tenderId,
        String originalReportId,
        String cashMovementRef,
        String occurredAt
    ) { }

    public record Dining(String waitingId, String tableId, long partySize, String seatedAt) { }
    public record Eta(Revision policyRevision, long minutes, String readyAt) { }

    /** Exact immutable shape consumed by the retained MfpCanonicalOrder contract. */
    public record CanonicalOrder(
        String orderId,
        String submissionId,
        String idempotencyKey,
        String displayNumber,
        String source,
        String externalOrderNumber,
        String customerDisplayName,
        String pickupCode,
        String createdAt,
        long revision,
        String lifecycleState,
        String fulfillmentState,
        String effectiveTenderId,
        List<String> tenderAudit,
        long recognizedAmountMinor,
        long outstandingAmountMinor,
        Long refundableAmountMinor,
        String serviceMode,
        List<Item> items,
        List<Adjustment> adjustments,
        Dining dining,
        Eta eta,
        String modificationState,
        Boolean productionDispatched,
        String cancelNoticeIntent,
        Boolean humanCommunicationRequired,
        Boolean correctionPrintIntent
    ) {
        public CanonicalOrder {
            tenderAudit = tenderAudit == null ? null : immutable(tenderAudit);
            items = immutable(items);
            adjustments = immutable(adjustments);
        }
    }

    private final StoreKernelTransactionCoordinator coordinator;
    private final String storeId;

    public FormalCanonicalOrderReadProducer(
        StoreKernelTransactionCoordinator coordinator,
        String storeId
    ) {
        this.coordinator = Objects.requireNonNull(coordinator, "MFP_ORDER_READ_COORDINATOR_REQUIRED");
        this.storeId = requiredText(storeId);
    }

    /** Returns null only when the canonical Order aggregate does not exist. */
    public CompletableFuture<CanonicalOrder> readOrder(String orderId) {
        final String acceptedOrderId = requiredText(orderId);
        final StoreKernelContract.AggregateSnapshotRequest request;
        try {
            request = StoreKernelContract.parseAggregateSnapshot(new JSONObject()
                .put("protocolVersion", StoreKernelContract.PROTOCOL_VERSION)
                .put("type", StoreKernelContract.AGGREGATE_SNAPSHOT)
                .put("requestId", "MFP-ORDER-READ")
                .put("storeId", storeId)
                .put("keys", new JSONArray().put(new JSONObject()
                    .put("aggregateType", AGGREGATE_TYPE)
                    .put("aggregateId", acceptedOrderId))));
        } catch (JSONException impossible) {
            throw new IllegalStateException("MFP_ORDER_READ_REQUEST_ENCODING_FAILED", impossible);
        } catch (IllegalArgumentException invalid) {
            throw new IllegalArgumentException("MFP_ORDER_READ_IDENTITY_INVALID", invalid);
        }
        return coordinator.snapshot(request).thenApply(result -> {
            if (result.items.size() != 1) throw invalid("MFP_ORDER_READBACK_INVALID");
            final StoreKernelTransactionCoordinator.AggregateSnapshotItem item = result.items.get(0);
            if (!AGGREGATE_TYPE.equals(item.aggregateType)
                || !acceptedOrderId.equals(item.aggregateId)) {
                throw invalid("MFP_ORDER_READBACK_IDENTITY_MISMATCH");
            }
            if (!item.found) return null;
            return parse(storeId, acceptedOrderId, item.revision, item.stateJson);
        });
    }

    /**
     * Enumerates canonical ORDER aggregates from the same Store Kernel table.
     * Ordering is owned by the DAO: updated_at DESC, aggregate_id ASC.
     */
    public CompletableFuture<List<CanonicalOrder>> readOrders(int limit) {
        if (limit < 1 || limit > 200) throw invalid("MFP_ORDER_LIST_LIMIT_INVALID");
        return coordinator.listAggregates(storeId, AGGREGATE_TYPE, limit).thenApply(items -> {
            final List<CanonicalOrder> orders = new ArrayList<>();
            for (StoreKernelTransactionCoordinator.AggregateSnapshotItem item : items) {
                if (!item.found || !AGGREGATE_TYPE.equals(item.aggregateType)) {
                    throw invalid("MFP_ORDER_READBACK_INVALID");
                }
                orders.add(parse(storeId, item.aggregateId, item.revision, item.stateJson));
            }
            return Collections.unmodifiableList(orders);
        });
    }

    public static JSONObject toJson(CanonicalOrder order) throws JSONException {
        final JSONObject value = new JSONObject()
            .put("orderId", order.orderId())
            .put("displayNumber", order.displayNumber())
            .put("source", order.source())
            .put("createdAt", order.createdAt())
            .put("revision", order.revision())
            .put("fulfillmentState", order.fulfillmentState())
            .put("effectiveTenderId", order.effectiveTenderId())
            .put("recognizedAmountMinor", order.recognizedAmountMinor())
            .put("outstandingAmountMinor", order.outstandingAmountMinor())
            .put("serviceMode", order.serviceMode());

        putOptional(value, "submissionId", order.submissionId());
        putOptional(value, "idempotencyKey", order.idempotencyKey());
        putOptional(value, "externalOrderNumber", order.externalOrderNumber());
        putOptional(value, "customerDisplayName", order.customerDisplayName());
        putOptional(value, "pickupCode", order.pickupCode());
        putOptional(value, "lifecycleState", order.lifecycleState());
        putOptional(value, "refundableAmountMinor", order.refundableAmountMinor());
        putOptional(value, "modificationState", order.modificationState());
        putOptional(value, "productionDispatched", order.productionDispatched());
        putOptional(value, "cancelNoticeIntent", order.cancelNoticeIntent());
        putOptional(value, "humanCommunicationRequired", order.humanCommunicationRequired());
        putOptional(value, "correctionPrintIntent", order.correctionPrintIntent());

        if (order.tenderAudit() != null) {
            final JSONArray tenderAudit = new JSONArray();
            for (String tender : order.tenderAudit()) tenderAudit.put(tender);
            value.put("tenderAudit", tenderAudit);
        }

        final JSONArray items = new JSONArray();
        for (Item item : order.items()) {
            final JSONObject row = new JSONObject()
                .put("lineId", item.lineId())
                .put("name", item.name())
                .put("quantity", item.quantity())
                .put("unitMinor", item.unitMinor());
            putOptional(row, "productId", item.productId());
            putOptional(row, "settledQuantity", item.settledQuantity());
            putOptional(row, "combo", item.combo());
            putOptional(row, "note", item.note());
            if (item.options() != null) {
                final JSONArray options = new JSONArray();
                for (String option : item.options()) options.put(option);
                row.put("options", options);
            }
            if (item.optionSelections() != null) {
                final JSONArray selections = new JSONArray();
                for (OptionSelection selection : item.optionSelections()) {
                    selections.put(new JSONObject()
                        .put("optionSetId", selection.optionSetId())
                        .put("optionIds", new JSONArray(selection.optionIds())));
                }
                row.put("optionSelections", selections);
            }
            if (item.comboSelections() != null) {
                final JSONArray selections = new JSONArray();
                for (ComboSelection selection : item.comboSelections()) {
                    final JSONObject encoded = new JSONObject()
                        .put("poolId", selection.poolId())
                        .put("groupId", selection.groupId())
                        .put("subPoolId", selection.subPoolId())
                        .put("choiceId", selection.choiceId())
                        .put("choiceType", selection.choiceType());
                    putOptional(encoded, "productId", selection.productId());
                    if (selection.optionSelections() != null) {
                        final JSONArray childOptions = new JSONArray();
                        for (OptionSelection option : selection.optionSelections()) {
                            childOptions.put(new JSONObject()
                                .put("optionSetId", option.optionSetId())
                                .put("optionIds", new JSONArray(option.optionIds())));
                        }
                        encoded.put("optionSelections", childOptions);
                    }
                    selections.put(encoded);
                }
                row.put("comboSelections", selections);
            }
            items.put(row);
        }
        value.put("items", items);

        final JSONArray adjustments = new JSONArray();
        for (Adjustment adjustment : order.adjustments()) {
            final JSONObject row = new JSONObject()
                .put("adjustmentId", adjustment.adjustmentId())
                .put("type", adjustment.type())
                .put("status", adjustment.status())
                .put("occurredAt", adjustment.occurredAt());
            putOptional(row, "amountMinor", adjustment.amountMinor());
            putOptional(row, "tenderId", adjustment.tenderId());
            putOptional(row, "originalReportId", adjustment.originalReportId());
            putOptional(row, "cashMovementRef", adjustment.cashMovementRef());
            adjustments.put(row);
        }
        value.put("adjustments", adjustments);

        if (order.dining() != null) {
            final JSONObject dining = new JSONObject().put("partySize", order.dining().partySize());
            putOptional(dining, "waitingId", order.dining().waitingId());
            putOptional(dining, "tableId", order.dining().tableId());
            putOptional(dining, "seatedAt", order.dining().seatedAt());
            value.put("dining", dining);
        }
        if (order.eta() != null) {
            final Revision revision = order.eta().policyRevision();
            value.put("eta", new JSONObject()
                .put("policyRevision", revision.text() == null ? revision.number() : revision.text())
                .put("minutes", order.eta().minutes())
                .put("readyAt", order.eta().readyAt()));
        }
        return value;
    }

    private static void putOptional(JSONObject target, String field, Object value) throws JSONException {
        if (value != null) target.put(field, value);
    }

    static CanonicalOrder parse(
        String expectedStoreId,
        String expectedOrderId,
        long kernelRevision,
        String stateJson
    ) {
        safePositive(kernelRevision);
        try {
            final JSONObject state = new JSONObject(stateJson);
            if (!SCHEMA.equals(requiredText(state.opt("schema")))) {
                throw invalid("MFP_ORDER_READBACK_SCHEMA_INVALID");
            }
            if (!requiredText(expectedStoreId).equals(requiredText(state.opt("storeId")))) {
                throw invalid("MFP_ORDER_READBACK_IDENTITY_MISMATCH");
            }
            final String orderId = requiredText(state.opt("orderId"));
            if (!requiredText(expectedOrderId).equals(orderId)) {
                throw invalid("MFP_ORDER_READBACK_IDENTITY_MISMATCH");
            }
            if (exactLong(state.opt("revision"), false) != kernelRevision) {
                throw invalid("MFP_ORDER_READBACK_REVISION_MISMATCH");
            }

            final String lifecycle = optionalText(state, "lifecycleState");
            if (lifecycle != null && !Set.of("ACTIVE", "COMPLETED", "CANCELLED").contains(lifecycle)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final String fulfillment = requiredText(state.opt("fulfillmentState"));
            if (!Set.of("IN_PROGRESS", "READY", "PICKED_UP", "CANCELLED").contains(fulfillment)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final String serviceMode = requiredText(state.opt("serviceMode"));
            if (!Set.of("TAKEAWAY", "DINE_IN").contains(serviceMode)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }

            final JSONObject sourceIdentity = optionalObject(state, "sourceIdentity");
            if (state.has("normalizedIntent") && state.isNull("normalizedIntent")) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final Map<String, PersistedIntentLine> persistedIntent = persistedIntentLines(
                optionalObject(state, "normalizedIntent")
            );
            final List<Item> items = items(requiredArray(state, "items"), persistedIntent);
            if (items.isEmpty()) throw invalid("MFP_ORDER_READBACK_INVALID");

            final String modificationState = optionalText(state, "modificationState");
            if (modificationState != null
                && !Set.of("NONE", "CUSTOMER_CONFIRMATION_REQUIRED", "CONFIRMED", "REJECTED")
                    .contains(modificationState)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final String cancelNoticeIntent = optionalText(state, "cancelNoticeIntent");
            if (cancelNoticeIntent != null
                && !Set.of("NOT_REQUIRED", "CANCEL_NOTICE_REQUIRED").contains(cancelNoticeIntent)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final Boolean correctionPrintIntent = optionalBoolean(state, "correctionPrintIntent");
            if (Boolean.TRUE.equals(correctionPrintIntent)) throw invalid("MFP_ORDER_READBACK_INVALID");

            return new CanonicalOrder(
                orderId,
                optionalText(state, "submissionId"),
                optionalText(state, "idempotencyKey"),
                requiredText(state.opt("displayNumber")),
                requiredText(state.opt("source")),
                aliasedText(state, "externalOrderNumber", sourceIdentity, "externalOrderNo"),
                optionalText(state, "customerDisplayName"),
                aliasedText(state, "pickupCode", sourceIdentity, "pickupCode"),
                instant(state.opt("createdAt")),
                kernelRevision,
                lifecycle,
                fulfillment,
                requiredText(state.opt("effectiveTenderId")),
                optionalStrings(state, "tenderAudit"),
                exactLong(state.opt("recognizedAmountMinor"), false),
                exactLong(state.opt("outstandingAmountMinor"), false),
                optionalLong(state, "refundableAmountMinor", false),
                serviceMode,
                items,
                adjustments(requiredArray(state, "adjustments")),
                dining(optionalObject(state, "dining")),
                eta(optionalObject(state, "eta")),
                modificationState,
                optionalBoolean(state, "productionDispatched"),
                cancelNoticeIntent,
                optionalBoolean(state, "humanCommunicationRequired"),
                correctionPrintIntent
            );
        } catch (JSONException | NullPointerException error) {
            throw invalid("MFP_ORDER_READBACK_INVALID", error);
        }
    }

    private record PersistedIntentLine(
        String kind,
        String productId,
        String comboId,
        String note,
        List<OptionSelection> optionSelections,
        List<ComboSelection> comboSelections
    ) { }

    private static Map<String, PersistedIntentLine> persistedIntentLines(JSONObject intent) throws JSONException {
        if (intent == null) return Collections.emptyMap();
        if (!FormalCheckoutCommitFactory.NORMALIZED_INTENT_SCHEMA.equals(requiredText(intent.opt("schema")))) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        final JSONArray lines = requiredArray(intent, "lines");
        if (lines.length() == 0) throw invalid("MFP_ORDER_READBACK_INVALID");
        final Map<String, PersistedIntentLine> output = new LinkedHashMap<>();
        for (int index = 0; index < lines.length(); index++) {
            final JSONObject line = lines.optJSONObject(index);
            if (line == null) throw invalid("MFP_ORDER_READBACK_INVALID");
            final String lineId = requiredText(line.opt("cartLineId"));
            final String kind = requiredText(line.opt("kind"));
            if (!Set.of("PRODUCT", "COMBO").contains(kind) || output.containsKey(lineId)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final String productId = optionalText(line, "productId");
            final String comboId = optionalText(line, "comboId");
            if (("PRODUCT".equals(kind) && (productId == null || comboId != null))
                || ("COMBO".equals(kind) && (comboId == null || productId != null))) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            output.put(lineId, new PersistedIntentLine(
                kind,
                productId,
                comboId,
                optionalText(line, "note"),
                optionSelections(requiredArray(line, "optionSelections")),
                comboSelections(requiredArray(line, "comboSelections"))
            ));
        }
        return Collections.unmodifiableMap(output);
    }

    private static List<OptionSelection> optionSelections(JSONArray input) throws JSONException {
        final List<OptionSelection> output = new ArrayList<>();
        final Set<String> setIds = new HashSet<>();
        for (int index = 0; index < input.length(); index++) {
            final JSONObject value = input.optJSONObject(index);
            if (value == null) throw invalid("MFP_ORDER_READBACK_INVALID");
            final String optionSetId = requiredText(value.opt("optionSetId"));
            if (!setIds.add(optionSetId)) throw invalid("MFP_ORDER_READBACK_INVALID");
            final JSONArray rawIds = requiredArray(value, "optionIds");
            final List<String> optionIds = new ArrayList<>();
            final Set<String> uniqueIds = new HashSet<>();
            for (int itemIndex = 0; itemIndex < rawIds.length(); itemIndex++) {
                final String optionId = requiredText(rawIds.opt(itemIndex));
                if (!uniqueIds.add(optionId)) throw invalid("MFP_ORDER_READBACK_INVALID");
                optionIds.add(optionId);
            }
            output.add(new OptionSelection(optionSetId, optionIds));
        }
        return Collections.unmodifiableList(output);
    }

    private static List<ComboSelection> comboSelections(JSONArray input) throws JSONException {
        final List<ComboSelection> output = new ArrayList<>();
        final Set<String> identities = new HashSet<>();
        for (int index = 0; index < input.length(); index++) {
            final JSONObject value = input.optJSONObject(index);
            if (value == null) throw invalid("MFP_ORDER_READBACK_INVALID");
            final String poolId = requiredText(value.opt("poolId"));
            final String groupId = requiredText(value.opt("groupId"));
            final String subPoolId = requiredText(value.opt("subPoolId"));
            final String choiceId = requiredText(value.opt("choiceId"));
            final String choiceType = requiredText(value.opt("choiceType"));
            if (!Set.of("PRODUCT", "LABEL", "NONE").contains(choiceType)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final String productId = optionalText(value, "productId");
            if (("PRODUCT".equals(choiceType) && productId == null)
                || (!"PRODUCT".equals(choiceType) && productId != null)
                || !identities.add(poolId + "\u0000" + groupId + "\u0000" + subPoolId + "\u0000" + choiceId)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            final List<OptionSelection> childOptions = value.has("optionSelections")
                ? optionSelections(requiredArray(value, "optionSelections")) : null;
            if (!"PRODUCT".equals(choiceType) && childOptions != null && !childOptions.isEmpty()) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            output.add(new ComboSelection(poolId, groupId, subPoolId, choiceId, choiceType, productId, childOptions));
        }
        return Collections.unmodifiableList(output);
    }

    private static List<String> flattenedOptions(List<OptionSelection> selections) {
        if (selections == null) return null;
        final List<String> output = new ArrayList<>();
        for (OptionSelection selection : selections) output.addAll(selection.optionIds());
        return Collections.unmodifiableList(output);
    }

    private static String retainedText(String stored, String persisted) {
        if (stored != null && persisted != null && !stored.equals(persisted)) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        return stored == null ? persisted : stored;
    }

    private static List<Item> items(
        JSONArray input,
        Map<String, PersistedIntentLine> persistedIntent
    ) throws JSONException {
        final List<Item> output = new ArrayList<>();
        final Set<String> lineIds = new HashSet<>();
        for (int index = 0; index < input.length(); index++) {
            final JSONObject item = input.optJSONObject(index);
            if (item == null) throw invalid("MFP_ORDER_READBACK_INVALID");
            final String lineId = requiredText(item.opt("lineId"));
            if (!lineIds.add(lineId)) throw invalid("MFP_ORDER_READBACK_INVALID");
            final PersistedIntentLine persisted = persistedIntent.get(lineId);
            final long quantity = exactLong(item.opt("quantity"), true);
            final Long settled = optionalLong(item, "settledQuantity", false);
            if (settled != null && settled > quantity) throw invalid("MFP_ORDER_READBACK_INVALID");
            final List<OptionSelection> retainedOptions = persisted == null ? null : persisted.optionSelections();
            output.add(new Item(
                lineId,
                retainedText(optionalText(item, "productId"), persisted == null ? null : persisted.productId()),
                requiredText(item.opt("name")),
                quantity,
                settled,
                exactLong(item.opt("unitMinor"), false),
                optionalStrings(item, "options") == null
                    ? flattenedOptions(retainedOptions)
                    : optionalStrings(item, "options"),
                retainedText(optionalText(item, "combo"), persisted == null ? null : persisted.comboId()),
                retainedText(optionalText(item, "note"), persisted == null ? null : persisted.note()),
                retainedOptions,
                persisted == null ? null : persisted.comboSelections()
            ));
        }
        if (!persistedIntent.isEmpty() && !lineIds.equals(persistedIntent.keySet())) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        return output;
    }

    private static List<Adjustment> adjustments(JSONArray input) throws JSONException {
        final List<Adjustment> output = new ArrayList<>();
        final Set<String> ids = new HashSet<>();
        for (int index = 0; index < input.length(); index++) {
            final JSONObject value = input.optJSONObject(index);
            if (value == null) throw invalid("MFP_ORDER_READBACK_INVALID");
            final String adjustmentId = requiredText(value.opt("adjustmentId"));
            if (!ids.add(adjustmentId)) throw invalid("MFP_ORDER_READBACK_INVALID");
            final String type = requiredText(value.opt("type"));
            final String status = requiredText(value.opt("status"));
            if (!Set.of("PAYMENT_CORRECTION", "REFUND", "MODIFICATION").contains(type)
                || !Set.of("PENDING", "COMMITTED", "REJECTED").contains(status)) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
            output.add(new Adjustment(
                adjustmentId,
                type,
                status,
                optionalLong(value, "amountMinor", false),
                optionalText(value, "tenderId"),
                optionalText(value, "originalReportId"),
                optionalText(value, "cashMovementRef"),
                instant(value.opt("occurredAt"))
            ));
        }
        return output;
    }

    private static Dining dining(JSONObject value) {
        if (value == null) return null;
        return new Dining(
            optionalText(value, "waitingId"),
            optionalText(value, "tableId"),
            exactLong(value.opt("partySize"), true),
            optionalInstant(value, "seatedAt")
        );
    }

    private static Eta eta(JSONObject value) {
        if (value == null) return null;
        return new Eta(
            revision(value.opt("policyRevision")),
            exactLong(value.opt("minutes"), true),
            instant(value.opt("readyAt"))
        );
    }

    private static Revision revision(Object raw) {
        if (raw instanceof String) return new Revision(requiredText(raw), null);
        return new Revision(null, exactLong(raw, false));
    }

    private static JSONArray requiredArray(JSONObject value, String field) {
        final Object raw = value.opt(field);
        if (!(raw instanceof JSONArray)) throw invalid("MFP_ORDER_READBACK_INVALID");
        return (JSONArray) raw;
    }

    private static JSONObject optionalObject(JSONObject value, String field) {
        final Object raw = value.opt(field);
        if (raw == null || raw == JSONObject.NULL) return null;
        if (!(raw instanceof JSONObject)) throw invalid("MFP_ORDER_READBACK_INVALID");
        return (JSONObject) raw;
    }

    private static String aliasedText(
        JSONObject primary,
        String primaryField,
        JSONObject fallback,
        String fallbackField
    ) {
        final String first = optionalText(primary, primaryField);
        final String second = fallback == null ? null : optionalText(fallback, fallbackField);
        if (first != null && second != null && !first.equals(second)) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        return first == null ? second : first;
    }

    private static String optionalText(JSONObject value, String field) {
        final Object raw = value.opt(field);
        if (raw == null || raw == JSONObject.NULL) return null;
        return requiredText(raw);
    }

    private static String requiredText(Object raw) {
        if (!(raw instanceof String)) throw invalid("MFP_ORDER_READBACK_INVALID");
        final String value = (String) raw;
        if (value.isEmpty() || !value.equals(value.trim()) || value.length() > 240) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        for (int index = 0; index < value.length(); index++) {
            if (Character.isISOControl(value.charAt(index))) {
                throw invalid("MFP_ORDER_READBACK_INVALID");
            }
        }
        return value;
    }

    private static String instant(Object raw) {
        final String value = requiredText(raw);
        try {
            Instant.parse(value);
            return value;
        } catch (DateTimeParseException error) {
            throw invalid("MFP_ORDER_READBACK_INVALID", error);
        }
    }

    private static String optionalInstant(JSONObject value, String field) {
        final Object raw = value.opt(field);
        return raw == null || raw == JSONObject.NULL ? null : instant(raw);
    }

    private static long exactLong(Object raw, boolean positive) {
        if (!(raw instanceof Number)) throw invalid("MFP_ORDER_READBACK_INVALID");
        try {
            final long value = new BigDecimal(raw.toString()).longValueExact();
            if (positive) safePositive(value);
            else safeNonnegative(value);
            return value;
        } catch (ArithmeticException error) {
            throw invalid("MFP_ORDER_READBACK_INVALID", error);
        }
    }

    private static Long optionalLong(JSONObject value, String field, boolean positive) {
        final Object raw = value.opt(field);
        return raw == null || raw == JSONObject.NULL ? null : exactLong(raw, positive);
    }

    private static Boolean optionalBoolean(JSONObject value, String field) {
        final Object raw = value.opt(field);
        if (raw == null || raw == JSONObject.NULL) return null;
        if (!(raw instanceof Boolean)) throw invalid("MFP_ORDER_READBACK_INVALID");
        return (Boolean) raw;
    }

    private static List<String> optionalStrings(JSONObject value, String field) {
        final Object raw = value.opt(field);
        if (raw == null || raw == JSONObject.NULL) return null;
        if (!(raw instanceof JSONArray)) throw invalid("MFP_ORDER_READBACK_INVALID");
        final JSONArray array = (JSONArray) raw;
        final List<String> output = new ArrayList<>();
        for (int index = 0; index < array.length(); index++) {
            output.add(requiredText(array.opt(index)));
        }
        return output;
    }

    private static long safePositive(long value) {
        if (value < 1 || value > FormalCheckoutRecords.MAX_SAFE_INTEGER) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        return value;
    }

    private static long safeNonnegative(long value) {
        if (value < 0 || value > FormalCheckoutRecords.MAX_SAFE_INTEGER) {
            throw invalid("MFP_ORDER_READBACK_INVALID");
        }
        return value;
    }

    private static <T> List<T> immutable(List<T> input) {
        if (input == null) throw invalid("MFP_ORDER_READBACK_INVALID");
        return Collections.unmodifiableList(new ArrayList<>(input));
    }

    private static IllegalArgumentException invalid(String code) {
        return new IllegalArgumentException(code);
    }

    private static IllegalArgumentException invalid(String code, Throwable cause) {
        if (cause instanceof IllegalArgumentException
            && code.equals(cause.getMessage())) return (IllegalArgumentException) cause;
        return new IllegalArgumentException(code, cause);
    }
}
