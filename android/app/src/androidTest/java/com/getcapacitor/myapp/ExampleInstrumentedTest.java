package com.getcapacitor.myapp;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.ProviderInfo;
import android.content.res.AssetManager;
import android.security.NetworkSecurityPolicy;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.util.Scanner;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import com.zemljopis.app.BuildConfig;

@RunWith(AndroidJUnit4.class)
public class ExampleInstrumentedTest {
    @Test public void packagedVariantAndPermissions() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        String id = app.getPackageName();
        assertEquals(BuildConfig.APPLICATION_ID, id);
        assertEquals(0, app.getApplicationInfo().flags & ApplicationInfo.FLAG_ALLOW_BACKUP);
        assertFalse(NetworkSecurityPolicy.getInstance().isCleartextTrafficPermitted());
        ProviderInfo provider = app.getPackageManager().resolveContentProvider(id + ".fileprovider", 0);
        assertNotNull(provider);
        assertFalse(provider.exported);
        assertTrue(provider.grantUriPermissions);
        AssetManager assets = app.getAssets();
        JSONObject config;
        try (Scanner s = new Scanner(assets.open("capacitor.config.json"), "UTF-8")) {
            config = new JSONObject(s.useDelimiter("\\A").next());
        }
        assertEquals(id, config.getString("appId"));
        JSONObject server = config.getJSONObject("server");
        assertFalse(server.getBoolean("cleartext"));
        assertFalse(config.getJSONObject("android").getBoolean("allowMixedContent"));
        assertEquals(BuildConfig.DEBUG, config.getJSONObject("android").getBoolean("webContentsDebuggingEnabled"));
        boolean release = "release".equals(BuildConfig.BUILD_TYPE);
        assertEquals(release, server.has("url"));
        assertEquals(release, server.has("errorPath"));
        if (release) {
            assertTrue(server.getString("url").startsWith("https://"));
            try (InputStream in = assets.open("public/" + server.getString("errorPath"))) {
                assertTrue(in.read() >= 0);
            }
        }
        try (InputStream in = assets.open("public/index.html")) {
            assertTrue(in.read() >= 0);
        }
    }
}
