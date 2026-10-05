package com.morefunos.smt.storekernel;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import android.content.Context;
import androidx.room.Room;
import com.morefunos.smt.storekernel.business.FormalBusinessCommandContract;
import com.morefunos.smt.storekernel.business.FormalCanonicalOrderReadProducer;
import com.morefunos.smt.storekernel.business.FormalCheckoutCommitFactory;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords;
import com.morefunos.smt.storekernel.business.FormalCheckoutRecords.*;
import com.morefunos.smt.storekernel.business.FormalCheckoutRoomPricingProducer;
import com.morefunos.smt.storekernel.business.FormalQuoteRoomProducer;
import com.morefunos.smt.storekernel.business.FormalQuoteSelectionResolverTest;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/** Synthetic business flow through the existing quote, checkout factory, coordinator and durable history. */
@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 30)
public final class FormalComboChildOrderRoomTest {
    private static final String DATABASE = "mfp-combo-child-options-functional-test.db";
    private static final String AT = "2026-10-05T12:00:00Z";
    private static final long NOW = Instant.parse(AT).toEpochMilli();
    private Context context;
    private StoreKernelDatabase database;
    private StoreKernelTransactionCoordinator coordinator;

    @Before public void setUp() {
        context = RuntimeEnvironment.getApplication();
        context.deleteDatabase(DATABASE);
        open();
    }
    @After public void tearDown() {
        close();
        context.deleteDatabase(DATABASE);
    }
    private void open() {
        database = StoreKernelDatabase.configure(Room.databaseBuilder(context, StoreKernelDatabase.class, DATABASE)
            .allowMainThreadQueries()).build();
        coordinator = new StoreKernelTransactionCoordinator(database, StoreKernelTransactionCoordinator.FailurePoint.NONE, () -> NOW);
    }
    private void close() {
        if (coordinator != null) coordinator.close();
        if (database != null && database.isOpen()) database.closeStoreKernel();
    }

