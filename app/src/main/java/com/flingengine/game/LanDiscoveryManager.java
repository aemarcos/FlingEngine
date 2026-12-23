package com.flingengine.game;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;

/** DNS-SD discovery for Robad servers reachable on the current private Wi-Fi. */
public final class LanDiscoveryManager {
    public static final int NATIVE_PORT = 7777;
    public static final String SERVICE_TYPE = "_robad._tcp.";
    private static final String TAG = "RobadLAN";

    public static final class LanServer {
        public final String key;
        public final String name;
        public final String host;
        public final int port;
        LanServer(String name, String host, int port) {
            this.name = name == null || name.trim().isEmpty() ? "Robad Server" : name;
            this.host = host;
            this.port = port;
            this.key = this.name + "|" + host + "|" + port;
        }
    }

    public interface Listener {
        void onServerFound(LanServer server);
        void onServerLost(String key);
        void onDiscoveryError(String reason);
    }

    private final Context appContext;
    private final NsdManager nsd;
    private final WifiManager wifi;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, LanServer> resolved = new HashMap<>();
    private Listener listener;
    private NsdManager.RegistrationListener registrationListener;
    private NsdManager.DiscoveryListener discoveryListener;
    private WifiManager.MulticastLock multicastLock;
    private boolean probeInFlight;
    private long lastProbeAtMs;

    public LanDiscoveryManager(Context context) {
        appContext = context.getApplicationContext();
        nsd = (NsdManager) appContext.getSystemService(Context.NSD_SERVICE);
        wifi = (WifiManager) appContext.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    }

    /** Advertise only while the local native TCP game server is actually listening. */
    public void advertiseIfLocalServerAvailable(ExecutorService executor) {
        if (executor == null) return;
        synchronized (this) {
            long now = SystemClock.elapsedRealtime();
            if (probeInFlight || now - lastProbeAtMs < 5000L) return;
            probeInFlight = true;
            lastProbeAtMs = now;
        }
        executor.execute(() -> {
            boolean available = false;
            try (Socket socket = new Socket()) {
                socket.connect(new InetSocketAddress("127.0.0.1", NATIVE_PORT), 550);
                available = true;
            } catch (Exception ignored) { }
            final boolean serverReady = available;
            main.post(() -> {
                synchronized (LanDiscoveryManager.this) { probeInFlight = false; }
                if (serverReady) startAdvertising();
                else stopAdvertising();
            });
        });
    }

    private void startAdvertising() {
        if (nsd == null) return;
        synchronized (this) {
            if (registrationListener != null) return;
            NsdServiceInfo info = new NsdServiceInfo();
            String model = Build.MODEL == null ? "Android" : Build.MODEL.replaceAll("[^A-Za-z0-9_-]", "");
            if (model.length() > 24) model = model.substring(0, 24);
            info.setServiceName("Robad-" + model);
            info.setServiceType(SERVICE_TYPE);
            info.setPort(NATIVE_PORT);
            NsdManager.RegistrationListener created = new NsdManager.RegistrationListener() {
                @Override public void onRegistrationFailed(NsdServiceInfo serviceInfo, int errorCode) {
                    Log.w(TAG, "No se pudo anunciar el servidor Wi-Fi: " + errorCode);
                    synchronized (LanDiscoveryManager.this) { registrationListener = null; }
                }
                @Override public void onServiceRegistered(NsdServiceInfo serviceInfo) {
                    Log.i(TAG, "Servidor Robad anunciado en la red local.");
                }
                @Override public void onServiceUnregistered(NsdServiceInfo serviceInfo) {
                    Log.i(TAG, "Anuncio del servidor Robad detenido.");
                }
                @Override public void onUnregistrationFailed(NsdServiceInfo serviceInfo, int errorCode) {
                    Log.w(TAG, "No se pudo retirar el anuncio LAN: " + errorCode);
                }
            };
            registrationListener = created;
            try { nsd.registerService(info, NsdManager.PROTOCOL_DNS_SD, created); }
            catch (RuntimeException error) {
                registrationListener = null;
                Log.w(TAG, "Error al registrar DNS-SD", error);
            }
        }
    }

    private void stopAdvertising() {
        if (nsd == null) return;
        NsdManager.RegistrationListener old;
        synchronized (this) {
            old = registrationListener;
            registrationListener = null;
        }
        if (old != null) {
            try { nsd.unregisterService(old); }
            catch (RuntimeException error) { Log.w(TAG, "No se pudo cancelar el anuncio DNS-SD", error); }
        }
    }

