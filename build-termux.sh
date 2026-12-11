#!/data/data/com.termux/files/usr/bin/bash
# Compila FlingEngine DENTRO de Termux, sin Gradle y sin Android Studio.
# Pasos: C++ (clang del NDK) -> Java (javac) -> dex (d8) -> APK (aapt2) -> firma (apksigner)
#
# Variables que podes definir antes de correrlo (si no, intenta encontrarlas solo):
#   NDK          carpeta del NDK para Termux (ej: $HOME/android-ndk-r27b)
#   ANDROID_JAR  ruta a android.jar (ej: $HOME/android-sdk/platforms/android-34/android.jar)
#
# Uso:  bash build-termux.sh
set -e
cd "$(dirname "$0")"
ROOT="$(pwd)"
SRC="$ROOT/app/src/main"
OUT="$ROOT/build-termux"
PKG="com.flingengine.game"

fail() { echo ""; echo "ERROR: $1"; exit 1; }

# ---------- 1. Buscar herramientas ----------
for t in javac keytool zip aapt2 d8 apksigner; do
  command -v "$t" >/dev/null 2>&1 || fail "Falta '$t'. Mira los pasos de instalacion en la respuesta de Claude."
done
HAVE_ZIPALIGN=0; command -v zipalign >/dev/null 2>&1 && HAVE_ZIPALIGN=1

if [ -z "$ANDROID_JAR" ]; then
  ANDROID_JAR=$(ls -1 "$HOME"/android-sdk/platforms/android-*/android.jar \
                      "$HOME"/Android/sdk/platforms/android-*/android.jar \
                      "$PREFIX"/opt/Android/sdk/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -n 1)
fi
[ -f "$ANDROID_JAR" ] || fail "No encuentro android.jar. Define ANDROID_JAR=/ruta/a/android.jar"

if [ -z "$NDK" ]; then
  NDK=$(ls -d "$HOME"/android-ndk-* 2>/dev/null | sort -V | tail -n 1)
fi
[ -d "$NDK" ] || fail "No encuentro el NDK. Define NDK=/ruta/al/android-ndk"

CXX=$(find "$NDK/toolchains" -name 'aarch64-linux-android24-clang++' 2>/dev/null | head -n 1)
[ -n "$CXX" ] || fail "No encuentro aarch64-linux-android24-clang++ dentro de $NDK"
CC="${CXX%++}"
GLUE="$NDK/sources/android/native_app_glue"
[ -f "$GLUE/android_native_app_glue.c" ] || fail "No encuentro native_app_glue en $NDK"

echo "NDK:         $NDK"
echo "android.jar: $ANDROID_JAR"
echo ""

rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/apkroot/lib/arm64-v8a"

# ---------- 2. C++ -> libflingengine.so ----------
echo ">> [1/5] Compilando C++ (motor, fisica, red)..."
CPP="$SRC/cpp"
"$CC" -c -fPIC -O2 -I"$GLUE" "$GLUE/android_native_app_glue.c" -o "$OUT/glue.o"
"$CXX" -std=c++17 -O2 -fPIC -shared -DANDROID \
  -I"$CPP" -I"$GLUE" \
  "$CPP/main.cpp" "$CPP"/engine/*.cpp "$CPP/network/NetClient.cpp" "$CPP/network/JNIBridge.cpp" \
  "$OUT/glue.o" \
  -o "$OUT/apkroot/lib/arm64-v8a/libflingengine.so" \
  -llog -landroid -lEGL -lGLESv3 -ljnigraphics -static-libstdc++

# ---------- 3. Java -> classes.dex ----------
echo ">> [2/5] Compilando Java..."
javac -source 8 -target 8 -Xlint:-options -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find "$SRC/java" -name '*.java')
echo ">> [3/5] Generando classes.dex..."
d8 --release --min-api 24 --lib "$ANDROID_JAR" --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')
cp "$OUT/dex/classes.dex" "$OUT/apkroot/classes.dex"

# ---------- 4. Recursos + manifiesto -> APK base ----------
echo ">> [4/5] Empaquetando recursos y manifiesto..."
sed "s|<manifest |<manifest package=\"$PKG\" |" "$SRC/AndroidManifest.xml" > "$OUT/AndroidManifest.xml"
aapt2 compile --dir "$SRC/res" -o "$OUT/res.zip"
aapt2 link -o "$OUT/base.apk" -I "$ANDROID_JAR" \
  --manifest "$OUT/AndroidManifest.xml" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code 6 --version-name 0.5.1 \
  "$OUT/res.zip"
( cd "$OUT/apkroot" && zip -qr ../base.apk classes.dex lib )

# ---------- 5. Alinear y firmar ----------
echo ">> [5/5] Firmando APK..."
if [ ! -f "$OUT/debug.keystore" ]; then
  keytool -genkeypair -keystore "$OUT/debug.keystore" -storepass android -keypass android \
    -alias debug -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Debug" >/dev/null 2>&1
fi
if [ "$HAVE_ZIPALIGN" = "1" ]; then
  zipalign -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"
else
  echo "   (zipalign no esta instalado, sigo sin alinear)"
  cp "$OUT/base.apk" "$OUT/aligned.apk"
fi
apksigner sign --ks "$OUT/debug.keystore" --ks-pass pass:android \
  --out "$OUT/FlingEngine.apk" "$OUT/aligned.apk"

mkdir -p "$HOME/storage/downloads" 2>/dev/null || true
echo ""
echo "LISTO: $OUT/FlingEngine.apk"
if [ -d "$HOME/storage/downloads" ]; then
  cp "$OUT/FlingEngine.apk" "$HOME/storage/downloads/FlingEngine.apk" && \
  echo "Copiado tambien a Descargas: FlingEngine.apk (abrilo desde tu gestor de archivos para instalarlo)"
fi
