package com.aemarcos.android;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;
import org.webrtc.AudioSource;
import org.webrtc.AudioTrack;
import org.webrtc.IceCandidate;
import org.webrtc.IceCandidateErrorEvent;
import org.webrtc.CandidatePairChangeEvent;
import org.webrtc.MediaConstraints;
import org.webrtc.PeerConnection;
import org.webrtc.PeerConnectionFactory;
import org.webrtc.RtpReceiver;
import org.webrtc.RtpTransceiver;
import org.webrtc.SdpObserver;
import org.webrtc.SessionDescription;
import org.webrtc.MediaStream;
import org.webrtc.DataChannel;

import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import io.socket.client.IO;
import io.socket.client.Socket;

/** Native group voice room using WebRTC audio and authenticated Socket.IO signalling. */
public class VoiceChatActivity extends Activity {
    private static final int RECORD_AUDIO_REQUEST = 4101;
    private final Map<String, PeerConnection> peers = new HashMap<>();
    private final Map<String, List<IceCandidate>> pendingCandidates = new HashMap<>();
    private final Map<String, String> peerNames = new HashMap<>();

    private Socket socket;
    private PeerConnectionFactory factory;
    private AudioSource localAudioSource;
    private AudioTrack localAudioTrack;
    private TextView status;
    private TextView participants;
    private Button connectButton;
    private Button muteButton;
    private String groupId = "";
    private String groupName = "Grupo";
    private boolean connected;
    private boolean muted;
    private boolean destroyed;
    private AudioManager audioManager;
    private int previousAudioMode = AudioManager.MODE_NORMAL;
    private boolean previousSpeakerphone;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        groupId = getIntent().getStringExtra("group_id");
        groupName = getIntent().getStringExtra("group_name");
        if (groupId == null || groupId.trim().isEmpty()) { finish(); return; }
        buildUi();
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(18, 18, 18, 18);
        root.setBackgroundColor(0xff101216);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        Button back = new Button(this);
        back.setText("← Volver");
        back.setOnClickListener(v -> finish());
        header.addView(back);
        TextView title = new TextView(this);
        title.setText("Voz · " + (groupName == null ? "Grupo" : groupName));
        title.setTextColor(0xffffffff);
        title.setTextSize(18);
        title.setTypeface(null, 1);
        title.setPadding(12, 0, 0, 0);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        root.addView(header);

        status = new TextView(this);
        status.setText("Micrófono apagado · pulsa Conectar para entrar");
        status.setTextColor(0xffc4c7cf);
        status.setTextSize(14);
        status.setPadding(0, 24, 0, 14);
        root.addView(status);

        TextView privacy = new TextView(this);
        privacy.setText("El micrófono solo se solicita al conectar. Puedes silenciarte o salir en cualquier momento.");
        privacy.setTextColor(0xff9da2ad);
        privacy.setTextSize(12);
        root.addView(privacy);

        participants = new TextView(this);
        participants.setText("Participantes: solo tú");
        participants.setTextColor(0xffffffff);
        participants.setTextSize(15);
        participants.setPadding(0, 26, 0, 18);
        root.addView(participants);

        connectButton = new Button(this);
        connectButton.setText("CONECTAR AL CHAT DE VOZ");
        connectButton.setOnClickListener(v -> {
            if (connected) leaveRoom();
            else requestMicAndConnect();
        });
        root.addView(connectButton, new LinearLayout.LayoutParams(-1, -2));

        muteButton = new Button(this);
        muteButton.setText("SILENCIAR MICRÓFONO");
        muteButton.setEnabled(false);
        muteButton.setOnClickListener(v -> toggleMute());
        root.addView(muteButton, new LinearLayout.LayoutParams(-1, -2));

