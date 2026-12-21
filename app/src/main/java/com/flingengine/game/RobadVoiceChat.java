package com.flingengine.game;

import android.content.Context;
import android.media.AudioManager;
import android.util.Log;

import org.json.JSONObject;
import org.webrtc.AudioSource;
import org.webrtc.AudioTrack;
import org.webrtc.IceCandidate;
import org.webrtc.MediaConstraints;
import org.webrtc.MediaStream;
import org.webrtc.PeerConnection;
import org.webrtc.PeerConnectionFactory;
import org.webrtc.RtpReceiver;
import org.webrtc.SdpObserver;
import org.webrtc.SessionDescription;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import io.socket.client.IO;
import io.socket.client.Socket;
import io.socket.emitter.Emitter;

/**
 * Audio-only WebRTC for the native Robad game.
 * It uses a voiceOnly Socket.IO connection so it never creates a second game
 * character, changes native movement, or enters the browser gameplay client.
 *
 * Connecting is muted. The caller must have Android RECORD_AUDIO permission
 * and must explicitly call setMicrophoneEnabled(true) before any microphone
 * track is created or transmitted.
 */
final class RobadVoiceChat {
    interface Listener {
        void onVoiceState(String state, boolean active);
        void onVoiceError(String message);
    }

    private static final String TAG = "RobadVoice";
    private static final String STUN_URL = "stun:stun.l.google.com:19302";

    private final Context appContext;
    private final String apiBase;
    private final String apiToken;
    private final String gameId;
    private final String instanceId;
    private final Listener listener;
    private final ExecutorService rtcExecutor = Executors.newSingleThreadExecutor();
    private final Map<String, PeerState> peers = new ConcurrentHashMap<>();

    private volatile boolean closed;
    private volatile boolean microphoneEnabled;
    private volatile boolean remoteAudioMuted;
    private volatile boolean connected;
    private Socket socket;
    private PeerConnectionFactory factory;
    private AudioSource audioSource;
    private AudioTrack localAudioTrack;
    private AudioManager audioManager;
    private int previousAudioMode = AudioManager.MODE_NORMAL;
    private boolean previousSpeakerphone = false;
    private boolean audioRouteChanged;

    RobadVoiceChat(Context context, String baseUrl, String token, String gameId, Listener listener) {
        this(context, baseUrl, token, gameId, "default", listener);
    }

    RobadVoiceChat(Context context, String baseUrl, String token, String gameId,
                   String instanceId, Listener listener) {
        this.appContext = context.getApplicationContext();
        this.apiBase = baseUrl == null ? "" : baseUrl.trim().replaceAll("/+$", "");
        this.apiToken = token == null ? "" : token.trim();
        this.gameId = gameId == null ? "" : gameId.trim();
        this.instanceId = instanceId == null || !instanceId.matches("[A-Za-z0-9._-]{1,100}")
                ? "default" : instanceId.trim();
        this.listener = listener;
    }

    void connect() {
        if (closed) return;
        if (apiBase.isEmpty() || apiToken.isEmpty() || gameId.isEmpty()) {
            reportError("No se encontró la sesión de Robad para conectar el chat de voz.");
            return;
        }
        try {
            IO.Options options = new IO.Options();
            options.forceNew = true;
            options.reconnection = true;
            options.reconnectionAttempts = Integer.MAX_VALUE;
            options.reconnectionDelay = 900;
            options.timeout = 10000;
            options.auth = new HashMap<>();
            options.auth.put("token", apiToken);
            options.auth.put("gameId", gameId);
            options.auth.put("instanceId", instanceId);
            options.auth.put("voiceOnly", "true");

            socket = IO.socket(apiBase, options);
            socket.on(Socket.EVENT_CONNECT, args -> {
                connected = true;
                notifyState("Conectado al canal de voz · micrófono apagado", false);
                if (microphoneEnabled) socket.emit("voice:toggle", true);
            });
            socket.on(Socket.EVENT_DISCONNECT, args -> {
                connected = false;
                rtcExecutor.execute(this::closeAllPeers);
                notifyState("Reconectando al chat de voz · micrófono apagado", false);
            });
            socket.on(Socket.EVENT_CONNECT_ERROR, args -> {
                Object detail = args != null && args.length > 0 ? args[0] : null;
                reportError("No se pudo conectar el canal de voz: " + safeText(detail));
            });
            socket.on("voice:peer-ready", args -> {
                JSONObject payload = objectArg(args);
                String peerId = payload.optString("id", "");
                if (peerId.isEmpty()) return;
                rtcExecutor.execute(() -> handlePeerReady(peerId));
            });
            socket.on("voice:peer-left", args -> {
                JSONObject payload = objectArg(args);
                String peerId = payload.optString("id", "");
                if (!peerId.isEmpty()) rtcExecutor.execute(() -> removePeer(peerId));
            });
            socket.on("voice:signal", args -> {
                JSONObject payload = objectArg(args);
                rtcExecutor.execute(() -> handleSignal(payload));
            });
            socket.on("voice:error", args -> {
                JSONObject payload = objectArg(args);
                reportError(payload.optString("message", "El servidor rechazó el chat de voz."));
                disableMicrophoneAfterServerError();
            });
            socket.connect();
        } catch (Exception error) {
            reportError("No se pudo iniciar el chat de voz: " + safeText(error.getMessage()));
        }
    }

