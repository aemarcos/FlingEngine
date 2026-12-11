# AEmarcos Studio v1.9.67

## Novedades

- Moderación automática activa al arrancar el servidor; no requiere que la cuenta oficial pulse ningún botón.
- El clasificador neuronal analiza texto; políticas de alta confianza detectan amenazas directas, doxxing, phishing de contraseñas y contenido sexual explícito que involucre menores.
- El sistema aplica advertencias y sanciones progresivas a cuentas infractoras y puede suspender experiencias publicadas sin eliminarlas.
- La cuenta oficial `AEmarcos` y sus experiencias están protegidas contra sanciones automáticas.
- Videos/archivos de Shorts quedan excluidos: la IA no los lee, analiza, oculta ni elimina. Los comentarios de texto pueden pasar por moderación textual.
- Recompensas diarias con racha de hasta siete días: 25 ACoins base y 5 ACoins adicionales por día consecutivo, hasta 55.
- La recompensa se reclama desde Logros y se guarda en la cuenta.

## Actualización en Termux

Haz una copia de seguridad de `data/` y extrae esta versión sobre la instalación existente. No elimines `data/`.

```bash
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.67_AutoModerationPlus.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
bash start-termux.sh
```

La moderación automática utiliza reglas de alta confianza para actuar desde el primer inicio. Los pesos aleatorios de la red neuronal nunca provocan sanciones: el clasificador solo se usa para medidas automáticas tras contar con suficientes ejemplos revisados. Los casos no concluyentes no se penalizan.
