package com.morefunos.smt.storekernel.business;

import org.json.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

/** Native-only DTO. Never send payloadJson or this object through a JS result/diagnostic. */
public final class MfpNativeConfigProjection {
    public static final String BUSINESS="MFP_NATIVE_BUSINESS_CONFIG_V1", SECURITY="MFP_NATIVE_SECURITY_CONFIG_V1";
    public final String schema,storeId,sourceFingerprint,publishedAt,adminFingerprint,payloadJson,digest;
    public final long sourceRevision;
    public final JSONObject payload;
    private MfpNativeConfigProjection(JSONObject raw,String expectedSchema,String expectedStore)throws JSONException{
        schema=text(raw,"schema");storeId=text(raw,"storeId");
        if(!expectedSchema.equals(schema)||!expectedStore.equals(storeId))throw failure("MFP_PROJECTION_IDENTITY_MISMATCH");
        Object revision=raw.opt("sourceRevision");if(!(revision instanceof Number)||raw.getDouble("sourceRevision")!=raw.getLong("sourceRevision")||raw.getLong("sourceRevision")<1)throw failure("MFP_PROJECTION_REVISION_INVALID");sourceRevision=raw.getLong("sourceRevision");
        sourceFingerprint=text(raw,"sourceFingerprint");publishedAt=text(raw,"publishedAt");Instant.parse(publishedAt);adminFingerprint=text(raw,"adminFingerprint");
        payloadJson=raw.getString("payloadJson");if(payloadJson.getBytes(StandardCharsets.UTF_8).length>FormalAdminConfigSourceClient.MAX_ENVELOPE_BYTES)throw failure("MFP_PROJECTION_TOO_LARGE");
        digest=text(raw,"digest");String expected="sha256:"+sha(String.join("\n","MFP_NATIVE_PROJECTION_DIGEST_V1",schema,storeId,String.valueOf(sourceRevision),sourceFingerprint,publishedAt,adminFingerprint,payloadJson));
        if(!MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII),digest.getBytes(StandardCharsets.US_ASCII)))throw failure("MFP_PROJECTION_DIGEST_MISMATCH");
        payload=new JSONObject(payloadJson);
        if(BUSINESS.equals(schema)){if(!payload.has("catalog")||!payload.has("posTenders"))throw failure("MFP_NATIVE_BUSINESS_REQUIRED_SECTION");safeBusiness(payload);}
        else validateStaff(payload);
    }
    public static MfpNativeConfigProjection parse(String raw,String schema,String store){try{return new MfpNativeConfigProjection(new JSONObject(raw),schema,store);}catch(RuntimeException|JSONException invalid){throw failure(invalid instanceof IllegalArgumentException&&invalid.getMessage()!=null&&invalid.getMessage().matches("[A-Z0-9_]+")?invalid.getMessage():"MFP_PROJECTION_INVALID");}}
    public void sameSource(MfpNativeConfigProjection other){if(!storeId.equals(other.storeId)||sourceRevision!=other.sourceRevision||!sourceFingerprint.equals(other.sourceFingerprint)||!publishedAt.equals(other.publishedAt)||!adminFingerprint.equals(other.adminFingerprint))throw failure("MFP_PROJECTION_SOURCE_MISMATCH");}
    public JSONObject wire()throws JSONException{return new JSONObject().put("schema",schema).put("storeId",storeId).put("sourceRevision",sourceRevision).put("sourceFingerprint",sourceFingerprint).put("publishedAt",publishedAt).put("adminFingerprint",adminFingerprint).put("payloadJson",payloadJson).put("digest",digest);}
    public static String sha(String value){try{byte[] bytes=MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));StringBuilder result=new StringBuilder();for(byte b:bytes)result.append(String.format(Locale.ROOT,"%02x",b));return result.toString();}catch(Exception impossible){throw failure("MFP_DIGEST_UNAVAILABLE");}}
    private static void safeBusiness(Object value)throws JSONException{
        if(value instanceof JSONObject){JSONObject row=(JSONObject)value;Iterator<String> keys=row.keys();while(keys.hasNext()){String key=keys.next(),compact=key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]","");if(compact.matches(".*(secret|password|passwd|verifier|credential|token|session|apikey|privatekey|staffauth|pinhash|pinsalt|pincode|authorization).* ".trim())||compact.equals("pin"))throw failure("MFP_NATIVE_BUSINESS_SENSITIVE_FIELD");safeBusiness(row.get(key));}}
        else if(value instanceof JSONArray){JSONArray rows=(JSONArray)value;for(int i=0;i<rows.length();i++)safeBusiness(rows.get(i));}
        else if(value instanceof String&&((String)value).matches("(?is).*(Bearer\\s+\\S+|-----BEGIN .*PRIVATE KEY-----|[a-z][a-z0-9+.-]*://[^/\\s]*@|[?&](token|secret|api_?key|password)=).*"))throw failure("MFP_NATIVE_BUSINESS_SENSITIVE_FIELD");
    }
    private static void validateStaff(JSONObject payload)throws JSONException{
        if(payload.length()!=1)throw failure("MFP_NATIVE_SECURITY_STAFF_INVALID");JSONArray staff=payload.getJSONArray("staff");Set<String> ids=new HashSet<>(),logins=new HashSet<>();
        Set<String> allowed=Set.of("staffId","loginId","displayName","role","scope","permissions","active","pinVerifier");
        for(int i=0;i<staff.length();i++){JSONObject row=staff.getJSONObject(i);Iterator<String> keys=row.keys();while(keys.hasNext())if(!allowed.contains(keys.next()))throw failure("MFP_NATIVE_SECURITY_STAFF_INVALID");
            if(!ids.add(text(row,"staffId"))||!logins.add(text(row,"loginId")))throw failure("MFP_NATIVE_SECURITY_STAFF_INVALID");text(row,"displayName");
            FormalStaffSessionRecords.Role.valueOf(text(row,"role"));FormalStaffSessionRecords.Scope.valueOf(text(row,"scope"));JSONArray permissions=row.getJSONArray("permissions");for(int p=0;p<permissions.length();p++)if(permissions.getString(p).isBlank())throw failure("MFP_NATIVE_SECURITY_STAFF_INVALID");
            if(!(row.opt("active") instanceof Boolean))throw failure("MFP_NATIVE_SECURITY_STAFF_INVALID");
            JSONObject verifier=row.optJSONObject("pinVerifier");if(row.getBoolean("active")&&verifier==null)throw failure("MFP_NATIVE_SECURITY_VERIFIER_REQUIRED");
            if(verifier!=null){if(verifier.length()!=4||!"PBKDF2-SHA256".equals(verifier.getString("algorithm"))||verifier.getInt("iterations")<100000||verifier.getInt("iterations")>1000000||!verifier.getString("saltHex").matches("(?i)([a-f0-9]{2}){16,64}")||!verifier.getString("hashHex").matches("(?i)[a-f0-9]{64}"))throw failure("MFP_NATIVE_SECURITY_VERIFIER_INVALID");}
        }
    }
    static String text(JSONObject row,String key)throws JSONException{Object raw=row.get(key);if(!(raw instanceof String)||((String)raw).isEmpty()||!raw.equals(((String)raw).trim())||((String)raw).length()>240||((String)raw).chars().anyMatch(Character::isISOControl))throw failure("MFP_PROJECTION_FIELD_INVALID");return (String)raw;}
    static IllegalArgumentException failure(String code){return new IllegalArgumentException(code);}
    @Override public String toString(){return "MfpNativeConfigProjection[redacted]";}
}
