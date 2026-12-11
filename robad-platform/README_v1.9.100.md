# Robad 2014 v1.9.100

## Desequipar cuerpo 3D

- La pestaña **Avatar** muestra qué cuerpo está equipado: el cuerpo clásico R6 o un avatar GLB personalizado.
- El botón **DESEQUIPAR CUERPO 3D** envía `equippedAvatarId: ""` al servidor y restaura el cuerpo clásico de Robad en la sesión actual.
- El servidor elimina también el paquete de animaciones activo asociado al avatar 3D y notifica a los demás jugadores de la partida.
- El avatar sigue siendo propiedad de la cuenta y no se elimina del inventario ni del catálogo. Puede volver a equiparse cuando el jugador quiera.
- El control requiere una sesión iniciada y solo se habilita cuando existe un avatar 3D equipado.

## Instalar en Termux

Detén el servidor con `Ctrl + C` y extrae el ZIP encima del proyecto actual. No borres `data/` ni `node_modules/`.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/Robad_2014_Avatar_Unequip_v1.9.100.zip -d .
npm run check
npm run test:avatar-unequip
npm run test:creator-features
bash start-termux.sh
```

La función se ha validado mediante pruebas automáticas del cliente y la ruta de perfil del servidor. La comprobación visual final debe hacerse dentro de una partida real en Android.
