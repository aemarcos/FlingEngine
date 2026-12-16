package com.robadmine.game;

import android.content.Context;
import java.io.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

public final class GameWorld {
    public static final int GRASS=0, DIRT=1, STONE=2, SAND=3, LOG=4, PLANKS=5,
            LEAVES=6, WATER=7, COAL_ORE=8, BRICK=9, SNOW=10, GRAVEL=11,
            COBBLE=12, BEDROCK=13, IRON_ORE=14, GLASS=15;
    public static final int WORLD_RADIUS=32;

    private final Context context;
    private final String worldName;
    private final long seed;
    private final Map<String,Integer> blocks=new ConcurrentHashMap<>();
    private final List<MobEntity> entities=new CopyOnWriteArrayList<>();
    private volatile int revision=1;

    public GameWorld(Context context,String worldName,long seed,boolean createNew) {
        this.context=context.getApplicationContext();
        this.worldName=safeName(worldName);
        this.seed=seed==0L?new Random().nextLong():seed;
        boolean loaded=!createNew&&load();
        if(!loaded)generate();
    }

    public String getWorldName(){return worldName;}
    public long getSeed(){return seed;}
    public int getRevision(){return revision;}
    public Map<String,Integer> snapshot(){return new HashMap<>(blocks);}
    public List<MobEntity> getEntities(){return entities;}
    public MobEntity findEntity(String id){
        for(MobEntity entity:entities)if(entity.id.equals(id))return entity;
        return null;
    }
    private static String key(int x,int y,int z){return x+","+y+","+z;}
    public boolean hasBlock(int x,int y,int z){return blocks.containsKey(key(x,y,z));}
    public int getBlock(int x,int y,int z){Integer v=blocks.get(key(x,y,z));return v==null?-1:v;}

    public synchronized void setBlock(int x,int y,int z,int type){
        if(type<0||type>15)return;
        blocks.put(key(x,y,z),type);revision++;
    }
    public synchronized void removeBlock(int x,int y,int z){
        if(blocks.remove(key(x,y,z))!=null)revision++;
    }
    public synchronized void clear(){blocks.clear();entities.clear();revision++;}

    public float groundHeight(float x,float z){
        int gx=Math.round(x),gz=Math.round(z);
        int base=terrainHeight(gx,gz);
        return base+1f;
    }

    public void tickEntities(float deltaSeconds){
        for(MobEntity entity:entities)entity.tick(this,deltaSeconds);
    }

    public boolean collidesAt(float x,float feetY,float z){
        int minX=(int)Math.floor(x-.28f),maxX=(int)Math.floor(x+.28f);
        int minZ=(int)Math.floor(z-.28f),maxZ=(int)Math.floor(z+.28f);
        int minY=(int)Math.floor(feetY+.06f),maxY=(int)Math.floor(feetY+1.78f);
        for(int bx=minX;bx<=maxX;bx++)for(int bz=minZ;bz<=maxZ;bz++)for(int by=minY;by<=maxY;by++){
            int type=getBlock(bx,by,bz);
            if(type>=0&&type!=WATER)return true;
        }
        return false;
    }

    private double hash(int x,int z){
        long n=seed^(x*0x9E3779B97F4A7C15L)^(z*0xC2B2AE3D27D4EB4FL);
        n=(n^(n>>>30))*0xBF58476D1CE4E5B9L;
        n=(n^(n>>>27))*0x94D049BB133111EBL;n^=n>>>31;
        return (n&0x7fffffffL)/(double)0x7fffffffL;
    }
    private double noise(int x,int z,int scale){
        int gx=Math.floorDiv(x,scale),gz=Math.floorDiv(z,scale);
        double fx=(x-gx*scale)/(double)scale,fz=(z-gz*scale)/(double)scale;
        fx=fx*fx*(3-2*fx);fz=fz*fz*(3-2*fz);
        double a=hash(gx,gz),b=hash(gx+1,gz),c=hash(gx,gz+1),d=hash(gx+1,gz+1);
        return (a+(b-a)*fx+((c+(d-c)*fx)-(a+(b-a)*fx))*fz)*2-1;
    }
    private int biomeAt(int x,int z){
        double moisture=noise(x+700,z-400,17);
        double heat=noise(x-300,z+900,23);
        if(heat>.48)return 1; // dry savanna/desert
        if(heat<-.58)return 2; // cold highlands
        if(moisture>.16)return 3; // forest
        return 0; // plains
    }
    private int terrainHeight(int x,int z){
        int biome=biomeAt(x,z);
        double broad=noise(x,z,17)*3.8+noise(x+140,z-220,8)*1.35;
        if(biome==2)broad+=Math.abs(noise(x-80,z+90,11))*5.5;
        if(biome==1)broad*=.46;
        return (int)Math.round(broad);
    }
    private double caveNoise(int x,int y,int z){
        long n=seed^(x*73856093L)^(y*19349663L)^(z*83492791L);
        n=(n^(n>>>33))*0xff51afd7ed558ccdL;n=(n^(n>>>33))*0xc4ceb9fe1a85ec53L;n^=n>>>33;
        return (n&0x7fffffffL)/(double)0x7fffffffL;
    }
    private double oreNoise(int x,int y,int z){
        long n=seed+x*341873128712L+y*132897987541L+z*42317861L;
        n=(n^(n>>>29))*0x9E3779B97F4A7C15L;n^=n>>>32;
        return (n&0x7fffffffL)/(double)0x7fffffffL;
    }

