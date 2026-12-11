# Robad AI y sesiones de dispositivos · 1.9.103

## Robad AI en Studio

En Robad Studio aparece el panel **Robad AI**. Escribe una instrucción y pulsa **GENERAR Y EDITAR**. Si hay un bloque seleccionado, Robad puede aplicar cambios permitidos a su nombre, posición, dimensiones, color o física. También coloca una propuesta Lua en el editor. El código no se publica automáticamente: debes usar **PROBAR SCRIPT** y **ACEPTAR**.

Sin configurar un proveedor, Robad funciona en **modo local por reglas**. Puede aplicar cambios comunes de bloques y generar plantillas de Lua para solicitudes habituales. No es un modelo generativo completo ni puede responder cualquier tarea de programación.

Para conectar un modelo compatible con la API OpenAI Chat Completions, configura estas variables de entorno en el servidor:

```sh
ROBAD_AI_BASE_URL=https://tu-proveedor.example/v1
ROBAD_AI_MODEL=nombre-del-modelo
ROBAD_AI_API_KEY=tu-clave-privada
```

El proyecto incluye `aemarcos.env.example`. Copia ese archivo como `aemarcos.env` y rellena estas variables; los scripts de arranque de Termux, Ubuntu y Windows cargan ese archivo automáticamente.

`ROBAD_AI_API_KEY` solo se usa en el servidor; no se envía al navegador ni se guarda en el proyecto. Para un proveedor local compatible, usa su dirección local accesible desde el mismo servidor y el nombre del modelo instalado. No publiques ni compartas el archivo o la consola que contiene la clave.

## Botón Pensar más

Al activarlo, Robad solicita una respuesta más extensa al modelo configurado (mayor presupuesto de tokens y tiempo de espera) y ejecuta una validación Lua adicional en un worker aislado del proceso principal. En modo local aplica un análisis de reglas y también pasa por el worker. Tiene un límite de dos solicitudes por minuto y el worker conserva el límite de diez segundos y memoria reducida. Esto aumenta el trabajo de CPU del servidor, pero no garantiza respuestas mejores ni debe usarse para mantener el teléfono trabajando sin límite.

## Seguridad de cuenta: dispositivos

Abre **Dispositivos** en el menú. La lista muestra las sesiones de la misma cuenta, el tipo de dispositivo aproximado, sistema operativo, navegador, fecha de inicio y última actividad. Puedes cerrar una sesión concreta o cerrar todas las sesiones salvo la que estás usando.

La detección utiliza User-Agent y Client Hints cuando el navegador los ofrece. Es aproximada: un navegador puede ocultar o cambiar esos datos, y no siempre permite distinguir con certeza un teléfono de una tablet o un modelo exacto. Robad no recoge direcciones IP, números de serie ni identificadores de hardware para esta pantalla. Una sesión desconocida merece revisarse; cerrar esa sesión invalida su token.

## Más funciones Lua

Se añadieron `math.round`, `math.sign`, `math.lerp`, `string.split`, `string.startswith` y `string.endswith` cuando no existen en la versión de Lua utilizada. La lista completa de servicios, objetos, eventos y limitaciones está en `ROBAD_STUDIO_LUA_API.md`. Robad implementa un runtime propio inspirado en APIs comunes, no el motor original completo de Roblox.

## Termux, Ubuntu y Windows

El servidor usa Node.js y comparte las mismas rutas y módulos en Android/Termux, Linux/Ubuntu y Windows. Mantén la misma carpeta del proyecto y la carpeta `data/` en cada instalación. La IA externa, si se configura, debe ser accesible desde la máquina que ejecuta Node.js.

**Termux (Android):**

```sh
pkg install nodejs-lts
npm install
npm run check
npm run test:robad-ai
bash start-termux.sh
```

**Ubuntu Server / Linux:** instala Node.js 18 o posterior y las herramientas de compilación requeridas por el módulo nativo del proyecto; después:

```sh
npm install
npm run check
npm run test:robad-ai
bash start-ubuntu.sh
```

**Windows (PowerShell):** instala Node.js 18 o posterior y las herramientas de compilación C++ necesarias para el módulo nativo; después, en la carpeta del proyecto:

```powershell
npm.cmd install
npm.cmd run check
npm.cmd run test:robad-ai
powershell -ExecutionPolicy Bypass -File .\start-windows.ps1
```

Si la instalación no tiene disponible un compilador nativo compatible, el motor físico nativo puede fallar al iniciar. Esa dependencia debe resolverse en el sistema operativo destino; este ZIP no instala automáticamente toolchains del sistema.

## Pruebas añadidas

```sh
npm run test:robad-ai
```

Comprueba detección de Android móvil/tablet, Windows, Linux e iPad; cambios básicos de bloques; generación de plantillas Lua y filtrado de propiedades permitidas.
