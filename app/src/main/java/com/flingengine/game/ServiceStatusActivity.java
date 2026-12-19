package com.flingengine.game;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native service-health screen. It never opens the browser game client. */
public class ServiceStatusActivity extends Activity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String apiBase;
    private String apiToken;
    private LinearLayout list;
    private TextView summary;
    private TextView checkedAt;
    private TextView serverError;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        buildScreen();
        refresh();
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private GradientDrawable rounded(int color, int border) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(14));
        drawable.setStroke(dp(1), border);
        return drawable;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(18), dp(16), dp(16));
        root.setBackgroundColor(0xFF101722);

        TextView title = text("ESTADO DE ROBAD", 23, Color.WHITE, true);
        root.addView(title);
        TextView subtitle = text("Estado real de los servicios principales del servidor.", 13, 0xFFB8C5D5, false);
        subtitle.setPadding(0, dp(4), 0, dp(12));
        root.addView(subtitle);

        LinearLayout summaryCard = new LinearLayout(this);
        summaryCard.setOrientation(LinearLayout.VERTICAL);
        summaryCard.setPadding(dp(13), dp(12), dp(13), dp(12));
        summaryCard.setBackground(rounded(0xFF1A2737, 0xFF354A62));
        summary = text("Consultando servicios…", 15, Color.WHITE, true);
        checkedAt = text("Última comprobación: pendiente", 11, 0xFF9FB0C4, false);
        checkedAt.setPadding(0, dp(5), 0, 0);
        summaryCard.addView(summary);
        summaryCard.addView(checkedAt);
        root.addView(summaryCard);

        LinearLayout actions = new LinearLayout(this);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        Button refresh = new Button(this);
        refresh.setText("Actualizar estado");
        refresh.setAllCaps(false);
        refresh.setOnClickListener(v -> refresh());
        Button close = new Button(this);
        close.setText("Cerrar");
        close.setAllCaps(false);
        close.setOnClickListener(v -> finish());
        actions.addView(refresh, new LinearLayout.LayoutParams(0, dp(48), 1f));
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(0, dp(48), 1f);
        closeParams.leftMargin = dp(8);
        actions.addView(close, closeParams);
        root.addView(actions);

        serverError = text("", 12, 0xFFFF9A8B, false);
        serverError.setPadding(0, dp(5), 0, dp(6));
        root.addView(serverError);

        ScrollView scroll = new ScrollView(this);
        list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));
        setContentView(root);
    }

    private void refresh() {
        if (apiBase == null || apiToken == null) {
            serverError.setText("Inicia sesión para consultar los servicios de Robad.");
            return;
        }
        serverError.setText("Consultando…");
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase, "/api/service-status", "GET", null, apiToken);
                runOnUiThread(() -> render(result));
            } catch (Exception error) {
                runOnUiThread(() -> {
                    summary.setText("No se pudo consultar el servidor.");
                    serverError.setText(error.getMessage() == null ? "Error de conexión." : error.getMessage());
                    checkedAt.setText("Última comprobación: sin respuesta");
                });
            }
        });
    }

    private void render(JSONObject result) {
        JSONObject counts = result.optJSONObject("summary");
        int operational = counts == null ? 0 : counts.optInt("operational");
        int disabled = counts == null ? 0 : counts.optInt("disabled");
        int degraded = counts == null ? 0 : counts.optInt("degraded");
        int total = counts == null ? 0 : counts.optInt("total");
        summary.setText(operational + " de " + total + " servicios operativos · "
                + disabled + " desactivados · " + degraded + " con incidencias");
        checkedAt.setText("Comprobado: " + result.optString("checkedAt", "ahora"));
        serverError.setText("");

        list.removeAllViews();
        JSONArray services = result.optJSONArray("services");
        if (services == null || services.length() == 0) {
            list.addView(text("El servidor no devolvió servicios.", 13, 0xFFB8C5D5, false));
            return;
        }
        for (int i = 0; i < services.length(); i++) {
            JSONObject item = services.optJSONObject(i);
            if (item == null) continue;
            String status = item.optString("status", "degraded");
            int accent = "operational".equals(status) ? 0xFF47C78A
                    : "disabled".equals(status) ? 0xFFFFC45A : 0xFFFF8179;
            String label = "operational".equals(status) ? "OPERATIVO"
                    : "disabled".equals(status) ? "DESACTIVADO" : "CON INCIDENCIAS";

            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.VERTICAL);
            card.setPadding(dp(13), dp(11), dp(13), dp(11));
            card.setBackground(rounded(0xFF192331, 0xFF33465D));
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
            params.topMargin = dp(7);

            LinearLayout heading = new LinearLayout(this);
            heading.setGravity(Gravity.CENTER_VERTICAL);
            TextView name = text(item.optString("name", item.optString("id", "Servicio")), 15, Color.WHITE, true);
            heading.addView(name, new LinearLayout.LayoutParams(0, -2, 1f));
            TextView badge = text(label, 10, accent, true);
            badge.setGravity(Gravity.CENTER);
            badge.setPadding(dp(7), dp(4), dp(7), dp(4));
            badge.setBackground(rounded(0xFF101722, accent));
            heading.addView(badge);
            card.addView(heading);

            TextView detail = text(item.optString("message", ""), 12, 0xFFAFBDCC, false);
            detail.setPadding(0, dp(6), 0, 0);
            card.addView(detail);
            list.addView(card, params);
        }
    }

    @Override protected void onDestroy() {
        io.shutdownNow();
        super.onDestroy();
    }
}
