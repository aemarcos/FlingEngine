package com.flingengine.game;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native GLB community catalog and creator uploader, separate from the browser game. */
public class CatalogActivity extends Activity {
    private static final int PICK_GLB = 4101;
    private static final int MAX_GLB_BYTES = 8 * 1024 * 1024;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String apiBase;
    private String apiToken;
    private Uri selectedGlb;
    private TextView selectedFileLabel;
    private TextView message;
    private TextView balance;
    private LinearLayout itemsList;
    private EditText nameInput;
    private EditText priceInput;
    private EditText scaleInput;
    private EditText xInput, yInput, zInput;
    private EditText rxInput, ryInput, rzInput;
    private Spinner categorySpinner;
    private Spinner attachmentSpinner;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        buildScreen();
        refreshCatalog();
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private GradientDrawable rounded(int color, int border) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        drawable.setCornerRadius(dp(13));
        drawable.setStroke(dp(1), border);
        return drawable;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private EditText field(String hint, String value, boolean decimal) {
        EditText edit = new EditText(this);
        edit.setSingleLine(true);
        edit.setText(value);
        edit.setHint(hint);
        edit.setHintTextColor(0xFF8798AA);
        edit.setTextColor(Color.WHITE);
        edit.setTextSize(13);
        edit.setPadding(dp(10), 0, dp(10), 0);
        edit.setBackground(rounded(0xFF1A2939, 0xFF405773));
        edit.setInputType(decimal
                ? InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL | InputType.TYPE_NUMBER_FLAG_SIGNED
                : InputType.TYPE_CLASS_NUMBER);
        return edit;
    }

    private TextView section(String value) {
        TextView title = text(value, 14, 0xFFFFC45A, true);
        title.setPadding(0, dp(15), 0, dp(7));
        return title;
    }

