package com.morefunos.smt.storekernel.business;

import com.morefunos.smt.storekernel.StoreKernelContract;
import com.morefunos.smt.storekernel.business.FormalCheckoutPaymentConfirmHandler.BusinessDaySnapshot;
import com.morefunos.smt.storekernel.business.FormalCheckoutPaymentConfirmHandler.PricingSnapshot;
import com.morefunos.smt.storekernel.business.FormalCheckoutPaymentConfirmHandler.SecuritySnapshot;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.BusinessDay;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.Line;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.Quote;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.Revision;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.RevisionKind;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.SecurityEvidence;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Builds one canonical unpaid Customer Order through the existing Store Kernel commit.
 *
 * Payment intent/evidence remains evidence only. This factory never creates a PAYMENT aggregate and never
 * emits PAYMENT_CONFIRMED. The formal quote is frozen into the Order; later payment stays with money authority.
 */
final class FormalExternalCustomerOrderCommitFactory {
    private static final long NEW_AGGREGATE_REVISION = 1L;

    private FormalExternalCustomerOrderCommitFactory() { }

    static StoreKernelContract.CommitRequest create(
        FormalBusinessCommandContract.CommandEnvelope command,
        PricingSnapshot pricing,
        SecuritySnapshot security,
        BusinessDaySnapshot day,
        FormalRuntimeCapacityAuthority.AdmissionPlan capacity,
        Instant committedAt,
        long deadlineEpochMs
    ) {
        if (command == null || !"EXTERNAL_CUSTOMER_ORDER_ADMIT".equals(command.commandType)) {
            throw invalid("FORMAL_CUSTOMER_COMMAND_TYPE_INVALID");
        }
        if (pricing == null || security == null || day == null || capacity == null || committedAt == null || deadlineEpochMs <= 0) {
            throw invalid("FORMAL_CUSTOMER_FACTS_INVALID");
        }
        final JSONObject payload = command.payload;
        final JSONObject intent = normalizedIntent(pricing, command.storeId);
        final String customerName = text(payload, "customerDisplayName", 160, "FORMAL_CUSTOMER_NAME_INVALID");
        final String phone = text(payload, "phone", 40, "FORMAL_CUSTOMER_PHONE_INVALID");
        final String paymentMethod = text(payload, "paymentMethod", 40, "FORMAL_CUSTOMER_PAYMENT_METHOD_INVALID");
        if (!"PAY_AT_STORE".equals(paymentMethod) && !"ELECTRONIC".equals(paymentMethod)) {
            throw invalid("FORMAL_CUSTOMER_PAYMENT_METHOD_INVALID");
        }
        final String channelId = optionalText(payload, "paymentChannelId", 120);
        final String evidenceRef = optionalText(payload, "paymentEvidenceRef", 240);
        final String evidenceReview = text(payload, "paymentEvidenceReview", 40, "FORMAL_CUSTOMER_PAYMENT_REVIEW_INVALID");
        if ("PAY_AT_STORE".equals(paymentMethod)) {
            if (!"NOT_REQUIRED".equals(evidenceReview)) throw invalid("FORMAL_CUSTOMER_PAYMENT_REVIEW_INVALID");
        } else {
            if (channelId == null || evidenceRef == null || !"VERIFIED".equals(evidenceReview)) {
                throw invalid("FORMAL_CUSTOMER_PAYMENT_EVIDENCE_NOT_VERIFIED");
            }
        }
        if (!"MORE_FUN_APP".equals(text(payload, "source", 80, "FORMAL_CUSTOMER_SOURCE_INVALID"))) {
            throw invalid("FORMAL_CUSTOMER_SOURCE_INVALID");
        }

        final Quote quote = pricing.quote();
        final BusinessDay businessDay = day.day();
        final SecurityEvidence securityEvidence = security.evidence();
        final String orderId = orderIdentity(command);
        final String effectiveTenderId = "PAY_AT_STORE".equals(paymentMethod)
            ? "PAY_AT_STORE"
            : "ELECTRONIC_PENDING:" + channelId;
        final String paymentState = "PAY_AT_STORE".equals(paymentMethod)
            ? "DUE_AT_STORE"
            : "EVIDENCE_VERIFIED_PAYMENT_PENDING";

        try {
            final JSONObject order = new JSONObject()
                .put("schema", FormalCheckoutCommitFactory.ORDER_SCHEMA)
                .put("orderId", orderId)
                .put("storeId", command.storeId)
                .put("source", "MORE_FUN_APP")
                .put("sourcePlatform", "MORE_FUN_APP")
                .put("displayNumber", businessDay.displayNumber())
                .put("revision", NEW_AGGREGATE_REVISION)
                .put("lifecycleState", "ACTIVE")
                .put("fulfillmentState", "IN_PROGRESS")
                .put("submissionId", command.submissionId)
                .put("idempotencyKey", command.idempotencyKey)
                .put("createdAt", committedAt.toString())
                .put("confirmedAt", committedAt.toString())
                .put("channelId", "CUSTOMER")
                .put("effectiveTenderId", effectiveTenderId)
                .put("tenderAudit", new JSONArray())
                .put("recognizedAmountMinor", 0)
                .put("outstandingAmountMinor", quote.totalDueMinor())
                .put("refundableAmountMinor", 0)
                .put("serviceMode", canonicalServiceMode(intent))
                .put("items", canonicalItems(quote, intent))
                .put("adjustments", new JSONArray())
                .put("customerDisplayName", customerName)
                .put("sourceIdentity", new JSONObject()
                    .put("customerPhone", phone)
                    .put("externalOrderNo", command.submissionId))
                .put("validatedIntentRef", pricing.validatedIntentRef())
                .put("validatedIntentHash", pricing.validatedIntentHash())
                .put("normalizedIntent", intent)
                .put("quote", quoteJson(quote))
                .put("paymentState", paymentState)
                .put("paymentIntent", paymentIntent(paymentMethod, channelId, evidenceRef, evidenceReview))
                .put("businessDay", dayJson(businessDay))
                .put("security", securityJson(securityEvidence));
            if (capacity.orderEvidence != null) {
                order.put("capacity", new JSONObject(capacity.orderEvidence.toString()));
            }

            final FormalBusinessCommandContract.Result result = FormalBusinessCommandContract.Result.committed(
                command.submissionId,
                "customer:" + orderId,
                NEW_AGGREGATE_REVISION,
                orderId
            );
            final JSONArray mutations = new JSONArray()
                .put(new JSONObject()
                    .put("aggregateType", "ORDER_DISPLAY_SEQUENCE")
                    .put("aggregateId", businessDay.orderSequenceAggregateId())
                    .put("expectedRevision", businessDay.orderSequenceExpectedRevision())
                    .put("state", sequenceState(command, businessDay, orderId, committedAt)))
                .put(new JSONObject()
                    .put("aggregateType", "ORDER")
                    .put("aggregateId", orderId)
                    .put("expectedRevision", 0)
                    .put("state", order));
            if (capacity.mutation != null) mutations.put(new JSONObject(capacity.mutation.toString()));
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
                .put("traceId", "formal-customer:" + orderId)
                .put("committedAt", committedAt.toString())
                .put("mutations", mutations)
                .put("outbox", new JSONArray());
            return StoreKernelContract.parseCommit(raw)
                .withReadDependencies(FormalExternalCustomerOrderAdmitHandler.mergeDependencies(
                    security.dependencies(), pricing.dependencies(), day.dependencies(), capacity.dependencies
                ))
                .withCommitDeadlineEpochMs(deadlineEpochMs);
        } catch (JSONException error) {
            throw invalid("FORMAL_CUSTOMER_COMMIT_ENCODING_INVALID", error);
        }
    }

