package com.robadmine.game;

public final class PlayerState {
    public volatile float x=.5f,y=1f,z=.5f;
    public volatile float velocityY=0f;
    public volatile float cameraYaw=0f,cameraPitch=.18f;
    public volatile float bodyYaw=0f;
    /** Joystick axes: -1..1, forward is positive Y. */
    public volatile float moveX=0f,moveY=0f;
    public volatile float walkAmount=0f,walkPhase=0f,idlePhase=0f,bodyBob=0f;
    public volatile boolean grounded=true,sprint=false;
    public volatile boolean targetBlockValid=false;
    public volatile int targetBlockX,targetBlockY,targetBlockZ;
}
