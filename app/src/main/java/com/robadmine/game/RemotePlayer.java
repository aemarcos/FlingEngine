package com.robadmine.game;

public final class RemotePlayer {
    public final String name;
    public volatile float x, y, z;
    public RemotePlayer(String name, float x, float y, float z) {
        this.name = name; this.x = x; this.y = y; this.z = z;
    }
}
