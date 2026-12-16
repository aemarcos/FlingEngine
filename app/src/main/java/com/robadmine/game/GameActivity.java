package com.robadmine.game;

import android.app.*;
import android.os.*;
import android.graphics.Color;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import android.opengl.GLSurfaceView;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;

public final class GameActivity extends Activity {
    private GLSurfaceView gl;
    private GameWorld world;
    private final PlayerState player=new PlayerState();
    private final Map<String,RemotePlayer> remotes=new ConcurrentHashMap<>();
    private Inventory inventory;
    private RelaySession relay;
    private ExecutorService network=Executors.newSingleThreadExecutor();
    private Handler handler;
    private TextView status;
    private LinearLayout hotbar;
    private Button sprintButton;
    private boolean isHost,isClient;
    private String worldName,roomCode,directoryUrl;
    private long worldSeed,lastTick,lastNetworkSend;
    private float downX,downY;
    private boolean draggingCamera;

    private final Runnable tick=new Runnable(){
        @Override public void run(){
            if(isFinishing())return;
            long now=System.currentTimeMillis();
            float dt=lastTick==0?1f:Math.max(.25f,Math.min(2.6f,(now-lastTick)/16.6667f));
            lastTick=now;

            // Recover from old saves or accidental overlaps before applying controls.
            if(world.collidesAt(player.x,player.y,player.z))recoverStuckPlayer();

            float forward=player.moveY,strafe=player.moveX;
            float mag=(float)Math.sqrt(forward*forward+strafe*strafe);
            if(mag>1f){forward/=mag;strafe/=mag;}
            float sin=(float)Math.sin(player.cameraYaw),cos=(float)Math.cos(player.cameraYaw);
            float moveX=sin*forward+cos*strafe;
            float moveZ=cos*forward-sin*strafe;
            float speed=player.sprint?.105f:.065f;
            float oldX=player.x,oldZ=player.z;
            float nextX=Math.max(-31.2f,Math.min(31.2f,player.x+moveX*speed*dt));
            float nextZ=Math.max(-31.2f,Math.min(31.2f,player.z+moveZ*speed*dt));

            // Resolve axes separately for wall sliding; allow a one-block step-up.
            if(!world.collidesAt(nextX,player.y,player.z)){
                player.x=nextX;
            }else{
                float step=world.groundHeight(nextX,player.z);
                if(step>=player.y&&step-player.y<=1.01f&&!world.collidesAt(nextX,step,player.z)){
                    player.x=nextX;player.y=step;player.velocityY=0f;
                }
            }
            if(!world.collidesAt(player.x,player.y,nextZ)){
                player.z=nextZ;
            }else{
                float step=world.groundHeight(player.x,nextZ);
                if(step>=player.y&&step-player.y<=1.01f&&!world.collidesAt(player.x,step,nextZ)){
                    player.z=nextZ;player.y=step;player.velocityY=0f;
                }
            }
            if(world.collidesAt(player.x,player.y,player.z))recoverStuckPlayer();

            float floor=world.groundHeight(player.x,player.z);
            player.velocityY-=.0125f*dt;
            float nextY=player.y+player.velocityY*dt;
            if(player.velocityY>0f&&world.collidesAt(player.x,nextY,player.z)){
                player.velocityY=0f;
            }else if(player.velocityY<0f&&nextY<=floor){
                player.y=floor;player.velocityY=0f;player.grounded=true;
            }else{
                player.y=nextY;player.grounded=false;
            }
            if(player.y<floor){
                player.y=floor;player.velocityY=0f;player.grounded=true;
            }

            float travelled=(float)Math.sqrt((player.x-oldX)*(player.x-oldX)+(player.z-oldZ)*(player.z-oldZ));
            float targetWalk=travelled>.0004f?Math.min(1f,travelled/(speed*Math.max(.25f,dt))):0f;
            player.walkAmount+=(targetWalk-player.walkAmount)*Math.min(1f,.34f*dt);
            if(travelled>.0004f){
                player.bodyYaw=(float)Math.atan2(player.x-oldX,player.z-oldZ);
                player.walkPhase+=dt*(player.sprint?.245f:.185f);
            }
            player.idlePhase+=dt*.035f;
            player.bodyBob=(float)Math.abs(Math.sin(player.walkPhase*2f))*.045f*player.walkAmount+
                    (float)Math.sin(player.idlePhase)*.012f*(1f-player.walkAmount);

            world.tickEntities(.016f*dt);
            updateTargetBlock();

            if(relay!=null&&now-lastNetworkSend>160){
                relay.sendPosition(player.x,player.y,player.z,player.bodyYaw);
                lastNetworkSend=now;
                if(now%500<20)status.setText(relay.getStatus());
            }
            handler.postDelayed(this,16);
        }
    };

