package com.robadmine.game;
import java.io.*;import java.net.*;import java.nio.charset.StandardCharsets;import java.util.*;import java.util.concurrent.*;
public final class WorldHost implements Closeable {
 public static final int PORT=25575;private final GameWorld world;private final ServerSocket server;private final ExecutorService pool=Executors.newCachedThreadPool();private final Set<Client> clients=ConcurrentHashMap.newKeySet();private final Map<String,RemotePlayer> players=new ConcurrentHashMap<>();private volatile boolean running=true;
 public WorldHost(GameWorld w)throws IOException{world=w;server=new ServerSocket();server.setReuseAddress(true);server.bind(new InetSocketAddress(PORT),16);pool.execute(this::acceptLoop);}
 public int getPort(){return server.getLocalPort();}public int getPlayerCount(){return players.size()+1;}public Map<String,RemotePlayer> getPlayers(){return players;}
 private void acceptLoop(){while(running)try{Socket s=server.accept();s.setTcpNoDelay(true);Client c=new Client(s);clients.add(c);pool.execute(c);}catch(IOException e){if(running)e.printStackTrace();}}
 public void updateHost(float x,float y,float z){players.put("Host",new RemotePlayer("Host",x,y,z));broadcast("PLAYER|SG9zdA|"+x+"|"+y+"|"+z);}
 public void blockChanged(int x,int y,int z,int type){broadcast("BLOCK|"+x+"|"+y+"|"+z+"|"+type);}
 private void broadcast(String s){for(Client c:clients)c.send(s);}
 private final class Client implements Runnable {
  final Socket socket;DataInputStream in;DataOutputStream out;String name="Jugador";Client(Socket s){socket=s;}
  synchronized void send(String s){try{if(out!=null){out.writeUTF(s);out.flush();}}catch(IOException ignored){}}
  public void run(){try(Socket ignored=socket){in=new DataInputStream(new BufferedInputStream(socket.getInputStream()));out=new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
   while(running){String[] p=in.readUTF().split("\\|");if(p[0].equals("JOIN")&&p.length>1){name=dec(p[1]);send("WELCOME");send("CLEAR");for(Map.Entry<String,Integer> e:world.snapshot().entrySet()){String[] c=e.getKey().split(",");send("BLOCK|"+c[0]+"|"+c[1]+"|"+c[2]+"|"+e.getValue());}for(RemotePlayer rp:players.values())if(!rp.name.equals("Host"))send("PLAYER|"+enc(rp.name)+"|"+rp.x+"|"+rp.y+"|"+rp.z);}
   else if(p[0].equals("POS")&&p.length>=4){float x=Float.parseFloat(p[1]),y=Float.parseFloat(p[2]),z=Float.parseFloat(p[3]);players.put(name,new RemotePlayer(name,x,y,z));broadcast("PLAYER|"+enc(name)+"|"+x+"|"+y+"|"+z);}
   else if(p[0].equals("BLOCK")&&p.length>=5){int x=Integer.parseInt(p[1]),y=Integer.parseInt(p[2]),z=Integer.parseInt(p[3]),v=Integer.parseInt(p[4]);if(v<0)world.removeBlock(x,y,z);else world.setBlock(x,y,z,v);broadcast(String.join("|",p));}}
  }catch(Exception ignored){}finally{clients.remove(this);players.remove(name);broadcast("LEFT|"+enc(name));}}
 }
 static String enc(String s){return Base64.getUrlEncoder().withoutPadding().encodeToString(s.getBytes(StandardCharsets.UTF_8));}
 static String dec(String s){try{return new String(Base64.getUrlDecoder().decode(s),StandardCharsets.UTF_8);}catch(Exception e){return "Jugador";}}
 public void close(){running=false;try{server.close();}catch(IOException ignored){}for(Client c:clients)try{c.socket.close();}catch(IOException ignored){}pool.shutdownNow();}
}