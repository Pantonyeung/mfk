package com.morefunos.smt.storekernel;

import static org.junit.Assert.*;
import androidx.room.Room;
import com.morefunos.smt.storekernel.business.*;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

@RunWith(RobolectricTestRunner.class)
@Config(manifest=Config.NONE,sdk=30)
public class NativeBootstrapProjectionIntegrationTest {
    StoreKernelDatabase db; StoreKernelTransactionCoordinator coordinator;
    FormalAdminConfigProducer config; MfpNativeSecurityProducer security;
    long now=1791158400000L;
    @Before public void open(){db=StoreKernelDatabase.configure(Room.inMemoryDatabaseBuilder(RuntimeEnvironment.getApplication(),StoreKernelDatabase.class).allowMainThreadQueries()).build();coordinator=new StoreKernelTransactionCoordinator(db);config=new FormalAdminConfigProducer(coordinator,"MF01");security=new MfpNativeSecurityProducer(coordinator,"MF01",()->now);}
    @After public void close(){coordinator.close();db.closeStoreKernel();}
    static String hex(byte[] bytes){StringBuilder result=new StringBuilder();for(byte b:bytes)result.append(String.format(Locale.ROOT,"%02x",b));return result.toString();}
    static JSONObject projection(String schema,int revision,String fingerprint,JSONObject payload)throws Exception{
        String payloadJson=payload.toString();String material=String.join("\n","MFP_NATIVE_PROJECTION_DIGEST_V1",schema,"MF01",String.valueOf(revision),fingerprint,"2026-10-05T00:00:00Z","test-admin",payloadJson);
        return new JSONObject().put("schema",schema).put("storeId","MF01").put("sourceRevision",revision).put("sourceFingerprint",fingerprint).put("publishedAt","2026-10-05T00:00:00Z").put("adminFingerprint","test-admin").put("payloadJson",payloadJson).put("digest","sha256:"+hex(MessageDigest.getInstance("SHA-256").digest(material.getBytes(StandardCharsets.UTF_8))));
    }
    JSONObject business(int revision,String fingerprint)throws Exception{return projection("MFP_NATIVE_BUSINESS_CONFIG_V1",revision,fingerprint,new JSONObject().put("catalog",new JSONObject().put("products",new JSONArray())).put("posTenders",new JSONObject().put("schema","MFK_POS_TENDER_POLICY_V1").put("revision",1).put("tenders",new JSONArray().put(new JSONObject().put("id","CASH").put("label","Cash").put("kind","CASH").put("enabled",true)))));}
    JSONObject secrets(int revision,String fingerprint)throws Exception{
        byte[] salt=new byte[16];Arrays.fill(salt,(byte)1);PBEKeySpec spec=new PBEKeySpec("2468".toCharArray(),salt,120000,256);String hash=hex(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded());spec.clearPassword();
        return projection("MFP_NATIVE_SECURITY_CONFIG_V1",revision,fingerprint,new JSONObject().put("staff",new JSONArray().put(new JSONObject().put("staffId","STAFF-1").put("loginId","staff").put("displayName","Test Staff").put("role","STAFF").put("scope","STORE").put("active",true).put("permissions",new JSONArray().put("ORDER_CREATE")).put("pinVerifier",new JSONObject().put("algorithm","PBKDF2-SHA256").put("iterations",120000).put("saltHex",hex(salt)).put("hashHex",hash)))));
    }
    JSONObject device(String status,int revision)throws Exception{return new JSONObject().put("schema","mfp.device-authorization.v1").put("storeId","MF01").put("deviceId","PAD-1").put("installationId","INSTALL-1").put("deviceClass","PAD").put("status",status).put("revision",revision).put("approvalRef","APPROVAL-1").put("authorizedAt","2026-10-05T00:00:00Z").put("expiresAt",now+FormalStaffSessionRecords.MAX_LIFETIME_MS*2);}
    void apply()throws Exception{config.applyNativeProjections(business(7,"fnv1a32:12345678").toString(),secrets(7,"fnv1a32:12345678").toString(),"2026-10-05T00:00:00Z").get(10,TimeUnit.SECONDS);security.applyDeviceAuthorization(device("AUTHORIZED",1)).get(10,TimeUnit.SECONDS);}
    @Test public void atomicallyAppliesPrivateSecurityAndBusinessWithCanonicalReplay()throws Exception{
        String b=business(7,"fnv1a32:12345678").toString(),s=secrets(7,"fnv1a32:12345678").toString();
        assertFalse(config.applyNativeProjections(b,s,"2026-10-05T00:00:00Z").get().replayed);assertTrue(config.applyNativeProjections(b,s,"2026-10-05T00:00:00Z").get().replayed);
        assertEquals(1,db.storeKernelDao().receiptCount());
        String publicState=db.storeKernelDao().readAggregate("MF01",FormalAdminConfigProducer.AGGREGATE_TYPE,"MF01").stateJson;
        assertFalse(publicState.contains("pinVerifier"));assertEquals("fnv1a32:12345678",new JSONObject(publicState).getString("fingerprint"));
        assertTrue(db.storeKernelDao().readAggregate("MF01",MfpNativeSecurityProducer.SECURITY_AGGREGATE,"MF01").stateJson.contains("pinVerifier"));
    }
    @Test public void rejectsMixedOlderConflictAndTamperedProjectionWithoutWrites()throws Exception{
        apply();long receipts=db.storeKernelDao().receiptCount();
        assertThrows(Exception.class,()->config.applyNativeProjections(business(8,"fnv1a32:87654321").toString(),secrets(7,"fnv1a32:12345678").toString(),"2026-10-05T00:00:00Z").join());
        assertThrows(Exception.class,()->config.applyNativeProjections(business(6,"fnv1a32:12345678").toString(),secrets(6,"fnv1a32:12345678").toString(),"2026-10-05T00:00:00Z").join());
        assertThrows(Exception.class,()->config.applyNativeProjections(business(7,"fnv1a32:87654321").toString(),secrets(7,"fnv1a32:87654321").toString(),"2026-10-05T00:00:00Z").join());
        JSONObject invalid=business(8,"fnv1a32:87654321").put("payloadJson","{}");assertThrows(Exception.class,()->config.applyNativeProjections(invalid.toString(),secrets(8,"fnv1a32:87654321").toString(),"2026-10-05T00:00:00Z").join());assertEquals(receipts,db.storeKernelDao().receiptCount());
    }
    @Test public void offlinePinLoginOnlyReturnsSessionFactsAndUsesExistingAdmission()throws Exception{
        apply();JSONObject wrong=security.login("PAD-1","INSTALL-1","staff","0000").get();assertEquals("UNAUTHORIZED",wrong.getString("state"));
        JSONObject login=security.login("PAD-1","INSTALL-1","staff","2468").get();assertEquals("AUTHENTICATED",login.getString("state"));assertFalse(login.toString().contains("pinVerifier"));assertFalse(login.toString().contains("2468"));
        String ref=login.getJSONObject("session").getString("staffSessionRef");assertTrue(security.admission("PAD-1",ref).get().dependencies().size()>=3);
        assertEquals("AUTHENTICATED",security.readSession("PAD-1",ref).get().getString("state"));security.logout("PAD-1",ref).get();assertThrows(Exception.class,()->security.admission("PAD-1",ref).join());
    }
    @Test public void deviceRevocationAndSessionExpiryRemainIndependent()throws Exception{
        apply();JSONObject login=security.login("PAD-1","INSTALL-1","staff","2468").get();String ref=login.getJSONObject("session").getString("staffSessionRef");now+=FormalStaffSessionRecords.MAX_LIFETIME_MS+1;assertEquals("EXPIRED",security.readSession("PAD-1",ref).get().getString("state"));
        now-=FormalStaffSessionRecords.MAX_LIFETIME_MS+1;security.applyDeviceAuthorization(device("REVOKED",2)).get();assertThrows(Exception.class,()->security.login("PAD-1","INSTALL-1","staff","2468").join());assertThrows(Exception.class,()->security.admission("PAD-1",ref).join());
    }
    @Test public void genericBridgeCannotDumpSecurityAggregate()throws Exception{apply();List<String> messages=new ArrayList<>();String reply=new StoreKernelBridgeController(coordinator,messages::add).handle(new JSONObject().put("protocolVersion",1).put("type",StoreKernelContract.AGGREGATE_SNAPSHOT).put("requestId","dump").put("storeId","MF01").put("keys",new JSONArray().put(new JSONObject().put("aggregateType",MfpNativeSecurityProducer.SECURITY_AGGREGATE).put("aggregateId","MF01"))).toString());assertTrue(reply.contains("STORE_KERNEL_BROWSER_OPERATION_FORBIDDEN"));assertFalse(reply.contains("pinVerifier"));assertTrue(messages.isEmpty());}
}
