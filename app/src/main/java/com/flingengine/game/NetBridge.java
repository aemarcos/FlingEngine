package com.flingengine.game;

/** Java-side declarations for the native methods implemented in network/JNIBridge.cpp. */
public class NetBridge {
    static {
        System.loadLibrary("flingengine");
    }

    public native boolean nativeConnect(String host, int port);
    public native boolean nativeIsConnected();
    public native void nativeRegister(String user, String pass);
    public native void nativeLogin(String user, String pass);
    public native void nativeRequestGameList();
    /** Returns "type|payload" for the oldest pending server message, or null if none yet. */
    public native String nativePollEvent();
    public native void nativeDisconnect();
}
