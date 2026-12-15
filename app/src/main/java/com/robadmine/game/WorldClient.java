package com.robadmine.game;
import java.io.*;import java.net.*;import java.util.*;import java.util.concurrent.*;
public final class WorldClient implements Closeable {
 private final Socket socket=new Socket();private final GameWorld world;private final Map<String,RemotePlayer> players=new ConcurrentHashMap<>();private DataInputStream in;private DataOutputStream out;private volatile boolean running=true;private volatile String status="Conectando";
 public WorldClient(String ip,int port,String name,GameWorld w)throws IOException{world=w;socket.connect(new InetSocketAddress(ip,port),6500);socket.setTcpNoDelay(true);in=new DataInputStream(new BufferedInputStream(socket.getInputStream()));out=new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));send("JOIN|"+WorldHost.enc(name));Thread t=new Thread(this::readLoop,"RobadMine-Net");t.setDaemon(true);t.start();}
 private synchronized void send(String s)throws IOException{out.writeUTF(s);out.flush();}
 public void sendPosition(float x,float y,float z){try{send("POS|"+x+"|"+y+"|"+z);}catch(IOException ignored){}}
 public void sendBlock(int x,int y,int z,int type){try{send("BLOCK|"+x+"|"+y+"|"+z+"|"+type);}catch(IOException ignored){}}
 public Map<String,RemotePlayer> getPlayers(){return players;}public String getStatus(){return status;}
 private void readLoop(){while(running)try{String[] p=in.readUTF().split("\\|");if(p[0].equals("WELCOME"))status="Conectado";else if(p[0].equals("CLEAR"))world.clear();else if(p[0].equals("PLAYER")&&p.length>=5){String n=WorldHost.dec(p[1]);players.put(n,new RemotePlayer(n,Float.parseFloat(p[2]),Float.parseFloat(p[3]),Float.parseFloat(p[4])));}else if(p[0].equals("LEFT")&&p.length>1)players.remove(WorldHost.dec(p[1]));else if(p[0].equals("BLOCK")&&p.length>=5){int x=Integer.parseInt(p[1]),y=Integer.parseInt(p[2]),z=Integer.parseInt(p[3]),v=Integer.parseInt(p[4]);if(v<0)world.removeBlock(x,y,z);else world.setBlock(x,y,z,v);}}catch(Exception e){status="Desconectado";break;}}
 public void close(){running=false;try{socket.close();}catch(IOException ignored){}}
}