    @Test public void freezesChildOptionsThroughFormalQuotePaymentCommitCatalogChangeAndRoomReopen() throws Exception {
        final JSONObject fixture = new JSONObject(FormalQuoteSelectionResolverTest.comboChildFixture());
        final JSONObject admin = new JSONObject().put("schema", "MFK_ADMIN_CONFIG_SYNC_V1").put("storeId", "MF01")
            .put("revision", 7).put("publishedAt", AT).put("adminFingerprint", "ADMIN-7").put("fingerprint", "fnv1a32:12345678")
            .put("snapshot", fixture.put("storeSettings", new JSONObject().put("currency", "HKD")));
        seed("ADMIN_ACTIVE_CONFIGURATION", "MF01", admin);
        seed("POS_TENDER_POLICY", "MF01", new JSONObject().put("schema", "mfp.pos-tender-policy.v1")
            .put("storeId", "MF01").put("revision", 1).put("tenders", new JSONArray().put(new JSONObject()
                .put("id", "CASH").put("label", "Cash").put("enabled", true).put("kind", "CASH"))));
        for (String[] key : List.of(new String[]{"DEVICE_AUTHORIZATION", "PAD-01"},
                new String[]{"OWNER_AUTHORIZATION", "OWNER-1"}, new String[]{"STAFF_SESSION", "SESSION-01"},
                new String[]{"BUSINESS_DAY", "DAY-1"})) seed(key[0], key[1], new JSONObject().put("fixture", true));

        final JSONObject combo = new JSONObject(FormalQuoteSelectionResolverTest.comboChildLine(2))
            .put("cartLineId", "COMBO-LINE").put("serviceMode", "dine-in");
        combo.getJSONArray("comboSelections").getJSONObject(0).put("optionSelections", new JSONArray().put(new JSONObject()
            .put("optionSetId", "milk").put("optionIds", new JSONArray().put("soy"))));
        final JSONObject ordinary = new JSONObject(FormalQuoteSelectionResolverTest.product("p1", 1))
            .put("cartLineId", "PRODUCT-LINE").put("serviceMode", "dine-in");
        final JSONObject intent = new JSONObject().put("schema", "mfp.ordering.intent.draft.v1")
            .put("draftOnly", true).put("checkoutReady", true).put("pricing", "LOCAL_PREVIEW_FROM_PUBLISHED_FACTS")
            .put("serviceMode", "dine-in").put("lines", new JSONArray().put(combo).put(ordinary));
        final var created = new FormalQuoteRoomProducer(coordinator, () -> NOW, 60_000).create("MF01", new JSONObject()
            .put("schema", "mfp.checkout.validation.request.v1").put("intent", intent).put("channelId", "WALK_IN")
            .put("tenderId", "CASH")).get(10, TimeUnit.SECONDS);
        assertEquals(17_400L, created.quote().totalDueMinor());
        assertEquals(6_100L, created.quote().lines().get(0).formalUnitMinor());

        final var command = command(intent, created);
        final var pricing = new FormalCheckoutRoomPricingProducer(coordinator, () -> NOW).validate(command).get(10, TimeUnit.SECONDS);
        final Facts facts = new Facts(Phase.VALIDATED_PAYMENT_CONFIRM,
            new Submission("MF01", command.submissionId, command.idempotencyKey, command.requestFingerprint, "CONFIRM-1", Instant.parse(AT)),
            new SecurityEvidence("PAD-01", Revision.numeric(1), "SESSION-01", Revision.numeric(1), "STAFF-1", "OWNER-1", Revision.numeric(1)),
            pricing.validatedIntentRef(), pricing.validatedIntentHash(), pricing.validatedIntentJson(), pricing.channelId(), pricing.sourceIdentity(),
            pricing.quote(), pricing.discountDecision(), new Tender("CASH", TenderKind.CASH, SettlementEvidenceMode.CASH_COUNTED,
                "CASH-1", 17_400, 17_400L, 0L),
            new BusinessDay("DAY-1", LocalDate.parse("2026-10-05"), Revision.numeric(1), "CUTOFF-1", "0001", "DAY-1", 0, 1));
        final List<StoreKernelContract.AggregateReadDependency> dependencies = new ArrayList<>(pricing.dependencies());
        for (String[] key : List.of(new String[]{"DEVICE_AUTHORIZATION", "PAD-01"}, new String[]{"OWNER_AUTHORIZATION", "OWNER-1"},
                new String[]{"STAFF_SESSION", "SESSION-01"}, new String[]{"POS_TENDER_POLICY", "MF01"}, new String[]{"BUSINESS_DAY", "DAY-1"})) {
            dependencies.add(new StoreKernelContract.AggregateReadDependency(key[0], key[1], 1));
        }
        final var mapping = FormalCheckoutRecords.map(facts);
        coordinator.commit(FormalCheckoutCommitFactory.create(command, mapping, dependencies, NOW + 60_000)).get(10, TimeUnit.SECONDS);
        final String orderId = mapping.order().orderId();
        final String frozenJson = database.storeKernelDao().readAggregate("MF01", "ORDER", orderId).stateJson;
        final var before = new FormalCanonicalOrderReadProducer(coordinator, "MF01").readOrder(orderId).get(10, TimeUnit.SECONDS);
        assertOrder(before, orderId);

        // The latest catalog loses its option section and changes prices; historical reads must remain independent of it.
        admin.getJSONObject("snapshot").remove("optionCenter");
        admin.getJSONObject("snapshot").getJSONObject("catalog").getJSONArray("products").getJSONObject(0).put("basePrice", "999.00");
        admin.put("revision", 8).put("adminFingerprint", "ADMIN-8");
        assertEquals(1, database.storeKernelDao().compareAndSetAggregate("MF01", "ADMIN_ACTIVE_CONFIGURATION", "MF01", 1, 2,
            admin.toString(), StoreKernelContract.sha256(admin.toString()), AT));
        intent.getJSONArray("lines").getJSONObject(0).getJSONArray("comboSelections").getJSONObject(0)
            .getJSONArray("optionSelections").getJSONObject(0).put("optionIds", new JSONArray().put("oat"));
        close();
        open();
        final var producer = new FormalCanonicalOrderReadProducer(coordinator, "MF01");
        final var detail = producer.readOrder(orderId).get(10, TimeUnit.SECONDS);
        final var listed = producer.readOrders(10).get(10, TimeUnit.SECONDS).get(0);
        assertOrder(detail, orderId);
        assertOrder(listed, orderId);
        assertEquals(frozenJson, database.storeKernelDao().readAggregate("MF01", "ORDER", orderId).stateJson);
        assertEquals(FormalCanonicalOrderReadProducer.toJson(before).toString(), FormalCanonicalOrderReadProducer.toJson(detail).toString());
        assertEquals(17_400L, new JSONObject(database.storeKernelDao().readAggregate("MF01", "PAYMENT", mapping.payment().paymentId()).stateJson).getLong("amountMinor"));
    }

