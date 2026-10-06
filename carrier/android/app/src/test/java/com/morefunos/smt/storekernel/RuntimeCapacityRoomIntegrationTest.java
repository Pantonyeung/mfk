package com.morefunos.smt.storekernel;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;

import androidx.room.Room;

import com.morefunos.smt.storekernel.business.FormalBusinessCommandBridgeController;
import com.morefunos.smt.storekernel.business.FormalRuntimeCapacityAuthority;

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
public final class RuntimeCapacityRoomIntegrationTest {
    private static final String DATABASE = "mfp-runtime-capacity.db";
    private static final String AT = "2026-10-06T02:00:00Z";
    private static final long NOW = Instant.parse(AT).toEpochMilli();
    private static final String DAY_ID = "BUSINESS-DAY-2026-10-06";

    private Context context;
    private StoreKernelDatabase database;
    private StoreKernelTransactionCoordinator coordinator;
    private FormalBusinessCommandBridgeController controller;
    private LinkedBlockingQueue<String> notifications;

    @Before public void setUp() throws Exception {
        context = RuntimeEnvironment.getApplication();
        context.deleteDatabase(DATABASE);
        open();
        seed("ADMIN_ACTIVE_CONFIGURATION", "MF01", 1, adminState());
        seed("POS_TENDER_POLICY", "MF01", 1, tenderPolicy());
        seed("DEVICE_AUTHORIZATION", "PAD-01", 1, deviceState());
        seed("OWNER_AUTHORIZATION", "OWNER-AUTH-1", 1, ownerState());
        seed("STAFF_SESSION", "SESSION-01", 1, sessionState());
    }

    @After public void tearDown() {
        close();
        context.deleteDatabase(DATABASE);
    }

