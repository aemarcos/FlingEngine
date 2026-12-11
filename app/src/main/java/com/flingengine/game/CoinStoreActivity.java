package com.flingengine.game;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Robad Coins store using Google Play one-time products and server-side purchase verification. */
public class CoinStoreActivity extends Activity implements PurchasesUpdatedListener {
    private static final List<String> PRODUCT_IDS = Arrays.asList(
            "robad_coins_100", "robad_coins_550", "robad_coins_1200");
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String apiBase, apiToken, apiUsername;
    private BillingClient billing;
    private final List<ProductDetails> products = new ArrayList<>();
    private TextView balanceText, infoText;
    private boolean querying;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        apiBase = getIntent().getStringExtra("api_base");
        apiToken = getIntent().getStringExtra("api_token");
        apiUsername = getIntent().getStringExtra("api_username");
        buildUi(); refreshBalance(); connectBilling();
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private GradientDrawable panel(int color) { GradientDrawable d = new GradientDrawable(); d.setColor(color); d.setCornerRadius(dp(16)); d.setStroke(dp(1), 0xFF353540); return d; }
    private TextView label(String value, int size, int color, boolean bold) {
        TextView t = new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD); return t;
    }
    private Button button(String value, int color) { Button b = new Button(this); b.setText(value); b.setAllCaps(false); b.setTextColor(Color.WHITE); b.setTextSize(14); b.setBackground(panel(color)); return b; }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.TOP);
        root.setPadding(dp(18), dp(24), dp(18), dp(18)); root.setBackgroundColor(0xFF111116);
        root.addView(label("Robad Coins", 28, Color.WHITE, true));
        root.addView(label("Tu saldo de monedas virtuales", 13, 0xFFB9B9C5, false));
        LinearLayout wallet = new LinearLayout(this); wallet.setOrientation(LinearLayout.VERTICAL); wallet.setPadding(dp(16), dp(18), dp(16), dp(18)); wallet.setBackground(panel(0xFF22222D));
        LinearLayout.LayoutParams wp = new LinearLayout.LayoutParams(-1, -2); wp.topMargin = dp(18); root.addView(wallet, wp);
        balanceText = label("Saldo: …", 24, 0xFFFFD66E, true); wallet.addView(balanceText);
        Button refresh = button("Actualizar saldo", 0xFF343442); refresh.setOnClickListener(v -> refreshBalance());
        LinearLayout.LayoutParams rp = new LinearLayout.LayoutParams(-1, dp(46)); rp.topMargin = dp(12); wallet.addView(refresh, rp);
        root.addView(label("PAQUETES DISPONIBLES EN GOOGLE PLAY", 12, 0xFF91BFFF, true));
        TextView description = label("El precio se obtiene de Google Play y aparece en la ventana oficial de compra.", 13, 0xFFB9B9C5, false);
        description.setPadding(0, dp(8), 0, dp(12)); root.addView(description);
        Button buy = button("Ver paquetes y comprar", 0xFF267A49); buy.setOnClickListener(v -> loadProducts()); root.addView(buy, new LinearLayout.LayoutParams(-1, dp(54)));
        infoText = label("Conectando con Google Play…", 12, 0xFFB9B9C5, false); infoText.setPadding(0, dp(12), 0, 0); root.addView(infoText);
        TextView note = label("Las compras pendientes no reciben monedas. Robad verifica cada pago en su servidor antes de acreditar el saldo.", 11, 0xFF92929E, false);
        note.setPadding(0, dp(18), 0, 0); root.addView(note);
        setContentView(root);
    }

    private void refreshBalance() {
        io.execute(() -> {
            try {
                JSONObject result = RobadApiClient.request(apiBase, "/api/wallet", "GET", null, apiToken);
                int balance = result.optInt("balance", 0);
                runOnUiThread(() -> balanceText.setText("Saldo: " + balance + " Robad Coins"));
            } catch (Exception e) { runOnUiThread(() -> infoText.setText("No se pudo consultar el saldo: " + e.getMessage())); }
        });
    }

    private void connectBilling() {
        billing = BillingClient.newBuilder(this)
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        billing.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult result) {
                runOnUiThread(() -> infoText.setText(result.getResponseCode() == BillingClient.BillingResponseCode.OK
                        ? "Google Play conectado. Consulta los paquetes para ver sus precios."
                        : "Google Play no está disponible: " + result.getDebugMessage()));
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    recoverPurchases();
                }
            }
            @Override public void onBillingServiceDisconnected() {
                runOnUiThread(() -> infoText.setText("La conexión con Google Play se restaurará automáticamente."));
            }
        });
    }

    private void loadProducts() {
        if (billing == null || !billing.isReady()) { infoText.setText("Google Play todavía se está conectando."); return; }
        if (querying) return;
        querying = true;
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        for (String id : PRODUCT_IDS) list.add(QueryProductDetailsParams.Product.newBuilder()
                .setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder().setProductList(list).build();
        billing.queryProductDetailsAsync(params, (result, detailsResult) -> {
            querying = false;
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                runOnUiThread(() -> infoText.setText("No se pudieron consultar los productos: " + result.getDebugMessage())); return;
            }
            products.clear(); products.addAll(detailsResult.getProductDetailsList());
            runOnUiThread(this::showProductChoices);
        });
    }

    private void showProductChoices() {
        if (products.isEmpty()) {
            infoText.setText("No hay paquetes disponibles. Primero deben crearse los productos en Google Play Console con los ID robad_coins_100, robad_coins_550 y robad_coins_1200.");
            return;
        }
        String[] labels = new String[products.size()];
        for (int i = 0; i < products.size(); i++) {
            ProductDetails details = products.get(i);
            List<ProductDetails.OneTimePurchaseOfferDetails> availableOffers = details.getOneTimePurchaseOfferDetailsList();
            ProductDetails.OneTimePurchaseOfferDetails offer = (availableOffers == null || availableOffers.isEmpty())
                    ? details.getOneTimePurchaseOfferDetails() : availableOffers.get(0);
            String price = offer == null ? "Precio no disponible" : offer.getFormattedPrice();
            String quantity = details.getProductId().equals("robad_coins_100") ? "100" :
                    details.getProductId().equals("robad_coins_550") ? "550" : "1200";
            labels[i] = quantity + " Robad Coins · " + price;
        }
        new AlertDialog.Builder(this).setTitle("Comprar Robad Coins")
                .setItems(labels, (dialog, which) -> launchPurchase(products.get(which)))
                .setNegativeButton("Cancelar", null).show();
    }

    private void launchPurchase(ProductDetails details) {
        List<ProductDetails.OneTimePurchaseOfferDetails> offers = details.getOneTimePurchaseOfferDetailsList();
        ProductDetails.OneTimePurchaseOfferDetails selected = (offers == null || offers.isEmpty())
                ? details.getOneTimePurchaseOfferDetails() : offers.get(0);
        if (selected == null || selected.getOfferToken() == null || selected.getOfferToken().isEmpty()) {
            infoText.setText("Google Play no devolvió una oferta de compra válida para " + details.getProductId()); return;
        }
        BillingFlowParams.ProductDetailsParams productParams = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details).setOfferToken(selected.getOfferToken()).build();
        String accountBinding = obfuscatedAccountId(apiUsername);
        if (accountBinding == null) {
            infoText.setText("No se pudo identificar la cuenta Robad para asociar el pago. Cierra sesión y vuelve a entrar.");
            return;
        }
        BillingFlowParams flow = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(Arrays.asList(productParams))
                .setObfuscatedAccountId(accountBinding)
                .build();
        BillingResult result = billing.launchBillingFlow(this, flow);
        if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
            infoText.setText("No se pudo abrir Google Play: " + result.getDebugMessage());
        }
    }

    private String obfuscatedAccountId(String username) {
        if (username == null || username.trim().isEmpty()) return null;
        try {
            String normalized = username.trim().toLowerCase(Locale.ROOT);
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(("robad-account:" + normalized).getBytes(StandardCharsets.UTF_8));
            StringBuilder value = new StringBuilder();
            for (byte b : digest) value.append(String.format(Locale.ROOT, "%02x", b & 0xff));
            return value.toString();
        } catch (Exception e) { return null; }
    }

    @Override public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (Purchase purchase : purchases) processPurchase(purchase);
        } else if (result.getResponseCode() == BillingClient.BillingResponseCode.USER_CANCELED) {
            infoText.setText("Compra cancelada. Tu saldo no cambió.");
        } else {
            infoText.setText("Google Play informó: " + result.getDebugMessage());
        }
    }

    private void recoverPurchases() {
        if (billing == null || !billing.isReady()) return;
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build();
        billing.queryPurchasesAsync(params, (result, purchases) -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                for (Purchase purchase : purchases) processPurchase(purchase);
            }
        });
    }

    private void processPurchase(Purchase purchase) {
        if (purchase == null || purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) {
            runOnUiThread(() -> infoText.setText("El pago está pendiente. Las monedas aparecerán cuando Google Play lo confirme.")); return;
        }
        if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
        List<String> ids = purchase.getProducts();
        if (ids == null || ids.isEmpty()) return;
        String productId = ids.get(0);
        String token = purchase.getPurchaseToken();
        io.execute(() -> {
            try {
                JSONObject body = new JSONObject(); body.put("productId", productId); body.put("purchaseToken", token);
                JSONObject result = RobadApiClient.request(apiBase, "/api/play/verify", "POST", body, apiToken);
                int balance = result.optInt("balance", -1);
                runOnUiThread(() -> {
                    if (balance >= 0) balanceText.setText("Saldo: " + balance + " Robad Coins");
                    infoText.setText(result.optString("message", "Compra verificada."));
                    Toast.makeText(this, result.optString("message", "Compra verificada."), Toast.LENGTH_LONG).show();
                });
            } catch (Exception e) {
                runOnUiThread(() -> infoText.setText("Pago recibido por Google Play, pero la verificación del servidor está pendiente. No se añadieron monedas localmente. Abre de nuevo la tienda cuando el servidor esté disponible. Detalle: " + e.getMessage()));
            }
        });
    }

    @Override protected void onDestroy() {
        if (billing != null) { try { billing.endConnection(); } catch (Exception ignored) { } }
        io.shutdownNow(); super.onDestroy();
    }
}
