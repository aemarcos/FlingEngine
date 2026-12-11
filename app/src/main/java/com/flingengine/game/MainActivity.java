package com.flingengine.game;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;

import java.util.ArrayList;
import java.util.List;

/**
 * Login/registration + published-games list. Talks to the Termux server
 * through NetBridge (JNIBridge.cpp), which reuses the same NetClient/Protocol
 * the native game engine uses — one networking implementation, not two.
 *
 * Server message type numbers (see network/Protocol.h MsgType):
 *   3 = LoginOk, 4 = LoginFail, 6 = GameListResponse
 */
public class MainActivity extends Activity {
    private static final String SERVER_HOST = "127.0.0.1"; // <-- point this at your Termux phone's IP
    private static final int SERVER_PORT = 7777;

    private final NetBridge net = new NetBridge();
    private final Handler handler = new Handler();

    private EditText userField, passField;
    private TextView statusText;
    private ListView gameListView;
    private Button playButton;

    private final List<String[]> games = new ArrayList<>(); // [id, title, description]
    private String loggedInUser = null;
    private int selectedGameIndex = -1;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(buildUi());

        new Thread(() -> {
            boolean connected = net.nativeConnect(SERVER_HOST, SERVER_PORT);
            runOnUiThread(() -> statusText.setText(connected
                    ? "Conectado al servidor. Inicia sesion o registrate."
                    : "No se pudo conectar al servidor (" + SERVER_HOST + ":" + SERVER_PORT + ")"));
        }).start();

        handler.post(pollRunnable);
    }

    private View buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(32, 64, 32, 32);

        TextView title = new TextView(this);
        title.setText("FlingEngine");
        title.setTextSize(28);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        userField = new EditText(this);
        userField.setHint("Usuario");
        root.addView(userField);

        passField = new EditText(this);
        passField.setHint("Contrasena");
        passField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        root.addView(passField);

        LinearLayout authRow = new LinearLayout(this);
        Button registerBtn = new Button(this);
        registerBtn.setText("Registrarse");
        registerBtn.setOnClickListener(v -> net.nativeRegister(userField.getText().toString(),
                passField.getText().toString()));
        Button loginBtn = new Button(this);
        loginBtn.setText("Entrar");
        loginBtn.setOnClickListener(v -> net.nativeLogin(userField.getText().toString(),
                passField.getText().toString()));
        authRow.addView(registerBtn);
        authRow.addView(loginBtn);
        root.addView(authRow);

        statusText = new TextView(this);
        statusText.setText("Conectando...");
        root.addView(statusText);

        TextView gamesLabel = new TextView(this);
        gamesLabel.setText("Juegos publicados:");
        gamesLabel.setTextSize(18);
        root.addView(gamesLabel);

        gameListView = new ListView(this);
        gameListView.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, new ArrayList<String>()));
        gameListView.setOnItemClickListener((parent, view, position, id) -> {
            selectedGameIndex = position;
            playButton.setEnabled(loggedInUser != null);
        });
        root.addView(gameListView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        playButton = new Button(this);
        playButton.setText("Jugar");
        playButton.setEnabled(false);
        playButton.setOnClickListener(v -> launchSelectedGame());
        root.addView(playButton);

        return root;
    }

    private final Runnable pollRunnable = new Runnable() {
        @Override
        public void run() {
            String event;
            while ((event = net.nativePollEvent()) != null) {
                handleServerEvent(event);
            }
            handler.postDelayed(this, 150);
        }
    };

    private void handleServerEvent(String encoded) {
        int sep = encoded.indexOf('|');
        if (sep < 0) return;
        int type = Integer.parseInt(encoded.substring(0, sep));
        String payload = encoded.substring(sep + 1);

        switch (type) {
            case 3: // LoginOk
                loggedInUser = payload;
                statusText.setText("Sesion iniciada como " + loggedInUser);
                net.nativeRequestGameList();
                break;
            case 4: // LoginFail
                statusText.setText("Error: " + payload);
                break;
            case 6: // GameListResponse: "id,title,desc,players;id,title,desc,players;..."
                games.clear();
                for (String entry : payload.split(";")) {
                    if (entry.isEmpty()) continue;
                    games.add(entry.split(",", 4));
                }
                List<String> titles = new ArrayList<>();
                for (String[] g : games) titles.add(g.length > 1 ? g[1] : g[0]);
                gameListView.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, titles));
                break;
            default:
                break;
        }
    }

    private void launchSelectedGame() {
        if (selectedGameIndex < 0 || selectedGameIndex >= games.size() || loggedInUser == null) return;
        String gameId = games.get(selectedGameIndex)[0];

        Intent intent = new Intent(this, android.app.NativeActivity.class);
        intent.putExtra("game_id", gameId);
        intent.putExtra("server_host", SERVER_HOST);
        intent.putExtra("server_port", SERVER_PORT);
        intent.putExtra("player_name", loggedInUser);
        startActivity(intent);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(pollRunnable);
        net.nativeDisconnect();
        super.onDestroy();
    }
}
