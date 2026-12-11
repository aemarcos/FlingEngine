# AEmarcos 2014 v1.9.36

## Novedades

### Borrar juegos propios
- En AEmarcos Studio, selecciona una experiencia publicada y pulsa **BORRAR**.
- El servidor exige sesión y comprueba que `owner` coincide con el usuario autenticado.
- No permite borrar juegos incorporados del sistema ni experiencias de otro creador.
- La eliminación retira la experiencia del catálogo, desconecta a quienes estén dentro, detiene temporizadores y elimina sus sectores de `data/world-chunks`.

### Reinicio coordinado del clúster
- Solo la cuenta oficial verificada `AEmarcos` puede iniciar la operación.
- El servidor principal envía una solicitud HMAC-SHA256 firmada a cada URL en `AEMARCOS_PEER_SERVERS`.
- Cada peer valida un secreto compartido de al menos 32 caracteres, marca temporal de 60 segundos y nonce de un solo uso.
- La solicitud entrante reinicia únicamente ese peer; no se propaga a los demás, evitando bucles.
- Un nodo informa si aceptó o no el reinicio. Los servidores no disponibles no se pueden reiniciar remotamente.

## Configuración común del clúster

En cada servidor crea `aemarcos.env` a partir de `aemarcos.env.example`.

1. Configura `AEMARCOS_PUBLIC_URL` con la URL pública propia de ese servidor.
2. Configura `AEMARCOS_PEER_SERVERS` con las URL HTTPS de los demás servidores, separadas por comas. No incluyas la URL propia.
3. Genera un secreto una sola vez:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

4. Copia exactamente el mismo valor a `AEMARCOS_CLUSTER_SECRET` en Termux, Ubuntu y Windows. No lo publiques ni lo pongas en Lua o JavaScript del cliente.
5. Comprueba que las URL sean accesibles desde el servidor principal. El endpoint de coordinación exige HTTPS, salvo loopback HTTP para pruebas locales.

La operación de coordinación no sincroniza por sí misma cuentas ni mundos. Para failover, los nodos deben compartir o replicar las carpetas de datos y los sectores de las experiencias por un mecanismo de almacenamiento confiable.

## Supervisar y reiniciar el proceso

El reinicio controlado hace que `server.js` termine con código 0. El proceso supervisor debe iniciarlo de nuevo. La protección por memoria usa código 75 y debe detenerse para inspección, no entrar en un bucle de reinicio.

### Termux

```bash
bash start-termux.sh
```

### Ubuntu

```bash
bash start-ubuntu.sh
```

Para systemd, copia `deploy/aemarcos.service.example`, ajusta `User`, `WorkingDirectory` y `ExecStart`, luego instala y habilita el servicio. El script `start-ubuntu.sh` supervisa el proceso en primer plano.

### Windows PowerShell

Abre PowerShell en la carpeta del proyecto y ejecuta:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\start-windows.ps1
```

Mantén esa consola o configúrala como tarea/servicio que se inicie al arrancar Windows. El wrapper reinicia el proceso después de una salida controlada y detiene los cierres por memoria/fallos fatales para evitar bucles.

## Pruebas

```bash
npm run check
npm run test:game-delete
npm run test:cluster-restart
npm run test:failover
npm run test:social
```
