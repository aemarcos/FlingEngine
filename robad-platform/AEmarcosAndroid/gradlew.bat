@echo off
setlocal
set VERSION=8.9
if "%GRADLE_USER_HOME%"=="" set GRADLE_USER_HOME=%USERPROFILE%\.gradle
set INSTALL_DIR=%GRADLE_USER_HOME%\aemarcos-wrapper\gradle-%VERSION%
set GRADLE_BIN=%INSTALL_DIR%\bin\gradle.bat
if exist "%GRADLE_BIN%" goto runGradle
if not exist "%GRADLE_USER_HOME%\aemarcos-wrapper" mkdir "%GRADLE_USER_HOME%\aemarcos-wrapper"
set ZIP=%GRADLE_USER_HOME%\aemarcos-wrapper\gradle-%VERSION%-bin.zip
set TEMP_DIR=%GRADLE_USER_HOME%\aemarcos-wrapper\unpack-%VERSION%
echo Descargando Gradle %VERSION%...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri 'https://services.gradle.org/distributions/gradle-%VERSION%-bin.zip' -OutFile '%ZIP%'"
if errorlevel 1 exit /b 1
powershell -NoProfile -ExecutionPolicy Bypass -Command "if (Test-Path '%TEMP_DIR%') { Remove-Item -Recurse -Force '%TEMP_DIR%' }; Expand-Archive -Path '%ZIP%' -DestinationPath '%TEMP_DIR%' -Force"
if errorlevel 1 exit /b 1
if exist "%INSTALL_DIR%" rmdir /s /q "%INSTALL_DIR%"
move "%TEMP_DIR%\gradle-%VERSION%" "%INSTALL_DIR%" >nul
rmdir /s /q "%TEMP_DIR%"
del "%ZIP%"
:runGradle
"%GRADLE_BIN%" -p "%~dp0" %*
exit /b %ERRORLEVEL%
