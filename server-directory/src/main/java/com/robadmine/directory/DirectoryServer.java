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
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final ConcurrentMap<String,Room> ROOMS=new ConcurrentHashMap<>();
    private static final long ROOM_TTL=90_000L;
    private static final int EVENT_LIMIT=1800;

    private static final class Player {
        String id,name,token;
        float x,y,z,yaw;
        long lastSeen;
        boolean host;
        JsonObject publicJson(){
            JsonObject o=new JsonObject();o.addProperty("id",id);o.addProperty("name",name);
            o.addProperty("x",x);o.addProperty("y",y);o.addProperty("z",z);o.addProperty("yaw",yaw);
            return o;
        }
    }
    private static final class Room {
        String code,name;
        long seed,lastSeen,nextSeq=1;
        int maxPlayers;
        final LinkedHashMap<String,Player> players=new LinkedHashMap<>();
        final ArrayList<JsonObject> events=new ArrayList<>();
        synchronized JsonObject publicJson(){
            JsonObject o=new JsonObject();o.addProperty("id",code);o.addProperty("code",code);
            o.addProperty("name",name);o.addProperty("players",players.size());o.addProperty("maxPlayers",maxPlayers);
            o.addProperty("seed",seed);o.addProperty("mode","relay");o.addProperty("public",true);
            return o;
        }
        synchronized void event(String from,String type,JsonObject data){
            Player p=players.get(from);
            JsonObject e=new JsonObject();e.addProperty("seq",nextSeq++);e.addProperty("from",from);
            e.addProperty("name",p==null?"Jugador":p.name);e.addProperty("type",type);e.add("data",data==null?new JsonObject():data);
            events.add(e);
            while(events.size()>EVENT_LIMIT)events.remove(0);
        }
    }

    public static void main(String[] args)throws Exception{
        int port=Integer.parseInt(System.getenv().getOrDefault("PORT","10000"));
        HttpServer server=HttpServer.create(new InetSocketAddress("0.0.0.0",port),0);
        server.createContext("/health",x->reply(x,200,json("status","ok")));
        server.createContext("/api",DirectoryServer::handle);
        server.setExecutor(Executors.newFixedThreadPool(12));
        server.start();
        System.out.println("RobadMine public relay directory listening on "+port);
    }

    private static void handle(HttpExchange x)throws IOException{
        cors(x);
        if("OPTIONS".equalsIgnoreCase(x.getRequestMethod())){
            x.getResponseHeaders().set("Access-Control-Allow-Methods","GET,POST,OPTIONS");
            x.getResponseHeaders().set("Access-Control-Allow-Headers","Content-Type");
            reply(x,204,"");return;
        }
        String path=x.getRequestURI().getPath();
        try{
            if(path.equals("/api/servers")&&method(x,"GET")){listServers(x);return;}
            if(path.equals("/api/relay/register")&&method(x,"POST")){register(x);return;}
            if(path.equals("/api/relay/join")&&method(x,"POST")){join(x);return;}
            if(path.equals("/api/relay/event")&&method(x,"POST")){sendEvent(x);return;}
            if(path.equals("/api/relay/poll")&&method(x,"GET")){poll(x);return;}
            if(path.equals("/api/relay/leave")&&method(x,"POST")){leave(x);return;}
            reply(x,404,"{\"error\":\"Ruta desconocida\"}");
        }catch(Exception e){
            reply(x,400,"{\"error\":\"Solicitud no válida\"}");
        }
    }

    private static boolean method(HttpExchange x,String m){return m.equalsIgnoreCase(x.getRequestMethod());}
    private static void listServers(HttpExchange x)throws IOException{
        cleanup();
        JsonArray list=new JsonArray();
        for(Room room:ROOMS.values())synchronized(room){list.add(room.publicJson());}
        JsonObject out=new JsonObject();out.add("servers",list);
        reply(x,200,G.toJson(out));
    }

    private static void register(HttpExchange x)throws IOException{
        JsonObject body=body(x);
        Room room=new Room();
        room.name=safeName(str(body,"name","Mundo público"));
        room.seed=body.has("seed")?body.get("seed").getAsLong():new Random().nextLong();
        room.maxPlayers=bounded(body,"maxPlayers",8,2,20);
        room.code=makeCode();
        room.lastSeen=System.currentTimeMillis();

        Player host=new Player();host.id="host";host.name="Anfitrión";host.token=token();
        host.host=true;host.lastSeen=room.lastSeen;
        room.players.put(host.id,host);
        while(ROOMS.putIfAbsent(room.code,room)!=null)room.code=makeCode();

        JsonObject result=new JsonObject();result.addProperty("code",room.code);
        result.addProperty("id",host.id);result.addProperty("token",host.token);result.addProperty("seed",room.seed);
        reply(x,201,G.toJson(result));
    }

    private static void join(HttpExchange x)throws IOException{
        JsonObject b=body(x);String code=str(b,"code","").toUpperCase(Locale.ROOT);
        Room room=ROOMS.get(code);
        if(room==null){reply(x,404,"{\"error\":\"Ese servidor ya no está activo\"}");return;}
        synchronized(room){
            if(System.currentTimeMillis()-room.lastSeen>ROOM_TTL){ROOMS.remove(code);reply(x,404,"{\"error\":\"El anfitrión se desconectó\"}");return;}
            if(room.players.size()>=room.maxPlayers){reply(x,409,"{\"error\":\"Servidor lleno\"}");return;}
            Player p=new Player();p.id=UUID.randomUUID().toString().replace("-","").substring(0,16);
            p.name=safeName(str(b,"name","Jugador"));p.token=token();p.lastSeen=System.currentTimeMillis();
            room.players.put(p.id,p);room.event(p.id,"JOIN",new JsonObject());
            JsonObject out=new JsonObject();out.addProperty("code",room.code);out.addProperty("id",p.id);
            out.addProperty("token",p.token);out.addProperty("seed",room.seed);
            JsonArray existing=new JsonArray();
            for(Player other:room.players.values())if(!other.id.equals(p.id))existing.add(other.publicJson());
            out.add("players",existing);
            reply(x,201,G.toJson(out));
        }
    }

    private static void sendEvent(HttpExchange x)throws IOException{
        JsonObject b=body(x);Room room=ROOMS.get(str(b,"code","").toUpperCase(Locale.ROOT));
        if(room==null){reply(x,404,"{\"error\":\"Servidor no encontrado\"}");return;}
        synchronized(room){
            Player p=authorized(room,str(b,"id",""),str(b,"token",""));
            if(p==null){reply(x,403,"{\"error\":\"Sesión no válida\"}");return;}
            String type=str(b,"type","");
            if(!Arrays.asList("POS","BLOCK","CHAT","MOBS").contains(type)){reply(x,400,"{\"error\":\"Evento no permitido\"}");return;}
            JsonObject data=b.has("data")&&b.get("data").isJsonObject()?b.getAsJsonObject("data"):new JsonObject();
            if(type.equals("POS")){
                p.x=(float)number(data,"x",p.x);p.y=(float)number(data,"y",p.y);p.z=(float)number(data,"z",p.z);
                p.yaw=(float)number(data,"yaw",p.yaw);
                if(data.has("name"))p.name=safeName(str(data,"name",p.name));
            }
            p.lastSeen=System.currentTimeMillis();
            if(p.host)room.lastSeen=p.lastSeen;
            room.event(p.id,type,data);
        }
        reply(x,200,"{\"ok\":true}");
    }

    private static void poll(HttpExchange x)throws IOException{
        Map<String,String> q=parseQuery(x.getRequestURI().getRawQuery());
        String code=q.getOrDefault("code","").toUpperCase(Locale.ROOT);
        Room room=ROOMS.get(code);
        if(room==null){reply(x,404,"{\"error\":\"Servidor cerrado\"}");return;}
        synchronized(room){
            String id=q.getOrDefault("id",""),token=q.getOrDefault("token","");
            Player p=authorized(room,id,token);
            if(p==null){reply(x,403,"{\"error\":\"Sesión caducada\"}");return;}
            long since=parseLong(q.get("since"),0);
            p.lastSeen=System.currentTimeMillis();if(p.host)room.lastSeen=p.lastSeen;
            JsonArray events=new JsonArray();
            for(JsonObject e:room.events){
                if(e.get("seq").getAsLong()>since&&!e.get("from").getAsString().equals(id)){
                    events.add(e);if(events.size()>=120)break;
                }
            }
            JsonObject out=new JsonObject();out.add("events",events);out.addProperty("players",room.players.size());
            out.addProperty("serverTime",System.currentTimeMillis());
            out.addProperty("latestSeq",room.nextSeq-1);
            reply(x,200,G.toJson(out));
        }
    }

    private static void leave(HttpExchange x)throws IOException{
        JsonObject b=body(x);String code=str(b,"code","").toUpperCase(Locale.ROOT);
        Room room=ROOMS.get(code);if(room==null){reply(x,200,"{\"ok\":true}");return;}
        synchronized(room){
            String id=str(b,"id","");Player p=authorized(room,id,str(b,"token",""));
            if(p==null){reply(x,200,"{\"ok\":true}");return;}
            if(p.host){
                ROOMS.remove(code);
            }else{
                room.players.remove(id);room.event(id,"LEAVE",new JsonObject());
            }
        }
        reply(x,200,"{\"ok\":true}");
    }

    private static Player authorized(Room room,String id,String token){
        Player p=room.players.get(id);
        if(p==null||!constantEquals(p.token,token))return null;
        return p;
    }
    private static void cleanup(){
        long now=System.currentTimeMillis();
        for(Room r:ROOMS.values())if(now-r.lastSeen>ROOM_TTL)ROOMS.remove(r.code,r);
    }
    private static JsonObject body(HttpExchange x)throws IOException{
        try(InputStream in=x.getRequestBody()){
            JsonElement e=JsonParser.parseString(new String(in.readAllBytes(),StandardCharsets.UTF_8));
            if(!e.isJsonObject())throw new IllegalArgumentException("Object required");
            return e.getAsJsonObject();
        }
    }
    private static Map<String,String> parseQuery(String raw){
        Map<String,String> result=new HashMap<>();if(raw==null)return result;
        for(String pair:raw.split("&")){
            String[] p=pair.split("=",2);
            try{result.put(URLDecoder.decode(p[0],"UTF-8"),p.length>1?URLDecoder.decode(p[1],"UTF-8"):"");}
            catch(Exception ignored){}
        }return result;
    }
    private static int bounded(JsonObject o,String k,int d,int min,int max){int n=o.has(k)?o.get(k).getAsInt():d;return Math.max(min,Math.min(max,n));}
    private static double number(JsonObject o,String k,double d){return o.has(k)?o.get(k).getAsDouble():d;}
    private static long parseLong(String s,long d){try{return Long.parseLong(s);}catch(Exception e){return d;}}
    private static String str(JsonObject o,String k,String d){return o.has(k)?o.get(k).getAsString():d;}
    private static String safeName(String s){
        if(s==null)s="Mundo";s=s.replaceAll("[\\p{Cntrl}<>]","").trim();
        if(s.isEmpty())s="Mundo";return s.substring(0,Math.min(36,s.length()));
    }
    private static String makeCode(){
        final String chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        StringBuilder b=new StringBuilder(6);for(int i=0;i<6;i++)b.append(chars.charAt(RANDOM.nextInt(chars.length())));
        return b.toString();
    }
    private static String token(){byte[] b=new byte[24];RANDOM.nextBytes(b);return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    private static boolean constantEquals(String a,String b){
        return a!=null&&b!=null&&java.security.MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8),b.getBytes(StandardCharsets.UTF_8));
    }
    private static String json(String k,String v){JsonObject o=new JsonObject();o.addProperty(k,v);return G.toJson(o);}
    private static void cors(HttpExchange x){
        x.getResponseHeaders().set("Access-Control-Allow-Origin","*");
        x.getResponseHeaders().set("Vary","Origin");x.getResponseHeaders().set("Cache-Control","no-store");
    }
    private static void reply(HttpExchange x,int code,String text)throws IOException{
        byte[] data=text.getBytes(StandardCharsets.UTF_8);x.getResponseHeaders().set("Content-Type","application/json; charset=utf-8");
        if(code==204)x.sendResponseHeaders(code,-1);
        else{x.sendResponseHeaders(code,data.length);try(OutputStream out=x.getResponseBody()){out.write(data);}}
        x.close();
    }
}
