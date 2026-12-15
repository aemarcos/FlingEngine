package com.robadmine.game;
import android.content.Context;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
public final class DirectoryApi {
 private DirectoryApi(){}
 public static String getUrl(Context c){return c.getSharedPreferences("robadmine",0).getString("directory_url","").trim().replaceAll("/+$","");}
 public static void setUrl(Context c,String s){c.getSharedPreferences("robadmine",0).edit().putString("directory_url",s.trim().replaceAll("/+$","")).apply();}
 private static JSONObject request(String base,String path,JSONObject data)throws Exception{
  HttpURLConnection c=(HttpURLConnection)new URL(base+path).openConnection();c.setConnectTimeout(7000);c.setReadTimeout(7000);c.setRequestProperty("Accept","application/json");
  if(data!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json; charset=utf-8");try(OutputStream o=c.getOutputStream()){o.write(data.toString().getBytes(StandardCharsets.UTF_8));}}
  int code=c.getResponseCode();InputStream in=code>=200&&code<300?c.getInputStream():c.getErrorStream();ByteArrayOutputStream b=new ByteArrayOutputStream();if(in!=null){byte[] a=new byte[2048];int n;while((n=in.read(a))>0)b.write(a,0,n);in.close();}c.disconnect();String text=b.toString(StandardCharsets.UTF_8.name());if(code<200||code>=300)throw new IOException("HTTP "+code+" "+text);return new JSONObject(text);
 }
 public static JSONArray list(String base)throws Exception{JSONArray a=request(base,"/api/servers",null).optJSONArray("servers");return a==null?new JSONArray():a;}
 public static JSONObject register(String base,String name,int port,int max)throws Exception{JSONObject j=new JSONObject();j.put("name",name);j.put("port",port);j.put("maxPlayers",max);j.put("players",1);return request(base,"/api/register",j);}
 public static void heartbeat(String base,String id,String token,int players)throws Exception{JSONObject j=new JSONObject();j.put("id",id);j.put("token",token);j.put("players",players);request(base,"/api/heartbeat",j);}
 public static void remove(String base,String id,String token){try{JSONObject j=new JSONObject();j.put("id",id);j.put("token",token);request(base,"/api/remove",j);}catch(Exception ignored){}}
}