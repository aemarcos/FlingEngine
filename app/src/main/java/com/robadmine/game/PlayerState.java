package com.robadmine.game;

public final class PlayerState {
    public volatile float x = 0f, y = 1f, z = 0f;
    public volatile float velocityY = 0f;
    public volatile float cameraYaw = 0f;
    public volatile float cameraPitch = 0.18f;
    public volatile float bodyYaw = 0f;
    public volatile float walkAmount = 0f;
    public volatile boolean grounded = true;
    public volatile boolean forward, back, left, right;
    public volatile boolean sprint;
}
