#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

APP_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/android-sdk}}"

fail() { printf '\nERROR: %s\n' "$1" >&2; exit "${2:-1}"; }

command -v java >/dev/null 2>&1 || fail "No encuentro Java. Instala JDK 17 o superior."
command -v javac >/dev/null 2>&1 || fail "No encuentro javac. Necesitas un JDK, no solo un JRE."
JAVA_VERSION="$(javac -version 2>&1 | awk '{print $2}')"
JAVA_MAJOR="${JAVA_VERSION%%.*}"
[[ "$JAVA_MAJOR" =~ ^[0-9]+$ ]] || fail "No pude detectar la versión de Java: $JAVA_VERSION"
(( JAVA_MAJOR >= 17 )) || fail "Se necesita JDK 17 o superior; detecté Java $JAVA_VERSION."

[[ -d "$SDK_ROOT" ]] || fail "No encuentro Android SDK en $SDK_ROOT. Define ANDROID_HOME o ANDROID_SDK_ROOT con la ruta correcta."
[[ -f "$SDK_ROOT/platforms/android-35/android.jar" ]] || {
  echo "Falta Android SDK Platform 35: $SDK_ROOT/platforms/android-35/android.jar" >&2
  echo "Instálalo desde Android SDK Manager con: sdkmanager --sdk_root="$SDK_ROOT" 'platforms;android-35' 'build-tools;35.0.0'" >&2
  echo "Si no tienes sdkmanager, instala Android SDK Command-line Tools o usa Android Studio > SDK Manager." >&2
  exit 2
}

if [[ ! -d "$SDK_ROOT/build-tools" ]] || ! find "$SDK_ROOT/build-tools" -mindepth 1 -maxdepth 1 -type d -print -quit | grep -q .; then
  fail "No hay Android Build Tools instaladas en $SDK_ROOT/build-tools. Instala build-tools;35.0.0."
fi

export ANDROID_HOME="$SDK_ROOT"
export ANDROID_SDK_ROOT="$SDK_ROOT"
export PATH="$SDK_ROOT/platform-tools:$PATH"

# Android SDK local path is generated on this machine and is not committed to the ZIP.
printf 'sdk.dir=%s\n' "${SDK_ROOT//\\/\\\\}" > "$APP_DIR/local.properties"
chmod +x "$APP_DIR/gradlew"

printf '\nRobad 2014 Android build\n'
printf 'JDK: %s\n' "$JAVA_VERSION"
printf 'SDK: %s\n' "$SDK_ROOT"
printf 'Compilando APK debug...\n\n'
cd "$APP_DIR"
./gradlew --no-daemon :app:assembleDebug

APK="$APP_DIR/app/build/outputs/apk/debug/app-debug.apk"
[[ -s "$APK" ]] || fail "Gradle terminó pero no apareció el APK esperado: $APK"
printf '\nAPK creado correctamente:\n%s\n' "$APK"
