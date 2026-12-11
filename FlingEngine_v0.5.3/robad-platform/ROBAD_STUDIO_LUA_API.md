# Robad Studio · API Lua compatible (Security 1.9.102)

Robad incluye una capa de compatibilidad inspirada en Roblox Studio. No es el motor original de Roblox. Los scripts se ejecutan en un worker Lua aislado por evento. Las funciones de esta lista indican el comportamiento de Robad, no una promesa de equivalencia completa con Roblox.

## Construcción y jerarquía

`Instance.new`, `Part`, `BasePart`, `WedgePart`, `MeshPart`, `SpawnLocation`, `TrussPart`, `Model`, `Folder`, `Attachment`, `Decal`, `Texture`, `Tool`, `Humanoid`, `Animator`, `Animation`, `ProximityPrompt`, `ClickDetector`, `Team`, `Sound`, `RemoteEvent`, `RemoteFunction`, `BindableEvent`, `BindableFunction`, `Script`, `LocalScript`, `ModuleScript` y varios contenedores GUI. Las clases de geometría especial siguen renderizándose como bloques estándar.

Métodos: `IsA`, `GetChildren`, `GetDescendants`, `GetBoundingBox`, `GetExtentsSize`, `GetTouchingParts`, `CanCollideWith`, `FindFirstChild`, `FindFirstChildWhichIsA`, `FindFirstAncestor`, `FindFirstAncestorOfClass`, `FindFirstAncestorWhichIsA`, `WaitForChild` inmediato, `GetFullName`, `GetDebugId`, `IsDescendantOf`, `Clone` recursivo, `Destroy`, `ClearAllChildren`, `PivotTo`, `GetPivot`, `GetPropertyChangedSignal`, `SetAttribute`, `GetAttribute`, `GetAttributes` y `GetAttributeChangedSignal`.

## Tipos y utilidades

`Vector3` con operaciones, `Magnitude`, `Unit`, `Dot`, `Cross`, `Lerp`, `Angle`, `FuzzyEq`, `Abs`, `Floor`, `Ceil`, `Sign`, `Min`, `Max` y `FromNormalId`; `Vector2` con operaciones básicas; `Color3.new/fromRGB/fromHex/fromHSV`, `Lerp`, `ToHSV` y `ToHex`; `BrickColor`; `CFrame.new`, `Angles`, `fromEulerAnglesYXZ`, `fromOrientation`, `lookAt`, `PointToWorldSpace`, `PointToObjectSpace`, `VectorToWorldSpace`, `VectorToObjectSpace`, `ToWorldSpace` y `ToObjectSpace` (rotaciones Euler simplificadas); `UDim`, `UDim2`, `NumberRange`, `NumberSequence`, `ColorSequence`, `Rect`, `TweenInfo`, `Random`, `Ray`, `RaycastParams`, `OverlapParams` y subconjunto de `Enum`.

## Servicios

`game:GetService()` reconoce `Workspace`, `Players`, `Teams`, `RunService`, `TweenService`, `CollectionService`, `Lighting`, `ServerStorage`, `ReplicatedStorage`, `StarterGui`, `SoundService`, `HttpService`, `Debris`, `PhysicsService`, `PathfindingService`, `ProximityPromptService`, `WaterService`, `Water`, `Boats`, `Rigs` y `HTTPSService`.

