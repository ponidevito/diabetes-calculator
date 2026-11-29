package com.diacalc.app;

import android.graphics.Color;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new ThemeBridge(), "AndroidTheme");
        }

        // Handle system Back button gracefully inside the SPA (close modals/dropdowns, return to calculator)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv == null) {
                    finish();
                    return;
                }
                wv.evaluateJavascript(
                    "(function(){ return window.__bucHandleBack ? String(window.__bucHandleBack()) : 'false'; })()",
                    result -> {
                        if (!"\"true\"".equals(result) && !"true".equals(result)) {
                            if (wv.canGoBack()) {
                                wv.goBack();
                            } else {
                                finish();
                            }
                        }
                    }
                );
            }
        });
    }

    private class ThemeBridge {
        @JavascriptInterface
        public void setDark(final boolean isDark) {
            runOnUiThread(() -> {
                int bg = isDark ? Color.parseColor("#111214") : Color.parseColor("#f6f6f4");
                getWindow().setStatusBarColor(bg);
                getWindow().setNavigationBarColor(bg);
                WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
            });
        }
    }
}
