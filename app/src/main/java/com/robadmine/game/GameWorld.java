package com.robadmine.game;

import android.content.Context;
import java.io.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

public final class GameWorld {
    public static final int GRASS=0, DIRT=1, STONE=2, SAND=3, LOG=4, PLANKS=5,
            LEAVES=6, WATER=7, COAL_ORE=8, BRICK=9, SNOW=10, GRAVEL=11,
            COBBLE=12, BEDROCK=13, IRON_ORE=14, GLASS=15;

    public static final class Pig {
        public final float x, y, z;
        public Pig(float x,float y,float z){this.x=x;this.y=y;this.z=z;}
    }

    private final Context context;
    private final String worldName;
    private final long seed;
    private final Map<String,Integer> blocks = new ConcurrentHashMap<>();
    private final List<Pig> pigs = new ArrayList<>();
    private volatile int revision=1;

    public GameWorld(Context context,String worldName,long seed,boolean createNew) {
        this.context=context.getApplicationContext();
        this.worldName=safeName(worldName);
        this.seed=seed==0L?new Random().nextLong():seed;
        boolean loaded=!createNew && load();
        if(!loaded) generate();
    }

    public String getWorldName(){return worldName;}
    public long getSeed(){return seed;}
    public int getRevision(){return revision;}
    public List<Pig> getPigs(){return Collections.unmodifiableList(pigs);}
    private static String key(int x,int y,int z){return x+","+y+","+z;}
    public Map<String,Integer> snapshot(){return new HashMap<>(blocks);}
    public boolean hasBlock(int x,int y,int z){return blocks.containsKey(key(x,y,z));}
    public int getBlock(int x,int y,int z){Integer v=blocks.get(key(x,y,z));return v==null?-1:v;}

    public synchronized void setBlock(int x,int y,int z,int type){
        if(type<0||type>15)return;
        blocks.put(key(x,y,z),type);revision++;
    }
    public synchronized void removeBlock(int x,int y,int z){
        if(blocks.remove(key(x,y,z))!=null)revision++;
    }
    public synchronized void clear(){blocks.clear();revision++;}

    public float groundHeight(float x,float z){
        int gx=Math.round(x),gz=Math.round(z),top=Integer.MIN_VALUE;
        for(int y=-8;y<=24;y++){
            int type=getBlock(gx,y,gz);
            if(type>=0&&type!=WATER&&type!=LOG&&type!=LEAVES)top=y;
        }
        return top==Integer.MIN_VALUE?0f:top+1f;
    }

    private int terrainHeight(int x,int z){
        double broad=Math.sin((x+seed%97)*.105)*2.0+Math.cos((z-seed%71)*.12)*2.2;
        double detail=valueNoise(x,z,7)*2.8+valueNoise(x+900,z-300,3)*.75;
        return (int)Math.round(broad+detail);
    }

    private double valueNoise(int x,int z,int scale){
        int gx=Math.floorDiv(x,scale),gz=Math.floorDiv(z,scale);
        double fx=(x-Math.floorDiv(x,scale)*scale)/(double)scale;
        double fz=(z-Math.floorDiv(z,scale)*scale)/(double)scale;
        fx=fx*fx*(3-2*fx);fz=fz*fz*(3-2*fz);
        double a=hash(gx,gz),b=hash(gx+1,gz),c=hash(gx,gz+1),d=hash(gx+1,gz+1);
        double top=a+(b-a)*fx,bottom=c+(d-c)*fx;
        return (top+(bottom-top)*fz)*2.0-1.0;
    }

    private double hash(int x,int z){
        long n=seed ^ (x*0x9E3779B97F4A7C15L) ^ (z*0xC2B2AE3D27D4EB4FL);
        n=(n^(n>>>30))*0xBF58476D1CE4E5B9L;
        n=(n^(n>>>27))*0x94D049BB133111EBL;
        n^=n>>>31;
        return (n&0x7fffffffL)/(double)0x7fffffffL;
    }

