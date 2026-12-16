package com.robadmine.game;

import android.content.Context;
import android.graphics.*;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import android.opengl.GLUtils;
import android.opengl.Matrix;
import java.nio.*;
import java.util.*;
import java.util.function.Supplier;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

public final class WorldRenderer implements GLSurfaceView.Renderer {
    private final Context context;
    private final GameWorld world;
    private final PlayerState player;
    private final Supplier<Map<String,RemotePlayer>> remotes;
    private int program,atlas,aPosition,aUv,aShade,uMvp,uTexture,uTextured,uColor;
    private FloatBuffer worldMesh;
    private int worldVertices,meshRevision=-1;
    private final float[] projection=new float[16],view=new float[16],vp=new float[16];

    public WorldRenderer(Context c,GameWorld w,PlayerState p,Supplier<Map<String,RemotePlayer>> r){
        context=c.getApplicationContext();world=w;player=p;remotes=r;
    }

    @Override public void onSurfaceCreated(GL10 gl,EGLConfig config){
        GLES20.glClearColor(.53f,.78f,.91f,1f);
        GLES20.glEnable(GLES20.GL_DEPTH_TEST);
        GLES20.glEnable(GLES20.GL_CULL_FACE);
        GLES20.glCullFace(GLES20.GL_BACK);
        GLES20.glEnable(GLES20.GL_BLEND);
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA,GLES20.GL_ONE_MINUS_SRC_ALPHA);
        program=link(VERTEX_SHADER,FRAGMENT_SHADER);
        aPosition=GLES20.glGetAttribLocation(program,"aPosition");
        aUv=GLES20.glGetAttribLocation(program,"aUv");
        aShade=GLES20.glGetAttribLocation(program,"aShade");
        uMvp=GLES20.glGetUniformLocation(program,"uMvp");
        uTexture=GLES20.glGetUniformLocation(program,"uTexture");
        uTextured=GLES20.glGetUniformLocation(program,"uTextured");
        uColor=GLES20.glGetUniformLocation(program,"uColor");
        buildTextureAtlas();
        rebuildWorld();
    }

    @Override public void onSurfaceChanged(GL10 gl,int width,int height){
        GLES20.glViewport(0,0,width,height);
        Matrix.perspectiveM(projection,0,64f,(float)width/Math.max(1,height),.12f,150f);
    }

    @Override public void onDrawFrame(GL10 gl){
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT|GLES20.GL_DEPTH_BUFFER_BIT);
        if(meshRevision!=world.getRevision())rebuildWorld();

        float yaw=player.cameraYaw,pitch=Math.max(-.62f,Math.min(1.0f,player.cameraPitch));
        float cp=(float)Math.cos(pitch);
        float dx=(float)Math.sin(yaw)*cp,dy=(float)Math.sin(pitch),dz=(float)Math.cos(yaw)*cp;
        float tx=player.x,ty=player.y+1.25f,tz=player.z;
        float distance=7.2f;
        float cx=tx-dx*distance,cy=ty-dy*distance+1.35f,cz=tz-dz*distance;
        Matrix.setLookAtM(view,0,cx,cy,cz,tx,ty,tz,0,1,0);
        Matrix.multiplyMM(vp,0,projection,0,view,0);

        GLES20.glUseProgram(program);
        GLES20.glUniformMatrix4fv(uMvp,1,false,vp,0);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,atlas);
        GLES20.glUniform1i(uTexture,0);

        GLES20.glUniform1f(uTextured,1f);
        GLES20.glUniform4f(uColor,1,1,1,1);
        if(worldMesh!=null&&worldVertices>0){
            bind(worldMesh);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLES,0,worldVertices);
        }

        GLES20.glUniform1f(uTextured,0f);
        drawSunAndClouds();
        drawShadow(player.x,player.y,player.z,.42f,.30f);
        drawAvatar(player.x,player.y,player.z,player.bodyYaw,player.walkAmount,player.sprint,
                player.walkPhase,player.bodyBob);

        Map<String,RemotePlayer> others=remotes.get();
        if(others!=null)for(RemotePlayer p:others.values()){
            if(distanceSquared(p.x,p.z,player.x,player.z)<28f*28f){
                drawShadow(p.x,p.y,p.z,.42f,.30f);
                drawAvatar(p.x,p.y,p.z,p.yaw,p.walkAmount,false,p.walkPhase,0f);
            }
        }

        long clock=System.currentTimeMillis();
        for(MobEntity entity:world.getEntities()){
            if(distanceSquared(entity.x,entity.z,player.x,player.z)>28f*28f)continue;
            drawMob(entity,clock);
        }
        if(player.targetBlockValid){
            drawBlockOutline(player.targetBlockX,player.targetBlockY,player.targetBlockZ);
        }
    }

    private float distanceSquared(float x,float z,float px,float pz){
        float dx=x-px,dz=z-pz;return dx*dx+dz*dz;
    }

    private void drawSunAndClouds(){
        float x=player.x,z=player.z;
        part(x+18,0,z-22,0,0,19,0,2.0f,2.0f,.25f,0,0,0f,1f,.91f,.49f);
        for(int i=0;i<4;i++){
            float cx=x-17+i*11f,cz=z-23+(i%2)*8f;
            float y=15+(i%2)*2f;
            part(cx,y,cz,0,0,0,0,4.2f,.65f,1.8f,0,0,0f,.91f,.96f,.98f);
            part(cx-1.05f,y+.23f,cz,0,0,0,0,1.8f,.85f,1.6f,0,0,0f,.96f,.98f,1f);
            part(cx+1.1f,y+.12f,cz+.1f,0,0,0,0,1.8f,.8f,1.5f,0,0,0f,.94f,.97f,.99f);
        }
    }

    private void drawShadow(float x,float y,float z,float rx,float rz){
        final int segments=14;
        float[] data=new float[(segments+2)*6];
        int k=0;
        data[k++]=x;data[k++]=y+.028f;data[k++]=z;data[k++]=.5f;data[k++]=.5f;data[k++]=1f;
        for(int i=0;i<=segments;i++){
            double a=Math.PI*2*i/segments;
            data[k++]=x+(float)Math.cos(a)*rx;
            data[k++]=y+.028f;
            data[k++]=z+(float)Math.sin(a)*rz;
            data[k++]=.5f+(float)Math.cos(a)*.5f;
            data[k++]=.5f+(float)Math.sin(a)*.5f;
            data[k++]=1f;
        }
        GLES20.glDepthMask(false);
        GLES20.glUniform1f(uTextured,0f);
        GLES20.glUniform4f(uColor,.025f,.035f,.045f,.24f);
        FloatBuffer buffer=toBuffer(data);bind(buffer);
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_FAN,0,segments+2);
        GLES20.glDepthMask(true);
    }

    private void drawAvatar(float x,float y,float z,float yaw,float walk,boolean running,float phase,float bob){
        float amount=Math.max(0f,Math.min(1f,walk));
        float amplitude=(running?.92f:.68f)*amount;
        float swing=(float)Math.sin(phase)*amplitude;
        float opposite=-swing;
        float bodySway=(float)Math.sin(phase)*.035f*amount;
        float headNod=(float)Math.sin(phase*2f)*.018f*amount;
        float rootY=y+bob;

        // The whole rig follows a continuous gait phase driven by actual movement.
        // Legs lift slightly at the front of each stride instead of sliding rigidly.
        float leftLift=Math.max(0f,(float)Math.sin(phase))*.10f*amount;
        float rightLift=Math.max(0f,(float)Math.sin(phase+(float)Math.PI))*.10f*amount;
        part(x,rootY,z,yaw,0f,2.18f,0f,.68f,.68f,.68f,0f,0f,headNod,.62f,.76f,.98f);
        part(x,rootY,z,yaw,bodySway,1.38f,0f,.86f,.96f,.50f,0f,0f,bodySway,.99f,.65f,.025f);
        // Opposing arm swing gives the walk cycle a readable full-body rhythm.
        part(x,rootY,z,yaw,-.58f,1.36f,0f,.34f,.92f,.42f,-.56f,1.78f,swing,.62f,.76f,.97f);
        part(x,rootY,z,yaw,.58f,1.36f,0f,.34f,.92f,.42f,.56f,1.78f,opposite,.62f,.76f,.97f);
        part(x,rootY+leftLift,z,yaw,-.23f,.47f,0f,.40f,.90f,.45f,-.23f,.90f,swing,.39f,.55f,.81f);
        part(x,rootY+rightLift,z,yaw,.23f,.47f,0f,.40f,.90f,.45f,.23f,.90f,opposite,.39f,.55f,.81f);
    }

    private void drawBlockOutline(int x,int y,int z){
        float e=.006f,x0=x-e,x1=x+1f+e,y0=y-e,y1=y+1f+e,z0=z-e,z1=z+1f+e;
        float[][] corners={
            {x0,y0,z0},{x1,y0,z0},{x1,y0,z1},{x0,y0,z1},
            {x0,y1,z0},{x1,y1,z0},{x1,y1,z1},{x0,y1,z1}
        };
        int[][] edges={{0,1},{1,2},{2,3},{3,0},{4,5},{5,6},{6,7},{7,4},{0,4},{1,5},{2,6},{3,7}};
        float[] data=new float[edges.length*2*6];int k=0;
        for(int[] edge:edges)for(int index:edge){
            float[] p=corners[index];
            data[k++]=p[0];data[k++]=p[1];data[k++]=p[2];
            data[k++]=0f;data[k++]=0f;data[k++]=1f;
        }
        GLES20.glUniform1f(uTextured,0f);
        GLES20.glUniform4f(uColor,1f,.72f,.08f,1f);
        GLES20.glLineWidth(3f);
        FloatBuffer buffer=toBuffer(data);bind(buffer);
        GLES20.glDrawArrays(GLES20.GL_LINES,0,edges.length*2);
        GLES20.glLineWidth(1f);
    }

    private void drawMob(MobEntity m,long clock){
        float phase=m.walkPhase;
        float swing=(float)Math.sin(phase)*.48f*m.walkAmount;
        float idle=(float)Math.sin(m.idlePhase*2.1f)*.025f;
        float x=m.x,y=m.y,z=m.z,yaw=m.yaw;
        float legA=swing,legB=-swing;
        switch(m.type){
            case MobEntity.PIG: drawPig(x,y,z,yaw,legA,legB,idle);break;
            case MobEntity.COW: drawCow(x,y,z,yaw,legA,legB,idle);break;
            case MobEntity.SHEEP: drawSheep(x,y,z,yaw,legA,legB,idle);break;
            case MobEntity.CHICKEN: drawChicken(x,y,z,yaw,legA,legB,idle);break;
            case MobEntity.VILLAGER: drawVillager(m,x,y,z,yaw,legA,legB,idle);break;
            case MobEntity.HORSE: drawHorse(x,y,z,yaw,legA,legB,idle);break;
        }
    }

    private void drawPig(float x,float y,float z,float yaw,float a,float b,float idle){
        drawShadow(x,y,z,.43f,.31f);
        part(x,y,z,yaw,0,.78f,0,1.05f,.68f,.68f,0,0,0,.91f,.54f,.60f);
        part(x,y,z,yaw,0,1.04f,.43f,.52f,.52f,.48f,0,.10f,idle,.95f,.61f,.66f);
        part(x,y,z,yaw,0,.89f,.70f,.30f,.22f,.20f,0,0,0,.70f,.34f,.40f);
        part(x,y,z,yaw,-.19f,1.35f,.39f,.13f,.20f,.12f,0,0,0,.88f,.48f,.55f);
        part(x,y,z,yaw,.19f,1.35f,.39f,.13f,.20f,.12f,0,0,0,.88f,.48f,.55f);
        legs4(x,y,z,yaw,.25f,.18f,.23f,.16f,.54f,a,b,.73f,.39f,.43f);
    }

    private void drawCow(float x,float y,float z,float yaw,float a,float b,float idle){
        drawShadow(x,y,z,.61f,.40f);
        part(x,y,z,yaw,0,.90f,0,1.32f,.88f,.78f,0,0,0,.81f,.73f,.65f);
        // Irregular hide patches, kept as separate dark voxel plates.
        part(x,y,z,yaw,-.34f,1.18f,.34f,.25f,.24f,.10f,0,0,0,.23f,.20f,.18f);
        part(x,y,z,yaw,.31f,.78f,-.30f,.31f,.25f,.12f,0,0,0,.28f,.22f,.19f);
        part(x,y,z,yaw,0,1.12f,.57f,.56f,.59f,.48f,0,.12f,idle,.82f,.74f,.66f);
        part(x,y,z,yaw,0,.91f,.88f,.33f,.25f,.19f,0,0,0,.56f,.37f,.31f);
        part(x,y,z,yaw,-.22f,1.49f,.52f,.10f,.27f,.11f,0,0,0,.89f,.85f,.76f);
        part(x,y,z,yaw,.22f,1.49f,.52f,.10f,.27f,.11f,0,0,0,.89f,.85f,.76f);
        part(x,y,z,yaw,0,.50f,-.06f,.42f,.32f,.38f,0,0,0,.75f,.46f,.43f);
        legs4(x,y,z,yaw,.31f,.25f,.29f,.18f,.66f,a,b,.70f,.64f,.56f);
    }

    private void drawSheep(float x,float y,float z,float yaw,float a,float b,float idle){
        drawShadow(x,y,z,.50f,.34f);
        part(x,y,z,yaw,0,.95f,0,1.18f,.96f,.78f,0,0,0,.91f,.89f,.80f);
        part(x,y,z,yaw,-.31f,1.27f,.17f,.45f,.44f,.46f,0,0,0,.97f,.95f,.87f);
        part(x,y,z,yaw,.28f,1.28f,-.12f,.48f,.46f,.48f,0,0,0,.96f,.94f,.85f);
        part(x,y,z,yaw,0,1.20f,.52f,.49f,.55f,.40f,0,.10f,idle,.83f,.76f,.69f);
        part(x,y,z,yaw,0,1.00f,.77f,.27f,.20f,.12f,0,0,0,.54f,.38f,.37f);
        legs4(x,y,z,yaw,.30f,.23f,.30f,.16f,.58f,a,b,.47f,.39f,.38f);
    }

    private void drawChicken(float x,float y,float z,float yaw,float a,float b,float idle){
        drawShadow(x,y,z,.30f,.22f);
        part(x,y,z,yaw,0,.69f,0,.62f,.60f,.55f,0,0,0,.94f,.93f,.86f);
        part(x,y,z,yaw,0,1.10f,.23f,.42f,.42f,.39f,0,.08f,idle,.98f,.97f,.90f);
        part(x,y,z,yaw,0,1.01f,.48f,.22f,.12f,.22f,0,0,0,.96f,.69f,.16f);
        part(x,y,z,yaw,0,.83f,.48f,.11f,.17f,.09f,0,0,0,.78f,.14f,.16f);
        part(x,y,z,yaw,-.25f,.72f,0,.19f,.34f,.44f,0,.8f,a*.5f,.90f,.89f,.82f);
        part(x,y,z,yaw,.25f,.72f,0,.19f,.34f,.44f,0,.8f,b*.5f,.90f,.89f,.82f);
        legs4(x,y,z,yaw,.10f,.13f,.16f,.08f,.36f,a,b,.91f,.61f,.13f);
    }

    private void drawVillager(MobEntity m,float x,float y,float z,float yaw,float a,float b,float idle){
        drawShadow(x,y,z,.37f,.28f);
        // Profession tint is a readable visual role marker.
        float rr=.47f,gg=.37f,bb=.27f;
        if(m.profession.contains("Granjero")){rr=.35f;gg=.56f;bb=.27f;}
        else if(m.profession.contains("Bibliotecario")){rr=.43f;gg=.39f;bb=.66f;}
        else if(m.profession.contains("Herrero")||m.profession.contains("Armero")){rr=.40f;gg=.43f;bb=.47f;}
        else if(m.profession.contains("Cartógrafo")){rr=.65f;gg=.50f;bb=.23f;}
        part(x,y,z,yaw,0,1.04f,0,.72f,1.05f,.46f,0,0,0,rr,gg,bb);
        part(x,y,z,yaw,0,1.94f,.03f,.62f,.64f,.58f,0,.1f,idle,.73f,.54f,.39f);
        part(x,y,z,yaw,0,1.73f,.34f,.16f,.38f,.20f,0,0,0,.71f,.48f,.34f);
        // Eyes and thick eyebrows face toward the front (+Z).
        part(x,y,z,yaw,-.14f,2.05f,.33f,.07f,.07f,.03f,0,0,0,.12f,.10f,.09f);
        part(x,y,z,yaw,.14f,2.05f,.33f,.07f,.07f,.03f,0,0,0,.12f,.10f,.09f);
        part(x,y,z,yaw,0,2.12f,.34f,.35f,.06f,.05f,0,0,0,.34f,.23f,.18f);
        // Crossed arms idle; they swing away from the body while walking.
        if(m.walkAmount<.08f){
            part(x,y,z,yaw,-.35f,1.35f,.23f,.20f,.62f,.20f,-.35f,1.57f,.22f,.68f,.49f,.36f);
            part(x,y,z,yaw,.35f,1.35f,.23f,.20f,.62f,.20f,.35f,1.57f,-.22f,.68f,.49f,.36f);
        }else{
            part(x,y,z,yaw,-.48f,1.33f,0,.22f,.68f,.22f,-.48f,1.63f,a,.69f,.50f,.37f);
            part(x,y,z,yaw,.48f,1.33f,0,.22f,.68f,.22f,.48f,1.63f,b,.69f,.50f,.37f);
        }
        part(x,y,z,yaw,-.19f,.42f,0,.24f,.80f,.29f,-.19f,.78f,a,.33f,.28f,.24f);
        part(x,y,z,yaw,.19f,.42f,0,.24f,.80f,.29f,.19f,.78f,b,.33f,.28f,.24f);
        if(m.profession.contains("Granjero")){
            part(x,y,z,yaw,0,2.34f,0,.68f,.16f,.62f,0,0,0,.49f,.32f,.15f);
            part(x,y,z,yaw,0,2.46f,0,.48f,.17f,.46f,0,0,0,.56f,.38f,.18f);
        }
    }

    private void drawHorse(float x,float y,float z,float yaw,float a,float b,float idle){
        drawShadow(x,y,z,.67f,.35f);
        part(x,y,z,yaw,0,1.10f,0,1.32f,.98f,.60f,0,0,0,.48f,.30f,.19f);
        part(x,y,z,yaw,0,1.65f,.39f,.46f,.95f,.44f,0,.3f,-.25f,.44f,.26f,.16f);
        part(x,y,z,yaw,0,2.05f,.66f,.48f,.52f,.48f,0,.12f,idle,.47f,.29f,.18f);
        part(x,y,z,yaw,0,1.91f,.90f,.32f,.24f,.24f,0,0,0,.31f,.18f,.13f);
        part(x,y,z,yaw,-.17f,2.38f,.63f,.10f,.24f,.09f,0,0,0,.22f,.14f,.10f);
        part(x,y,z,yaw,.17f,2.38f,.63f,.10f,.24f,.09f,0,0,0,.22f,.14f,.10f);
        part(x,y,z,yaw,0,1.91f,.37f,.28f,.72f,.17f,0,0,0,.19f,.12f,.08f);
        legs4(x,y,z,yaw,.34f,.27f,.22f,.15f,.86f,a,b,.34f,.22f,.15f);
    }

    private void legs4(float x,float y,float z,float yaw,float lx,float lz,float pz,
                       float width,float height,float a,float b,float r,float g,float blue){
        part(x,y,z,yaw,-lx,.40f,pz,width,height,width*.9f,0,.8f,a,r,g,blue);
        part(x,y,z,yaw,lx,.40f,pz,width,height,width*.9f,0,.8f,b,r,g,blue);
        part(x,y,z,yaw,-lx,.40f,-pz,width,height,width*.9f,0,.8f,b,r,g,blue);
        part(x,y,z,yaw,lx,.40f,-pz,width,height,width*.9f,0,.8f,a,r,g,blue);
    }

    private void part(float ox,float oy,float oz,float yaw,
                      float px,float py,float pz,float sx,float sy,float sz,
                      float pivotX,float pivotY,float r,float g,float b){
        part(ox,oy,oz,yaw,px,py,pz,sx,sy,sz,pivotX,pivotY,0f,r,g,b);
    }

    private void part(float ox,float oy,float oz,float yaw,
                      float px,float py,float pz,float sx,float sy,float sz,
                      float pivotX,float pivotY,float rotX,float r,float g,float b){
        float x0=px-sx/2,x1=px+sx/2,y0=py-sy/2,y1=py+sy/2,z0=pz-sz/2,z1=pz+sz/2;
        float[][][] faces={
            {{x0,y0,z1},{x1,y0,z1},{x1,y1,z1},{x0,y1,z1}},
            {{x1,y0,z0},{x0,y0,z0},{x0,y1,z0},{x1,y1,z0}},
            {{x1,y0,z1},{x1,y0,z0},{x1,y1,z0},{x1,y1,z1}},
            {{x0,y0,z0},{x0,y0,z1},{x0,y1,z1},{x0,y1,z0}},
            {{x0,y1,z1},{x1,y1,z1},{x1,y1,z0},{x0,y1,z0}},
            {{x0,y0,z0},{x1,y0,z0},{x1,y0,z1},{x0,y0,z1}}
        };
        float[] shades={.78f,.78f,.82f,.82f,1f,.58f};
        float[] data=new float[36*6];int k=0;
        float cosX=(float)Math.cos(rotX),sinX=(float)Math.sin(rotX);
        float cosY=(float)Math.cos(yaw),sinY=(float)Math.sin(yaw);
        float[][] uv={{0,0},{1,0},{1,1},{0,1}};int[] indices={0,1,2,0,2,3};
        for(int faceIndex=0;faceIndex<faces.length;faceIndex++){
            for(int index:indices){
                float lx=faces[faceIndex][index][0],ly=faces[faceIndex][index][1],lz=faces[faceIndex][index][2];
                float ry=pivotY+(ly-pivotY)*cosX-(lz-pz)*sinX;
                float rz=pz+(ly-pivotY)*sinX+(lz-pz)*cosX;
                float wx=cosY*lx+sinY*rz,wz=-sinY*lx+cosY*rz;
                data[k++]=ox+wx;data[k++]=oy+ry;data[k++]=oz+wz;
                data[k++]=uv[index][0];data[k++]=uv[index][1];data[k++]=shades[faceIndex];
            }
        }
        GLES20.glUniform4f(uColor,r,g,b,1f);
        FloatBuffer buffer=toBuffer(data);bind(buffer);GLES20.glDrawArrays(GLES20.GL_TRIANGLES,0,36);
    }

    private void rebuildWorld(){
        Map<String,Integer> blocks=world.snapshot();
        Set<String> occupied=blocks.keySet();
        ArrayList<Float> out=new ArrayList<>(blocks.size()*64);
        for(Map.Entry<String,Integer> entry:blocks.entrySet()){
            String[] c=entry.getKey().split(",");
            if(c.length!=3)continue;
            int x,y,z;
            try{x=Integer.parseInt(c[0]);y=Integer.parseInt(c[1]);z=Integer.parseInt(c[2]);}
            catch(NumberFormatException e){continue;}
            int type=entry.getValue();
            int top=textureFor(type),side=top,bottom=top;
            if(type==GameWorld.GRASS){top=0;side=1;bottom=2;}
            else if(type==GameWorld.LOG){top=6;side=5;bottom=6;}
            else if(type==GameWorld.COBBLE||type==GameWorld.BEDROCK){top=3;side=3;bottom=3;}
            else if(type==GameWorld.GLASS){top=15;side=15;bottom=15;}
            face(out,occupied,x,y,z,0,0,1,side);
            face(out,occupied,x,y,z,0,0,-1,side);
            face(out,occupied,x,y,z,1,0,0,side);
            face(out,occupied,x,y,z,-1,0,0,side);
            face(out,occupied,x,y,z,0,1,0,top);
            face(out,occupied,x,y,z,0,-1,0,bottom);
        }
        float[] data=new float[out.size()];
        for(int i=0;i<data.length;i++)data[i]=out.get(i);
        worldMesh=toBuffer(data);worldVertices=data.length/6;meshRevision=world.getRevision();
    }

    private int textureFor(int type){
        switch(type){
            case GameWorld.DIRT:return 2;case GameWorld.STONE:return 3;case GameWorld.SAND:return 4;
            case GameWorld.PLANKS:return 7;case GameWorld.LEAVES:return 8;case GameWorld.WATER:return 9;
            case GameWorld.COAL_ORE:return 10;case GameWorld.BRICK:return 11;case GameWorld.SNOW:return 12;
            case GameWorld.GRAVEL:return 13;case GameWorld.IRON_ORE:return 14;case GameWorld.GLASS:return 15;
            default:return 3;
        }
    }

    private void face(ArrayList<Float> out,Set<String> all,int x,int y,int z,int dx,int dy,int dz,int tile){
        if(all.contains((x+dx)+","+(y+dy)+","+(z+dz)))return;
        float x0=x,x1=x+1,y0=y,y1=y+1,z0=z,z1=z+1;
        float[][] q;
        if(dz==1)q=new float[][]{{x0,y0,z1},{x1,y0,z1},{x1,y1,z1},{x0,y1,z1}};
        else if(dz==-1)q=new float[][]{{x1,y0,z0},{x0,y0,z0},{x0,y1,z0},{x1,y1,z0}};
        else if(dx==1)q=new float[][]{{x1,y0,z1},{x1,y0,z0},{x1,y1,z0},{x1,y1,z1}};
        else if(dx==-1)q=new float[][]{{x0,y0,z0},{x0,y0,z1},{x0,y1,z1},{x0,y1,z0}};
        else if(dy==1)q=new float[][]{{x0,y1,z1},{x1,y1,z1},{x1,y1,z0},{x0,y1,z0}};
        else q=new float[][]{{x0,y0,z0},{x1,y0,z0},{x1,y0,z1},{x0,y0,z1}};
        int col=tile%4,row=tile/4;
        float u0=col*.25f+.002f,u1=(col+1)*.25f-.002f;
        float v0=1f-(row+1)*.25f+.002f,v1=1f-row*.25f-.002f;
        float[][] uv={{u0,v1},{u1,v1},{u1,v0},{u0,v0}};
        float shade=dy==1?1f:(dy==-1?.57f:(dx!=0?.77f:.85f));
        int[] indices={0,1,2,0,2,3};
        for(int i:indices){
            float[] p=q[i];out.add(p[0]);out.add(p[1]);out.add(p[2]);
            out.add(uv[i][0]);out.add(uv[i][1]);out.add(shade);
        }
    }

    private void buildTextureAtlas(){
        Bitmap bitmap=ResourcePackManager.loadAtlas(context);
        if(bitmap==null)bitmap=makeDefaultAtlas();
        int[] ids=new int[1];GLES20.glGenTextures(1,ids,0);atlas=ids[0];
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,atlas);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_MIN_FILTER,GLES20.GL_NEAREST);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_MAG_FILTER,GLES20.GL_NEAREST);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_WRAP_S,GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_WRAP_T,GLES20.GL_CLAMP_TO_EDGE);
        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D,0,bitmap,0);bitmap.recycle();
    }

    private Bitmap makeDefaultAtlas(){
        final int tileSize=32;
        Bitmap bitmap=Bitmap.createBitmap(tileSize*4,tileSize*4,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(bitmap);Paint paint=new Paint();
        paint.setAntiAlias(false);paint.setFilterBitmap(false);
        int[] colors={0xff56ad35,0xff8b5a36,0xff80604a,0xff81878a,
            0xffd9c17d,0xff80512d,0xffb88a55,0xffc18b52,
            0xff397f31,0xff328ed0,0xff60676c,0xff9c4937,
            0xffedf4f5,0xff928d80,0xff777b7e,0xff34373b};
        for(int t=0;t<16;t++){
            int ox=(t%4)*tileSize,oy=(t/4)*tileSize;
            drawTextureTile(canvas,paint,t,ox,oy,tileSize,colors[t]);
        }
        return bitmap;
    }

    private void drawTextureTile(Canvas c,Paint p,int tile,int ox,int oy,int size,int base){
        p.setColor(base);c.drawRect(ox,oy,ox+size,oy+size,p);
        Random r=new Random(1907+tile*997);
        for(int i=0;i<155;i++){
            int shade=r.nextInt(45)-22;
            int color=Color.rgb(clamp(Color.red(base)+shade),clamp(Color.green(base)+shade),clamp(Color.blue(base)+shade));
            p.setColor(color);int x=ox+r.nextInt(size),y=oy+r.nextInt(size);
            int n=1+r.nextInt(2);c.drawRect(x,y,x+n,y+n,p);
        }
        if(tile==0){
            for(int i=0;i<45;i++){p.setColor(i%2==0?0xff4d9a2d:0xff78c84b);int x=ox+r.nextInt(size),y=oy+r.nextInt(size);c.drawRect(x,y,x+1,y+2,p);}
        }else if(tile==1){
            p.setColor(0xff5cae32);c.drawRect(ox,oy,ox+size,oy+7,p);
            p.setColor(0xff3e8c2d);c.drawRect(ox,oy+6,ox+size,oy+9,p);
        }else if(tile==5){
            for(int i=0;i<6;i++){p.setColor(i%2==0?0xff684225:0xff9c6b3d);int x=ox+i*5+r.nextInt(2);c.drawRect(x,oy,x+2,oy+size,p);}
        }else if(tile==6){
            p.setColor(0xffe4c08a);c.drawCircle(ox+16,oy+16,13,p);p.setColor(0xff9d6b3f);
            p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(1);c.drawCircle(ox+16,oy+16,5,p);c.drawCircle(ox+16,oy+16,10,p);p.setStyle(Paint.Style.FILL);
        }else if(tile==7){
            p.setColor(0xff8c5c36);for(int y=0;y<size;y+=8)c.drawRect(ox,oy+y,ox+size,oy+y+1,p);
        }else if(tile==8||tile==14){
            for(int i=0;i<12;i++){p.setColor(tile==8?0xff292d30:0xffc27a45);int x=ox+r.nextInt(size-4),y=oy+r.nextInt(size-4);c.drawRect(x,y,x+3,y+3,p);}
        }else if(tile==9){
            for(int y=0;y<size;y+=8){p.setColor(0xffe0b28e);c.drawRect(ox,oy+y,ox+size,oy+y+1,p);}
        }else if(tile==12){
            p.setColor(0xffffffff);for(int i=0;i<30;i++){int x=ox+r.nextInt(size),y=oy+r.nextInt(size);c.drawRect(x,y,x+2,y+2,p);}
        }else if(tile==13){
            p.setColor(0xff6f6c63);for(int i=0;i<45;i++){int x=ox+r.nextInt(size),y=oy+r.nextInt(size);c.drawRect(x,y,x+2,y+2,p);}
        }
    }

    private static int clamp(int v){return Math.max(0,Math.min(255,v));}
    private static FloatBuffer toBuffer(float[] data){
        ByteBuffer bytes=ByteBuffer.allocateDirect(data.length*4).order(ByteOrder.nativeOrder());
        FloatBuffer out=bytes.asFloatBuffer();out.put(data).position(0);return out;
    }
    private void bind(FloatBuffer buffer){
        buffer.position(0);
        GLES20.glEnableVertexAttribArray(aPosition);
        GLES20.glVertexAttribPointer(aPosition,3,GLES20.GL_FLOAT,false,24,buffer);
        buffer.position(3);
        GLES20.glEnableVertexAttribArray(aUv);
        GLES20.glVertexAttribPointer(aUv,2,GLES20.GL_FLOAT,false,24,buffer);
        buffer.position(5);
        GLES20.glEnableVertexAttribArray(aShade);
        GLES20.glVertexAttribPointer(aShade,1,GLES20.GL_FLOAT,false,24,buffer);
    }
    private int compile(int type,String source){
        int shader=GLES20.glCreateShader(type);
        GLES20.glShaderSource(shader,source);GLES20.glCompileShader(shader);
        int[] ok={0};GLES20.glGetShaderiv(shader,GLES20.GL_COMPILE_STATUS,ok,0);
        if(ok[0]==0)throw new RuntimeException("GL shader: "+GLES20.glGetShaderInfoLog(shader));
        return shader;
    }
    private int link(String vertex,String fragment){
        int vs=compile(GLES20.GL_VERTEX_SHADER,vertex),fs=compile(GLES20.GL_FRAGMENT_SHADER,fragment);
        int p=GLES20.glCreateProgram();GLES20.glAttachShader(p,vs);GLES20.glAttachShader(p,fs);GLES20.glLinkProgram(p);
        int[] ok={0};GLES20.glGetProgramiv(p,GLES20.GL_LINK_STATUS,ok,0);
        if(ok[0]==0)throw new RuntimeException("GL program: "+GLES20.glGetProgramInfoLog(p));
        GLES20.glDeleteShader(vs);GLES20.glDeleteShader(fs);return p;
    }
    private static final String VERTEX_SHADER=
        "attribute vec3 aPosition;attribute vec2 aUv;attribute float aShade;"+
        "uniform mat4 uMvp;varying vec2 vUv;varying float vShade;"+
        "void main(){vUv=aUv;vShade=aShade;gl_Position=uMvp*vec4(aPosition,1.0);}";
    private static final String FRAGMENT_SHADER=
        "precision mediump float;varying vec2 vUv;varying float vShade;"+
        "uniform sampler2D uTexture;uniform float uTextured;uniform vec4 uColor;"+
        "void main(){vec4 tex=texture2D(uTexture,vUv);vec4 c=mix(uColor,tex,uTextured);"+
        "gl_FragColor=vec4(c.rgb*vShade,c.a);}";
}
