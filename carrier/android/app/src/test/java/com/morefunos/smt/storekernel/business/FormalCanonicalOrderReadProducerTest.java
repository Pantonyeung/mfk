package com.morefunos.smt.storekernel.business;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 30)
public final class FormalCanonicalOrderReadProducerTest {
    @Test
    public void projectsFullRetainedConsumerShapeWithoutInventingDiningState() throws Exception {
        final FormalCanonicalOrderReadProducer.CanonicalOrder order =
            FormalCanonicalOrderReadProducer.parse("MF01", "ORDER-1", 3, full().toString());

        assertEquals("KEETA-88", order.externalOrderNumber());
        assertEquals("P088", order.pickupCode());
        assertEquals("T01", order.dining().tableId());
        assertEquals("2026-10-03T01:00:00Z", order.dining().seatedAt());
        assertEquals("ETA-2", order.eta().policyRevision().text());
        assertEquals(20L, order.eta().minutes());
        assertEquals("REFUND", order.adjustments().get(0).type());
        assertEquals(Long.valueOf(500), order.adjustments().get(0).amountMinor());
        assertEquals("LESS_ICE", order.items().get(0).options().get(0));
        assertEquals("SUB-ORDER-1", order.submissionId());
        assertEquals("IDEMP-ORDER-1", order.idempotencyKey());
        assertEquals("OPTION-LESS-ICE", order.items().get(0).optionSelections().get(0).optionIds().get(0));
        assertEquals("COMBO-A", order.items().get(1).combo());
        assertEquals("CHOICE-RICE-BALL", order.items().get(1).comboSelections().get(0).choiceId());
        assertThrows(UnsupportedOperationException.class, order.adjustments()::clear);
        assertThrows(UnsupportedOperationException.class, order.items().get(0).options()::clear);
        assertThrows(UnsupportedOperationException.class, order.items().get(1).comboSelections()::clear);
    }

    @Test
    public void leavesAbsentSubmissionAndSelectionHistoryAbsentInsteadOfInventingIt() throws Exception {
        final JSONObject legacy = full();
        legacy.remove("submissionId");
        legacy.remove("idempotencyKey");
        legacy.remove("normalizedIntent");
        final FormalCanonicalOrderReadProducer.CanonicalOrder order =
            FormalCanonicalOrderReadProducer.parse("MF01", "ORDER-1", 3, legacy.toString());
        final JSONObject encoded = FormalCanonicalOrderReadProducer.toJson(order);

        assertNull(order.submissionId());
        assertNull(order.idempotencyKey());
        assertNull(order.items().get(0).optionSelections());
        assertFalse(encoded.has("submissionId"));
        assertFalse(encoded.has("idempotencyKey"));
        assertFalse(encoded.getJSONArray("items").getJSONObject(0).has("optionSelections"));
    }

    @Test
    public void preservesFrozenChildOptionsInDetailAndJsonWithoutCatalogLookup() throws Exception {
        final JSONObject state = full();
        final JSONObject child = state.getJSONObject("normalizedIntent").getJSONArray("lines")
            .getJSONObject(1).getJSONArray("comboSelections").getJSONObject(0);
        child.put("optionSelections", new JSONArray().put(new JSONObject()
            .put("optionSetId", "MILK").put("optionIds", new JSONArray().put("SOY"))));
        final var order = FormalCanonicalOrderReadProducer.parse("MF01", "ORDER-1", 3, state.toString());
        final var retained = order.items().get(1).comboSelections().get(0).optionSelections();
        assertEquals("SOY", retained.get(0).optionIds().get(0));
        assertThrows(UnsupportedOperationException.class, retained::clear);
        assertThrows(UnsupportedOperationException.class, retained.get(0).optionIds()::clear);
        child.getJSONArray("optionSelections").getJSONObject(0).getJSONArray("optionIds").put(0, "OAT");
        assertEquals("SOY", FormalCanonicalOrderReadProducer.toJson(order).getJSONArray("items")
            .getJSONObject(1).getJSONArray("comboSelections").getJSONObject(0)
            .getJSONArray("optionSelections").getJSONObject(0).getJSONArray("optionIds").getString(0));
        assertEquals(2500L, order.items().get(1).unitMinor());
        assertNull(FormalCanonicalOrderReadProducer.parse("MF01", "ORDER-1", 3, full().toString())
            .items().get(1).comboSelections().get(0).optionSelections());
    }