    private void recoverStuckPlayer(){
        float[] safe=world.findSafePosition(player.x,player.z);
        if(safe!=null){
            player.x=safe[0];player.y=safe[1];player.z=safe[2];
            player.velocityY=0f;player.grounded=true;
        }else{
            player.y=Math.max(player.y,world.groundHeight(player.x,player.z));
            player.velocityY=.12f;player.grounded=false;
        }
    }

    private void updateTargetBlock(){
        int[] hit=raycast();
        player.targetBlockValid=hit!=null;
        if(hit!=null){
            player.targetBlockX=hit[0];
            player.targetBlockY=hit[1];
            player.targetBlockZ=hit[2];
        }
    }
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_FULLSCREEN|View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        isHost=getIntent().getBooleanExtra("host",false);
        isClient=getIntent().getBooleanExtra("client",false);
        worldName=getIntent().getStringExtra("worldName");if(worldName==null)worldName="Mi mundo";
        roomCode=getIntent().getStringExtra("roomCode");
        worldSeed=getIntent().getLongExtra("worldSeed",System.nanoTime());
        directoryUrl=DirectoryApi.getUrl(this);
        boolean createNew=getIntent().getBooleanExtra("newWorld",false);
        world=new GameWorld(this,worldName,worldSeed,createNew||isHost||isClient);
        float[] spawn=world.findSafePosition(.5f,.5f);
        if(spawn!=null){player.x=spawn[0];player.y=spawn[1];player.z=spawn[2];}
        else{player.x=.5f;player.z=.5f;player.y=world.groundHeight(player.x,player.z);}
        inventory=new Inventory(this);
        buildGameUi();
        connectPublicServer();
        handler=new Handler(Looper.getMainLooper());lastTick=System.currentTimeMillis();handler.post(tick);
    }

    private void buildGameUi(){
        FrameLayout root=new FrameLayout(this);
        gl=new GLSurfaceView(this);gl.setEGLContextClientVersion(2);
        gl.setPreserveEGLContextOnPause(true);
        gl.setRenderer(new WorldRenderer(this,world,player,()->remotes));
        gl.setRenderMode(GLSurfaceView.RENDERMODE_CONTINUOUSLY);
        gl.setOnTouchListener((v,event)->cameraTouch(event));
        root.addView(gl,new FrameLayout.LayoutParams(-1,-1));

        status=new TextView(this);status.setTextColor(Color.WHITE);status.setTextSize(11);
        status.setTypeface(null,Typeface.BOLD);status.setPadding(dp(10),dp(8),dp(10),dp(8));
        status.setBackground(round(0xdd102b43,13));
        FrameLayout.LayoutParams st=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.START);
        st.setMargins(dp(8),dp(8),0,0);root.addView(status,st);
        status.setText(isHost?"CREANDO SERVIDOR PÚBLICO...":isClient?"ENTRANDO AL SERVIDOR...":"MUNDO OFFLINE • "+worldName);

        Button exit=button("SALIR",0xffa73535);
        FrameLayout.LayoutParams ex=new FrameLayout.LayoutParams(dp(66),dp(42),Gravity.TOP|Gravity.END);
        ex.setMargins(0,dp(8),dp(8),0);root.addView(exit,ex);exit.setOnClickListener(v->finish());

        Button inv=button("MOCHILA",0xff1c5e88);
        FrameLayout.LayoutParams ip=new FrameLayout.LayoutParams(dp(90),dp(40),Gravity.TOP|Gravity.END);
        ip.setMargins(0,dp(55),dp(8),0);root.addView(inv,ip);inv.setOnClickListener(v->showInventory());

        sprintButton=button("CORRER",0xff596d80);
        FrameLayout.LayoutParams runp=new FrameLayout.LayoutParams(dp(90),dp(40),Gravity.TOP|Gravity.END);
        runp.setMargins(0,dp(101),dp(8),0);root.addView(sprintButton,runp);
        sprintButton.setOnClickListener(v->{player.sprint=!player.sprint;sprintButton.setText(player.sprint?"CORRIENDO":"CORRER");});

        // Compact hotbar at the upper edge of the play area, clear of the joystick.
        hotbar=new LinearLayout(this);hotbar.setOrientation(LinearLayout.HORIZONTAL);hotbar.setGravity(Gravity.CENTER);
        hotbar.setPadding(dp(2),dp(3),dp(2),dp(3));hotbar.setBackground(round(0xaa173e55,12));
        FrameLayout.LayoutParams hp=new FrameLayout.LayoutParams(-1,dp(42),Gravity.TOP);
        hp.setMargins(dp(8),dp(58),dp(110),0);root.addView(hotbar,hp);refreshHotbar();

        JoystickView joystick=new JoystickView(this);
        FrameLayout.LayoutParams jp=new FrameLayout.LayoutParams(dp(128),dp(128),Gravity.BOTTOM|Gravity.START);
        jp.setMargins(dp(14),0,0,dp(16));root.addView(joystick,jp);
        joystick.setListener((x,y)->{player.moveX=x;player.moveY=y;});

        Button jump=button("SALTAR",0xff159b61);
        FrameLayout.LayoutParams jumpP=new FrameLayout.LayoutParams(dp(70),dp(70),Gravity.BOTTOM|Gravity.END);
        jumpP.setMargins(0,0,dp(14),dp(18));root.addView(jump,jumpP);
        jump.setOnClickListener(v->jump());

        Button mine=button("ROMPER",0xff526d7d);
        FrameLayout.LayoutParams mineP=new FrameLayout.LayoutParams(dp(70),dp(54),Gravity.BOTTOM|Gravity.END);
        mineP.setMargins(0,0,dp(14),dp(98));root.addView(mine,mineP);
        mine.setOnClickListener(v->mineBlock());

        Button place=button("PONER",0xffa57525);
        FrameLayout.LayoutParams placeP=new FrameLayout.LayoutParams(dp(70),dp(54),Gravity.BOTTOM|Gravity.END);
        placeP.setMargins(0,0,dp(92),dp(98));root.addView(place,placeP);
        place.setOnClickListener(v->placeBlock());

        setContentView(root);
    }

    private static final class JoystickView extends View {
        interface Listener { void onMove(float x,float y); }
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        private Listener listener;
        private float axisX,axisY;
        private float centerX,centerY,radius;
        JoystickView(android.content.Context context){super(context);setLayerType(View.LAYER_TYPE_SOFTWARE,null);}
        void setListener(Listener l){listener=l;}
        @Override protected void onDraw(Canvas canvas){
            super.onDraw(canvas);
            centerX=getWidth()*.5f;centerY=getHeight()*.5f;
            radius=Math.min(getWidth(),getHeight())*.43f;
            paint.setColor(0x55304050);canvas.drawCircle(centerX,centerY,radius,paint);
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dpStatic(2));paint.setColor(0x99ffffff);
            canvas.drawCircle(centerX,centerY,radius,paint);
            paint.setStyle(Paint.Style.FILL);paint.setColor(0x99d9efff);
            canvas.drawCircle(centerX+axisX*radius*.66f,centerY+axisY*radius*.66f,radius*.34f,paint);
            paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(dpStatic(1));paint.setColor(0xddffffff);
            canvas.drawCircle(centerX+axisX*radius*.66f,centerY+axisY*radius*.66f,radius*.34f,paint);
            paint.setStyle(Paint.Style.FILL);
        }
        private float dpStatic(float v){return v*getResources().getDisplayMetrics().density;}
        @Override public boolean onTouchEvent(MotionEvent event){
            if(radius<=0){centerX=getWidth()*.5f;centerY=getHeight()*.5f;radius=Math.min(getWidth(),getHeight())*.43f;}
            if(event.getActionMasked()==MotionEvent.ACTION_UP||event.getActionMasked()==MotionEvent.ACTION_CANCEL){
                axisX=axisY=0f;if(listener!=null)listener.onMove(0f,0f);invalidate();return true;
            }
            if(event.getActionMasked()==MotionEvent.ACTION_DOWN||event.getActionMasked()==MotionEvent.ACTION_MOVE){
                float dx=(event.getX()-centerX)/Math.max(1f,radius);
                float dy=(event.getY()-centerY)/Math.max(1f,radius);
                float length=(float)Math.sqrt(dx*dx+dy*dy);
                if(length>1f){dx/=length;dy/=length;}
                axisX=dx;axisY=dy;
                if(listener!=null)listener.onMove(axisX,-axisY);
                invalidate();return true;
            }
            return true;
        }
    }
    private boolean cameraTouch(MotionEvent event){
        switch(event.getActionMasked()){
            case MotionEvent.ACTION_DOWN:
                downX=event.getX();downY=event.getY();draggingCamera=true;return true;
            case MotionEvent.ACTION_MOVE:
                if(draggingCamera){
                    float dx=event.getX()-downX,dy=event.getY()-downY;
                    player.cameraYaw+=dx*.008f;
                    player.cameraPitch=Math.max(-.58f,Math.min(1.0f,player.cameraPitch-dy*.006f));
                    downX=event.getX();downY=event.getY();
                }return true;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                draggingCamera=false;return true;
        }return true;
    }

    private void connectPublicServer(){
        if(!isHost&&!isClient)return;
        if(directoryUrl.isEmpty()){
            status.setText("FALTA URL DEL RELAY PÚBLICO");
            Toast.makeText(this,"Configura la URL pública del relay en Ajustes.",Toast.LENGTH_LONG).show();
            return;
        }
        network.execute(()->{
            try{
                JSONObject auth;
                if(isHost)auth=DirectoryApi.createRoom(directoryUrl,worldName,worldSeed,8);
                else auth=DirectoryApi.joinRoom(directoryUrl,roomCode,playerName());
                String code=auth.getString("code"),id=auth.getString("id"),token=auth.getString("token");
                if(isClient){
                    JSONArray players=auth.optJSONArray("players");
                    if(players!=null)for(int i=0;i<players.length();i++){
                        JSONObject p=players.optJSONObject(i);String name=p.optString("name","Jugador");
                        remotes.put(p.optString("id"),new RemotePlayer(name,
                            (float)p.optDouble("x"),(float)p.optDouble("y",1),(float)p.optDouble("z")));
                    }
                }
                RelaySession session=new RelaySession(directoryUrl,code,id,token,playerName(),world,remotes,isHost);
                relay=session;session.start();
                runOnUiThread(()->status.setText((isHost?"SERVIDOR PÚBLICO: ":"CONECTADO: ")+code));
            }catch(Exception e){
                runOnUiThread(()->{
                    status.setText("NO SE PUDO CONECTAR AL RELAY");
                    Toast.makeText(this,"Servidor público no disponible: "+e.getMessage(),Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    private void jump(){
        if(world.collidesAt(player.x,player.y,player.z))recoverStuckPlayer();
        if(player.grounded){player.velocityY=.235f;player.grounded=false;}
    }
    private int[] raycast(){
        float yaw=player.cameraYaw,pitch=player.cameraPitch;
        float cp=(float)Math.cos(pitch),dx=(float)Math.sin(yaw)*cp,dy=(float)Math.sin(pitch),dz=(float)Math.cos(yaw)*cp;
        float sx=player.x,sy=player.y+1.45f,sz=player.z;
        int lastX=(int)Math.floor(sx),lastY=(int)Math.floor(sy),lastZ=(int)Math.floor(sz);
        for(float d=.15f;d<=5.5f;d+=.12f){
            float px=sx+dx*d,py=sy+dy*d,pz=sz+dz*d;
            int x=(int)Math.floor(px),y=(int)Math.floor(py),z=(int)Math.floor(pz);
            if(world.hasBlock(x,y,z))return new int[]{x,y,z,lastX,lastY,lastZ};
            lastX=x;lastY=y;lastZ=z;
        }
        return null;
    }
    private void mineBlock(){
        int[] hit=raycast();if(hit==null){toast("No hay un bloque cerca.");return;}
        int block=world.getBlock(hit[0],hit[1],hit[2]);if(block<0)return;
        world.removeBlock(hit[0],hit[1],hit[2]);inventory.add(block,1);world.save();
        if(relay!=null)relay.sendBlock(hit[0],hit[1],hit[2],-1);
        refreshHotbar();
    }
    private void placeBlock(){
        int block=inventory.getItem(inventory.getSelected());
        if(block<0||inventory.getCount(inventory.getSelected())<=0){toast("Selecciona un bloque en la mochila.");return;}
        int[] hit=raycast();if(hit==null){toast("Mira hacia una superficie para colocar un bloque.");return;}
        int x=hit[3],y=hit[4],z=hit[5];
        if(world.hasBlock(x,y,z)){toast("Ese espacio está ocupado.");return;}
        if(world.intersectsPlayer(x,y,z,player.x,player.y,player.z)){
            toast("No puedes colocar un bloque dentro de tu personaje.");return;
        }
        if(!inventory.consumeSelected())return;
        world.setBlock(x,y,z,block);world.save();
        if(relay!=null)relay.sendBlock(x,y,z,block);
        refreshHotbar();
    }

    private void refreshHotbar(){
        if(hotbar==null||inventory==null)return;
        hotbar.removeAllViews();
        for(int i=0;i<Inventory.HOTBAR;i++){
            final int slot=i;int item=inventory.getItem(i),count=inventory.getCount(i);
            Button b=button(shortName(item)+" "+(count>0?count:""),i==inventory.getSelected()?0xffe39a32:0xff315b72);
            b.setTextSize(9);b.setPadding(0,0,0,0);
            LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-1,1f);p.setMargins(dp(2),0,dp(2),0);
            hotbar.addView(b,p);b.setOnClickListener(v->{inventory.select(slot);refreshHotbar();});
        }
    }
    private String shortName(int id){
        switch(id){case 0:return "CES";case 1:return "TIE";case 2:return "PIE";case 3:return "ARE";
            case 4:return "TRON";case 5:return "MAD";case 6:return "HOJ";case 7:return "AGU";
            case 8:return "CAR";case 9:return "LAD";case 10:return "NIE";case 11:return "GRA";
            case 12:return "ADO";case 13:return "BASE";case 14:return "HIE";case 15:return "VID";default:return "VAC";}
    }

    private void showInventory(){
        GridLayout grid=new GridLayout(this);grid.setColumnCount(6);grid.setPadding(dp(8),dp(8),dp(8),dp(8));
        grid.setBackgroundColor(0xffd6eaf2);
        for(int i=0;i<Inventory.SIZE;i++){
            final int slot=i;int block=inventory.getItem(i),count=inventory.getCount(i);
            Button b=button(shortName(block)+"\n"+(count>0?count:"-"),i==inventory.getSelected()?0xffd69132:0xff386981);
            b.setTextSize(10);GridLayout.LayoutParams p=new GridLayout.LayoutParams();
            p.width=dp(54);p.height=dp(54);p.setMargins(dp(2),dp(2),dp(2),dp(2));grid.addView(b,p);
            b.setOnClickListener(v->{if(slot<Inventory.HOTBAR){inventory.select(slot);refreshHotbar();}else{
                inventory.swapSlots(slot,inventory.getSelected());refreshHotbar();
            }});
        }
        new AlertDialog.Builder(this).setTitle("INVENTARIO • 36 ESPACIOS").setView(grid)
            .setPositiveButton("CERRAR",null).show();
    }

    private void addMoveControl(LinearLayout bar,String label,Runnable down,Runnable up){
        Button b=button(label,0xff286d91);b.setTextSize(15);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-1,1f);p.setMargins(dp(2),0,dp(2),0);bar.addView(b,p);
        b.setOnTouchListener((v,e)->{
            if(e.getAction()==MotionEvent.ACTION_DOWN){down.run();return true;}
            if(e.getAction()==MotionEvent.ACTION_UP||e.getAction()==MotionEvent.ACTION_CANCEL){up.run();return true;}
            return true;
        });
    }
    private void addActionControl(LinearLayout bar,String text,int color,Runnable action){
        Button b=button(text,color);b.setTextSize(9);
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(0,-1,1.25f);p.setMargins(dp(2),0,dp(2),0);bar.addView(b,p);
        b.setOnClickListener(v->action.run());
    }
    private Button button(String text,int color){
        Button b=new Button(this);b.setText(text);b.setTextColor(Color.WHITE);b.setTextSize(11);
        b.setTypeface(null,Typeface.BOLD);b.setAllCaps(false);b.setBackground(round(color,10));return b;
    }
    private GradientDrawable round(int color,int radius){
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));
        d.setStroke(dp(1),0x88ffffff);return d;
    }
    private int dp(int v){return (int)(v*getResources().getDisplayMetrics().density+.5f);}
    private String playerName(){return getSharedPreferences("robadmine",0).getString("player_name","RobadPlayer");}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}

    @Override protected void onPause(){
        super.onPause();if(gl!=null)gl.onPause();if(handler!=null)handler.removeCallbacks(tick);
    }
    @Override protected void onResume(){
        super.onResume();if(gl!=null)gl.onResume();if(handler!=null){lastTick=System.currentTimeMillis();handler.post(tick);}
    }
    @Override protected void onDestroy(){
        if(handler!=null)handler.removeCallbacks(tick);
        if(world!=null)world.save();
        if(relay!=null)relay.close();
        if(network!=null)network.shutdownNow();
        if(inventory!=null)inventory.save();
        super.onDestroy();
    }
}
