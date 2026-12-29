package com.flingengine.game;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.app.AlertDialog;
import android.app.Dialog;
import android.app.NativeActivity;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.SoundPool;
import android.util.Log;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.Window;
import android.view.WindowManager;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.view.animation.LinearInterpolator;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONObject;

/** Native C++ game activity with a full-screen, classic-style join overlay and chat UI. */
public class GameNativeActivity extends NativeActivity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ArrayDeque<String> chatLines = new ArrayDeque<>();
    private Dialog chatHudDialog;
    private Dialog gameChatDialog;
    private Dialog pauseMenuDialog;
    private LinearLayout pauseMenuPageContent;
    private LinearLayout pauseRosterContainer;
    private TextView pauseRosterStatus;
    private TextView pausePeopleTab;
    private TextView pauseSettingsTab;
    private TextView pauseHelpTab;
    private String pauseMenuSelectedPage = "people";
    private final Map<String, Bitmap> pauseAvatarThumbnailCache = new HashMap<>();
    private final Set<String> pauseAvatarThumbnailLoads = new HashSet<>();
    private final Set<String> pauseAvatarThumbnailRequests = new HashSet<>();
    private final ExecutorService pauseAvatarThumbnailIo = Executors.newFixedThreadPool(2);
    private volatile String avatarThumbnailDataUrl;
    private boolean ownAvatarThumbnailRequested;
    private TextView voiceToggleButton;
    private TextView remoteAudioToggleButton;
    private TextView voiceStatusText;
    private RobadVoiceChat voiceChat;
    private NativeTcpSocketProxy nativeTcpProxy;
    private SoundPool gameSoundPool;
    private File jumpSoundFile;
    private File flingSoundFile;
    private File deathSoundFile;
    private int walkingSoundId;
    private int walkingSoundStreamId;
    private int jumpSoundId;
    private int flingSoundId;
    private int deathSoundId;
    private boolean walkingSoundLoaded;
    private boolean walkingSoundRequested;
    private boolean jumpSoundLoaded;
    private boolean flingSoundLoaded;
    private boolean deathSoundLoaded;
    private final ArrayDeque<PendingGameplaySound> pendingGameplaySounds = new ArrayDeque<>();

    private static final class PendingGameplaySound {
        final int sampleId;
        final String name;
        PendingGameplaySound(int sampleId, String name) {
            this.sampleId = sampleId;
            this.name = name;
        }
    }
    private String nativeProxyStartupError;
    private boolean remoteAudioMuted = false;
    private boolean offlineMode = false;
    private static final int REQUEST_GAME_MICROPHONE = 7301;
    private TextView chatTranscript;
    private EditText gameChatInput;
    private LinearLayout murderHud;
    private LinearLayout flingTutorialHud;
    private TextView flingTutorialTitle;
    private TextView flingTutorialBody;
    private TextView flingTutorialProgress;
    private LinearLayout murderVoteRow;
    private TextView murderVoteHint;
    private TextView murderPhaseText;
    private TextView murderRoleText;
    private TextView murderEventText;
    private TextView murderMapText;
    private Button murderVoteHotel;
    private Button murderVoteMansion;
    private Button murderVoteNeon;
    private Button murderActionButton;
    private LinearLayout murderHotbar;
    private TextView murderWeaponSlot;
    private FrameLayout overlayRoot;
    private FrameLayout christmasHudRoot;
    private LinearLayout christmasGiftSlots;
    private TextView christmasGiftCountText;
    private FrameLayout christmasMessageCard;
    private TextView christmasMessageText;
    private final ArrayList<TextView> christmasSlotViews = new ArrayList<>();
    private FrameLayout joiningOverlay;
    private Dialog joiningDialog;
    private long joiningStartedAt;
    private TextView joiningStatusText;
    private TextView waitingServerText;
    private ImageView joiningThumbnail;
    private Bitmap joinBackgroundBitmap;
    private boolean lanMode = false;
    private boolean lanServerErrorShown = false;
    private ImageView lanJoinSpinner;
    private ObjectAnimator lanJoinSpinnerRotation;
    private View joiningThumbnailStack;
    private ObjectAnimator joiningThumbnailSpin;
    private boolean joinReadyAnimationStarted;
    private String presenceApiBase;
    private String presenceApiToken;
    private String presenceGameId;
    private String presenceGameTitle;
    private String presenceInstanceId = "default";
    private long gameStartedAtElapsed = 0L;
    private boolean gameStartReported = false;
    private long serverRotationAtEpochMs = 0L;
    private boolean serverRotationWarningShown = false;
    private boolean serverRotationStarted = false;
    private boolean rotatingToReplacementServer = false;
    private final Runnable serverRotationWarningRunnable = this::showServerRotationWarning;
    private final Runnable serverRotationSwitchRunnable = this::rotateGameServerNow;
    private final ExecutorService presenceIo = Executors.newSingleThreadExecutor();
    private int joiningStatusIndex;
    private final String[] joiningStages = new String[]{
            "Conectando con el servidor",
            "Preparando el mundo 3D",
            "Cargando objetos y físicas",
            "Sincronizando jugadores"
    };
    private final Runnable joiningStatusCycle = new Runnable() {
        @Override public void run() {
            if (joiningOverlay == null || joiningStatusText == null) return;
            joiningStatusIndex = (joiningStatusIndex + 1) % joiningStages.length;
            joiningStatusText.setText(joiningStages[joiningStatusIndex]);
            ui.postDelayed(this, 1250L);
        }
    };
    private boolean accessoryLoadStarted = false;
    private boolean rendererErrorShown;
    private String avatarLoadError = "";
    private boolean avatarMeshPublished;
    private final Runnable avatarRetryRunnable = this::loadRobadDefaultAvatar;
    private final Runnable avatarReadyCheckRunnable = this::checkBaconAvatarReady;

    private final Runnable presenceHeartbeat = new Runnable() {
        @Override public void run() {
            if (isFinishing()) return;
            reportGamePresence(true);
            ui.postDelayed(this, 20_000L);
        }
    };

    private final Runnable pauseRosterRefresh = new Runnable() {
        @Override public void run() {
            if (pauseMenuDialog == null || !pauseMenuDialog.isShowing()) return;
            loadPausePlayerRoster();
            ui.postDelayed(this, 8_000L);
        }
    };

    // NativeActivity loads the engine for android_main; explicitly load it through this
    // Activity class loader as well so Java native methods resolve against this library.
    static { System.loadLibrary("flingengine"); }

    private static native void nativeSendChat(String message);
    private static native void nativeSetFaceBitmap(Bitmap bitmap);
    private static native void nativeSetAvatarAccessory(float[] vertices, int[] indices, float[] placement);
    private static native void nativeClearAvatarAccessory();
    private static native boolean nativeSetDefaultAvatar(float[] vertices, int[] indices);
    private static native boolean nativeSetDefaultAvatarParts(float[][] vertices, int[][] indices, float[] pivots);
    private static native boolean nativeIsDefaultAvatarReady();
    private static native String nativeGetDefaultAvatarError();
    private static native void nativeClearDefaultAvatar();
    private static native void nativeMurderVote(String mapId);
    private static native void nativeMurderAction();
    private static native void nativeRegenerate();
    private static native void nativeRequestAvatarThumbnail(String username, int shirtColorArgb, String cacheKey);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Prepare a loopback TCP endpoint before NativeActivity launches the C++
        // engine. NetClient keeps its existing frame protocol over the WSS relay.
        Intent launchIntent = getIntent();
        boolean launchOffline = launchIntent.getBooleanExtra("offline_mode", false);
        boolean launchLan = launchIntent.getBooleanExtra("lan_mode", false);
        lanMode = launchLan;
        String launchApiBase = launchIntent.getStringExtra("api_base");
        String launchApiToken = launchIntent.getStringExtra("api_token");
        String launchGameId = launchIntent.getStringExtra("game_id");
        String launchInstanceId = launchIntent.getStringExtra("server_instance_id");
        if (launchInstanceId == null || !launchInstanceId.matches("[A-Za-z0-9._-]{1,100}")) {
            launchInstanceId = "default";
        }
        if (launchLan) {
            String lanHost = launchIntent.getStringExtra("server_host");
            int lanPort = launchIntent.getIntExtra("server_port", 7777);
            if (lanHost == null || lanHost.trim().isEmpty() || lanPort < 1 || lanPort > 65535) {
                nativeProxyStartupError = "El servidor Wi-Fi no tiene una dirección válida. Vuelve a buscarlo.";
                launchIntent.putExtra("server_port", -1);
            }
        } else if (!launchOffline) {
            if (launchApiBase != null && launchApiBase.startsWith("https://")
                    && launchApiToken != null && !launchApiToken.isEmpty()
                    && launchGameId != null && !launchGameId.isEmpty()) {
                try {
                    nativeTcpProxy = new NativeTcpSocketProxy(launchApiBase, launchApiToken, launchGameId, launchInstanceId);
                    int localPort = nativeTcpProxy.start();
                    launchIntent.putExtra("server_host", "127.0.0.1");
                    launchIntent.putExtra("server_port", localPort);
                } catch (Exception error) {
                    nativeProxyStartupError = error.getMessage() == null
                            ? "No se pudo iniciar el túnel seguro del juego." : error.getMessage();
                    launchIntent.putExtra("server_host", "127.0.0.1");
                    launchIntent.putExtra("server_port", -1);
                    Log.e("RobadNativeProxy", nativeProxyStartupError, error);
                }
            } else if (launchApiBase != null && launchApiBase.startsWith("http://127.0.0.1")) {
                // Explicit loopback development mode only; public hosts never use raw TCP.
                launchIntent.putExtra("server_host", "127.0.0.1");
                launchIntent.putExtra("server_port", 7777);
            } else {
                nativeProxyStartupError = "Falta el enlace HTTPS de Robad. Regresa al menú y vuelve a conectar.";
                launchIntent.putExtra("server_host", "127.0.0.1");
                launchIntent.putExtra("server_port", -1);
            }
        }
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        prepareWalkingSound();
        prepareGameplaySounds();
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
        joiningStartedAt = SystemClock.uptimeMillis();
        try { nativeClearAvatarAccessory(); } catch (UnsatisfiedLinkError ignored) { }
        loadRobadDefaultAvatar();
        offlineMode = getIntent().getBooleanExtra("offline_mode", false);
        presenceApiBase = getIntent().getStringExtra("api_base");
        presenceApiToken = getIntent().getStringExtra("api_token");
        presenceGameId = getIntent().getStringExtra("game_id");
        presenceGameTitle = getIntent().getStringExtra("game_title");
        presenceInstanceId = getIntent().getStringExtra("server_instance_id");
        if (presenceInstanceId == null || !presenceInstanceId.matches("[A-Za-z0-9._-]{1,100}")) {
            presenceInstanceId = "default";
        }
        buildOverlay();
        buildJoiningOverlay();
        if (nativeProxyStartupError != null && joiningStatusText != null) {
            joiningStatusText.setText(nativeProxyStartupError);
            if (waitingServerText != null) waitingServerText.setText("Secure connection unavailable");
        }
        if (!offlineMode && presenceApiBase != null && presenceApiToken != null
                && presenceGameId != null && !presenceGameId.trim().isEmpty()) {
            reportGamePresence(true);
            ui.postDelayed(presenceHeartbeat, 20_000L);
            // Do not start WebRTC/Socket.IO while the native renderer is booting.
            // Voice is initialized only when the player explicitly taps MIC/AUDIO.
            updateVoiceUi("Chat de voz disponible · pulsa MIC para conectar", false);
        } else {
            updateVoiceUi(offlineMode
                    ? "Modo offline · chat de voz desactivado"
                    : "Inicia sesión en Robad para usar la voz.", false);
        }

        BitmapFactory.Options faceOptions = new BitmapFactory.Options();
        faceOptions.inPreferredConfig = Bitmap.Config.ARGB_8888;
        Bitmap face = null;
        try (InputStream input = getAssets().open("robad-classic-face.png.b64");
             ByteArrayOutputStream encoded = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            int count;
            while ((count = input.read(buffer)) != -1) encoded.write(buffer, 0, count);
            byte[] pngBytes = Base64.decode(encoded.toByteArray(), Base64.DEFAULT);
            face = BitmapFactory.decodeByteArray(pngBytes, 0, pngBytes.length, faceOptions);
            if (face == null || !face.hasAlpha()) {
                if (face != null && !face.isRecycled()) face.recycle();
                face = null;
                throw new IllegalStateException("La textura PNG no conserva el fondo transparente.");
            }
        } catch (Exception assetError) {
            Log.e("FlingGame", "No se pudo cargar la cara clásica 2D; se usará la textura de respaldo.",
                    assetError);
            face = BitmapFactory.decodeResource(getResources(), R.drawable.noob_face_2d, faceOptions);
        }
        if (face != null) {
            try {
                nativeSetFaceBitmap(face);
            } catch (UnsatisfiedLinkError | RuntimeException nativeError) {
                // Keep the game alive even if the optional 2D face bridge is unavailable.
                Log.e("FlingGame", "Optional face texture bridge unavailable", nativeError);
            } finally {
                if (!face.isRecycled()) face.recycle();
            }
        }
    }

    /** Create one shared pool and route all game effects to Android's standard media stream. */
    private void ensureGameSoundPool() {
        if (gameSoundPool != null) return;
        AudioAttributes attributes = new AudioAttributes.Builder()
                .setLegacyStreamType(AudioManager.STREAM_MUSIC)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        gameSoundPool = new SoundPool.Builder()
                .setMaxStreams(8)
                .setAudioAttributes(attributes)
                .build();
        gameSoundPool.setOnLoadCompleteListener((pool, sampleId, status) -> {
            if (status != 0) {
                Log.e("RobadAudio", "SoundPool no pudo decodificar sampleId=" + sampleId
                        + " (status=" + status + ").");
                return;
            }
            String loadedName = "muestra desconocida";
            if (sampleId == walkingSoundId) {
                walkingSoundLoaded = true;
                loadedName = "pasos";
            } else if (sampleId == jumpSoundId) {
                jumpSoundLoaded = true;
                loadedName = "Action Jump";
            } else if (sampleId == flingSoundId) {
                flingSoundLoaded = true;
                loadedName = "Splat";
            } else if (sampleId == deathSoundId) {
                deathSoundLoaded = true;
                loadedName = "Oof";
            }
            Log.i("RobadAudio", "Sonido decodificado y listo: " + loadedName
                    + " (sampleId=" + sampleId + ").");
            drainPendingGameplaySounds();
            if (walkingSoundRequested) playWalkingSoundLoop();
        });
    }

    /** Decode the walking loop once; native code starts/stops it according to ground contact. */
    private void prepareWalkingSound() {
        try {
            ensureGameSoundPool();
            byte[] audioBytes;
            try (InputStream input = getAssets().open("walking-roblox.mp3.b64");
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[2048];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                audioBytes = Base64.decode(output.toByteArray(), Base64.DEFAULT);
            }
            File audioFile = new File(getCacheDir(), "robad-walking-loop.mp3");
            try (FileOutputStream file = new FileOutputStream(audioFile)) {
                file.write(audioBytes);
                file.flush();
            }
            walkingSoundId = gameSoundPool.load(audioFile.getAbsolutePath(), 1);
            if (walkingSoundId == 0) Log.e("RobadAudio", "SoundPool rechazó el archivo de pasos.");
        } catch (Exception error) {
            Log.e("RobadAudio", "No se pudo preparar el sonido de caminar", error);
        }
    }

    private void playWalkingSoundLoop() {
        if (gameSoundPool == null || !walkingSoundLoaded || !walkingSoundRequested
                || walkingSoundStreamId != 0) return;
        walkingSoundStreamId = gameSoundPool.play(walkingSoundId, 1.0f, 1.0f, 1, -1, 1.0f);
        if (walkingSoundStreamId == 0) Log.w("RobadAudio", "SoundPool no pudo iniciar el bucle de pasos.");
    }

    public void startWalkingSound() {
        ui.post(() -> {
            walkingSoundRequested = true;
            playWalkingSoundLoop();
        });
    }

    public void stopWalkingSound() {
        ui.post(() -> {
            walkingSoundRequested = false;
            if (gameSoundPool != null && walkingSoundStreamId != 0) gameSoundPool.stop(walkingSoundStreamId);
            walkingSoundStreamId = 0;
        });
    }

    private boolean isGameplaySoundLoaded(int sampleId) {
        if (sampleId == jumpSoundId) return jumpSoundLoaded;
        if (sampleId == flingSoundId) return flingSoundLoaded;
        if (sampleId == deathSoundId) return deathSoundLoaded;
        return false;
    }

    private void drainPendingGameplaySounds() {
        if (gameSoundPool == null || pendingGameplaySounds.isEmpty()) return;
        int pendingCount = pendingGameplaySounds.size();
        for (int i = 0; i < pendingCount; i++) {
            PendingGameplaySound pending = pendingGameplaySounds.removeFirst();
            if (isGameplaySoundLoaded(pending.sampleId)) {
                playLoadedGameplaySound(pending.sampleId, pending.name);
            } else {
                pendingGameplaySounds.addLast(pending);
            }
        }
    }

    /** Load every effect independently so one damaged asset cannot silence the other two. */
    private void prepareGameplaySounds() {
        try {
            ensureGameSoundPool();
        } catch (Exception error) {
            Log.e("RobadAudio", "No se pudo iniciar SoundPool para los efectos de juego", error);
            return;
        }

        try {
            jumpSoundFile = loadGameplaySound("action-jump.mp3.b64", "robad-action-jump.mp3");
            jumpSoundId = gameSoundPool.load(jumpSoundFile.getAbsolutePath(), 1);
            if (jumpSoundId == 0) Log.e("RobadAudio", "SoundPool rechazó Action Jump.");
            else Log.i("RobadAudio", "Action Jump cargándose (sampleId=" + jumpSoundId + ").");
        } catch (Exception error) {
            Log.e("RobadAudio", "No se pudo preparar Action Jump", error);
        }

        try {
            flingSoundFile = loadGameplaySound("fling-splat.mp3.b64", "robad-fling-splat.mp3");
            flingSoundId = gameSoundPool.load(flingSoundFile.getAbsolutePath(), 1);
            if (flingSoundId == 0) Log.e("RobadAudio", "SoundPool rechazó Splat.");
            else Log.i("RobadAudio", "Splat cargándose (sampleId=" + flingSoundId + ").");
        } catch (Exception error) {
            Log.e("RobadAudio", "No se pudo preparar Splat", error);
        }

        try {
            deathSoundFile = loadGameplaySound("oof-death.mp3.b64", "robad-oof-death.mp3");
            deathSoundId = gameSoundPool.load(deathSoundFile.getAbsolutePath(), 1);
            if (deathSoundId == 0) Log.e("RobadAudio", "SoundPool rechazó Oof.");
            else Log.i("RobadAudio", "Oof cargándose (sampleId=" + deathSoundId + ").");
        } catch (Exception error) {
            Log.e("RobadAudio", "No se pudo preparar Oof", error);
        }
    }

    private File loadGameplaySound(String assetName, String cacheName) throws Exception {
        byte[] encoded;
        try (InputStream input = getAssets().open(assetName);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[2048];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            encoded = output.toByteArray();
        }
        String encodedText = new String(encoded, "US-ASCII").trim();
        if (encodedText.isEmpty() || encodedText.length() % 4 != 0
                || !encodedText.matches("[A-Za-z0-9+/]*={0,2}")) {
            throw new IllegalStateException("El recurso " + assetName + " no tiene Base64 válido.");
        }
        byte[] audioBytes = Base64.decode(encodedText, Base64.DEFAULT);
        if (audioBytes.length < 128 || audioBytes[0] != 'I'
                || audioBytes[1] != 'D' || audioBytes[2] != '3') {
            throw new IllegalStateException("El recurso " + assetName + " no contiene una cabecera ID3 válida.");
        }
        int tagSize = ((audioBytes[6] & 0x7F) << 21) | ((audioBytes[7] & 0x7F) << 14)
                | ((audioBytes[8] & 0x7F) << 7) | (audioBytes[9] & 0x7F);
        int firstFrame = Math.min(audioBytes.length - 4, 10 + tagSize);
        boolean hasMpegLayerThreeFrame = false;
        for (int i = firstFrame; i < audioBytes.length - 3; i++) {
            if ((audioBytes[i] & 0xFF) != 0xFF || (audioBytes[i + 1] & 0xE0) != 0xE0) continue;
            int version = (audioBytes[i + 1] >> 3) & 0x03;
            int layer = (audioBytes[i + 1] >> 1) & 0x03;
            int bitrateIndex = (audioBytes[i + 2] >> 4) & 0x0F;
            int sampleRateIndex = (audioBytes[i + 2] >> 2) & 0x03;
            if (version != 0x01 && layer == 0x01 && bitrateIndex > 0
                    && bitrateIndex < 0x0F && sampleRateIndex < 0x03) {
                hasMpegLayerThreeFrame = true;
                break;
            }
        }
        if (!hasMpegLayerThreeFrame) {
            throw new IllegalStateException("El recurso " + assetName
                    + " no contiene cuadros de audio MPEG Layer III válidos.");
        }
        File audioFile = new File(getCacheDir(), cacheName);
        try (FileOutputStream file = new FileOutputStream(audioFile)) {
            file.write(audioBytes);
            file.flush();
        }
        if (!audioFile.isFile() || audioFile.length() != audioBytes.length) {
            throw new IllegalStateException("No se pudo escribir el efecto " + cacheName);
        }
        return audioFile;
    }

    private void playGameplaySound(int sampleId, String soundName) {
        if (sampleId == 0 || gameSoundPool == null || isFinishing() || isDestroyed()) {
            Log.e("RobadAudio", "Efecto no disponible: " + soundName + " (sampleId=" + sampleId + ").");
            return;
        }
        if (!isGameplaySoundLoaded(sampleId)) {
            if (pendingGameplaySounds.size() >= 12) pendingGameplaySounds.removeFirst();
            pendingGameplaySounds.addLast(new PendingGameplaySound(sampleId, soundName));
            Log.i("RobadAudio", "Efecto en cola hasta que termine su decodificación: " + soundName);
            return;
        }
        playLoadedGameplaySound(sampleId, soundName);
    }

    private void playLoadedGameplaySound(int sampleId, String soundName) {
        AudioManager audioManager = (AudioManager) getSystemService(AUDIO_SERVICE);
        if (audioManager != null) {
            int volume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
            int maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            Log.i("RobadAudio", "Volumen multimedia Android: " + volume + "/" + maxVolume);
            if (volume == 0) {
                Log.e("RobadAudio", "El volumen multimedia de Android está en cero; no se puede oír " + soundName + ".");
            }
        }
        int streamId = gameSoundPool.play(sampleId, 1.0f, 1.0f, 5, 0, 1.0f);
        if (streamId == 0) {
            Log.e("RobadAudio", "SoundPool no pudo iniciar el sonido: " + soundName
                    + " (sampleId=" + sampleId + ").");
        } else {
            Log.i("RobadAudio", "SoundPool inició el sonido: " + soundName + " (streamId=" + streamId + ").");
        }
    }

    private void releaseAudioResources() {
        pendingGameplaySounds.clear();
        if (gameSoundPool != null) {
            gameSoundPool.release();
            gameSoundPool = null;
        }
        walkingSoundLoaded = false;
        walkingSoundId = 0;
        walkingSoundStreamId = 0;
        jumpSoundLoaded = false;
        flingSoundLoaded = false;
        deathSoundLoaded = false;
        jumpSoundId = 0;
        flingSoundId = 0;
        deathSoundId = 0;
        jumpSoundFile = null;
        flingSoundFile = null;
        deathSoundFile = null;
    }

    public void playJumpSound() {
        ui.post(() -> playGameplaySound(jumpSoundId, "Action Jump"));
    }

    public void playFlingSound() {
        ui.post(() -> playGameplaySound(flingSoundId, "Splat"));
    }

    public void playDeathSound() {
        ui.post(() -> playGameplaySound(deathSoundId, "Oof"));
    }

    private void loadRobadDefaultAvatar() {
        if (avatarMeshPublished || isFinishing() || isDestroyed()) return;
        try {
            RobadBaconAvatarLoader.MeshData mesh = RobadBaconAvatarLoader.load(this);
            if (mesh.partVertices == null || mesh.partIndices == null || mesh.partVertices.length != 7
                    || mesh.partIndices.length != 7 || mesh.pivots == null || mesh.pivots.length != 21
                    || !nativeSetDefaultAvatarParts(mesh.partVertices, mesh.partIndices, mesh.pivots)) {
                throw new IllegalStateException(
                        "El motor nativo rechazó las siete piezas articuladas del Bacon R6.");
            }
            avatarMeshPublished = true;
            avatarLoadError = "";
            ui.removeCallbacks(avatarRetryRunnable);
            Log.i("RobadAvatar", "Bacon R6 publicado al motor nativo: " +
                    (mesh.vertices.length / 10) + " vértices, " +
                    (mesh.indices.length / 3) + " triángulos en siete piezas articuladas.");
        } catch (Exception | UnsatisfiedLinkError error) {
            avatarLoadError = error.getClass().getSimpleName() + ": "
                    + (error.getMessage() == null ? "sin detalle adicional" : error.getMessage());
            try { nativeClearDefaultAvatar(); } catch (UnsatisfiedLinkError ignored) { }
            Log.e("RobadAvatar", "Error real al leer/publicar Bacon R6. Se reintentará.", error);
            if (SystemClock.uptimeMillis() - joiningStartedAt < 60_000L) {
                ui.removeCallbacks(avatarRetryRunnable);
                ui.postDelayed(avatarRetryRunnable, 1000L);
            }
        }
    }

    private void loadEquippedAvatarAccessory() {
        if (presenceApiBase == null || presenceApiToken == null) return;
        final String base = presenceApiBase;
        final String token = presenceApiToken;
        try {
            presenceIo.execute(() -> {
                try {
                    JSONObject profile = RobadApiClient.request(base, "/api/me", "GET", null, token);
                    JSONObject user = profile.optJSONObject("user");
                    if (user == null || !user.optString("equippedAvatarId", "").isEmpty()) {
                        nativeClearAvatarAccessory();
                        return;
                    }
                    String equippedId = user.optString("equippedModelId", "");
                    if (equippedId.isEmpty()) {
                        nativeClearAvatarAccessory();
                        return;
                    }

                    JSONObject catalog = RobadApiClient.request(base, "/api/catalog", "GET", null, token);
                    JSONArray items = catalog.optJSONArray("items");
                    String modelUrl = "";
                    for (int i = 0; items != null && i < items.length(); i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (item == null || !equippedId.equals(item.optString("id", "")) ||
                                !"model3d".equals(item.optString("assetType", ""))) continue;
                        modelUrl = item.optString("modelUrl", "");
                        break;
                    }
                    if (modelUrl.isEmpty()) {
                        nativeClearAvatarAccessory();
                        return;
                    }

                    byte[] glb = downloadEquippedGlb(base, modelUrl, token);
                    JSONObject placement = user.optJSONObject("equippedModelPlacement");
                    RobadGlbMeshLoader.MeshData mesh = RobadGlbMeshLoader.parse(glb, placement);
                    nativeSetAvatarAccessory(mesh.vertices, mesh.indices, mesh.placement);
                    Log.i("RobadAvatar", "Accesorio GLB cargado en el motor nativo: " + equippedId);
                } catch (Exception error) {
                    try { nativeClearAvatarAccessory(); } catch (UnsatisfiedLinkError ignored) { }
                    Log.w("RobadAvatar", "No se pudo cargar el accesorio 3D equipado en el motor nativo", error);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { }
    }


    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private GradientDrawable rounded(int color, int strokeColor) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(14));
        drawable.setStroke(dp(1), strokeColor);
        return drawable;
    }

    /**
     * NativeActivity renders through an EGL SurfaceView. The ordinary view
     * hierarchy can be covered by that surface, so keep the chat control in
     * its own small transparent window above the game.
     */
    private void buildOverlay() {
        overlayRoot = new FrameLayout(this);
        overlayRoot.setBackgroundColor(Color.TRANSPARENT);
        overlayRoot.setClickable(false);
        addContentView(overlayRoot, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        buildChristmasEventOverlay();

        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.VERTICAL);
        controls.setGravity(Gravity.CENTER);
        controls.setPadding(dp(3), dp(3), dp(3), dp(3));
        controls.setBackgroundColor(Color.TRANSPARENT);

        LinearLayout topActions = new LinearLayout(this);
        topActions.setOrientation(LinearLayout.HORIZONTAL);
        topActions.setGravity(Gravity.CENTER);

        ImageView exitButton = new ImageView(this);
        exitButton.setImageResource(R.drawable.robad_logo);
        exitButton.setScaleType(ImageView.ScaleType.FIT_CENTER);
        exitButton.setPadding(dp(8), dp(8), dp(8), dp(8));
        exitButton.setBackground(rounded(0xE51A2535, 0xFFFFB82E));
        exitButton.setContentDescription("Abrir menú de partida y jugadores");
        exitButton.setClickable(true);
        exitButton.setFocusable(true);
        exitButton.setOnClickListener(v -> showPauseMenu());
        LinearLayout.LayoutParams exitParams = new LinearLayout.LayoutParams(dp(48), dp(48));
        exitParams.rightMargin = dp(5);
        topActions.addView(exitButton, exitParams);

        ImageView chatButton = new ImageView(this);
        chatButton.setImageResource(R.drawable.robad_chat_icon);
        chatButton.setScaleType(ImageView.ScaleType.FIT_CENTER);
        chatButton.setPadding(dp(8), dp(8), dp(8), dp(8));
        chatButton.setBackground(rounded(0xE51A2535, 0xFFFFB82E));
        chatButton.setContentDescription("Abrir chat de Robad");
        chatButton.setClickable(true);
        chatButton.setFocusable(true);
        chatButton.setOnClickListener(v -> requestChatInput());
        topActions.addView(chatButton, new LinearLayout.LayoutParams(dp(48), dp(48)));
        controls.addView(topActions);

        voiceToggleButton = new TextView(this);
        voiceToggleButton.setText("MIC OFF");
        voiceToggleButton.setTextSize(10);
        voiceToggleButton.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        voiceToggleButton.setGravity(Gravity.CENTER);
        voiceToggleButton.setTextColor(Color.WHITE);
        voiceToggleButton.setContentDescription("Activar o silenciar el micrófono");
        voiceToggleButton.setBackground(rounded(0xE51A2535, 0xFF65758B));
        voiceToggleButton.setOnClickListener(v -> toggleGameMicrophone());
        LinearLayout.LayoutParams micParams = new LinearLayout.LayoutParams(dp(64), dp(40));
        micParams.topMargin = dp(5);
        controls.addView(voiceToggleButton, micParams);

        remoteAudioToggleButton = new TextView(this);
        remoteAudioToggleButton.setText("AUDIO ON");
        remoteAudioToggleButton.setTextSize(9);
        remoteAudioToggleButton.setGravity(Gravity.CENTER);
        remoteAudioToggleButton.setTextColor(0xFFDCE6F2);
        remoteAudioToggleButton.setBackground(rounded(0xC51A2535, 0xFF52647A));
        remoteAudioToggleButton.setOnClickListener(v -> toggleRemoteGameAudio());
        LinearLayout.LayoutParams audioParams = new LinearLayout.LayoutParams(dp(64), dp(34));
        audioParams.topMargin = dp(4);
        controls.addView(remoteAudioToggleButton, audioParams);

        voiceStatusText = new TextView(this);
        voiceStatusText.setText("Micrófono apagado");
        voiceStatusText.setTextSize(9);
        voiceStatusText.setTextColor(0xFFB8C5D5);
        voiceStatusText.setGravity(Gravity.CENTER);
        voiceStatusText.setMaxLines(2);
        voiceStatusText.setPadding(dp(2), dp(3), dp(2), 0);
        controls.addView(voiceStatusText, new LinearLayout.LayoutParams(dp(76), -2));

        chatHudDialog = new Dialog(this);
        chatHudDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        chatHudDialog.setContentView(controls);
        chatHudDialog.setCancelable(false);
        chatHudDialog.setCanceledOnTouchOutside(false);
        chatHudDialog.show();

        Window window = chatHudDialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                    | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN);
            window.setLayout(dp(112), dp(190));
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.gravity = Gravity.TOP | Gravity.RIGHT;
            attributes.x = dp(8);
            attributes.y = dp(18);
            window.setAttributes(attributes);
        }

        if (presenceGameId != null &&
                (presenceGameId.equals("murder-mystery") || presenceGameId.equals("murder-mystery-bots"))) {
            buildMurderMysteryHud();
        }
        if (offlineMode && "fling-control-training".equals(presenceGameId)) {
            buildFlingControlTutorialHud();
        }
    }

    private GradientDrawable festivePanel(int topColor, int bottomColor, int strokeColor) {
        GradientDrawable panel = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{topColor, bottomColor});
        panel.setCornerRadius(dp(18));
        panel.setStroke(dp(2), strokeColor);
        return panel;
    }

    /** Android overlay artwork replaces the former gift HUD drawn by OpenGL. */
    private void buildChristmasEventOverlay() {
        christmasHudRoot = new FrameLayout(this);
        christmasHudRoot.setClipChildren(false);
        christmasHudRoot.setClipToPadding(false);
        christmasHudRoot.setClickable(false);
        christmasHudRoot.setFocusable(false);
        christmasHudRoot.setVisibility(View.GONE);

        LinearLayout banner = new LinearLayout(this);
        banner.setOrientation(LinearLayout.VERTICAL);
        banner.setGravity(Gravity.CENTER);
        banner.setPadding(dp(9), dp(7), dp(9), dp(7));
        banner.setBackground(festivePanel(0xF42CBAF4, 0xF20C4D9F, 0xFFB8F2FF));
        banner.setElevation(dp(8));

        TextView title = new TextView(this);
        title.setText("🎁  RECUPERA LOS REGALOS  🎁");
        title.setTextColor(Color.WHITE);
        title.setTextSize(15);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setShadowLayer(dp(3), 0f, dp(2), 0xCC04335F);
        banner.addView(title, new LinearLayout.LayoutParams(-1, -2));

        TextView subtitle = new TextView(this);
        subtitle.setText("AYUDA A SANTA");
        subtitle.setTextColor(0xFFFFE8A5);
        subtitle.setTextSize(9);
        subtitle.setGravity(Gravity.CENTER);
        subtitle.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        subtitle.setPadding(0, dp(1), 0, dp(5));
        banner.addView(subtitle, new LinearLayout.LayoutParams(-1, -2));

        christmasGiftSlots = new LinearLayout(this);
        christmasGiftSlots.setOrientation(LinearLayout.HORIZONTAL);
        christmasGiftSlots.setGravity(Gravity.CENTER);
        for (int i = 0; i < 10; i++) {
            TextView slot = new TextView(this);
            slot.setText("🎁");
            slot.setTextSize(13);
            slot.setGravity(Gravity.CENTER);
            slot.setTextColor(Color.WHITE);
            slot.setBackground(festivePanel(0xFF1762A7, 0xFF07386F, 0xFF77DDFB));
            slot.setContentDescription("Regalo " + (i + 1) + " pendiente");
            LinearLayout.LayoutParams slotParams = new LinearLayout.LayoutParams(0, dp(34), 1f);
            slotParams.leftMargin = dp(1);
            slotParams.rightMargin = dp(1);
            christmasGiftSlots.addView(slot, slotParams);
            christmasSlotViews.add(slot);
        }
        banner.addView(christmasGiftSlots, new LinearLayout.LayoutParams(-1, dp(35)));

        FrameLayout.LayoutParams bannerParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        bannerParams.leftMargin = dp(7);
        bannerParams.rightMargin = dp(7);
        bannerParams.topMargin = dp(7);
        christmasHudRoot.addView(banner, bannerParams);

        FrameLayout counter = new FrameLayout(this);
        counter.setBackground(festivePanel(0xF7F2C75D, 0xF4B86611, 0xFFFFE5A3));
        counter.setElevation(dp(9));
        TextView giftIcon = new TextView(this);
        giftIcon.setText("🎁");
        giftIcon.setTextSize(22);
        giftIcon.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams iconParams = new FrameLayout.LayoutParams(dp(48), -1, Gravity.LEFT | Gravity.CENTER_VERTICAL);
        counter.addView(giftIcon, iconParams);
        christmasGiftCountText = new TextView(this);
        christmasGiftCountText.setText("0 / 10");
        christmasGiftCountText.setTextColor(Color.WHITE);
        christmasGiftCountText.setTextSize(17);
        christmasGiftCountText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        christmasGiftCountText.setGravity(Gravity.CENTER);
        christmasGiftCountText.setShadowLayer(dp(2), 0f, dp(1), 0xAA4C2600);
        FrameLayout.LayoutParams countParams = new FrameLayout.LayoutParams(
                dp(92), -1, Gravity.RIGHT | Gravity.CENTER_VERTICAL);
        countParams.rightMargin = dp(5);
        counter.addView(christmasGiftCountText, countParams);
        FrameLayout.LayoutParams counterParams = new FrameLayout.LayoutParams(
                dp(158), dp(50), Gravity.RIGHT | Gravity.BOTTOM);
        counterParams.rightMargin = dp(10);
        counterParams.bottomMargin = dp(14);
        christmasHudRoot.addView(counter, counterParams);

        overlayRoot.addView(christmasHudRoot, new FrameLayout.LayoutParams(-1, -1));

        christmasMessageCard = new FrameLayout(this);
        christmasMessageCard.setPadding(dp(14), dp(10), dp(14), dp(10));
        christmasMessageCard.setBackground(festivePanel(0xF02E86BF, 0xF00B315E, 0xFFFFD77C));
        christmasMessageCard.setElevation(dp(12));
        christmasMessageCard.setVisibility(View.GONE);
        christmasMessageText = new TextView(this);
        christmasMessageText.setTextColor(Color.WHITE);
        christmasMessageText.setTextSize(16);
        christmasMessageText.setGravity(Gravity.CENTER);
        christmasMessageText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        christmasMessageText.setShadowLayer(dp(2), 0f, dp(1), 0xCC092B52);
        christmasMessageText.setMaxLines(3);
        christmasMessageCard.addView(christmasMessageText, new FrameLayout.LayoutParams(-1, -2));
        FrameLayout.LayoutParams messageParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        messageParams.leftMargin = dp(30);
        messageParams.rightMargin = dp(30);
        messageParams.bottomMargin = dp(112);
        overlayRoot.addView(christmasMessageCard, messageParams);
    }

    /** Native story messages use a soft pop-in and fade-out, above the game. */
    public void onChristmasCutsceneMessage(String message) {
        ui.post(() -> {
            if (christmasMessageCard == null || isFinishing()) return;
            christmasMessageCard.animate().cancel();
            if (message == null || message.trim().isEmpty()) {
                christmasMessageCard.animate().alpha(0f).scaleX(0.94f).scaleY(0.94f)
                        .setDuration(220L)
                        .withEndAction(() -> {
                            if (christmasMessageCard != null) christmasMessageCard.setVisibility(View.GONE);
                        }).start();
                return;
            }
            christmasMessageText.setText(message);
            christmasMessageCard.setVisibility(View.VISIBLE);
            christmasMessageCard.setAlpha(0f);
            christmasMessageCard.setScaleX(0.94f);
            christmasMessageCard.setScaleY(0.94f);
            christmasMessageCard.animate().alpha(1f).scaleX(1f).scaleY(1f)
                    .setDuration(360L)
                    .setInterpolator(new AccelerateDecelerateInterpolator())
                    .start();
        });
    }

    /** Progress comes from native collection state; the engine no longer draws this HUD. */
    public void onChristmasGiftHudProgress(String encodedCount) {
        int count;
        try {
            count = Integer.parseInt(encodedCount == null ? "-1" : encodedCount.trim());
        } catch (NumberFormatException invalid) {
            return;
        }
        final int progress = Math.max(-1, Math.min(10, count));
        ui.post(() -> {
            if (christmasHudRoot == null || isFinishing()) return;
            if (progress < 0) {
                christmasHudRoot.setVisibility(View.GONE);
                return;
            }
            christmasHudRoot.setVisibility(View.VISIBLE);
            christmasGiftCountText.setText(progress + " / 10");
            for (int i = 0; i < christmasSlotViews.size(); i++) {
                TextView slot = christmasSlotViews.get(i);
                boolean collected = i < progress;
                slot.setText(collected ? "✨" : "🎁");
                slot.setBackground(festivePanel(
                        collected ? 0xFFFFCF54 : 0xFF1762A7,
                        collected ? 0xFFD57A12 : 0xFF07386F,
                        collected ? 0xFFFFF1B4 : 0xFF77DDFB));
                slot.setContentDescription("Regalo " + (i + 1) +
                        (collected ? " recogido" : " pendiente"));
            }
            if (progress == 10) {
                christmasGiftCountText.setText("10 / 10 ✓");
            }
            christmasHudRoot.setAlpha(1f);
        });
    }

    private void buildFlingControlTutorialHud() {
        flingTutorialHud = new LinearLayout(this);
        flingTutorialHud.setOrientation(LinearLayout.VERTICAL);
        flingTutorialHud.setPadding(dp(12), dp(10), dp(12), dp(10));
        flingTutorialHud.setBackground(rounded(0xEA10283B, 0xFF54C9CB));
        flingTutorialHud.setElevation(dp(10));
        flingTutorialHud.setClickable(false);
        flingTutorialHud.setFocusable(false);

        TextView brand = new TextView(this);
        brand.setText("ROBAD  /  ACADEMIA FLING CONTROL");
        brand.setTextColor(0xFF8BE7E5);
        brand.setTextSize(10);
        brand.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        flingTutorialHud.addView(brand);

        flingTutorialProgress = new TextView(this);
        flingTutorialProgress.setText("ETAPA 1 DE 4");
        flingTutorialProgress.setTextColor(0xFFFFD98A);
        flingTutorialProgress.setTextSize(9);
        flingTutorialProgress.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        flingTutorialProgress.setPadding(0, dp(3), 0, 0);
        flingTutorialHud.addView(flingTutorialProgress);

        flingTutorialTitle = new TextView(this);
        flingTutorialTitle.setText("PASO 1/4 · PREPÁRATE");
        flingTutorialTitle.setTextColor(Color.WHITE);
        flingTutorialTitle.setTextSize(14);
        flingTutorialTitle.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        flingTutorialTitle.setPadding(0, dp(3), 0, dp(3));
        flingTutorialHud.addView(flingTutorialTitle);

        flingTutorialBody = new TextView(this);
        flingTutorialBody.setText("Quédate en la plataforma azul. El impulsor naranja se acerca y su choque real iniciará el Fling.");
        flingTutorialBody.setTextColor(0xFFE0EDF2);
        flingTutorialBody.setTextSize(11);
        flingTutorialBody.setLineSpacing(dp(2), 1.0f);
        flingTutorialBody.setMaxLines(5);
        flingTutorialHud.addView(flingTutorialBody);

        Button testAudioButton = new Button(this);
        testAudioButton.setText("♫ PROBAR AUDIO");
        testAudioButton.setAllCaps(false);
        testAudioButton.setTextColor(Color.WHITE);
        testAudioButton.setTextSize(12);
        testAudioButton.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        testAudioButton.setMinHeight(dp(40));
        testAudioButton.setMinimumHeight(dp(40));
        testAudioButton.setPadding(dp(8), 0, dp(8), 0);
        testAudioButton.setBackground(rounded(0xFF276AAB, 0xFF8BE7E5));
        testAudioButton.setOnClickListener(v -> {
            testAudioButton.setEnabled(false);
            playGameplaySound(jumpSoundId, "Prueba Action Jump");
            ui.postDelayed(() -> playGameplaySound(flingSoundId, "Prueba Splat"), 1100L);
            ui.postDelayed(() -> {
                playGameplaySound(deathSoundId, "Prueba Oof");
                testAudioButton.setEnabled(true);
            }, 2200L);
        });
        LinearLayout.LayoutParams testAudioParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(40));
        testAudioParams.topMargin = dp(8);
        flingTutorialHud.addView(testAudioButton, testAudioParams);

        Button regenerateButton = new Button(this);
        regenerateButton.setText("↻ REGENERAR");
        regenerateButton.setAllCaps(false);
        regenerateButton.setTextColor(Color.WHITE);
        regenerateButton.setTextSize(12);
        regenerateButton.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        regenerateButton.setMinHeight(dp(40));
        regenerateButton.setMinimumHeight(dp(40));
        regenerateButton.setPadding(dp(8), 0, dp(8), 0);
        regenerateButton.setBackground(rounded(0xFF168A78, 0xFF8BE7E5));
        regenerateButton.setOnClickListener(v -> {
            regenerateButton.setEnabled(false);
            try {
                nativeRegenerate();
            } catch (UnsatisfiedLinkError | RuntimeException error) {
                Log.e("FlingControl", "No se pudo regenerar la práctica", error);
            }
            ui.postDelayed(() -> regenerateButton.setEnabled(true), 650L);
        });
        LinearLayout.LayoutParams regenerateParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(40));
        regenerateParams.topMargin = dp(8);
        flingTutorialHud.addView(regenerateButton, regenerateParams);

        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        params.leftMargin = dp(12);
        params.rightMargin = dp(96);
        params.topMargin = dp(12);
        overlayRoot.addView(flingTutorialHud, params);
    }

    /** Native tutorial progress follows actual Fling and recovery physics states. */
    public void onFlingTutorialStep(String encoded) {
        if (encoded == null) return;
        ui.post(() -> {
            if (flingTutorialHud == null || isFinishing()) return;
            String[] fields = encoded.split("\\|", 3);
            if (fields.length < 3) return;
            int step;
            try {
                step = Integer.parseInt(fields[0]);
            } catch (NumberFormatException invalidStep) {
                return;
            }
            step = Math.max(0, Math.min(4, step));
            flingTutorialProgress.setText(step >= 4 ? "PRÁCTICA COMPLETADA" : "ETAPA " + (step + 1) + " DE 4");
            flingTutorialTitle.setText(fields[1]);
            flingTutorialBody.setText(fields[2]);
            flingTutorialHud.setAlpha(0.96f);
            if (step == 4) {
                flingTutorialHud.animate().cancel();
                flingTutorialHud.animate().scaleX(1.015f).scaleY(1.015f)
                        .setDuration(180L).withEndAction(() -> {
                            if (flingTutorialHud != null) {
                                flingTutorialHud.animate().scaleX(1f).scaleY(1f)
                                        .setDuration(180L).start();
                            }
                        }).start();
            }
        });
    }

    private Button createMurderButton(String title, String mapId, int color) {
        Button button = new Button(this);
        button.setText(title);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.setTextSize(10);
        button.setMinHeight(dp(32));
        button.setMinimumHeight(dp(32));
        button.setPadding(dp(4), 0, dp(4), 0);
        button.setBackground(rounded(color, 0x665B7696));
        if (mapId != null) {
            button.setOnClickListener(v -> {
                try {
                    nativeMurderVote(mapId);
                    button.setAlpha(0.72f);
                    ui.postDelayed(() -> button.setAlpha(1f), 280L);
                } catch (UnsatisfiedLinkError | RuntimeException error) {
                    Log.e("MurderMystery", "No se pudo enviar el voto", error);
                }
            });
        }
        return button;
    }

    private ImageView createMurderMapThumbnail(String mapId) {
        final int width = 480;
        final int height = 240;
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

        if ("grand-hotel".equals(mapId)) {
            canvas.drawColor(0xFF9BC3D8);
            paint.setColor(0xFFE9D5B0);
            canvas.drawRect(0, 55, width, 176, paint);
            paint.setColor(0xFF76513B);
            canvas.drawRect(48, 76, 432, 190, paint);
            paint.setColor(0xFFB88958);
            canvas.drawRect(28, 55, 452, 82, paint);
            paint.setColor(0xFF4A7485);
            for (int row = 0; row < 2; row++) {
                for (int col = 0; col < 7; col++) {
                    float x = 72 + col * 55;
                    float y = 94 + row * 45;
                    canvas.drawRect(x, y, x + 30, y + 26, paint);
                }
            }
            paint.setColor(0xFFF2D7A0);
            canvas.drawRect(0, 180, width, height, paint);
            paint.setColor(0xFFB58B62);
            canvas.drawRect(170, 160, 310, 205, paint);
        } else if ("moonlit-mansion".equals(mapId)) {
            canvas.drawColor(0xFF172746);
            paint.setColor(0xFFE9E4D4);
            canvas.drawCircle(385, 48, 31, paint);
            paint.setColor(0xFF344B55);
            canvas.drawRect(0, 166, width, height, paint);
            paint.setColor(0xFFB8B9B1);
            canvas.drawRect(95, 86, 385, 183, paint);
            paint.setColor(0xFF777F83);
            canvas.drawRect(72, 72, 408, 94, paint);
            paint.setColor(0xFF6A7882);
            paint.setStrokeWidth(18f);
            canvas.drawLine(72, 75, 240, 18, paint);
            canvas.drawLine(240, 18, 408, 75, paint);
            paint.setStrokeWidth(1f);
            paint.setColor(0xFF527D92);
            for (int col = 0; col < 5; col++) {
                float x = 125 + col * 54;
                canvas.drawRect(x, 107, x + 27, 143, paint);
            }
            paint.setColor(0xFFDFB86E);
            canvas.drawRect(211, 128, 269, 183, paint);
        } else {
            canvas.drawColor(0xFF171D43);
            paint.setColor(0xFF262C52);
            canvas.drawRect(0, 160, width, height, paint);
            int[] neon = {0xFF36D7E7, 0xFFE34AC1, 0xFF8B79FF};
            for (int i = 0; i < 3; i++) {
                float x = 45 + i * 145;
                paint.setColor(0xFF313A68 + i * 0x000000);
                canvas.drawRect(x, 72 - (i % 2) * 20, x + 105, 180, paint);
                paint.setColor(neon[i]);
                canvas.drawRect(x + 12, 91 - (i % 2) * 20, x + 93, 98 - (i % 2) * 20, paint);
                paint.setColor(0xFF8BEAF2);
                for (int row = 0; row < 2; row++) {
                    canvas.drawRect(x + 17, 116 + row * 27, x + 38, 134 + row * 27, paint);
                    canvas.drawRect(x + 66, 116 + row * 27, x + 87, 134 + row * 27, paint);
                }
            }
            paint.setColor(0xFF50D5E8);
            canvas.drawRect(0, 196, width, 203, paint);
            paint.setColor(0xFFF08AD9);
            canvas.drawRect(0, 216, width, 222, paint);
        }

        paint.setColor(0x55FFFFFF);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(5f);
        canvas.drawRoundRect(new RectF(3, 3, width - 3, height - 3), 18, 18, paint);
        paint.setStyle(Paint.Style.FILL);

        ImageView image = new ImageView(this);
        image.setImageBitmap(bitmap);
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        image.setBackground(rounded(0xFF172333, 0xFF7BA7C6));
        image.setClipToOutline(true);
        image.setContentDescription(mapTitle(mapId));
        return image;
    }

    private LinearLayout createMurderMapCard(Button voteButton, String mapId) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(3), dp(3), dp(3), dp(3));
        card.setBackground(rounded(0xFF172638, 0x886EA6D8));

        ImageView thumbnail = createMurderMapThumbnail(mapId);
        LinearLayout.LayoutParams imageParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(55));
        imageParams.bottomMargin = dp(2);
        card.addView(thumbnail, imageParams);

        voteButton.setTextSize(9);
        voteButton.setMinHeight(dp(31));
        voteButton.setMinimumHeight(dp(31));
        LinearLayout.LayoutParams buttonParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(32));
        card.addView(voteButton, buttonParams);
        return card;
    }

    private void buildMurderMysteryHud() {
        murderHud = new LinearLayout(this);
        murderHud.setOrientation(LinearLayout.VERTICAL);
        murderHud.setPadding(dp(11), dp(9), dp(11), dp(9));
        murderHud.setBackground(rounded(0xE8172435, 0xAA6EA6D8));
        murderHud.setElevation(dp(8));
        murderHud.setClickable(true);
        murderHud.setFocusable(false);

        TextView heading = new TextView(this);
        heading.setText("ROBAD  /  MURDER MYSTERY");
        heading.setTextColor(0xFFBBDFFF);
        heading.setTextSize(10);
        heading.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderHud.addView(heading);

        murderPhaseText = new TextView(this);
        murderPhaseText.setText(offlineMode ? "LOBBY LOCAL" : "CONECTANDO CON EL SERVIDOR");
        murderPhaseText.setTextColor(Color.WHITE);
        murderPhaseText.setTextSize(13);
        murderPhaseText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderPhaseText.setPadding(0, dp(3), 0, 0);
        murderHud.addView(murderPhaseText);

        murderMapText = new TextView(this);
        murderMapText.setText("Preparando lobby");
        murderMapText.setTextColor(0xFF9DB6CF);
        murderMapText.setTextSize(10);
        murderMapText.setPadding(0, dp(2), 0, 0);
        murderHud.addView(murderMapText);

        murderRoleText = new TextView(this);
        murderRoleText.setText("ROL: PENDIENTE");
        murderRoleText.setTextColor(0xFFFFD58B);
        murderRoleText.setTextSize(11);
        murderRoleText.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderRoleText.setPadding(0, dp(4), 0, 0);
        murderHud.addView(murderRoleText);

        murderEventText = new TextView(this);
        murderEventText.setText(offlineMode
                ? "Los 10 bots participan en rondas locales."
                : "El servidor controla las rondas y los bots.");
        murderEventText.setTextColor(0xFFD3DFEA);
        murderEventText.setTextSize(10);
        murderEventText.setMaxLines(2);
        murderEventText.setPadding(0, dp(3), 0, dp(5));
        murderHud.addView(murderEventText);

        murderVoteHint = new TextView(this);
        murderVoteHint.setText("ELIGE UNA ZONA PARA VOTAR");
        murderVoteHint.setTextColor(0xFFFFE4A1);
        murderVoteHint.setTextSize(9);
        murderVoteHint.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderVoteHint.setPadding(0, dp(4), 0, dp(2));
        murderVoteHint.setVisibility(View.GONE);
        murderHud.addView(murderVoteHint);

        murderVoteRow = new LinearLayout(this);
        murderVoteRow.setOrientation(LinearLayout.HORIZONTAL);
        murderVoteRow.setGravity(Gravity.CENTER);
        murderVoteHotel = createMurderButton("Hotel 0", "grand-hotel", 0xFF315B7C);
        murderVoteMansion = createMurderButton("Mansión 0", "moonlit-mansion", 0xFF53634F);
        murderVoteNeon = createMurderButton("Neón 0", "neon-plaza", 0xFF663D78);
        LinearLayout.LayoutParams mapCardParams = new LinearLayout.LayoutParams(0, dp(92), 1f);
        murderVoteRow.addView(createMurderMapCard(murderVoteHotel, "grand-hotel"), mapCardParams);
        LinearLayout.LayoutParams mansionCardParams = new LinearLayout.LayoutParams(0, dp(92), 1f);
        mansionCardParams.leftMargin = dp(4);
        murderVoteRow.addView(createMurderMapCard(murderVoteMansion, "moonlit-mansion"), mansionCardParams);
        LinearLayout.LayoutParams neonCardParams = new LinearLayout.LayoutParams(0, dp(92), 1f);
        neonCardParams.leftMargin = dp(4);
        murderVoteRow.addView(createMurderMapCard(murderVoteNeon, "neon-plaza"), neonCardParams);
        murderHud.addView(murderVoteRow);
        murderVoteRow.setVisibility(View.GONE);

        murderActionButton = createMurderButton("TOCA PARA ATACAR", null, 0xFF9A4D35);
        murderActionButton.setVisibility(View.GONE);
        murderHotbar = new LinearLayout(this);
        murderHotbar.setOrientation(LinearLayout.HORIZONTAL);
        murderHotbar.setGravity(Gravity.CENTER_VERTICAL);
        murderHotbar.setPadding(dp(8), dp(7), dp(8), dp(7));
        murderHotbar.setBackground(rounded(0xEE111B2A, 0xFF83BEEB));
        murderHotbar.setElevation(dp(12));

        murderWeaponSlot = new TextView(this);
        murderWeaponSlot.setText("SIN ARMA");
        murderWeaponSlot.setTextColor(Color.WHITE);
        murderWeaponSlot.setTextSize(11);
        murderWeaponSlot.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        murderWeaponSlot.setGravity(Gravity.CENTER);
        murderWeaponSlot.setPadding(dp(8), dp(4), dp(8), dp(4));
        murderWeaponSlot.setBackground(rounded(0xFF26384E, 0xFF6E8EAC));
        murderHotbar.addView(murderWeaponSlot, new LinearLayout.LayoutParams(dp(112), dp(50)));

        LinearLayout.LayoutParams actionParams = new LinearLayout.LayoutParams(0, dp(50), 1f);
        actionParams.leftMargin = dp(8);
        murderHotbar.addView(murderActionButton, actionParams);
        murderActionButton.setOnClickListener(v -> {
            murderActionButton.setEnabled(false);
            if (murderWeaponSlot != null) {
                boolean knife = murderWeaponSlot.getText().toString().contains("CUCHILLO");
                murderWeaponSlot.animate().cancel();
                murderWeaponSlot.setRotation(0f);
                murderWeaponSlot.setScaleX(1f);
                murderWeaponSlot.setScaleY(1f);
                murderWeaponSlot.animate().rotation(knife ? -38f : 8f)
                        .scaleX(1.10f).scaleY(1.10f).setDuration(120L)
                        .withEndAction(() -> murderWeaponSlot.animate()
                                .rotation(0f).scaleX(1f).scaleY(1f).setDuration(180L).start())
                        .start();
            }
            try {
                nativeMurderAction();
            } catch (UnsatisfiedLinkError | RuntimeException error) {
                Log.e("MurderMystery", "No se pudo enviar la acción", error);
            }
            ui.postDelayed(() -> {
                if (murderActionButton != null) murderActionButton.setEnabled(true);
            }, 900L);
        });

        FrameLayout.LayoutParams hotbarParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, -2, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        hotbarParams.leftMargin = dp(16);
        hotbarParams.rightMargin = dp(16);
        hotbarParams.bottomMargin = dp(28);
        overlayRoot.addView(murderHotbar, hotbarParams);
        murderHotbar.setVisibility(View.GONE);

        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        params.topMargin = dp(10);
        params.leftMargin = dp(10);
        params.rightMargin = dp(10);
        overlayRoot.addView(murderHud, params);

    }

    /** Server-owned phase, timer, role, elimination count and map vote UI. */
    public void onMurderMysteryState(String encoded) {
        ui.post(() -> {
            if (murderHud == null || encoded == null) return;
            String[] fields = encoded.split("\\|", -1);
            if (fields.length < 9) return;

            String phase = fields[0];
            int seconds;
            int alive;
            int total;
            try {
                seconds = Integer.parseInt(fields[1]);
                alive = Integer.parseInt(fields[4]);
                total = Integer.parseInt(fields[5]);
            } catch (NumberFormatException invalidState) {
                return;
            }
            String mapId = fields[2];
            String role = fields[3];
            String event = fields[6];
            String[] voteCounts = fields[7].split(",", -1);
            boolean selfAlive = "1".equals(fields[8]);
            int hotelVotes = voteCounts.length > 0 ? safeInt(voteCounts[0]) : 0;
            int mansionVotes = voteCounts.length > 1 ? safeInt(voteCounts[1]) : 0;
            int neonVotes = voteCounts.length > 2 ? safeInt(voteCounts[2]) : 0;

            String phaseLabel;
            if ("LOBBY".equals(phase)) phaseLabel = "LOBBY  ·  " + (seconds > 0 ? seconds + " s" : "ESPERANDO");
            else if ("VOTE".equals(phase)) phaseLabel = "VOTACIÓN  ·  " + seconds + " s";
            else if ("PLAYING".equals(phase)) phaseLabel = "RONDA EN CURSO  ·  " + seconds + " s";
            else phaseLabel = "RESULTADOS  ·  " + seconds + " s";
            murderPhaseText.setText(phaseLabel);
            murderMapText.setText(mapTitle(mapId) + "    ·    " + alive + "/" + total + " activos");

            String roleLabel = role;
            if ("Asesino".equals(role)) roleLabel = "ASESINO";
            else if ("Sheriff".equals(role)) roleLabel = "SHERIFF";
            else if ("Inocente".equals(role)) roleLabel = "INOCENTE";
            else if ("Espectador".equals(role)) roleLabel = "ESPECTADOR";
            if (!selfAlive && "PLAYING".equals(phase)) roleLabel += "  ·  ELIMINADO";
            murderRoleText.setText("ROL: " + roleLabel);
            murderRoleText.setTextColor("Asesino".equals(role) ? 0xFFFF8585 :
                    ("Sheriff".equals(role) ? 0xFFFFD58B : 0xFFB8D7F4));
            murderEventText.setText(event);

            if ("VOTE".equals(phase)) {
                murderVoteHint.setVisibility(View.VISIBLE);
                murderVoteRow.setVisibility(View.VISIBLE);
                murderVoteHotel.setText("HOTEL  ·  " + hotelVotes);
                murderVoteMansion.setText("MANSIÓN  ·  " + mansionVotes);
                murderVoteNeon.setText("NEÓN  ·  " + neonVotes);
            } else {
                murderVoteHint.setVisibility(View.GONE);
                murderVoteRow.setVisibility(View.GONE);
            }

            boolean canAct = "PLAYING".equals(phase) && selfAlive &&
                    ("Sheriff".equals(role) || "Asesino".equals(role));
            murderHotbar.setVisibility(canAct ? View.VISIBLE : View.GONE);
            murderActionButton.setVisibility(canAct ? View.VISIBLE : View.GONE);
            if (canAct) {
                if ("Asesino".equals(role)) {
                    murderWeaponSlot.setText("🔪\\nCUCHILLO");
                    murderWeaponSlot.setBackground(rounded(0xFF542936, 0xFFE77B88));
                    murderActionButton.setText("TOCA PARA ACUCHILLAR");
                    murderActionButton.setBackground(rounded(0xFF8C3445, 0xFFFFA0AA));
                } else {
                    murderWeaponSlot.setText("🔫\\nSHERIFF");
                    murderWeaponSlot.setBackground(rounded(0xFF514126, 0xFFFFD58B));
                    murderActionButton.setText("TOCA PARA DISPARAR");
                    murderActionButton.setBackground(rounded(0xFF8A6630, 0xFFFFE39A));
                }
            }
        });
    }

    private int safeInt(String value) {
        try { return Integer.parseInt(value); }
        catch (NumberFormatException ignored) { return 0; }
    }

    private String mapTitle(String id) {
        if ("grand-hotel".equals(id)) return "Grand Hotel";
        if ("moonlit-mansion".equals(id)) return "Moonlit Mansion";
        if ("neon-plaza".equals(id)) return "Neon Plaza";
        return "Lobby Robad";
    }


    private void requestMicrophonePermissionForGame() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            updateVoiceUi("Micrófono disponible · permanece apagado hasta que lo actives", false);
        } else {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_GAME_MICROPHONE);
        }
    }

    private void ensureVoiceChat() {
        if (offlineMode || voiceChat != null || presenceApiBase == null
                || presenceApiToken == null || presenceGameId == null || presenceGameId.trim().isEmpty()) return;
        voiceChat = new RobadVoiceChat(getApplicationContext(), presenceApiBase,
                presenceApiToken, presenceGameId, presenceInstanceId, new RobadVoiceChat.Listener() {
            @Override public void onVoiceState(String state, boolean active) {
                ui.post(() -> updateVoiceUi(state, active));
            }
            @Override public void onVoiceError(String error) {
                ui.post(() -> {
                    updateVoiceUi(error, false);
                    Log.w("RobadVoice", error);
                });
            }
        });
        voiceChat.connect();
        voiceChat.setRemoteAudioMuted(remoteAudioMuted);
    }

    private void toggleGameMicrophone() {
        if (offlineMode) {
            updateVoiceUi("El chat de voz requiere conexión a Robad.", false);
            return;
        }
        stopWalkingSound();
        if (voiceChat != null && voiceChat.isMicrophoneEnabled()) {
            voiceChat.setMicrophoneEnabled(false);
            updateVoiceUi("Micrófono silenciado", false);
            return;
        }
        if (presenceApiBase == null || presenceApiToken == null || presenceGameId == null) {
            updateVoiceUi("Inicia sesión en Robad para usar el chat de voz.", false);
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_GAME_MICROPHONE);
            updateVoiceUi("Permite el micrófono y vuelve a tocar MIC.", false);
            return;
        }
        ensureVoiceChat();
        if (voiceChat == null) {
            updateVoiceUi("No se pudo iniciar el chat de voz.", false);
            return;
        }
        voiceChat.setMicrophoneEnabled(true);
        updateVoiceUi("Activando micrófono…", true);
    }

    private void toggleRemoteGameAudio() {
        remoteAudioMuted = !remoteAudioMuted;
        if (!offlineMode) ensureVoiceChat();
        if (voiceChat != null) voiceChat.setRemoteAudioMuted(remoteAudioMuted);
        if (remoteAudioToggleButton != null) {
            remoteAudioToggleButton.setText(remoteAudioMuted ? "AUDIO OFF" : "AUDIO ON");
            remoteAudioToggleButton.setTextColor(remoteAudioMuted ? 0xFFFFC45A : 0xFFDCE6F2);
        }
    }

    private void updateVoiceUi(String state, boolean active) {
        if (voiceStatusText != null) voiceStatusText.setText(state == null ? "" : state);
        if (voiceToggleButton != null) {
            boolean enabled = active;
            voiceToggleButton.setText(enabled ? "MIC ON" : "MIC OFF");
            voiceToggleButton.setBackground(rounded(0xE51A2535, enabled ? 0xFF47C78A : 0xFF65758B));
            voiceToggleButton.setTextColor(enabled ? 0xFF8FF0B9 : Color.WHITE);
        }
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_GAME_MICROPHONE) return;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted) {
            updateVoiceUi("Permiso concedido · tu micrófono sigue apagado", false);
        } else {
            updateVoiceUi("Micrófono denegado · puedes jugar sin voz", false);
        }
    }

    /** Opens a Robad pause menu over the native game surface. People is selected by default. */
    private void showPauseMenu() {
        if (pauseMenuDialog != null && pauseMenuDialog.isShowing()) {
            pauseMenuDialog.dismiss();
            return;
        }

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(12), dp(10), dp(12), dp(10));
        panel.setBackground(rounded(0xF21B2737, 0xFFFFB82E));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = new TextView(this);
        title.setText("MENÚ DE PARTIDA");
        title.setTextColor(Color.WHITE);
        title.setTextSize(17);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));

        TextView close = new TextView(this);
        close.setText("×");
        close.setTextSize(27);
        close.setTextColor(Color.WHITE);
        close.setGravity(Gravity.CENTER);
        close.setBackground(rounded(0xFF2A394B, 0xFF65758B));
        close.setContentDescription("Reanudar partida");
        header.addView(close, new LinearLayout.LayoutParams(dp(38), dp(34)));
        panel.addView(header);
        close.setOnClickListener(v -> {
            if (pauseMenuDialog != null) pauseMenuDialog.dismiss();
        });

        LinearLayout tabs = new LinearLayout(this);
        tabs.setOrientation(LinearLayout.HORIZONTAL);
        tabs.setPadding(0, dp(9), 0, dp(8));
        pausePeopleTab = pauseMenuTab("PERSONAS", "people");
        pauseSettingsTab = pauseMenuTab("AJUSTES", "settings");
        pauseHelpTab = pauseMenuTab("AYUDA", "help");
        tabs.addView(pausePeopleTab, new LinearLayout.LayoutParams(0, dp(42), 1f));
        LinearLayout.LayoutParams settingsParams = new LinearLayout.LayoutParams(0, dp(42), 1f);
        settingsParams.leftMargin = dp(5);
        tabs.addView(pauseSettingsTab, settingsParams);
        LinearLayout.LayoutParams helpParams = new LinearLayout.LayoutParams(0, dp(42), 1f);
        helpParams.leftMargin = dp(5);
        tabs.addView(pauseHelpTab, helpParams);
        panel.addView(tabs);

        pauseMenuPageContent = new LinearLayout(this);
        pauseMenuPageContent.setOrientation(LinearLayout.VERTICAL);
        pauseMenuPageContent.setBackground(rounded(0xFF111C29, 0xFF3C526A));
        LinearLayout.LayoutParams contentParams = new LinearLayout.LayoutParams(-1, 0, 1f);
        contentParams.bottomMargin = dp(9);
        panel.addView(pauseMenuPageContent, contentParams);

        LinearLayout footer = new LinearLayout(this);
        footer.setOrientation(LinearLayout.HORIZONTAL);
        TextView reset = pauseMenuAction("↻  REINICIAR", 0xFF35475B, 0xFF8194A8);
        TextView leave = pauseMenuAction("SALIR", 0xFF9E482B, 0xFFFFB82E);
        TextView resume = pauseMenuAction("REANUDAR", 0xFF315D45, 0xFF79B68A);
        footer.addView(reset, new LinearLayout.LayoutParams(0, dp(46), 1f));
        LinearLayout.LayoutParams leaveParams = new LinearLayout.LayoutParams(0, dp(46), 1f);
        leaveParams.leftMargin = dp(5);
        footer.addView(leave, leaveParams);
        LinearLayout.LayoutParams resumeParams = new LinearLayout.LayoutParams(0, dp(46), 1f);
        resumeParams.leftMargin = dp(5);
        footer.addView(resume, resumeParams);
        panel.addView(footer);

        pauseMenuDialog = new Dialog(this);
        pauseMenuDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        pauseMenuDialog.setContentView(panel);
        pauseMenuDialog.setCancelable(true);
        pauseMenuDialog.setCanceledOnTouchOutside(false);
        pauseMenuDialog.setOnDismissListener(dialog -> {
            ui.removeCallbacks(pauseRosterRefresh);
            pauseMenuPageContent = null;
            pauseRosterContainer = null;
            pauseRosterStatus = null;
            pausePeopleTab = pauseSettingsTab = pauseHelpTab = null;
        });
        pauseMenuDialog.show();

        Window window = pauseMenuDialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.dimAmount = 0.52f;
            attributes.gravity = Gravity.CENTER;
            window.setAttributes(attributes);
            int screenWidth = getResources().getDisplayMetrics().widthPixels;
            int screenHeight = getResources().getDisplayMetrics().heightPixels;
            window.setLayout(Math.min(dp(430), Math.max(dp(270), screenWidth - dp(28))),
                    Math.min(dp(570), Math.max(dp(300), screenHeight - dp(60))));
        }

        reset.setOnClickListener(v -> {
            try {
                nativeRegenerate();
            } catch (UnsatisfiedLinkError | RuntimeException error) {
                Log.e("RobadPauseMenu", "No se pudo reiniciar el personaje", error);
            }
            if (pauseMenuDialog != null) pauseMenuDialog.dismiss();
        });
        leave.setOnClickListener(v -> finish());
        resume.setOnClickListener(v -> {
            if (pauseMenuDialog != null) pauseMenuDialog.dismiss();
        });

        setPauseMenuPage("people");
        ui.removeCallbacks(pauseRosterRefresh);
        ui.postDelayed(pauseRosterRefresh, 8_000L);
    }

    private TextView pauseMenuTab(String label, String page) {
        TextView tab = new TextView(this);
        tab.setText(label);
        tab.setTextColor(0xFFE4ECF5);
        tab.setTextSize(11);
        tab.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        tab.setGravity(Gravity.CENTER);
        tab.setBackground(rounded(0xFF26374A, 0xFF536A83));
        tab.setOnClickListener(v -> setPauseMenuPage(page));
        return tab;
    }

    private TextView pauseMenuAction(String label, int backgroundColor, int strokeColor) {
        TextView action = new TextView(this);
        action.setText(label);
        action.setTextColor(Color.WHITE);
        action.setTextSize(10);
        action.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        action.setGravity(Gravity.CENTER);
        action.setPadding(dp(2), 0, dp(2), 0);
        action.setBackground(rounded(backgroundColor, strokeColor));
        return action;
    }

    private void setPauseMenuPage(String page) {
        pauseMenuSelectedPage = page == null ? "people" : page;
        if (pausePeopleTab != null) pausePeopleTab.setBackground(rounded(
                "people".equals(pauseMenuSelectedPage) ? 0xFFB56A2F : 0xFF26374A,
                "people".equals(pauseMenuSelectedPage) ? 0xFFFFC45A : 0xFF536A83));
        if (pauseSettingsTab != null) pauseSettingsTab.setBackground(rounded(
                "settings".equals(pauseMenuSelectedPage) ? 0xFFB56A2F : 0xFF26374A,
                "settings".equals(pauseMenuSelectedPage) ? 0xFFFFC45A : 0xFF536A83));
        if (pauseHelpTab != null) pauseHelpTab.setBackground(rounded(
                "help".equals(pauseMenuSelectedPage) ? 0xFFB56A2F : 0xFF26374A,
                "help".equals(pauseMenuSelectedPage) ? 0xFFFFC45A : 0xFF536A83));
        if (pauseMenuPageContent == null) return;
        pauseMenuPageContent.removeAllViews();
        if ("settings".equals(pauseMenuSelectedPage)) {
            pauseRosterContainer = null;
            pauseRosterStatus = null;
            addPauseMenuText("AJUSTES DE LA PARTIDA", 15, Color.WHITE, true);
            addPauseMenuText("Puedes activar o silenciar el micrófono y el audio de otros jugadores.", 11, 0xFFB9C7D7, false);
            TextView mic = pauseMenuAction("MICRÓFONO · " + (voiceChat != null && voiceChat.isMicrophoneEnabled() ? "ON" : "OFF"),
                    0xFF26374A, 0xFFFFB82E);
            LinearLayout.LayoutParams micParams = new LinearLayout.LayoutParams(-1, dp(46));
            micParams.topMargin = dp(12);
            pauseMenuPageContent.addView(mic, micParams);
            mic.setOnClickListener(v -> {
                toggleGameMicrophone();
                mic.setText("MICRÓFONO · " + (voiceChat != null && voiceChat.isMicrophoneEnabled() ? "ON" : "OFF"));
            });
            TextView audio = pauseMenuAction("AUDIO DE JUGADORES · " + (remoteAudioMuted ? "OFF" : "ON"),
                    0xFF26374A, 0xFFFFB82E);
            LinearLayout.LayoutParams audioParams = new LinearLayout.LayoutParams(-1, dp(46));
            audioParams.topMargin = dp(8);
            pauseMenuPageContent.addView(audio, audioParams);
            audio.setOnClickListener(v -> {
                toggleRemoteGameAudio();
                audio.setText("AUDIO DE JUGADORES · " + (remoteAudioMuted ? "OFF" : "ON"));
            });
            return;
        }
        if ("help".equals(pauseMenuSelectedPage)) {
            addPauseMenuText("CONTROLES", 15, Color.WHITE, true);
            addPauseMenuText("JOYSTICK  ·  Mover el personaje", 12, 0xFFE5EDF5, false);
            addPauseMenuText("SALTO  ·  Saltar y superar obstáculos", 12, 0xFFE5EDF5, false);
            addPauseMenuText("PERSONAS  ·  Ver quién está en esta partida", 12, 0xFFE5EDF5, false);
            addPauseMenuText("REANUDAR  ·  Volver al juego", 12, 0xFFE5EDF5, false);
            addPauseMenuText("SALIR  ·  Abandonar el servidor", 12, 0xFFE5EDF5, false);
            return;
        }
        buildPausePeoplePage();
        loadPausePlayerRoster();
    }

    private void addPauseMenuText(String value, int size, int color, boolean bold) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextColor(color);
        label.setTextSize(size);
        if (bold) label.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        label.setPadding(dp(12), dp(10), dp(12), dp(5));
        pauseMenuPageContent.addView(label);
    }

    private void buildPausePeoplePage() {
        LinearLayout heading = new LinearLayout(this);
        heading.setOrientation(LinearLayout.VERTICAL);
        heading.setPadding(dp(12), dp(9), dp(12), dp(5));
        TextView title = new TextView(this);
        title.setText("JUGADORES EN ESTA PARTIDA");
        title.setTextColor(Color.WHITE);
        title.setTextSize(14);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        heading.addView(title);
        pauseRosterStatus = new TextView(this);
        pauseRosterStatus.setText("Actualizando jugadores…");
        pauseRosterStatus.setTextColor(0xFFB8C6D6);
        pauseRosterStatus.setTextSize(10);
        heading.addView(pauseRosterStatus);
        pauseMenuPageContent.addView(heading);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        pauseRosterContainer = new LinearLayout(this);
        pauseRosterContainer.setOrientation(LinearLayout.VERTICAL);
        pauseRosterContainer.setPadding(dp(8), dp(3), dp(8), dp(8));
        scroll.addView(pauseRosterContainer);
        pauseMenuPageContent.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));
    }

    private void loadPausePlayerRoster() {
        if (pauseMenuDialog == null || !pauseMenuDialog.isShowing()
                || !"people".equals(pauseMenuSelectedPage)) return;
        final String localName = getIntent().getStringExtra("player_name") == null
                ? (offlineMode ? "Invitado" : "Jugador")
                : getIntent().getStringExtra("player_name");
        if (offlineMode || presenceApiBase == null || presenceApiToken == null
                || presenceGameId == null || presenceGameId.isEmpty()) {
            ArrayList<JSONObject> localPlayers = new ArrayList<>();
            localPlayers.add(createPausePlayer(localName, true, "#F07824", "Bacon R6"));
            if (offlineMode) {
                for (int i = 1; i <= 10; ++i)
                    localPlayers.add(createPausePlayer(String.format(java.util.Locale.ROOT, "Bot %02d", i),
                            false, i % 2 == 0 ? "#416E9C" : "#8B6748", "Avatar clásico 3D"));
            }
            renderPausePlayerRoster(localPlayers, offlineMode ? "" : "No hay conexión con la lista de jugadores.");
            return;
        }

        try {
            presenceIo.execute(() -> {
                ArrayList<JSONObject> players = new ArrayList<>();
                String errorMessage = "";
                try {
                    JSONObject response = RobadApiClient.request(presenceApiBase,
                            "/api/games/" + Uri.encode(presenceGameId) + "/servers",
                            "GET", null, presenceApiToken);
                    JSONArray servers = response.optJSONArray("servers");
                    if (servers != null) {
                        for (int i = 0; i < servers.length(); ++i) {
                            JSONObject server = servers.optJSONObject(i);
                            if (server == null) continue;
                            String instanceId = server.optString("instanceId", server.optString("id", ""));
                            if (!presenceInstanceId.equals(instanceId)) continue;
                            JSONArray roster = server.optJSONArray("players");
                            if (roster == null) break;
                            for (int j = 0; j < roster.length(); ++j) {
                                JSONObject player = roster.optJSONObject(j);
                                if (player != null) players.add(player);
                            }
                            break;
                        }
                    }
                } catch (Exception error) {
                    errorMessage = error.getMessage() == null ? "No se pudo actualizar la lista." : error.getMessage();
                    Log.w("RobadPauseMenu", "No se pudo consultar el roster del servidor", error);
                }

                boolean foundLocal = false;
                for (JSONObject player : players) {
                    if (localName.equalsIgnoreCase(player.optString("username", ""))) {
                        foundLocal = true;
                        break;
                    }
                }
                if (!foundLocal) players.add(0, createPausePlayer(localName, true, "#F07824", "Bacon R6"));
                final String status = errorMessage;
                ui.post(() -> renderPausePlayerRoster(players, status));
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            ArrayList<JSONObject> fallbackPlayers = new ArrayList<>();
            fallbackPlayers.add(createPausePlayer(localName, true, "#F07824", "Bacon R6"));
            renderPausePlayerRoster(fallbackPlayers, "No se pudo actualizar la lista.");
        }
    }

    private JSONObject createPausePlayer(String username, boolean local, String shirtColor, String avatarName) {
        JSONObject player = new JSONObject();
        try {
            player.put("username", username);
            player.put("displayName", username);
            player.put("shirtColor", shirtColor);
            player.put("isLocalRobadPlayer", local);
            JSONObject avatar = new JSONObject();
            avatar.put("kind", "classic3d");
            avatar.put("name", avatarName);
            player.put("avatar", avatar);
        } catch (Exception ignored) { }
        return player;
    }

    private void renderPausePlayerRoster(ArrayList<JSONObject> players, String errorMessage) {
        if (pauseMenuDialog == null || !pauseMenuDialog.isShowing()
                || !"people".equals(pauseMenuSelectedPage) || pauseRosterContainer == null) return;
        pauseRosterContainer.removeAllViews();
        String intentName = getIntent().getStringExtra("player_name");
        final String localName = intentName == null ? (offlineMode ? "Invitado" : "Jugador") : intentName;
        java.util.Collections.sort(players, (first, second) -> {
            boolean firstLocal = localName.equalsIgnoreCase(first.optString("username", ""));
            boolean secondLocal = localName.equalsIgnoreCase(second.optString("username", ""));
            return firstLocal == secondLocal ? first.optString("username", "").compareToIgnoreCase(second.optString("username", ""))
                    : (firstLocal ? -1 : 1);
        });
        if (pauseRosterStatus != null) {
            pauseRosterStatus.setText(players.size() + (players.size() == 1 ? " jugador" : " jugadores")
                    + (errorMessage == null || errorMessage.isEmpty() ? " · Actualizado" : " · Lista local"));
        }
        for (JSONObject player : players) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(8), dp(6), dp(8), dp(6));
            row.setBackground(rounded(0xFF202D3D, 0xFF3D5268));
            LinearLayout.LayoutParams rowParams = new LinearLayout.LayoutParams(-1, dp(70));
            rowParams.bottomMargin = dp(5);
            pauseRosterContainer.addView(row, rowParams);

            String username = player.optString("username", "Jugador");
            String shirtColorHex = player.optString("shirtColor", "#416E9C");
            int shirtColorArgb = parseAvatarShirtColor(shirtColorHex);
            String avatarThumbnailUrl = player.optString("avatarThumbnailUrl", "");
            String avatarCacheKey = buildAvatarThumbnailCacheKey(player, username, shirtColorArgb, avatarThumbnailUrl);
            boolean canCaptureOnThisDevice = offlineMode || localName.equalsIgnoreCase(username);

            FrameLayout avatarFrame = new FrameLayout(this);
            avatarFrame.setBackground(rounded(Color.WHITE, 0xFFFFB82E));
            ImageView avatarImage = new ImageView(this);
            avatarImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
            avatarImage.setBackgroundColor(Color.WHITE);
            avatarImage.setContentDescription("Captura 2D del avatar 3D de @" + username);
            avatarImage.setTag(avatarCacheKey);
            avatarFrame.addView(avatarImage, new FrameLayout.LayoutParams(-1, -1));
            row.addView(avatarFrame, new LinearLayout.LayoutParams(dp(58), dp(64)));
            loadPauseAvatarThumbnail(avatarThumbnailUrl, username, avatarCacheKey,
                    shirtColorArgb, canCaptureOnThisDevice, avatarImage);

            LinearLayout details = new LinearLayout(this);
            details.setOrientation(LinearLayout.VERTICAL);
            details.setGravity(Gravity.CENTER_VERTICAL);
            LinearLayout.LayoutParams detailsParams = new LinearLayout.LayoutParams(0, -1, 1f);
            detailsParams.leftMargin = dp(10);
            row.addView(details, detailsParams);
            String displayName = player.optString("displayName", username);
            TextView display = new TextView(this);
            display.setText(displayName + (localName.equalsIgnoreCase(username) ? "  ·  TÚ" : ""));
            display.setTextColor(Color.WHITE);
            display.setTextSize(13);
            display.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            display.setMaxLines(1);
            details.addView(display);

            JSONObject avatar = player.optJSONObject("avatar");
            String avatarName = avatar == null ? "Avatar Robad" : avatar.optString("name", "Avatar Robad");
            TextView sub = new TextView(this);
            sub.setText("@" + username + "  ·  " + avatarName);
            sub.setTextColor(0xFFB7C5D5);
            sub.setTextSize(9);
            sub.setMaxLines(2);
            details.addView(sub);
            TextView online = new TextView(this);
            online.setText(localName.equalsIgnoreCase(username) ? "JUGADOR LOCAL" : "EN ESTA PARTIDA");
            online.setTextColor(localName.equalsIgnoreCase(username) ? 0xFFFFC45A : 0xFF8EC99C);
            online.setTextSize(8);
            online.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
            row.addView(online);
        }
        if (players.isEmpty()) {
            addPauseMenuText("Aún no hay jugadores conectados a esta instancia.", 11, 0xFFB9C7D7, false);
        }
    }

    private int parseAvatarShirtColor(String value) {
        try { return Color.parseColor(value); }
        catch (Exception ignored) { return 0xFFF07824; }
    }

    private String buildAvatarThumbnailCacheKey(JSONObject player, String username,
                                                  int shirtColorArgb, String thumbnailUrl) {
        JSONObject avatar = player.optJSONObject("avatar");
        String avatarSignature = avatar == null ? "classic" : avatar.toString();
        if (thumbnailUrl == null || thumbnailUrl.trim().isEmpty()) {
            // The startup capture and the local People row share one key, so
            // the automatically generated image appears without a second render.
            return username + "-" + Integer.toHexString(shirtColorArgb);
        }
        String signature = username.toLowerCase(java.util.Locale.ROOT) + "|" + avatarSignature
                + "|" + Integer.toHexString(shirtColorArgb) + "|" + thumbnailUrl;
        return username + "-" + Integer.toHexString(signature.hashCode());
    }

    private void requestAvatarThumbnail(String username, int shirtColorArgb, String cacheKey) {
        if (username == null || username.trim().isEmpty() || cacheKey == null || cacheKey.isEmpty()
                || pauseAvatarThumbnailCache.containsKey(cacheKey)
                || !pauseAvatarThumbnailRequests.add(cacheKey)) return;
        try {
            String nativeUsername = username.replaceAll("[^A-Za-z0-9_]", "_");
            if (nativeUsername.length() > 16) nativeUsername = nativeUsername.substring(0, 16);
            nativeRequestAvatarThumbnail(nativeUsername, shirtColorArgb, cacheKey);
        } catch (UnsatisfiedLinkError | RuntimeException error) {
            pauseAvatarThumbnailRequests.remove(cacheKey);
            Log.w("RobadPauseMenu", "No se pudo solicitar la captura 3D de @" + username, error);
        }
    }

    private void loadPauseAvatarThumbnail(String imagePath, String username, String cacheKey,
                                          int shirtColorArgb, boolean canCaptureHere, ImageView target) {
        if (target == null || cacheKey == null || cacheKey.isEmpty()) return;
        Bitmap cached = pauseAvatarThumbnailCache.get(cacheKey);
        if (cached != null && !cached.isRecycled()) {
            target.setImageBitmap(cached);
            return;
        }
        if (imagePath == null || imagePath.trim().isEmpty()) {
            if (canCaptureHere) requestAvatarThumbnail(username, shirtColorArgb, cacheKey);
            return;
        }
        final String path = imagePath.trim();
        final String loadKey = cacheKey;
        if (!pauseAvatarThumbnailLoads.add(loadKey)) return;
        try {
            pauseAvatarThumbnailIo.execute(() -> {
                Bitmap decoded = null;
                HttpURLConnection connection = null;
                try {
                    URL base = new URL(presenceApiBase);
                    URL imageUrl = new URL(base, path);
                    if (!base.getHost().equalsIgnoreCase(imageUrl.getHost())
                            || base.getPort() != imageUrl.getPort()
                            || !java.util.Objects.equals(base.getProtocol(), imageUrl.getProtocol())) {
                        throw new IllegalArgumentException("La captura no pertenece al servidor Robad.");
                    }
                    connection = (HttpURLConnection) imageUrl.openConnection();
                    connection.setConnectTimeout(4000);
                    connection.setReadTimeout(5000);
                    connection.setUseCaches(false);
                    connection.setRequestProperty("Accept", "image/png");
                    connection.setRequestProperty("Authorization", "Bearer " + presenceApiToken);
                    int status = connection.getResponseCode();
                    if (status != HttpURLConnection.HTTP_OK) {
                        throw new IllegalStateException("El servidor no tiene una captura disponible (HTTP " + status + ").");
                    }
                    try (InputStream input = connection.getInputStream();
                         ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                        byte[] buffer = new byte[2048];
                        int count;
                        int total = 0;
                        while ((count = input.read(buffer)) != -1) {
                            total += count;
                            if (total > 400 * 1024) throw new IllegalStateException("La captura 3D supera el tamaño permitido.");
                            output.write(buffer, 0, count);
                        }
                        byte[] bytes = output.toByteArray();
                        decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    }
                    if (decoded == null || decoded.getWidth() != 160 || decoded.getHeight() != 216) {
                        if (decoded != null && !decoded.isRecycled()) decoded.recycle();
                        decoded = null;
                        throw new IllegalStateException("La imagen recibida no tiene el formato de captura de Robad.");
                    }
                } catch (Exception error) {
                    Log.w("RobadPauseMenu", "No se pudo cargar la captura de @" + username, error);
                } finally {
                    if (connection != null) connection.disconnect();
                }
                final Bitmap image = decoded;
                ui.post(() -> {
                    pauseAvatarThumbnailLoads.remove(loadKey);
                    if (image == null || isFinishing()) {
                        if (canCaptureHere) requestAvatarThumbnail(username, shirtColorArgb, cacheKey);
                        return;
                    }
                    pauseAvatarThumbnailCache.put(loadKey, image);
                    Object tag = target.getTag();
                    if (tag instanceof String && loadKey.equals(tag)) target.setImageBitmap(image);
                });
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            pauseAvatarThumbnailLoads.remove(loadKey);
            if (canCaptureHere) requestAvatarThumbnail(username, shirtColorArgb, cacheKey);
        }
    }

    /** Receives bottom-up RGBA pixels captured by the live GLES3 Bacon R6 renderer. */
    public void onAvatarThumbnailReady(String cacheKey, String username, byte[] rgba, int width, int height) {
        if (cacheKey == null || cacheKey.isEmpty()) return;
        ui.post(() -> {
            pauseAvatarThumbnailRequests.remove(cacheKey);
            if (rgba == null || width != 160 || height != 216 || rgba.length != width * height * 4) return;
            int[] argb = new int[width * height];
            for (int y = 0; y < height; ++y) {
                int sourceY = height - 1 - y;
                for (int x = 0; x < width; ++x) {
                    int offset = (sourceY * width + x) * 4;
                    int red = rgba[offset] & 0xff;
                    int green = rgba[offset + 1] & 0xff;
                    int blue = rgba[offset + 2] & 0xff;
                    int alpha = rgba[offset + 3] & 0xff;
                    argb[y * width + x] = Color.argb(alpha, red, green, blue);
                }
            }
            Bitmap bitmap = Bitmap.createBitmap(argb, width, height, Bitmap.Config.ARGB_8888);
            pauseAvatarThumbnailCache.put(cacheKey, bitmap);
            if (pauseRosterContainer != null) {
                View target = pauseRosterContainer.findViewWithTag(cacheKey);
                if (target instanceof ImageView) ((ImageView) target).setImageBitmap(bitmap);
            }

            String intentName = getIntent().getStringExtra("player_name");
            if (username != null && intentName != null && username.equalsIgnoreCase(intentName)
                    && !offlineMode && presenceApiBase != null && presenceApiToken != null) {
                try {
                    pauseAvatarThumbnailIo.execute(() -> {
                        try (ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                            if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, output)) return;
                            String dataUrl = "data:image/png;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
                            avatarThumbnailDataUrl = dataUrl;
                            reportGamePresence(true);
                        } catch (Exception error) {
                            Log.w("RobadPauseMenu", "No se pudo preparar la captura para compartirla", error);
                        }
                    });
                } catch (java.util.concurrent.RejectedExecutionException ignored) { }
            }
        });
    }

    private void requestOwnAvatarThumbnail() {
        if (ownAvatarThumbnailRequested || isFinishing()) return;
        String username = getIntent().getStringExtra("player_name");
        if (username == null || username.trim().isEmpty()) username = offlineMode ? "Invitado" : "Jugador";
        if (username.length() < 3 || username.length() > 16) return;
        String shirtColor = getIntent().getStringExtra("shirt_color");
        int color = parseAvatarShirtColor(shirtColor == null ? "#F07824" : shirtColor);
        String key = username + "-" + Integer.toHexString(color);
        ownAvatarThumbnailRequested = true;
        requestAvatarThumbnail(username, color, key);
    }

    /** Robad's own in-game chat surface; it is not an Android AlertDialog. */
    private void showGameChatWindow() {
        if (gameChatDialog != null && gameChatDialog.isShowing()) {
            if (gameChatInput != null) gameChatInput.requestFocus();
            return;
        }

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(12), dp(10), dp(12), dp(10));
        panel.setBackground(rounded(0xF21A2535, 0xFFFFB82E));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = new TextView(this);
        title.setText("CHAT DE ROBAD");
        title.setTextColor(0xFFFFC45A);
        title.setTextSize(14);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));

        TextView close = new TextView(this);
        close.setText("×");
        close.setTextColor(Color.WHITE);
        close.setTextSize(25);
        close.setGravity(Gravity.CENTER);
        close.setBackground(rounded(0xFF303C4D, 0xFF566579));
        close.setContentDescription("Cerrar chat");
        header.addView(close, new LinearLayout.LayoutParams(dp(38), dp(34)));
        close.setOnClickListener(v -> {
            if (gameChatDialog != null) gameChatDialog.dismiss();
        });
        panel.addView(header);

        TextView subtitle = new TextView(this);
        subtitle.setText("Mensajes de los jugadores de esta partida");
        subtitle.setTextColor(0xFFB7C3D2);
        subtitle.setTextSize(10);
        subtitle.setPadding(0, dp(2), 0, dp(8));
        panel.addView(subtitle);

        ScrollView transcriptScroll = new ScrollView(this);
        transcriptScroll.setFillViewport(true);
        transcriptScroll.setBackground(rounded(0xFF101925, 0xFF34475D));
        chatTranscript = new TextView(this);
        chatTranscript.setTextColor(0xFFF4F6FA);
        chatTranscript.setTextSize(13);
        chatTranscript.setLineSpacing(dp(3), 1f);
        chatTranscript.setPadding(dp(9), dp(9), dp(9), dp(9));
        transcriptScroll.addView(chatTranscript);
        panel.addView(transcriptScroll, new LinearLayout.LayoutParams(-1, 0, 1f));

        LinearLayout composer = new LinearLayout(this);
        composer.setGravity(Gravity.CENTER_VERTICAL);
        composer.setPadding(0, dp(9), 0, 0);
        gameChatInput = new EditText(this);
        gameChatInput.setSingleLine(true);
        gameChatInput.setTextColor(Color.WHITE);
        gameChatInput.setHintTextColor(0xFF98A9BC);
        gameChatInput.setHint("Escribe un mensaje...");
        gameChatInput.setTextSize(13);
        gameChatInput.setPadding(dp(10), 0, dp(10), 0);
        gameChatInput.setBackground(rounded(0xFF263448, 0xFF536A83));
        gameChatInput.setImeOptions(EditorInfo.IME_ACTION_SEND);
        composer.addView(gameChatInput, new LinearLayout.LayoutParams(0, dp(46), 1f));

        TextView send = new TextView(this);
        send.setText("ENVIAR");
        send.setGravity(Gravity.CENTER);
        send.setTextColor(Color.WHITE);
        send.setTextSize(11);
        send.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        send.setBackground(rounded(0xFFB56A2F, 0xFFFFB82E));
        LinearLayout.LayoutParams sendParams = new LinearLayout.LayoutParams(dp(76), dp(46));
        sendParams.leftMargin = dp(7);
        composer.addView(send, sendParams);
        panel.addView(composer);

        send.setOnClickListener(v -> sendGameChatMessage());
        gameChatInput.setOnEditorActionListener((view, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                sendGameChatMessage();
                return true;
            }
            return false;
        });

        gameChatDialog = new Dialog(this);
        gameChatDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        gameChatDialog.setContentView(panel);
        gameChatDialog.setCancelable(true);
        gameChatDialog.setCanceledOnTouchOutside(true);
        gameChatDialog.setOnDismissListener(dialog -> {
            chatTranscript = null;
            gameChatInput = null;
        });
        gameChatDialog.show();

        Window window = gameChatDialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                    | WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
            int screenWidth = getResources().getDisplayMetrics().widthPixels;
            int screenHeight = getResources().getDisplayMetrics().heightPixels;
            int width = Math.min(dp(340), Math.max(dp(250), screenWidth - dp(24)));
            int height = Math.min(dp(390), Math.max(dp(260), screenHeight - dp(80)));
            window.setLayout(width, height);
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.gravity = Gravity.BOTTOM | Gravity.RIGHT;
            attributes.x = dp(12);
            attributes.y = dp(18);
            window.setAttributes(attributes);
        }
        renderGameChat();
    }

    private void sendGameChatMessage() {
        if (gameChatInput == null) return;
        String message = gameChatInput.getText().toString().trim();
        if (message.isEmpty()) return;
        if (message.length() > 180) {
            gameChatInput.setError("Máximo 180 caracteres.");
            return;
        }
        gameChatInput.setText("");
        try {
            nativeSendChat(message);
        } catch (UnsatisfiedLinkError | RuntimeException nativeError) {
            Log.e("RobadChat", "No se pudo enviar el mensaje de juego", nativeError);
        }
    }

    private void renderGameChat() {
        if (chatTranscript == null) return;
        if (chatLines.isEmpty()) {
            chatTranscript.setText("Todavía no hay mensajes.\nSé el primero en saludar.");
            return;
        }
        StringBuilder transcript = new StringBuilder();
        for (String line : chatLines) {
            if (transcript.length() > 0) transcript.append("\n\n");
            transcript.append(line);
        }
        chatTranscript.setText(transcript.toString());
    }

    private Bitmap loadJoiningBackground() {
        if (joinBackgroundBitmap != null && !joinBackgroundBitmap.isRecycled()) {
            return joinBackgroundBitmap;
        }
        try (java.io.InputStream input = getAssets().open("robad_join_background.webp.b64");
             java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
            byte[] buffer = new byte[1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            byte[] encoded = Base64.decode(output.toByteArray(), Base64.DEFAULT);
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inPreferredConfig = Bitmap.Config.RGB_565;
            options.inScaled = false;
            joinBackgroundBitmap = BitmapFactory.decodeByteArray(encoded, 0, encoded.length, options);
        } catch (Exception error) {
            Log.w("RobadJoin", "No se pudo cargar el fondo suministrado para la pantalla de unión.", error);
        }
        return joinBackgroundBitmap;
    }

    private void buildJoiningOverlay() {
        joiningOverlay = new FrameLayout(this);
        joiningOverlay.setClickable(true);
        joiningOverlay.setFocusable(true);
        joiningOverlay.setBackgroundColor(Color.BLACK);

        ImageView background = new ImageView(this);
        background.setImageResource(R.drawable.robad_join_black_panel);
        background.setScaleType(ImageView.ScaleType.FIT_XY);
        FrameLayout.LayoutParams backgroundParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        joiningOverlay.addView(background, backgroundParams);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        content.setPadding(dp(28), dp(24), dp(28), dp(24));

        int thumbnailRes = getIntent().getIntExtra("game_thumbnail_res", R.drawable.classic_town_scene);
        // The reference loader uses a small stack of tilted thumbnail cards,
        // not a full 360-degree flip. Two thin outline cards sit behind the game image.
        FrameLayout thumbnailCard = new FrameLayout(this);
        thumbnailCard.setBackgroundColor(Color.TRANSPARENT);

        View backCard = new View(this);
        backCard.setBackground(rounded(Color.TRANSPARENT, 0xFF627087));
        backCard.setAlpha(0.68f);
        backCard.setRotation(11f);
        FrameLayout.LayoutParams backCardParams = new FrameLayout.LayoutParams(dp(122), dp(122), Gravity.CENTER);
        thumbnailCard.addView(backCard, backCardParams);

        View middleCard = new View(this);
        middleCard.setBackground(rounded(Color.TRANSPARENT, 0xFF778397));
        middleCard.setAlpha(0.56f);
        middleCard.setRotation(-9f);
        FrameLayout.LayoutParams middleCardParams = new FrameLayout.LayoutParams(dp(116), dp(116), Gravity.CENTER);
        thumbnailCard.addView(middleCard, middleCardParams);

        joiningThumbnail = new ImageView(this);
        try {
            joiningThumbnail.setImageResource(thumbnailRes);
        } catch (RuntimeException invalidResource) {
            joiningThumbnail.setImageResource(R.drawable.classic_town_scene);
        }
        joiningThumbnail.setScaleType(ImageView.ScaleType.CENTER_CROP);
        joiningThumbnail.setBackground(rounded(0xFF11182E, 0xFFD6C9FF));
        joiningThumbnail.setClipToOutline(true);
        joiningThumbnail.setRotation(-9f);
        joiningThumbnail.setCameraDistance(dp(1800));
        FrameLayout.LayoutParams thumbnailParams = new FrameLayout.LayoutParams(dp(112), dp(112), Gravity.CENTER);
        thumbnailCard.addView(joiningThumbnail, thumbnailParams);

        thumbnailCard.setCameraDistance(dp(1800));
        LinearLayout.LayoutParams thumbnailCardParams = new LinearLayout.LayoutParams(dp(142), dp(142));
        thumbnailCardParams.topMargin = dp(18);
        joiningThumbnailStack = thumbnailCard;
        content.addView(thumbnailCard, thumbnailCardParams);

        // A restrained side-to-side 3D turn keeps the square cover readable.
        joiningThumbnailSpin = ObjectAnimator.ofFloat(joiningThumbnail, View.ROTATION_Y, -9f, 9f);
        joiningThumbnailSpin.setDuration(1900L);
        joiningThumbnailSpin.setInterpolator(new AccelerateDecelerateInterpolator());
        joiningThumbnailSpin.setRepeatCount(ValueAnimator.INFINITE);
        joiningThumbnailSpin.setRepeatMode(ValueAnimator.REVERSE);
        joiningThumbnailSpin.start();

        String gameTitle = getIntent().getStringExtra("game_title");
        if (gameTitle == null || gameTitle.trim().isEmpty()) gameTitle = "Robad";
        TextView title = new TextView(this);
        title.setText(gameTitle);
        title.setTextColor(Color.WHITE);
        title.setTextSize(18);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        title.setMaxLines(2);
        title.setPadding(dp(8), dp(20), dp(8), 0);
        content.addView(title, new LinearLayout.LayoutParams(-1, -2));

        joiningStatusText = new TextView(this);
        joiningStatusText.setText(joiningStages[0]);
        joiningStatusText.setTextColor(0xFF77879C);
        joiningStatusText.setTextSize(12);
        joiningStatusText.setGravity(Gravity.CENTER);
        joiningStatusText.setPadding(dp(4), dp(2), dp(4), dp(12));
        content.addView(joiningStatusText, new LinearLayout.LayoutParams(-1, -2));

        FrameLayout.LayoutParams contentParams = new FrameLayout.LayoutParams(-1, -2, Gravity.CENTER);
        joiningOverlay.addView(content, contentParams);

        // The source video keeps the join caption and a hairline progress bar
        // near the bottom edge, away from the floating thumbnail and title.
        waitingServerText = new TextView(this);
        waitingServerText.setText("Joining server");
        waitingServerText.setTextColor(0xFF78808D);
        waitingServerText.setTextSize(10);
        waitingServerText.setGravity(Gravity.CENTER);
        FrameLayout.LayoutParams waitingParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(24), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        waitingParams.bottomMargin = dp(7);
        joiningOverlay.addView(waitingServerText, waitingParams);

        JoinProgressView progress = new JoinProgressView(this);
        FrameLayout.LayoutParams progressParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2), Gravity.BOTTOM);
        joiningOverlay.addView(progress, progressParams);

        lanJoinSpinner = new ImageView(this);
        lanJoinSpinner.setImageResource(R.drawable.robad_lan_spinner);
        lanJoinSpinner.setScaleType(ImageView.ScaleType.FIT_CENTER);
        lanJoinSpinner.setContentDescription("Conectando con el servidor");
        FrameLayout.LayoutParams lanSpinnerParams = new FrameLayout.LayoutParams(dp(58), dp(58),
                Gravity.BOTTOM | Gravity.RIGHT);
        lanSpinnerParams.setMargins(0, 0, dp(14), dp(18));
        joiningOverlay.addView(lanJoinSpinner, lanSpinnerParams);
        lanJoinSpinnerRotation = ObjectAnimator.ofFloat(lanJoinSpinner, View.ROTATION, 0f, 360f);
        lanJoinSpinnerRotation.setDuration(680L);
        lanJoinSpinnerRotation.setRepeatCount(ValueAnimator.INFINITE);
        lanJoinSpinnerRotation.setInterpolator(new LinearInterpolator());
        lanJoinSpinnerRotation.start();

        // A separate window keeps the loader above NativeActivity's EGL surface.
        joiningDialog = new Dialog(this);
        joiningDialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        joiningDialog.setContentView(joiningOverlay);
        joiningDialog.setCancelable(false);
        joiningDialog.setCanceledOnTouchOutside(false);
        joiningDialog.show();
        Window joinWindow = joiningDialog.getWindow();
        if (joinWindow != null) {
            joinWindow.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            joinWindow.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            joinWindow.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN);
            joinWindow.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            joinWindow.setGravity(Gravity.FILL);
            joinWindow.getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
        }
        joiningStatusIndex = 0;
        ui.removeCallbacks(joiningStatusCycle);
        ui.postDelayed(joiningStatusCycle, 1250L);
    }

    private void stopJoinThumbnailAnimation() {
        if (lanJoinSpinnerRotation != null) {
            lanJoinSpinnerRotation.cancel();
            lanJoinSpinnerRotation = null;
        }
        if (lanJoinSpinner != null) {
            lanJoinSpinner.setRotation(0f);
            lanJoinSpinner = null;
        }
        if (joiningThumbnailSpin != null) {
            joiningThumbnailSpin.cancel();
            joiningThumbnailSpin = null;
        }
        if (joiningThumbnail != null) {
            joiningThumbnail.setRotationY(0f);
            joiningThumbnail.setRotation(-9f);
            joiningThumbnail = null;
        }
        joiningThumbnailStack = null;
    }

    private void dismissJoinOverlay() {
        if (joiningDialog != null && joiningDialog.isShowing()) joiningDialog.dismiss();
        joiningDialog = null;
        joiningOverlay = null;
        joiningStatusText = null;
        waitingServerText = null;
        joiningThumbnail = null;
        joiningThumbnailStack = null;
    }

    private byte[] downloadEquippedGlb(String baseUrl, String modelPath, String token) throws Exception {
        String normalizedPath = modelPath.startsWith("/") ? modelPath : "/" + modelPath;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(baseUrl.replaceAll("/+$", "") + normalizedPath).openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(12000);
            connection.setUseCaches(true);
            connection.setRequestProperty("Accept", "model/gltf-binary");
            if (token != null && !token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new java.io.IOException("No se pudo descargar el modelo GLB (HTTP " + status + ").");
            try (InputStream input = connection.getInputStream();
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[16 * 1024];
                int total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > 8 * 1024 * 1024) throw new java.io.IOException("El accesorio supera el límite de 8 MB.");
                    output.write(buffer, 0, count);
                }
                return output.toByteArray();
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Record the game only once the native world has really reached its ready callback. */
    private void reportGameStarted() {
        if (presenceApiBase == null || presenceApiToken == null || presenceGameId == null) return;
        final String base = presenceApiBase;
        final String token = presenceApiToken;
        final String gameId = presenceGameId;
        try {
            presenceIo.execute(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("gameId", gameId);
                    RobadApiClient.request(base, "/api/me/play", "POST", body, token);
                } catch (Exception error) {
                    Log.w("RobadHistory", "No se pudo guardar el inicio de la partida", error);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { }
    }

    /** Persist elapsed gameplay time before the native activity releases its API executor. */
    private void reportGamePlaySession() {
        if (gameStartedAtElapsed <= 0L || presenceApiBase == null || presenceApiToken == null) return;
        final long elapsed = SystemClock.elapsedRealtime() - gameStartedAtElapsed;
        gameStartedAtElapsed = 0L;
        final int seconds = (int) Math.max(0L, Math.min(4L * 60L * 60L, elapsed / 1000L));
        if (seconds <= 0) return;
        final String base = presenceApiBase;
        final String token = presenceApiToken;
        try {
            presenceIo.execute(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("seconds", seconds);
                    RobadApiClient.request(base, "/api/me/play-session", "POST", body, token);
                } catch (Exception error) {
                    Log.w("RobadHistory", "No se pudo guardar el tiempo de juego", error);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { }
    }

    /** Publish native game presence; stale entries expire when this client stops heartbeating. */
    private void reportGamePresence(boolean playing) {
        if (presenceApiBase == null || presenceApiToken == null) return;
        final String base = presenceApiBase;
        final String token = presenceApiToken;
        final String gameId = playing && presenceGameId != null ? presenceGameId : "";
        final String gameTitle = presenceGameTitle == null ? "Partida" : presenceGameTitle;
        try {
            presenceIo.execute(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("gameId", gameId);
                    if (playing) {
                        body.put("gameTitle", gameTitle);
                        body.put("instanceId", presenceInstanceId);
                        String thumbnail = avatarThumbnailDataUrl;
                        if (thumbnail != null && !thumbnail.isEmpty()) {
                            body.put("avatarThumbnailDataUrl", thumbnail);
                        }
                    }
                    JSONObject result = RobadApiClient.request(base, "/api/me/presence", "POST", body, token);
                    if (playing) {
                        long rotateAt = result.optLong("rotateAt", 0L);
                        if (rotateAt > 0L) ui.post(() -> scheduleServerRotation(rotateAt));
                    }
                } catch (Exception error) {
                    Log.w("RobadPresence", "No se pudo actualizar la presencia del jugador", error);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) { }
    }

    /** Schedule a warning five minutes before a shared seven-hour server instance rotates. */
    private void scheduleServerRotation(long rotateAtEpochMs) {
        if (offlineMode || isFinishing() || rotatingToReplacementServer || rotateAtEpochMs <= 0L) return;
        if (serverRotationAtEpochMs == rotateAtEpochMs && serverRotationStarted) return;
        serverRotationAtEpochMs = rotateAtEpochMs;
        long now = System.currentTimeMillis();
        long warningDelay = Math.max(0L, rotateAtEpochMs - 5L * 60L * 1000L - now);
        long switchDelay = Math.max(0L, rotateAtEpochMs - now);
        ui.removeCallbacks(serverRotationWarningRunnable);
        ui.removeCallbacks(serverRotationSwitchRunnable);
        if (!serverRotationWarningShown) ui.postDelayed(serverRotationWarningRunnable, warningDelay);
        ui.postDelayed(serverRotationSwitchRunnable, switchDelay);
    }

    private void showServerRotationWarning() {
        if (isFinishing() || offlineMode || serverRotationStarted ||
                serverRotationWarningShown || serverRotationAtEpochMs <= 0L) return;
        serverRotationWarningShown = true;
        new AlertDialog.Builder(this)
                .setTitle("Cambio de servidor programado")
                .setMessage("Esta instancia se acerca a las 7 horas de actividad. Robad preparará otro servidor para reducir la carga y evitar que el juego se vuelva lento o se desconecte.")
                .setCancelable(false)
                .setPositiveButton("Cambiar ahora", (dialog, which) -> rotateGameServerNow())
                .setNegativeButton("Seguir jugando", null)
                .show();
    }

    /** Creates/reuses the same replacement instance for every player in the old server. */
    private void rotateGameServerNow() {
        if (serverRotationStarted || offlineMode || isFinishing() ||
                presenceApiBase == null || presenceApiToken == null ||
                presenceGameId == null || presenceGameId.trim().isEmpty()) return;
        serverRotationStarted = true;
        ui.removeCallbacks(serverRotationWarningRunnable);
        ui.removeCallbacks(serverRotationSwitchRunnable);
        final String base = presenceApiBase;
        final String token = presenceApiToken;
        final String gameId = presenceGameId;
        final AlertDialog progress = new AlertDialog.Builder(this)
                .setTitle("Preparando un servidor nuevo")
                .setMessage("Robad está trasladando tu partida para mantener el rendimiento.")
                .setCancelable(false)
                .create();
        progress.show();
        try {
            presenceIo.execute(() -> {
                try {
                    JSONObject body = new JSONObject();
                    body.put("instanceId", presenceInstanceId);
                    JSONObject result = RobadApiClient.request(base,
                            "/api/games/" + android.net.Uri.encode(gameId) + "/servers/rotate",
                            "POST", body, token);
                    String nextInstanceId = result.optString("instanceId", "");
                    if (!nextInstanceId.matches("[A-Za-z0-9._-]{1,100}")) {
                        throw new java.io.IOException("El servidor nuevo no devolvió un identificador válido.");
                    }
                    ui.post(() -> {
                        if (isFinishing()) return;
                        Intent source = getIntent();
                        Intent next = new Intent(GameNativeActivity.this, GameNativeActivity.class);
                        next.putExtra("offline_mode", false);
                        next.putExtra("game_id", gameId);
                        next.putExtra("game_title", presenceGameTitle == null ? "Partida" : presenceGameTitle);
                        next.putExtra("server_instance_id", nextInstanceId);
                        next.putExtra("api_base", base);
                        next.putExtra("api_token", token);
                        next.putExtra("player_name", source.getStringExtra("player_name"));
                        next.putExtra("player_password", source.getStringExtra("player_password"));
                        next.putExtra("graphics_quality", source.getIntExtra("graphics_quality", 1));
                        rotatingToReplacementServer = true;
                        startActivity(next);
                        finish();
                    });
                } catch (Exception error) {
                    Log.e("RobadRotation", "No se pudo cambiar al servidor nuevo", error);
                    ui.post(() -> {
                        if (progress.isShowing()) progress.dismiss();
                        serverRotationStarted = false;
                        new AlertDialog.Builder(GameNativeActivity.this)
                                .setTitle("No se pudo cambiar de servidor")
                                .setMessage("La partida continúa en el servidor actual. " +
                                        (error.getMessage() == null ? "Comprueba tu conexión e inténtalo desde la lista de servidores." : error.getMessage()))
                                .setPositiveButton("Continuar", null)
                                .show();
                    });
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException error) {
            if (progress.isShowing()) progress.dismiss();
            serverRotationStarted = false;
        }
    }

    /** Updates the join card with a real connection or world-loading stage. */
    public void onGameLoadingStatus(String status) {
        ui.post(() -> {
            if (joiningOverlay == null || joiningStatusText == null) return;
            ui.removeCallbacks(joiningStatusCycle);
            if (status != null && !status.trim().isEmpty()) joiningStatusText.setText(status);
        });
    }

    /** Fade the server-wait message away as soon as Termux acknowledges the world request. */
    public void onGameServerResponded() {
        ui.post(() -> {
            TextView waiting = waitingServerText;
            if (waiting == null || waiting.getVisibility() != View.VISIBLE) return;
            waiting.animate().cancel();
            waiting.animate()
                    .alpha(0f)
                    .setDuration(480L)
                    .withEndAction(() -> waiting.setVisibility(View.GONE))
                    .start();
        });
    }

    /** Called by native C++ after EGL and world setup; Bacon must be GPU-ready first. */
    public void onGameReady() {
        ui.post(() -> {
            if (joiningOverlay == null || joinReadyAnimationStarted) return;
            ui.removeCallbacks(joiningStatusCycle);
            if (joiningStatusText != null) joiningStatusText.setText("Cargando avatar 3D Bacon R6...");
            if (waitingServerText != null) waitingServerText.setText("Esperando confirmación del motor gráfico");
            checkBaconAvatarReady();
        });
    }

    private void checkBaconAvatarReady() {
        if (joiningOverlay == null || joinReadyAnimationStarted || isFinishing()) return;
        boolean ready = false;
        String gpuError = "";
        try {
            ready = nativeIsDefaultAvatarReady();
            gpuError = nativeGetDefaultAvatarError();
        } catch (UnsatisfiedLinkError | RuntimeException error) {
            avatarLoadError = error.getClass().getSimpleName() + ": "
                    + (error.getMessage() == null ? "falló la consulta JNI" : error.getMessage());
        }
        if (ready) {
            completeGameReadyAnimation();
            return;
        }

        long elapsed = SystemClock.uptimeMillis() - joiningStartedAt;
        if (elapsed >= 60_000L) {
            joinReadyAnimationStarted = true;
            ui.removeCallbacks(avatarReadyCheckRunnable);
            ui.removeCallbacks(avatarRetryRunnable);
            String detail = !avatarLoadError.isEmpty() ? avatarLoadError
                    : (gpuError == null || gpuError.trim().isEmpty()
                        ? "El motor 3D no confirmó la carga de la malla Bacon R6 en la GPU."
                        : gpuError);
            Log.e("RobadAvatar", "Fallo al cargar el avatar después de 60 segundos: " + detail);
            if (joiningStatusText != null) joiningStatusText.setText("Fallo al cargar el avatar");
            if (waitingServerText != null) waitingServerText.setText("El motor 3D no pudo completar la carga");
            new AlertDialog.Builder(this)
                    .setTitle("Fallo al cargar el avatar")
                    .setMessage("Robad no mostrará un avatar clásico de reemplazo.\n\nError real:\n" + detail)
                    .setCancelable(false)
                    .setPositiveButton("Volver al menú", (dialog, which) -> finish())
                    .show();
            return;
        }

        if (!avatarMeshPublished && elapsed < 60_000L) {
            ui.removeCallbacks(avatarRetryRunnable);
            ui.postDelayed(avatarRetryRunnable, 1000L);
        }
        if (joiningStatusText != null) joiningStatusText.setText("Cargando avatar 3D Bacon R6...");
        ui.removeCallbacks(avatarReadyCheckRunnable);
        ui.postDelayed(avatarReadyCheckRunnable, 250L);
    }

    private void completeGameReadyAnimation() {
        if (joiningOverlay == null || joinReadyAnimationStarted) return;
        if (!offlineMode && !gameStartReported) {
            gameStartReported = true;
            gameStartedAtElapsed = SystemClock.elapsedRealtime();
            reportGameStarted();
        }
        if (!accessoryLoadStarted && presenceApiBase != null && presenceApiToken != null) {
            accessoryLoadStarted = true;
            ui.postDelayed(this::loadEquippedAvatarAccessory, 600L);
        }
        ui.postDelayed(this::requestOwnAvatarThumbnail, 1500L);
        long elapsed = SystemClock.uptimeMillis() - joiningStartedAt;
        long minimumDisplay = 2100L;
        long delay = Math.max(0L, minimumDisplay - elapsed);
        ui.postDelayed(() -> {
            if (joiningOverlay == null || joinReadyAnimationStarted) return;
            joinReadyAnimationStarted = true;
            ui.postDelayed(this::loadEquippedAvatarAccessory, 600L);
            if (joiningThumbnailSpin != null) {
                joiningThumbnailSpin.cancel();
                joiningThumbnailSpin = null;
            }
            if (joiningThumbnailStack != null) {
                joiningThumbnailStack.animate().cancel();
                joiningThumbnailStack.animate()
                        .scaleX(0.12f)
                        .scaleY(0.12f)
                        .alpha(0f)
                        .setDuration(1000L)
                        .setInterpolator(new AccelerateDecelerateInterpolator())
                        .start();
            }
            Window window = joiningDialog == null ? null : joiningDialog.getWindow();
            if (window != null) {
                window.getDecorView().animate().cancel();
                window.getDecorView().animate()
                        .alpha(0f)
                        .setDuration(1000L)
                        .setInterpolator(new AccelerateDecelerateInterpolator())
                        .withEndAction(this::dismissJoinOverlay)
                        .start();
            } else {
                ui.postDelayed(this::dismissJoinOverlay, 1000L);
            }
        }, delay);
    }

    /** Reports a missing or invalid world without leaving the loading screen stuck. */
    public void onGameWorldError(String detail) {
        ui.post(() -> {
            if (isFinishing()) return;
            joinReadyAnimationStarted = true;
            ui.removeCallbacks(joiningStatusCycle);
            if (joiningThumbnailStack != null) joiningThumbnailStack.animate().cancel();
            if (joiningDialog != null && joiningDialog.getWindow() != null) {
                joiningDialog.getWindow().getDecorView().animate().cancel();
            }
            stopJoinThumbnailAnimation();
            dismissJoinOverlay();
            String message = (detail == null || detail.trim().isEmpty())
                    ? "No se pudo cargar el mundo seleccionado."
                    : detail;
            new AlertDialog.Builder(this)
                    .setTitle("No se pudo cargar el juego")
                    .setMessage(message + "\n\nVuelve al menú y revisa que Robad Studio haya sincronizado este mundo.")
                    .setCancelable(false)
                    .setPositiveButton("Volver al menú", (dialog, which) -> finish())
                    .show();
        });
    }

    /** Reports a lost same-Wi-Fi server and exits cleanly back to the game list. */
    public void onLanServerDisconnected() {
        ui.post(() -> {
            if (isFinishing() || lanServerErrorShown) return;
            lanServerErrorShown = true;
            joinReadyAnimationStarted = true;
            ui.removeCallbacks(joiningStatusCycle);
            stopJoinThumbnailAnimation();
            dismissJoinOverlay();
            new AlertDialog.Builder(this)
                    .setTitle("Server error")
                    .setMessage("El servidor de la misma red Wi-Fi se cayó o perdió la conexión. Vuelve a la lista de servidores e inténtalo de nuevo.")
                    .setCancelable(false)
                    .setPositiveButton("Volver al menú", (dialog, which) -> finish())
                    .show();
        });
    }

    /** Slim animated loading bar matching the Robad join screen. */
    private final class JoinProgressView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final long startTime = SystemClock.uptimeMillis();
        private final RectF track = new RectF();
        private final RectF active = new RectF();

        JoinProgressView(android.content.Context context) {
            super(context);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float width = getWidth();
            float height = getHeight();
            if (width <= 0f || height <= 0f) return;
            track.set(0f, 0f, width, height);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(0xFF344154);
            canvas.drawRoundRect(track, height / 2f, height / 2f, paint);

            float segmentWidth = width * 0.28f;
            float phase = ((SystemClock.uptimeMillis() - startTime) % 1150L) / 1150f;
            float travel = width - segmentWidth;
            float x = (phase < 0.5f ? phase * 2f : (1f - phase) * 2f) * travel;
            active.set(x, 0f, x + segmentWidth, height);
            paint.setColor(0xFF77B8FF);
            canvas.drawRoundRect(active, height / 2f, height / 2f, paint);
            postInvalidateDelayed(16L);
        }
    }


    /** Shows a recoverable message when the device cannot initialize GLES/EGL. */
    public void onGameRendererError(String detail) {
        ui.post(() -> {
            if (rendererErrorShown || isFinishing()) return;
            rendererErrorShown = true;
            joinReadyAnimationStarted = true;
            ui.removeCallbacks(joiningStatusCycle);
            if (joiningThumbnailStack != null) joiningThumbnailStack.animate().cancel();
            if (joiningDialog != null && joiningDialog.getWindow() != null) {
                joiningDialog.getWindow().getDecorView().animate().cancel();
            }
            stopJoinThumbnailAnimation();
            dismissJoinOverlay();
            String message = (detail == null || detail.trim().isEmpty())
                    ? "El motor gráfico no pudo iniciar en este dispositivo."
                    : detail;
            new AlertDialog.Builder(this)
                    .setTitle("No se pudo iniciar el juego")
                    .setMessage(message + "\n\nPuedes volver al menú e intentarlo otra vez.")
                    .setCancelable(false)
                    .setPositiveButton("Volver al menú", (dialog, which) -> finish())
                    .show();
        });
    }

    public void requestChatInput() {
        ui.post(this::showGameChatWindow);
    }

    @Override
    protected void onPause() {
        // A backgrounded or locked game must not keep the microphone live.
        if (voiceChat != null && voiceChat.isMicrophoneEnabled()) {
            voiceChat.setMicrophoneEnabled(false);
            ui.post(() -> updateVoiceUi("Micrófono apagado al salir del juego", false));
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        releaseAudioResources();
        if (nativeTcpProxy != null) {
            nativeTcpProxy.close();
            nativeTcpProxy = null;
        }
        ui.removeCallbacks(joiningStatusCycle);
        ui.removeCallbacks(avatarRetryRunnable);
        ui.removeCallbacks(avatarReadyCheckRunnable);
        stopJoinThumbnailAnimation();
        ui.removeCallbacks(presenceHeartbeat);
        ui.removeCallbacks(pauseRosterRefresh);
        if (!rotatingToReplacementServer) reportGamePresence(false);
        reportGamePlaySession();
        ui.removeCallbacks(serverRotationWarningRunnable);
        ui.removeCallbacks(serverRotationSwitchRunnable);
        if (voiceChat != null) voiceChat.close();
        try { nativeClearAvatarAccessory(); } catch (UnsatisfiedLinkError ignored) { }
        presenceIo.shutdown();
        pauseAvatarThumbnailIo.shutdownNow();
        pauseAvatarThumbnailCache.clear();
        pauseAvatarThumbnailLoads.clear();
        pauseAvatarThumbnailRequests.clear();
        if (chatHudDialog != null && chatHudDialog.isShowing()) chatHudDialog.dismiss();
        if (gameChatDialog != null && gameChatDialog.isShowing()) gameChatDialog.dismiss();
        if (pauseMenuDialog != null && pauseMenuDialog.isShowing()) pauseMenuDialog.dismiss();
        pauseMenuDialog = null;
        pauseMenuPageContent = pauseRosterContainer = null;
        pauseRosterStatus = pausePeopleTab = pauseSettingsTab = pauseHelpTab = null;
        if (joiningThumbnailStack != null) joiningThumbnailStack.animate().cancel();
        if (joiningDialog != null && joiningDialog.getWindow() != null) {
            joiningDialog.getWindow().getDecorView().animate().cancel();
        }
        stopJoinThumbnailAnimation();
        dismissJoinOverlay();
        super.onDestroy();
    }

    public void showChatMessage(String message) {
        if (message == null || message.trim().isEmpty()) return;
        ui.post(() -> {
            chatLines.addLast(message);
            while (chatLines.size() > 60) chatLines.removeFirst();
            renderGameChat();
            if (gameChatDialog != null && gameChatDialog.isShowing() && chatTranscript != null) {
                chatTranscript.post(() -> {
                    View parent = (View) chatTranscript.getParent();
                    if (parent instanceof ScrollView) ((ScrollView) parent).fullScroll(View.FOCUS_DOWN);
                });
            }
        });
    }
}
