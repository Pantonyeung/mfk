package com.morefunos.smt.storekernel.business;

import com.morefunos.smt.storekernel.*;
import org.json.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.LongSupplier;
import java.security.MessageDigest;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/** Existing MFP security authority's native producer; every write uses the same Kernel coordinator. */
public final class MfpNativeSecurityProducer {
    public static final String SECURITY_AGGREGATE="STAFF_AUTH_CONFIGURATION";
    private static final String DEVICE=FormalCheckoutRoomSecurityProducer.DEVICE_AGGREGATE_TYPE;
    private static final String OWNER=FormalCheckoutRoomSecurityProducer.OWNER_AGGREGATE_TYPE;
    private static final String SESSION=FormalCheckoutRoomSecurityProducer.SESSION_AGGREGATE_TYPE;
    private static final String THROTTLE="STAFF_LOGIN_THROTTLE";
    private final StoreKernelTransactionCoordinator coordinator;
    private final String store;
    private final LongSupplier clock;
    private final Executor cryptoExecutor;
    public MfpNativeSecurityProducer(StoreKernelTransactionCoordinator coordinator,String store,LongSupplier clock){this(coordinator,store,clock,Runnable::run);}
    public MfpNativeSecurityProducer(StoreKernelTransactionCoordinator coordinator,String store,LongSupplier clock,Executor cryptoExecutor){this.coordinator=Objects.requireNonNull(coordinator);this.store=Objects.requireNonNull(store);this.clock=Objects.requireNonNull(clock);this.cryptoExecutor=Objects.requireNonNull(cryptoExecutor);}

    public CompletableFuture<JSONObject> applyDeviceAuthorization(JSONObject incoming){
        try{
            String device=id(incoming,"deviceId"),installation=id(incoming,"installationId"),deviceClass=id(incoming,"deviceClass"),status=id(incoming,"status"),approval=id(incoming,"approvalRef");
            if(!store.equals(incoming.getString("storeId"))||!Set.of("PAD","MOBILE").contains(deviceClass)||!Set.of("AUTHORIZED","REVOKED","UNKNOWN").contains(status)||incoming.getLong("revision")<1)throw fail("MFP_DEVICE_AUTHORIZATION_INVALID");
            long sourceRevision=incoming.getLong("revision"),expires=incoming.getLong("expiresAt");String authorizedAt=id(incoming,"authorizedAt");Instant.parse(authorizedAt);
            return snapshot(DEVICE,device,OWNER,approval).thenCompose(rows->{try{
                var old=rows.get(0);var parent=rows.get(1);
                if(old.found){JSONObject previous=new JSONObject(old.stateJson);long prior=previous.getLong("serverRevision");if(sourceRevision<prior)throw fail("MFP_DEVICE_REVISION_ROLLBACK");
                    if(sourceRevision==prior){if(!previous.getString("installationId").equals(installation)||!previous.getString("deviceClass").equals(deviceClass)||!previous.getString("status").equals(status)||previous.getLong("expiresAt")!=expires||!previous.getString("approvalRef").equals(approval))throw fail("MFP_DEVICE_REVISION_CONFLICT");return CompletableFuture.completedFuture(publicDevice(previous));}}
                JSONObject state=new JSONObject().put("schema",FormalCheckoutRoomSecurityProducer.DEVICE_SCHEMA).put("storeId",store).put("deviceId",device).put("installationId",installation).put("deviceClass",deviceClass).put("status",status).put("revision",old.revision+1).put("serverRevision",sourceRevision).put("approvalRef",approval).put("authorizedAt",authorizedAt).put("expiresAt",expires);
                JSONObject ownerState=new JSONObject().put("schema",FormalCheckoutRoomSecurityProducer.OWNER_SCHEMA).put("storeId",store).put("deviceId",device).put("ownerAuthorizationRef",approval).put("status",status).put("revision",parent.revision+1);
                JSONArray mutations=new JSONArray().put(mutation(old,state)).put(mutation(parent,ownerState));
                return commit("DEVICE-AUTH-"+UUID.randomUUID(),mutations,new JSONArray(),new JSONObject().put("schema","mfp.device.apply.result.v1").put("deviceId",device).put("status",status)).thenApply(ignored->{try{return publicDevice(state);}catch(JSONException invalid){throw fail("MFP_DEVICE_AUTHORIZATION_INVALID");}});
            }catch(JSONException invalid){return failed("MFP_DEVICE_AUTHORIZATION_INVALID");}});
        }catch(JSONException invalid){return failed("MFP_DEVICE_AUTHORIZATION_INVALID");}
    }
    public CompletableFuture<JSONObject> readDevice(String device,String installation){return snapshot(DEVICE,device).thenApply(rows->{try{
        var item=rows.get(0);if(!item.found)throw fail("MFP_DEVICE_UNKNOWN");JSONObject value=new JSONObject(item.stateJson);if(!installation.equals(value.getString("installationId")))throw fail("MFP_DEVICE_IDENTITY_MISMATCH");JSONObject result=publicDevice(value);if(value.getLong("expiresAt")<=clock.getAsLong())result.put("status","UNKNOWN");return result;
    }catch(JSONException invalid){throw fail("MFP_DEVICE_UNKNOWN");}});}
    private JSONObject publicDevice(JSONObject value)throws JSONException{return new JSONObject().put("schema",FormalCheckoutRoomSecurityProducer.DEVICE_SCHEMA).put("storeId",store).put("deviceId",value.getString("deviceId")).put("installationId",value.getString("installationId")).put("deviceClass",value.getString("deviceClass")).put("status",value.getString("status")).put("revision",value.getLong("serverRevision")).put("approvalRef",value.getString("approvalRef")).put("authorizedAt",value.getString("authorizedAt")).put("expiresAt",value.getLong("expiresAt"));}

