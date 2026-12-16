# Formato de paquetes de recursos de RobadMine

RobadMine Android acepta ZIPs de datos con extensión .rpack. No ejecuta bytecode Java desde un paquete.

## Archivos requeridos

El ZIP debe incluir:
- pack.json
- atlas.png

Ejemplo de pack.json:

    {
      "format": 1,
      "name": "Mi conjunto de texturas"
    }

atlas.png debe ser un PNG de 128 × 128. Está dividido en una cuadrícula de 4 × 4, con 32 × 32 píxeles por celda. Las celdas se leen de izquierda a derecha y de arriba abajo.

| Celda | Material |
|---:|---|
| 0 | Parte superior del césped |
| 1 | Lateral del césped |
| 2 | Tierra |
| 3 | Piedra / adoquín |
| 4 | Arena |
| 5 | Corteza |
| 6 | Corte del tronco |
| 7 | Tablones |
| 8 | Hojas |
| 9 | Agua |
| 10 | Mineral de carbón |
| 11 | Ladrillo |
| 12 | Nieve |
| 13 | Grava |
| 14 | Mineral de hierro |
| 15 | Vidrio |

El importador revisa el contenido del ZIP, limita los datos descomprimidos a 4 MB y valida el tamaño del atlas. Ignora archivos no reconocidos y nunca ejecuta código.

## Instalar en RobadMine

1. Crea un ZIP con pack.json y atlas.png.
2. Cambia el nombre del ZIP para que termine en .rpack.
3. En RobadMine, pulsa Paquetes de texturas y selecciona el archivo.
4. Abre un mundo nuevo para aplicar el paquete.

## Nota sobre Forge

Los mods de Forge se crean para Minecraft Java Edition y una versión concreta del juego. Un JAR de Forge no es un paquete de texturas de RobadMine y no se puede instalar en la aplicación Android.