    private static JSONObject normalizedIntent(PricingSnapshot pricing, String storeId) {
        try {
            final JSONTokener parser = new JSONTokener(pricing.validatedIntentJson());
            final Object parsed = parser.nextValue();
            if (parser.nextClean() != 0 || !(parsed instanceof JSONObject)) throw invalid("FORMAL_CUSTOMER_INTENT_INVALID");
            final JSONObject intent = (JSONObject) parsed;
            if (!FormalCheckoutCommitFactory.NORMALIZED_INTENT_SCHEMA.equals(intent.optString("schema", null))
                || !storeId.equals(intent.optString("storeId", null))
                || !Boolean.TRUE.equals(intent.opt("checkoutReady"))
                || intent.optJSONArray("lines") == null
                || intent.optJSONArray("lines").length() < 1) {
                throw invalid("FORMAL_CUSTOMER_INTENT_INVALID");
            }
            return new JSONObject(intent.toString());
        } catch (JSONException error) {
            throw invalid("FORMAL_CUSTOMER_INTENT_INVALID", error);
        }
    }

    private static JSONArray canonicalItems(Quote quote, JSONObject intent) throws JSONException {
        final Map<String, Line> formal = new HashMap<>();
        for (Line line : quote.lines()) formal.put(line.cartLineId(), line);
        final JSONArray source = intent.getJSONArray("lines");
        final JSONArray output = new JSONArray();
        for (int index = 0; index < source.length(); index++) {
            final JSONObject line = source.getJSONObject(index);
            final String lineId = text(line, "cartLineId", 160, "FORMAL_CUSTOMER_INTENT_INVALID");
            final Line priced = formal.get(lineId);
            if (priced == null) throw invalid("FORMAL_CUSTOMER_QUOTE_LINE_MISSING");
            final JSONObject item = new JSONObject()
                .put("lineId", lineId)
                .put("name", text(line, "displayName", 200, "FORMAL_CUSTOMER_INTENT_INVALID"))
                .put("quantity", priced.quantity())
                .put("unitMinor", priced.formalUnitMinor());
            if ("PRODUCT".equals(line.optString("kind"))) {
                item.put("productId", text(line, "productId", 160, "FORMAL_CUSTOMER_INTENT_INVALID"));
            } else {
                item.put("combo", text(line, "comboId", 160, "FORMAL_CUSTOMER_INTENT_INVALID"));
            }
            output.put(item);
        }
        return output;
    }