    @Test public void runtimeCapacityIsCanonicalIdempotentRestorableAndReloadable() throws Exception {
        submit(capacitySet("CAP-SET-1", 0, true, 10));
        awaitCommitted();
        JSONObject capacity = readCapacity();
        assertTrue(capacity.getBoolean("initialized"));
        assertEquals(1L, capacity.getLong("revision"));
        assertPool(capacity, 10, 0, 10);

        final JSONObject orderCommand = customerCommand("ORDER-REQ-1", "SUB-ORDER-1", "IDEMP-ORDER-1");
        submit(orderCommand);
        final JSONObject first = await("mfp.store-kernel.submission.result.v1");
        assertEquals("COMMITTED", first.getString("state"));
        final String orderId = first.getString("orderRef");
        assertPool(readCapacity(), 10, 2, 8);

        // Receipt-first retry cannot deduct twice.
        submit(orderCommand);
        final JSONObject retry = await("mfp.store-kernel.submission.result.v1");
        assertEquals("COMMITTED", retry.getString("state"));
        assertEquals(orderId, retry.getString("orderRef"));
        assertPool(readCapacity(), 10, 2, 8);

        final JSONObject rawOrder = new JSONObject(
            database.storeKernelDao().readAggregate("MF01", "ORDER", orderId).stateJson
        );
        assertEquals("PAY_AT_STORE", rawOrder.getJSONObject("paymentIntent").getString("method"));
        assertEquals("DUE_AT_STORE", rawOrder.getString("paymentState"));
        assertEquals(0L, rawOrder.getLong("recognizedAmountMinor"));
        assertEquals(0, coordinator.listAggregates("MF01", "PAYMENT", 20).get(5, TimeUnit.SECONDS).size());

        final JSONObject cancel = command(
            "CANCEL-REQ-1", "CANCEL-SUB-1", "CANCEL-IDEMP-1", "ORDER_CANCEL", 1,
            new JSONObject().put("orderId", orderId).put("reason", "客人取消")
        );
        submit(cancel);
        final JSONObject cancelled = await("mfp.store-kernel.submission.result.v1");
        assertEquals("COMMITTED", cancelled.getString("state"));
        assertPool(readCapacity(), 10, 0, 10);

        // Exact same cancel retry is receipt-first and cannot restore twice.
        submit(cancel);
        final JSONObject cancelRetry = await("mfp.store-kernel.submission.result.v1");
        assertEquals("COMMITTED", cancelRetry.getString("state"));
        assertPool(readCapacity(), 10, 0, 10);

        submit(command(
            "CORRECT-REQ-1", "CORRECT-SUB-1", "CORRECT-IDEMP-1", "CAPACITY_POOL_CORRECT", 3,
            new JSONObject().put("poolId", "CAP01").put("remainingQuantity", 7).put("reason", "現場盤點")
        ));
        awaitCommitted();
        submit(command(
            "OVERRIDE-REQ-1", "OVERRIDE-SUB-1", "OVERRIDE-IDEMP-1", "CAPACITY_OVERRIDE_CREATE", 4,
            new JSONObject().put("poolId", "CAP01").put("scope", "OWN_PLATFORM").put("quantity", 2).put("reason", "臨時加量")
        ));
        awaitCommitted();
        capacity = readCapacity();
        assertPool(capacity, 10, 0, 9);
        assertEquals(2, capacity.getJSONArray("pools").getJSONObject(0).getJSONArray("audit").length());

        // Admin eligibility does not itself enable runtime capacity; MFP can disable it locally.
        submit(capacitySet("CAP-DISABLE-1", 5, false, 10));
        awaitCommitted();
        capacity = readCapacity();
        assertEquals(6L, capacity.getLong("revision"));
        assertTrue(capacity.getJSONArray("pools").getJSONObject(0).getBoolean("ownPlatformAccepting"));

        final JSONObject second = customerCommand("ORDER-REQ-2", "SUB-ORDER-2", "IDEMP-ORDER-2");
        submit(second);
        assertEquals("COMMITTED", await("mfp.store-kernel.submission.result.v1").getString("state"));
        assertEquals(6L, readCapacity().getLong("revision"));
        assertPool(readCapacity(), 10, 0, 9);

        // A pool not authorized by Admin cannot be opened by MFP.
        submit(command(
            "BAD-POOL-REQ", "BAD-POOL-SUB", "BAD-POOL-IDEMP", "CAPACITY_RUNTIME_SET", 6,
            new JSONObject().put("poolId", "CAP99").put("enabled", true).put("initialQuantity", 99)
        ));
        final JSONObject denied = await("mfp.store-kernel.submission.result.v1");
        assertEquals("REJECTED", denied.getString("state"));
        assertEquals("MFP_RUNTIME_CAPACITY_NOT_ELIGIBLE", denied.getString("rejectionCode"));

        final String beforeRestart = database.storeKernelDao()
            .readAggregate("MF01", FormalRuntimeCapacityAuthority.AGGREGATE_TYPE, DAY_ID).stateJson;
        close();
        open();
        final String afterRestart = database.storeKernelDao()
            .readAggregate("MF01", FormalRuntimeCapacityAuthority.AGGREGATE_TYPE, DAY_ID).stateJson;
        assertEquals(beforeRestart, afterRestart);
        capacity = readCapacity();
        assertEquals(6L, capacity.getLong("revision"));
        assertPool(capacity, 10, 0, 9);
    }

    @Test public void uninitializedAndExhaustedCapacityFailClosed() throws Exception {
        final JSONObject order = customerCommand("ORDER-REQ-U", "SUB-ORDER-U", "IDEMP-ORDER-U");
        submit(order);
        final JSONObject uninitialized = await("mfp.store-kernel.submission.result.v1");
        assertEquals("UNKNOWN", uninitialized.getString("state"));
        assertEquals(0, coordinator.listAggregates("MF01", "ORDER", 20).get(5, TimeUnit.SECONDS).size());

        submit(capacitySet("CAP-SET-ZERO", 0, true, 0));
        awaitCommitted();
        submit(customerCommand("ORDER-REQ-Z", "SUB-ORDER-Z", "IDEMP-ORDER-Z"));
        final JSONObject exhausted = await("mfp.store-kernel.submission.result.v1");
        assertEquals("UNKNOWN", exhausted.getString("state"));
        assertEquals(0, coordinator.listAggregates("MF01", "ORDER", 20).get(5, TimeUnit.SECONDS).size());
    }

