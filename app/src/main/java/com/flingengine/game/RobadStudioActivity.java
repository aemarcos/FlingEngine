package com.flingengine.game;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.graphics.Color;
import android.graphics.Typeface;

/** Runs the complete Robad 1.9.113 Studio/web platform locally inside FlingEngine. */
public final class RobadStudioActivity extends Activity {
    private static final int FILE_PICKER_REQUEST = 7104;
    private static final String STUDIO_URL = "http://127.0.0.1:8081/studio";

    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private String initialView = "";
    private String apiToken = "";
    private LinearLayout root;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(13, 24, 39));
        getWindow().setNavigationBarColor(Color.rgb(13, 24, 39));
        initialView = getIntent().getStringExtra("initial_view");
        if (initialView == null) initialView = "";
        apiToken = getIntent().getStringExtra("api_token");
        if (apiToken == null) apiToken = "";
        buildWebView();
        if (!apiToken.isEmpty()) {
            CookieManager cookies = CookieManager.getInstance();
            cookies.setAcceptCookie(true);
            cookies.setCookie("http://127.0.0.1:8081/",
                    "aemarcos_session=" + apiToken + "; Path=/; HttpOnly; SameSite=Lax");
            cookies.flush();
        }
        webView.loadUrl(STUDIO_URL);
    }

    private void buildWebView() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(15, 25, 39));

        TextView heading = new TextView(this);
        heading.setText("ROBAD STUDIO  •  ROBAD 1.9.113");
        heading.setTextColor(Color.WHITE);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        heading.setTextSize(15);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setPadding(dp(16), dp(12), dp(16), dp(12));
        root.addView(heading, new LinearLayout.LayoutParams(-1, dp(48)));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(16, 24, 36));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!initialView.isEmpty() && url != null && url.startsWith(STUDIO_URL)) {
                    final String target = initialView.replaceAll("[^a-z]", "");
                    initialView = "";
                    view.postDelayed(() -> view.evaluateJavascript(
                            "(function(){var b=document.querySelector('.rail-button[data-view=\\\"" +
                                    target + "\\\"]');if(b)b.click();})()", null), 450L);
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Keep local Robad routes and its own Studio navigation in this WebView.
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (host == null || "127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                return false; // External libraries (e.g. Three.js CDN) load as page resources.
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showServerHelp();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
                fileChooserCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(intent, FILE_PICKER_REQUEST);
                    return true;
                } catch (Exception exception) {
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }
        });

        root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1f));
        setContentView(root);
    }

    private void showServerHelp() {
        if (isFinishing() || root.indexOfChild(webView) < 0) return;
        root.removeView(webView);
        TextView message = new TextView(this);
        message.setText("No se pudo conectar con Robad Studio.\n\nAbre Termux y ejecuta:\n\ncd ~/FlingEngine_v0.5.15\nbash start-all-termux.sh 7777\n\nMantén Termux ejecutándose y vuelve a abrir Robad Studio.");
        message.setTextColor(Color.WHITE);
        message.setTextSize(15);
        message.setGravity(Gravity.CENTER);
        message.setPadding(dp(24), dp(24), dp(24), dp(24));
        root.addView(message, new LinearLayout.LayoutParams(-1, 0, 1f));
        Button retry = new Button(this);
        retry.setText("Reintentar conexión");
        retry.setOnClickListener(v -> {
            root.removeView(message);
            root.removeView(retry);
            root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1f));
            webView.loadUrl(STUDIO_URL);
        });
        root.addView(retry, new LinearLayout.LayoutParams(-1, dp(52)));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_PICKER_REQUEST || fileChooserCallback == null) return;
        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                int count = data.getClipData().getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) results[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
        }
        fileChooserCallback.onReceiveValue(results);
        fileChooserCallback = null;
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (fileChooserCallback != null) fileChooserCallback.onReceiveValue(null);
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
