$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
$SdkRoot = $env:ANDROID_SDK_ROOT
if ([string]::IsNullOrWhiteSpace($SdkRoot)) { $SdkRoot = $env:ANDROID_HOME }
if ([string]::IsNullOrWhiteSpace($SdkRoot)) { $SdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }

if (-not (Get-Command java -ErrorAction SilentlyContinue)) { throw 'No se encuentra Java. Configura JDK 17 o superior.' }
$JavaVersionText = (& javac -version 2>&1 | Out-String).Trim()
if ($JavaVersionText -notmatch 'javac\s+(\d+)') { throw "No pude identificar el JDK: $JavaVersionText" }
if ([int]$Matches[1] -lt 17) { throw "Se necesita JDK 17 o superior. Detectado: $JavaVersionText" }

$AndroidJar = Join-Path $SdkRoot 'platforms/android-35/android.jar'
if (-not (Test-Path $AndroidJar)) {
    throw "Falta Android SDK Platform 35: $AndroidJar. Instala 'Android SDK Platform 35' y 'Android SDK Build-Tools 35.0.0' desde Android Studio > SDK Manager."
}

$SdkForGradle = $SdkRoot.Replace('\', '/')
Set-Content -LiteralPath (Join-Path $ProjectRoot 'local.properties') -Value "sdk.dir=$SdkForGradle" -Encoding ascii
Set-Location $ProjectRoot
& .\gradlew.bat --no-daemon :app:assembleDebug
if ($LASTEXITCODE -ne 0) { throw "Gradle falló con código $LASTEXITCODE. Revisa el primer error, no el último mensaje en cascada." }

$Apk = Join-Path $ProjectRoot 'app/build/outputs/apk/debug/app-debug.apk'
if (-not (Test-Path $Apk)) { throw "Gradle terminó, pero no se encontró el APK esperado: $Apk" }
Write-Host "APK creado correctamente: $Apk"
