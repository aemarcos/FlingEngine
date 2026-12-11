# AEmarcos Studio v1.9.66 — Moderación neuronal conservadora

## Alcance
- Red neuronal MLP entrenable 56-12-1 que aprende exclusivamente de ejemplos etiquetados por la cuenta oficial verificada AEmarcos.
- En el arranque, las muestras se seleccionan aleatoriamente para revisión. Los pesos iniciales aleatorios nunca causan sanciones.
- La aplicación automática solo se activa después de 24 ejemplos revisados, con al menos 8 ejemplos seguros y 8 infracciones, y exige una puntuación de confianza de 99.5%.
- Las cuentas reciben advertencias y suspensiones progresivas; las sanciones no borran la cuenta ni sus archivos.
- Los juegos creados por usuarios pueden suspenderse sin borrar sus datos. Los juegos incorporados y todos los juegos propiedad de la cuenta oficial AEmarcos están excluidos.
- La cuenta reservada `AEmarcos` está protegida en las comprobaciones de sanciones, aunque falte la marca verificada en un archivo de datos antiguo.
- Los archivos de video y los metadatos de publicación de Shorts quedan fuera del modelo: la IA no lee, oculta ni elimina los videos. Los comentarios escritos son texto independiente y sí pueden pasar por la moderación de mensajes; sancionar una cuenta nunca elimina sus Shorts.

## Panel/API de revisión oficial
Entra con la cuenta oficial y usa el botón **IA Moderación** de la barra superior para revisar muestras con los botones “Es seguro” e “Infracción”.

Todas las rutas requieren sesión de `AEmarcos` con `verified: true`:
- `GET /api/admin/moderation/status` — fase, muestras revisadas y alcance de protección.
- `GET /api/admin/moderation/queue?limit=20` — devuelve muestras aleatorias durante el aprendizaje inicial; luego prioriza casos inciertos.
- `POST /api/admin/moderation/review` con JSON `{ "sampleId": "mod-...", "label": "safe" }` o `label: "violation"` — revisa y entrena la red.

La cuenta oficial debe iniciar sesión y enviar estas solicitudes con su cookie `aemarcos_session` o bearer token. No se sanciona a nadie por la selección aleatoria de muestras.

## Instalación en Termux
Detén el servidor, copia `data/` y extrae esta actualización encima de la carpeta anterior. No borres `data/`.

```bash
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.66_NeuralModeration.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
bash start-termux.sh
```

Los pesos, muestras y ejemplos etiquetados del modelo se guardan en `data/moderation-ai.json`; las cuentas, juegos y Shorts mantienen sus archivos previos.
