# Robad Keyboard 1.0.0

Standalone Android keyboard application built with the Android SDK and Java. The package is `com.robad.keyboard`, separate from the Robad game app.

## Features

- Clear pale-blue Robad design with large rounded keys, strong text contrast, and labels such as “Idioma”, “Espacio” and “Traducir”.
- Text drawn with Android's scaled font size so system text-size preferences are respected.
- Gentle key-tap haptic feedback when the device supports it.
- Original interface drawn with a custom Canvas view; no third-party keyboard engine or SDK.
- Native Android `InputMethodService`; key layout, touch handling, shift, delete, symbols, space and editor actions are implemented in this module.
- Spanish and English keyboard layouts; translation targets English, Spanish, Portuguese, French, German, Italian and Japanese.
- No third-party keyboard engine, keyboard SDK, suggestion service, telemetry or key-history database.
- Translation is opt-in: the user selects a passage and taps **TRADUCIR**. Only that selection is sent to the configured Ubuntu server.
- A translation preview appears before insertion. The user must tap **INSERTAR** or **COPIAR**.
- Password and visible-password input fields disable translation.
- The Ubuntu API token is encrypted with a non-exportable AES key in Android Keystore.
- Network requests use HTTPS. When the configured server cannot be reached, the keyboard displays **No se pudo conectar a la nube**.

## Build the APK

From the repository root:

```bash
./gradlew :robad-keyboard:assembleDebug
```

Installable APK:

```
robad-keyboard/build/outputs/apk/debug/robad-keyboard-debug.apk
```

Release build:

```bash
./gradlew :robad-keyboard:assembleRelease
```

GitHub Actions workflow: `.github/workflows/robad-keyboard-build.yml`. It checks the Android package/version, runs the Ubuntu API validation tests and uploads installable APK artifacts.

## Enable the keyboard

1. Install Robad Keyboard.
2. Open the app and set the HTTPS base address for your Ubuntu server and the matching access token.
3. Save the settings and use **PROBAR CONEXIÓN CON UBUNTU**.
4. Open Android's keyboard settings and enable **Teclado Robad**.
5. Select Robad Keyboard as the active input method.

Android requires the user to enable and choose a keyboard explicitly. An installed app cannot silently replace the current keyboard.

## Ubuntu translator

Deployment instructions, systemd unit, Caddy example and Python bridge are in [ubuntu/README.md](ubuntu/README.md).
