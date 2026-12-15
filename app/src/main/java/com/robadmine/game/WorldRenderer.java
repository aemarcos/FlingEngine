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
 private final Context context;private final GameWorld world;private final PlayerState player;private final Supplier<Map<String,RemotePlayer>> remotes;
 private int program,texture,aPosition,aUv,uMvp,uTexture,uTextured,uColor;private FloatBuffer mesh;private int vertexCount,revision=-1;
 private final float[] projection=new float[16],view=new float[16],mvp=new float[16];
 public WorldRenderer(Context c,GameWorld w,PlayerState p,Supplier<Map<String,RemotePlayer>> r){context=c.getApplicationContext();world=w;player=p;remotes=r;}
 @Override public void onSurfaceCreated(GL10 gl,EGLConfig config){
  GLES20.glClearColor(.57f,.82f,.94f,1);GLES20.glEnable(GLES20.GL_DEPTH_TEST);GLES20.glEnable(GLES20.GL_CULL_FACE);
  program=program(VS,FS);aPosition=GLES20.glGetAttribLocation(program,"aPosition");aUv=GLES20.glGetAttribLocation(program,"aUv");
  uMvp=GLES20.glGetUniformLocation(program,"uMvp");uTexture=GLES20.glGetUniformLocation(program,"uTexture");uTextured=GLES20.glGetUniformLocation(program,"uTextured");uColor=GLES20.glGetUniformLocation(program,"uColor");
  createAtlas();rebuild();
 }
 @Override public void onSurfaceChanged(GL10 gl,int w,int h){GLES20.glViewport(0,0,w,h);float ratio=(float)w/Math.max(1,h);Matrix.perspectiveM(projection,0,62,ratio,.1f,120f);}
 @Override public void onDrawFrame(GL10 gl){
  GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT|GLES20.GL_DEPTH_BUFFER_BIT);
  if(revision!=world.getRevision())rebuild();
  Matrix.setLookAtM(view,0,player.x+8.5f,player.y+6.5f,player.z+9.5f,player.x,player.y+1.15f,player.z,0,1,0);
  Matrix.multiplyMM(mvp,0,projection,0,view,0);GLES20.glUseProgram(program);GLES20.glUniformMatrix4fv(uMvp,1,false,mvp,0);
  GLES20.glUniform1f(uTextured,1);GLES20.glUniform4f(uColor,1,1,1,1);GLES20.glActiveTexture(GLES20.GL_TEXTURE0);GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,texture);GLES20.glUniform1i(uTexture,0);
  if(mesh!=null&&vertexCount>0){bind(mesh);GLES20.glDrawArrays(GLES20.GL_TRIANGLES,0,vertexCount);}
  GLES20.glUniform1f(uTextured,0);drawAvatar(player.x,player.y,player.z);
  Map<String,RemotePlayer> current=remotes.get();if(current!=null)for(RemotePlayer p:current.values())if(Math.abs(p.x-player.x)+Math.abs(p.z-player.z)<36)drawAvatar(p.x,p.y,p.z);
 }
 private void drawAvatar(float x,float y,float z){
  box(x,y+2.15f,z,.68f,.68f,.68f,.57f,.72f,.94f);
  box(x,y+1.35f,z,.85f,.95f,.5f,1f,.68f,.03f);
  box(x-.61f,y+1.36f,z,.35f,.92f,.4f,.62f,.75f,.96f);
  box(x+.61f,y+1.36f,z,.35f,.92f,.4f,.62f,.75f,.96f);
  box(x-.22f,y+.43f,z,.38f,.88f,.44f,.42f,.58f,.83f);
  box(x+.22f,y+.43f,z,.38f,.88f,.44f,.42f,.58f,.83f);
 }
 private void box(float cx,float cy,float cz,float sx,float sy,float sz,float r,float g,float b){
  float x0=cx-sx/2,x1=cx+sx/2,y0=cy-sy/2,y1=cy+sy/2,z0=cz-sz/2,z1=cz+sz/2;
  float[][][] faces={
   {{x0,y0,z1},{x1,y0,z1},{x1,y1,z1},{x0,y1,z1}},
   {{x1,y0,z0},{x0,y0,z0},{x0,y1,z0},{x1,y1,z0}},
   {{x1,y0,z1},{x1,y0,z0},{x1,y1,z0},{x1,y1,z1}},
   {{x0,y0,z0},{x0,y0,z1},{x0,y1,z1},{x0,y1,z0}},
   {{x0,y1,z1},{x1,y1,z1},{x1,y1,z0},{x0,y1,z0}},
   {{x0,y0,z0},{x1,y0,z0},{x1,y0,z1},{x0,y0,z1}}
  };
  float[] data=new float[36*5];int k=0;float[][] uv={{0,0},{1,0},{1,1},{0,1}};int[] ids={0,1,2,0,2,3};
  for(float[][] face:faces)for(int id:ids){data[k++]=face[id][0];data[k++]=face[id][1];data[k++]=face[id][2];data[k++]=uv[id][0];data[k++]=uv[id][1];}
  FloatBuffer bfr=buffer(data);GLES20.glUniform4f(uColor,r,g,b,1);bind(bfr);GLES20.glDrawArrays(GLES20.GL_TRIANGLES,0,36);
 }
 private void rebuild(){
  Map<String,Integer> blocks=world.snapshot();Set<String> all=blocks.keySet();ArrayList<Float> out=new ArrayList<>();
  for(Map.Entry<String,Integer> e:blocks.entrySet()){
   String[] c=e.getKey().split(",");if(c.length!=3)continue;int x,y,z;try{x=Integer.parseInt(c[0]);y=Integer.parseInt(c[1]);z=Integer.parseInt(c[2]);}catch(Exception ex){continue;}
   int type=e.getValue(),tileTop=type==0?0:type,tileSide=type==0?1:type;
   face(out,all,x,y,z,0,0,1,tileSide);face(out,all,x,y,z,0,0,-1,tileSide);face(out,all,x,y,z,1,0,0,tileSide);face(out,all,x,y,z,-1,0,0,tileSide);face(out,all,x,y,z,0,1,0,tileTop);face(out,all,x,y,z,0,-1,0,tileSide);
  }
  float[] a=new float[out.size()];for(int i=0;i<a.length;i++)a[i]=out.get(i);mesh=buffer(a);vertexCount=a.length/5;revision=world.getRevision();
 }
 private void face(ArrayList<Float> o,Set<String> all,int x,int y,int z,int dx,int dy,int dz,int tile){
  if(all.contains((x+dx)+","+(y+dy)+","+(z+dz)))return;
  float x0=x,x1=x+1,y0=y,y1=y+1,z0=z,z1=z+1;float[][] q;
  if(dz==1)q=new float[][]{{x0,y0,z1},{x1,y0,z1},{x1,y1,z1},{x0,y1,z1}};
  else if(dz==-1)q=new float[][]{{x1,y0,z0},{x0,y0,z0},{x0,y1,z0},{x1,y1,z0}};
  else if(dx==1)q=new float[][]{{x1,y0,z1},{x1,y0,z0},{x1,y1,z0},{x1,y1,z1}};
  else if(dx==-1)q=new float[][]{{x0,y0,z0},{x0,y0,z1},{x0,y1,z1},{x0,y1,z0}};
  else if(dy==1)q=new float[][]{{x0,y1,z1},{x1,y1,z1},{x1,y1,z0},{x0,y1,z0}};
  else q=new float[][]{{x0,y0,z0},{x1,y0,z0},{x1,y0,z1},{x0,y0,z1}};
  int col=tile%4,row=tile/4;float u0=col*.25f+.004f,u1=(col+1)*.25f-.004f,v0=1f-(row+1)*.25f+.004f,v1=1f-row*.25f-.004f;
  float[][] uv={{u0,v1},{u1,v1},{u1,v0},{u0,v0}};int[] ids={0,1,2,0,2,3};
  for(int id:ids){float[] p=q[id];o.add(p[0]);o.add(p[1]);o.add(p[2]);o.add(uv[id][0]);o.add(uv[id][1]);}
 }
 private void createAtlas(){
  Bitmap bitmap=Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888);Canvas c=new Canvas(bitmap);Paint p=new Paint();p.setStyle(Paint.Style.FILL);
  int[] bases={0xff55a936,0xff86542f,0xff858b91,0xff6f747b,0xffc8934f,0xffd7a35b,0xff75502e,0xffe6d18b,0xff92979a,0xff318bcf,0xff398d37,0xffa9553d,0xffe9f6f7,0xffb85d36,0xff52565a,0xffa8a19a};
  Random random=new Random(22);
  for(int t=0;t<16;t++){int ox=(t%4)*16,oy=(t/4)*16;p.setColor(bases[t]);c.drawRect(ox,oy,ox+16,oy+16,p);
   for(int i=0;i<55;i++){int shade=random.nextInt(34)-17,rr=Color.red(bases[t])+shade,gg=Color.green(bases[t])+shade,bb=Color.blue(bases[t])+shade;p.setColor(Color.rgb(clamp(rr),clamp(gg),clamp(bb)));int px=ox+random.nextInt(16),py=oy+random.nextInt(16);c.drawRect(px,py,px+1,py+1,p);}
   if(t==0){p.setColor(0xff8b5b35);c.drawRect(ox,oy+12,ox+16,oy+16,p);}
   if(t==11){p.setColor(0xffe5aa83);for(int y=3;y<16;y+=6)c.drawRect(ox,oy+y,ox+16,oy+y+1,p);for(int x=4;x<16;x+=8)c.drawRect(ox+x,oy,ox+x+1,oy+3,p);}
  }
  int[] ids=new int[1];GLES20.glGenTextures(1,ids,0);texture=ids[0];GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,texture);GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_MIN_FILTER,GLES20.GL_NEAREST);GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D,GLES20.GL_TEXTURE_MAG_FILTER,GLES20.GL_NEAREST);GLUtils.texImage2D(GLES20.GL_TEXTURE_2D,0,bitmap,0);bitmap.recycle();
 }
 private static int clamp(int c){return Math.max(0,Math.min(255,c));}
 private void bind(FloatBuffer b){b.position(0);GLES20.glEnableVertexAttribArray(aPosition);GLES20.glVertexAttribPointer(aPosition,3,GLES20.GL_FLOAT,false,20,b);b.position(3);GLES20.glEnableVertexAttribArray(aUv);GLES20.glVertexAttribPointer(aUv,2,GLES20.GL_FLOAT,false,20,b);}
 private static FloatBuffer buffer(float[] a){ByteBuffer b=ByteBuffer.allocateDirect(a.length*4).order(ByteOrder.nativeOrder());FloatBuffer f=b.asFloatBuffer();f.put(a).position(0);return f;}
 private int shader(int type,String src){int s=GLES20.glCreateShader(type);GLES20.glShaderSource(s,src);GLES20.glCompileShader(s);int[] ok={0};GLES20.glGetShaderiv(s,GLES20.GL_COMPILE_STATUS,ok,0);if(ok[0]==0)throw new RuntimeException(GLES20.glGetShaderInfoLog(s));return s;}
 private int program(String v,String f){int a=shader(GLES20.GL_VERTEX_SHADER,v),b=shader(GLES20.GL_FRAGMENT_SHADER,f),p=GLES20.glCreateProgram();GLES20.glAttachShader(p,a);GLES20.glAttachShader(p,b);GLES20.glLinkProgram(p);int[] ok={0};GLES20.glGetProgramiv(p,GLES20.GL_LINK_STATUS,ok,0);if(ok[0]==0)throw new RuntimeException(GLES20.glGetProgramInfoLog(p));return p;}
 private static final String VS="attribute vec3 aPosition;attribute vec2 aUv;uniform mat4 uMvp;varying vec2 vUv;void main(){vUv=aUv;gl_Position=uMvp*vec4(aPosition,1.0);}";
 private static final String FS="precision mediump float;varying vec2 vUv;uniform sampler2D uTexture;uniform float uTextured;uniform vec4 uColor;void main(){vec4 t=texture2D(uTexture,vUv);gl_FragColor=mix(uColor,t,uTextured);}";
}