package com.flingengine.game;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** In-app WebView support center backed by Robad's ticket API. */
public class SupportActivity extends Activity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private WebView web;
    private String apiBase, apiToken;
    private boolean isAdmin;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        isAdmin = getIntent().getBooleanExtra("is_admin", false);
        web = new WebView(this);
        web.setBackgroundColor(0xFF111116);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setSupportZoom(false);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new SupportBridge(), "RobadSupport");
        setContentView(web);
        web.loadDataWithBaseURL("https://support.robad.local/", pageHtml(), "text/html", "UTF-8", null);
    }

    private String pageHtml() {
        return "<!doctype html><html lang='es'><meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<style>body{margin:0;padding:22px;background:#111116;color:#f4f4f7;font:16px Arial}h1{font-size:27px;margin:4px 0}p{color:#b9b9c5;line-height:1.45}.card{background:#20202a;border:1px solid #373744;border-radius:16px;padding:16px;margin-top:18px}label{display:block;margin:14px 0 6px;color:#c9c9d1}input,textarea{box-sizing:border-box;width:100%;padding:13px;border:1px solid #494957;border-radius:10px;background:#15151c;color:white;font:15px Arial}textarea{height:150px;resize:vertical}button{border:0;border-radius:11px;background:#2878c8;color:white;padding:14px 16px;font-weight:bold;font-size:15px;margin-top:14px;width:100%}.secondary{background:#363642}#result{white-space:pre-wrap;color:#a9dfb9;margin-top:14px}</style>" +
                "<h1>" + (isAdmin ? "Centro de soporte · Administrador" : "Soporte de Robad") + "</h1><p>" +
                (isAdmin ? "Bandeja de solicitudes recibidas por Robad." : "Describe un error, problema de cuenta o dificultad al entrar a una partida. Tu solicitud se guardará para el equipo de Robad.") + "</p>" +
                "<div class='card'>" + (isAdmin ? "" : "<label for='subject'>Asunto</label><input id='subject' maxlength='80' placeholder='Ej. No puedo entrar a un juego'>" +
                "<label for='message'>Describe el problema</label><textarea id='message' maxlength='1800' placeholder='Cuéntanos qué sucedió y qué estabas haciendo…'></textarea>" +
                "<button onclick='sendTicket()'>Enviar al soporte</button>") +
                "<button class='secondary' onclick='loadTickets()'>" + (isAdmin ? "Actualizar solicitudes" : "Ver mis solicitudes") + "</button><div id='result'></div></div>" +
                "<script>function sendTicket(){const s=document.getElementById('subject').value.trim(),m=document.getElementById('message').value.trim();if(s.length<3||m.length<10){document.getElementById('result').textContent='Completa el asunto y describe el problema con al menos 10 caracteres.';return;}document.getElementById('result').textContent='Enviando…';RobadSupport.submit(s,m);}function loadTickets(){document.getElementById('result').textContent='Cargando solicitudes…';RobadSupport.loadTickets();}function onTicketResult(ok,msg){document.getElementById('result').textContent=msg;if(ok){document.getElementById('subject').value='';document.getElementById('message').value='';}}function onTickets(data){document.getElementById('result').textContent=data||'No hay solicitudes todavía.';}</script>" +
                "</html>";
    }

    private final class SupportBridge {
        @JavascriptInterface public void submit(String subject, String message) {
            io.execute(() -> {
                try {
                    JSONObject body = new JSONObject(); body.put("subject", subject); body.put("message", message);
                    JSONObject result = RobadApiClient.request(apiBase, "/api/support/tickets", "POST", body, apiToken);
                    JSONObject ticket = result.optJSONObject("ticket");
                    String id = ticket == null ? "" : ticket.optString("id", "");
                    String response = "Solicitud enviada. Número: " + id + ". El equipo de Robad ya puede revisarla.";
                    runOnUiThread(() -> web.evaluateJavascript("onTicketResult(true," + JSONObject.quote(response) + ")", null));
                } catch (Exception e) {
                    String error = "No se pudo enviar la solicitud: " + e.getMessage();
                    runOnUiThread(() -> web.evaluateJavascript("onTicketResult(false," + JSONObject.quote(error) + ")", null));
                }
            });
        }

        @JavascriptInterface public void loadTickets() {
            io.execute(() -> {
                try {
                    String endpoint = isAdmin ? "/api/admin/support/tickets?after=0" : "/api/support/tickets/mine";
                    JSONObject result = RobadApiClient.request(apiBase, endpoint, "GET", null, apiToken);
                    JSONArray items = result.optJSONArray("tickets");
                    StringBuilder output = new StringBuilder("Tus solicitudes:\n");
                    if (items != null && items.length() > 0) {
                        for (int i = 0; i < items.length(); i++) {
                            JSONObject ticket = items.optJSONObject(i); if (ticket == null) continue;
                            if (isAdmin) output.append(ticket.optString("username", "Jugador")).append(" · ");
                            output.append("• ").append(ticket.optString("subject", "Solicitud"))
                                    .append(" · ").append(ticket.optString("status", "open"));
                            if (isAdmin) output.append("\n").append(ticket.optString("message", ""));
                            if (!ticket.optString("adminReply", "").isEmpty()) output.append("\nRespuesta: ").append(ticket.optString("adminReply"));
                            output.append("\n");
                        }
                    } else output.append("No hay solicitudes todavía.");
                    String response = output.toString();
                    runOnUiThread(() -> web.evaluateJavascript("onTickets(" + JSONObject.quote(response) + ")", null));
                } catch (Exception e) {
                    String error = "No se pudieron cargar tus solicitudes: " + e.getMessage();
                    runOnUiThread(() -> web.evaluateJavascript("onTickets(" + JSONObject.quote(error) + ")", null));
                }
            });
        }
    }

    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onDestroy() { if (web != null) { web.removeJavascriptInterface("RobadSupport"); web.destroy(); } io.shutdownNow(); super.onDestroy(); }
}
