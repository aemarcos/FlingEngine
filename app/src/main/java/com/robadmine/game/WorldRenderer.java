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
    private int program,atlas,aPosition,aUv,uMvp,uTexture,uTextured,uColor;
    private FloatBuffer worldMesh;
    private int worldVertices,meshRevision=-1;
    private final float[] projection=new float[16],view=new float[16],vp=new float[16];
    private final float[] model=new float[16],partMvp=new float[16];

    public WorldRenderer(Context c,GameWorld w,PlayerState p,Supplier<Map<String,RemotePlayer>> r){
        context=c.getApplicationContext();world=w;player=p;remotes=r;
    }

    @Override public void onSurfaceCreated(GL10 gl,EGLConfig config){
        GLES20.glClearColor(.54f,.80f,.94f,1f);
        GLES20.glEnable(GLES20.GL_DEPTH_TEST);
        GLES20.glEnable(GLES20.GL_CULL_FACE);
        GLES20.glCullFace(GLES20.GL_BACK);
        GLES20.glEnable(GLES20.GL_BLEND);
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA,GLES20.GL_ONE_MINUS_SRC_ALPHA);
        program=link(VERTEX_SHADER,FRAGMENT_SHADER);
        aPosition=GLES20.glGetAttribLocation(program,"aPosition");
        aUv=GLES20.glGetAttribLocation(program,"aUv");
        uMvp=GLES20.glGetUniformLocation(program,"uMvp");
        uTexture=GLES20.glGetUniformLocation(program,"uTexture");
        uTextured=GLES20.glGetUniformLocation(program,"uTextured");
        uColor=GLES20.glGetUniformLocation(program,"uColor");
        buildTextureAtlas();
        rebuildWorld();
    }

    @Override public void onSurfaceChanged(GL10 gl,int width,int height){
        GLES20.glViewport(0,0,width,height);
        Matrix.perspectiveM(projection,0,64f,(float)width/Math.max(1,height),.12f,130f);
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
        GLES20.glUniform1f(uTextured,1f);
        GLES20.glUniform4f(uColor,1,1,1,1);
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,atlas);
        GLES20.glUniform1i(uTexture,0);
        if(worldMesh!=null&&worldVertices>0){
            bind(worldMesh);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLES,0,worldVertices);
        }

        GLES20.glUniform1f(uTextured,0f);
        drawAvatar(player.x,player.y,player.z,player.bodyYaw,player.walkAmount,player.sprint);
        Map<String,RemotePlayer> others=remotes.get();
        if(others!=null)for(RemotePlayer p:others.values()){
            if(Math.abs(p.x-player.x)+Math.abs(p.z-player.z)<44)
                drawAvatar(p.x,p.y,p.z,0f,0f,false);
        }
        long clock=System.currentTimeMillis();
        for(GameWorld.Pig pig:world.getPigs()){
            if(Math.abs(pig.x-player.x)+Math.abs(pig.z-player.z)<38)
                drawPig(pig,clock);
        }
    }

    private void drawAvatar(float x,float y,float z,float yaw,float walk,boolean running){
        // Classic blocky player. Arms/legs swing only while walking or running.
        // Jumping deliberately has no separate pose or jump animation.
        float amplitude=(running?.88f:.52f)*Math.min(1f,walk);
        float phase=(float)(System.currentTimeMillis()*(running?.014:.010));
        float swing=(float)Math.sin(phase)*amplitude;
        float legLeft=swing,legRight=-swing,armLeft=-swing,armRight=swing;
        part(x,y,z,yaw,0f,2.18f,0f,.68f,.68f,.68f,0f,0f,.64f,.77f,.98f);
        part(x,y,z,yaw,0f,1.38f,0f,.86f,.96f,.50f,0f,0f,1f,.68f,.03f);
        part(x,y,z,yaw,-.58f,1.36f,0f,.34f,.92f,.42f,-.56f,1.78f,armLeft,.64f,.77f,.97f);
        part(x,y,z,yaw,.58f,1.36f,0f,.34f,.92f,.42f,.56f,1.78f,armRight,.64f,.77f,.97f);
        part(x,y,z,yaw,-.23f,.47f,0f,.40f,.90f,.45f,-.23f,.90f,legLeft,.40f,.57f,.84f);
        part(x,y,z,yaw,.23f,.47f,0f,.40f,.90f,.45f,.23f,.90f,legRight,.40f,.57f,.84f);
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
        float[] data=new float[36*5];int k=0;
        float cosX=(float)Math.cos(rotX),sinX=(float)Math.sin(rotX);
        float cosY=(float)Math.cos(yaw),sinY=(float)Math.sin(yaw);
        float[][] uv={{0,0},{1,0},{1,1},{0,1}};int[] indices={0,1,2,0,2,3};
        for(float[][] face:faces)for(int index:indices){
            float lx=face[index][0],ly=face[index][1],lz=face[index][2];
            float ry=pivotY+(ly-pivotY)*cosX-(lz-pz)*sinX;
            float rz=pz+(ly-pivotY)*sinX+(lz-pz)*cosX;
            float wx=cosY*lx+sinY*rz;
            float wz=-sinY*lx+cosY*rz;
            data[k++]=ox+wx;data[k++]=oy+ry;data[k++]=oz+wz;
            data[k++]=uv[index][0];data[k++]=uv[index][1];
        }
        GLES20.glUniform4f(uColor,r,g,b,1f);
        FloatBuffer buffer=toBuffer(data);bind(buffer);GLES20.glDrawArrays(GLES20.GL_TRIANGLES,0,36);
    }

    private void drawPig(GameWorld.Pig pig,long clock){
        float bob=(float)Math.sin(clock*.002f+pig.x)*.025f;
        float x=pig.x,y=pig.y+bob,z=pig.z;
        float step=(float)Math.sin(clock*.006f+pig.x)*.12f;
        part(x,y,z,0,0,.62f,0,.95f,.64f,.62f,0,0,.93f,.55f,.60f);
        part(x,y,z,0,.52f,.72f,0,.48f,.46f,.48f,0,0,.95f,.61f,.65f);
        part(x,y,z,0,-.25f,.25f, .18f,.18f,.42f,.18f,-.25f,.45f, step,.80f,.40f,.46f);
        part(x,y,z,0,.25f,.25f,.18f,.18f,.42f,.18f,.25f,.45f,-step,.80f,.40f,.46f);
        part(x,y,z,0,-.25f,.25f,-.18f,.18f,.42f,.18f,-.25f,.45f,-step,.80f,.40f,.46f);
        part(x,y,z,0,.25f,.25f,-.18f,.18f,.42f,.18f,.25f,.45f,step,.80f,.40f,.46f);
    }

    private void rebuildWorld(){
        Map<String,Integer> blocks=world.snapshot();
        Set<String> occupied=blocks.keySet();
        ArrayList<Float> out=new ArrayList<>(blocks.size()*55);
        for(Map.Entry<String,Integer> entry:blocks.entrySet()){
            String[] c=entry.getKey().split(",");
            if(c.length!=3)continue;
            int x,y,z;
            try{x=Integer.parseInt(c[0]);y=Integer.parseInt(c[1]);z=Integer.parseInt(c[2]);}
            catch(NumberFormatException e){continue;}
            int type=entry.getValue();
            int top=type,side=type,bottom=type;
            if(type==GameWorld.GRASS){top=0;side=1;bottom=2;}
            else if(type==GameWorld.LOG){top=6;side=5;bottom=6;}
            face(out,occupied,x,y,z,0,0,1,side);
            face(out,occupied,x,y,z,0,0,-1,side);
            face(out,occupied,x,y,z,1,0,0,side);
            face(out,occupied,x,y,z,-1,0,0,side);
            face(out,occupied,x,y,z,0,1,0,top);
            face(out,occupied,x,y,z,0,-1,0,bottom);
        }
        float[] data=new float[out.size()];
        for(int i=0;i<data.length;i++)data[i]=out.get(i);
        worldMesh=toBuffer(data);worldVertices=data.length/5;meshRevision=world.getRevision();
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
        int[] indices={0,1,2,0,2,3};
        for(int i:indices){float[] p=q[i];out.add(p[0]);out.add(p[1]);out.add(p[2]);out.add(uv[i][0]);out.add(uv[i][1]);}
    }

    // Build a 4x4 pixel-art texture atlas at runtime: no external texture download is required.
    private void buildTextureAtlas(){
        final int tileSize=32;
        Bitmap bitmap=Bitmap.createBitmap(tileSize*4,tileSize*4,Bitmap.Config.ARGB_8888);
        Canvas canvas=new Canvas(bitmap);
        Paint paint=new Paint();paint.setAntiAlias(false);paint.setFilterBitmap(false);
        int[] colors={0xff56ad35,0xff8b5a36,0xff80604a,0xff81878a,
            0xffd9c17d,0xff80512d,0xffb88a55,0xffc18b52,
            0xff397f31,0xff328ed0,0xff60676c,0xff9c4937,
            0xffedf4f5,0xff928d80,0xff777b7e,0xff34373b};
        for(int t=0;t<16;t++){
            int ox=(t%4)*tileSize,oy=(t/4)*tileSize;
            drawTextureTile(canvas,paint,t,ox,oy,tileSize,colors[t]);
        }
        int[] ids=new int[1];GLES20.glGenTextures(1,ids,0);atlas=ids[0];
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,atlas);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_MIN_FILTER,GLES20.GL_NEAREST);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_MAG_FILTER,GLES20.GL_NEAREST);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_WRAP_S,GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_WRAP_T,GLES20.GL_CLAMP_TO_EDGE);
        GLUtils.texImage2D(GLES20.GL_TEXTURE_2D,0,bitmap,0);bitmap.recycle();
    }

    private void drawTextureTile(Canvas c,Paint p,int tile,int ox,int oy,int s,int base){
        p.setColor(base);c.drawRect(ox,oy,ox+s,oy+s,p);
        Random r=new Random(1907+tile*997);
        // Pixel noise gives each material a different, readable surface.
        for(int i=0;i<155;i++){
            int shade=r.nextInt(45)-22;
            int color=Color.rgb(clamp(Color.red(base)+shade),clamp(Color.green(base)+shade),clamp(Color.blue(base)+shade));
            p.setColor(color);int x=ox+r.nextInt(s),y=oy+r.nextInt(s);
            int size=1+r.nextInt(tile==8?3:2);c.drawRect(x,y,x+size,y+size,p);
        }
        if(tile==0){ // grass top blades
            for(int i=0;i<45;i++){p.setColor(i%2==0?0xff4d9a2d:0xff78c84b);int x=ox+r.nextInt(s),y=oy+r.nextInt(s);c.drawRect(x,y,x+1,y+2,p);}
        }else if(tile==1){ // grass block side: turf lip and soil specks
            p.setColor(0xff5cae32);c.drawRect(ox,oy,ox+s,oy+7,p);
            p.setColor(0xff3e8c2d);c.drawRect(ox,oy+6,ox+s,oy+9,p);
            for(int i=0;i<22;i++){p.setColor(0xff4e9e32);int x=ox+r.nextInt(s),y=oy+9+r.nextInt(s-9);c.drawRect(x,y,x+1,y+2,p);}
        }else if(tile==5){ // bark
            for(int i=0;i<6;i++){p.setColor(i%2==0?0xff684225:0xff9c6b3d);int x=ox+i*5+r.nextInt(2);c.drawRect(x,oy,x+2,oy+s,p);}
        }else if(tile==6){ // log end rings
            p.setColor(0xffe4c08a);c.drawCircle(ox+16,oy+16,13,p);p.setColor(0xff9d6b3f);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(1);c.drawCircle(ox+16,oy+16,5,p);c.drawCircle(ox+16,oy+16,10,p);p.setStyle(Paint.Style.FILL);
        }else if(tile==7){ // planks
            p.setColor(0xff8c5c36);for(int y=0;y<s;y+=8)c.drawRect(ox,oy+y,ox+s,oy+y+1,p);
            for(int y=4;y<s;y+=8)for(int x=0;x<s;x+=16)c.drawRect(ox+x,oy+y,ox+x+1,oy+y+4,p);
        }else if(tile==8){ // foliage clusters
            for(int i=0;i<34;i++){p.setColor(i%2==0?0xff286b2a:0xff63a83a);int x=ox+r.nextInt(s),y=oy+r.nextInt(s);c.drawRect(x,y,x+2,y+2,p);}
        }else if(tile==9){ // water glints
            for(int y=3;y<s;y+=8){p.setColor(0xff75c5ed);c.drawRect(ox+r.nextInt(8),oy+y,ox+s-r.nextInt(5),oy+y+1,p);}
        }else if(tile==10||tile==14){ // coal/iron and cobble mineral flecks
            for(int i=0;i<12;i++){p.setColor(tile==10?0xff292d30:0xffc27a45);int x=ox+r.nextInt(s-4),y=oy+r.nextInt(s-4);c.drawRect(x,y,x+3,y+3,p);}
        }else if(tile==11){ // brick courses
            p.setColor(0xffe0b28e);for(int y=0;y<s;y+=8)c.drawRect(ox,oy+y,ox+s,oy+y+1,p);
            for(int y=0;y<s;y+=16){int start=(y/8%2)*8;for(int x=start;x<s;x+=16)c.drawRect(ox+x,oy+y,ox+x+1,oy+y+8,p);}
        }else if(tile==12){p.setColor(0xffffffff);for(int i=0;i<30;i++){int x=ox+r.nextInt(s),y=oy+r.nextInt(s);c.drawRect(x,y,x+2,y+2,p);}}
        else if(tile==13){p.setColor(0xff6f6c63);for(int i=0;i<45;i++){int x=ox+r.nextInt(s),y=oy+r.nextInt(s);c.drawRect(x,y,x+2,y+2,p);}}
        else if(tile==15){p.setColor(0xff171a1d);for(int i=0;i<5;i++){int x=ox+r.nextInt(s),y=oy+r.nextInt(s);c.drawLine(x,y,x+r.nextInt(8),y+r.nextInt(8),p);}}
    }

    private static int clamp(int v){return Math.max(0,Math.min(255,v));}
    private static FloatBuffer toBuffer(float[] a){
        ByteBuffer b=ByteBuffer.allocateDirect(a.length*4).order(ByteOrder.nativeOrder());
        FloatBuffer f=b.asFloatBuffer();f.put(a).position(0);return f;
    }
    private void bind(FloatBuffer b){
        b.position(0);GLES20.glEnableVertexAttribArray(aPosition);GLES20.glVertexAttribPointer(aPosition,3,GLES20.GL_FLOAT,false,20,b);
        b.position(3);GLES20.glEnableVertexAttribArray(aUv);GLES20.glVertexAttribPointer(aUv,2,GLES20.GL_FLOAT,false,20,b);
    }
    private int compile(int type,String source){
        int s=GLES20.glCreateShader(type);GLES20.glShaderSource(s,source);GLES20.glCompileShader(s);
        int[] ok={0};GLES20.glGetShaderiv(s,GLES20.GL_COMPILE_STATUS,ok,0);
        if(ok[0]==0)throw new RuntimeException("GL shader: "+GLES20.glGetShaderInfoLog(s));
        return s;
    }
    private int link(String v,String f){
        int vs=compile(GLES20.GL_VERTEX_SHADER,v),fs=compile(GLES20.GL_FRAGMENT_SHADER,f);
        int p=GLES20.glCreateProgram();GLES20.glAttachShader(p,vs);GLES20.glAttachShader(p,fs);GLES20.glLinkProgram(p);
        int[] ok={0};GLES20.glGetProgramiv(p,GLES20.GL_LINK_STATUS,ok,0);
        if(ok[0]==0)throw new RuntimeException("GL program: "+GLES20.glGetProgramInfoLog(p));
        GLES20.glDeleteShader(vs);GLES20.glDeleteShader(fs);return p;
    }
    private static final String VERTEX_SHADER=
        "attribute vec3 aPosition;attribute vec2 aUv;uniform mat4 uMvp;varying vec2 vUv;"+
        "void main(){vUv=aUv;gl_Position=uMvp*vec4(aPosition,1.0);}";
    private static final String FRAGMENT_SHADER=
        "precision mediump float;varying vec2 vUv;uniform sampler2D uTexture;uniform float uTextured;uniform vec4 uColor;"+
        "void main(){vec4 t=texture2D(uTexture,vUv);gl_FragColor=mix(uColor,t,uTextured);}";
}