        TextView footnote = new TextView(this);
        footnote.setText("Sala privada para miembros del grupo · máximo 8 participantes. La conexión de voz necesita una red que permita WebRTC; algunas redes requieren un servidor TURN configurado.");
        footnote.setTextColor(0xff8d929c);
        footnote.setTextSize(11);
        footnote.setPadding(0, 24, 0, 0);
        root.addView(footnote);
        setContentView(root);
    }

    private void requestMicAndConnect() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, RECORD_AUDIO_REQUEST);
            return;
        }
        connectToRoom();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == RECORD_AUDIO_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) connectToRoom();
            else toast("Sin permiso de micrófono no se puede transmitir voz.");
        }
    }

    private void connectToRoom() {
        if (connected || destroyed) return;
        String base = getIntent().getStringExtra("server_url");
        String token = getIntent().getStringExtra("token");
        if (base == null || token == null || token.isEmpty()) { toast("Inicia sesión para usar el chat de voz."); return; }
        try {
            initialiseAudio();
            IO.Options options = new IO.Options();
            options.reconnection = true;
            options.timeout = 12000;
            Map<String, String> auth = new HashMap<>();
            auth.put("token", token);
            options.auth = auth;
            socket = IO.socket(URI.create(base + "/social"), options);
            socket.on(Socket.EVENT_CONNECT, args -> runOnUiThread(() -> {
                JSONObject payload = new JSONObject();
                try { payload.put("groupId", groupId); } catch (Exception ignored) { }
                socket.emit("voice:join", payload);
                status.setText("Conectado al servidor · preparando audio…");
            }));
            socket.on(Socket.EVENT_CONNECT_ERROR, args -> runOnUiThread(() -> status.setText("No se pudo conectar al servidor de voz.")));
            socket.on(Socket.EVENT_DISCONNECT, args -> runOnUiThread(() -> {
                for (String peerId : new ArrayList<>(peers.keySet())) closePeer(peerId);
                peerNames.clear();
                updateParticipants();
                if (!destroyed && connected) status.setText("Conexión perdida. Intentando reconectar…");
            }));
            socket.on("voice:peers", args -> runOnUiThread(() -> handlePeers(firstObject(args))));
            socket.on("voice:peer-joined", args -> runOnUiThread(() -> handlePeerJoined(firstObject(args))));
            socket.on("voice:peer-left", args -> runOnUiThread(() -> handlePeerLeft(firstObject(args))));
            socket.on("voice:signal", args -> runOnUiThread(() -> handleSignal(firstObject(args))));
            socket.on("voice:error", args -> runOnUiThread(() -> {
                JSONObject error = firstObject(args);
                if (error != null) toast(error.optString("message", "Error de voz."));
                leaveRoom();
            }));
            socket.connect();
            connected = true;
            connectButton.setText("SALIR DEL CHAT DE VOZ");
            muteButton.setEnabled(true);
            status.setText("Conectando…");
        } catch (Exception error) {
            connected = false;
            status.setText("No se pudo iniciar el audio.");
            toast(error.getMessage() == null ? "Error al iniciar WebRTC." : error.getMessage());
            releaseAudio();
        }
    }

    private void initialiseAudio() {
        PeerConnectionFactory.initialize(
                PeerConnectionFactory.InitializationOptions.builder(getApplicationContext()).createInitializationOptions());
        factory = PeerConnectionFactory.builder().setOptions(new PeerConnectionFactory.Options()).createPeerConnectionFactory();
        localAudioSource = factory.createAudioSource(new MediaConstraints());
        localAudioTrack = factory.createAudioTrack("robad-local-audio", localAudioSource);
        localAudioTrack.setEnabled(true);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audioManager != null) {
            previousAudioMode = audioManager.getMode();
            previousSpeakerphone = audioManager.isSpeakerphoneOn();
            audioManager.setMode(AudioManager.MODE_IN_COMMUNICATION);
            audioManager.setSpeakerphoneOn(true);
        }
    }

    private void handlePeers(JSONObject event) {
        if (event == null) return;
        JSONArray list = event.optJSONArray("peers");
        if (list == null) return;
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i);
            if (item == null) continue;
            String id = item.optString("socketId", "");
            if (id.isEmpty()) continue;
            peerNames.put(id, item.optString("username", "Jugador"));
            createPeer(id, shouldOfferTo(id));
        }
        updateParticipants();
        status.setText("En sala · " + (peers.size() + 1) + " participante(s)");
    }

    private void handlePeerJoined(JSONObject event) {
        if (event == null) return;
        String id = event.optString("socketId", "");
        if (id.isEmpty()) return;
        peerNames.put(id, event.optString("username", "Jugador"));
        createPeer(id, shouldOfferTo(id));
        updateParticipants();
    }

    private void handlePeerLeft(JSONObject event) {
        if (event == null) return;
        String id = event.optString("socketId", "");
        closePeer(id);
        peerNames.remove(id);
        updateParticipants();
    }

    // A stable socket-id ordering makes exactly one side create the offer.
    private boolean shouldOfferTo(String peerId) {
        return socket != null && socket.id() != null && socket.id().compareTo(peerId) < 0;
    }

    private PeerConnection createPeer(String peerId, boolean createOffer) {
        PeerConnection existing = peers.get(peerId);
        if (existing != null) return existing;
        if (factory == null || localAudioTrack == null) return null;
        List<PeerConnection.IceServer> iceServers = Arrays.asList(
                PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer(),
                PeerConnection.IceServer.builder("stun:stun1.l.google.com:19302").createIceServer());
        PeerConnection.RTCConfiguration config = new PeerConnection.RTCConfiguration(iceServers);
        config.sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN;
        PeerConnection connection = factory.createPeerConnection(config, new PeerConnection.Observer() {
            @Override public void onSignalingChange(PeerConnection.SignalingState state) { }
            @Override public void onIceConnectionChange(PeerConnection.IceConnectionState state) {
                runOnUiThread(() -> {
                    String peerName = peerNames.get(peerId);
                    status.setText("Audio " + (peerName == null ? "participante" : peerName) + ": " + state);
                });
            }
            @Override public void onStandardizedIceConnectionChange(PeerConnection.IceConnectionState state) { }
            @Override public void onConnectionChange(PeerConnection.PeerConnectionState state) { }
            @Override public void onIceConnectionReceivingChange(boolean receiving) { }
            @Override public void onIceGatheringChange(PeerConnection.IceGatheringState state) { }
            @Override public void onIceCandidate(IceCandidate candidate) {
                JSONObject signal = new JSONObject();
                try {
                    signal.put("type", "candidate");
                    signal.put("sdpMid", candidate.sdpMid);
                    signal.put("sdpMLineIndex", candidate.sdpMLineIndex);
                    signal.put("candidate", candidate.sdp);
                    sendSignal(peerId, signal);
                } catch (Exception ignored) { }
            }
            @Override public void onIceCandidatesRemoved(IceCandidate[] candidates) { }
            @Override public void onAddStream(MediaStream stream) { }
            @Override public void onRemoveStream(MediaStream stream) { }
            @Override public void onDataChannel(DataChannel channel) { }
            @Override public void onRenegotiationNeeded() { }
            @Override public void onAddTrack(RtpReceiver receiver, MediaStream[] streams) {
                if (receiver.track() instanceof AudioTrack) ((AudioTrack) receiver.track()).setEnabled(true);
            }
            @Override public void onRemoveTrack(RtpReceiver receiver) { }
            @Override public void onTrack(RtpTransceiver transceiver) {
                if (transceiver.getReceiver().track() instanceof AudioTrack) {
                    ((AudioTrack) transceiver.getReceiver().track()).setEnabled(true);
                }
            }
            @Override public void onSelectedCandidatePairChanged(CandidatePairChangeEvent event) { }
            @Override public void onIceCandidateError(IceCandidateErrorEvent event) { }
        });
        if (connection == null) { toast("No se pudo crear una conexión de audio."); return null; }
        connection.addTrack(localAudioTrack, Collections.singletonList("robad-audio"));
        peers.put(peerId, connection);
        if (createOffer) makeOffer(peerId, connection);
        return connection;
    }

    private void makeOffer(String peerId, PeerConnection connection) {
        connection.createOffer(new BasicSdpObserver() {
            @Override public void onCreateSuccess(SessionDescription description) {
                connection.setLocalDescription(new BasicSdpObserver() {
                    @Override public void onSetSuccess() { sendDescription(peerId, description); }
                    @Override public void onSetFailure(String error) { runOnUiThread(() -> toast("No se pudo preparar la oferta de voz.")); }
                }, description);
            }
        }, new MediaConstraints());
    }

    private void makeAnswer(String peerId, PeerConnection connection) {
        connection.createAnswer(new BasicSdpObserver() {
            @Override public void onCreateSuccess(SessionDescription description) {
                connection.setLocalDescription(new BasicSdpObserver() {
                    @Override public void onSetSuccess() { sendDescription(peerId, description); }
                    @Override public void onSetFailure(String error) { runOnUiThread(() -> toast("No se pudo preparar la respuesta de voz.")); }
                }, description);
            }
        }, new MediaConstraints());
    }

    private void sendDescription(String peerId, SessionDescription description) {
        JSONObject signal = new JSONObject();
        try { signal.put("type", description.type.canonicalForm()); signal.put("sdp", description.description); sendSignal(peerId, signal); }
        catch (Exception ignored) { }
    }

    private void sendSignal(String peerId, JSONObject signal) {
        if (socket == null || !socket.connected()) return;
        JSONObject payload = new JSONObject();
        try { payload.put("to", peerId); payload.put("signal", signal); socket.emit("voice:signal", payload); }
        catch (Exception ignored) { }
    }

    private void handleSignal(JSONObject event) {
        if (event == null) return;
        String from = event.optString("from", "");
        JSONObject signal = event.optJSONObject("signal");
        if (from.isEmpty() || signal == null) return;
        PeerConnection connection = createPeer(from, false);
        if (connection == null) return;
        String type = signal.optString("type", "");
        if ("candidate".equals(type)) {
            IceCandidate candidate = new IceCandidate(signal.optString("sdpMid", "audio"), signal.optInt("sdpMLineIndex"), signal.optString("candidate", ""));
            if (connection.getRemoteDescription() == null) {
                List<IceCandidate> queued = pendingCandidates.get(from);
                if (queued == null) {
                    queued = new ArrayList<>();
                    pendingCandidates.put(from, queued);
                }
                queued.add(candidate);
            } else {
                connection.addIceCandidate(candidate);
            }
            return;
        }
        String sdp = signal.optString("sdp", "");
        if (sdp.isEmpty()) return;
        SessionDescription.Type descriptionType = "offer".equals(type) ? SessionDescription.Type.OFFER :
                "answer".equals(type) ? SessionDescription.Type.ANSWER : null;
        if (descriptionType == null) return;
        SessionDescription description = new SessionDescription(descriptionType, sdp);
        connection.setRemoteDescription(new BasicSdpObserver() {
            @Override public void onSetSuccess() {
                runOnUiThread(() -> {
                    List<IceCandidate> queued = pendingCandidates.remove(from);
                    if (queued != null) for (IceCandidate candidate : queued) connection.addIceCandidate(candidate);
                    if (descriptionType == SessionDescription.Type.OFFER) makeAnswer(from, connection);
                    updateParticipants();
                });
            }
        }, description);
    }

    private void toggleMute() {
        muted = !muted;
        if (localAudioTrack != null) localAudioTrack.setEnabled(!muted);
        muteButton.setText(muted ? "ACTIVAR MICRÓFONO" : "SILENCIAR MICRÓFONO");
        status.setText(muted ? "Estás silenciado." : "Micrófono activo.");
    }

    private void updateParticipants() {
        StringBuilder names = new StringBuilder();
        for (String name : peerNames.values()) {
            if (names.length() > 0) names.append(", ");
            names.append(name);
        }
        participants.setText("Participantes (" + (peers.size() + 1) + "): tú" + (names.length() == 0 ? "" : " · " + names));
    }

    private void closePeer(String peerId) {
        PeerConnection connection = peers.remove(peerId);
        if (connection != null) { connection.close(); connection.dispose(); }
        pendingCandidates.remove(peerId);
    }

    private void leaveRoom() {
        if (!connected && socket == null && factory == null) return;
        if (socket != null) {
            if (socket.connected()) socket.emit("voice:leave");
            socket.off(); socket.disconnect(); socket.close(); socket = null;
        }
        for (String peerId : new ArrayList<>(peers.keySet())) closePeer(peerId);
        peerNames.clear();
        releaseAudio();
        connected = false;
        muted = false;
        connectButton.setText("CONECTAR AL CHAT DE VOZ");
        muteButton.setText("SILENCIAR MICRÓFONO");
        muteButton.setEnabled(false);
        status.setText("Has salido del chat de voz. Micrófono apagado.");
        updateParticipants();
    }

    private void releaseAudio() {
        if (localAudioTrack != null) { localAudioTrack.setEnabled(false); localAudioTrack.dispose(); localAudioTrack = null; }
        if (localAudioSource != null) { localAudioSource.dispose(); localAudioSource = null; }
        if (factory != null) { factory.dispose(); factory = null; }
        if (audioManager != null) {
            audioManager.setSpeakerphoneOn(previousSpeakerphone);
            audioManager.setMode(previousAudioMode);
            audioManager = null;
        }
    }

    private JSONObject firstObject(Object[] args) {
        return args != null && args.length > 0 && args[0] instanceof JSONObject ? (JSONObject) args[0] : null;
    }

    private void toast(String message) { Toast.makeText(this, message == null ? "" : message, Toast.LENGTH_LONG).show(); }

    @Override protected void onDestroy() {
        destroyed = true;
        leaveRoom();
        super.onDestroy();
    }

    private static class BasicSdpObserver implements SdpObserver {
        @Override public void onCreateSuccess(SessionDescription description) { }
        @Override public void onSetSuccess() { }
        @Override public void onCreateFailure(String error) { }
        @Override public void onSetFailure(String error) { }
    }
}
