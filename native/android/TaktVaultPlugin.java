package __TAKT_PACKAGE__;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * TAKT v5 Native Android Keystore Vault (S15).
 * Uses non-exportable AES-256-GCM SecretKey stored in AndroidKeyStore and
 * persists IV + ciphertext in private SharedPreferences.
 */
@CapacitorPlugin(name = "TaktVault")
public class TaktVaultPlugin extends Plugin {
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "takt_vault_aes256_v1";
    private static final String PREFS_NAME = "takt_secure_vault_v1";
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_IV_BYTES = 12;
    private static final int GCM_TAG_BITS = 128;

    @RequiresApi(Build.VERSION_CODES.M)
    private synchronized SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
            if (entry instanceof KeyStore.SecretKeyEntry) {
                return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
            }
        }
        KeyGenerator keyGen = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        );
        KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build();
        keyGen.init(spec);
        return keyGen.generateKey();
    }

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String provider = call.getString("provider");
        String json = call.getString("json");
        if (!TaktVaultValidator.isAllowedProvider(provider)) {
            call.reject("Invalid vault provider");
            return;
        }
        if (!TaktVaultValidator.isValidJsonPayload(json)) {
            call.reject("Invalid vault payload size");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            call.reject("Android Keystore AES requires API 23+");
            return;
        }
        try {
            SecretKey key = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, key);
            byte[] iv = cipher.getIV();
            byte[] cipherBytes = cipher.doFinal(json.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[iv.length + cipherBytes.length];
            System.arraycopy(iv, 0, combined, 0, iv.length);
            System.arraycopy(cipherBytes, 0, combined, iv.length, cipherBytes.length);
            String encoded = Base64.encodeToString(combined, Base64.NO_WRAP);
            boolean ok = getPrefs().edit().putString("v1_" + provider, encoded).commit();
            JSObject out = new JSObject();
            out.put("ok", ok);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Keystore encryption failed");
        }
    }

    @PluginMethod
    public void get(PluginCall call) {
        String provider = call.getString("provider");
        if (!TaktVaultValidator.isAllowedProvider(provider)) {
            call.reject("Invalid vault provider");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            call.reject("Android Keystore AES requires API 23+");
            return;
        }
        try {
            String encoded = getPrefs().getString("v1_" + provider, null);
            JSObject out = new JSObject();
            if (encoded == null || encoded.isEmpty()) {
                out.put("json", JSObject.NULL);
                call.resolve(out);
                return;
            }
            byte[] combined = Base64.decode(encoded, Base64.NO_WRAP);
            if (combined.length <= GCM_IV_BYTES) {
                out.put("json", JSObject.NULL);
                call.resolve(out);
                return;
            }
            byte[] iv = new byte[GCM_IV_BYTES];
            byte[] cipherBytes = new byte[combined.length - GCM_IV_BYTES];
            System.arraycopy(combined, 0, iv, 0, GCM_IV_BYTES);
            System.arraycopy(combined, GCM_IV_BYTES, cipherBytes, 0, cipherBytes.length);

            SecretKey key = getOrCreateSecretKey();
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            byte[] plain = cipher.doFinal(cipherBytes);
            out.put("json", new String(plain, StandardCharsets.UTF_8));
            call.resolve(out);
        } catch (Exception e) {
            // Corrupted or invalidated keystore entry: remove stale ciphertext cleanly
            getPrefs().edit().remove("v1_" + provider).apply();
            JSObject out = new JSObject();
            out.put("json", JSObject.NULL);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void delete(PluginCall call) {
        String provider = call.getString("provider");
        if (!TaktVaultValidator.isAllowedProvider(provider)) {
            call.reject("Invalid vault provider");
            return;
        }
        boolean ok = getPrefs().edit().remove("v1_" + provider).commit();
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }

    @PluginMethod
    public void clearAll(PluginCall call) {
        boolean ok = getPrefs().edit().clear().commit();
        JSObject out = new JSObject();
        out.put("ok", ok);
        call.resolve(out);
    }
}
