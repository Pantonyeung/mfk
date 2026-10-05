package com.morefunos.smt.storekernel.business;

import android.content.Context;
import com.morefunos.smt.storekernel.StoreKernelTransactionCoordinator;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.concurrent.*;
import java.util.function.Function;
import java.util.function.Consumer;

/** Native-only production binding. Fixed Admin origin; no raw config/vault dump bridge capability. */
public final class MfpDeviceBootstrapController implements AutoCloseable {
    private static final String ORIGIN="https://admin.morefunos.com";
    private final StoreKernelTransactionCoordinator coordinator;
    private final MfpNativeCredentialStore vault;
    private final MfpNativeSecurityProducer security;
    private final FormalAdminConfigProducer config;
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private final Consumer<String> notifier;
    public static MfpDeviceBootstrapController open(Context context,Consumer<String> notifier){return new MfpDeviceBootstrapController(StoreKernelTransactionCoordinator.open(context),new MfpNativeCredentialStore(context),notifier);}
    private MfpDeviceBootstrapController(StoreKernelTransactionCoordinator coordinator,MfpNativeCredentialStore vault,Consumer<String> notifier){this.coordinator=coordinator;this.vault=vault;this.notifier=notifier;security=new MfpNativeSecurityProducer(coordinator,"MF01",System::currentTimeMillis,executor);config=new FormalAdminConfigProducer(coordinator,"MF01");}
    public String handle(String raw){
        String requestId="";
        try{
            JSONObject request=new JSONObject(raw);requestId=MfpNativeConfigProjection.text(request,"requestId");if(request.getInt("protocolVersion")!=1)throw new IllegalArgumentException("MFP_SECURITY_PROTOCOL_INVALID");
            String type=request.getString("type");final String correlation=requestId;final var identity=identity(request);
            CompletableFuture<JSONObject> task;
            switch(type){
                case "mfp.security.device.pair.v1":task=pair(identity,request.getString("pairingCode"));break;
                case "mfp.security.device.read.v1":task=readAuthorization(identity,false);break;
                case "mfp.security.device.revoke.v1":task=readAuthorization(identity,true).thenCompose(authorization->{try{return send(identity,"revoke","POST",identity.json().put("expectedRevision",authorization.getLong("revision")),true).thenCompose(reply->{try{return security.applyDeviceAuthorization(reply.getJSONObject("authorization"));}catch(JSONException invalid){return failed("MFP_DEVICE_AUTHORIZATION_INVALID");}});}catch(JSONException invalid){return failed("MFP_DEVICE_AUTHORIZATION_INVALID");}});break;
                case "mfp.security.config.fetch.v1":task=readAuthorization(identity,true).thenCompose(ignored->fetchConfig(identity));break;
                case "mfp.security.staff.login.v1":task=security.login(identity.deviceId,identity.installationId,request.getString("staffId"),request.getString("proof"));break;
                case "mfp.security.staff.read.v1":task=security.readSession(identity.deviceId,request.getString("staffSessionRef"));break;
                case "mfp.security.staff.logout.v1":task=security.logout(identity.deviceId,request.getString("staffSessionRef")).thenApply(ignored->{try{return new JSONObject().put("state","UNAUTHORIZED");}catch(JSONException invalid){throw new IllegalArgumentException("MFP_SECURITY_RESULT_INVALID");}});break;
                default:throw new IllegalArgumentException("MFP_SECURITY_CAPABILITY_UNSUPPORTED");
            }
            task.whenComplete((result,error)->{if(error!=null)notifier.accept(error(correlation,error));else try{notifier.accept(new JSONObject().put("type","mfp.security.result.v1").put("protocolVersion",1).put("requestId",correlation).put("result",result).toString());}catch(JSONException invalid){notifier.accept(error(correlation,invalid));}});
            return accepted(requestId);
        }catch(Exception invalid){return error(requestId,invalid);}
    }
    /** Every formal action refreshes server device trust before existing business/security admission. */
    public String guardFormal(String raw,Function<String,String> delegate){
        String requestId="";
        try{JSONObject request=new JSONObject(raw);requestId=request.getString("requestId");JSONObject credential=vault.read();if(credential==null)throw new IllegalArgumentException("MFP_DEVICE_UNPAIRED");var identity=identity(credential);if(!identity.storeId.equals(request.getString("storeId"))||!identity.deviceId.equals(request.getString("deviceId")))throw new IllegalArgumentException("MFP_DEVICE_IDENTITY_MISMATCH");final String correlation=requestId;
            readAuthorization(identity,true).whenComplete((authorization,error)->{if(error!=null)notifier.accept(error(correlation,error));else notifier.accept(delegate.apply(raw));});return accepted(requestId);
        }catch(Exception invalid){return error(requestId,invalid);}
    }
    private CompletableFuture<JSONObject> pair(FormalAdminConfigSourceClient.DeviceIdentity identity,String pairingCode){
        try{
            if(!pairingCode.matches("[a-f0-9]{64}"))return failed("MFP_PAIRING_CODE_INVALID");
            return send(identity,"pair","POST",identity.json().put("pairingCode",pairingCode),false).thenCompose(reply->{try{
                String credential=reply.getString("credential");if(!credential.matches("[a-f0-9]{64}"))return failed("MFP_DEVICE_CREDENTIAL_INVALID");JSONObject authorization=reply.getJSONObject("authorization");validateIdentity(authorization,identity);
                vault.write(identity.json().put("credential",credential));return security.applyDeviceAuthorization(authorization);
            }catch(JSONException invalid){return failed("MFP_DEVICE_AUTHORIZATION_INVALID");}});
        }catch(JSONException invalid){return failed("MFP_PAIRING_CODE_INVALID");}
    }
    private CompletableFuture<JSONObject> readAuthorization(FormalAdminConfigSourceClient.DeviceIdentity identity,boolean requireFresh){
        return send(identity,"readback","GET",null,true).thenCompose(reply->{try{JSONObject authorization=reply.getJSONObject("authorization");validateIdentity(authorization,identity);return security.applyDeviceAuthorization(authorization).thenApply(value->{if(requireFresh&&!"AUTHORIZED".equals(value.optString("status")))throw new IllegalArgumentException("MFP_DEVICE_REVOKED");return value;});}catch(JSONException invalid){return failed("MFP_DEVICE_AUTHORIZATION_INVALID");}}).handle((value,error)->{
            if(error==null)return CompletableFuture.completedFuture(value);
            // Local-first staff login may use an unexpired last authorized native record only for
            // transport failures. Formal actions/config always require fresh server proof and fail closed.
            if(!requireFresh&&transportFailure(error))return security.readDevice(identity.deviceId,identity.installationId);
            return MfpDeviceBootstrapController.<JSONObject>failedFuture(error);
        }).thenCompose(value->value);
    }
    private CompletableFuture<JSONObject> fetchConfig(FormalAdminConfigSourceClient.DeviceIdentity identity){
        final var client=new FormalAdminConfigSourceClient(URI.create(ORIGIN),identity.storeId,new FormalAdminConfigSourceClient.UrlConnectionTransport(executor),config,Instant::now);
        return client.fetchNativeProjections(identity,(uri,method,body)->nativeRequest(uri,method,body,true,identity),config).thenApply(result->{try{return new JSONObject().put("sourceRevision",result.sourceRevision()).put("sourceFingerprint",result.sourceFingerprint()).put("businessDigest",result.businessDigest()).put("securityDigest",result.securityDigest()).put("replayed",result.replayed()).put("acknowledged",true);}catch(JSONException invalid){throw new IllegalArgumentException("MFP_CONFIG_RESULT_INVALID");}});
    }
    private CompletableFuture<JSONObject> send(FormalAdminConfigSourceClient.DeviceIdentity identity,String action,String method,JSONObject body,boolean authenticated){
        URI uri=URI.create(ORIGIN+"/api/mfp-device/"+action+"?"+identity.query());return nativeRequest(uri,method,body==null?null:body.toString(),authenticated,identity).thenApply(response->{
            if(response.status!=200&&response.status!=201)throw new IllegalArgumentException("MFP_DEVICE_HTTP_"+response.status);try{return new JSONObject(response.body);}catch(JSONException invalid){throw new IllegalArgumentException("MFP_DEVICE_RESPONSE_INVALID");}
        });
    }
    private CompletableFuture<FormalAdminConfigSourceClient.HttpResponse> nativeRequest(URI uri,String method,String body,boolean authenticated,FormalAdminConfigSourceClient.DeviceIdentity identity){
        return CompletableFuture.supplyAsync(()->{
            if(!ORIGIN.equals(uri.getScheme()+"://"+uri.getAuthority())||!uri.getPath().startsWith("/api/mfp-device/")||uri.getUserInfo()!=null||uri.getFragment()!=null)throw new IllegalArgumentException("MFP_DEVICE_ENDPOINT_INVALID");
            HttpURLConnection connection=null;
            try{
                connection=(HttpURLConnection)uri.toURL().openConnection();connection.setRequestMethod(method);connection.setConnectTimeout(5000);connection.setReadTimeout(10000);connection.setInstanceFollowRedirects(false);connection.setUseCaches(false);connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("Cookie","");
                if(authenticated){JSONObject credential=vault.read();if(credential==null)throw new IllegalArgumentException("MFP_DEVICE_UNPAIRED");validateIdentity(credential,identity);connection.setRequestProperty("x-mfp-device-credential",credential.getString("credential"));}
                if(body!=null){byte[] bytes=body.getBytes(StandardCharsets.UTF_8);connection.setDoOutput(true);connection.setFixedLengthStreamingMode(bytes.length);connection.setRequestProperty("Content-Type","application/json");try(OutputStream output=connection.getOutputStream()){output.write(bytes);}}
                int status=connection.getResponseCode();if(status!=200&&status!=201)return new FormalAdminConfigSourceClient.HttpResponse(status,"");
                if(connection.getContentLengthLong()>FormalAdminConfigSourceClient.MAX_ENVELOPE_BYTES)throw new IllegalArgumentException("MFP_NATIVE_CONFIG_BODY_TOO_LARGE");
                try(InputStream input=connection.getInputStream()){return new FormalAdminConfigSourceClient.HttpResponse(status,FormalAdminConfigSourceClient.UrlConnectionTransport.readUtf8Bounded(input));}
            }catch(IOException unavailable){throw new CompletionException(new IllegalStateException("MFP_DEVICE_TRANSPORT_UNAVAILABLE"));}catch(JSONException invalid){throw new IllegalArgumentException("MFP_DEVICE_CREDENTIAL_INVALID");}finally{if(connection!=null)connection.disconnect();}
        },executor);
    }
    private static void validateIdentity(JSONObject raw,FormalAdminConfigSourceClient.DeviceIdentity identity)throws JSONException{if(!identity.storeId.equals(raw.getString("storeId"))||!identity.deviceId.equals(raw.getString("deviceId"))||!identity.installationId.equals(raw.getString("installationId"))||!identity.deviceClass.equals(raw.getString("deviceClass")))throw new IllegalArgumentException("MFP_DEVICE_IDENTITY_MISMATCH");}
    private static FormalAdminConfigSourceClient.DeviceIdentity identity(JSONObject raw)throws JSONException{var result=new FormalAdminConfigSourceClient.DeviceIdentity(raw.getString("storeId"),raw.getString("deviceId"),raw.getString("installationId"),raw.getString("deviceClass"));if(!"MF01".equals(result.storeId))throw new IllegalArgumentException("MFP_DEVICE_STORE_MISMATCH");return result;}
    private static boolean transportFailure(Throwable error){while(error.getCause()!=null)error=error.getCause();return "MFP_DEVICE_TRANSPORT_UNAVAILABLE".equals(error.getMessage());}
    private static String error(String requestId,Throwable error){while(error.getCause()!=null)error=error.getCause();String code=error.getMessage();if(code==null||!code.matches("[A-Z0-9_:-]{1,160}"))code="MFP_NATIVE_SECURITY_FAILED";try{return new JSONObject().put("type","carrier.error").put("protocolVersion",1).put("requestId",requestId).put("errorCode",code).toString();}catch(JSONException impossible){return "{}";}}
    private static String accepted(String requestId){try{return new JSONObject().put("type","mfp.security.accepted.v1").put("protocolVersion",1).put("requestId",requestId).toString();}catch(JSONException impossible){return "{}";}}
    private static <T> CompletableFuture<T> failed(String code){return failedFuture(new IllegalArgumentException(code));}
    private static <T> CompletableFuture<T> failedFuture(Throwable error){CompletableFuture<T> future=new CompletableFuture<>();future.completeExceptionally(error);return future;}
    @Override public void close(){executor.shutdownNow();coordinator.close();}
}
