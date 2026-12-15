package com.robadmine.game;

public final class PlayerState {
    public volatile float x = 0f, y = 1f, z = 5f, vy = 0f;
    public volatile boolean grounded = true;
    public volatile boolean forward, back, left, right;
}