    boolean isMicrophoneEnabled() {
        return microphoneEnabled;
    }

    boolean isConnected() {
        return connected;
    }

    void setMicrophoneEnabled(boolean enabled) {
        if (closed) return;
        if (!enabled) {
            microphoneEnabled = false;
            rtcExecutor.execute(() -> {
                if (localAudioTrack != null) localAudioTrack.setEnabled(false);
                if (socket != null && socket.connected()) socket.emit("voice:toggle", false);
                closeAllPeers();
                restoreAudioRoute();
                notifyState("Micrófono apagado", false);
            });
            return;
        }

        rtcExecutor.execute(() -> {
            if (closed) return;
            try {
                ensureFactoryAndAudioTrack();
                microphoneEnabled = true;
                localAudioTrack.setEnabled(true);
                applyAudioRoute();
                if (socket != null && socket.connected()) {
                    socket.emit("voice:toggle", true);
                    notifyState("Voz activa · toca MIC para silenciar", true);
                } else {
                    notifyState("Micrófono preparado · conectando al canal de voz", true);
                }
            } catch (Exception error) {
                microphoneEnabled = false;
                if (localAudioTrack != null) localAudioTrack.setEnabled(false);
                restoreAudioRoute();
                reportError("No se pudo activar el micrófono: " + safeText(error.getMessage()));
            }
        });
    }

    void setRemoteAudioMuted(boolean muted) {
        remoteAudioMuted = muted;
        rtcExecutor.execute(() -> {
            for (PeerState state : peers.values()) {
                for (AudioTrack track : state.remoteAudioTracks) {
                    track.setEnabled(!remoteAudioMuted);
                }
            }
            notifyState(remoteAudioMuted ? "Audio de otros jugadores silenciado" : "Audio de otros jugadores activado",
                    microphoneEnabled);
        });
    }

    private void ensureFactoryAndAudioTrack() {
        if (factory == null) {
            synchronized (RobadVoiceChat.class) {
                if (!factoryInitialized) {
                    PeerConnectionFactory.initialize(
                            PeerConnectionFactory.InitializationOptions.builder(appContext).createInitializationOptions());
                    factoryInitialized = true;
                }
            }
            factory = PeerConnectionFactory.builder().createPeerConnectionFactory();
        }
        if (localAudioTrack == null) {
            MediaConstraints constraints = new MediaConstraints();
            constraints.mandatory.add(new MediaConstraints.KeyValuePair("googEchoCancellation", "true"));
            constraints.mandatory.add(new MediaConstraints.KeyValuePair("googNoiseSuppression", "true"));
            constraints.mandatory.add(new MediaConstraints.KeyValuePair("googAutoGainControl", "true"));
            audioSource = factory.createAudioSource(constraints);
            localAudioTrack = factory.createAudioTrack("robad-microphone", audioSource);
            localAudioTrack.setEnabled(false);
        }
    }

    private static boolean factoryInitialized;

    private void applyAudioRoute() {
        if (audioRouteChanged) return;
        audioManager = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
        if (audioManager == null) return;
        previousAudioMode = audioManager.getMode();
        previousSpeakerphone = audioManager.isSpeakerphoneOn();
        audioManager.setMode(AudioManager.MODE_IN_COMMUNICATION);
        audioManager.setSpeakerphoneOn(true);
        audioRouteChanged = true;
    }

    private void restoreAudioRoute() {
        if (!audioRouteChanged || audioManager == null) return;
        try {
            audioManager.setSpeakerphoneOn(previousSpeakerphone);
            audioManager.setMode(previousAudioMode);
        } catch (Exception error) {
            Log.w(TAG, "No se pudo restaurar el audio del teléfono", error);
        } finally {
            audioRouteChanged = false;
        }
    }

    private void handlePeerReady(String peerId) {
        if (!microphoneEnabled || closed || peerId.equals(socket == null ? "" : socket.id())) return;
        PeerState state = getOrCreatePeer(peerId);
        if (state == null) return;
        String ownId = socket == null ? "" : socket.id();
        if (!ownId.isEmpty() && ownId.compareTo(peerId) < 0 && !state.offerStarted) {
            state.offerStarted = true;
            state.connection.createOffer(new BaseSdpObserver() {
                @Override public void onCreateSuccess(SessionDescription offer) {
                    state.connection.setLocalDescription(new BaseSdpObserver() {
                        @Override public void onSetSuccess() {
                            emitDescription(peerId, offer);
                        }
                        @Override public void onSetFailure(String error) {
                            removePeer(peerId);
                        }
                    }, offer);
                }
                @Override public void onCreateFailure(String error) {
                    removePeer(peerId);
                    reportError("No se pudo iniciar una conexión de voz.");
                }
            }, new MediaConstraints());
        }
    }

