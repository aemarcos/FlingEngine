package com.flingengine.game;

import android.app.Activity;
import android.content.Intent;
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
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.text.DateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native Robad Year in Review screen backed by the authenticated account history API. */
public final class YearInReviewActivity extends Activity {
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String apiBase;
    private String apiToken;
    private String username;
    private LinearLayout content;
    private TextView status;
    private Button refreshButton;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        username = getIntent().getStringExtra("api_username");
        if (apiBase == null) apiBase = "";
        if (apiToken == null) apiToken = "";
        if (username == null) username = "Jugador";
        buildScreen();
        loadReview();
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable surface(int color, int stroke) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(15));
        shape.setStroke(dp(1), stroke);
        return shape;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextSize(size);
        label.setTextColor(color);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return label;
    }

    private LinearLayout card() {
        LinearLayout item = new LinearLayout(this);
        item.setOrientation(LinearLayout.VERTICAL);
        item.setPadding(dp(14), dp(13), dp(14), dp(13));
        item.setBackground(surface(0xFF1A2635, 0xFF34485E));
        return item;
    }

    private void addCard(View view) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
        params.bottomMargin = dp(10);
        content.addView(view, params);
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xFF0E1621);
        root.setPadding(dp(14), dp(12), dp(14), dp(12));

        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        TextView back = text("‹", 34, Color.WHITE, false);
        back.setGravity(Gravity.CENTER);
        toolbar.addView(back, new LinearLayout.LayoutParams(dp(42), dp(44)));
        back.setOnClickListener(v -> finish());
        TextView heading = text("TU AÑO EN ROBAD", 17, Color.WHITE, true);
        toolbar.addView(heading, new LinearLayout.LayoutParams(0, -2, 1f));
        TextView badge = text("RECAP", 11, 0xFFFFC45A, true);
        toolbar.addView(badge);
        root.addView(toolbar);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false);
        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(0, dp(8), 0, dp(12));
        scroll.addView(content, new ScrollView.LayoutParams(-1, -2));
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));

        status = text("Cargando tu historial de Robad...", 13, 0xFFB7C3D2, false);
        status.setPadding(dp(2), dp(7), dp(2), dp(7));
        root.addView(status);

        refreshButton = new Button(this);
        refreshButton.setText("Actualizar resumen");
        refreshButton.setAllCaps(false);
        refreshButton.setTextColor(Color.WHITE);
        refreshButton.setBackground(surface(0xFFB56A2F, 0xFFFFB82E));
        root.addView(refreshButton, new LinearLayout.LayoutParams(-1, dp(48)));
        refreshButton.setOnClickListener(v -> loadReview());

        setContentView(root);
    }

    private void loadReview() {
        if (apiBase.isEmpty() || apiToken.isEmpty()) {
            status.setText("No se encontró una sesión de Robad. Vuelve al menú e inicia sesión.");
            refreshButton.setEnabled(false);
            return;
        }
        refreshButton.setEnabled(false);
        status.setText("Recopilando tus partidas y datos de avatar...");
        io.execute(() -> {
            try {
                JSONObject data = RobadApiClient.request(
                        apiBase, "/api/me/year-in-review", "GET", null, apiToken);
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    renderReview(data);
                    refreshButton.setEnabled(true);
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    status.setText("No se pudo cargar tu año: " + error.getMessage());
                    refreshButton.setEnabled(true);
                });
            }
        });
    }

    private void renderReview(JSONObject data) {
        content.removeAllViews();
        int year = data.optInt("year", java.util.Calendar.getInstance().get(java.util.Calendar.YEAR));
        JSONObject account = data.optJSONObject("account");
        JSONObject stats = data.optJSONObject("stats");
        if (account == null) account = new JSONObject();
        if (stats == null) stats = new JSONObject();

        LinearLayout hero = card();
        TextView yearText = text(String.valueOf(year), 34, 0xFFFFC45A, true);
        hero.addView(yearText);
        hero.addView(text("Tu historia jugando Robad", 17, Color.WHITE, true));
        hero.addView(text("Este resumen usa los datos guardados en tu cuenta " + username + ".", 12, 0xFFB7C3D2, false));
        addCard(hero);

        LinearLayout accountCard = card();
        accountCard.addView(text("TU CUENTA", 12, 0xFFFFC45A, true));
        addInfoLine(accountCard, "Cuenta creada", formatDate(account.optString("createdAt", "")));
        addInfoLine(accountCard, "Primera partida registrada", formatDate(account.optString("firstPlayedAt", "")));
        addCard(accountCard);

        LinearLayout statsCard = card();
        statsCard.addView(text("TUS DATOS DE JUEGO", 12, 0xFFFFC45A, true));
        addInfoLine(statsCard, "Partidas registradas este año", String.valueOf(stats.optInt("visitsThisYear", 0)));
        addInfoLine(statsCard, "Días distintos jugando", String.valueOf(stats.optInt("daysPlayedThisYear", 0)));
        addInfoLine(statsCard, "Juegos diferentes este año", String.valueOf(stats.optInt("distinctGamesThisYear", 0)));
        addInfoLine(statsCard, "Entradas registradas en total", String.valueOf(stats.optInt("totalVisitsAllTime", 0)));
        addCard(statsCard);

        String coverage = stats.optString("historyCoverage", "no-detailed-history");
        TextView coverageNote = text(
                "El historial detallado se registra desde que esta función está activa. "
                        + (coverage.equals("no-detailed-history")
                        ? "Tu cuenta todavía no tiene partidas detalladas guardadas."
                        : "Las visitas antiguas que no se guardaron como eventos no se pueden reconstruir."),
                11, 0xFF9BAABD, false);
        coverageNote.setPadding(dp(3), 0, dp(3), dp(12));
        content.addView(coverageNote);

        JSONObject mostPlayed = data.optJSONObject("mostPlayedGame");
        LinearLayout topCard = card();
        topCard.addView(text("TU JUEGO MÁS JUGADO", 12, 0xFFFFC45A, true));
        if (mostPlayed != null) {
            topCard.addView(text(mostPlayed.optString("title", "Experiencia"), 20, Color.WHITE, true));
            addInfoLine(topCard, "Veces registradas", String.valueOf(mostPlayed.optInt("plays", 0)));
            if (!mostPlayed.optString("lastPlayedAt", "").isEmpty()) {
                addInfoLine(topCard, "Última partida registrada", formatDate(mostPlayed.optString("lastPlayedAt")));
            }
        } else {
            topCard.addView(text("Aún no hay suficientes datos para elegir un juego favorito.", 13, 0xFFB7C3D2, false));
        }
        addCard(topCard);

        LinearLayout gamesCard = card();
        gamesCard.addView(text("JUEGOS QUE HAS JUGADO", 12, 0xFFFFC45A, true));
        JSONArray games = data.optJSONArray("games");
        if (games == null || games.length() == 0) {
            gamesCard.addView(text("Todavía no hay un historial detallado de juegos.", 13, 0xFFB7C3D2, false));
        } else {
            for (int i = 0; i < games.length(); i++) {
                JSONObject game = games.optJSONObject(i);
                if (game == null) continue;
                addInfoLine(gamesCard, game.optString("title", "Experiencia"),
                        game.optInt("plays", 0) + " partidas");
            }
        }
        addCard(gamesCard);

        LinearLayout yearGames = card();
        yearGames.addView(text("TUS PARTIDAS DE " + year, 12, 0xFFFFC45A, true));
        JSONArray thisYear = data.optJSONArray("gamesThisYear");
        if (thisYear == null || thisYear.length() == 0) {
            yearGames.addView(text("Todavía no hay partidas detalladas registradas para este año.", 13, 0xFFB7C3D2, false));
        } else {
            for (int i = 0; i < thisYear.length(); i++) {
                JSONObject game = thisYear.optJSONObject(i);
                if (game == null) continue;
                addInfoLine(yearGames, game.optString("title", "Experiencia"),
                        game.optInt("plays", 0) + " · última vez: " + formatDate(game.optString("lastPlayedAt", "")));
            }
        }
        addCard(yearGames);

        JSONObject previous = data.optJSONObject("previousAvatar");
        JSONObject current = data.optJSONObject("currentAvatar");
        LinearLayout avatarCard = card();
        avatarCard.addView(text("TUS AVATARES", 12, 0xFFFFC45A, true));
        avatarCard.addView(text("Avatar anterior", 14, Color.WHITE, true));
        if (previous != null) {
            avatarCard.addView(text(previous.optString("name", "Avatar anterior"),
                    15, 0xFFD8E2EE, true));
            addInfoLine(avatarCard, "Tipo", avatarType(previous.optString("kind", "")));
            if (!previous.optString("recordedAt", "").isEmpty()) {
                addInfoLine(avatarCard, "Guardado", formatDate(previous.optString("recordedAt")));
            }
        } else {
            avatarCard.addView(text(
                    "No hay una captura anterior guardada. Robad empezará a guardar los cambios de avatar desde esta versión.",
                    12, 0xFF9BAABD, false));
        }
        TextView currentTitle = text("Avatar que usas ahora", 14, Color.WHITE, true);
        currentTitle.setPadding(0, dp(12), 0, dp(3));
        avatarCard.addView(currentTitle);
        if (current != null) {
            avatarCard.addView(text(current.optString("name", "Avatar actual"),
                    15, 0xFFD8E2EE, true));
            addInfoLine(avatarCard, "Tipo", avatarType(current.optString("kind", "")));
            addInfoLine(avatarCard, "Color de camiseta", current.optString("shirtColor", "Clásico"));
        } else {
            avatarCard.addView(text("No se pudo leer el avatar actual.", 12, 0xFF9BAABD, false));
        }
        Button editAvatar = new Button(this);
        editAvatar.setText("Abrir editor de avatar 3D");
        editAvatar.setAllCaps(false);
        editAvatar.setTextColor(Color.WHITE);
        editAvatar.setBackground(surface(0xFF315D87, 0xFF72A9D8));
        LinearLayout.LayoutParams editParams = new LinearLayout.LayoutParams(-1, dp(46));
        editParams.topMargin = dp(12);
        avatarCard.addView(editAvatar, editParams);
        editAvatar.setOnClickListener(v -> {
            Intent intent = new Intent(this, RobadStudioActivity.class);
            intent.putExtra("api_base", apiBase);
            intent.putExtra("api_token", apiToken);
            intent.putExtra("initial_view", "avatar");
            startActivity(intent);
        });
        addCard(avatarCard);

        status.setText("Resumen listo · " + stats.optInt("trackedHistoryEntries", 0) + " eventos detallados guardados.");
    }

    private void addInfoLine(LinearLayout parent, String label, String value) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(0, dp(7), 0, dp(7));
        TextView left = text(label, 12, 0xFFB7C3D2, false);
        row.addView(left, new LinearLayout.LayoutParams(0, -2, 1f));
        TextView right = text(value == null || value.isEmpty() ? "No registrado" : value,
                12, Color.WHITE, true);
        right.setGravity(Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        row.addView(right);
        parent.addView(row);
    }

    private String avatarType(String kind) {
        return "avatar3d".equals(kind) ? "Personaje 3D personalizado" : "Personaje clásico 3D de Robad";
    }

    private String formatDate(String iso) {
        if (iso == null || iso.trim().isEmpty()) return "No registrado";
        try {
            Date parsed = null;
            String[] patterns = {
                    "yyyy-MM-dd'T'HH:mm:ss.SSSX",
                    "yyyy-MM-dd'T'HH:mm:ssX",
                    "yyyy-MM-dd"
            };
            for (String pattern : patterns) {
                SimpleDateFormat parser = new SimpleDateFormat(pattern, Locale.US);
                parser.setLenient(false);
                ParsePosition position = new ParsePosition(0);
                Date candidate = parser.parse(iso, position);
                if (candidate != null && position.getIndex() == iso.length()) {
                    parsed = candidate;
                    break;
                }
            }
            if (parsed == null) parsed = new Date(Long.parseLong(iso));
            return DateFormat.getDateInstance(DateFormat.LONG, Locale.getDefault()).format(parsed);
        } catch (Exception ignored) {
            return iso;
        }
    }

    @Override protected void onDestroy() {
        io.shutdownNow();
        super.onDestroy();
    }
}