    public void startDiscovery(Listener callback) {
        if (nsd == null) {
            if (callback != null) callback.onDiscoveryError("El descubrimiento Wi-Fi no está disponible en este dispositivo.");
            return;
        }
        stopDiscovery();
        synchronized (this) {
            listener = callback;
            resolved.clear();
            try {
                if (wifi != null) {
                    multicastLock = wifi.createMulticastLock("robad-lan-discovery");
                    multicastLock.setReferenceCounted(false);
                    multicastLock.acquire();
                }
            } catch (RuntimeException error) {
                Log.w(TAG, "No se pudo adquirir el bloqueo multicast", error);
            }
            discoveryListener = new NsdManager.DiscoveryListener() {
                @Override public void onDiscoveryStarted(String serviceType) {
                    Log.d(TAG, "Búsqueda LAN iniciada.");
                }
                @Override public void onServiceFound(NsdServiceInfo serviceInfo) {
                    if (serviceInfo == null || !SERVICE_TYPE.equals(serviceInfo.getServiceType())) return;
                    try {
                        nsd.resolveService(serviceInfo, new NsdManager.ResolveListener() {
                            @Override public void onResolveFailed(NsdServiceInfo failed, int errorCode) {
                                Log.d(TAG, "No se pudo resolver un servidor Robad: " + errorCode);
                            }
                            @Override public void onServiceResolved(NsdServiceInfo found) {
                                InetAddress address = found.getHost();
                                if (!(address instanceof Inet4Address) || address.isLoopbackAddress()
                                        || !address.isSiteLocalAddress()) return;
                                int port = found.getPort();
                                if (port < 1 || port > 65535) return;
                                LanServer server = new LanServer(found.getServiceName(),
                                        address.getHostAddress(), port);
                                Listener current;
                                synchronized (LanDiscoveryManager.this) {
                                    if (resolved.containsKey(server.key)) return;
                                    resolved.put(server.key, server);
                                    current = listener;
                                }
                                if (current != null) main.post(() -> current.onServerFound(server));
                            }
                        });
                    } catch (RuntimeException error) {
                        Log.w(TAG, "Error resolviendo el servidor LAN", error);
                    }
                }
                @Override public void onServiceLost(NsdServiceInfo serviceInfo) {
                    if (serviceInfo == null) return;
                    Listener current;
                    String key = null;
                    synchronized (LanDiscoveryManager.this) {
                        for (Map.Entry<String, LanServer> entry : resolved.entrySet()) {
                            if (entry.getValue().name.equals(serviceInfo.getServiceName())) {
                                key = entry.getKey();
                                break;
                            }
                        }
                        if (key != null) resolved.remove(key);
                        current = listener;
                    }
                    if (key != null && current != null) {
                        final String lostKey = key;
                        main.post(() -> current.onServerLost(lostKey));
                    }
                }
                @Override public void onDiscoveryStopped(String serviceType) { }
                @Override public void onStartDiscoveryFailed(String serviceType, int errorCode) {
                    Listener current;
                    synchronized (LanDiscoveryManager.this) { current = listener; }
                    if (current != null) main.post(() -> current.onDiscoveryError("No se pudo iniciar la búsqueda (" + errorCode + ")."));
                    stopDiscovery();
                }
                @Override public void onStopDiscoveryFailed(String serviceType, int errorCode) {
                    Log.w(TAG, "No se pudo detener el escaneo DNS-SD: " + errorCode);
                }
            };
            try { nsd.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discoveryListener); }
            catch (RuntimeException error) {
                discoveryListener = null;
                releaseMulticastLock();
                Listener current = listener;
                if (current != null) main.post(() -> current.onDiscoveryError("No se pudo buscar en la red Wi-Fi."));
            }
        }
    }

    public void stopDiscovery() {
        NsdManager.DiscoveryListener old;
        synchronized (this) {
            old = discoveryListener;
            discoveryListener = null;
            listener = null;
            resolved.clear();
        }
        if (nsd != null && old != null) {
            try { nsd.stopServiceDiscovery(old); }
            catch (RuntimeException error) { Log.d(TAG, "El escaneo LAN ya estaba detenido.", error); }
        }
        releaseMulticastLock();
    }

    private synchronized void releaseMulticastLock() {
        if (multicastLock != null) {
            try { if (multicastLock.isHeld()) multicastLock.release(); }
            catch (RuntimeException ignored) { }
            multicastLock = null;
        }
    }

    public void stop() {
        stopDiscovery();
        stopAdvertising();
    }
}