- `Players`: `GetPlayers`, `GetPlayerByUserId`, `GetPlayerFromCharacter`, `FindFirstChild`, `PlayerAdded`, `PlayerRemoving`, `Backpack`, `PlayerGui`, `StarterGear`, `CharacterAdded`, `CharacterRemoving`, `Chatted`, `EquipTool` y `UnequipTools`. El worker representa al jugador que ejecuta el evento; no contiene el roster completo de la sala.
- `Teams`: crear instancias `Team`, `GetTeams`, `Team:GetPlayers`, propiedad `Player.Team`, `PlayerAdded` y `PlayerRemoved`. La asignación funciona dentro del worker del script.
- `CollectionService`: `AddTag`, `RemoveTag`, `HasTag`, `GetTagged`, `GetInstanceAddedSignal` y `GetInstanceRemovedSignal`.
- `Workspace`: `Raycast`, `FindPartOnRay`, `GetPartBoundsInBox`, `GetPartBoundsInRadius`, `GetPartsInPart`, `Blockcast` aproximado, además de jerarquía y gravedad. Los raycasts usan cajas AABB alineadas a ejes, no geometría de mallas ni rotación de piezas.
- `ProximityPromptService`: señales de activación del servidor. `ProximityPrompt:Trigger(player)` permite disparar el evento desde Lua; todavía no dibuja ni procesa la interacción en el cliente.
- `TweenService`: `Create`, `Play` aplica las propiedades finales inmediatamente; no interpola fotogramas. `TweenInfo.new` conserva configuración.
- `HttpService`: `GenerateGUID`, `JSONEncode`, `JSONDecode`, `UrlEncode` y `UrlDecode`; para solicitudes web usa `HTTPSService` seguro de Robad.
- `SoundService`: `Play`, `Stop` y `SetVolume` para sonidos ya configurados.
- `RunService`: `IsServer`, `IsClient`, `IsStudio`, `IsRunning`, `IsEdit`, `IsRunMode`, `GetServerTimeNow`, `Heartbeat`, `Stepped`, `RenderStepped`, `BindToRenderStep`, `UnbindFromRenderStep` y `Step(deltaTime)`. El ciclo no es automático: las señales se disparan cuando el script llama `RunService:Step()` o `RobadStudioStep()`.

## Sistemas de juego

**Valores y leaderstats:** `IntValue`, `NumberValue`, `StringValue`, `BoolValue`, `ObjectValue`, `Vector3Value` y `Color3Value`; propiedad `Value`, señal `Changed` y `GetPropertyChangedSignal('Value')`. Los valores viven en el worker del script y no se guardan en una base de datos permanente.

**Herramientas:** `Tool` con `Equipped`, `Unequipped`, `Activated`, `Deactivated`, `Activate`, `Deactivate`, `Player:EquipTool` y `Player:UnequipTools`. La herramienta puede organizarse en `Backpack`/`Character`; la entrada real del usuario y el equipamiento visual aún no están conectados completamente.

**Interacción:** `ProximityPrompt` con `Triggered`, `TriggerEnded`, `PromptButtonHoldBegan`, `PromptButtonHoldEnded` y `Trigger(player)`; `ClickDetector` con `MouseClick`, `RightMouseClick`, `MouseHoverEnter`, `MouseHoverLeave` y `Click(player)`. Los métodos de disparo son de servidor y no sustituyen la UI/entrada de cliente.

**Humanoid:** `Health`, `MaxHealth`, `HealthChanged`, `Died`, `TakeDamage`, `ChangeState`, `GetState`, `SetStateEnabled` y `GetStateEnabled`. `MoveTo` conserva el destino, pero todavía no mueve NPCs automáticamente mediante pathfinding. `Animator:LoadAnimation` devuelve un `AnimationTrack` lógico con `Play`, `Stop`, `Pause`, `AdjustSpeed` y `AdjustWeight`; no reproduce animación visual en personajes.

**Funciones y datos:** `HttpService:JSONEncode/JSONDecode` admite tablas, arrays, números, booleanos, texto y `JSONNull`; `UrlEncode/UrlDecode` codifica componentes URL.

**Funciones remotas:** `RemoteEvent.OnServerEvent`, `FireAllClients`, `FireClient`; `RemoteFunction.OnServerInvoke`/`Invoke`; `BindableEvent`; `BindableFunction.OnInvoke`/`Invoke`. `RemoteEvent.OnClientEvent` y `FireServer` no tienen runtime cliente Lua.


## Rutas, reloj y grupos de colisión (1.9.102)

**PathfindingService:** `CreatePath({ AgentRadius, AgentHeight, WaypointSpacing })`, `Path:ComputeAsync(start, goal)`, `Path.Status`, `Path:GetWaypoints()`, `Path:CheckOcclusion()` y `Path:Destroy()`. El cálculo usa A* sobre una cuadrícula 2D y evita piezas `CanCollide` con cajas AABB alineadas a ejes. Es útil para prototipos de rutas, pero no es un navmesh: no modela mallas, pendientes, escaleras, saltos reales, terreno, plataformas móviles ni geometría rotada. El tamaño del área de búsqueda y el número de nodos están limitados para proteger el worker.

**PhysicsService:** `RegisterCollisionGroup`, `UnregisterCollisionGroup`, `CollisionGroupSetCollidable`, `CollisionGroupsAreCollidable`, `GetRegisteredCollisionGroups`, `GetCollisionGroupId`, `GetCollisionGroupName`, `SetPartCollisionGroup` y `GetCollisionGroupContainsPart`. Los grupos y las reglas se guardan en el worker; todavía no modifican la respuesta física del motor cliente.

