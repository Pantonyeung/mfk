package com.morefunos.smt.storekernel;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import androidx.room.Room;

import com.morefunos.smt.storekernel.business.FormalBusinessCommandBridgeController;
import com.morefunos.smt.storekernel.business.FormalCanonicalOrderReadProducer;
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
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 30)
public final class FormalCustomerAdmissionRoomTest {
    private static final String DATABASE = "mfp-customer-formal-admission.db";
    private static final String AT = "2026-10-06T02:00:00Z";
    private static final long NOW = Instant.parse(AT).toEpochMilli();

    private Context context;
    private StoreKernelDatabase database;
    private StoreKernelTransactionCoordinator coordinator;
    private FormalBusinessCommandBridgeController controller;
    private LinkedBlockingQueue<String> notifications;

    @Before public void setUp() throws Exception {
        context = RuntimeEnvironment.getApplication();
        context.deleteDatabase(DATABASE);
        open();
        seed("ADMIN_ACTIVE_CONFIGURATION","MF01",1,adminState());
        seed("POS_TENDER_POLICY","MF01",1,tenderPolicy());
        seed("DEVICE_AUTHORIZATION","PAD-01",1,deviceState());
        seed("OWNER_AUTHORIZATION","OWNER-AUTH-1",1,ownerState());
        seed("STAFF_SESSION","SESSION-01",1,sessionState());
    }

    @After public void tearDown(){
        close();
        context.deleteDatabase(DATABASE);
    }

    private void open(){
        database=StoreKernelDatabase.configure(Room.databaseBuilder(context,StoreKernelDatabase.class,DATABASE)
            .allowMainThreadQueries()).build();
        coordinator=new StoreKernelTransactionCoordinator(database,StoreKernelTransactionCoordinator.FailurePoint.NONE,()->NOW);
        notifications=new LinkedBlockingQueue<>();
        controller=FormalBusinessCommandBridgeController.createBound(coordinator,notifications::add,()->NOW,60_000L);
    }

    private void close(){
        if(controller!=null)controller.close();
        if(coordinator!=null)coordinator.close();
        if(database!=null&&database.isOpen())database.closeStoreKernel();
        controller=null;coordinator=null;database=null;
    }

    @Test public void customerSubmitCommitsOnceAndReloadsFrozenCanonicalFacts() throws Exception {
        final JSONObject command=customerCommand();
        assertEquals("accepted",new JSONObject(controller.handle(command.toString())).getString("status"));
        final JSONObject first=await("mfp.store-kernel.submission.result.v1");
        assertEquals("COMMITTED",first.getString("state"));
        final String orderId=first.getString("orderRef");

        // Exact same submission is receipt-first idempotent and does not allocate a second Order.
        assertEquals("accepted",new JSONObject(controller.handle(command.toString())).getString("status"));
        final JSONObject retry=await("mfp.store-kernel.submission.result.v1");
        assertEquals("COMMITTED",retry.getString("state"));
        assertEquals(orderId,retry.getString("orderRef"));
        assertEquals(1,coordinator.listAggregates("MF01","ORDER",20).get(5,TimeUnit.SECONDS).size());

        final JSONObject raw=new JSONObject(database.storeKernelDao().readAggregate("MF01","ORDER",orderId).stateJson);
        assertEquals(0,raw.getLong("recognizedAmountMinor"));
        assertEquals(17_400L,raw.getLong("outstandingAmountMinor"));
        assertEquals("DUE_AT_STORE",raw.getString("paymentState"));
        assertEquals("PAY_AT_STORE",raw.getJSONObject("paymentIntent").getString("method"));
        assertEquals(0,coordinator.listAggregates("MF01","PAYMENT",20).get(5,TimeUnit.SECONDS).size());

        final FormalCanonicalOrderReadProducer before=new FormalCanonicalOrderReadProducer(coordinator,"MF01");
        final var detail=before.readOrder(orderId).get(5,TimeUnit.SECONDS);
        assertCanonical(detail,orderId);
        assertEquals(orderId,before.readOrders(20).get(5,TimeUnit.SECONDS).get(0).orderId());

        // New menu facts must not rewrite the historical order.
        final JSONObject admin=new JSONObject(adminState());
        admin.getJSONObject("snapshot").getJSONObject("catalog").getJSONArray("products")
            .getJSONObject(0).put("basePrice","999.00");
        admin.put("revision",8).put("adminFingerprint","ADMIN-8");
        assertEquals(1,database.storeKernelDao().compareAndSetAggregate(
            "MF01","ADMIN_ACTIVE_CONFIGURATION","MF01",1,2,admin.toString(),
            StoreKernelContract.sha256(admin.toString()),AT
        ));
        final String frozen=database.storeKernelDao().readAggregate("MF01","ORDER",orderId).stateJson;
        close();
        open();
        final FormalCanonicalOrderReadProducer after=new FormalCanonicalOrderReadProducer(coordinator,"MF01");
        final var reloaded=after.readOrder(orderId).get(5,TimeUnit.SECONDS);
        assertCanonical(reloaded,orderId);
        assertEquals(frozen,database.storeKernelDao().readAggregate("MF01","ORDER",orderId).stateJson);
        assertEquals(FormalCanonicalOrderReadProducer.toJson(detail).toString(),
            FormalCanonicalOrderReadProducer.toJson(reloaded).toString());
    }

