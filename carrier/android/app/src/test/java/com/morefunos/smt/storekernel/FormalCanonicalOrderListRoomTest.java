package com.morefunos.smt.storekernel;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import android.content.Context;

import androidx.room.Room;

import com.morefunos.smt.storekernel.business.FormalCanonicalOrderReadProducer;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.util.List;
import java.util.concurrent.TimeUnit;

@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 30)
public final class FormalCanonicalOrderListRoomTest {
    private StoreKernelDatabase database;
    private StoreKernelTransactionCoordinator coordinator;

    @Before
    public void setUp() throws Exception {
        final Context context = RuntimeEnvironment.getApplication();
        database = StoreKernelDatabase.configure(
            Room.inMemoryDatabaseBuilder(context, StoreKernelDatabase.class).allowMainThreadQueries()
        ).build();
        coordinator = new StoreKernelTransactionCoordinator(database);
        seed("MF01", "ORDER-B", 2, "2026-10-04T10:02:00Z", "002");
        seed("MF01", "ORDER-A", 3, "2026-10-04T10:02:00Z", "001");
        seed("MF01", "ORDER-C", 1, "2026-10-04T10:01:00Z", "003");
        seed("MF02", "ORDER-OTHER", 9, "2026-10-04T10:03:00Z", "999");
    }

    @After
    public void tearDown() {
        coordinator.close();
        database.closeStoreKernel();
    }

    @Test
    public void listsSameStoreOrdersWithDeterministicBoundedOrdering() throws Exception {
        final List<FormalCanonicalOrderReadProducer.CanonicalOrder> orders =
            new FormalCanonicalOrderReadProducer(coordinator, "MF01")
                .readOrders(2)
                .get(5, TimeUnit.SECONDS);

        assertEquals(2, orders.size());
        assertEquals("ORDER-A", orders.get(0).orderId());
        assertEquals("ORDER-B", orders.get(1).orderId());
        assertEquals(3L, orders.get(0).revision());
        assertEquals(5_000L, orders.get(0).recognizedAmountMinor());
        assertEquals("LESS_RICE", orders.get(0).items().get(0).options().get(0));
        assertEquals("A_SET", orders.get(0).items().get(0).combo());
    }

    @Test
    public void isolatesStoresAndKeepsMissingDetailHonest() throws Exception {
        final FormalCanonicalOrderReadProducer producer =
            new FormalCanonicalOrderReadProducer(coordinator, "MF01");

        final List<FormalCanonicalOrderReadProducer.CanonicalOrder> orders =
            producer.readOrders(100).get(5, TimeUnit.SECONDS);
        assertEquals(3, orders.size());
        assertEquals("ORDER-A", producer.readOrder("ORDER-A").get(5, TimeUnit.SECONDS).orderId());
        assertNull(producer.readOrder("ORDER-OTHER").get(5, TimeUnit.SECONDS));
        assertNull(producer.readOrder("ORDER-MISSING").get(5, TimeUnit.SECONDS));
    }

    @Test
    public void rejectsUnboundedListRequests() {
        final FormalCanonicalOrderReadProducer producer =
            new FormalCanonicalOrderReadProducer(coordinator, "MF01");
        assertEquals(
            "MFP_ORDER_LIST_LIMIT_INVALID",
            assertThrows(IllegalArgumentException.class, () -> producer.readOrders(0)).getMessage()
        );
        assertEquals(
            "MFP_ORDER_LIST_LIMIT_INVALID",
            assertThrows(IllegalArgumentException.class, () -> producer.readOrders(201)).getMessage()
        );
    }