**Reloj de simulación:** `RunService:Step(deltaTime)` o `RobadStudioStep(deltaTime)` avanzan un reloj lógico y disparan `Stepped` y `Heartbeat`. `task.delay` y `Debris:AddItem(instance, seconds)` se ejecutan al avanzar ese reloj. `task.cancel` cancela una tarea pendiente. No hay temporizador automático: un worker de evento no permanece vivo esperando tiempo real. `task.wait` devuelve el intervalo solicitado, pero no suspende la ejecución.

Ejemplo:

```lua
local RunService = game:GetService('RunService')
local Debris = game:GetService('Debris')
local completed = false

task.delay(2, function()
    completed = true
end)

local temporaryPart = Instance.new('Part')
temporaryPart.Parent = workspace
Debris:AddItem(temporaryPart, 2)

RunService.Heartbeat:Connect(function(deltaTime)
    print('Heartbeat simulado:', deltaTime)
end)

-- En el worker de prueba, el juego avanza el reloj de forma explícita.
RobadStudioStep(2)
assert(completed == true)
assert(temporaryPart._destroyed == true)
```

Ejemplo de ruta:

```lua
local PathfindingService = game:GetService('PathfindingService')
local path = PathfindingService:CreatePath({
    AgentRadius = 2,
    AgentHeight = 5,
    WaypointSpacing = 4
})
path:ComputeAsync(Vector3.new(0, 4, 0), Vector3.new(24, 4, 16))
if path.Status == Enum.PathStatus.Success then
    for _, waypoint in ipairs(path:GetWaypoints()) do
        print(waypoint.Position)
    end
end
```

## Ejemplo de leaderstats, equipo y herramienta

```lua
local Players = game:GetService('Players')
local Teams = game:GetService('Teams')
local player = Players:GetPlayers()[1]

local stats = Instance.new('Folder')
stats.Name = 'leaderstats'
stats.Parent = player
local coins = Instance.new('IntValue')
coins.Name = 'Coins'
coins.Value = 25
coins.Parent = stats

local builders = Instance.new('Team')
builders.Name = 'Builders'
builders.Parent = Teams
player.Team = builders

local tool = Instance.new('Tool')
tool.Name = 'Hammer'
tool.Parent = player.Backpack
tool.Activated:Connect(function()
    coins.Value = coins.Value + 1
end)
```

## Límites importantes

Esta capa no implementa el runtime cliente de `LocalScript`, `UserInputService`, `ContextActionService`, chat de cliente, DataStore persistente, MarketplaceService, física completa, detección automática de `Touched`, movimiento automático de NPC, reproducción de animaciones, audio arbitrario, GUI avanzada ni streaming de todos los servicios originales. `WaitForChild` es inmediato, `Signal:Wait` no suspende el worker, `task.delay` y `Debris` solo avanzan con el reloj manual de `RunService:Step` y `TweenService` no interpola. `PathfindingService` es A* aproximado sobre AABB y `PhysicsService` no cambia aún la física real. `ProximityPrompt:Trigger` y `ClickDetector:Click` disparan señales desde Lua, no son interacción física del jugador.

Para ejecutar pruebas en el proyecto: `npm run test:studio-api`. La prueba dinámica usa la dependencia `fengari` instalada por `npm install`; el test estático puede ejecutarse sin instalar dependencias con `node scripts/test-robad-studio-advanced-static.js`.

## Funciones Lua adicionales (Robad 1.9.103)

El entorno también incluye estos ayudantes cuando la versión de Lua no los ofrece:

- `math.round(numero)`: redondea al entero más cercano, incluidos valores negativos.
- `math.sign(numero)`: devuelve `-1`, `0` o `1`.
- `math.lerp(inicio, fin, alpha)`: interpolación numérica lineal.
- `string.split(texto, separador)`: divide un texto usando un separador literal (por defecto, coma).
- `string.startswith(texto, prefijo)` y `string.endswith(texto, sufijo)`: comprueban el inicio o final de un texto.
- `table.clone`, `table.clear`, `table.find` y `table.create`: utilidades de tablas compatibles con scripts habituales.

Estas funciones amplían la compatibilidad del runtime de Robad; no convierten el motor en el runtime original de Roblox ni implican compatibilidad total con todas sus APIs.
