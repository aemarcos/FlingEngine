package com.robadmine.game;
import android.content.Context;
import java.io.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
public final class GameWorld {
 private final Context context; private final Map<String,Integer> blocks=new ConcurrentHashMap<>(); private volatile int revision=1;
 public GameWorld(Context c){context=c.getApplicationContext();load();if(blocks.isEmpty())generate();}
 private static String k(int x,int y,int z){return x+","+y+","+z;}
 public Map<String,Integer> snapshot(){return new HashMap<>(blocks);} public int getRevision(){return revision;}
 public boolean hasBlock(int x,int y,int z){return blocks.containsKey(k(x,y,z));}
 public void setBlock(int x,int y,int z,int type){blocks.put(k(x,y,z),Math.max(0,Math.min(15,type)));revision++;}
 public void removeBlock(int x,int y,int z){if(blocks.remove(k(x,y,z))!=null)revision++;}
 public void clear(){blocks.clear();revision++;}
 public float groundHeight(float x,float z){int gx=Math.round(x),gz=Math.round(z),top=Integer.MIN_VALUE;for(int y=-4;y<12;y++)if(hasBlock(gx,y,gz))top=y;return top==Integer.MIN_VALUE?0f:top+1f;}
 private void generate(){
  Random r=new Random(4218);
  for(int x=-13;x<=13;x++)for(int z=-13;z<=13;z++){int h=Math.round((float)(Math.sin(x*.27)*Math.cos(z*.23)*1.2));for(int y=-3;y<=h;y++)blocks.put(k(x,y,z),y==h?0:(y==-3?2:1));}
  for(int[] t:new int[][]{{-6,-5},{7,-6},{-8,6},{8,7},{3,-10}}){int x=t[0],z=t[1],h=Math.round((float)(Math.sin(x*.27)*Math.cos(z*.23)*1.2));for(int y=1;y<=3;y++)blocks.put(k(x,h+y,z),6);for(int dx=-1;dx<=1;dx++)for(int dz=-1;dz<=1;dz++)for(int dy=3;dy<=4;dy++)blocks.put(k(x+dx,h+dy,z+dz),10);}
  for(int i=0;i<24;i++){int x=r.nextInt(19)-9,z=r.nextInt(19)-9,h=Math.round((float)(Math.sin(x*.27)*Math.cos(z*.23)*1.2));if(r.nextBoolean())blocks.put(k(x,h+1,z),2);}revision++;
 }
 public synchronized void save(){File f=new File(context.getFilesDir(),"robadmine_world.dat");try(BufferedWriter w=new BufferedWriter(new FileWriter(f))){for(Map.Entry<String,Integer> e:blocks.entrySet()){w.write(e.getKey()+":"+e.getValue());w.newLine();}}catch(IOException ignored){}}
 private void load(){File f=new File(context.getFilesDir(),"robadmine_world.dat");if(!f.exists())return;try(BufferedReader r=new BufferedReader(new FileReader(f))){String s;while((s=r.readLine())!=null){int i=s.lastIndexOf(':');if(i>0)blocks.put(s.substring(0,i),Integer.parseInt(s.substring(i+1)));}}catch(Exception e){blocks.clear();}}
}