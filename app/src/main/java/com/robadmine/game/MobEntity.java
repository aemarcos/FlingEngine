package com.robadmine.game;

import java.util.Random;

/** Lightweight, animated creature state for RobadMine's voxel world. */
public final class MobEntity {
    public static final int PIG=0, COW=1, SHEEP=2, CHICKEN=3, VILLAGER=4, HORSE=5;
    public final String id;
    public final int type;
    public final String displayName;
    public final String profession;
    public final float homeX,homeZ;
    public volatile float x,y,z,yaw;
    public volatile float walkAmount,walkPhase;
    public volatile float idlePhase;
    public volatile boolean walking;
    public volatile boolean networkControlled;
    private final Random random;
    private float targetX,targetZ;
    private float waitSeconds;

    public MobEntity(String id,int type,String displayName,String profession,
                     float x,float y,float z,long seed) {
        this.id=id;this.type=type;this.displayName=displayName;this.profession=profession;
        this.x=x;this.y=y;this.z=z;this.homeX=x;this.homeZ=z;
        this.random=new Random(seed);
        this.targetX=x;this.targetZ=z;
        this.waitSeconds=random.nextFloat()*4f;
        this.yaw=random.nextFloat()*(float)(Math.PI*2);
    }

    public void applyNetworkState(float x,float y,float z,float yaw,float amount,float phase){
        this.x=x;this.y=y;this.z=z;this.yaw=yaw;
        this.walkAmount=amount;this.walkPhase=phase;
        this.walking=amount>.08f;this.networkControlled=true;
    }

    public void tick(GameWorld world,float dt) {
        dt=Math.max(0f,Math.min(.06f,dt));
        idlePhase+=dt;
        if(networkControlled)return;
        if(waitSeconds>0){
            waitSeconds-=dt;
            walkAmount=Math.max(0f,walkAmount-dt*3f);
            walking=false;
            return;
        }
        float dx=targetX-x,dz=targetZ-z;
        float distance=(float)Math.sqrt(dx*dx+dz*dz);
        if(distance<.38f){
            chooseTarget(world);
            walkAmount=0f;walking=false;
            return;
        }
        float speed=type==VILLAGER?.72f:(type==HORSE?1.35f:.56f);
        float step=Math.min(distance,speed*dt);
        float nx=x+dx/distance*step,nz=z+dz/distance*step;
        float oldFloor=world.groundHeight(x,z),newFloor=world.groundHeight(nx,nz);
        int block=world.getBlock((int)Math.floor(nx),(int)Math.floor(newFloor)-1,(int)Math.floor(nz));
        if(block==GameWorld.WATER || Math.abs(newFloor-oldFloor)>1.1f || world.collidesAt(nx,newFloor,nz)){
            chooseTarget(world);
            return;
        }
        x=nx;z=nz;y=newFloor;
        yaw=(float)Math.atan2(dx,dz);
        walkPhase+=dt*(type==HORSE?11f:8.2f);
        walkAmount=Math.min(1f,walkAmount+dt*4f);
        walking=true;
    }

    private void chooseTarget(GameWorld world){
        float radius=type==VILLAGER?7.5f:(type==HORSE?17f:22f);
        for(int attempt=0;attempt<8;attempt++){
            float angle=random.nextFloat()*(float)(Math.PI*2);
            float distance=1.5f+random.nextFloat()*radius;
            float tx=homeX+(float)Math.sin(angle)*distance;
            float tz=homeZ+(float)Math.cos(angle)*distance;
            if(Math.abs(tx)>29||Math.abs(tz)>29)continue;
            float floor=world.groundHeight(tx,tz);
            int block=world.getBlock((int)Math.floor(tx),(int)Math.floor(floor)-1,(int)Math.floor(tz));
            if(block>=0&&block!=GameWorld.WATER){
                targetX=tx;targetZ=tz;
                waitSeconds=.25f+random.nextFloat()*2.8f;
                return;
            }
        }
        waitSeconds=1f+random.nextFloat()*2f;
    }
}