    private static JSONObject quoteJson(Quote value) throws JSONException {
        final JSONArray lines = new JSONArray();
        for (Line line : value.lines()) lines.put(new JSONObject()
            .put("cartLineId", line.cartLineId())
            .put("quantity", line.quantity())
            .put("formalUnitMinor", line.formalUnitMinor())
            .put("formalLineTotalMinor", line.formalLineTotalMinor()));
        return new JSONObject()
            .put("quoteRef", value.quoteRef())
            .put("formalRevision", revision(value.revision()))
            .put("currency", value.currency())
            .put("lines", lines)
            .put("formalSubtotalMinor", value.subtotalMinor())
            .put("formalDiscountMinor", value.discountMinor())
            .put("formalTotalDueMinor", value.totalDueMinor())
            .put("validatedAt", value.validatedAt().toString());
    }

    private static JSONObject paymentIntent(
        String method, String channelId, String evidenceRef, String review
    ) throws JSONException {
        final JSONObject value = new JSONObject().put("method", method).put("reviewState", review);
        if (channelId != null) value.put("channelId", channelId);
        if (evidenceRef != null) value.put("evidenceRef", evidenceRef);
        return value;
    }

    private static JSONObject dayJson(BusinessDay value) throws JSONException {
        return new JSONObject()
            .put("businessDayId", value.businessDayId())
            .put("businessDate", value.businessDate().toString())
            .put("revision", revision(value.revision()))
            .put("classificationEvidenceRef", value.classificationEvidenceRef())
            .put("displayNumber", value.displayNumber())
            .put("orderSequenceAggregateId", value.orderSequenceAggregateId())
            .put("orderSequenceExpectedRevision", value.orderSequenceExpectedRevision())
            .put("allocatedOrderSequence", value.allocatedOrderSequence());
    }

