package com.morefunos.smt.storekernel;

import static org.junit.Assert.assertEquals;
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
    private Context context;
    private StoreKernelDatabase database;
    private StoreKernelTransactionCoordinator coordinator;

    @Before
    public void setUp() {
        context = RuntimeEnvironment.getApplication();
        database = StoreKernelDatabase.configure(
            Room.inMemoryDatabaseBuilder(context, StoreKernelDatabase.class).allowMainThreadQueries()
        ).build();
        coordinator = new StoreKernelTransactionCoordinator(database);
    }

    @After
    public void tearDown() {
        if (coordinator != null) coordinator.close();
        if (database != null && database.isOpen()) database.closeStoreKernel();
    }

    @Test
    public void enumeratesOnlyOrdersWithBoundedDeterministicOrdering() throws Exception {
        seed(database, "ORDER", "ORDER-B", 2, order("ORDER-B", 2, "2026-10-04T10:00:00Z"), "2026-10-04T10:05:00Z");
        seed(database, "ORDER", "ORDER-A", 4, order("ORDER-A", 4, "2026-10-04T10:00:00Z"), "2026-10-04T10:05:00Z");
        seed(database, "ORDER", "ORDER-OLD", 1, order("ORDER-OLD", 1, "2026-10-04T09:00:00Z"), "2026-10-04T09:05:00Z");
        seed(database, "PAYMENT", "PAYMENT-NEW", 1, "{}", "2026-10-04T10:06:00Z");

        final FormalCanonicalOrderReadProducer producer = new FormalCanonicalOrderReadProducer(coordinator, "MF01");
        final List<FormalCanonicalOrderReadProducer.CanonicalOrder> rows =
            producer.readOrders(2).get(5, TimeUnit.SECONDS);

        assertEquals(List.of("ORDER-A", "ORDER-B"), rows.stream().map(
            FormalCanonicalOrderReadProducer.CanonicalOrder::orderId
        ).toList());
        assertThrows(IllegalArgumentException.class, () -> producer.readOrders(257));
    }

    @Test
    public void fileBackedRestartKeepsCanonicalOrderIdentityAndMoney() throws Exception {
        final String name = "mfp-canonical-order-read-restart.db";
        context.deleteDatabase(name);
        StoreKernelDatabase first = null;
        StoreKernelTransactionCoordinator firstCoordinator = null;
        StoreKernelDatabase reopened = null;
        StoreKernelTransactionCoordinator reopenedCoordinator = null;
        try {
            first = StoreKernelDatabase.configure(
                Room.databaseBuilder(context, StoreKernelDatabase.class, name).allowMainThreadQueries()
            ).build();
            firstCoordinator = new StoreKernelTransactionCoordinator(first);
            seed(first, "ORDER", "ORDER-RESTART", 7, order("ORDER-RESTART", 7, "2026-10-04T11:00:00Z"), "2026-10-04T11:01:00Z");

            final FormalCanonicalOrderReadProducer.CanonicalOrder before =
                new FormalCanonicalOrderReadProducer(firstCoordinator, "MF01")
                    .readOrder("ORDER-RESTART").get(5, TimeUnit.SECONDS);
            assertEquals(5100L, before.recognizedAmountMinor());
            assertEquals("CASH", before.effectiveTenderId());

            firstCoordinator.close();
            firstCoordinator = null;
            first.closeStoreKernel();
            first = null;

            reopened = StoreKernelDatabase.configure(
                Room.databaseBuilder(context, StoreKernelDatabase.class, name).allowMainThreadQueries()
            ).build();
            reopenedCoordinator = new StoreKernelTransactionCoordinator(reopened);
            final FormalCanonicalOrderReadProducer producer =
                new FormalCanonicalOrderReadProducer(reopenedCoordinator, "MF01");

            final FormalCanonicalOrderReadProducer.CanonicalOrder after =
                producer.readOrder("ORDER-RESTART").get(5, TimeUnit.SECONDS);
            assertEquals("ORDER-RESTART", after.orderId());
            assertEquals(7L, after.revision());
            assertEquals(5100L, after.recognizedAmountMinor());
            assertEquals("CASH", after.effectiveTenderId());
            assertEquals("少飯", after.items().get(0).options().get(0));
            assertEquals("ORDER-RESTART", producer.readOrders().get(5, TimeUnit.SECONDS).get(0).orderId());
        } finally {
            if (firstCoordinator != null) firstCoordinator.close();
            if (first != null && first.isOpen()) first.closeStoreKernel();
            if (reopenedCoordinator != null) reopenedCoordinator.close();
            if (reopened != null && reopened.isOpen()) reopened.closeStoreKernel();
            context.deleteDatabase(name);
        }
    }

    private static void seed(
        StoreKernelDatabase target,
        String type,
        String id,
        long revision,
        String stateJson,
        String updatedAt
    ) {
        target.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity(
            "MF01",
            type,
            id,
            revision,
            stateJson,
            StoreKernelContract.sha256(stateJson),
            updatedAt
        ));
    }

    private static String order(String orderId, long revision, String createdAt) throws Exception {
        return new JSONObject()
            .put("schema", "mfp.canonical-order.v1")
            .put("storeId", "MF01")
            .put("orderId", orderId)
            .put("displayNumber", orderId.equals("ORDER-RESTART") ? "099" : orderId.substring(orderId.length() - 1))
            .put("source", "WALK_IN")
            .put("createdAt", createdAt)
            .put("revision", revision)
            .put("lifecycleState", "ACTIVE")
            .put("fulfillmentState", "IN_PROGRESS")
            .put("effectiveTenderId", "CASH")
            .put("recognizedAmountMinor", orderId.equals("ORDER-RESTART") ? 5100 : 5000)
            .put("outstandingAmountMinor", 0)
            .put("serviceMode", "TAKEAWAY")
            .put("items", new JSONArray().put(new JSONObject()
                .put("lineId", "LINE-1")
                .put("productId", "P1")
                .put("name", "紫米飯團")
                .put("quantity", 1)
                .put("unitMinor", orderId.equals("ORDER-RESTART") ? 5100 : 5000)
                .put("options", new JSONArray().put("少飯"))))
            .put("adjustments", new JSONArray())
            .toString();
    }
}
