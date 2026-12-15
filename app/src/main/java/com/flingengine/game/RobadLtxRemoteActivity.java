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

/** Opens LTX Desktop's paired LAN Remote workspace for local image/video generation. */
public final class RobadLtxRemoteActivity extends Activity {
    private static final int FILE_PICKER_REQUEST = 7105;

    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private LinearLayout root;
    private String remoteBase;
    private String pairingUrl;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        remoteBase = getIntent().getStringExtra("ltx_remote_base");
        pairingUrl = getIntent().getStringExtra("ltx_pairing_url");
        if (remoteBase == null || remoteBase.trim().isEmpty()) {
            finish();
            return;
        }
        Uri base = Uri.parse(remoteBase);
        if (base.getHost() == null || base.getPort() != 41955
                || (!"http".equalsIgnoreCase(base.getScheme()) && !"https".equalsIgnoreCase(base.getScheme()))) {
            finish();
            return;
        }
        getWindow().setStatusBarColor(Color.rgb(15, 25, 39));
        getWindow().setNavigationBarColor(Color.rgb(15, 25, 39));
        buildWebView();
        webView.loadUrl(pairingUrl == null || pairingUrl.trim().isEmpty() ? remoteBase : pairingUrl);
    }

    private void buildWebView() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(15, 25, 39));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(14), dp(8), dp(14), dp(8));
        TextView title = new TextView(this);
        title.setText("ROBAD AI  •  GENERACIÓN LOCAL LTX");
        title.setTextColor(Color.WHITE);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setTextSize(14);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        Button back = new Button(this);
        back.setText("Volver");
        back.setAllCaps(false);
        back.setOnClickListener(v -> finish());
        header.addView(back, new LinearLayout.LayoutParams(-2, dp(42)));
        root.addView(header);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(15, 25, 39));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setLoadsImagesAutomatically(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        final String expectedHost = Uri.parse(remoteBase).getHost();
        final int expectedPort = Uri.parse(remoteBase).getPort();
        final String expectedScheme = Uri.parse(remoteBase).getScheme();
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isSameLtxOrigin(uri, expectedScheme, expectedHost, expectedPort)) return false;
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showServerHelp();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (pairingUrl != null && !pairingUrl.trim().isEmpty()
                        && url != null && url.startsWith(remoteBase)) {
                    // The pairing route exchanges the one-time grant and removes it from the visible URL.
                    pairingUrl = "";
                }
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

    private boolean isSameLtxOrigin(Uri uri, String scheme, String host, int port) {
        return uri != null
                && scheme.equalsIgnoreCase(String.valueOf(uri.getScheme()))
                && host.equalsIgnoreCase(String.valueOf(uri.getHost()))
                && port == uri.getPort();
    }

    private void showServerHelp() {
        if (isFinishing() || webView == null || root.indexOfChild(webView) < 0) return;
        root.removeView(webView);
        TextView message = new TextView(this);
        message.setText(
                "No se pudo abrir LTX Desktop Remote. Comprueba que LTX Desktop esté abierto en Ubuntu, " +
                "que Remote esté activado y que el teléfono pueda alcanzar el puerto 41955 del servidor.\\n\\n" +
                "Para el primer acceso, vuelve a Robad AI y pega el enlace completo del QR de emparejamiento."
        );
        message.setTextColor(Color.WHITE);
        message.setTextSize(15);
        message.setGravity(Gravity.CENTER);
        message.setPadding(dp(24), dp(24), dp(24), dp(24));
        root.addView(message, new LinearLayout.LayoutParams(-1, 0, 1f));
        Button retry = new Button(this);
        retry.setText("Reintentar");
        retry.setOnClickListener(v -> {
            root.removeView(message);
            root.removeView(retry);
            root.addView(webView, new LinearLayout.LayoutParams(-1, 0, 1f));
            webView.loadUrl(remoteBase);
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