    private Spinner spinner(String[] options) {
        Spinner spinner = new Spinner(this);
        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, options);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spinner.setAdapter(adapter);
        spinner.setBackground(rounded(0xFF1A2939, 0xFF405773));
        return spinner;
    }

    private void addField(LinearLayout root, String label, EditText edit) {
        root.addView(text(label, 11, 0xFFB5C4D3, true));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(45));
        p.topMargin = dp(4);
        p.bottomMargin = dp(7);
        root.addView(edit, p);
    }

    private void addSpinner(LinearLayout root, String label, Spinner spinner) {
        root.addView(text(label, 11, 0xFFB5C4D3, true));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, dp(46));
        p.topMargin = dp(4);
        p.bottomMargin = dp(7);
        root.addView(spinner, p);
    }

    private void buildScreen() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(15), dp(17), dp(15), dp(15));
        root.setBackgroundColor(0xFF101722);

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = text("CATÁLOGO 3D", 22, Color.WHITE, true);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1f));
        Button close = new Button(this);
        close.setText("Cerrar");
        close.setAllCaps(false);
        close.setOnClickListener(v -> finish());
        header.addView(close);
        root.addView(header);

        balance = text("Cargando catálogo…", 12, 0xFFB8C5D5, false);
        balance.setPadding(0, dp(5), 0, dp(8));
        root.addView(balance);

        ScrollView scroll = new ScrollView(this);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);

        LinearLayout uploadCard = new LinearLayout(this);
        uploadCard.setOrientation(LinearLayout.VERTICAL);
        uploadCard.setPadding(dp(13), dp(12), dp(13), dp(13));
        uploadCard.setBackground(rounded(0xFF192635, 0xFF3A5069));
        uploadCard.addView(section("PUBLICAR UN PEINADO U OTRO ACCESORIO GLB"));
        uploadCard.addView(text("Los modelos se guardan en el catálogo de Robad. Elige la parte del avatar, la posición, el tamaño y la rotación para alinearlos. Máximo 8 MB.", 12, 0xFFB8C5D5, false));

        nameInput = field("Nombre del modelo", "", false);
        addField(uploadCard, "NOMBRE", nameInput);

        categorySpinner = spinner(new String[]{"Peinado 3D", "Accesorio 3D"});
        addSpinner(uploadCard, "TIPO DE ARTÍCULO", categorySpinner);

        attachmentSpinner = spinner(new String[]{"Cabeza", "Espalda", "Torso", "Cintura", "Mano izquierda", "Mano derecha"});
        addSpinner(uploadCard, "PARTE DEL AVATAR", attachmentSpinner);

        scaleInput = field("0.75", "0.75", true);
        addField(uploadCard, "TAMAÑO (0.15 A 2.5)", scaleInput);

        xInput = field("0", "0", true);
        yInput = field("0", "0", true);
        zInput = field("0", "0", true);
        rxInput = field("0", "0", true);
        ryInput = field("0", "0", true);
        rzInput = field("0", "0", true);

        addField(uploadCard, "POSICIÓN X", xInput);
        addField(uploadCard, "POSICIÓN Y", yInput);
        addField(uploadCard, "POSICIÓN Z", zInput);
        addField(uploadCard, "ROTACIÓN X (GRADOS)", rxInput);
        addField(uploadCard, "ROTACIÓN Y (GRADOS)", ryInput);
        addField(uploadCard, "ROTACIÓN Z (GRADOS)", rzInput);

        priceInput = field("140", "140", false);
        addField(uploadCard, "PRECIO EN ROBAD COINS (0 = GRATIS; PAGADOS DESDE 140)", priceInput);

        Button choose = new Button(this);
        choose.setText("Elegir archivo GLB");
        choose.setAllCaps(false);
        choose.setOnClickListener(v -> chooseGlb());
        uploadCard.addView(choose, new LinearLayout.LayoutParams(-1, dp(46)));

        selectedFileLabel = text("No has seleccionado un archivo.", 11, 0xFFAFBDCC, false);
        selectedFileLabel.setPadding(0, dp(5), 0, dp(7));
        uploadCard.addView(selectedFileLabel);

        Button publish = new Button(this);
        publish.setText("PUBLICAR EN EL CATÁLOGO");
        publish.setAllCaps(false);
        publish.setOnClickListener(v -> publishModel(publish));
        uploadCard.addView(publish, new LinearLayout.LayoutParams(-1, dp(48)));

        message = text("", 12, 0xFFFFC45A, false);
        message.setPadding(0, dp(7), 0, 0);
        uploadCard.addView(message);
        content.addView(uploadCard);

        LinearLayout listHeader = new LinearLayout(this);
        listHeader.setGravity(Gravity.CENTER_VERTICAL);
        TextView listTitle = text("MODELOS DE LA COMUNIDAD", 14, 0xFFFFC45A, true);
        listHeader.addView(listTitle, new LinearLayout.LayoutParams(0, -2, 1f));
        Button refresh = new Button(this);
        refresh.setText("Actualizar");
        refresh.setAllCaps(false);
        refresh.setOnClickListener(v -> refreshCatalog());
        listHeader.addView(refresh);
        content.addView(listHeader);

        itemsList = new LinearLayout(this);
        itemsList.setOrientation(LinearLayout.VERTICAL);
        content.addView(itemsList);
        scroll.addView(content);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1f));
        setContentView(root);
    }

    private void chooseGlb() {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"model/gltf-binary", "application/octet-stream"});
        startActivityForResult(intent, PICK_GLB);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_GLB || resultCode != RESULT_OK || data == null || data.getData() == null) return;
        selectedGlb = data.getData();
        try {
            getContentResolver().takePersistableUriPermission(selectedGlb, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) { }
        String name = displayName(selectedGlb);
        selectedFileLabel.setText(name);
    }

    private String displayName(Uri uri) {
        try (Cursor cursor = getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0) return cursor.getString(index);
            }
        } catch (Exception ignored) { }
        return uri.getLastPathSegment() == null ? "modelo.glb" : uri.getLastPathSegment();
    }

    private byte[] readGlb(Uri uri) throws Exception {
        try (InputStream input = getContentResolver().openInputStream(uri);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            if (input == null) throw new java.io.IOException("No se pudo abrir el archivo.");
            byte[] buffer = new byte[16 * 1024];
            int total = 0;
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > MAX_GLB_BYTES) throw new java.io.IOException("El GLB supera el límite de 8 MB.");
                output.write(buffer, 0, count);
            }
            byte[] bytes = output.toByteArray();
            if (bytes.length < 20 || bytes[0] != 'g' || bytes[1] != 'l' || bytes[2] != 'T' || bytes[3] != 'F') {
                throw new java.io.IOException("El archivo seleccionado no parece un GLB válido.");
            }
            return bytes;
        }
    }

    private double number(EditText edit, double fallback, double min, double max) throws Exception {
        String value = edit.getText().toString().trim();
        double parsed = value.isEmpty() ? fallback : Double.parseDouble(value);
        if (Double.isNaN(parsed) || Double.isInfinite(parsed)) throw new Exception("Revisa los valores numéricos.");
        return Math.max(min, Math.min(max, parsed));
    }

    private void publishModel(Button button) {
        if (apiBase == null || apiToken == null) {
            message.setText("Inicia sesión para publicar modelos.");
            return;
        }
        if (selectedGlb == null) {
            message.setText("Selecciona un archivo GLB.");
            return;
        }
        final Uri fileUri = selectedGlb;
        final String name = nameInput.getText().toString().trim();
        if (name.length() < 2) {
            message.setText("El nombre debe tener al menos dos caracteres.");
            return;
        }

        final JSONObject placement;
        final String category = categorySpinner.getSelectedItemPosition() == 0 ? "hairstyle" : "accessory";
        final int price;
        try {
            String[] attachments = {"head", "back", "torso", "waist", "left-hand", "right-hand"};
            int attachmentIndex = attachmentSpinner.getSelectedItemPosition();
            placement = new JSONObject();
            placement.put("attachment", attachments[Math.max(0, Math.min(attachments.length - 1, attachmentIndex))]);
            placement.put("scale", number(scaleInput, 0.75, 0.15, 2.5));
            placement.put("x", number(xInput, 0, -1.5, 1.5));
            placement.put("y", number(yInput, 0, -1.5, 1.5));
            placement.put("z", number(zInput, 0, -1.5, 1.5));
            placement.put("rx", number(rxInput, 0, -180, 180));
            placement.put("ry", number(ryInput, 0, -180, 180));
            placement.put("rz", number(rzInput, 0, -180, 180));
            price = (int) number(priceInput, 140, 0, 100000);
        } catch (Exception invalid) {
            message.setText(invalid.getMessage() == null ? "Revisa los valores del modelo." : invalid.getMessage());
            return;
        }

        button.setEnabled(false);
        message.setText("Validando y publicando el modelo…");
        io.execute(() -> {
            try {
                byte[] bytes = readGlb(fileUri);
                String modelData = "data:model/gltf-binary;base64,"
                        + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
                JSONObject body = new JSONObject();
                body.put("name", name);
                body.put("modelData", modelData);
                body.put("placement", placement);
                body.put("category", category);
                body.put("price", price > 0 && price < 140 ? 140 : price);

                JSONObject result = RobadApiClient.request(apiBase, "/api/catalog/models", "POST", body, apiToken);
                runOnUiThread(() -> {
                    message.setText(result.optString("message", "Modelo publicado."));
                    selectedGlb = null;
                    selectedFileLabel.setText("No has seleccionado un archivo.");
                    nameInput.setText("");
                    refreshCatalog();
                    Toast.makeText(this, "Modelo publicado en Robad.", Toast.LENGTH_SHORT).show();
                });
            } catch (Exception error) {
                runOnUiThread(() -> message.setText(error.getMessage() == null ? "No se pudo publicar el GLB." : error.getMessage()));
            } finally {
                runOnUiThread(() -> button.setEnabled(true));
            }
        });
    }

    private void refreshCatalog() {
        if (apiBase == null || apiToken == null) {
            balance.setText("Inicia sesión para abrir el catálogo.");
            return;
        }
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase, "/api/catalog", "GET", null, apiToken);
                runOnUiThread(() -> renderCatalog(result));
            } catch (Exception error) {
                runOnUiThread(() -> balance.setText("No se pudo cargar el catálogo: " + error.getMessage()));
            }
        });
    }

    private void renderCatalog(JSONObject result) {
        balance.setText("Saldo: " + result.optInt("coins", 0) + " Robad Coins · "
                + "Saldo de creador: " + result.optInt("creatorCoins", 0) + " ACoins");
        itemsList.removeAllViews();
        JSONArray items = result.optJSONArray("items");
        JSONArray owned = result.optJSONArray("ownedItems");
        java.util.HashSet<String> ownedIds = new java.util.HashSet<>();
        if (owned != null) {
            for (int i = 0; i < owned.length(); i++) ownedIds.add(owned.optString(i, ""));
        }
        if (items == null || items.length() == 0) {
            itemsList.addView(text("Todavía no hay modelos publicados.", 12, 0xFFB5C4D3, false));
            return;
        }

        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null || !"model3d".equals(item.optString("assetType"))) continue;
            String id = item.optString("id", "");
            String name = item.optString("name", "Modelo 3D");
            String owner = item.optString("owner", "Creador");
            String category = "hairstyle".equals(item.optString("category")) ? "Peinado 3D" : "Accesorio 3D";
            JSONObject placement = item.optJSONObject("placement");
            String attachment = placement == null ? "head" : placement.optString("attachment", "head");
            int price = item.optInt("price", 0);
            boolean own = owner.equalsIgnoreCase(getIntent().getStringExtra("username"));
            boolean alreadyOwned = ownedIds.contains(id) || own;

            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.VERTICAL);
            card.setPadding(dp(12), dp(11), dp(12), dp(11));
            card.setBackground(rounded(0xFF192635, 0xFF354B63));
            LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(-1, -2);
            cardParams.topMargin = dp(7);

            TextView heading = text(name, 15, Color.WHITE, true);
            card.addView(heading);
            TextView meta = text(category + " · Por " + owner + " · Parte: " + attachment
                    + " · " + (price > 0 ? price + " Robad Coins" : "Gratis"), 11, 0xFFB6C4D3, false);
            meta.setPadding(0, dp(4), 0, dp(8));
            card.addView(meta);

            Button action = new Button(this);
            action.setAllCaps(false);
            if (alreadyOwned) {
                action.setText("EQUIPAR EN MI AVATAR");
                action.setOnClickListener(v -> equipModel(id, placement));
            } else {
                action.setText(price > 0 ? "COMPRAR · " + price + " COINS" : "OBTENER GRATIS");
                action.setOnClickListener(v -> buyModel(id));
            }
            card.addView(action, new LinearLayout.LayoutParams(-1, dp(43)));
            itemsList.addView(card, cardParams);
        }
    }

    private void buyModel(String id) {
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase,
                        "/api/catalog/" + Uri.encode(id) + "/buy", "POST", new JSONObject(), apiToken);
                runOnUiThread(() -> {
                    Toast.makeText(this, result.optString("message", "Artículo añadido a tu inventario."), Toast.LENGTH_SHORT).show();
                    refreshCatalog();
                });
            } catch (Exception error) {
                runOnUiThread(() -> Toast.makeText(this, error.getMessage(), Toast.LENGTH_LONG).show());
            }
        });
    }

    private void equipModel(String id, JSONObject placement) {
        io.execute(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("equippedModelId", id);
                body.put("equippedModelPlacement", placement == null ? new JSONObject() : placement);
                JSONObject result = RobadApiClient.request(apiBase, "/api/profile", "PATCH", body, apiToken);
                runOnUiThread(() -> {
                    Toast.makeText(this, "Modelo equipado. Se guardó en tu perfil.", Toast.LENGTH_SHORT).show();
                    refreshCatalog();
                });
            } catch (Exception error) {
                runOnUiThread(() -> Toast.makeText(this, error.getMessage(), Toast.LENGTH_LONG).show());
            }
        });
    }

    @Override protected void onDestroy() {
        io.shutdownNow();
        super.onDestroy();
    }
}