    @Test
    public void rejectsMalformedPresentChildOptionHistory() throws Exception {
        final JSONObject state = full();
        final JSONObject child = state.getJSONObject("normalizedIntent").getJSONArray("lines")
            .getJSONObject(1).getJSONArray("comboSelections").getJSONObject(0);
        child.put("optionSelections", JSONObject.NULL);
        expect("MFP_ORDER_READBACK_INVALID", state);
        child.put("optionSelections", new JSONArray().put(new JSONObject()
            .put("optionSetId", "MILK").put("optionIds", new JSONArray().put("SOY").put("SOY"))));
        expect("MFP_ORDER_READBACK_INVALID", state);
    }

    @Test
    public void rejectsMissingNormalizedIntentLine() throws Exception {
        final JSONObject state = full();
        state.getJSONObject("normalizedIntent").getJSONArray("lines").remove(1);
        expect("MFP_ORDER_READBACK_INVALID", state);
    }

    @Test
    public void rejectsExtraNormalizedIntentLine() throws Exception {
        final JSONObject state = full();
        final JSONArray lines = state.getJSONObject("normalizedIntent").getJSONArray("lines");
        lines.put(new JSONObject(lines.getJSONObject(0).toString()).put("cartLineId", "LINE-EXTRA"));
        expect("MFP_ORDER_READBACK_INVALID", state);
    }

    @Test
    public void rejectsMisKeyedNormalizedIntentLineWithEqualLineCount() throws Exception {
        final JSONObject state = full();
        state.getJSONObject("normalizedIntent").getJSONArray("lines")
            .getJSONObject(0).put("cartLineId", "LINE-OTHER");
        expect("MFP_ORDER_READBACK_INVALID", state);
    }

    @Test
    public void rejectsPresentEmptyNormalizedIntentLines() throws Exception {
        final JSONObject state = full();
        state.getJSONObject("normalizedIntent").put("lines", new JSONArray());
        expect("MFP_ORDER_READBACK_INVALID", state);
    }

    @Test
    public void rejectsDuplicateNormalizedIntentLineIds() throws Exception {
        final JSONObject state = full();
        final JSONArray lines = state.getJSONObject("normalizedIntent").getJSONArray("lines");
        lines.put(1, new JSONObject(lines.getJSONObject(0).toString()));
        expect("MFP_ORDER_READBACK_INVALID", state);
    }

    @Test
    public void rejectsPresentNullNormalizedIntentInsteadOfTreatingItAsLegacyAbsence() throws Exception {
        expect("MFP_ORDER_READBACK_INVALID", full().put("normalizedIntent", JSONObject.NULL));
    }

    @Test
    public void retainsSelectionsByLineIdWhenNormalizedIntentLinesAreReordered() throws Exception {
        final JSONObject state = full();
        final JSONObject intent = state.getJSONObject("normalizedIntent");
        final JSONArray lines = intent.getJSONArray("lines");
        intent.put("lines", new JSONArray().put(lines.getJSONObject(1)).put(lines.getJSONObject(0)));
        final FormalCanonicalOrderReadProducer.CanonicalOrder order =
            FormalCanonicalOrderReadProducer.parse("MF01", "ORDER-1", 3, state.toString());

        assertEquals("LINE-1", order.items().get(0).lineId());
        assertEquals("OPTION-LESS-ICE", order.items().get(0).optionSelections().get(0).optionIds().get(0));
        assertEquals("LINE-2", order.items().get(1).lineId());
        assertEquals("CHOICE-RICE-BALL", order.items().get(1).comboSelections().get(0).choiceId());
    }

    @Test
    public void rejectsIdentityMoneyLineAndUnsupportedIntentCorruption() throws Exception {
        expect("MFP_ORDER_READBACK_IDENTITY_MISMATCH", changed("storeId", "MF02"));
        expect("MFP_ORDER_READBACK_IDENTITY_MISMATCH", changed("orderId", "ORDER-2"));
        expect("MFP_ORDER_READBACK_REVISION_MISMATCH", changed("revision", 2));
        expect("MFP_ORDER_READBACK_SCHEMA_INVALID", changed("schema", "old.order"));
        expect("MFP_ORDER_READBACK_INVALID", changed("recognizedAmountMinor", -1));
        expect("MFP_ORDER_READBACK_INVALID", changed("recognizedAmountMinor", 9_007_199_254_740_992L));
        expect("MFP_ORDER_READBACK_INVALID", changed("correctionPrintIntent", true));

        final JSONObject duplicateLine = full();
        duplicateLine.getJSONArray("items").put(new JSONObject(
            duplicateLine.getJSONArray("items").getJSONObject(0).toString()
        ));
        expect("MFP_ORDER_READBACK_INVALID", duplicateLine);

        final JSONObject overSettled = full();
        overSettled.getJSONArray("items").getJSONObject(0).put("settledQuantity", 2);
        expect("MFP_ORDER_READBACK_INVALID", overSettled);

        final JSONObject conflictingExternalIdentity = full().put("externalOrderNumber", "OTHER");
        expect("MFP_ORDER_READBACK_INVALID", conflictingExternalIdentity);
    }

