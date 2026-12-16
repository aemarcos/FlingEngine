package com.robadmine.game;

import android.content.Context;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;

public final class DirectoryApi {
    private DirectoryApi(){}
    public static String getUrl(Context c){
        return c.getSharedPreferences("robadmine",0).getString("directory_url","").trim().replaceAll("/+$","");
    }
    public static void setUrl(Context c,String url){
        c.getSharedPreferences("robadmine",0).edit().putString("directory_url",url.trim().replaceAll("/+$","")).apply();
    }
    private static JSONObject request(String base,String path,JSONObject data)throws Exception{
        URL url=new URL(base+path);
        HttpURLConnection c=(HttpURLConnection)url.openConnection();
        c.setConnectTimeout(7000);c.setReadTimeout(7000);c.setRequestProperty("Accept","application/json");
        if(data!=null){
            c.setRequestMethod("POST");c.setDoOutput(true);
            c.setRequestProperty("Content-Type","application/json; charset=utf-8");
            try(OutputStream o=c.getOutputStream()){o.write(data.toString().getBytes(StandardCharsets.UTF_8));}
        }
        int code=c.getResponseCode();
        InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream();
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        if(in!=null){byte[] b=new byte[2048];int n;while((n=in.read(b))>0)out.write(b,0,n);in.close();}
        c.disconnect();
        String text=out.toString(StandardCharsets.UTF_8.name());
        if(code<200||code>=300)throw new IOException("Directorio HTTP "+code+": "+text);
        return new JSONObject(text);
    }
    private static String query(String s){try{return URLEncoder.encode(s,"UTF-8");}catch(Exception e){return "";}}
    public static JSONArray list(String base)throws Exception{
        JSONArray a=request(base,"/api/servers",null).optJSONArray("servers");
        return a==null?new JSONArray():a;
    }
    public static JSONObject createRoom(String base,String name,long seed,int max)throws Exception{
        JSONObject body=new JSONObject();body.put("name",name);body.put("seed",seed);body.put("maxPlayers",max);
        return request(base,"/api/relay/register",body);
    }
    public static JSONObject joinRoom(String base,String code,String name)throws Exception{
        JSONObject body=new JSONObject();body.put("code",code);body.put("name",name);
        return request(base,"/api/relay/join",body);
    }
    public static void sendEvent(String base,String code,String id,String token,String type,JSONObject data)throws Exception{
        JSONObject body=new JSONObject();body.put("code",code);body.put("id",id);body.put("token",token);body.put("type",type);body.put("data",data);
        request(base,"/api/relay/event",body);
    }
    public static JSONObject poll(String base,String code,String id,String token,long since)throws Exception{
        return request(base,"/api/relay/poll?code="+query(code)+"&id="+query(id)+"&token="+query(token)+"&since="+since,null);
    }
    public static void leaveRoom(String base,String code,String id,String token){
        try{JSONObject b=new JSONObject();b.put("code",code);b.put("id",id);b.put("token",token);request(base,"/api/relay/leave",b);}catch(Exception ignored){}
    }
}
