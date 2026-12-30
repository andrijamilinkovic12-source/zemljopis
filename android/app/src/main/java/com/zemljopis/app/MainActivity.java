package com.zemljopis.app;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Build;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    // Ista početna boja kao native i web splash: nema tamnog kadra dok WebView učitava stranicu.
    private static final int ZEMLJOPIS_LAUNCH_BACKGROUND = Color.rgb(223, 244, 255);

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceIdentityPlugin.class);
        registerPlugin(DisplayLayoutPlugin.class);
        registerPlugin(GoogleAuthPlugin.class);
        getWindow().setBackgroundDrawable(new ColorDrawable(ZEMLJOPIS_LAUNCH_BACKGROUND));
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
        }
        enterImmersiveMode();

        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.setBackgroundColor(ZEMLJOPIS_LAUNCH_BACKGROUND);
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                private boolean pending;

                @Override
                public void handleOnBackPressed() {
                    // Lokalni ekran greške ne učitava JavaScript igre.
                    String errorUrl = getBridge().getErrorUrl();
                    if (errorUrl != null && errorUrl.equals(webView.getUrl())) {
                        if (!isFinishing() && !isDestroyed()) moveTaskToBack(true);
                        return;
                    }
                    if (pending) return;
                    pending = true;
                    webView.evaluateJavascript("window.zemljopisNazad?.()", result -> {
                        pending = false;
                        // Samo početni ekran i glavni meni vraćaju aplikaciju u pozadinu.
                        if ("false".equals(result) && !isFinishing() && !isDestroyed()) {
                            moveTaskToBack(true);
                        }
                    });
                }
            });
        }
    }

    // Ne zavisi od opcionog dodatka App. Ako JS još učitava podešavanja,
    // zastavica ostaje dostupna i pri prvom pokušaju reprodukcije.
    private void setGameAudioPaused(boolean paused) {
        WebView view = getBridge() == null ? null : getBridge().getWebView();
        if (view == null || isDestroyed()) return;
        view.evaluateJavascript("window.zemljopisZvukPauza=" + paused
            + ";window.dispatchEvent(new Event('zemljopis-zvuk-stanje'));", null);
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        // UI_HIDDEN je običan izlazak. Za njega web sloj već ima odloženo čišćenje.
        if (level < TRIM_MEMORY_RUNNING_LOW || level == TRIM_MEMORY_UI_HIDDEN) return;
        WebView view = getBridge() == null ? null : getBridge().getWebView();
        if (view != null && !isDestroyed()) {
            view.evaluateJavascript("window.dispatchEvent(new Event('zemljopis-memorija'));", null);
        }
    }

    @Override
    public void onPause() {
        setGameAudioPaused(true);
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        setGameAudioPaused(false);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersiveMode();
    }

    private void enterImmersiveMode() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
