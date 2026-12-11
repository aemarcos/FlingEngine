# AEmarcos 2014 v1.9.64

Esta versión añade un recomendador de Shorts entrenable con una red neuronal multicapa (MLP 38-12-1). Empieza con exploración aleatoria y aprende de reproducciones, deslizamientos, likes, dislikes, comentarios y compartidos. El feed carga páginas adicionales al deslizar.

## Instalación / actualización en Termux

1. Detén el servidor con `CTRL + C`.
2. Conserva la carpeta `data/` de tu instalación anterior.
3. Extrae los archivos de esta versión sobre la carpeta del proyecto, reemplazando los archivos de la aplicación. No borres `data/`.
4. Ejecuta `bash start-termux.sh`.

La red neuronal guarda sus perfiles en `data/shorts-ai.json`. Las cuentas, juegos publicados, videos y mensajes permanecen en sus archivos anteriores dentro de `data/`.

## Verificación

- `npm run check` valida la sintaxis del servidor, cliente y pruebas.
- `npm run test:shorts-ai` prueba la extracción de características, entrenamiento, ranking inicial aleatorio y el cambio a recomendaciones personalizadas.

La red neuronal es un MLP local entrenado con señales de interacción del feed; no usa un servicio externo de IA.
