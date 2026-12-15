package com.robadmine.directory;

import com.google.gson.*;
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;

public final class DirectoryServer {
 private static final Gson G=new Gson();
 private static final ConcurrentMap<String,Entry> SERVERS=new ConcurrentHashMap<>();
 private static final long TTL=100_000L;
 private static final SecureRandom RANDOM=new SecureRandom();

 static final class Entry {
  String id,token,name,ip;int port,players,maxPlayers;long lastSeen,createdAt;
  JsonObject json(){JsonObject o=new JsonObject();o.addProperty("id",id);o.addProperty("name",name);o.addProperty("ip",ip);o.addProperty("port",port);o.addProperty("players",players);o.addProperty("maxPlayers",maxPlayers);o.addProperty("lastSeen",lastSeen);o.addProperty("createdAt",createdAt);return o;}
 }
 public static void main(String[] args)throws Exception{
  int port=Integer.parseInt(System.getenv().getOrDefault("PORT","10000"));
  HttpServer s=HttpServer.create(new InetSocketAddress("0.0.0.0",port),0);
  s.createContext("/health",x->reply(x,200,"{\"status\":\"ok\"}"));
  s.createContext("/api",DirectoryServer::handle);
  s.setExecutor(Executors.newFixedThreadPool(8));s.start();
  System.out.println("RobadMine directory listening on "+port);
 }
 private static void handle(HttpExchange x)throws IOException{
  cors(x);if("OPTIONS".equalsIgnoreCase(x.getRequestMethod())){x.getResponseHeaders().set("Access-Control-Allow-Methods","GET,POST,OPTIONS");x.getResponseHeaders().set("Access-Control-Allow-Headers","Content-Type");reply(x,204,"");return;}
  String path=x.getRequestURI().getPath();
  try{
   if(path.equals("/api/servers")&&x.getRequestMethod().equalsIgnoreCase("GET")){
    cleanup();JsonArray a=new JsonArray();SERVERS.values().stream().sorted(Comparator.comparingLong((Entry e)->e.createdAt).reversed()).limit(100).forEach(e->a.add(e.json()));
    JsonObject result=new JsonObject();result.add("servers",a);reply(x,200,G.toJson(result));return;
   }
   if(path.equals("/api/register")&&x.getRequestMethod().equalsIgnoreCase("POST")){
    JsonObject b=body(x);Entry e=new Entry();e.id=UUID.randomUUID().toString();e.token=randomToken();
    e.name=safeName(b.has("name")?b.get("name").getAsString():"Servidor");e.ip=clientIp(x);
    e.port=bound(b,"port",25575,1024,65535);e.maxPlayers=bound(b,"maxPlayers",8,1,100);e.players=bound(b,"players",1,1,e.maxPlayers);
    if(e.ip.isBlank()){reply(x,400,"{\"error\":\"No se pudo detectar IP\"}");return;}
    e.createdAt=Instant.now().toEpochMilli();e.lastSeen=e.createdAt;SERVERS.put(e.id,e);
    JsonObject out=new JsonObject();out.addProperty("id",e.id);out.addProperty("token",e.token);reply(x,201,G.toJson(out));return;
   }
   if(path.equals("/api/heartbeat")&&x.getRequestMethod().equalsIgnoreCase("POST")){
    JsonObject b=body(x);Entry e=SERVERS.get(str(b,"id"));if(e==null||!constantEquals(e.token,str(b,"token"))){reply(x,404,"{\"error\":\"Registro no encontrado\"}");return;}
    e.players=bound(b,"players",e.players,1,e.maxPlayers);e.lastSeen=System.currentTimeMillis();reply(x,200,"{\"ok\":true}");return;
   }
   if(path.equals("/api/remove")&&x.getRequestMethod().equalsIgnoreCase("POST")){
    JsonObject b=body(x);String id=str(b,"id");Entry e=SERVERS.get(id);if(e!=null&&constantEquals(e.token,str(b,"token")))SERVERS.remove(id);
    reply(x,200,"{\"ok\":true}");return;
   }
   reply(x,404,"{\"error\":\"Ruta desconocida\"}");
  }catch(Exception e){reply(x,400,"{\"error\":\"Solicitud no válida\"}");}
 }
 private static void cleanup(){long now=System.currentTimeMillis();SERVERS.entrySet().removeIf(e->now-e.getValue().lastSeen>TTL);}
 private static JsonObject body(HttpExchange x)throws IOException{try(InputStream in=x.getRequestBody()){JsonElement v=JsonParser.parseString(new String(in.readAllBytes(),StandardCharsets.UTF_8));if(!v.isJsonObject())throw new IllegalArgumentException();return v.getAsJsonObject();}}
 private static String str(JsonObject o,String k){return o.has(k)?o.get(k).getAsString():"";}
 private static int bound(JsonObject o,String k,int fallback,int min,int max){int v=o.has(k)?o.get(k).getAsInt():fallback;return Math.max(min,Math.min(max,v));}
 private static String safeName(String s){if(s==null)return "Servidor";s=s.replaceAll("[\\p{Cntrl}<>]","").trim();if(s.isBlank())s="Servidor";return s.substring(0,Math.min(36,s.length()));}
 private static String clientIp(HttpExchange x){String f=x.getRequestHeaders().getFirst("X-Forwarded-For");if(f!=null&&!f.isBlank())return f.split(",")[0].trim();return x.getRemoteAddress().getAddress().getHostAddress();}
 private static String randomToken(){byte[] b=new byte[24];RANDOM.nextBytes(b);return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
 private static boolean constantEquals(String a,String b){if(a==null||b==null)return false;return java.security.MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8),b.getBytes(StandardCharsets.UTF_8));}
 private static void cors(HttpExchange x){x.getResponseHeaders().set("Access-Control-Allow-Origin","*");x.getResponseHeaders().set("Vary","Origin");x.getResponseHeaders().set("Cache-Control","no-store");}
 private static void reply(HttpExchange x,int code,String text)throws IOException{
  byte[] b=text.getBytes(StandardCharsets.UTF_8);x.getResponseHeaders().set("Content-Type","application/json; charset=utf-8");
  if(code==204)x.sendResponseHeaders(code,-1);else{x.sendResponseHeaders(code,b.length);try(OutputStream o=x.getResponseBody()){o.write(b);}}x.close();
 }
}