    private static void assertOrder(FormalCanonicalOrderReadProducer.CanonicalOrder order, String orderId) {
        assertEquals(orderId, order.orderId());
        assertEquals("0001", order.displayNumber());
        assertEquals("SUB-COMBO", order.submissionId());
        assertEquals("IDEMP-COMBO", order.idempotencyKey());
        assertEquals(17_400L, order.recognizedAmountMinor());
        assertEquals(2, order.items().get(0).quantity());
        assertEquals(6_100L, order.items().get(0).unitMinor());
        final var children = order.items().get(0).comboSelections();
        assertEquals("main", children.get(0).poolId()); assertEquals("addon", children.get(1).poolId());
        assertEquals("p1", children.get(0).productId()); assertEquals("p1", children.get(1).productId());
        assertEquals(List.of("soy"), children.get(0).optionSelections().get(0).optionIds());
        assertEquals(List.of("oat"), children.get(1).optionSelections().get(0).optionIds());
        assertEquals(List.of("oat"), order.items().get(1).optionSelections().get(0).optionIds());
        assertThrows(UnsupportedOperationException.class, children.get(0).optionSelections()::clear);
    }
    private void seed(String type, String id, JSONObject state) {
        final String json = state.toString();
        database.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity("MF01", type, id, 1, json, StoreKernelContract.sha256(json), AT));
    }
    private static FormalBusinessCommandContract.CommandEnvelope command(JSONObject intent, FormalQuoteRoomProducer.CreatedQuote quote) throws Exception {
        return FormalBusinessCommandContract.parseCommand(new JSONObject().put("protocolVersion", 1)
            .put("type", "mfp.store-kernel.command.v1").put("schema", "mfp.store-kernel.command.v1")
            .put("requestId", "REQ-COMBO").put("storeId", "MF01").put("deviceId", "PAD-01").put("staffSessionRef", "SESSION-01")
            .put("submissionId", "SUB-COMBO").put("idempotencyKey", "IDEMP-COMBO").put("commandType", "CHECKOUT_PAYMENT_CONFIRM")
            .put("expectedRevision", quote.quote().revision().value()).put("createdAt", AT)
            .put("payload", new JSONObject().put("intent", intent).put("review", new JSONObject()
                .put("channelId", "WALK_IN").put("tenderId", "CASH").put("quoteRef", quote.quote().quoteRef())
                .put("formalRevision", quote.quote().revision().value()).put("formalTotalDueMinor", 17_400)
                .put("formalDiscountMinor", 0).put("cashReceivedMinor", 17_400).put("changeMinor", 0)
                .put("studentDiscountIntent", JSONObject.NULL).put("sourceIdentity", new JSONObject()))).toString());
    }
}