    private JSONObject readCapacity() throws Exception {
        final JSONObject request = new JSONObject()
            .put("protocolVersion", 1)
            .put("type", "mfp.store-kernel.capacity.read.v1")
            .put("requestId", "CAP-READ-" + System.nanoTime())
            .put("storeId", "MF01")
            .put("deviceId", "PAD-01")
            .put("staffSessionRef", "SESSION-01");
        assertEquals("accepted", new JSONObject(controller.handle(request.toString())).getString("status"));
        return await("mfp.store-kernel.capacity.read.result.v1");
    }

    private static void assertPool(JSONObject read, long initial, long used, long remaining) throws Exception {
        final JSONObject pool = read.getJSONArray("pools").getJSONObject(0);
        assertEquals("CAP01", pool.getString("poolId"));
        assertEquals(initial, pool.getLong("initialQuantity"));
        assertEquals(used, pool.getLong("usedQuantity"));
        assertEquals(remaining, pool.getLong("remainingQuantity"));
    }

    private JSONObject capacitySet(String id, long expectedRevision, boolean enabled, long initial) throws Exception {
        return command(
            id + "-REQ", id + "-SUB", id + "-IDEMP", "CAPACITY_RUNTIME_SET", expectedRevision,
            new JSONObject().put("poolId", "CAP01").put("enabled", enabled).put("initialQuantity", initial)
        );
    }

    private JSONObject customerCommand(String requestId, String submissionId, String idempotencyKey) throws Exception {
        final JSONObject intent = new JSONObject()
            .put("schema", "mfp.ordering.intent.draft.v1")
            .put("draftOnly", true)
            .put("checkoutReady", true)
            .put("pricing", "LOCAL_PREVIEW_FROM_PUBLISHED_FACTS")
            .put("serviceMode", "takeaway")
            .put("lines", new JSONArray().put(new JSONObject()
                .put("cartLineId", "P1-LINE")
                .put("kind", "PRODUCT")
                .put("productId", "p1")
                .put("quantity", 2)
                .put("serviceMode", "takeaway")
                .put("optionSelections", new JSONArray())
                .put("comboSelections", new JSONArray())));
        return command(
            requestId, submissionId, idempotencyKey, "EXTERNAL_CUSTOMER_ORDER_ADMIT", 7,
            new JSONObject()
                .put("source", "MORE_FUN_APP")
                .put("customerDisplayName", "陳小姐")
                .put("phone", "91234567")
                .put("paymentMethod", "PAY_AT_STORE")
                .put("paymentEvidenceReview", "NOT_REQUIRED")
                .put("previewAmountMinor", 10_000L)
                .put("customerMenuRevision", "7")
                .put("intent", intent)
        );
    }

    private JSONObject command(
        String requestId,
        String submissionId,
        String idempotencyKey,
        String commandType,
        Object expectedRevision,
        JSONObject payload
    ) throws Exception {
        return new JSONObject()
            .put("protocolVersion", 1)
            .put("type", "mfp.store-kernel.command.v1")
            .put("schema", "mfp.store-kernel.command.v1")
            .put("requestId", requestId)
            .put("storeId", "MF01")
            .put("deviceId", "PAD-01")
            .put("staffSessionRef", "SESSION-01")
            .put("submissionId", submissionId)
            .put("idempotencyKey", idempotencyKey)
            .put("commandType", commandType)
            .put("expectedRevision", expectedRevision)
            .put("createdAt", AT)
            .put("payload", payload);
    }

    private void submit(JSONObject command) throws Exception {
        assertEquals("accepted", new JSONObject(controller.handle(command.toString())).getString("status"));
    }

    private JSONObject awaitCommitted() throws Exception {
        final JSONObject result = await("mfp.store-kernel.submission.result.v1");
        assertEquals(result.toString(), "COMMITTED", result.getString("state"));
        return result;
    }

    private JSONObject await(String type) throws Exception {
        final String raw = notifications.poll(5, TimeUnit.SECONDS);
        assertNotNull("missing native notification", raw);
        final JSONObject value = new JSONObject(raw);
        assertEquals(type, value.getString("type"));
        return value;
    }

