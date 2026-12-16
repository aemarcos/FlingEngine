package com.robadmine.game;

import android.content.Context;
import java.util.*;

public final class Inventory {
    public static final int SIZE=36, HOTBAR=9, STACK=64;
    private final int[] item=new int[SIZE], count=new int[SIZE];
    private int selected=0;
    private final Context context;

    public Inventory(Context c){
        context=c.getApplicationContext();
        boolean found=false;
        for(int i=0;i<SIZE;i++){
            item[i]=c.getSharedPreferences("robadmine_inventory",0).getInt("item_"+i,-1);
            count[i]=c.getSharedPreferences("robadmine_inventory",0).getInt("count_"+i,0);
            if(item[i]>=0&&count[i]>0)found=true;
        }
        selected=c.getSharedPreferences("robadmine_inventory",0).getInt("selected",0);
        if(!found){
            int[] starter={GameWorld.GRASS,GameWorld.DIRT,GameWorld.STONE,GameWorld.SAND,GameWorld.LOG,
                    GameWorld.PLANKS,GameWorld.LEAVES,GameWorld.COBBLE,GameWorld.BRICK};
            for(int i=0;i<starter.length;i++){item[i]=starter[i];count[i]=32;}
            save();
        }
    }
    public synchronized int getSelected(){return selected;}
    public synchronized void select(int slot){selected=Math.max(0,Math.min(HOTBAR-1,slot));save();}
    public synchronized int getItem(int slot){return item[slot];}
    public synchronized int getCount(int slot){return count[slot];}
    public synchronized int countOf(int block){
        int n=0;for(int i=0;i<SIZE;i++)if(item[i]==block)n+=count[i];return n;
    }
    public synchronized boolean consumeSelected(){
        int s=selected;if(item[s]<0||count[s]<=0)return false;
        count[s]--;if(count[s]==0)item[s]=-1;save();return true;
    }
    public synchronized void add(int block,int amount){
        if(amount<=0)return;
        for(int i=0;i<SIZE&&amount>0;i++){
            if(item[i]==block&&count[i]<STACK){int add=Math.min(amount,STACK-count[i]);count[i]+=add;amount-=add;}
        }
        for(int i=0;i<SIZE&&amount>0;i++){
            if(item[i]<0||count[i]<=0){int add=Math.min(amount,STACK);item[i]=block;count[i]=add;amount-=add;}
        }
        save();
    }
    public synchronized void swapSlots(int a,int b){
        if(a<0||a>=SIZE||b<0||b>=SIZE||a==b)return;
        int oldItem=item[a],oldCount=count[a];
        item[a]=item[b];count[a]=count[b];item[b]=oldItem;count[b]=oldCount;save();
    }
    public synchronized void save(){
        android.content.SharedPreferences.Editor e=context.getSharedPreferences("robadmine_inventory",0).edit();
        for(int i=0;i<SIZE;i++){e.putInt("item_"+i,item[i]);e.putInt("count_"+i,count[i]);}
        e.putInt("selected",selected).apply();
    }
}
