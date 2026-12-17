package com.zemljopis.app;

import android.graphics.Rect;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.webkit.WebView;
import android.view.HapticFeedbackConstants;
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
    public void keyboardTap(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            WebView web = getBridge().getWebView();
            if (web != null && web.hasWindowFocus()) {
                if (!call.getBoolean("medium", false) || !mediumTap(web)) {
                    web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                }
            }
            call.resolve();
        });
    }

    private boolean mediumTap(WebView web) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !web.isHapticFeedbackEnabled()) return false;
        Vibrator vibrator = web.getContext().getSystemService(Vibrator.class);
        if (vibrator == null || !vibrator.hasVibrator()) return false;
        try {
            // Keep the pulse short enough for rapid two-thumb typing.
            VibrationEffect pulse = vibrator.hasAmplitudeControl()
                ? VibrationEffect.createOneShot(14, 140)
                : VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                vibrator.vibrate(pulse, new VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_TOUCH).build());
            } else {
                if (Settings.System.getInt(web.getContext().getContentResolver(),
                        Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) == 0) return true;
                vibrator.vibrate(pulse, new android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            }
            return true;
        } catch (SecurityException ignored) {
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
            if (cutout != null && web.getWidth() > 0) {
                int[] pos = new int[2];
                web.getLocationInWindow(pos);
                int top = cutout.getSafeInsetTop();
                Rect bounds = new Rect();
                for (Rect rect : cutout.getBoundingRects()) {
                    if (rect.top < top && rect.bottom > pos[1]) bounds.union(rect);
                }
                result.put("width", web.getWidth());
                result.put("safeTop", Math.max(0, top - pos[1]));
                if (!bounds.isEmpty()) {
                    result.put("left", bounds.left - pos[0]);
                    result.put("right", bounds.right - pos[0]);
                }
            }
            call.resolve(result);
        });
    }
}
