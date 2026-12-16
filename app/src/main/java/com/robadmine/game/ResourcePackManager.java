package com.robadmine.game;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import org.json.JSONObject;
import java.io.*;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Safe, data-only RobadMine resource-pack importer.
 * It deliberately does not load executable JARs or arbitrary code.
 */
public final class ResourcePackManager {
    private static final int MAX_PACK_BYTES=4*1024*1024;
    private static final int ATLAS_SIZE=128;
    private ResourcePackManager(){}

    public static String getActivePackName(Context context){
        return context.getSharedPreferences("robadmine_packs",0).getString("active_name","Texturas clásicas");
    }

    public static Bitmap loadAtlas(Context context){
        File file=new File(context.getFilesDir(),"resourcepack/atlas.png");
        if(!file.isFile())return null;
        Bitmap bitmap=BitmapFactory.decodeFile(file.getAbsolutePath());
        if(bitmap==null)return null;
        if(bitmap.getWidth()!=ATLAS_SIZE||bitmap.getHeight()!=ATLAS_SIZE){
            bitmap.recycle();return null;
        }
        return bitmap;
    }

    public static String install(Context context,Uri source)throws Exception{
        File folder=new File(context.getFilesDir(),"resourcepack");
        if(!folder.exists()&&!folder.mkdirs())throw new IOException("No se pudo crear la carpeta de paquetes.");
        File tempAtlas=new File(folder,"atlas.tmp");
        ByteArrayOutputStream manifestOut=new ByteArrayOutputStream();
        boolean hasManifest=false,hasAtlas=false;
        int total=0;
        try(InputStream raw=context.getContentResolver().openInputStream(source)){
            if(raw==null)throw new IOException("No se pudo abrir el archivo.");
            try(ZipInputStream zip=new ZipInputStream(new BufferedInputStream(raw))){
                ZipEntry entry;
                while((entry=zip.getNextEntry())!=null){
                    String name=entry.getName().replace("\\","/");
                    if(entry.isDirectory()||name.contains("..")||name.startsWith("/"))continue;
                    boolean manifest=name.equals("pack.json");
                    boolean atlas=name.equals("atlas.png")||name.equals("textures/atlas.png");
                    if(!manifest&&!atlas)continue;
                    ByteArrayOutputStream out=manifest?manifestOut:new ByteArrayOutputStream();
                    byte[] buffer=new byte[4096];int n;
                    while((n=zip.read(buffer))>0){
                        total+=n;
                        if(total>MAX_PACK_BYTES)throw new IOException("El paquete supera el límite de 4 MB.");
                        out.write(buffer,0,n);
                    }
                    if(manifest)hasManifest=true;
                    if(atlas){
                        try(FileOutputStream file=new FileOutputStream(tempAtlas)){out.writeTo(file);}
                        hasAtlas=true;
                    }
                    zip.closeEntry();
                }
            }
        }catch(Exception e){tempAtlas.delete();throw e;}

        if(!hasManifest||!hasAtlas){tempAtlas.delete();throw new IOException("El ZIP debe incluir pack.json y atlas.png.");}
        JSONObject json=new JSONObject(manifestOut.toString("UTF-8"));
        int format=json.optInt("format",0);
        if(format!=1){tempAtlas.delete();throw new IOException("Formato de paquete no compatible. Se necesita format: 1.");}
        String display=json.optString("name","Paquete personalizado").trim();
        if(display.isEmpty())display="Paquete personalizado";
        Bitmap check=BitmapFactory.decodeFile(tempAtlas.getAbsolutePath());
        if(check==null||check.getWidth()!=ATLAS_SIZE||check.getHeight()!=ATLAS_SIZE){
            if(check!=null)check.recycle();
            tempAtlas.delete();
            throw new IOException("atlas.png debe ser una imagen PNG de 128 x 128 píxeles.");
        }
        check.recycle();
        File finalAtlas=new File(folder,"atlas.png");
        if(finalAtlas.exists()&&!finalAtlas.delete())throw new IOException("No se pudo sustituir la textura anterior.");
        if(!tempAtlas.renameTo(finalAtlas))throw new IOException("No se pudo guardar el nuevo atlas.");
        context.getSharedPreferences("robadmine_packs",0).edit().putString("active_name",display).apply();
        return display;
    }

    public static void reset(Context context){
        File file=new File(context.getFilesDir(),"resourcepack/atlas.png");
        if(file.exists())file.delete();
        context.getSharedPreferences("robadmine_packs",0).edit().putString("active_name","Texturas clásicas").apply();
    }
}
