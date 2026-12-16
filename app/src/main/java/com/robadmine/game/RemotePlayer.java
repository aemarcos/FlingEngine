package com.robadmine.game;

public final class RemotePlayer {
    public final String name;
    public volatile float x,y,z,yaw;
    public volatile float walkAmount,walkPhase;

    public RemotePlayer(String name,float x,float y,float z){
        this.name=name;this.x=x;this.y=y;this.z=z;
    }

    public void updatePosition(float nextX,float nextY,float nextZ,float nextYaw){
        float dx=nextX-x,dz=nextZ-z;
        float distance=(float)Math.sqrt(dx*dx+dz*dz);
        walkAmount=distance>.008f?Math.min(1f,walkAmount+.22f):Math.max(0f,walkAmount-.16f);
        if(distance>.008f)walkPhase+=.38f;
        x=nextX;y=nextY;z=nextZ;yaw=nextYaw;
    }
}