    private static JSONObject changed(String field, Object value) throws Exception {
        return new JSONObject(full().toString()).put(field, value);
    }

    private static void expect(String code, JSONObject state) {
        final IllegalArgumentException error = assertThrows(
            IllegalArgumentException.class,
            () -> FormalCanonicalOrderReadProducer.parse("MF01", "ORDER-1", 3, state.toString())
        );
        assertEquals(code, error.getMessage());
    }

    private static JSONObject full() throws Exception {
        return new JSONObject()
            .put("schema", "mfp.canonical-order.v1")
            .put("storeId", "MF01")
            .put("orderId", "ORDER-1")
            .put("submissionId", "SUB-ORDER-1")
            .put("idempotencyKey", "IDEMP-ORDER-1")
            .put("displayNumber", "K088")
            .put("source", "KEETA")
            .put("sourceIdentity", new JSONObject()
                .put("externalOrderNo", "KEETA-88")
                .put("pickupCode", "P088"))
            .put("customerDisplayName", "Guest")
            .put("createdAt", "2026-10-03T00:59:00Z")
            .put("revision", 3)
            .put("lifecycleState", "ACTIVE")
            .put("fulfillmentState", "IN_PROGRESS")
            .put("effectiveTenderId", "FPS")
            .put("tenderAudit", new JSONArray().put("FPS"))
            .put("recognizedAmountMinor", 5_000)
            .put("outstandingAmountMinor", 0)
            .put("refundableAmountMinor", 4_500)
            .put("serviceMode", "DINE_IN")
            .put("items", new JSONArray().put(new JSONObject()
                .put("lineId", "LINE-1")
                .put("productId", "DRINK-1")
                .put("name", "Drink")
                .put("quantity", 1)
                .put("settledQuantity", 0)
                .put("unitMinor", 5_000)
                .put("options", new JSONArray().put("LESS_ICE"))
                .put("note", "No straw"))
                .put(new JSONObject()
                    .put("lineId", "LINE-2")
                    .put("name", "Combo A")
                    .put("quantity", 2)
                    .put("unitMinor", 2_500)
                    .put("combo", "COMBO-A")))
            .put("normalizedIntent", new JSONObject()
                .put("schema", "mfp.normalized-ordering-intent.v1")
                .put("lines", new JSONArray()
                    .put(new JSONObject()
                        .put("cartLineId", "LINE-1")
                        .put("kind", "PRODUCT")
                        .put("productId", "DRINK-1")
                        .put("comboId", JSONObject.NULL)
                        .put("note", "No straw")
                        .put("optionSelections", new JSONArray().put(new JSONObject()
                            .put("optionSetId", "ICE")
                            .put("optionIds", new JSONArray().put("OPTION-LESS-ICE"))))
                        .put("comboSelections", new JSONArray()))
                    .put(new JSONObject()
                        .put("cartLineId", "LINE-2")
                        .put("kind", "COMBO")
                        .put("productId", JSONObject.NULL)
                        .put("comboId", "COMBO-A")
                        .put("note", "Set note")
                        .put("optionSelections", new JSONArray())
                        .put("comboSelections", new JSONArray().put(new JSONObject()
                            .put("poolId", "POOL-MAIN")
                            .put("groupId", "GROUP-MAIN")
                            .put("subPoolId", "SUBPOOL-RICE")
                            .put("choiceId", "CHOICE-RICE-BALL")
                            .put("choiceType", "PRODUCT")
                            .put("productId", "RICE-BALL-1"))))))
            .put("adjustments", new JSONArray().put(new JSONObject()
                .put("adjustmentId", "REFUND-1")
                .put("type", "REFUND")
                .put("status", "COMMITTED")
                .put("amountMinor", 500)
                .put("tenderId", "FPS")
                .put("occurredAt", "2026-10-03T01:30:00Z")))
            .put("dining", new JSONObject()
                .put("tableId", "T01")
                .put("partySize", 2)
                .put("seatedAt", "2026-10-03T01:00:00Z"))
            .put("eta", new JSONObject()
                .put("policyRevision", "ETA-2")
                .put("minutes", 20)
                .put("readyAt", "2026-10-03T01:19:00Z"))
            .put("modificationState", "NONE")
            .put("productionDispatched", true)
            .put("cancelNoticeIntent", "NOT_REQUIRED")
            .put("humanCommunicationRequired", false)
            .put("correctionPrintIntent", false);
    }
}
