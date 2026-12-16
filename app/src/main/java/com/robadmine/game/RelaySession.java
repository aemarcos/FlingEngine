package com.robadmine.game;

import org.json.*;
import java.util.*;
import java.util.concurrent.*;

public final class RelaySession implements AutoCloseable {
    private final String base,code,playerId,token,playerName;
    private final GameWorld world;
    private final Map<String,RemotePlayer> remotes;
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
    private volatile JSONObject pendingPosition;
    private volatile boolean running=true;
    private volatile long cursor=0;
    private volatile long lastPositionSent=0;
    private volatile String status="Conectando al servidor público...";

    public RelaySession(String base,String code,String id,String token,String name,
                        GameWorld world,Map<String,RemotePlayer> remotes){
        this.base=base;this.code=code;this.playerId=id;this.token=token;this.playerName=name;
        this.world=world;this.remotes=remotes;
    }
    public void start(){worker.scheduleWithFixedDelay(this::cycle,0,180,TimeUnit.MILLISECONDS);}
    public String getCode(){return code;}
    public String getStatus(){return status;}

    public void sendPosition(float x,float y,float z,float yaw){
        try{
            JSONObject p=new JSONObject();p.put("x",x);p.put("y",y);p.put("z",z);p.put("yaw",yaw);
            p.put("name",playerName);pendingPosition=p;
        }catch(JSONException ignored){}
    }
    public void sendBlock(int x,int y,int z,int type){
        try{
            JSONObject data=new JSONObject();data.put("x",x);data.put("y",y);data.put("z",z);data.put("type",type);
            worker.execute(()->{try{DirectoryApi.sendEvent(base,code,playerId,token,"BLOCK",data);}catch(Exception e){status="Reconectando...";}});
        }catch(JSONException ignored){}
    }

    private void cycle(){
        if(!running)return;
        try{
            long now=System.currentTimeMillis();
            JSONObject position=pendingPosition;
            if(position!=null&&now-lastPositionSent>=180){
                DirectoryApi.sendEvent(base,code,playerId,token,"POS",position);
                lastPositionSent=now;
            }
            JSONObject page=DirectoryApi.poll(base,code,playerId,token,cursor);
            JSONArray events=page.optJSONArray("events");
            if(events!=null){
                for(int i=0;i<events.length();i++){
                    JSONObject e=events.optJSONObject(i);if(e==null)continue;
                    cursor=Math.max(cursor,e.optLong("seq",cursor));
                    apply(e);
                }
            }
            cursor=Math.max(cursor,page.optLong("latestSeq",cursor));
            status="PUBLICO • "+code+" • "+page.optInt("players",remotes.size()+1)+" jugadores";
        }catch(Exception e){
            status="Conexión inestable • reconectando";
        }
    }

    private void apply(JSONObject event){
        String type=event.optString("type","");
        String from=event.optString("from","");
        String name=event.optString("name","Jugador");
        JSONObject data=event.optJSONObject("data");
        if(data==null)data=new JSONObject();
        if(type.equals("POS")){
            float x=(float)data.optDouble("x",0),y=(float)data.optDouble("y",1),z=(float)data.optDouble("z",0);
            RemotePlayer p=remotes.get(from);
            if(p==null)remotes.put(from,new RemotePlayer(name,x,y,z));
            else{p.x=x;p.y=y;p.z=z;}
        }else if(type.equals("BLOCK")){
            int x=data.optInt("x"),y=data.optInt("y"),z=data.optInt("z"),block=data.optInt("type",-1);
            if(block<0)world.removeBlock(x,y,z);else world.setBlock(x,y,z,block);
        }else if(type.equals("LEAVE")){
            remotes.remove(from);
        }else if(type.equals("JOIN")){
            remotes.putIfAbsent(from,new RemotePlayer(name,0,1,0));
        }
    }

    @Override public void close(){
        running=false;
        worker.execute(()->DirectoryApi.leaveRoom(base,code,playerId,token));
        worker.shutdown();
        try{worker.awaitTermination(1200,TimeUnit.MILLISECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}
        worker.shutdownNow();
    }
}