    private void open() {
        database = StoreKernelDatabase.configure(
            Room.databaseBuilder(context, StoreKernelDatabase.class, DATABASE).allowMainThreadQueries()
        ).build();
        coordinator = new StoreKernelTransactionCoordinator(
            database, StoreKernelTransactionCoordinator.FailurePoint.NONE, () -> NOW
        );
        notifications = new LinkedBlockingQueue<>();
        controller = FormalBusinessCommandBridgeController.createBound(
            coordinator, notifications::add, () -> NOW, 60_000L
        );
    }

    private void close() {
        if (controller != null) controller.close();
        if (coordinator != null) coordinator.close();
        if (database != null && database.isOpen()) database.closeStoreKernel();
        controller = null;
        coordinator = null;
        database = null;
    }

    private void seed(String type, String id, long revision, String state) {
        database.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity(
            "MF01", type, id, revision, state, StoreKernelContract.sha256(state), AT
        ));
    }

    private static String adminState() throws Exception {
        final JSONObject snapshot = new JSONObject()
            .put("catalog", new JSONObject()
                .put("categories", new JSONArray().put(new JSONObject()
                    .put("id", "food").put("name", "Food").put("active", true)))
                .put("products", new JSONArray().put(new JSONObject()
                    .put("id", "p1").put("name", "P1").put("categoryId", "food").put("active", true)
                    .put("basePrice", "50.00").put("takeawayAdjustment", "0.00")
                    .put("modifierGroupIds", new JSONArray())))
                .put("combos", new JSONArray())
                .put("comboPools", new JSONArray()))
            .put("storeSettings", new JSONObject().put("currency", "HKD").put("timezone", "Asia/Hong_Kong"))
            .put("businessDay", new JSONObject().put("cutoff", "05:00"))
            .put("capacity", new JSONObject()
                .put("pools", new JSONArray().put(new JSONObject()
                    .put("id", "CAP01")
                    .put("name", "紫米")
                    .put("active", true)
                    .put("initialQty", 999)
                    .put("productIds", new JSONArray().put("p1"))
                    .put("firstPartyStopAt", 0)
                    .put("thirdPartyStopAt", 0))));
        return new JSONObject()
            .put("schema", "MFK_ADMIN_CONFIG_SYNC_V1")
            .put("storeId", "MF01")
            .put("revision", 7)
            .put("publishedAt", AT)
            .put("adminFingerprint", "ADMIN-7")
            .put("fingerprint", "fnv1a32:12345678")
            .put("snapshot", snapshot)
            .toString();
    }

    private static String tenderPolicy() throws Exception {
        return new JSONObject()
            .put("schema", "mfp.pos-tender-policy.v1")
            .put("storeId", "MF01")
            .put("revision", 1)
            .put("tenders", new JSONArray().put(new JSONObject()
                .put("id", "CASH").put("label", "Cash").put("enabled", true).put("kind", "CASH")))
            .toString();
    }

    private static String deviceState() throws Exception {
        return new JSONObject().put("schema", "mfp.device-authorization.v1")
            .put("storeId", "MF01").put("deviceId", "PAD-01").put("revision", 1)
            .put("status", "AUTHORIZED").toString();
    }

    private static String ownerState() throws Exception {
        return new JSONObject().put("schema", "mfp.owner-authorization.v1")
            .put("storeId", "MF01").put("ownerAuthorizationRef", "OWNER-AUTH-1")
            .put("deviceId", "PAD-01").put("revision", 1).put("status", "AUTHORIZED").toString();
    }

    private static String sessionState() throws Exception {
        return new JSONObject().put("schema", "mfp.staff-session.v1")
            .put("storeId", "MF01").put("deviceId", "PAD-01").put("staffSessionRef", "SESSION-01")
            .put("staffId", "STAFF-01").put("displayName", "Frontline").put("role", "STAFF").put("scope", "STORE")
            .put("permissions", new JSONArray()).put("state", "AUTHENTICATED").put("staffStatus", "ACTIVE")
            .put("issuedAtEpochMs", NOW - 60_000L).put("expiresAtEpochMs", NOW + 60_000L).put("revision", 1)
            .put("ownerAuthorizationRef", "OWNER-AUTH-1").put("ownerAuthorizationRevision", 1)
            .put("ownerAuthorizationDeviceId", "PAD-01").toString();
    }
}
