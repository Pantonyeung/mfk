package com.morefunos.smt.storekernel;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;

import android.content.Context;

import androidx.room.Room;

import com.morefunos.smt.storekernel.business.FormalBusinessCommandBridgeController;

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
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 30)
public final class FormalCanonicalOrderReadBridgeIntegrationTest {
    private static final long NOW = Instant.parse("2026-10-04T12:00:00Z").toEpochMilli();

    private StoreKernelDatabase database;
    private StoreKernelTransactionCoordinator coordinator;
    private FormalBusinessCommandBridgeController controller;
    private LinkedBlockingQueue<String> notifications;

    @Before
    public void setUp() throws Exception {
        final Context context = RuntimeEnvironment.getApplication();
        database = StoreKernelDatabase.configure(
            Room.inMemoryDatabaseBuilder(context, StoreKernelDatabase.class).allowMainThreadQueries()
        ).build();
        coordinator = new StoreKernelTransactionCoordinator(database);
        notifications = new LinkedBlockingQueue<>();
        controller = FormalBusinessCommandBridgeController.createBound(
            coordinator,
            notifications::add,
            () -> NOW,
            60_000L
        );
        seed("ORDER", "ORDER-1", 3, order().toString(), "2026-10-04T11:59:00Z");
        seed("PAYMENT", "PAYMENT-1", 1, "{}", "2026-10-04T12:00:00Z");
    }

    @After
    public void tearDown() {
        if (controller != null) controller.close();
        if (coordinator != null) coordinator.close();
        if (database != null && database.isOpen()) database.closeStoreKernel();
    }

    @Test
    public void listsAndReadsCanonicalOrdersWithoutWritingAnyAggregate() throws Exception {
        final int before = database.storeKernelDao().aggregateCount();

        final JSONObject listRequest = new JSONObject()
            .put("protocolVersion", 1)
            .put("type", "mfp.order-operations.orders.read.request.v1")
            .put("requestId", "LIST-1")
            .put("storeId", "MF01");
        assertEquals("accepted", new JSONObject(controller.handle(listRequest.toString())).getString("status"));

        final JSONObject list = await("mfp.order-operations.orders.read.result.v1");
        assertEquals("mfp.order-operations.orders.read.v1", list.getString("schema"));
        assertEquals("MF01", list.getString("storeId"));
        assertEquals("2026-10-04T12:00:00Z", list.getString("readAt"));
        assertEquals(1, list.getJSONArray("orders").length());
        assertEquals("ORDER-1", list.getJSONArray("orders").getJSONObject(0).getString("orderId"));
        assertFalse(list.toString().contains("PAYMENT-1"));

        final JSONObject detailRequest = new JSONObject()
            .put("protocolVersion", 1)
            .put("type", "mfp.canonical-order.read.request.v1")
            .put("requestId", "DETAIL-1")
            .put("storeId", "MF01")
            .put("orderId", "ORDER-1");
        assertEquals("accepted", new JSONObject(controller.handle(detailRequest.toString())).getString("status"));

        final JSONObject detail = await("mfp.canonical-order.read.result.v1");
        assertEquals(true, detail.getBoolean("found"));
        assertEquals("ORDER-1", detail.getString("orderId"));
        assertEquals(5100L, detail.getJSONObject("order").getLong("recognizedAmountMinor"));
        assertEquals("LESS_ICE", detail.getJSONObject("order")
            .getJSONArray("items").getJSONObject(0).getJSONArray("options").getString(0));

        assertEquals(before, database.storeKernelDao().aggregateCount());
        assertEquals(0, database.storeKernelDao().outboxCount());
        assertEquals(0, database.storeKernelDao().receiptCount());
    }

    @Test
    public void missingOrderReturnsFoundFalseAndDoesNotInventData() throws Exception {
        final JSONObject request = new JSONObject()
            .put("protocolVersion", 1)
            .put("type", "mfp.canonical-order.read.request.v1")
            .put("requestId", "DETAIL-MISSING")
            .put("storeId", "MF01")
            .put("orderId", "ORDER-MISSING");

        assertEquals("accepted", new JSONObject(controller.handle(request.toString())).getString("status"));
        final JSONObject detail = await("mfp.canonical-order.read.result.v1");
        assertFalse(detail.getBoolean("found"));
        assertFalse(detail.has("order"));
    }

    private JSONObject await(String type) throws Exception {
        final String raw = notifications.poll(5, TimeUnit.SECONDS);
        assertNotNull("missing native notification", raw);
        final JSONObject value = new JSONObject(raw);
        assertEquals(type, value.getString("type"));
        return value;
    }

    private void seed(String type, String id, long revision, String stateJson, String updatedAt) {
        database.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity(
            "MF01",
            type,
            id,
            revision,
            stateJson,
            StoreKernelContract.sha256(stateJson),
            updatedAt
        ));
    }

    private static JSONObject order() throws Exception {
        return new JSONObject()
            .put("schema", "mfp.canonical-order.v1")
            .put("storeId", "MF01")
            .put("orderId", "ORDER-1")
            .put("displayNumber", "001")
            .put("source", "WALK_IN")
            .put("createdAt", "2026-10-04T11:58:00Z")
            .put("revision", 3)
            .put("lifecycleState", "ACTIVE")
            .put("fulfillmentState", "IN_PROGRESS")
            .put("effectiveTenderId", "CASH")
            .put("recognizedAmountMinor", 5100)
            .put("outstandingAmountMinor", 0)
            .put("serviceMode", "TAKEAWAY")
            .put("items", new JSONArray().put(new JSONObject()
                .put("lineId", "LINE-1")
                .put("productId", "P1")
                .put("name", "紫米飯團")
                .put("quantity", 1)
                .put("unitMinor", 5100)
                .put("options", new JSONArray().put("LESS_ICE"))))
            .put("adjustments", new JSONArray());
    }
}