    private void generate(){
        blocks.clear();entities.clear();
        Random random=new Random(seed);
        int r=WORLD_RADIUS;
        int[][] heights=new int[r*2][r*2];
        int[][] biomes=new int[r*2][r*2];

        for(int x=-r;x<r;x++){
            for(int z=-r;z<r;z++){
                int h=terrainHeight(x,z),biome=biomeAt(x,z);
                heights[x+r][z+r]=h;biomes[x+r][z+r]=biome;
                for(int y=-8;y<=h;y++){
                    if(y<-1&&y>-6&&caveNoise(x,y,z)>.82)continue;
                    int type;
                    if(y==h){
                        type=biome==1?SAND:(biome==2?SNOW:(h<=-1?SAND:GRASS));
                    }else if(y>=h-3){
                        type=biome==1?SAND:(biome==2?STONE:DIRT);
                    }else{
                        double ore=oreNoise(x,y,z);
                        type=ore>.994?IRON_ORE:(ore>.966?COAL_ORE:STONE);
                    }
                    if(y==-8)type=BEDROCK;
                    blocks.put(key(x,y,z),type);
                }
                if(h<1&&biome!=1){
                    for(int y=h+1;y<=1;y++)blocks.put(key(x,y,z),WATER);
                }
            }
        }

        // Forests, sparse plains groves and snowy pine stands.
        for(int x=-r+3;x<r-3;x+=3){
            for(int z=-r+3;z<r-3;z+=3){
                int biome=biomes[x+r][z+r],h=heights[x+r][z+r];
                float chance=biome==3?.58f:(biome==2?.24f:(biome==0?.12f:.025f));
                if(random.nextFloat()>chance||h<0)continue;
                if(getBlock(x,h,z)!=GRASS&&getBlock(x,h,z)!=SNOW)continue;
                int trunk=biome==2?4+random.nextInt(3):3+random.nextInt(3);
                for(int y=1;y<=trunk;y++)blocks.put(key(x,h+y,z),LOG);
                int canopy=biome==2?2:2+random.nextInt(2);
                for(int dx=-canopy;dx<=canopy;dx++)for(int dz=-canopy;dz<=canopy;dz++){
                    for(int dy=trunk-1;dy<=trunk+2;dy++){
                        if(Math.abs(dx)+Math.abs(dz)+(dy==trunk+2?2:0)>canopy*2+1)continue;
                        String k=key(x+dx,h+dy,z+dz);
                        if(!blocks.containsKey(k))blocks.put(k,LEAVES);
                    }
                }
            }
        }

        // A small generated village with paths, homes, windows and a central bell tower.
        generateVillage(heights,biomes,random);

        // Wildlife is seeded so every player joining a world sees the same starting population.
        spawnWildlife(random,heights,biomes);
        revision++;
    }

    private void generateVillage(int[][] heights,int[][] biomes,Random random){
        int centerH=heights[WORLD_RADIUS][WORLD_RADIUS];
        if(centerH<0)return;
        // Stone/gravel paths from the village square to five homes.
        for(int x=-9;x<=9;x++)for(int z=-2;z<=2;z++){
            if(Math.abs(x)>8)continue;
            blocks.put(key(x,centerH,z),COBBLE);
        }
        for(int z=-9;z<=9;z++)for(int x=-2;x<=2;x++){
            if(Math.abs(z)>8)continue;
            blocks.put(key(x,centerH,z),COBBLE);
        }
        int[][] homes={{-7,-7},{7,-7},{-7,7},{7,7},{0,-11}};
        String[] jobs={"Granjero","Bibliotecario","Herrero","Aldeano","Cartógrafo"};
        for(int i=0;i<homes.length;i++){
            int hx=homes[i][0],hz=homes[i][1],floor=heights[hx+WORLD_RADIUS][hz+WORLD_RADIUS];
            if(floor<0)continue;
            buildHouse(hx,hz,floor,i);
        }
        spawnVillagers(centerH);
    }