    private static void assertCanonical(FormalCanonicalOrderReadProducer.CanonicalOrder order,String orderId){
        assertNotNull(order);
        assertEquals(orderId,order.orderId());
        assertEquals("SUB-CUSTOMER-1",order.submissionId());
        assertEquals("IDEMP-CUSTOMER-1",order.idempotencyKey());
        assertEquals(0L,order.recognizedAmountMinor());
        assertEquals(17_400L,order.outstandingAmountMinor());
        assertEquals(2,order.items().get(0).quantity());
        assertEquals(6_100L,order.items().get(0).unitMinor());
        assertEquals("少飯",order.items().get(0).note());
        assertEquals("main",order.items().get(0).comboSelections().get(0).poolId());
        assertEquals("addon",order.items().get(0).comboSelections().get(1).poolId());
        assertEquals(java.util.List.of("soy"),order.items().get(0).comboSelections().get(0).optionSelections().get(0).optionIds());
        assertEquals(java.util.List.of("oat"),order.items().get(0).comboSelections().get(1).optionSelections().get(0).optionIds());
        assertEquals(java.util.List.of("oat"),order.items().get(1).optionSelections().get(0).optionIds());
    }

    private JSONObject customerCommand() throws Exception {
        final JSONObject combo=new JSONObject(FormalQuoteSelectionResolverTest.comboChildLine(2))
            .put("cartLineId","COMBO-LINE").put("serviceMode","takeaway").put("note","少飯");
        combo.getJSONArray("comboSelections").getJSONObject(0).put("optionSelections",new JSONArray().put(new JSONObject()
            .put("optionSetId","milk").put("optionIds",new JSONArray().put("soy"))));
        final JSONObject ordinary=new JSONObject(FormalQuoteSelectionResolverTest.product("p1",1))
            .put("cartLineId","PRODUCT-LINE").put("serviceMode","takeaway");
        final JSONObject intent=new JSONObject()
            .put("schema","mfp.ordering.intent.draft.v1").put("draftOnly",true).put("checkoutReady",true)
            .put("pricing","LOCAL_PREVIEW_FROM_PUBLISHED_FACTS").put("serviceMode","takeaway")
            .put("lines",new JSONArray().put(combo).put(ordinary));
        return new JSONObject()
            .put("protocolVersion",1).put("type","mfp.store-kernel.command.v1").put("schema","mfp.store-kernel.command.v1")
            .put("requestId","CUSTOMER-REQUEST-1").put("storeId","MF01").put("deviceId","PAD-01")
            .put("staffSessionRef","SESSION-01").put("submissionId","SUB-CUSTOMER-1").put("idempotencyKey","IDEMP-CUSTOMER-1")
            .put("commandType","EXTERNAL_CUSTOMER_ORDER_ADMIT").put("expectedRevision","7").put("createdAt",AT)
            .put("payload",new JSONObject().put("source","MORE_FUN_APP").put("customerDisplayName","陳小姐").put("phone","91234567")
                .put("paymentMethod","PAY_AT_STORE").put("paymentEvidenceReview","NOT_REQUIRED")
                .put("previewAmountMinor",17_400L).put("customerMenuRevision","7").put("intent",intent));
    }

    private JSONObject await(String type) throws Exception {
        final String raw=notifications.poll(5,TimeUnit.SECONDS);
        assertNotNull("missing native notification",raw);
        final JSONObject value=new JSONObject(raw);
        assertEquals(type,value.getString("type"));
        return value;
    }

    private void seed(String type,String id,long revision,String state){
        database.storeKernelDao().insertAggregate(new StoreKernelAggregateEntity(
            "MF01",type,id,revision,state,StoreKernelContract.sha256(state),AT
        ));
    }

    private static String adminState() throws Exception {
        final JSONObject fixture=new JSONObject(FormalQuoteSelectionResolverTest.comboChildFixture());
        fixture.put("storeSettings",new JSONObject().put("currency","HKD").put("timezone","Asia/Hong_Kong"));
        fixture.put("businessDay",new JSONObject().put("cutoff","05:00"));
        return new JSONObject().put("schema","MFK_ADMIN_CONFIG_SYNC_V1").put("storeId","MF01")
            .put("revision",7).put("publishedAt",AT).put("adminFingerprint","ADMIN-7").put("fingerprint","fnv1a32:12345678")
            .put("snapshot",fixture).toString();
    }

    private static String tenderPolicy() throws Exception {
        return new JSONObject().put("schema","mfp.pos-tender-policy.v1").put("storeId","MF01").put("revision",1)
            .put("tenders",new JSONArray().put(new JSONObject().put("id","CASH").put("label","Cash").put("enabled",true).put("kind","CASH"))).toString();
    }
    private static String deviceState() throws Exception {
        return new JSONObject().put("schema","mfp.device-authorization.v1").put("storeId","MF01").put("deviceId","PAD-01")
            .put("revision",1).put("status","AUTHORIZED").toString();
    }
    private static String ownerState() throws Exception {
        return new JSONObject().put("schema","mfp.owner-authorization.v1").put("storeId","MF01").put("ownerAuthorizationRef","OWNER-AUTH-1")
            .put("deviceId","PAD-01").put("revision",1).put("status","AUTHORIZED").toString();
    }
    private static String sessionState() throws Exception {
        return new JSONObject().put("schema","mfp.staff-session.v1").put("storeId","MF01").put("deviceId","PAD-01")
            .put("staffSessionRef","SESSION-01").put("staffId","STAFF-01").put("displayName","Frontline").put("role","STAFF").put("scope","STORE")
            .put("permissions",new JSONArray()).put("state","AUTHENTICATED").put("staffStatus","ACTIVE")
            .put("issuedAtEpochMs",NOW-60_000L).put("expiresAtEpochMs",NOW+60_000L).put("revision",1)
            .put("ownerAuthorizationRef","OWNER-AUTH-1").put("ownerAuthorizationRevision",1).put("ownerAuthorizationDeviceId","PAD-01").toString();
    }
}
