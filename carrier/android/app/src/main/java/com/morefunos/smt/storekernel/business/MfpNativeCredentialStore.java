package com.morefunos.smt.storekernel.business;

import android.content.Context;
import android.security.keystore.*;
import android.util.AtomicFile;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Credential vault only, not an authorization registry. Server + Kernel remain truth. */
final class MfpNativeCredentialStore {
    private static final String ALIAS="morefun.mfp.device-credential.v1";
    private final AtomicFile file;
    MfpNativeCredentialStore(Context context){file=new AtomicFile(new File(context.getNoBackupFilesDir(),"mfp-device-credential.v1"));}
    private SecretKey key()throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        // Official AES/GCM Keystore primitive; app-private, non-exportable key.
        // https://developer.android.com/reference/android/security/keystore/KeyGenParameterSpec
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());return generator.generateKey();
    }
    synchronized JSONObject read(){
        if(!file.getBaseFile().exists())return null;
        byte[] clear=null;
        try(InputStream input=file.openRead()){
            byte[] iv=new byte[12];DataInputStream data=new DataInputStream(input);data.readFully(iv);ByteArrayOutputStream output=new ByteArrayOutputStream();byte[] buffer=new byte[4096];int count,total=0;while((count=data.read(buffer))!=-1){total+=count;if(total>16384)throw new IOException();output.write(buffer,0,count);}
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,iv));clear=cipher.doFinal(output.toByteArray());return new JSONObject(new String(clear,StandardCharsets.UTF_8));
        }catch(Exception invalid){throw new IllegalStateException("MFP_NATIVE_CREDENTIAL_UNAVAILABLE");}finally{if(clear!=null)Arrays.fill(clear,(byte)0);}
    }
    synchronized void write(JSONObject credential){
        FileOutputStream output=null;byte[] clear=credential.toString().getBytes(StandardCharsets.UTF_8);
        try{Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());output=file.startWrite();output.write(cipher.getIV());output.write(cipher.doFinal(clear));file.finishWrite(output);}catch(Exception invalid){if(output!=null)file.failWrite(output);throw new IllegalStateException("MFP_NATIVE_CREDENTIAL_PERSIST_FAILED");}finally{Arrays.fill(clear,(byte)0);}
    }
}