    private void buildHouse(int x,int z,int y,int style){
        int wall=style==2?COBBLE:PLANKS;
        int roof=style==2?BRICK:(style==4?COBBLE:LOG);
        for(int dx=-3;dx<=3;dx++)for(int dz=-3;dz<=3;dz++){
            blocks.put(key(x+dx,y,z+dz),style==2?COBBLE:PLANKS);
            for(int dy=1;dy<=4;dy++){
                boolean edge=Math.abs(dx)==3||Math.abs(dz)==3;
                if(edge)blocks.put(key(x+dx,y+dy,z+dz),wall);
            }
        }
        // Window openings.
        blocks.remove(key(x-3,y+2,z));blocks.put(key(x-3,y+2,z+1),GLASS);
        blocks.remove(key(x+3,y+2,z));blocks.put(key(x+3,y+2,z+1),GLASS);
        // Doorway.
        blocks.remove(key(x,y+1,z-3));blocks.remove(key(x,y+2,z-3));
        for(int dy=0;dy<3;dy++)for(int dx=-3;dx<=3;dx++){
            blocks.put(key(x+dx,y+5+Math.abs(dx)/2,z-3),roof);
            blocks.put(key(x+dx,y+5+Math.abs(dx)/2,z+3),roof);
        }
        for(int dz=-2;dz<=2;dz++)for(int dx=-2;dx<=2;dx++){
            if(Math.abs(dx)+Math.abs(dz)<4)blocks.put(key(x+dx,y+5+Math.abs(dx)/2+Math.abs(dz)/2,z+dz),roof);
        }
        // A warm-lit looking floor pattern and simple hearth.
        blocks.put(key(x,y+1,z),BRICK);
        blocks.put(key(x+1,y+1,z+1),COBBLE);
    }

    private void spawnWildlife(Random random,int[][] heights,int[][] biomes){
        int counts[]={6,7,7,8,4}; // pigs, cows, sheep, chickens, horses
        int[] types={MobEntity.PIG,MobEntity.COW,MobEntity.SHEEP,MobEntity.CHICKEN,MobEntity.HORSE};
        String[] names={"Cerdo","Vaca","Oveja","Gallina","Caballo"};
        for(int group=0;group<types.length;group++){
            int made=0,tries=0;
            while(made<counts[group]&&tries++<500){
                int x=random.nextInt(52)-26,z=random.nextInt(52)-26;
                int h=heights[x+WORLD_RADIUS][z+WORLD_RADIUS],biome=biomes[x+WORLD_RADIUS][z+WORLD_RADIUS];
                if(h<1||getBlock(x,h,z)!=GRASS)continue;
                if(group==4&&biome==1)continue;
                String id=names[group].toLowerCase(Locale.ROOT)+"_"+made;
                entities.add(new MobEntity(id,types[group],names[group],"",x+.5f,h+1,z+.5f,
                        seed+group*900L+made*31L));
                made++;
            }
        }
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
        File file=saveFile();if(!file.exists())return false;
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
        if(any)rebuildEntities();
        revision++;return any;
    }
    private void spawnVillagers(int centerH){
        int[][] homes={{-7,-7},{7,-7},{-7,7},{7,7},{0,-11}};
        String[] jobs={"Granjero","Bibliotecario","Herrero","Aldeano","Cartógrafo"};
        for(int i=0;i<homes.length;i++){
            int hx=homes[i][0],hz=homes[i][1];
            float vx=hx+(i%2==0?0:1),vz=hz-4;
            float floor=groundHeight(vx,vz);
            entities.add(new MobEntity("villager_"+i,MobEntity.VILLAGER,"Aldeano "+(i+1),jobs[i],
                    vx,floor,vz,seed+1000+i));
        }
        entities.add(new MobEntity("villager_5",MobEntity.VILLAGER,"Aldeano 6","Pastor",-2,
                groundHeight(-2,3),3,seed+1600));
        entities.add(new MobEntity("villager_6",MobEntity.VILLAGER,"Aldeano 7","Armero",2,
                groundHeight(2,-3),-3,seed+1700));
    }
    private void rebuildEntities(){
        entities.clear();
        Random random=new Random(seed);
        int[][] heights=new int[WORLD_RADIUS*2][WORLD_RADIUS*2];
        int[][] biomes=new int[WORLD_RADIUS*2][WORLD_RADIUS*2];
        for(int x=-WORLD_RADIUS;x<WORLD_RADIUS;x++)for(int z=-WORLD_RADIUS;z<WORLD_RADIUS;z++){
            heights[x+WORLD_RADIUS][z+WORLD_RADIUS]=terrainHeight(x,z);
            biomes[x+WORLD_RADIUS][z+WORLD_RADIUS]=biomeAt(x,z);
        }
        spawnVillagers(heights[WORLD_RADIUS][WORLD_RADIUS]);
        spawnWildlife(random,heights,biomes);
    }
    private File saveFile(){
        String slug=worldName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]","_");
        return new File(context.getFilesDir(),"world_"+slug+"_"+Integer.toHexString(worldName.hashCode())+"_"+Long.toHexString(seed)+".dat");
    }
    private static String safeName(String s){
        if(s==null||s.trim().isEmpty())return "Mi mundo";
        String clean=s.trim().replaceAll("[\\p{Cntrl}/\\\\]","_");
        return clean.substring(0,Math.min(38,clean.length()));
    }
}
