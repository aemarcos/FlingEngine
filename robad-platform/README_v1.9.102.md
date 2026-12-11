# Robad 2014 Security v1.9.102

## Robad Studio: API Lua ampliada

Esta actualización conserva como base la edición **Security v1.9.101** y agrega una capa de compatibilidad Lua para crear y probar experiencias desde Robad Studio.

### Funciones agregadas

- Instancias y jerarquía: `Instance.new`, `Part`, `Model`, `Folder`, `Tool`, `Humanoid`, `Attachment`, `Sound`, controles GUI y objetos de red.
- Tipos matemáticos: `Vector2`, `Vector3`, `CFrame`, `Color3`, `BrickColor`, `UDim`, `UDim2`, `Enum`, `Random` y `TweenInfo`.
- Servicios: `Workspace`, `Players`, `Teams`, `RunService`, `TweenService`, `PhysicsService`, `PathfindingService`, `CollectionService`, `Lighting`, `ServerStorage`, `ReplicatedStorage`, `StarterGui`, `SoundService`, `HttpService`, `Debris` y `ProximityPromptService`.
- Juego: atributos, señales, `ValueBase`/`leaderstats`, equipos, herramientas, `ProximityPrompt`, `ClickDetector`, salud y estados de `Humanoid`.
- Mundo: raycasts, consultas de solapamiento, límites de modelos y reglas de grupos de colisión.
- Utilidades: búsqueda de caminos A*, reloj simulado, `task.delay`, `task.cancel`, limpieza diferida, JSON y codificación URL.
- Compatibilidad con las funciones Lua clásicas de Robad.

### Límites importantes

No es el motor original de Roblox. `LocalScript` no tiene un runtime cliente completo; `TweenService` no interpola visualmente; los raycasts usan cajas AABB; Pathfinding usa una cuadrícula A* aproximada; los grupos de colisión guardan reglas pero no sustituyen al solver físico; y los eventos de toque no se generan automáticamente desde el motor. El reloj de tareas y `Debris` avanza mediante `RunService:Step` en la simulación Lua.

Consulta `ROBAD_STUDIO_LUA_API.md` para ver ejemplos y el alcance exacto de cada clase/servicio.

## Seguridad

Se conserva el endurecimiento de CORS, sesiones con hash, cookies seguras, límites de peticiones, validación de origen y permisos de archivos introducidos en v1.9.101. Consulta `SECURITY.md` antes de exponer el servidor a Internet.

## Termux

Detén el servidor anterior y extrae este ZIP encima de tu proyecto Security. No elimines `data/` ni `node_modules/`.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/Robad_2014_Security_v1.9.102.zip -d .
npm install
npm run check
npm run test:studio-api
npm run test:security
bash start-termux.sh
```

La prueba `test:studio-api` incluye comprobaciones dinámicas con Fengari; requiere que `npm install` haya instalado las dependencias.
