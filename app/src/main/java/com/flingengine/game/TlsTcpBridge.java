package com.flingengine.game;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.Set;
import java.util.Collections;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/** Relays the native game TCP stream through certificate-verified TLS for public hosts. */
public final class TlsTcpBridge implements Closeable {
    private final String remoteHost;
    private final int remotePort;
    private final ServerSocket listener;
    private final ExecutorService workers = Executors.newFixedThreadPool(2, r -> {
        Thread thread = new Thread(r, "Robad-TLS-Relay");
        thread.setDaemon(true);
        return thread;
    });
    private final Set<Socket> activeSockets = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private volatile boolean closed;

    public TlsTcpBridge(String remoteHost, int remotePort) throws IOException {
        if (!NetBridge.requiresTls(remoteHost)) throw new IllegalArgumentException("TLS relay only accepts public hosts.");
        if (remotePort < 1 || remotePort > 65535) throw new IllegalArgumentException("Invalid remote port.");
        this.remoteHost = remoteHost.trim();
        this.remotePort = remotePort;
        listener = new ServerSocket();
        listener.setReuseAddress(true);
        listener.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 4);
    }

    public int start() {
        Thread acceptor = new Thread(this::acceptLoop, "Robad-TLS-Acceptor");
        acceptor.setDaemon(true);
        acceptor.start();
        return listener.getLocalPort();
    }

    private void acceptLoop() {
        while (!closed) {
            try {
                Socket local = listener.accept();
                local.setTcpNoDelay(true);
                activeSockets.add(local);
                workers.execute(() -> relay(local));
            } catch (IOException error) {
                if (!closed) close();
                return;
            }
        }
    }

    private void relay(Socket local) {
        SSLSocket remote = null;
        Socket raw = new Socket();
        try {
            activeSockets.add(raw);
            raw.connect(new InetSocketAddress(remoteHost, remotePort), 10000);
            remote = (SSLSocket) ((SSLSocketFactory) SSLSocketFactory.getDefault())
                    .createSocket(raw, remoteHost, remotePort, true);
            activeSockets.remove(raw);
            activeSockets.add(remote);
            SSLParameters parameters = remote.getSSLParameters();
            parameters.setEndpointIdentificationAlgorithm("HTTPS");
            remote.setSSLParameters(parameters);
            remote.setTcpNoDelay(true);
            remote.setKeepAlive(true);
            remote.setSoTimeout(10000);
            remote.startHandshake();
            remote.setSoTimeout(0);

            final SSLSocket secure = remote;
            Thread upstream = new Thread(() -> copy(local, secure), "Robad-TLS-Upstream");
            Thread downstream = new Thread(() -> copy(secure, local), "Robad-TLS-Downstream");
            upstream.setDaemon(true);
            downstream.setDaemon(true);
            upstream.start();
            downstream.start();
            upstream.join();
        } catch (IOException ignored) {
            // A normal disconnect happens when a player leaves or loses coverage.
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } finally {
            activeSockets.remove(local);
            activeSockets.remove(raw);
            activeSockets.remove(remote);
            closeQuietly(local);
            closeQuietly(raw);
            closeQuietly(remote);
        }
    }

    private static void copy(Socket source, Socket destination) {
        try {
            InputStream input = source.getInputStream();
            OutputStream output = destination.getOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = input.read(buffer)) != -1) {
                output.write(buffer, 0, read);
                output.flush();
            }
        } catch (IOException ignored) {
            // Either direction closing ends the relay.
        } finally {
            closeQuietly(source);
            closeQuietly(destination);
        }
    }

    private static void closeQuietly(Socket socket) {
        if (socket == null) return;
        try { socket.close(); } catch (IOException ignored) { }
    }

    @Override public void close() {
        closed = true;
        try { listener.close(); } catch (IOException ignored) { }
        for (Socket socket : activeSockets) closeQuietly(socket);
        activeSockets.clear();
        workers.shutdownNow();
    }
}