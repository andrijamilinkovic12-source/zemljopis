package com.zemljopis.app;

import android.provider.Settings;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DeviceIdentity")
public class DeviceIdentityPlugin extends Plugin {
    @PluginMethod
    public void getId(PluginCall call) {
        String androidId = Settings.Secure.getString(
            getContext().getContentResolver(),
            Settings.Secure.ANDROID_ID
        );

        JSObject result = new JSObject();
        if (androidId == null || androidId.length() < 8) {
            call.reject("Identitet uređaja nije dostupan.");
            return;
        }
        try {
            // Oznaka za ograničenje broja gostiju. Ne koristi se za prijavu.
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest(("android_" + androidId).getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(64);
            for (byte b : digest) {
                hex.append(Character.forDigit((b >>> 4) & 15, 16));
                hex.append(Character.forDigit(b & 15, 16));
            }
            result.put("oznaka", hex.toString());
        } catch (NoSuchAlgorithmException error) {
            call.reject("Oznaka uređaja nije dostupna.");
            return;
        }
        call.resolve(result);
    }
}