    private PeerState getOrCreatePeer(String peerId) {
        PeerState existing = peers.get(peerId);
        if (existing != null) return existing;
        if (!microphoneEnabled || factory == null || localAudioTrack == null) return null;

        List<PeerConnection.IceServer> iceServers = Collections.singletonList(
                PeerConnection.IceServer.builder(STUN_URL).createIceServer());
        PeerConnection.RTCConfiguration configuration = new PeerConnection.RTCConfiguration(iceServers);
        configuration.sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN;
        PeerState state = new PeerState();
        PeerConnection.Observer observer = new PeerConnection.Observer() {
            @Override public void onSignalingChange(PeerConnection.SignalingState stateValue) { }
            @Override public void onIceConnectionChange(PeerConnection.IceConnectionState stateValue) {
                if (stateValue == PeerConnection.IceConnectionState.FAILED ||
                        stateValue == PeerConnection.IceConnectionState.CLOSED) {
                    rtcExecutor.execute(() -> removePeer(peerId));
                }
            }
            @Override public void onIceConnectionReceivingChange(boolean receiving) { }
            @Override public void onIceGatheringChange(PeerConnection.IceGatheringState stateValue) { }
            @Override public void onIceCandidate(IceCandidate candidate) {
                emitCandidate(peerId, candidate);
            }
            @Override public void onIceCandidatesRemoved(IceCandidate[] candidates) { }
            @Override public void onAddStream(MediaStream stream) {
                if (stream == null) return;
                for (AudioTrack track : stream.audioTracks) {
                    if (track == null) continue;
                    track.setEnabled(!remoteAudioMuted);
                    if (!state.remoteAudioTracks.contains(track)) state.remoteAudioTracks.add(track);
                }
            }
            @Override public void onRemoveStream(MediaStream stream) {
                if (stream == null) return;
                for (AudioTrack track : stream.audioTracks) state.remoteAudioTracks.remove(track);
            }
            @Override public void onDataChannel(org.webrtc.DataChannel dataChannel) { }
            @Override public void onRenegotiationNeeded() { }
            @Override public void onAddTrack(RtpReceiver receiver, MediaStream[] streams) {
                if (receiver != null && receiver.track() instanceof AudioTrack) {
                    AudioTrack track = (AudioTrack) receiver.track();
                    track.setEnabled(!remoteAudioMuted);
                    if (!state.remoteAudioTracks.contains(track)) state.remoteAudioTracks.add(track);
                }
            }
        };
        state.connection = factory.createPeerConnection(configuration, observer);
        if (state.connection == null) return null;
        state.connection.addTrack(localAudioTrack, Collections.singletonList("robad-audio"));
        peers.put(peerId, state);
        return state;
    }

    private void handleSignal(JSONObject signal) {
        if (!microphoneEnabled || closed) return;
        String peerId = signal.optString("from", "");
        if (peerId.isEmpty() || peerId.equals(socket == null ? "" : socket.id())) return;
        PeerState state = getOrCreatePeer(peerId);
        if (state == null) return;

        JSONObject description = signal.optJSONObject("description");
        if (description != null) {
            String type = description.optString("type", "");
            String sdp = description.optString("sdp", "");
            if (!("offer".equals(type) || "answer".equals(type)) || sdp.isEmpty() || sdp.length() > 16000) return;
            SessionDescription.Type sdpType;
            try {
                sdpType = SessionDescription.Type.fromCanonicalForm(type);
            } catch (Exception error) {
                return;
            }
            SessionDescription remote = new SessionDescription(sdpType, sdp);
            state.connection.setRemoteDescription(new BaseSdpObserver() {
                @Override public void onSetSuccess() {
                    state.remoteDescriptionSet = true;
                    for (IceCandidate candidate : state.pendingCandidates) {
                        state.connection.addIceCandidate(candidate);
                    }
                    state.pendingCandidates.clear();
                    if ("offer".equals(type)) createAnswer(peerId, state);
                }
                @Override public void onSetFailure(String error) {
                    removePeer(peerId);
                }
            }, remote);
            return;
        }

        JSONObject candidateJson = signal.optJSONObject("candidate");
        if (candidateJson != null) {
            String candidate = candidateJson.optString("candidate", "");
            String mid = candidateJson.optString("sdpMid", "");
            int line = candidateJson.optInt("sdpMLineIndex", 0);
            if (candidate.isEmpty() || candidate.length() > 2048) return;
            IceCandidate ice = new IceCandidate(mid, line, candidate);
            if (state.remoteDescriptionSet) state.connection.addIceCandidate(ice);
            else state.pendingCandidates.add(ice);
        }
    }

