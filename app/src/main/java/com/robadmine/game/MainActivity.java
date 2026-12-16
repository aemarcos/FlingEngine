package com.robadmine.game;

import android.app.*;
import android.os.*;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.content.Intent;
import android.net.Uri;
import android.view.Gravity;
import android.widget.*;
import org.json.*;
import java.util.concurrent.*;
import java.util.*;

public final class MainActivity extends Activity {
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private LinearLayout menu;
    private TextView status;

    private int dp(float v){return (int)(v*getResources().getDisplayMetrics().density+.5f);}
    private GradientDrawable panel(int color,int radius){
        GradientDrawable d=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{color,0xff123b5c});
        d.setCornerRadius(dp(radius));d.setStroke(dp(2),0x88ffffff);return d;
    }

    @Override public void onCreate(Bundle state){super.onCreate(state);buildMenu();}

    private void buildMenu(){
        ScrollView scroll=new ScrollView(this);
        menu=new LinearLayout(this);menu.setOrientation(LinearLayout.VERTICAL);
        menu.setGravity(Gravity.CENTER_HORIZONTAL);menu.setPadding(dp(20),dp(20),dp(20),dp(24));
        GradientDrawable bg=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xff77cffa,0xffc9f1ec,0xffdff4d5});
        menu.setBackground(bg);scroll.addView(menu);setContentView(scroll);

        LinearLayout logo=new LinearLayout(this);logo.setGravity(Gravity.CENTER);
        logo.setPadding(dp(12),dp(12),dp(12),dp(12));logo.setBackground(panel(0xff102942,20));
        ImageView mark=new ImageView(this);mark.setImageResource(R.drawable.robadmine_logo);
        logo.addView(mark,new LinearLayout.LayoutParams(dp(66),dp(66)));
        TextView title=new TextView(this);title.setText("ROBADMINE");title.setTextColor(Color.WHITE);
        title.setTextSize(29);title.setTypeface(Typeface.DEFAULT_BOLD);title.setPadding(dp(8),0,0,0);
        logo.addView(title);menu.addView(logo,new LinearLayout.LayoutParams(-1,dp(96)));

        TextView subtitle=new TextView(this);
        subtitle.setText("JAVA 3D EDITION  •  EXPLORA UN MUNDO ALEATORIO");
        subtitle.setTextColor(0xff185a78);subtitle.setGravity(Gravity.CENTER);
        subtitle.setTextSize(11);subtitle.setTypeface(null,Typeface.BOLD);
        subtitle.setPadding(0,dp(14),0,dp(12));menu.addView(subtitle);

        addButton("JUGAR",0xff269b59,()->playDefault());
        addButton("CREAR MUNDO ALEATORIO",0xff2389c8,()->newWorldDialog());
        addButton("CREAR SERVIDOR PÚBLICO",0xff8052c8,()->createPublicServerDialog());
        addButton("LISTA DE SERVIDORES PÚBLICOS",0xff164c72,()->showPublicServers());
        addButton("UNIRSE CON CÓDIGO",0xff287c93,()->joinCodeDialog());
        addButton("PAQUETES DE TEXTURAS",0xff397d69,()->pickResourcePack());

        status=new TextView(this);
        status.setText("Modo offline disponible. Configura el directorio para jugar online.");
        status.setTextColor(0xff235c77);status.setGravity(Gravity.CENTER);
        status.setTextSize(12);status.setPadding(0,dp(12),0,dp(10));menu.addView(status);
        addButton("AJUSTES DE RED",0xff64798a,()->settingsDialog());

        TextView footer=new TextView(this);
        footer.setText("RobadMine 0.3.0 • Aldeas, fauna y mundo procedural • Java + OpenGL ES");
        footer.setTextColor(0xff477891);footer.setTextSize(10);footer.setPadding(0,dp(10),0,0);
        menu.addView(footer);
    }

    private void addButton(String label,int color,Runnable action){
        Button b=new Button(this);b.setText(label);b.setTextColor(Color.WHITE);b.setTextSize(14);
        b.setTypeface(null,Typeface.BOLD);b.setAllCaps(false);b.setBackground(panel(color,15));
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(54));
        p.setMargins(0,dp(5),0,dp(5));menu.addView(b,p);b.setOnClickListener(v->action.run());
    }

    private long defaultSeed(){
        android.content.SharedPreferences p=getSharedPreferences("robadmine_worlds",0);
        if(!p.contains("default_seed")){
            long s=new Random().nextLong();p.edit().putLong("default_seed",s).apply();return s;
        }
        return p.getLong("default_seed",1L);
    }

    private void playDefault(){launch(false,false,"Mi mundo",defaultSeed(),false,null);}
    private void newWorldDialog(){
        EditText name=new EditText(this);name.setSingleLine(true);name.setText("Nuevo mundo");
        new AlertDialog.Builder(this).setTitle("Crear mundo aleatorio")
            .setMessage("Se genera un terreno nuevo con montañas, cuevas, minerales, árboles y animales.")
            .setView(name).setNegativeButton("Cancelar",null)
            .setPositiveButton("Crear",(d,w)->{
                long seed=new Random().nextLong();
                String n=name.getText().toString().trim();if(n.isEmpty())n="Mundo nuevo";
                launch(false,false,n,seed,true,null);
            }).show();
    }

    private void createPublicServerDialog(){
        String url=DirectoryApi.getUrl(this);
        if(url.isEmpty()){
            new AlertDialog.Builder(this).setTitle("Falta configurar el servidor público")
                .setMessage("Primero despliega el servicio server-directory en Render y pega su dirección HTTPS en Ajustes de red. Este relay permite que otros jugadores entren aunque tu teléfono no tenga IP pública.")
                .setPositiveButton("Entendido",null).show();return;
        }
        EditText name=new EditText(this);name.setSingleLine(true);name.setText("Mundo público de "+playerName());
        new AlertDialog.Builder(this).setTitle("Crear servidor público")
            .setMessage("Tu teléfono será el anfitrión del mundo. RobadMine usará el relay público para que otros jugadores puedan entrar desde Internet. Mantén el juego abierto.")
            .setView(name).setNegativeButton("Cancelar",null)
            .setPositiveButton("Crear",(d,w)->{
                String n=name.getText().toString().trim();if(n.isEmpty())n="Mundo público";
                long seed=new Random().nextLong();
                launch(true,false,n,seed,true,null);
            }).show();
    }

    private void showPublicServers(){
        String base=DirectoryApi.getUrl(this);
        if(base.isEmpty()){toast("Configura primero la URL del directorio público en Ajustes.");return;}
        status.setText("Buscando servidores públicos...");
        io.execute(()->{
            try{
                JSONArray servers=DirectoryApi.list(base);
                runOnUiThread(()->{
                    if(servers.length()==0){status.setText("No hay servidores públicos activos.");return;}
                    String[] labels=new String[servers.length()];
                    for(int i=0;i<servers.length();i++){
                        JSONObject s=servers.optJSONObject(i);
                        labels[i]=s.optString("name","Mundo")+"  •  "+
                                s.optInt("players",1)+"/"+s.optInt("maxPlayers",8)+
                                " jugadores  •  Código "+s.optString("code");
                    }
                    new AlertDialog.Builder(this).setTitle("Servidores públicos")
                        .setItems(labels,(dialog,which)->{
                            JSONObject s=servers.optJSONObject(which);
                            launch(false,true,s.optString("name","Servidor"),
                                    s.optLong("seed",1L),true,s.optString("code",""));
                        }).setNegativeButton("Cerrar",null).show();
                    status.setText(servers.length()+" servidor(es) público(s) encontrado(s).");
                });
            }catch(Exception e){runOnUiThread(()->status.setText("No se pudo cargar la lista: "+e.getMessage()));}
        });
    }

    private void joinCodeDialog(){
        EditText code=new EditText(this);code.setSingleLine(true);code.setHint("ABC234");
        new AlertDialog.Builder(this).setTitle("Unirse a servidor público")
            .setMessage("Introduce el código de 6 caracteres que te compartió el anfitrión.")
            .setView(code).setNegativeButton("Cancelar",null)
            .setPositiveButton("Conectar",(d,w)->{
                String c=code.getText().toString().trim().toUpperCase(Locale.ROOT);
                if(c.length()!=6){toast("El código debe tener 6 caracteres.");return;}
                String base=DirectoryApi.getUrl(this);
                io.execute(()->{
                    try{
                        // Look up the public world seed from the same public directory.
                        JSONArray list=DirectoryApi.list(base);long seed=1;String world="Servidor "+c;
                        for(int i=0;i<list.length();i++){JSONObject s=list.optJSONObject(i);if(c.equalsIgnoreCase(s.optString("code"))){seed=s.optLong("seed",1);world=s.optString("name",world);break;}}
                        long finalSeed=seed;String finalWorld=world;
                        runOnUiThread(()->launch(false,true,finalWorld,finalSeed,true,c));
                    }catch(Exception e){runOnUiThread(()->toast("No se pudo consultar el servidor: "+e.getMessage()));}
                });
            }).show();
    }

    private void settingsDialog(){
        EditText name=new EditText(this);name.setSingleLine(true);name.setText(playerName());
        EditText url=new EditText(this);url.setSingleLine(true);url.setHint("https://robadmine-directory.onrender.com");
        url.setText(DirectoryApi.getUrl(this));
        LinearLayout box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(16),0,dp(16),0);box.addView(name);box.addView(url);
        new AlertDialog.Builder(this).setTitle("Ajustes de red")
            .setMessage("Nombre del jugador y URL HTTPS del relay público.")
            .setView(box).setNegativeButton("Cancelar",null)
            .setPositiveButton("Guardar",(d,w)->{
                String n=name.getText().toString().trim();if(!n.isEmpty())
                    getSharedPreferences("robadmine",0).edit().putString("player_name",n).apply();
                DirectoryApi.setUrl(this,url.getText().toString());toast("Ajustes guardados.");
            }).show();
    }

    private void launch(boolean host,boolean client,String name,long seed,boolean newWorld,String code){
        Intent i=new Intent(this,GameActivity.class);
        i.putExtra("host",host);i.putExtra("client",client);i.putExtra("worldName",name);
        i.putExtra("worldSeed",seed);i.putExtra("newWorld",newWorld);i.putExtra("roomCode",code);
        startActivity(i);
    }
    private String playerName(){return getSharedPreferences("robadmine",0).getString("player_name","RobadPlayer");}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    private int dp(int v){return (int)(v*getResources().getDisplayMetrics().density+.5f);}
    private void pickResourcePack(){
        Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/zip","application/x-zip-compressed","application/octet-stream"});
        startActivityForResult(intent,842);
    }

    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode!=842||resultCode!=RESULT_OK||data==null||data.getData()==null)return;
        Uri uri=data.getData();
        status.setText("Instalando paquete de texturas...");
        io.execute(()->{
            try{
                String name=ResourcePackManager.install(this,uri);
                runOnUiThread(()->{
                    status.setText("Paquete instalado: "+name+". Abre un mundo nuevo para aplicarlo.");
                    Toast.makeText(this,"Texturas instaladas correctamente.",Toast.LENGTH_LONG).show();
                });
            }catch(Exception e){
                runOnUiThread(()->{
                    status.setText("No se pudo instalar el paquete.");
                    Toast.makeText(this,"Paquete no válido: "+e.getMessage(),Toast.LENGTH_LONG).show();
                });
            }
        });
    }

    @Override protected void onDestroy(){io.shutdownNow();super.onDestroy();}
}