    private static JSONObject securityJson(SecurityEvidence value) throws JSONException {
        return new JSONObject()
            .put("deviceId", value.deviceId())
            .put("deviceRevision", revision(value.deviceRevision()))
            .put("staffSessionRef", value.staffSessionRef())
            .put("sessionRevision", revision(value.sessionRevision()))
            .put("staffId", value.staffId())
            .put("ownerAuthorizationRef", value.ownerAuthorizationRef())
            .put("ownerAuthorizationRevision", revision(value.ownerAuthorizationRevision()));
    }

    private static JSONObject sequenceState(
        FormalBusinessCommandContract.CommandEnvelope command,
        BusinessDay day,
        String orderId,
        Instant at
    ) throws JSONException {
        return new JSONObject()
            .put("schema", "mfp.order-display-sequence.v1")
            .put("storeId", command.storeId)
            .put("businessDayId", day.businessDayId())
            .put("businessDate", day.businessDate().toString())
            .put("lastAllocatedSequence", day.allocatedOrderSequence())
            .put("lastDisplayNumber", day.displayNumber())
            .put("lastOrderId", orderId)
            .put("lastSubmissionId", command.submissionId)
            .put("updatedAt", at.toString());
    }

    private static String canonicalServiceMode(JSONObject intent) {
        final String mode = intent.optString("serviceMode", "");
        if ("TAKEAWAY".equalsIgnoreCase(mode) || "takeaway".equalsIgnoreCase(mode)) return "TAKEAWAY";
        if ("DINE_IN".equalsIgnoreCase(mode) || "dine-in".equalsIgnoreCase(mode)) return "DINE_IN";
        throw invalid("FORMAL_CUSTOMER_SERVICE_MODE_INVALID");
    }

    private static Object revision(Revision value) {
        return value.kind() == RevisionKind.NUMBER ? Long.parseLong(value.value()) : value.value();
    }

    static String orderIdentity(FormalBusinessCommandContract.CommandEnvelope command) {
        if (command == null) throw invalid("FORMAL_CUSTOMER_COMMAND_REQUIRED");
        return identity("proposed-order-v1", command.storeId, command.submissionId);
    }

    private static String identity(String domain, String storeId, String submissionId) {
        try {
            final MessageDigest digest = MessageDigest.getInstance("SHA-256");
            for (String part : new String[]{domain, storeId, submissionId}) {
                final byte[] bytes = part.getBytes(StandardCharsets.UTF_8);
                final int length = bytes.length;
                digest.update(new byte[]{
                    (byte)(length >>> 24),(byte)(length >>> 16),(byte)(length >>> 8),(byte)length
                });
                digest.update(bytes);
            }
            final StringBuilder out = new StringBuilder(domain).append('-');
            for (byte item : digest.digest()) {
                out.append(Character.forDigit((item >>> 4) & 15, 16));
                out.append(Character.forDigit(item & 15, 16));
            }
            return out.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA256_UNAVAILABLE", impossible);
        }
    }

    private static String text(JSONObject value, String key, int max, String code) {
        final Object raw = value.opt(key);
        if (!(raw instanceof String)) throw invalid(code);
        final String out = ((String)raw).trim();
        if (out.isEmpty() || out.length() > max) throw invalid(code);
        return out;
    }

    private static String optionalText(JSONObject value, String key, int max) {
        final Object raw = value.opt(key);
        if (raw == null || raw == JSONObject.NULL || "".equals(raw)) return null;
        if (!(raw instanceof String)) throw invalid("FORMAL_CUSTOMER_PAYLOAD_INVALID");
        final String out = ((String)raw).trim();
        if (out.isEmpty() || out.length() > max) throw invalid("FORMAL_CUSTOMER_PAYLOAD_INVALID");
        return out;
    }

    private static IllegalArgumentException invalid(String code) {
        return new IllegalArgumentException(code);
    }
    private static IllegalArgumentException invalid(String code, Throwable cause) {
        return new IllegalArgumentException(code, cause);
    }
}