    public CompletableFuture<JSONObject> login(String device,String installation,String loginId,String proof){
        return snapshot(DEVICE,device).thenCompose(initial->{try{
            if(!initial.get(0).found)throw fail("MFP_DEVICE_UNKNOWN");String approval=new JSONObject(initial.get(0).stateJson).getString("approvalRef");
            return snapshot(DEVICE,device,OWNER,approval,SECURITY_AGGREGATE,store,THROTTLE,device).thenCompose(rows->CompletableFuture.supplyAsync(()->{
                try{
                    JSONObject deviceState=state(rows.get(0)),parent=state(rows.get(1));requireDevice(deviceState,device,installation);if(!"AUTHORIZED".equals(parent.getString("status")))throw fail("MFP_OWNER_AUTHORIZATION_REQUIRED");
                    MfpNativeConfigProjection projection=MfpNativeConfigProjection.parse(state(rows.get(2)).toString(),MfpNativeConfigProjection.SECURITY,store);
                    JSONObject attempts=rows.get(3).found?state(rows.get(3)):new JSONObject();long blocked=attempts.optLong("blockedUntil",0);
                    if(blocked>clock.getAsLong())return new LoginDecision(rows,null,null,true);
                    JSONArray staff=projection.payload.getJSONArray("staff");JSONObject match=null;int matches=0;
                    for(int i=0;i<staff.length();i++){JSONObject row=staff.getJSONObject(i);if(loginId.equals(row.getString("staffId"))||loginId.equals(row.getString("loginId"))){match=row;matches++;}}
                    boolean valid=matches==1&&match.getBoolean("active")&&verifyPin(proof,match.getJSONObject("pinVerifier"));
                    return new LoginDecision(rows,valid?match:null,projection.digest,false);
                }catch(JSONException invalid){throw fail("MFP_STAFF_AUTH_CONFIGURATION_INVALID");}
            },cryptoExecutor).thenCompose(this::completeLogin));
        }catch(JSONException invalid){return failed("MFP_DEVICE_UNKNOWN");}});
    }
    private record LoginDecision(List<StoreKernelTransactionCoordinator.AggregateSnapshotItem> rows,JSONObject staff,String securityDigest,boolean blocked){}
    private CompletableFuture<JSONObject> completeLogin(LoginDecision decision){
        try{
            if(decision.blocked)return CompletableFuture.completedFuture(new JSONObject().put("state","UNAUTHORIZED"));
            var rows=decision.rows;var device=rows.get(0);var owner=rows.get(1);var throttle=rows.get(3);JSONObject deviceState=state(device);
            JSONArray mutations=new JSONArray(),dependencies=new JSONArray();for(int i=0;i<3;i++)dependencies.put(dependency(rows.get(i)));
            int failures=decision.staff==null?(throttle.found?state(throttle).optInt("failures",0):0)+1:0;
            JSONObject attempt=new JSONObject().put("failures",failures).put("blockedUntil",failures>=5?clock.getAsLong()+30000:0);mutations.put(mutation(throttle,attempt));
            JSONObject reply=new JSONObject().put("state",decision.staff==null?"UNAUTHORIZED":"AUTHENTICATED");
            if(decision.staff!=null){
                JSONObject staff=decision.staff;String ref="MFP-STAFF-"+UUID.randomUUID();long now=clock.getAsLong(),expires=Math.min(now+FormalStaffSessionRecords.MAX_LIFETIME_MS,deviceState.getLong("expiresAt"));
                JSONObject session=new JSONObject().put("schema",FormalCheckoutRoomSecurityProducer.SESSION_SCHEMA).put("storeId",store).put("deviceId",device.aggregateId).put("staffSessionRef",ref).put("revision",1).put("state","AUTHENTICATED").put("staffId",staff.getString("staffId")).put("displayName",staff.getString("displayName")).put("role",staff.getString("role")).put("scope",staff.getString("scope")).put("permissions",staff.getJSONArray("permissions")).put("staffStatus","ACTIVE").put("issuedAtEpochMs",now).put("expiresAtEpochMs",expires).put("ownerAuthorizationRef",owner.aggregateId).put("ownerAuthorizationRevision",owner.revision).put("ownerAuthorizationDeviceId",device.aggregateId).put("securityProjectionDigest",decision.securityDigest);
                mutations.put(new JSONObject().put("aggregateType",SESSION).put("aggregateId",ref).put("expectedRevision",0).put("state",session));reply.put("session",sessionFacts(session));
            }
            JSONObject result=reply;
            return commit("STAFF-LOGIN-"+UUID.randomUUID(),mutations,dependencies,result).thenApply(ignored->result);
        }catch(JSONException invalid){return failed("MFP_STAFF_SESSION_INVALID");}
    }
    public CompletableFuture<JSONObject> readSession(String device,String ref){return snapshot(SESSION,ref,DEVICE,device,SECURITY_AGGREGATE,store).thenApply(rows->{try{
        JSONObject session=state(rows.get(0)),deviceState=state(rows.get(1));if(!device.equals(session.getString("deviceId")))throw fail("MFP_STAFF_SESSION_DEVICE_MISMATCH");
        String status=session.getString("state");if(session.getLong("expiresAtEpochMs")<=clock.getAsLong())status="EXPIRED";
        if(!"AUTHORIZED".equals(deviceState.getString("status"))||deviceState.getLong("expiresAt")<=clock.getAsLong()||!session.getString("securityProjectionDigest").equals(state(rows.get(2)).getString("digest")))status="REVOKED";
        return "AUTHENTICATED".equals(status)?sessionFacts(session):new JSONObject().put("state",status);
    }catch(JSONException invalid){throw fail("MFP_STAFF_SESSION_INVALID");}});}
    public CompletableFuture<Void> logout(String device,String ref){return snapshot(SESSION,ref).thenCompose(rows->{try{
        if(!rows.get(0).found)return CompletableFuture.completedFuture(null);JSONObject session=state(rows.get(0));if(!device.equals(session.getString("deviceId")))throw fail("MFP_STAFF_SESSION_DEVICE_MISMATCH");if("REVOKED".equals(session.getString("state")))return CompletableFuture.completedFuture(null);
        session.put("state","REVOKED").put("revision",rows.get(0).revision+1);
        return commit("STAFF-LOGOUT-"+UUID.randomUUID(),new JSONArray().put(mutation(rows.get(0),session)),new JSONArray(),new JSONObject().put("state","REVOKED")).thenApply(ignored->null);
    }catch(JSONException invalid){return failed("MFP_STAFF_SESSION_INVALID");}});}
    private void requireDevice(JSONObject value,String device,String installation)throws JSONException{if(!store.equals(value.getString("storeId"))||!device.equals(value.getString("deviceId"))||!installation.equals(value.getString("installationId")))throw fail("MFP_DEVICE_IDENTITY_MISMATCH");if(!"AUTHORIZED".equals(value.getString("status")))throw fail("MFP_DEVICE_REVOKED");if(value.getLong("expiresAt")<=clock.getAsLong())throw fail("MFP_DEVICE_EXPIRED");}
    private static JSONObject sessionFacts(JSONObject state)throws JSONException{return new JSONObject().put("state",state.getString("state")).put("staffSessionRef",state.getString("staffSessionRef")).put("staffId",state.getString("staffId")).put("displayName",state.getString("displayName")).put("role",state.getString("role")).put("scope",state.getString("scope")).put("permissions",state.getJSONArray("permissions")).put("issuedAt",Instant.ofEpochMilli(state.getLong("issuedAtEpochMs")).toString()).put("expiresAt",Instant.ofEpochMilli(state.getLong("expiresAtEpochMs")).toString()).put("deviceId",state.getString("deviceId")).put("storeId",state.getString("storeId")).put("sessionRevision",state.getLong("revision"));}
    private static boolean verifyPin(String pin,JSONObject verifier)throws JSONException{
        if(pin==null||!pin.matches("[0-9]{4,8}"))return false;char[] chars=pin.toCharArray();PBEKeySpec spec=new PBEKeySpec(chars,hex(verifier.getString("saltHex")),verifier.getInt("iterations"),256);
        // Same canonical PBKDF2-SHA256 contract; no browser verifier. Clear temporary password buffers.
        try{return MessageDigest.isEqual(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(),hex(verifier.getString("hashHex")));}catch(Exception unavailable){throw fail("MFP_PIN_CRYPTO_UNAVAILABLE");}finally{spec.clearPassword();Arrays.fill(chars,'\0');}
    }
    private static byte[] hex(String value){byte[] bytes=new byte[value.length()/2];for(int i=0;i<bytes.length;i++)bytes[i]=(byte)Integer.parseInt(value.substring(i*2,i*2+2),16);return bytes;}
    private CompletableFuture<List<StoreKernelTransactionCoordinator.AggregateSnapshotItem>> snapshot(String... keys){try{JSONArray encoded=new JSONArray();for(int i=0;i<keys.length;i+=2)encoded.put(new JSONObject().put("aggregateType",keys[i]).put("aggregateId",keys[i+1]));return coordinator.snapshot(StoreKernelContract.parseAggregateSnapshot(new JSONObject().put("protocolVersion",1).put("type",StoreKernelContract.AGGREGATE_SNAPSHOT).put("requestId","MFP-SECURITY-READ").put("storeId",store).put("keys",encoded))).thenApply(result->result.items);}catch(JSONException invalid){return failed("MFP_SECURITY_SNAPSHOT_INVALID");}}
    private CompletableFuture<StoreKernelTransactionCoordinator.CommitResult> commit(String command,JSONArray mutations,JSONArray dependencies,JSONObject result){try{
        List<StoreKernelContract.AggregateReadDependency> nativeDependencies=new ArrayList<>();for(int i=0;i<dependencies.length();i++){JSONObject dependency=dependencies.getJSONObject(i);nativeDependencies.add(new StoreKernelContract.AggregateReadDependency(dependency.getString("aggregateType"),dependency.getString("aggregateId"),dependency.getLong("expectedRevision")));}
        final StoreKernelContract.CommitRequest request=StoreKernelContract.parseCommit(new JSONObject().put("protocolVersion",1).put("type",StoreKernelContract.COMMIT).put("requestId",command).put("commandId",command).put("storeId",store).put("operationId","MFP_NATIVE_SECURITY_PRODUCER").put("idempotencyKey",command).put("requestFingerprint",MfpNativeConfigProjection.sha(mutations.toString())).put("result",result).put("traceId","TRACE-"+command).put("committedAt",Instant.ofEpochMilli(clock.getAsLong()).toString()).put("mutations",mutations).put("outbox",new JSONArray())).withReadDependencies(nativeDependencies);
        return coordinator.commit(request);
    }catch(JSONException invalid){return failed("MFP_SECURITY_COMMIT_INVALID");}}
    public CompletableFuture<FormalCheckoutPaymentConfirmHandler.SecuritySnapshot> admission(String device,String ref){return new FormalCheckoutRoomSecurityProducer(coordinator,clock).readAdmission(store,device,ref);}
    private static JSONObject state(StoreKernelTransactionCoordinator.AggregateSnapshotItem item)throws JSONException{if(!item.found)throw fail("MFP_SECURITY_STATE_MISSING");return new JSONObject(item.stateJson);}
    private static JSONObject mutation(StoreKernelTransactionCoordinator.AggregateSnapshotItem item,JSONObject state)throws JSONException{return new JSONObject().put("aggregateType",item.aggregateType).put("aggregateId",item.aggregateId).put("expectedRevision",item.revision).put("state",state);}
    private static JSONObject dependency(StoreKernelTransactionCoordinator.AggregateSnapshotItem item)throws JSONException{return new JSONObject().put("aggregateType",item.aggregateType).put("aggregateId",item.aggregateId).put("expectedRevision",item.revision);}
    private static String id(JSONObject value,String key)throws JSONException{return MfpNativeConfigProjection.text(value,key);}
    private static IllegalArgumentException fail(String code){return new IllegalArgumentException(code);}
    private static <T> CompletableFuture<T> failed(String code){CompletableFuture<T> future=new CompletableFuture<>();future.completeExceptionally(fail(code));return future;}
}
