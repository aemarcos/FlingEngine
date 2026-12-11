#!/bin/bash
# Compila FlingEngine en Google Cloud Shell (o cualquier Linux con Java 17).
# Uso:  bash build-cloudshell.sh
set -e
cd "$(dirname "$0")"

export ANDROID_HOME="$HOME/android-sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

if [ ! -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ]; then
  echo ">> Bajando herramientas de Android SDK..."
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  cd "$ANDROID_HOME/cmdline-tools"
  wget -q https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip -O cmd.zip
  unzip -q cmd.zip
  mv cmdline-tools latest
  rm cmd.zip
  cd - > /dev/null
fi

SDKM="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
echo ">> Aceptando licencias e instalando NDK, CMake y plataforma (tarda unos minutos)..."
yes | "$SDKM" --licenses > /dev/null || true
"$SDKM" "platform-tools" "platforms;android-34" "build-tools;34.0.0" "cmake;3.22.1" "ndk;28.2.13676358"

echo "sdk.dir=$ANDROID_HOME" > local.properties

echo ">> Compilando el APK..."
chmod +x gradlew
./gradlew assembleDebug --no-daemon

APK=$(ls app/build/outputs/apk/debug/*.apk | head -n 1)
echo ""
echo "LISTO. APK generado en: $APK"
echo "Para bajarlo en Cloud Shell:  cloudshell download $APK"
