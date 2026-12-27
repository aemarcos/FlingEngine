package com.flingengine.game;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

/** Opens Robad's existing Shorts feed in-app and keeps the authenticated API session. */
public final class ShortsActivity extends Activity {
    private static final int REQUEST_SHORTS_VIDEO = 6404;
    private WebView webView;
    private ValueCallback<Uri[]> pendingFileCallback;
    private String apiBase;
    private String apiToken;
    private boolean tokenInjected;
    private boolean shortsOpened;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        if (!validBase(apiBase) || apiToken == null || apiToken.isEmpty()) {
            showError("No hay una sesión válida para abrir Robad Shorts.");
            return;
        }

        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0E1017);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setSupportMultipleWindows(false);
        webView.addJavascriptInterface(new RobadShareBridge(), "RobadNativeShare");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view,
                    ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = filePathCallback;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                picker.setType("video/*");
                picker.putExtra(Intent.EXTRA_MIME_TYPES,
                        new String[]{"video/mp4", "video/webm", "video/*"});
                try {
                    startActivityForResult(picker, REQUEST_SHORTS_VIDEO);
                } catch (Exception error) {
                    pendingFileCallback = null;
                    filePathCallback.onReceiveValue(null);
                    Toast.makeText(ShortsActivity.this,
                            "No se pudo abrir el selector de videos.", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });

        final String origin = trimTrailingSlash(apiBase);
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!url.startsWith(origin)) return;
                if (!tokenInjected) {
                    tokenInjected = true;
                    String quotedToken = JSONObject.quote(apiToken);
                    view.evaluateJavascript(
                            "(function(){localStorage.setItem('aemarcos_token'," + quotedToken + ");return true;})()",
                            result -> view.post(view::reload));
                } else {
                    // The JavaScript context is recreated on reload, so install the
                    // native share bridge after the authenticated page has loaded.
                    view.evaluateJavascript(
                            "(function(){try{Object.defineProperty(window.navigator,'share',{configurable:true,value:function(data){" +
                            "window.RobadNativeShare.share((data&&data.title)||'Robad Short'," +
                            "(data&&data.text)||'',(data&&data.url)||window.location.href);return Promise.resolve();}})}catch(e){}return true;})()",
                            null);
                    if (!shortsOpened) {
                        shortsOpened = true;
                        view.postDelayed(() -> view.evaluateJavascript(
                                "(function(){var b=document.getElementById('shortsLauncher');if(b)b.click();})()",
                                null), 300L);
                    }
                }
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url == null || url.isEmpty()) return true;
                if (isSameOrigin(origin, url) || url.startsWith("about:blank")) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) { }
                return true;
            }
        });

        setContentView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        webView.loadUrl(origin + "/");
    }

    private boolean validBase(String value) {
        if (value == null || value.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(value.trim());
            return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                    && uri.getHost() != null && uri.getUserInfo() == null;
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private static boolean isSameOrigin(String expectedOrigin, String candidate) {
        try {
            Uri expected = Uri.parse(expectedOrigin);
            Uri actual = Uri.parse(candidate);
            return expected.getScheme() != null && actual.getScheme() != null
                    && expected.getScheme().equalsIgnoreCase(actual.getScheme())
                    && expected.getHost() != null && expected.getHost().equalsIgnoreCase(actual.getHost())
                    && expected.getPort() == actual.getPort();
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private static String trimTrailingSlash(String value) {
        String result = value.trim();
        while (result.endsWith("/")) result = result.substring(0, result.length() - 1);
        return result;
    }

    private void showError(String message) {
        TextView text = new TextView(this);
        text.setText(message + "\n\nCierra esta pantalla e inicia sesión de nuevo.");
        text.setTextColor(0xFFFFFFFF);
        text.setTextSize(16);
        text.setGravity(android.view.Gravity.CENTER);
        text.setPadding(32, 32, 32, 32);
        text.setBackgroundColor(0xFF0E1017);
        setContentView(text);
    }

    private final class RobadShareBridge {
        @JavascriptInterface public void share(String title, String text, String url) {
            runOnUiThread(() -> {
                String sharedText = (text == null ? "" : text.trim());
                if (url != null && (url.startsWith("https://") || url.startsWith("http://")))
                    sharedText = sharedText.isEmpty() ? url : sharedText + "\n" + url;
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title == null ? "Robad Short" : title);
                send.putExtra(Intent.EXTRA_TEXT, sharedText);
                startActivity(Intent.createChooser(send, "Compartir Short"));
            });
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_SHORTS_VIDEO || pendingFileCallback == null) return;
        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null) {
            Uri selected = data.getData();
            if (selected != null) results = new Uri[]{selected};
        }
        pendingFileCallback.onReceiveValue(results);
        pendingFileCallback = null;
    }

    @Override public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript(
                    "(function(){var viewer=document.getElementById('shortsViewer');" +
                    "if(viewer&&!viewer.classList.contains('hidden')){if(window.closeShortsViewer)closeShortsViewer();return true;}" +
                    "var overlay=document.getElementById('shortsOverlay');" +
                    "if(overlay&&!overlay.classList.contains('hidden')){overlay.classList.add('hidden');return true;}return false;})()",
                    result -> { if ("false".equals(result)) finish(); });
        } else {
            super.onBackPressed();
        }
    }

    @Override protected void onDestroy() {
        if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
        pendingFileCallback = null;
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