    private void generate(){
        blocks.clear();pigs.clear();
        Random random=new Random(seed);
        final int radius=24;
        int[][] heights=new int[radius*2][radius*2];
        for(int x=-radius;x<radius;x++){
            for(int z=-radius;z<radius;z++){
                int h=terrainHeight(x,z);
                heights[x+radius][z+radius]=h;
                boolean beach=h<=0;
                for(int y=-6;y<=h;y++){
                    // Deterministic underground caves.
                    if(y<-1 && y> -5 && caveNoise(x,y,z)>.79)continue;
                    int type;
                    if(y==h)type=beach?SAND:GRASS;
                    else if(y>=h-2)type=beach?SAND:DIRT;
                    else {
                        double ore=hash3(x,y,z);
                        type=ore>.992?IRON_ORE:(ore>.965?COAL_ORE:STONE);
                    }
                    if(y==-6)type=BEDROCK;
                    blocks.put(key(x,y,z),type);
                }
                if(h<0){
                    for(int y=h+1;y<=1;y++)blocks.put(key(x,y,z),WATER);
                }
            }
        }

        // Trees are seeded, so players joining the same world generate the same terrain.
        for(int x=-radius+3;x<radius-3;x+=5){
            for(int z=-radius+3;z<radius-3;z+=5){
                if(random.nextFloat()>.19f)continue;
                int h=heights[x+radius][z+radius];
                if(h<1 || blocks.get(key(x,h,z))==SAND)continue;
                int trunk=3+random.nextInt(3);
                for(int y=1;y<=trunk;y++)blocks.put(key(x,h+y,z),LOG);
                for(int dx=-2;dx<=2;dx++)for(int dz=-2;dz<=2;dz++)for(int dy=trunk-1;dy<=trunk+2;dy++){
                    if(Math.abs(dx)+Math.abs(dz)+(dy==trunk+2?2:0)>5)continue;
                    String k=key(x+dx,h+dy,z+dz);
                    if(!blocks.containsKey(k))blocks.put(k,LEAVES);
                }
            }
        }

        // Small pig population. Positions are derived from the same seed on every client.
        int attempts=0;
        while(pigs.size()<14 && attempts++<400){
            int x=random.nextInt(40)-20,z=random.nextInt(40)-20;
            int h=heights[x+radius][z+radius];
            if(h>=1 && getBlock(x,h,z)==GRASS) pigs.add(new Pig(x+.5f,h+1f,z+.5f));
        }
        revision++;
    }

    private double caveNoise(int x,int y,int z){
        long n=seed ^ (x*73856093L) ^ (y*19349663L) ^ (z*83492791L);
        n=(n^(n>>>33))*0xff51afd7ed558ccdL;n=(n^(n>>>33))*0xc4ceb9fe1a85ec53L;n^=n>>>33;
        return (n&0x7fffffffL)/(double)0x7fffffffL;
    }
    private double hash3(int x,int y,int z){
        long n=seed+x*341873128712L+y*132897987541L+z*42317861L;
        n=(n^(n>>>29))*0x9E3779B97F4A7C15L;n^=n>>>32;
        return (n&0x7fffffffL)/(double)0x7fffffffL;
    }

    public synchronized void save(){
        File file=saveFile();
        try(BufferedWriter writer=new BufferedWriter(new FileWriter(file))){
            writer.write("#seed:"+seed);writer.newLine();
            for(Map.Entry<String,Integer> e:blocks.entrySet()){
                writer.write(e.getKey()+":"+e.getValue());writer.newLine();
            }
        }catch(IOException ignored){}
    }

    private boolean load(){
        File file=saveFile();
        if(!file.exists())return false;
        boolean any=false;
        try(BufferedReader reader=new BufferedReader(new FileReader(file))){
            String line;
            while((line=reader.readLine())!=null){
                if(line.startsWith("#"))continue;
                int colon=line.lastIndexOf(':');if(colon<0)continue;
                String pos=line.substring(0,colon);int type=Integer.parseInt(line.substring(colon+1));
                if(type>=0&&type<=15){blocks.put(pos,type);any=true;}
            }
        }catch(Exception e){blocks.clear();return false;}
        if(any)rebuildPigList();
        revision++;
        return any;
    }

    private void rebuildPigList(){
        Random r=new Random(seed^0x51A7L);
        for(int i=0;i<14;i++){
            int x=r.nextInt(40)-20,z=r.nextInt(40)-20;float h=groundHeight(x,z);
            if(h>0)pigs.add(new Pig(x+.5f,h,z+.5f));
        }
    }

    private File saveFile(){
        String slug=worldName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]","_");
        return new File(context.getFilesDir(),"world_"+slug+"_"+Integer.toHexString(worldName.hashCode())+"_"+Long.toHexString(seed)+".dat");
    }
    private static String safeName(String s){
        if(s==null||s.trim().isEmpty())return "Mi mundo";
        return s.trim().replaceAll("[\\p{Cntrl}/\\\\]","_").substring(0,Math.min(38,s.trim().length()));
    }
}
