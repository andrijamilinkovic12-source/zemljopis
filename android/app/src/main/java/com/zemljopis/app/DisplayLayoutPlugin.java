package com.zemljopis.app;

import android.content.pm.ApplicationInfo;
import android.graphics.Rect;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.webkit.WebView;
import android.view.HapticFeedbackConstants;
import android.view.View;
import androidx.core.view.DisplayCutoutCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DisplayLayout")
public class DisplayLayoutPlugin extends Plugin {
    @PluginMethod
    public void debugStatus(PluginCall call) {
        JSObject result = new JSObject();
        int flags = getContext().getApplicationInfo().flags;
        result.put("debug", "debug".equals(BuildConfig.BUILD_TYPE)
                && (flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        call.resolve(result);
    }

    @PluginMethod
    public void keyboardTap(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject rezultat = new JSObject();
            try {
                WebView web = getBridge().getWebView();
                if (pauzirano || web == null || !web.hasWindowFocus() || !web.isHapticFeedbackEnabled()) return;
                Vibrator vibrator = web.getContext().getSystemService(Vibrator.class);
                if (vibrator == null || !vibrator.hasVibrator()) {
                    rezultat.put("dostupno", false);
                    return;
                }
                // Od Androida 13 sistem primenjuje podešavanje preko USAGE_TOUCH.
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU &&
                        Settings.System.getInt(web.getContext().getContentResolver(),
                            Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) == 0) return;
                if (!call.getBoolean("medium", false) || !mediumTap(vibrator)) {
                    web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                }
            } catch (SecurityException ignored) {
                // Sistem je odbio zahtev. Ne ponavljaj ga drugim putem.
            } finally {
                call.resolve(rezultat);
            }
        });
    }

    private volatile boolean pauzirano;

    @Override
    protected void handleOnPause() {
        pauzirano = true;
        super.handleOnPause();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        pauzirano = false;
    }

    private boolean mediumTap(Vibrator vibrator) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
        try {
            // Keep the pulse short enough for rapid two-thumb typing.
            VibrationEffect pulse = vibrator.hasAmplitudeControl()
                ? VibrationEffect.createOneShot(14, 140)
                : VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                vibrator.vibrate(pulse, new VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_TOUCH).build());
            } else {
                vibrator.vibrate(pulse, new android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            }
            return true;
        } catch (UnsupportedOperationException | IllegalArgumentException ignored) {
            return false;
        }
    }

    @PluginMethod
    public void topCutout(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView web = getBridge().getWebView();
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(web);
            JSObject result = new JSObject();
            DisplayCutoutCompat cutout = insets == null ? null : insets.getDisplayCutout();
            if (cutout != null && web.getWidth() > 0 && web.getHeight() > 0) {
                int[] pos = new int[2];
                web.getLocationInWindow(pos);
                int top = cutout.getSafeInsetTop();
                Rect bounds = new Rect();
                for (Rect rect : cutout.getBoundingRects()) {
                    if (rect.top < top && rect.bottom > pos[1]) bounds.union(rect);
                }
                result.put("width", web.getWidth());
                result.put("safeTop", Math.max(0, top - pos[1]));
                // Only the part of a cutout that reaches the WebView needs padding.
                View root = web.getRootView();
                result.put("safeLeft", Math.max(0, cutout.getSafeInsetLeft() - pos[0]));
                result.put("safeRight", Math.max(0, cutout.getSafeInsetRight()
                        - (root.getWidth() - pos[0] - web.getWidth())));
                result.put("safeBottom", Math.max(0, cutout.getSafeInsetBottom()
                        - (root.getHeight() - pos[1] - web.getHeight())));
                if (!bounds.isEmpty()) {
                    result.put("left", bounds.left - pos[0]);
                    result.put("right", bounds.right - pos[0]);
                }
            }
            call.resolve(result);
        });
    }
}