    private void createAnswer(String peerId, PeerState state) {
        state.connection.createAnswer(new BaseSdpObserver() {
            @Override public void onCreateSuccess(SessionDescription answer) {
                state.connection.setLocalDescription(new BaseSdpObserver() {
                    @Override public void onSetSuccess() {
                        emitDescription(peerId, answer);
                    }
                    @Override public void onSetFailure(String error) {
                        removePeer(peerId);
                    }
                }, answer);
            }
            @Override public void onCreateFailure(String error) {
                removePeer(peerId);
                reportError("No se pudo responder a una conexión de voz.");
            }
        }, new MediaConstraints());
    }

    private void emitDescription(String peerId, SessionDescription description) {
        Socket target = socket;
        if (target == null || !target.connected()) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("to", peerId);
            JSONObject sdp = new JSONObject();
            sdp.put("type", description.type.canonicalForm());
            sdp.put("sdp", description.description);
            payload.put("description", sdp);
            target.emit("voice:signal", payload);
        } catch (Exception error) {
            Log.w(TAG, "No se pudo enviar SDP", error);
        }
    }

    private void emitCandidate(String peerId, IceCandidate candidate) {
        Socket target = socket;
        if (target == null || !target.connected()) return;
        try {
            JSONObject payload = new JSONObject();
            payload.put("to", peerId);
            JSONObject value = new JSONObject();
            value.put("candidate", candidate.sdp);
            value.put("sdpMid", candidate.sdpMid);
            value.put("sdpMLineIndex", candidate.sdpMLineIndex);
            payload.put("candidate", value);
            target.emit("voice:signal", payload);
        } catch (Exception error) {
            Log.w(TAG, "No se pudo enviar ICE candidate", error);
        }
    }

    private void removePeer(String peerId) {
        PeerState state = peers.remove(peerId);
        if (state == null) return;
        try {
            state.connection.close();
            state.connection.dispose();
        } catch (Exception ignored) { }
        for (AudioTrack track : state.remoteAudioTracks) {
            try { track.dispose(); } catch (Exception ignored) { }
        }
        state.remoteAudioTracks.clear();
        state.pendingCandidates.clear();
    }

    private void closeAllPeers() {
        for (String peerId : new ArrayList<>(peers.keySet())) removePeer(peerId);
    }

    private void disableMicrophoneAfterServerError() {
        rtcExecutor.execute(() -> {
            microphoneEnabled = false;
            if (localAudioTrack != null) localAudioTrack.setEnabled(false);
            closeAllPeers();
            restoreAudioRoute();
            notifyState("Micrófono apagado", false);
        });
    }

    private void notifyState(String state, boolean active) {
        if (listener != null) listener.onVoiceState(state, active);
    }

    private void reportError(String message) {
        if (listener != null) listener.onVoiceError(message);
    }

    private static JSONObject objectArg(Object[] args) {
        if (args != null && args.length > 0 && args[0] instanceof JSONObject) return (JSONObject) args[0];
        return new JSONObject();
    }

    private static String safeText(Object value) {
        String result = String.valueOf(value == null ? "" : value).trim();
        return result.length() > 180 ? result.substring(0, 180) : result;
    }

    void close() {
        if (closed) return;
        closed = true;
        microphoneEnabled = false;
        Socket oldSocket = socket;
        socket = null;
        if (oldSocket != null) {
            try { oldSocket.emit("voice:toggle", false); oldSocket.disconnect(); oldSocket.close(); } catch (Exception ignored) { }
        }
        rtcExecutor.execute(() -> {
            closeAllPeers();
            if (localAudioTrack != null) {
                localAudioTrack.setEnabled(false);
                localAudioTrack.dispose();
                localAudioTrack = null;
            }
            if (audioSource != null) {
                audioSource.dispose();
                audioSource = null;
            }
            restoreAudioRoute();
            if (factory != null) {
                factory.dispose();
                factory = null;
            }
        });
        rtcExecutor.shutdown();
    }

    private static final class PeerState {
        PeerConnection connection;
        boolean offerStarted;
        boolean remoteDescriptionSet;
        final List<IceCandidate> pendingCandidates = new ArrayList<>();
        final List<AudioTrack> remoteAudioTracks = new ArrayList<>();
    }

    private abstract static class BaseSdpObserver implements SdpObserver {
        @Override public void onCreateSuccess(SessionDescription description) { }
        @Override public void onSetSuccess() { }
        @Override public void onCreateFailure(String error) { }
        @Override public void onSetFailure(String error) { }
    }
}