    @Test
    public void preservesOrderEnumerationAcrossRoomRemount() throws Exception {
        final Context context = RuntimeEnvironment.getApplication();
        final String databaseName = "mfp-canonical-order-read-remount-test.db";
        context.deleteDatabase(databaseName);

        StoreKernelDatabase first = null;
        StoreKernelTransactionCoordinator firstCoordinator = null;
        StoreKernelDatabase second = null;
        StoreKernelTransactionCoordinator secondCoordinator = null;
        try {
            first = StoreKernelDatabase.configure(
                Room.databaseBuilder(context, StoreKernelDatabase.class, databaseName)
                    .allowMainThreadQueries()
            ).build();
            firstCoordinator = new StoreKernelTransactionCoordinator(first);
            final String stateJson = order("MF01", "ORDER-REMOUNT", 7, "007").toString();
            first.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity(
                "MF01",
                "ORDER",
                "ORDER-REMOUNT",
                7,
                stateJson,
                StoreKernelContract.sha256(stateJson),
                "2026-10-04T10:07:00Z"
            ));
            assertEquals(
                "ORDER-REMOUNT",
                new FormalCanonicalOrderReadProducer(firstCoordinator, "MF01")
                    .readOrders(100)
                    .get(5, TimeUnit.SECONDS)
                    .get(0)
                    .orderId()
            );

            firstCoordinator.close();
            firstCoordinator = null;
            first.closeStoreKernel();
            first = null;

            second = StoreKernelDatabase.configure(
                Room.databaseBuilder(context, StoreKernelDatabase.class, databaseName)
                    .allowMainThreadQueries()
            ).build();
            secondCoordinator = new StoreKernelTransactionCoordinator(second);
            final List<FormalCanonicalOrderReadProducer.CanonicalOrder> afterRemount =
                new FormalCanonicalOrderReadProducer(secondCoordinator, "MF01")
                    .readOrders(100)
                    .get(5, TimeUnit.SECONDS);

            assertEquals(1, afterRemount.size());
            assertEquals("ORDER-REMOUNT", afterRemount.get(0).orderId());
            assertEquals(7L, afterRemount.get(0).revision());
            assertEquals("LESS_RICE", afterRemount.get(0).items().get(0).options().get(0));
            assertEquals("A_SET", afterRemount.get(0).items().get(0).combo());
        } finally {
            if (firstCoordinator != null) firstCoordinator.close();
            if (first != null && first.isOpen()) first.closeStoreKernel();
            if (secondCoordinator != null) secondCoordinator.close();
            if (second != null && second.isOpen()) second.closeStoreKernel();
            context.deleteDatabase(databaseName);
        }
    }

    private void seed(
        String storeId,
        String orderId,
        long revision,
        String updatedAt,
        String displayNumber
    ) throws Exception {
        final String stateJson = order(storeId, orderId, revision, displayNumber).toString();
        database.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity(
            storeId,
            "ORDER",
            orderId,
            revision,
            stateJson,
            StoreKernelContract.sha256(stateJson),
            updatedAt
        ));
    }

    private static JSONObject order(
        String storeId,
        String orderId,
        long revision,
        String displayNumber
    ) throws Exception {
        return new JSONObject()
            .put("schema", "mfp.canonical-order.v1")
            .put("storeId", storeId)
            .put("orderId", orderId)
            .put("displayNumber", displayNumber)
            .put("source", "WALK_IN")
            .put("createdAt", "2026-10-04T10:00:00Z")
            .put("revision", revision)
            .put("lifecycleState", "ACTIVE")
            .put("fulfillmentState", "IN_PROGRESS")
            .put("effectiveTenderId", "CASH")
            .put("recognizedAmountMinor", 5_000)
            .put("outstandingAmountMinor", 0)
            .put("refundableAmountMinor", 5_000)
            .put("serviceMode", "TAKEAWAY")
            .put("items", new JSONArray().put(new JSONObject()
                .put("lineId", "LINE-1")
                .put("productId", "P1")
                .put("name", "Rice Ball")
                .put("quantity", 1)
                .put("unitMinor", 5_000)
                .put("options", new JSONArray().put("LESS_RICE"))
                .put("combo", "A_SET")))
            .put("adjustments", new JSONArray());
    }
}
