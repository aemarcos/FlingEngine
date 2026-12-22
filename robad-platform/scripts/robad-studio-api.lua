-- Robad Studio Lua compatibility layer.
-- This intentionally implements only the engine-backed subset documented in
-- ROBAD_STUDIO_LUA_API.md. It does not pretend to be the Roblox engine.

local function vec3(x, y, z)
    return setmetatable({ X = tonumber(x) or 0, Y = tonumber(y) or 0, Z = tonumber(z) or 0 }, Vector3._mt)
end

Vector3 = {
    _mt = {},
    new = vec3,
    zero = nil,
    one = nil
}
Vector3.zero = vec3(0, 0, 0)
Vector3.one = vec3(1, 1, 1)
Vector3._mt.__add = function(a, b) return vec3(a.X + b.X, a.Y + b.Y, a.Z + b.Z) end
Vector3._mt.__sub = function(a, b) return vec3(a.X - b.X, a.Y - b.Y, a.Z - b.Z) end
Vector3._mt.__unm = function(a) return vec3(-a.X, -a.Y, -a.Z) end
Vector3._mt.__mul = function(a, b)
    if type(a) == 'number' then return vec3(a * b.X, a * b.Y, a * b.Z) end
    if type(b) == 'number' then return vec3(a.X * b, a.Y * b, a.Z * b) end
    return vec3(a.X * b.X, a.Y * b.Y, a.Z * b.Z)
end
Vector3._mt.__div = function(a, b) return vec3(a.X / b, a.Y / b, a.Z / b) end
Vector3._mt.__tostring = function(a) return string.format('%.3f, %.3f, %.3f', a.X, a.Y, a.Z) end
Vector3._mt.__index = function(a, key)
    if key == 'Magnitude' then return math.sqrt(a.X * a.X + a.Y * a.Y + a.Z * a.Z) end
    if key == 'Unit' then
        local magnitude = math.sqrt(a.X * a.X + a.Y * a.Y + a.Z * a.Z)
        if magnitude <= 0 then return vec3(0, 0, 0) end
        return vec3(a.X / magnitude, a.Y / magnitude, a.Z / magnitude)
    end
    if key == 'Dot' then return function(self, other) return self.X * other.X + self.Y * other.Y + self.Z * other.Z end end
    if key == 'Cross' then return function(self, other) return vec3(self.Y * other.Z - self.Z * other.Y, self.Z * other.X - self.X * other.Z, self.X * other.Y - self.Y * other.X) end end
    if key == 'Lerp' then return function(self, other, alpha) alpha = math.max(0, math.min(1, tonumber(alpha) or 0)); return self + (other - self) * alpha end end
    return rawget(a, key)
end

Color3 = {}
function Color3.new(r, g, b)
    return { R = math.max(0, math.min(1, tonumber(r) or 0)), G = math.max(0, math.min(1, tonumber(g) or 0)), B = math.max(0, math.min(1, tonumber(b) or 0)) }
end
function Color3.fromRGB(r, g, b) return Color3.new((tonumber(r) or 0) / 255, (tonumber(g) or 0) / 255, (tonumber(b) or 0) / 255) end
function Color3.fromHex(hex)
    local value = tostring(hex or ''):gsub('#', '')
    if #value ~= 6 or not value:match('^%x%x%x%x%x%x$') then return Color3.fromRGB(185, 185, 177) end
    return Color3.fromRGB(tonumber(value:sub(1, 2), 16), tonumber(value:sub(3, 4), 16), tonumber(value:sub(5, 6), 16))
end
function Color3.fromHSV(h, s, v)
    h = (tonumber(h) or 0) % 1
    s = math.max(0, math.min(1, tonumber(s) or 0))
    v = math.max(0, math.min(1, tonumber(v) or 0))
    local sector = h * 6
    local index = math.floor(sector)
    local fraction = sector - index
    local p, q, t = v * (1 - s), v * (1 - s * fraction), v * (1 - s * (1 - fraction))
    local values = {
        { v, t, p }, { q, v, p }, { p, v, t },
        { p, q, v }, { t, p, v }, { v, p, q }
    }
    local rgb = values[(index % 6) + 1]
    return Color3.new(rgb[1], rgb[2], rgb[3])
end
function Color3.toHex(color)
    if type(color) == 'string' and color:match('^#%x%x%x%x%x%x$') then return color end
    if type(color) ~= 'table' then return '#b9b9b1' end
    return string.format('#%02x%02x%02x', math.floor((tonumber(color.R) or 0.72) * 255 + 0.5), math.floor((tonumber(color.G) or 0.72) * 255 + 0.5), math.floor((tonumber(color.B) or 0.69) * 255 + 0.5))
end

BrickColor = {
    new = function(value)
        if type(value) == 'string' and value:match('^#%x%x%x%x%x%x$') then return { Color = Color3.fromHex(value), Name = value } end
        return { Color = Color3.fromRGB(185, 185, 177), Name = tostring(value or 'Medium stone grey') }
    end
}

local function cframe(x, y, z, rx, ry, rz)
    local position
    if type(x) == 'table' and x.X ~= nil then position = vec3(x.X, x.Y, x.Z)
    else position = vec3(x, y, z) end
    return { Position = position, X = position.X, Y = position.Y, Z = position.Z, RX = tonumber(rx) or 0, RY = tonumber(ry) or 0, RZ = tonumber(rz) or 0 }
end
CFrame = {
    new = cframe,
    Angles = function(rx, ry, rz) return cframe(0, 0, 0, math.deg(rx or 0), math.deg(ry or 0), math.deg(rz or 0)) end,
    fromEulerAnglesYXZ = function(rx, ry, rz) return cframe(0, 0, 0, math.deg(rx or 0), math.deg(ry or 0), math.deg(rz or 0)) end
}

UDim = { new = function(scale, offset) return { Scale = tonumber(scale) or 0, Offset = tonumber(offset) or 0 } end }
UDim2 = { new = function(xs, xo, ys, yo) return { X = UDim.new(xs, xo), Y = UDim.new(ys, yo) } end, fromScale = function(x, y) return UDim2.new(x, 0, y, 0) end, fromOffset = function(x, y) return UDim2.new(0, x, 0, y) end }
Vector2 = { new = function(x, y) return { X = tonumber(x) or 0, Y = tonumber(y) or 0 } end, zero = { X = 0, Y = 0 } }

Enum = {
    Material = { Plastic = 'Plastic', Wood = 'Wood', Grass = 'Grass', Concrete = 'Concrete', Metal = 'Metal', Neon = 'Neon' },
    PartType = { Block = 'Block', Ball = 'Ball', Cylinder = 'Cylinder' },
    Font = { Legacy = 'Legacy', Arial = 'Arial', SourceSans = 'SourceSans' },
    KeyCode = { Space = 'Space', E = 'E', F = 'F', W = 'W', A = 'A', S = 'S', D = 'D' },
    UserInputType = { Keyboard = 'Keyboard', MouseButton1 = 'MouseButton1', Touch = 'Touch' }
}

local Signal = {}
Signal.__index = Signal
function Signal.new() return setmetatable({ _listeners = {} }, Signal) end
function Signal:Connect(callback)
    if type(callback) ~= 'function' then error('Connect necesita una función') end
    local connection = { Connected = true }
    connection.Disconnect = function(self)
        self.Connected = false
        for index, entry in ipairs(self._signal._listeners) do if entry == self then table.remove(self._signal._listeners, index); break end end
    end
    connection._signal = self
    connection._callback = callback
    table.insert(self._listeners, connection)
    return connection
end
function Signal:Once(callback)
    local connection
    connection = self:Connect(function(...)
        connection:Disconnect()
        callback(...)
    end)
    return connection
end
function Signal:Fire(...)
    local listeners = {}
    for index, item in ipairs(self._listeners) do listeners[index] = item end
    for _, item in ipairs(listeners) do
        if item.Connected then
            local ok, err = pcall(item._callback, ...)
            if not ok and warn then warn('[Robad Signal] ' .. tostring(err)) end
        end
    end
end
function Signal:Wait() return nil end

local objectRegistry = {}
local ObjectMethods = {}
local ObjectMt = {}
local function firePropertySignal(object, key)
    local signals = rawget(object, '_propertySignals')
    if signals and signals[key] then signals[key]:Fire() end
    local changed = rawget(object, '_props') and rawget(object, '_props').Changed
    if changed then changed:Fire(key) end
end
local function isPartClass(className)
    return className == 'Part' or className == 'BasePart' or className == 'MeshPart' or className == 'WedgePart' or className == 'SpawnLocation' or className == 'TrussPart'
end
local function isGuiClass(className)
    return className == 'TextLabel' or className == 'TextButton' or className == 'TextBox'
end
local function findByName(name)
    for _, item in ipairs(objectRegistry) do
        if not item._destroyed and item.Name == name then return item end
    end
    return nil
end
local function childrenOf(parent)
    return rawget(parent, '_children') or {}
end
local function addChild(parent, child)
    if type(parent) ~= 'table' or type(child) ~= 'table' then return end
    local list = rawget(parent, '_children')
    if not list then list = {}; rawset(parent, '_children', list) end
    for _, existing in ipairs(list) do if existing == child then return end end
    table.insert(list, child)
    local signal = (rawget(parent, '_props') and rawget(parent, '_props').ChildAdded) or parent.ChildAdded
    if signal then signal:Fire(child) end
end
local function detachChild(parent, child)
    if type(parent) ~= 'table' then return end
    local list = rawget(parent, '_children') or {}
    for index, existing in ipairs(list) do if existing == child then table.remove(list, index); break end end
    local signal = (rawget(parent, '_props') and rawget(parent, '_props').ChildRemoved) or parent.ChildRemoved
    if signal then signal:Fire(child) end
end
local function getWorldRoot(parent)
    local current = parent
    for _ = 1, 32 do
        if current == workspace or current == game.Workspace then return true end
        if type(current) ~= 'table' then return false end
        current = rawget(current, '_props') and rawget(current, '_props').Parent or nil
    end
    return false
end
local function updatePartProperty(object, key)
    if not rawget(object, '_robadCreated') then return end
    local props = rawget(object, '_props')
    local name = tostring(props.Name or 'Part')
    if key == 'Position' then
        local value = props.Position or vec3(0, 4, 0)
        _robadUpdatePart(rawget(object, '_robadPartId') or name, 'Position', value.X, value.Y, value.Z)
    elseif key == 'Size' then
        local value = props.Size or vec3(2, 2, 2)
        _robadUpdatePart(rawget(object, '_robadPartId') or name, 'Size', value.X, value.Y, value.Z)
    elseif key == 'Color' then
        _robadUpdatePart(rawget(object, '_robadPartId') or name, 'Color', Color3.toHex(props.Color))
    elseif key == 'Anchored' then
        _robadUpdatePart(rawget(object, '_robadPartId') or name, 'Anchored', props.Anchored == true)
    elseif key == 'Name' then
        _robadUpdatePart(rawget(object, '_robadPartId') or tostring(rawget(object, '_lastName') or name), 'Name', name)
        rawset(object, '_lastName', name)
    elseif key == 'CFrame' then
        local value = props.CFrame
        if type(value) == 'table' and value.Position then
            _robadUpdatePart(rawget(object, '_robadPartId') or name, 'CFrame', value.Position.X, value.Position.Y, value.Position.Z, value.RX or 0, value.RY or 0, value.RZ or 0)
        end
    end
end
local function publishPart(object)
    if rawget(object, '_robadCreated') or not isPartClass(object.ClassName) then return end
    local props = rawget(object, '_props')
    local position = props.Position or vec3(0, 4, 0)
    local size = props.Size or vec3(2, 2, 2)
    local partId = _robadCreatePart(tostring(props.Name or 'Part'), position.X, position.Y, position.Z, size.X, size.Y, size.Z, Color3.toHex(props.Color), props.Anchored ~= false)
    rawset(object, '_robadPartId', partId)
    rawset(object, '_robadCreated', true)
    rawset(object, '_lastName', tostring(props.Name or 'Part'))
end
local function publishGuiElement(object)
    if rawget(object, '_robadGuiCreated') or not isGuiClass(object.ClassName) then return end
    local parent = object.Parent
    if type(parent) ~= 'table' or parent.ClassName ~= 'ScreenGui' then return end
    local elementType = object.ClassName == 'TextButton' and 'button' or 'text'
    _robadAddGuiElement(parent.Name, object.Name, elementType, tostring(object.Text or ''), tostring(object.RemoteEventName or ''))
    rawset(object, '_robadGuiCreated', true)
end
local function attachToWorld(object)
    if isPartClass(object.ClassName) then publishPart(object); return end
    for _, child in ipairs(childrenOf(object)) do attachToWorld(child) end
end
function ObjectMt.__index(self, key)
    local internal = rawget(self, key)
    if internal ~= nil then return internal end
    if ObjectMethods[key] then return ObjectMethods[key] end
    local props = rawget(self, '_props')
    return props and props[key] or nil
end
function ObjectMt.__newindex(self, key, value)
    local props = rawget(self, '_props')
    local previous = props[key]
    if key == 'Parent' then
        if previous then detachChild(previous, self) end
        props[key] = value
        if value then addChild(value, self) end
        if self.ClassName == 'ScreenGui' and value == game.StarterGui then _robadCreateScreenGui(self.Name)
        elseif isGuiClass(self.ClassName) then publishGuiElement(self)
        elseif isPartClass(self.ClassName) and getWorldRoot(value) then publishPart(self)
        elseif self.ClassName == 'Model' and getWorldRoot(value) then attachToWorld(self) end
        if self.ClassName == 'RemoteEvent' and value == game.ReplicatedStorage then
            game.ReplicatedStorage.CreateRemoteEvent(self.Name)
            RobadStudioRegisterEvent(self)
        end
        firePropertySignal(self, 'Parent')
        local ancestry = rawget(self, '_props').AncestryChanged
        if ancestry then ancestry:Fire(self, value) end
        return
    end
    props[key] = value
    if key == 'Name' then
        rawset(self, '_lastName', tostring(previous or value))
        if self.ClassName == 'RemoteEvent' and self.Parent == game.ReplicatedStorage then RobadStudioRegisterEvent(self); game.ReplicatedStorage.CreateRemoteEvent(tostring(value)) end
        if rawget(self, '_robadCreated') then updatePartProperty(self, 'Name') end
        if self.ClassName == 'ScreenGui' and props.Parent == game.StarterGui then _robadCreateScreenGui(tostring(value)) end
        if isGuiClass(self.ClassName) and rawget(self, '_robadGuiCreated') then publishGuiElement(self) end
    elseif key == 'Text' and isGuiClass(self.ClassName) and rawget(self, '_robadGuiCreated') then
        local parent = props.Parent
        if parent then _robadAddGuiElement(parent.Name, self.Name, self.ClassName == 'TextButton' and 'button' or 'text', tostring(value or ''), tostring(props.RemoteEventName or '')) end
    elseif key == 'Enabled' and self.ClassName == 'ScreenGui' then
        _robadSetGuiVisible(self.Name, value ~= false)
    elseif rawget(self, '_robadCreated') and (key == 'Position' or key == 'Size' or key == 'Color' or key == 'Anchored' or key == 'CFrame') then
        updatePartProperty(self, key)
    end
    firePropertySignal(self, key)
end

function ObjectMethods:IsA(className)
    if self.ClassName == className then return true end
    if className == 'Instance' then return true end
    if className == 'BasePart' then return isPartClass(self.ClassName) end
    if className == 'GuiObject' then return isGuiClass(self.ClassName) or self.ClassName == 'Frame' end
    if className == 'PVInstance' then return isPartClass(self.ClassName) or self.ClassName == 'Model' end
    return false
end
function ObjectMethods:GetChildren()
    local result = {}
    for index, child in ipairs(childrenOf(self)) do result[index] = child end
    return result
end
function ObjectMethods:GetDescendants()
    local result = {}
    local function visit(parent)
        for _, child in ipairs(childrenOf(parent)) do table.insert(result, child); visit(child) end
    end
    visit(self)
    return result
end
function ObjectMethods:FindFirstChild(name, recursive)
    for _, child in ipairs(childrenOf(self)) do
        if child.Name == name then return child end
        if recursive then local found = child:FindFirstChild(name, true); if found then return found end end
    end
    return nil
end
function ObjectMethods:WaitForChild(name) return self:FindFirstChild(name) end
function ObjectMethods:GetFullName()
    local names = { tostring(self.Name or self.ClassName) }
    local parent = self.Parent
    for _ = 1, 16 do
        if type(parent) ~= 'table' then break end
        table.insert(names, 1, tostring(parent.Name or parent.ClassName))
        parent = parent.Parent
    end
    return table.concat(names, '.')
end
function ObjectMethods:Destroy()
    if self._destroyed then return end
    for _, child in ipairs(self:GetChildren()) do child:Destroy() end
    if self.Parent then detachChild(self.Parent, self) end
    if self._robadCreated then _robadDestroyPart(rawget(self, '_robadPartId') or self.Name) end
    rawset(self, '_destroyed', true)
    rawget(self, '_props').Parent = nil
end
function ObjectMethods:Clone()
    local clone = Instance.new(self.ClassName)
    for key, value in pairs(self._props) do
        if key ~= 'Parent' and key ~= 'Name' then clone[key] = value end
    end
    clone.Name = tostring(self.Name or self.ClassName) .. 'Copy'
    return clone
end
function ObjectMethods:IsDescendantOf(ancestor)
    local parent = self.Parent
    for _ = 1, 32 do
        if parent == ancestor then return true end
        if type(parent) ~= 'table' then return false end
        parent = parent.Parent
    end
    return false
end
function ObjectMethods:GetPivot()
    if self.ClassName == 'Model' then
        local primary = self.PrimaryPart or self:FindFirstChildWhichIsA('BasePart', true)
        if primary then return CFrame.new(primary.Position) end
    end
    if self.Position then return CFrame.new(self.Position) end
    return CFrame.new(0, 0, 0)
end
function ObjectMethods:PivotTo(targetCFrame)
    if type(targetCFrame) ~= 'table' or not targetCFrame.Position then return end
    local descendants = self.ClassName == 'Model' and self:GetDescendants() or { self }
    local pivot = self:GetPivot().Position
    local delta = targetCFrame.Position - pivot
    for _, child in ipairs(descendants) do
        if isPartClass(child.ClassName) then child.Position = child.Position + delta end
    end
end
function ObjectMethods:FindFirstChildWhichIsA(className, recursive)
    for _, child in ipairs(childrenOf(self)) do
        if child:IsA(className) then return child end
        if recursive then local found = child:FindFirstChildWhichIsA(className, true); if found then return found end end
    end
    return nil
end
function ObjectMethods:GetPropertyChangedSignal(propertyName)
    if not self._propertySignals then rawset(self, '_propertySignals', {}) end
    if not self._propertySignals[propertyName] then self._propertySignals[propertyName] = Signal.new() end
    return self._propertySignals[propertyName]
end

Instance = {}
function Instance.new(className)
    className = tostring(className or 'Folder')
    local defaults = {
        Name = className, ClassName = className, Parent = nil, Position = vec3(0, 4, 0), Size = vec3(2, 2, 2),
        Color = Color3.fromRGB(185, 185, 177), Anchored = true, CanCollide = true,
        Transparency = 0, Material = Enum.Material.Plastic, Text = '', Enabled = true,
        RemoteEventName = '', Changed = Signal.new(), ChildAdded = Signal.new(),
        ChildRemoved = Signal.new(), AncestryChanged = Signal.new()
    }
    local object = setmetatable({}, ObjectMt)
    rawset(object, '_props', defaults)
    rawset(object, '_children', {})
    rawset(object, '_destroyed', false)
    rawset(object, '_propertySignals', {})
    table.insert(objectRegistry, object)
    if isPartClass(className) then
        object.Touched = Signal.new()
        object.TouchEnded = Signal.new()
    end
    if className == 'RemoteEvent' then
        object.OnServerEvent = Signal.new()
        object.OnClientEvent = Signal.new()
    elseif className == 'BindableEvent' then
        object.Event = Signal.new()
        object.Fire = function(_, ...) object.Event:Fire(...) end
    elseif className == 'RemoteFunction' then
        object.OnServerInvoke = nil
    elseif isGuiClass(className) then
        object.Activated = Signal.new()
        object.MouseButton1Click = object.Activated
    end
    return object
end

local function playerObject(name)
    return { Name = tostring(name or ''), DisplayName = tostring(name or ''), UserId = 0, AccountAge = 0, IsRobadPlayer = true }
end
local currentPlayer = playerObject(__robadPlayerName or '')
local players = game.Players
players.PlayerAdded = Signal.new()
players.PlayerRemoving = Signal.new()
function players:GetPlayers() return { currentPlayer } end
function players:GetPlayerByUserId(userId) if tonumber(userId) == currentPlayer.UserId then return currentPlayer end return nil end
function players:FindFirstChild(name) if tostring(name):lower() == currentPlayer.Name:lower() then return currentPlayer end return nil end
function players:GetPlayerFromCharacter(character) if character == currentPlayer.Character then return currentPlayer end return nil end

local workspaceService = game.Workspace
workspaceService.Gravity = 22
workspaceService.FallenPartsDestroyHeight = -500
workspaceService.ChildAdded = Signal.new()
workspaceService.ChildRemoved = Signal.new()
function workspaceService:GetChildren()
    local result = {}
    for _, object in ipairs(objectRegistry) do if not object._destroyed and object.Parent == workspaceService then table.insert(result, object) end end
    return result
end
function workspaceService:GetDescendants()
    local result = {}
    for _, object in ipairs(objectRegistry) do if not object._destroyed and getWorldRoot(object.Parent) then table.insert(result, object) end end
    return result
end
function workspaceService:FindFirstChild(name, recursive)
    for _, object in ipairs(objectRegistry) do
        if not object._destroyed and object.Name == name and getWorldRoot(object.Parent) then return object end
    end
    return nil
end
function workspaceService:WaitForChild(name) return self:FindFirstChild(name) end

workspace = workspaceService
_G = _G or {}
script = { Name = 'RobadServerScript', ClassName = 'Script' }

local runService = {
    Heartbeat = Signal.new(), Stepped = Signal.new(), RenderStepped = Signal.new(),
    IsServer = function() return true end,
    IsClient = function() return false end
}
local tweenService = {}
function tweenService:Create(instance, _tweenInfo, goals)
    local tween = { Completed = Signal.new(), PlaybackState = 'Begin' }
    function tween:Play()
        for key, value in pairs(goals or {}) do instance[key] = value end
        self.PlaybackState = 'Completed'
        self.Completed:Fire('Completed')
    end
    function tween:Cancel() self.PlaybackState = 'Cancelled'; self.Completed:Fire('Cancelled') end
    return tween
end
local collectionService = { _tags = {} }
function collectionService:AddTag(object, tag)
    self._tags[tag] = self._tags[tag] or {}
    table.insert(self._tags[tag], object)
end
function collectionService:RemoveTag(object, tag)
    for index, entry in ipairs(self._tags[tag] or {}) do if entry == object then table.remove(self._tags[tag], index); break end end
end
function collectionService:HasTag(object, tag)
    for _, entry in ipairs(self._tags[tag] or {}) do if entry == object then return true end end
    return false
end
function collectionService:GetTagged(tag) return self._tags[tag] or {} end
local lighting = { Name = 'Lighting', ClassName = 'Lighting', ClockTime = 14, Brightness = 2, FogStart = 0, FogEnd = 100000, GlobalShadows = true }
local serverStorage = { Name = 'ServerStorage', ClassName = 'ServerStorage', _children = {} }
local debris = {}
function debris:AddItem(_object, _lifetime) if warn then warn('Debris:AddItem: temporizador de destrucción no está disponible en este motor.') end end
local httpService = {}
function httpService:GenerateGUID(wrap)
    local id = string.format('%08x-%04x-%04x-%04x-%012x', math.random(0, 0xffffffff), math.random(0, 0xffff), math.random(0, 0xffff), math.random(0, 0xffff), math.random(0, 0xffffffffffff))
    return wrap and ('{' .. id .. '}') or id
end

game.RunService = runService
 game.TweenService = tweenService
 game.CollectionService = collectionService
 game.Lighting = lighting
 game.ServerStorage = serverStorage
 game.HttpService = httpService
 game.Debris = debris

local serviceTables = {
    Workspace = game.Workspace, Players = game.Players, ReplicatedStorage = game.ReplicatedStorage,
    StarterGui = game.StarterGui, SoundService = game.SoundService, Water = game.Water,
    Boats = game.Boats, Rigs = game.Rigs, HTTPSService = game.HTTPSService,
    RunService = runService, ScriptService = runService, TweenService = tweenService, CollectionService = collectionService,
    Lighting = lighting, ServerStorage = serverStorage, HttpService = httpService, Debris = debris
}
for serviceName, service in pairs(serviceTables) do
    if type(service) == 'table' then
        if service.Name == nil then service.Name = serviceName end
        if service.ClassName == nil then service.ClassName = serviceName end
    end
end

local function installContainerMethods(service)
    if type(service) ~= 'table' then return end
    service.GetChildren = function(self) local result = {}; for index, child in ipairs(rawget(self, '_children') or {}) do result[index] = child end; return result end
    service.FindFirstChild = function(self, name)
        for _, child in ipairs(rawget(self, '_children') or {}) do if child.Name == name then return child end end
        return nil
    end
    service.WaitForChild = function(self, name) return self:FindFirstChild(name) end
end
installContainerMethods(game.ReplicatedStorage)
installContainerMethods(game.StarterGui)
installContainerMethods(game.ServerStorage)

function game:GetService(serviceName)
    local name = tostring(serviceName or '')
    local services = {
        Workspace = workspaceService, Players = players, RunService = runService, ScriptService = runService,
        TweenService = tweenService, CollectionService = collectionService,
        Lighting = lighting, ServerStorage = serverStorage,
        ReplicatedStorage = game.ReplicatedStorage, StarterGui = game.StarterGui,
        SoundService = game.SoundService, HttpService = httpService,
        Debris = debris, WaterService = game.Water, Water = game.Water,
        Boats = game.Boats, Rigs = game.Rigs, HTTPSService = game.HTTPSService,
        Humanoid = game.Humanoid, Animator = game.Animator
    }
    return services[name]
end

local taskApi = {}
function taskApi.wait(seconds) return math.max(0, tonumber(seconds) or 0) end
function taskApi.spawn(callback, ...)
    if type(callback) == 'function' then local ok, err = pcall(callback, ...); if not ok and warn then warn(err) end end
    return { Status = 'Completed' }
end
function taskApi.defer(callback, ...) return taskApi.spawn(callback, ...) end
function taskApi.delay(_seconds, _callback, ...)
    if warn then warn('task.delay no ejecuta temporizadores diferidos; usa timerday() para callbacks programados.') end
    return { Status = 'Unsupported' }
end
task = taskApi
if not math.clamp then function math.clamp(value, minimum, maximum) return math.max(minimum, math.min(maximum, value)) end end
if not math.round then function math.round(value) local number = tonumber(value) or 0; if number >= 0 then return math.floor(number + 0.5) end; return math.ceil(number - 0.5) end end
if not math.sign then function math.sign(value) local number = tonumber(value) or 0; if number > 0 then return 1 elseif number < 0 then return -1 end; return 0 end end
if not math.lerp then function math.lerp(a, b, alpha) local amount = tonumber(alpha) or 0; return (tonumber(a) or 0) + ((tonumber(b) or 0) - (tonumber(a) or 0)) * amount end end
if not string.split then
    function string.split(value, separator)
        local source = tostring(value or '')
        local delimiter = tostring(separator or ',')
        local output = {}
        if delimiter == '' then for index = 1, #source do output[#output + 1] = source:sub(index, index) end; return output end
        local cursor = 1
        while true do
            local first, last = source:find(delimiter, cursor, true)
            if not first then output[#output + 1] = source:sub(cursor); break end
            output[#output + 1] = source:sub(cursor, first - 1)
            cursor = last + 1
        end
        return output
    end
end
if not string.startswith then function string.startswith(value, prefix) local source = tostring(value or ''); local start = tostring(prefix or ''); return source:sub(1, #start) == start end end
if not string.endswith then function string.endswith(value, suffix) local source = tostring(value or ''); local ending = tostring(suffix or ''); return ending == '' or source:sub(-#ending) == ending end end
if not table.clone then function table.clone(source) local copy = {}; for key, value in pairs(source) do copy[key] = value end; return copy end end
if not table.clear then function table.clear(source) for key in pairs(source) do source[key] = nil end end end
if not table.find then function table.find(source, value) for index, entry in ipairs(source) do if entry == value then return index end end end end
if not table.create then function table.create() return {} end end

function typeof(value)
    if type(value) ~= 'table' then return type(value) end
    if value.ClassName then return 'Instance' end
    if value.X and value.Y and value.Z then return getmetatable(value) == Vector3._mt and 'Vector3' or 'table' end
    return 'table'
end

local eventObjects = {}
function RobadStudioRegisterEvent(remote)
    eventObjects[remote.Name] = remote
end
function RobadStudioDispatchPlayerAdded(name)
    currentPlayer = playerObject(name)
    players.PlayerAdded:Fire(currentPlayer)
end
function RobadStudioDispatchRemoteEvent(eventName, playerName, payload)
    local remote = eventObjects[tostring(eventName or '')]
    if remote and remote.OnServerEvent then remote.OnServerEvent:Fire(playerObject(playerName), payload) end
end
RobadStudio = {
    Version = '1.9.106',
    Supported = { 'Instance', 'Part', 'Model', 'Folder', 'RemoteEvent', 'ScreenGui', 'TextLabel', 'TextButton', 'Vector3', 'Color3', 'CFrame', 'Players', 'RunService', 'ScriptService', 'TweenService', 'CollectionService', 'Lighting', 'HttpService', 'SoundService', 'Workspace' },
    _firePlayerAdded = RobadStudioDispatchPlayerAdded,
    _fireRemoteEvent = RobadStudioDispatchRemoteEvent
}

-- Attach Roblox-style methods to the existing service tables.
local function serviceArgs(service, first, ...)
    if first == service then return ... end
    return first, ...
end
function game.Workspace.CreatePart(first, ...)
    local name, x, y, z, w, h, d, color, anchored = serviceArgs(game.Workspace, first, ...)
    _robadCreatePart(name or 'Part', x or 0, y or 4, z or 0, w or 2, h or 2, d or 2, color or '#b9b9b1', anchored ~= false)
end
function game.Workspace:FindPartOnRay() return nil end
function game.Workspace:GetServerTimeNow() return 0 end
function game.Players.SetWalkSpeed(first, ...)
    local playerName, speed = serviceArgs(game.Players, first, ...)
    _robadSetWalkSpeed(playerName or currentPlayer.Name, speed or 16)
end
function game.Players.TeleportToPart(first, ...)
    local partName, playerName = serviceArgs(game.Players, first, ...)
    _robadTeleport(partName, playerName or currentPlayer.Name)
end
function game.ReplicatedStorage.CreateRemoteEvent(first, ...)
    local name = serviceArgs(game.ReplicatedStorage, first, ...)
    _robadCreateRemoteEvent(name)
end
function game.ReplicatedStorage.FireAllClients(first, ...)
    local name, payload = serviceArgs(game.ReplicatedStorage, first, ...)
    _robadFireRemoteAll(name, tostring(payload or ''))
end
function game.ReplicatedStorage.FireClient(first, ...)
    local name, playerName, payload = serviceArgs(game.ReplicatedStorage, first, ...)
    _robadFireRemoteClient(name, playerName, tostring(payload or ''))
end

-- Common Roblox-style short names and object constructors.
local starterGui = game.StarterGui
local originalStarterGuiCreate = starterGui.CreateScreenGui
function starterGui.CreateScreenGui(first, ...)
    local name = first == starterGui and select(1, ...) or first
    originalStarterGuiCreate(name)
end

-- RemoteEvent-compatible behavior for server scripts.
local originalInstanceNew = Instance.new
function Instance.new(className)
    local object = originalInstanceNew(className)
    if tostring(className) == 'RemoteEvent' then
        function object:FireAllClients(payload) game.ReplicatedStorage:FireAllClients(self.Name, payload) end
        function object:FireClient(player, payload) game.ReplicatedStorage:FireClient(self.Name, player and player.Name or '', payload) end
        function object:FireServer() if warn then warn('RemoteEvent:FireServer solo está disponible desde clientes.') end end
        function object:Destroy()
            eventObjects[self.Name] = nil
            ObjectMethods.Destroy(self)
        end
    elseif tostring(className) == 'Sound' then
        function object:Play() game.SoundService.Play(self.Name) end
        function object:Stop() game.SoundService.Stop(self.Name) end
    end
    return object
end

-- Parent assignment is now intercepted by ObjectMt for all Instance objects.

-- ---------------------------------------------------------------------------
-- Robad Studio advanced compatibility pack (1.9.105)
-- Local/server-worker semantics only; unsupported client/engine behavior is
-- intentionally not simulated as if it were the original Roblox runtime.
-- ---------------------------------------------------------------------------

-- Additional common enums.
Enum.EasingStyle = { Linear = 'Linear', Sine = 'Sine', Quad = 'Quad', Cubic = 'Cubic', Quart = 'Quart', Quint = 'Quint', Exponential = 'Exponential', Circular = 'Circular', Back = 'Back', Bounce = 'Bounce', Elastic = 'Elastic' }
Enum.EasingDirection = { In = 'In', Out = 'Out', InOut = 'InOut' }
Enum.RaycastFilterType = { Exclude = 'Exclude', Include = 'Include', Blacklist = 'Exclude', Whitelist = 'Include' }
Enum.HumanoidStateType = { None = 'None', Running = 'Running', RunningNoPhysics = 'RunningNoPhysics', Jumping = 'Jumping', Freefall = 'Freefall', Landed = 'Landed', Climbing = 'Climbing', Seated = 'Seated', Swimming = 'Swimming', Dead = 'Dead', Physics = 'Physics', GettingUp = 'GettingUp', FallingDown = 'FallingDown', PlatformStanding = 'PlatformStanding' }
Enum.PathStatus = { Success = 'Success', NoPath = 'NoPath', ClosestNoPath = 'ClosestNoPath' }
Enum.PathWaypointAction = { Walk = 'Walk', Jump = 'Jump' }
Enum.SurfaceType = { Smooth = 'Smooth', Studs = 'Studs', Inlet = 'Inlet', Universal = 'Universal', Weld = 'Weld', Glue = 'Glue', Hinge = 'Hinge', Motor = 'Motor' }
Enum.NormalId = { Top = 'Top', Bottom = 'Bottom', Left = 'Left', Right = 'Right', Front = 'Front', Back = 'Back' }
Enum.Material.Water = 'Water'
Enum.Material.Slate = 'Slate'
Enum.Material.Sand = 'Sand'
Enum.Material.Ice = 'Ice'
Enum.Material.Snow = 'Snow'
Enum.Material.Fabric = 'Fabric'
Enum.Material.Glass = 'Glass'
Enum.Material.SmoothPlastic = 'SmoothPlastic'
Enum.PartType.Ball = 'Ball'
Enum.PartType.Cylinder = 'Cylinder'
Enum.PartType.Block = 'Block'

-- Roblox-like value objects, attributes and editor hierarchy utilities.
local function isValueClass(className)
    return className == 'IntValue' or className == 'NumberValue' or className == 'StringValue'
        or className == 'BoolValue' or className == 'ObjectValue' or className == 'Vector3Value'
        or className == 'Color3Value' or className == 'ValueBase'
end
local function defaultValueFor(className)
    if className == 'StringValue' then return '' end
    if className == 'BoolValue' then return false end
    if className == 'ObjectValue' then return nil end
    if className == 'Vector3Value' then return Vector3.zero end
    if className == 'Color3Value' then return Color3.new(0, 0, 0) end
    return 0
end

local originalFirePropertySignal = firePropertySignal
firePropertySignal = function(object, key)
    local props = rawget(object, '_props') or {}
    if isValueClass(object.ClassName) and key == 'Value' then
        local signals = rawget(object, '_propertySignals')
        if signals and signals[key] then signals[key]:Fire(props.Value) end
        if props.Changed then props.Changed:Fire(props.Value) end
        return
    end
    originalFirePropertySignal(object, key)
end

function ObjectMethods:SetAttribute(attributeName, value)
    local name = tostring(attributeName or '')
    if name == '' or #name > 100 then error('Nombre de atributo inválido') end
    local attributes = rawget(self, '_attributes')
    if not attributes then attributes = {}; rawset(self, '_attributes', attributes) end
    local previous = attributes[name]
    if previous == value then return end
    attributes[name] = value
    local signals = rawget(self, '_attributeSignals')
    if signals and signals[name] then signals[name]:Fire(value) end
    local changed = self.AttributeChanged
    if changed then changed:Fire(name) end
end
function ObjectMethods:GetAttribute(attributeName)
    local attributes = rawget(self, '_attributes') or {}
    return attributes[tostring(attributeName or '')]
end
function ObjectMethods:GetAttributes()
    local copy = {}
    for key, value in pairs(rawget(self, '_attributes') or {}) do copy[key] = value end
    return copy
end
function ObjectMethods:GetAttributeChangedSignal(attributeName)
    local name = tostring(attributeName or '')
    local signals = rawget(self, '_attributeSignals')
    if not signals then signals = {}; rawset(self, '_attributeSignals', signals) end
    if not signals[name] then signals[name] = Signal.new() end
    return signals[name]
end
function ObjectMethods:ClearAllChildren()
    for _, child in ipairs(self:GetChildren()) do child:Destroy() end
end
function ObjectMethods:FindFirstAncestor(name)
    local parent = self.Parent
    for _ = 1, 32 do
        if type(parent) ~= 'table' then return nil end
        if parent.Name == name then return parent end
        parent = parent.Parent
    end
    return nil
end
function ObjectMethods:FindFirstAncestorOfClass(className)
    local parent = self.Parent
    for _ = 1, 32 do
        if type(parent) ~= 'table' then return nil end
        if parent.ClassName == className then return parent end
        parent = parent.Parent
    end
    return nil
end
function ObjectMethods:FindFirstAncestorWhichIsA(className)
    local parent = self.Parent
    for _ = 1, 32 do
        if type(parent) ~= 'table' then return nil end
        if parent.IsA and parent:IsA(className) then return parent end
        parent = parent.Parent
    end
    return nil
end
function ObjectMethods:GetDebugId()
    if not rawget(self, '_debugId') then
        rawset(self, '_debugId', 'Robad-' .. tostring(math.floor(math.random() * 1000000000)))
    end
    return rawget(self, '_debugId')
end

local originalIsA = ObjectMethods.IsA
function ObjectMethods:IsA(className)
    if className == 'ValueBase' then return isValueClass(self.ClassName) end
    if className == 'GuiObject' then
        return isGuiClass(self.ClassName) or self.ClassName == 'Frame' or self.ClassName == 'ImageLabel'
            or self.ClassName == 'ImageButton' or self.ClassName == 'ScrollingFrame' or self.ClassName == 'ViewportFrame'
    end
    if className == 'LayerCollector' then return self.ClassName == 'ScreenGui' or self.ClassName == 'BillboardGui' or self.ClassName == 'SurfaceGui' end
    if className == 'PVInstance' then return isPartClass(self.ClassName) or self.ClassName == 'Model' end
    if className == 'LuaSourceContainer' then return self.ClassName == 'Script' or self.ClassName == 'LocalScript' or self.ClassName == 'ModuleScript' end
    if className == 'JointInstance' then return self.ClassName == 'Motor6D' or self.ClassName == 'Weld' or self.ClassName == 'WeldConstraint' end
    return originalIsA(self, className)
end

-- Deep clone keeps hierarchy while allocating fresh signals and Part IDs.
function ObjectMethods:Clone()
    local function cloneTree(source, isRoot)
        local clone = Instance.new(source.ClassName)
        for key, value in pairs(source._props or {}) do
            if key ~= 'Parent' and key ~= 'Name' and key ~= 'Changed' and key ~= 'ChildAdded'
                and key ~= 'ChildRemoved' and key ~= 'AncestryChanged' and key ~= 'Touched'
                and key ~= 'TouchEnded' and key ~= 'Destroying' and key ~= 'Activated'
                and key ~= 'MouseButton1Click' and key ~= 'OnServerEvent' and key ~= 'OnClientEvent'
                and key ~= 'Equipped' and key ~= 'Unequipped' and key ~= 'HealthChanged'
                and key ~= 'Died' and key ~= 'Triggered' and key ~= 'TriggerEnded'
                and key ~= 'PromptButtonHoldBegan' and key ~= 'PromptButtonHoldEnded'
                and key ~= 'MouseClick' and key ~= 'RightMouseClick' and key ~= 'MouseHoverEnter'
                and key ~= 'MouseHoverLeave' and key ~= 'PlayerAdded' and key ~= 'PlayerRemoved'
                and key ~= 'Running' and key ~= 'Jumping' and key ~= 'StateChanged'
                and key ~= 'MoveToFinished' and key ~= 'AnimationPlayed' and key ~= 'CharacterAdded'
                and key ~= 'CharacterRemoving' and key ~= 'Chatted' and key ~= 'Idled'
                and key ~= 'AttributeChanged' and key ~= 'Blocked' and key ~= 'Unblocked' then
                clone[key] = value
            end
        end
        clone.Name = isRoot and (tostring(source.Name or source.ClassName) .. 'Copy') or source.Name
        for _, child in ipairs(source:GetChildren()) do
            local childClone = cloneTree(child, false)
            childClone.Parent = clone
        end
        for key, value in pairs(rawget(source, '_attributes') or {}) do clone:SetAttribute(key, value) end
        return clone
    end
    return cloneTree(self, true)
end

-- Additional instance classes and events.
local previousInstanceNew = Instance.new
Instance.new = function(className)
    className = tostring(className or 'Folder')
    local object = previousInstanceNew(className)
    local props = rawget(object, '_props')
    props.CanQuery = true
    props.CanTouch = true
    props.CastShadow = true
    props.CollisionGroup = 'Default'
    props.Massless = false
    props.Archivable = true
    props.AttributeChanged = Signal.new()
    props.Destroying = Signal.new()
    rawset(object, '_attributes', {})
    rawset(object, '_attributeSignals', {})

    if isValueClass(className) then props.Value = defaultValueFor(className) end
    if className == 'Tool' then
        props.RequiresHandle = true
        props.CanBeDropped = true
        props.ToolTip = ''
        props.Equipped = Signal.new()
        props.Unequipped = Signal.new()
        props.Activated = Signal.new()
        props.Deactivated = Signal.new()
    elseif className == 'ProximityPrompt' then
        props.ActionText = 'Interact'
        props.ObjectText = ''
        props.KeyboardKeyCode = Enum.KeyCode.E
        props.HoldDuration = 0
        props.MaxActivationDistance = 10
        props.RequiresLineOfSight = true
        props.Enabled = true
        props.Triggered = Signal.new()
        props.TriggerEnded = Signal.new()
        props.PromptButtonHoldBegan = Signal.new()
        props.PromptButtonHoldEnded = Signal.new()
    elseif className == 'ClickDetector' then
        props.MaxActivationDistance = 32
        props.MouseClick = Signal.new()
        props.RightMouseClick = Signal.new()
        props.MouseHoverEnter = Signal.new()
        props.MouseHoverLeave = Signal.new()
    elseif className == 'Humanoid' then
        props.Health = 100
        props.MaxHealth = 100
        props.WalkSpeed = 16
        props.JumpPower = 50
        props.HipHeight = 2
        props.State = Enum.HumanoidStateType.Running
        props.HealthChanged = Signal.new()
        props.Died = Signal.new()
        props.Running = Signal.new()
        props.Jumping = Signal.new()
        props.StateChanged = Signal.new()
        props.MoveToFinished = Signal.new()
        rawset(object, '_stateEnabled', {})
    elseif className == 'Team' then
        props.TeamColor = 'Medium stone grey'
        props.AutoAssignable = false
        rawset(object, '_members', {})
        props.PlayerAdded = Signal.new()
        props.PlayerRemoved = Signal.new()
    elseif className == 'Animator' then
        props.AnimationPlayed = Signal.new()
    elseif className == 'Attachment' then
        props.Position = Vector3.zero
        props.Orientation = Vector3.zero
        props.Axis = Vector3.new(1, 0, 0)
        props.SecondaryAxis = Vector3.new(0, 1, 0)
    elseif className == 'Animation' then
        props.AnimationId = ''
    elseif className == 'RaycastParams' then
        props.FilterType = Enum.RaycastFilterType.Exclude
        props.FilterDescendantsInstances = {}
        props.IgnoreWater = false
        props.CollisionGroup = 'Default'
        props.RespectCanCollide = false
    elseif className == 'OverlapParams' then
        props.FilterType = Enum.RaycastFilterType.Exclude
        props.FilterDescendantsInstances = {}
        props.MaxParts = 0
        props.CollisionGroup = 'Default'
        props.RespectCanCollide = false
    elseif className == 'Frame' or className == 'ImageLabel' or className == 'ImageButton' or className == 'ScrollingFrame' then
        props.Visible = true
        props.BackgroundTransparency = 0
        props.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
        props.Position = UDim2.fromScale(0, 0)
        props.Size = UDim2.fromScale(1, 1)
    elseif className == 'UICorner' then
        props.CornerRadius = UDim.new(0, 8)
    elseif className == 'UIStroke' then
        props.Thickness = 1
        props.Color = Color3.fromRGB(0, 0, 0)
        props.Transparency = 0
    elseif className == 'PointLight' or className == 'SpotLight' or className == 'SurfaceLight' then
        props.Enabled = true
        props.Brightness = 1
        props.Range = 8
        props.Color = Color3.new(1, 1, 1)
    end
    return object
end

-- Team service and one Player instance per running Lua worker.
local teamsService = { Name = 'Teams', ClassName = 'Teams', _children = {} }
installContainerMethods(teamsService)
function teamsService:GetTeams()
    local result = {}
    for _, child in ipairs(self._children or {}) do if child.ClassName == 'Team' and not child._destroyed then table.insert(result, child) end end
    return result
end
function teamsService:GetPlayers()
    local result = {}
    for _, child in ipairs(players._children or {}) do if child.ClassName == 'Player' and not child._destroyed then table.insert(result, child) end end
    return result
end
game.Teams = teamsService
serviceTables.Teams = teamsService

local previousObjectNewIndex = ObjectMt.__newindex
ObjectMt.__newindex = function(self, key, value)
    local props = rawget(self, '_props') or {}
    local previous = props[key]
    if isValueClass(self.ClassName) and key == 'Value' then
        if self.ClassName == 'IntValue' then value = math.floor(tonumber(value) or 0)
        elseif self.ClassName == 'NumberValue' then value = tonumber(value) or 0
        elseif self.ClassName == 'StringValue' then value = tostring(value or '')
        elseif self.ClassName == 'BoolValue' then value = value == true
        end
    end
    previousObjectNewIndex(self, key, value)

    if key == 'Parent' and value and getWorldRoot(value) and (self.ClassName == 'Folder' or self.ClassName == 'Model') then
        for _, child in ipairs(childrenOf(self)) do attachToWorld(child) end
    elseif self.ClassName == 'Player' and key == 'Character' and previous ~= value then
        if previous and self.CharacterRemoving then self.CharacterRemoving:Fire(previous) end
        if value and self.CharacterAdded then self.CharacterAdded:Fire(value) end
    elseif self.ClassName == 'Player' and key == 'Team' and previous ~= value then
        if previous and rawget(previous, '_members') then
            for index, member in ipairs(previous._members) do
                if member == self then table.remove(previous._members, index); break end
            end
            if previous.PlayerRemoved then previous.PlayerRemoved:Fire(self) end
        end
        if value and type(value) == 'table' and value.ClassName == 'Team' then
            local members = rawget(value, '_members') or {}
            rawset(value, '_members', members)
            local found = false
            for _, member in ipairs(members) do if member == self then found = true; break end end
            if not found then table.insert(members, self) end
            if value.PlayerAdded then value.PlayerAdded:Fire(self) end
        end
    elseif self.ClassName == 'Humanoid' and key == 'Health' then
        local health = math.max(0, tonumber(value) or 0)
        if self.HealthChanged then self.HealthChanged:Fire(health) end
        if health <= 0 and (tonumber(previous) or 0) > 0 then
            self.State = Enum.HumanoidStateType.Dead
            if self.Died then self.Died:Fire() end
        end
    end
end

-- Replace the initial lightweight player record with an Instance-compatible Player.
playerObject = function(name)
    local player = Instance.new('Player')
    player.Name = tostring(name or '')
    player.DisplayName = tostring(name or '')
    player.UserId = 0
    player.AccountAge = 0
    player.Character = nil
    player.CharacterAdded = Signal.new()
    player.CharacterRemoving = Signal.new()
    player.Chatted = Signal.new()
    player.Idled = Signal.new()
    player.Team = nil
    player.Neutral = true
    local backpack = Instance.new('Backpack')
    backpack.Name = 'Backpack'
    backpack.Parent = player
    local playerGui = Instance.new('PlayerGui')
    playerGui.Name = 'PlayerGui'
    playerGui.Parent = player
    local starterGear = Instance.new('StarterGear')
    starterGear.Name = 'StarterGear'
    starterGear.Parent = player
    player.Parent = players
    return player
end
players._children = {}
currentPlayer = playerObject(__robadPlayerName or '')
installContainerMethods(players)
function players:GetPlayers()
    local result = {}
    for _, child in ipairs(self._children or {}) do if child.ClassName == 'Player' and not child._destroyed then table.insert(result, child) end end
    return result
end
function players:GetPlayerByUserId(userId)
    for _, player in ipairs(self:GetPlayers()) do if tonumber(player.UserId) == tonumber(userId) then return player end end
    return nil
end
function players:FindFirstChild(name)
    for _, player in ipairs(self:GetPlayers()) do if tostring(player.Name):lower() == tostring(name or ''):lower() then return player end end
    return nil
end
function players:GetPlayerFromCharacter(character)
    for _, player in ipairs(self:GetPlayers()) do if player.Character == character then return player end end
    return nil
end
function ObjectMethods:EquipTool(tool)
    if self.ClassName ~= 'Player' or type(tool) ~= 'table' or tool.ClassName ~= 'Tool' then return false end
    local destination = self.Character or self.Backpack
    if not destination then return false end
    tool.Parent = destination
    if tool.Equipped then tool.Equipped:Fire() end
    return true
end
function ObjectMethods:UnequipTools()
    if self.ClassName ~= 'Player' or not self.Backpack then return end
    local character = self.Character
    if not character then return end
    for _, child in ipairs(character:GetChildren()) do
        if child.ClassName == 'Tool' then
            child.Parent = self.Backpack
            if child.Unequipped then child.Unequipped:Fire() end
        end
    end
end
function RobadStudioDispatchPlayerAdded(name)
    local requestedName = tostring(name or '')
    if currentPlayer and currentPlayer.Name == requestedName and not currentPlayer._destroyed then
        players.PlayerAdded:Fire(currentPlayer)
        return currentPlayer
    end
    if currentPlayer and not currentPlayer._destroyed then currentPlayer:Destroy() end
    currentPlayer = playerObject(requestedName)
    players.PlayerAdded:Fire(currentPlayer)
    return currentPlayer
end
function RobadStudioDispatchPlayerRemoving(name)
    local player = players:FindFirstChild(name)
    if not player then return false end
    players.PlayerRemoving:Fire(player)
    player:Destroy()
    if currentPlayer == player then currentPlayer = nil end
    return true
end
function RobadStudioDispatchRemoteEvent(eventName, playerName, payload)
    local remote = eventObjects[tostring(eventName or '')]
    if not remote or not remote.OnServerEvent then return false end
    local invokingPlayer = players:FindFirstChild(playerName)
    if not invokingPlayer then invokingPlayer = playerObject(playerName) end
    remote.OnServerEvent:Fire(invokingPlayer, payload)
    return true
end
RobadStudio._firePlayerAdded = RobadStudioDispatchPlayerAdded
RobadStudio._firePlayerRemoving = RobadStudioDispatchPlayerRemoving
RobadStudio.Version = '1.9.105'

-- Team membership signals, Humanoid health/state helpers and tool activation.
function ObjectMethods:GetPlayers()
    if self.ClassName ~= 'Team' then return {} end
    local result = {}
    for _, player in ipairs(rawget(self, '_members') or {}) do if not player._destroyed then table.insert(result, player) end end
    return result
end
function ObjectMethods:Activate()
    if self.ClassName == 'Tool' then
        if self.Activated then self.Activated:Fire() end
        return true
    end
    return false
end
function ObjectMethods:Deactivate()
    if self.ClassName == 'Tool' then
        if self.Deactivated then self.Deactivated:Fire() end
        return true
    end
    return false
end
function ObjectMethods:Trigger(player)
    if self.ClassName ~= 'ProximityPrompt' or self.Enabled == false then return false end
    local targetPlayer = player or currentPlayer
    if self.PromptButtonHoldBegan then self.PromptButtonHoldBegan:Fire(targetPlayer) end
    if self.Triggered then self.Triggered:Fire(targetPlayer) end
    if game.ProximityPromptService and game.ProximityPromptService.PromptTriggered then game.ProximityPromptService.PromptTriggered:Fire(self, targetPlayer) end
    if self.PromptButtonHoldEnded then self.PromptButtonHoldEnded:Fire(targetPlayer) end
    if self.TriggerEnded then self.TriggerEnded:Fire(targetPlayer) end
    return true
end
function ObjectMethods:Click(player, rightButton)
    if self.ClassName ~= 'ClickDetector' then return false end
    local signal = rightButton and self.RightMouseClick or self.MouseClick
    if signal then signal:Fire(player or currentPlayer) end
    return true
end
function ObjectMethods:TakeDamage(amount)
    if self.ClassName ~= 'Humanoid' then return end
    local damage = math.max(0, tonumber(amount) or 0)
    self.Health = math.max(0, (tonumber(self.Health) or 0) - damage)
end
function ObjectMethods:ChangeState(state)
    if self.ClassName ~= 'Humanoid' then return end
    local previous = self.State
    self.State = state or Enum.HumanoidStateType.None
    if self.StateChanged then self.StateChanged:Fire(previous, self.State) end
end
function ObjectMethods:GetState()
    if self.ClassName ~= 'Humanoid' then return nil end
    return self.State or Enum.HumanoidStateType.Running
end
function ObjectMethods:SetStateEnabled(state, enabled)
    if self.ClassName ~= 'Humanoid' then return end
    local states = rawget(self, '_stateEnabled') or {}
    rawset(self, '_stateEnabled', states)
    states[tostring(state)] = enabled ~= false
end
function ObjectMethods:GetStateEnabled(state)
    if self.ClassName ~= 'Humanoid' then return false end
    local states = rawget(self, '_stateEnabled') or {}
    local enabled = states[tostring(state)]
    return enabled ~= false
end
function ObjectMethods:MoveTo(position)
    if self.ClassName ~= 'Humanoid' then return false end
    self.WalkToPoint = position
    if warn then warn('Humanoid:MoveTo guarda el destino, pero el movimiento de NPC aún no está simulado por el motor.') end
    return false
end

-- AnimationTrack lifecycle is represented for server scripts; no character animation is rendered by this API.
local function makeAnimationTrack(animation)
    local track = {
        Name = tostring(animation and animation.Name or 'AnimationTrack'),
        Animation = animation,
        IsPlaying = false,
        Length = 0,
        TimePosition = 0,
        Speed = 1,
        WeightCurrent = 1,
        Stopped = Signal.new(),
        Ended = Signal.new()
    }
    function track:Play(_fadeTime, weight, speed)
        self.IsPlaying = true
        self.WeightCurrent = tonumber(weight) or 1
        self.Speed = tonumber(speed) or 1
        if self.Animator and self.Animator.AnimationPlayed then self.Animator.AnimationPlayed:Fire(self) end
    end
    function track:Stop()
        if self.IsPlaying then self.IsPlaying = false; self.Stopped:Fire(); self.Ended:Fire() end
    end
    function track:Pause() self.IsPlaying = false end
    function track:AdjustSpeed(speed) self.Speed = tonumber(speed) or 1 end
    function track:AdjustWeight(weight) self.WeightCurrent = tonumber(weight) or 1 end
    function track:Destroy() self:Stop(); self.Animation = nil end
    return track
end
function ObjectMethods:LoadAnimation(animation)
    if self.ClassName ~= 'Animator' then return nil end
    local track = makeAnimationTrack(animation)
    track.Animator = self
    return track
end

-- CollectionService tag signals, with duplicate prevention and removal on destroy.
collectionService._addedSignals = {}
collectionService._removedSignals = {}
function collectionService:GetInstanceAddedSignal(tag)
    tag = tostring(tag or '')
    self._addedSignals[tag] = self._addedSignals[tag] or Signal.new()
    return self._addedSignals[tag]
end
function collectionService:GetInstanceRemovedSignal(tag)
    tag = tostring(tag or '')
    self._removedSignals[tag] = self._removedSignals[tag] or Signal.new()
    return self._removedSignals[tag]
end
function collectionService:AddTag(object, tag)
    if type(object) ~= 'table' then return end
    tag = tostring(tag or '')
    if tag == '' then return end
    self._tags[tag] = self._tags[tag] or {}
    for _, entry in ipairs(self._tags[tag]) do if entry == object then return end end
    table.insert(self._tags[tag], object)
    if self._addedSignals[tag] then self._addedSignals[tag]:Fire(object) end
end
function collectionService:RemoveTag(object, tag)
    tag = tostring(tag or '')
    local entries = self._tags[tag] or {}
    for index, entry in ipairs(entries) do
        if entry == object then
            table.remove(entries, index)
            if self._removedSignals[tag] then self._removedSignals[tag]:Fire(object) end
            break
        end
    end
end
function collectionService:GetTagged(tag)
    local copy = {}
    for _, object in ipairs(self._tags[tostring(tag or '')] or {}) do
        if object and not object._destroyed then table.insert(copy, object) end
    end
    return copy
end
local originalDestroyAdvanced = ObjectMethods.Destroy
function ObjectMethods:Destroy()
    if self._destroyed then return end
    if self.Destroying then self.Destroying:Fire() end
    if self.ClassName == 'Player' and self.Team then self.Team = nil end
    for tag, entries in pairs(collectionService._tags or {}) do
        for index = #entries, 1, -1 do
            if entries[index] == self then
                table.remove(entries, index)
                if collectionService._removedSignals and collectionService._removedSignals[tag] then collectionService._removedSignals[tag]:Fire(self) end
            end
        end
    end
    return originalDestroyAdvanced(self)
end

-- ProximityPromptService reports server-side trigger calls; it does not draw client prompts.
game.ProximityPromptService = {
    Name = 'ProximityPromptService', ClassName = 'ProximityPromptService',
    PromptTriggered = Signal.new(), PromptButtonHoldBegan = Signal.new(),
    PromptButtonHoldEnded = Signal.new(), PromptShown = Signal.new(), PromptHidden = Signal.new()
}
serviceTables.ProximityPromptService = game.ProximityPromptService

-- Raycasting and overlap queries use axis-aligned Part bounds; Part rotation and mesh geometry are not considered.
Ray = { new = function(origin, direction) return { Origin = origin or Vector3.zero, Direction = direction or Vector3.zero } end }
RaycastParams = { new = function()
    local object = Instance.new('RaycastParams')
    return object
end }
OverlapParams = { new = function()
    local object = Instance.new('OverlapParams')
    return object
end }
local function vectorComponents(value)
    if type(value) ~= 'table' then return 0, 0, 0 end
    return tonumber(value.X) or 0, tonumber(value.Y) or 0, tonumber(value.Z) or 0
end
local function isWithinFilter(part, filterList)
    for _, root in ipairs(filterList or {}) do
        if part == root or (type(root) == 'table' and part.IsDescendantOf and part:IsDescendantOf(root)) then return true end
    end
    return false
end
local function partPassesParams(part, params)
    if part.CanQuery == false then return false end
    if params and params.RespectCanCollide and part.CanCollide == false then return false end
    local filterList = params and params.FilterDescendantsInstances or {}
    local filterType = params and params.FilterType or Enum.RaycastFilterType.Exclude
    local matched = isWithinFilter(part, filterList)
    if filterType == Enum.RaycastFilterType.Include then return matched end
    return not matched
end
local function rayAabb(origin, direction, minimum, maximum)
    local ox, oy, oz = vectorComponents(origin)
    local dx, dy, dz = vectorComponents(direction)
    local minX, minY, minZ = vectorComponents(minimum)
    local maxX, maxY, maxZ = vectorComponents(maximum)
    local tMin, tMax = 0, 1
    local normal = Vector3.zero
    local axes = {
        { ox, dx, minX, maxX, Vector3.new(-1, 0, 0), Vector3.new(1, 0, 0) },
        { oy, dy, minY, maxY, Vector3.new(0, -1, 0), Vector3.new(0, 1, 0) },
        { oz, dz, minZ, maxZ, Vector3.new(0, 0, -1), Vector3.new(0, 0, 1) }
    }
    for _, axis in ipairs(axes) do
        local originAxis, directionAxis, low, high, lowNormal, highNormal = axis[1], axis[2], axis[3], axis[4], axis[5], axis[6]
        if math.abs(directionAxis) < 0.0000001 then
            if originAxis < low or originAxis > high then return nil end
        else
            local first = (low - originAxis) / directionAxis
            local second = (high - originAxis) / directionAxis
            local entryNormal = lowNormal
            if first > second then first, second = second, first; entryNormal = highNormal end
            if first > tMin then tMin = first; normal = entryNormal end
            if second < tMax then tMax = second end
            if tMin > tMax then return nil end
        end
    end
    if tMin < 0 or tMin > 1 then return nil end
    return tMin, normal
end
function workspaceService:Raycast(origin, direction, params)
    local ox, oy, oz = vectorComponents(origin)
    local dx, dy, dz = vectorComponents(direction)
    local directionVector = Vector3.new(dx, dy, dz)
    if directionVector.Magnitude <= 0 then return nil end
    local nearest, nearestT, nearestNormal
    for _, part in ipairs(objectRegistry) do
        if not part._destroyed and isPartClass(part.ClassName) and getWorldRoot(part.Parent) and partPassesParams(part, params) then
            local px, py, pz = vectorComponents(part.Position)
            local sx, sy, sz = vectorComponents(part.Size)
            local half = Vector3.new(math.abs(sx) / 2, math.abs(sy) / 2, math.abs(sz) / 2)
            local t, normal = rayAabb(origin, direction, Vector3.new(px - half.X, py - half.Y, pz - half.Z), Vector3.new(px + half.X, py + half.Y, pz + half.Z))
            if t and (not nearestT or t < nearestT) then nearest, nearestT, nearestNormal = part, t, normal end
        end
    end
    if not nearest then return nil end
    local hitPosition = Vector3.new(ox + dx * nearestT, oy + dy * nearestT, oz + dz * nearestT)
    return { Instance = nearest, Position = hitPosition, Normal = nearestNormal, Distance = directionVector.Magnitude * nearestT, Material = nearest.Material or Enum.Material.Plastic }
end
function workspaceService:FindPartOnRay(ray, ignoreDescendant)
    local params = RaycastParams.new()
    if ignoreDescendant then params.FilterDescendantsInstances = { ignoreDescendant } end
    local result = self:Raycast(ray and ray.Origin or Vector3.zero, ray and ray.Direction or Vector3.zero, params)
    if not result then return nil end
    return result.Instance, result.Position, result.Normal, result.Material
end
function workspaceService:GetPartBoundsInBox(boxCFrame, boxSize, params)
    local center = boxCFrame and boxCFrame.Position or boxCFrame or Vector3.zero
    local cx, cy, cz = vectorComponents(center)
    local sx, sy, sz = vectorComponents(boxSize or Vector3.zero)
    local half = Vector3.new(math.abs(sx) / 2, math.abs(sy) / 2, math.abs(sz) / 2)
    local found = {}
    for _, part in ipairs(objectRegistry) do
        if not part._destroyed and isPartClass(part.ClassName) and getWorldRoot(part.Parent) and partPassesParams(part, params) then
            local px, py, pz = vectorComponents(part.Position)
            local qx, qy, qz = vectorComponents(part.Size)
            if math.abs(px - cx) <= half.X + math.abs(qx) / 2 and math.abs(py - cy) <= half.Y + math.abs(qy) / 2 and math.abs(pz - cz) <= half.Z + math.abs(qz) / 2 then
                table.insert(found, part)
                if params and params.MaxParts and params.MaxParts > 0 and #found >= params.MaxParts then break end
            end
        end
    end
    return found
end
function workspaceService:GetPartBoundsInRadius(position, radius, params)
    local x, y, z = vectorComponents(position)
    radius = math.max(0, tonumber(radius) or 0)
    local found = {}
    for _, part in ipairs(objectRegistry) do
        if not part._destroyed and isPartClass(part.ClassName) and getWorldRoot(part.Parent) and partPassesParams(part, params) then
            local px, py, pz = vectorComponents(part.Position)
            local sx, sy, sz = vectorComponents(part.Size)
            local dx = math.max(math.abs(px - x) - math.abs(sx) / 2, 0)
            local dy = math.max(math.abs(py - y) - math.abs(sy) / 2, 0)
            local dz = math.max(math.abs(pz - z) - math.abs(sz) / 2, 0)
            if dx * dx + dy * dy + dz * dz <= radius * radius then
                table.insert(found, part)
                if params and params.MaxParts and params.MaxParts > 0 and #found >= params.MaxParts then break end
            end
        end
    end
    return found
end
function workspaceService:Blockcast(cframeValue, size, direction, params)
    -- Conservative approximation: cast from the box center; extents are not swept.
    return self:Raycast(cframeValue and cframeValue.Position or Vector3.zero, direction, params)
end

-- More complete numeric value helpers and common Roblox constructors.
Vector3._mt.__eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end
Vector3.min = function(a, b) return Vector3.new(math.min(a.X, b.X), math.min(a.Y, b.Y), math.min(a.Z, b.Z)) end
Vector3.max = function(a, b) return Vector3.new(math.max(a.X, b.X), math.max(a.Y, b.Y), math.max(a.Z, b.Z)) end
Vector3.Min = Vector3.min
Vector3.Max = Vector3.max
Vector3.zero = Vector3.new(0, 0, 0)
Vector3.one = Vector3.new(1, 1, 1)
Vector3.FromNormalId = function(normalId)
    local map = { Top = Vector3.new(0, 1, 0), Bottom = Vector3.new(0, -1, 0), Left = Vector3.new(-1, 0, 0), Right = Vector3.new(1, 0, 0), Front = Vector3.new(0, 0, -1), Back = Vector3.new(0, 0, 1) }
    return map[tostring(normalId)] or Vector3.zero
end
local oldVectorIndex = Vector3._mt.__index
Vector3._mt.__index = function(value, key)
    if key == 'FuzzyEq' then return function(self, other, epsilon)
        epsilon = tonumber(epsilon) or 0.0001
        return math.abs(self.X - other.X) <= epsilon and math.abs(self.Y - other.Y) <= epsilon and math.abs(self.Z - other.Z) <= epsilon
    end end
    if key == 'Angle' then return function(self, other)
        local denominator = self.Magnitude * other.Magnitude
        if denominator <= 0 then return 0 end
        local dot = self:Dot(other) / denominator
        return math.acos(math.max(-1, math.min(1, dot)))
    end end
    if key == 'Abs' then return function(self) return Vector3.new(math.abs(self.X), math.abs(self.Y), math.abs(self.Z)) end end
    if key == 'Floor' then return function(self) return Vector3.new(math.floor(self.X), math.floor(self.Y), math.floor(self.Z)) end end
    if key == 'Ceil' then return function(self) return Vector3.new(math.ceil(self.X), math.ceil(self.Y), math.ceil(self.Z)) end end
    if key == 'Sign' then return function(self)
        local function sign(n) return n > 0 and 1 or (n < 0 and -1 or 0) end
        return Vector3.new(sign(self.X), sign(self.Y), sign(self.Z))
    end end
    return oldVectorIndex(value, key)
end

local vector2Meta = {}
local function vec2(x, y) return setmetatable({ X = tonumber(x) or 0, Y = tonumber(y) or 0 }, vector2Meta) end
vector2Meta.__add = function(a, b) return vec2(a.X + b.X, a.Y + b.Y) end
vector2Meta.__sub = function(a, b) return vec2(a.X - b.X, a.Y - b.Y) end
vector2Meta.__mul = function(a, b) if type(a) == 'number' then return vec2(a * b.X, a * b.Y) end; if type(b) == 'number' then return vec2(a.X * b, a.Y * b) end; return vec2(a.X * b.X, a.Y * b.Y) end
vector2Meta.__div = function(a, b) return vec2(a.X / b, a.Y / b) end
vector2Meta.__index = function(a, key)
    if key == 'Magnitude' then return math.sqrt(a.X * a.X + a.Y * a.Y) end
    if key == 'Unit' then local m = a.Magnitude; return m == 0 and vec2(0, 0) or vec2(a.X / m, a.Y / m) end
    if key == 'Dot' then return function(self, other) return self.X * other.X + self.Y * other.Y end end
    if key == 'Lerp' then return function(self, other, alpha) alpha = math.max(0, math.min(1, tonumber(alpha) or 0)); return self + (other - self) * alpha end end
    return rawget(a, key)
end
Vector2.new = vec2
Vector2.zero = vec2(0, 0)
Vector2.one = vec2(1, 1)

local previousColorNew = Color3.new
Color3._mt = {
    __index = function(color, key)
        if key == 'ToHex' then return function(self) return Color3.toHex(self) end end
        if key == 'Lerp' then return function(self, other, alpha)
            alpha = math.max(0, math.min(1, tonumber(alpha) or 0))
            return Color3.new(self.R + ((other.R or 0) - self.R) * alpha, self.G + ((other.G or 0) - self.G) * alpha, self.B + ((other.B or 0) - self.B) * alpha)
        end end
        if key == 'ToHSV' then return function(self)
            local r, g, b = self.R, self.G, self.B
            local maximum, minimum = math.max(r, g, b), math.min(r, g, b)
            local delta = maximum - minimum
            local hue = 0
            if delta > 0 then
                if maximum == r then hue = ((g - b) / delta) % 6
                elseif maximum == g then hue = (b - r) / delta + 2
                else hue = (r - g) / delta + 4 end
                hue = hue / 6
            end
            local saturation = maximum == 0 and 0 or delta / maximum
            return hue, saturation, maximum
        end end
        return nil
    end
}
Color3.new = function(r, g, b)
    local color = previousColorNew(r, g, b)
    return setmetatable(color, Color3._mt)
end

TweenInfo = {
    new = function(time, easingStyle, easingDirection, repeatCount, reverses, delayTime)
        return {
            Time = math.max(0, tonumber(time) or 1),
            EasingStyle = easingStyle or Enum.EasingStyle.Quad,
            EasingDirection = easingDirection or Enum.EasingDirection.Out,
            RepeatCount = math.max(-1, math.floor(tonumber(repeatCount) or 0)),
            Reverses = reverses == true,
            DelayTime = math.max(0, tonumber(delayTime) or 0)
        }
    end
}
NumberRange = { new = function(minimum, maximum) minimum = tonumber(minimum) or 0; return { Min = minimum, Max = tonumber(maximum) or minimum } end }
NumberSequenceKeypoint = { new = function(time, value, envelope) return { Time = tonumber(time) or 0, Value = tonumber(value) or 0, Envelope = tonumber(envelope) or 0 } end }
NumberSequence = { new = function(value) return { Keypoints = type(value) == 'table' and value or { NumberSequenceKeypoint.new(0, tonumber(value) or 0), NumberSequenceKeypoint.new(1, tonumber(value) or 0) } } end }
ColorSequenceKeypoint = { new = function(time, value) return { Time = tonumber(time) or 0, Value = value or Color3.new(1, 1, 1) } end }
ColorSequence = { new = function(value)
    if type(value) == 'table' and value.R ~= nil then return { Keypoints = { ColorSequenceKeypoint.new(0, value), ColorSequenceKeypoint.new(1, value) } } end
    return { Keypoints = type(value) == 'table' and value or {} }
end }
Rect = { new = function(minX, minY, maxX, maxY) return { Min = vec2(minX, minY), Max = vec2(maxX, maxY), Width = (tonumber(maxX) or 0) - (tonumber(minX) or 0), Height = (tonumber(maxY) or 0) - (tonumber(minY) or 0) } end }

local randomMeta = {}
randomMeta.__index = randomMeta
function RandomNew(seed)
    local initial = math.floor(tonumber(seed) or math.random(1, 2147483646)) % 2147483647
    if initial <= 0 then initial = 1 end
    return setmetatable({ _seed = initial }, randomMeta)
end
Random = { new = RandomNew }
function randomMeta:_next()
    self._seed = (self._seed * 48271) % 2147483647
    return self._seed / 2147483647
end
function randomMeta:NextNumber(minimum, maximum)
    local value = self:_next()
    if minimum == nil then return value end
    minimum = tonumber(minimum) or 0
    maximum = tonumber(maximum) or 1
    return minimum + (maximum - minimum) * value
end
function randomMeta:NextInteger(minimum, maximum)
    minimum = math.floor(tonumber(minimum) or 0)
    maximum = math.floor(tonumber(maximum) or minimum)
    if maximum < minimum then minimum, maximum = maximum, minimum end
    return minimum + math.floor(self:_next() * (maximum - minimum + 1))
end
function randomMeta:NextUnitVector()
    local y = self:NextNumber(-1, 1)
    local angle = self:NextNumber(0, math.pi * 2)
    local radius = math.sqrt(math.max(0, 1 - y * y))
    return Vector3.new(radius * math.cos(angle), y, radius * math.sin(angle))
end
function randomMeta:Shuffle(array)
    for index = #array, 2, -1 do
        local swapIndex = self:NextInteger(1, index)
        array[index], array[swapIndex] = array[swapIndex], array[index]
    end
    return array
end
function randomMeta:Clone() return Random.new(self._seed) end

-- Extra service lookup while retaining every legacy service.
local previousGetService = game.GetService
function game:GetService(serviceName)
    local name = tostring(serviceName or '')
    if name == 'Teams' then return teamsService end
    if name == 'ProximityPromptService' then return game.ProximityPromptService end
    return previousGetService(self, serviceName)
end

-- The local player can be removed and recreated in tests or server callbacks.
RobadStudio.Supported = {
    'Instance', 'Part', 'Model', 'Folder', 'Tool', 'ProximityPrompt', 'ClickDetector',
    'Humanoid', 'Animator', 'Animation', 'IntValue', 'NumberValue', 'StringValue', 'BoolValue',
    'ObjectValue', 'Vector3Value', 'Color3Value', 'RemoteEvent', 'RemoteFunction', 'BindableEvent',
    'ScreenGui', 'TextLabel', 'TextButton', 'TextBox', 'Frame', 'ImageLabel', 'ImageButton',
    'Vector2', 'Vector3', 'Color3', 'CFrame', 'Ray', 'RaycastParams', 'OverlapParams',
    'Players', 'Teams', 'RunService', 'TweenService', 'CollectionService', 'Lighting',
    'HttpService', 'SoundService', 'Workspace', 'ProximityPromptService', 'Random', 'TweenInfo'
}

-- Callable function instances (server-side invocation only).
local originalInstanceNewFinal = Instance.new
Instance.new = function(className)
    local object = originalInstanceNewFinal(className)
    if tostring(className) == 'BindableFunction' then
        object.OnInvoke = nil
    elseif tostring(className) == 'RemoteFunction' then
        object.OnServerInvoke = nil
        object.OnClientInvoke = nil
    end
    return object
end
function ObjectMethods:Invoke(...)
    if self.ClassName == 'BindableFunction' then
        if type(self.OnInvoke) ~= 'function' then return nil end
        return self.OnInvoke(...)
    elseif self.ClassName == 'RemoteFunction' then
        if type(self.OnServerInvoke) ~= 'function' then return nil end
        return self.OnServerInvoke(currentPlayer, ...)
    end
    return nil
end

-- Lightweight transform helpers. Translation is exact; Euler composition is
-- supported for vectors, while renderer-side collision remains axis-aligned.
local cframeMeta = {}
local function rotateVectorByEuler(value, rx, ry, rz)
    local x, y, z = vectorComponents(value)
    rx, ry, rz = math.rad(tonumber(rx) or 0), math.rad(tonumber(ry) or 0), math.rad(tonumber(rz) or 0)
    local cy, sy = math.cos(rx), math.sin(rx)
    y, z = y * cy - z * sy, y * sy + z * cy
    local cx, sx = math.cos(ry), math.sin(ry)
    x, z = x * cx + z * sx, -x * sx + z * cx
    local cz, sz = math.cos(rz), math.sin(rz)
    x, y = x * cz - y * sz, x * sz + y * cz
    return Vector3.new(x, y, z)
end
local function inverseRotateVectorByEuler(value, rx, ry, rz)
    return rotateVectorByEuler(value, -(tonumber(rx) or 0), -(tonumber(ry) or 0), -(tonumber(rz) or 0))
end
cframeMeta.__index = function(value, key)
    if key == 'LookVector' then return rotateVectorByEuler(Vector3.new(0, 0, -1), value.RX, value.RY, value.RZ) end
    if key == 'RightVector' then return rotateVectorByEuler(Vector3.new(1, 0, 0), value.RX, value.RY, value.RZ) end
    if key == 'UpVector' then return rotateVectorByEuler(Vector3.new(0, 1, 0), value.RX, value.RY, value.RZ) end
    if key == 'PointToWorldSpace' then return function(self, point) return self.Position + rotateVectorByEuler(point, self.RX, self.RY, self.RZ) end end
    if key == 'VectorToWorldSpace' then return function(self, vector) return rotateVectorByEuler(vector, self.RX, self.RY, self.RZ) end end
    if key == 'PointToObjectSpace' then return function(self, point) return inverseRotateVectorByEuler(point - self.Position, self.RX, self.RY, self.RZ) end end
    if key == 'VectorToObjectSpace' then return function(self, vector) return inverseRotateVectorByEuler(vector, self.RX, self.RY, self.RZ) end end
    if key == 'ToWorldSpace' then return function(self, other)
        local position = self.Position + rotateVectorByEuler(other.Position, self.RX, self.RY, self.RZ)
        return CFrame.new(position, 0, 0, self.RX + (other.RX or 0), self.RY + (other.RY or 0), self.RZ + (other.RZ or 0))
    end end
    if key == 'ToObjectSpace' then return function(self, other)
        local position = inverseRotateVectorByEuler(other.Position - self.Position, self.RX, self.RY, self.RZ)
        return CFrame.new(position, 0, 0, (other.RX or 0) - self.RX, (other.RY or 0) - self.RY, (other.RZ or 0) - self.RZ)
    end end
    return rawget(value, key)
end
cframeMeta.__mul = function(a, b)
    if type(b) == 'table' and b.Position then return a:ToWorldSpace(b) end
    if type(b) == 'table' and b.X ~= nil and b.Y ~= nil and b.Z ~= nil then return a:PointToWorldSpace(b) end
    error('CFrame solo se puede multiplicar por CFrame o Vector3')
end
local rawCFrameNew = CFrame.new
CFrame.new = function(x, y, z, rx, ry, rz)
    if type(x) == 'table' and x.X ~= nil and type(y) == 'table' and y.X ~= nil then
        local from = Vector3.new(x.X, x.Y, x.Z)
        local target = Vector3.new(y.X, y.Y, y.Z)
        local delta = target - from
        local horizontal = math.sqrt(delta.X * delta.X + delta.Z * delta.Z)
        return setmetatable(rawCFrameNew(from, 0, 0, math.deg(math.atan(delta.Y, horizontal)), math.deg(math.atan(-delta.X, -delta.Z)), 0), cframeMeta)
    end
    return setmetatable(rawCFrameNew(x, y, z, rx, ry, rz), cframeMeta)
end
CFrame.Angles = function(rx, ry, rz)
    return setmetatable(rawCFrameNew(0, 0, 0, math.deg(rx or 0), math.deg(ry or 0), math.deg(rz or 0)), cframeMeta)
end
CFrame.fromEulerAnglesYXZ = CFrame.Angles
CFrame.fromOrientation = CFrame.Angles
CFrame.lookAt = function(position, target, _up)
    return CFrame.new(position or Vector3.zero, target or Vector3.new(0, 0, -1))
end
CFrame.identity = CFrame.new(0, 0, 0)

-- Add the remaining common class inheritance relationships.
local originalIsAAdvanced = ObjectMethods.IsA
function ObjectMethods:IsA(className)
    if className == 'BackpackItem' then return self.ClassName == 'Tool' end
    if className == 'GuiBase2d' then return self:IsA('GuiObject') or self:IsA('LayerCollector') end
    if className == 'ValueBase' then return isValueClass(self.ClassName) end
    if className == 'BaseScript' then return self.ClassName == 'Script' or self.ClassName == 'LocalScript' end
    if className == 'Light' then return self.ClassName == 'PointLight' or self.ClassName == 'SpotLight' or self.ClassName == 'SurfaceLight' end
    if className == 'BasePlayerGui' then return self.ClassName == 'PlayerGui' end
    return originalIsAAdvanced(self, className)
end

-- Additional convenience methods for service scripts.
function game:BindToClose(callback)
    if type(callback) == 'function' then
        local ok, err = pcall(callback)
        if not ok and warn then warn('[Robad BindToClose] ' .. tostring(err)) end
    end
end
function workspaceService:GetPartsInPart(part, params)
    if not part then return {} end
    return self:GetPartBoundsInBox(CFrame.new(part.Position), part.Size, params)
end
function workspaceService:GetChildren()
    local result = {}
    for _, object in ipairs(objectRegistry) do if not object._destroyed and object.Parent == workspaceService then table.insert(result, object) end end
    return result
end

-- HttpService JSON and URL helpers. Network access remains routed through the
-- server-owned HTTPSService; these functions only encode/decode data locally.
httpService.JSONNull = { _robadJsonNull = true }
local function jsonEscape(value)
    local output = { '"' }
    for index = 1, #value do
        local byte = string.byte(value, index)
        if byte == 34 then table.insert(output, '\\"')
        elseif byte == 92 then table.insert(output, '\\\\')
        elseif byte == 8 then table.insert(output, '\\b')
        elseif byte == 12 then table.insert(output, '\\f')
        elseif byte == 10 then table.insert(output, '\\n')
        elseif byte == 13 then table.insert(output, '\\r')
        elseif byte == 9 then table.insert(output, '\\t')
        elseif byte < 32 then table.insert(output, string.format('\\u%04x', byte))
        else table.insert(output, string.char(byte)) end
    end
    table.insert(output, '"')
    return table.concat(output)
end
local function jsonEncode(value, seen, depth)
    depth = depth or 0
    if depth > 64 then error('JSONEncode: profundidad máxima excedida') end
    local kind = type(value)
    if value == httpService.JSONNull then return 'null' end
    if kind == 'nil' then return 'null' end
    if kind == 'boolean' then return value and 'true' or 'false' end
    if kind == 'number' then
        if value ~= value or value == math.huge or value == -math.huge then error('JSONEncode: número no finito') end
        return string.format('%.17g', value)
    end
    if kind == 'string' then return jsonEscape(value) end
    if kind ~= 'table' then error('JSONEncode: tipo no compatible ' .. kind) end
    seen = seen or {}
    if seen[value] then error('JSONEncode: referencia circular') end
    seen[value] = true
    local maxIndex, keyCount, isArray = 0, 0, true
    for key in pairs(value) do
        keyCount = keyCount + 1
        if type(key) == 'number' and key >= 1 and key % 1 == 0 then maxIndex = math.max(maxIndex, key)
        else isArray = false end
    end
    local result = {}
    if isArray and keyCount > 0 and maxIndex == keyCount then
        for index = 1, maxIndex do table.insert(result, jsonEncode(value[index], seen, depth + 1)) end
        seen[value] = nil
        return '[' .. table.concat(result, ',') .. ']'
    end
    local keys = {}
    for key in pairs(value) do
        if type(key) ~= 'string' then error('JSONEncode: las claves de objeto deben ser texto') end
        table.insert(keys, key)
    end
    table.sort(keys)
    for _, key in ipairs(keys) do table.insert(result, jsonEscape(key) .. ':' .. jsonEncode(value[key], seen, depth + 1)) end
    seen[value] = nil
    return '{' .. table.concat(result, ',') .. '}'
end
function httpService:JSONEncode(value)
    return jsonEncode(value)
end
local function utf8FromCodepoint(codepoint)
    if codepoint <= 0x7f then return string.char(codepoint) end
    if codepoint <= 0x7ff then return string.char(0xc0 + math.floor(codepoint / 0x40), 0x80 + (codepoint % 0x40)) end
    if codepoint <= 0xffff then
        return string.char(0xe0 + math.floor(codepoint / 0x1000), 0x80 + (math.floor(codepoint / 0x40) % 0x40), 0x80 + (codepoint % 0x40))
    end
    return string.char(0xf0 + math.floor(codepoint / 0x40000), 0x80 + (math.floor(codepoint / 0x1000) % 0x40), 0x80 + (math.floor(codepoint / 0x40) % 0x40), 0x80 + (codepoint % 0x40))
end
function httpService:JSONDecode(source)
    if type(source) ~= 'string' then error('JSONDecode: se esperaba texto') end
    local index, length = 1, #source
    local function skipWhitespace()
        while index <= length and source:sub(index, index):match('%s') do index = index + 1 end
    end
    local parseValue
    local function parseString()
        if source:sub(index, index) ~= '"' then error('JSONDecode: se esperaba una cadena') end
        index = index + 1
        local output = {}
        while index <= length do
            local character = source:sub(index, index)
            if character == '"' then index = index + 1; return table.concat(output) end
            if character == '\\' then
                index = index + 1
                local escaped = source:sub(index, index)
                local simple = { ['"'] = '"', ['\\'] = '\\', ['/'] = '/', b = '\b', f = '\f', n = '\n', r = '\r', t = '\t' }
                if simple[escaped] then table.insert(output, simple[escaped]); index = index + 1
                elseif escaped == 'u' then
                    local hex = source:sub(index + 1, index + 4)
                    local codepoint = tonumber(hex, 16)
                    if not codepoint then error('JSONDecode: escape Unicode inválido') end
                    index = index + 5
                    if codepoint >= 0xd800 and codepoint <= 0xdbff and source:sub(index, index + 1) == '\\u' then
                        local low = tonumber(source:sub(index + 2, index + 5), 16)
                        if low and low >= 0xdc00 and low <= 0xdfff then
                            codepoint = 0x10000 + (codepoint - 0xd800) * 0x400 + (low - 0xdc00)
                            index = index + 6
                        end
                    end
                    table.insert(output, utf8FromCodepoint(codepoint))
                else error('JSONDecode: escape inválido') end
            else
                if string.byte(character) < 32 then error('JSONDecode: carácter de control en cadena') end
                table.insert(output, character)
                index = index + 1
            end
        end
        error('JSONDecode: cadena sin cerrar')
    end
    parseValue = function(depth)
        depth = depth or 0
        if depth > 64 then error('JSONDecode: profundidad máxima excedida') end
        skipWhitespace()
        local character = source:sub(index, index)
        if character == '"' then return parseString() end
        if character == '{' then
            index = index + 1
            local result = {}
            skipWhitespace()
            if source:sub(index, index) == '}' then index = index + 1; return result end
            while true do
                skipWhitespace()
                local key = parseString()
                skipWhitespace()
                if source:sub(index, index) ~= ':' then error('JSONDecode: se esperaba :') end
                index = index + 1
                result[key] = parseValue(depth + 1)
                skipWhitespace()
                local separator = source:sub(index, index)
                if separator == '}' then index = index + 1; return result end
                if separator ~= ',' then error('JSONDecode: se esperaba , o }') end
                index = index + 1
            end
        end
        if character == '[' then
            index = index + 1
            local result = {}
            skipWhitespace()
            if source:sub(index, index) == ']' then index = index + 1; return result end
            while true do
                table.insert(result, parseValue(depth + 1))
                skipWhitespace()
                local separator = source:sub(index, index)
                if separator == ']' then index = index + 1; return result end
                if separator ~= ',' then error('JSONDecode: se esperaba , o ]') end
                index = index + 1
            end
        end
        if source:sub(index, index + 3) == 'true' then index = index + 4; return true end
        if source:sub(index, index + 4) == 'false' then index = index + 5; return false end
        if source:sub(index, index + 3) == 'null' then index = index + 4; return httpService.JSONNull end
        local numberText = source:sub(index):match('^-?%d+%.?%d*[eE]?[+-]?%d*')
        if numberText and numberText ~= '' then
            local number = tonumber(numberText)
            if not number then error('JSONDecode: número inválido') end
            index = index + #numberText
            return number
        end
        error('JSONDecode: valor inesperado en posición ' .. tostring(index))
    end
    local value = parseValue(0)
    skipWhitespace()
    if index <= length then error('JSONDecode: texto adicional después del valor') end
    return value
end
function httpService:UrlEncode(value)
    return tostring(value or ''):gsub('([^%w%-_%.~])', function(character) return string.format('%%%02X', string.byte(character)) end)
end
function httpService:UrlDecode(value)
    value = tostring(value or ''):gsub('%+', ' ')
    return value:gsub('%%(%x%x)', function(hex) return string.char(tonumber(hex, 16)) end)
end

-- v1.9.106: simulation clock, deferred tasks, Debris, collision groups and grid pathfinding.
local robadClock = { Time = 0, tasks = {}, debris = {}, nextTaskId = 0, renderBindings = {} }

function runService:IsStudio() return true end
function runService:IsRunning() return true end
function runService:IsEdit() return false end
function runService:IsRunMode() return false end
function runService:GetServerTimeNow() return robadClock.Time end
function runService:BindToRenderStep(name, priority, callback)
    if type(callback) ~= 'function' then error('BindToRenderStep necesita una función') end
    robadClock.renderBindings[tostring(name)] = { Priority = tonumber(priority) or 200, Callback = callback }
end
function runService:UnbindFromRenderStep(name)
    robadClock.renderBindings[tostring(name)] = nil
end

local function scheduleRobadTask(delaySeconds, callback, ...)
    if type(callback) ~= 'function' then error('task.delay necesita una función') end
    robadClock.nextTaskId = robadClock.nextTaskId + 1
    local item = {
        Id = robadClock.nextTaskId,
        Status = 'Scheduled',
        DueTime = robadClock.Time + math.max(0, tonumber(delaySeconds) or 0),
        Callback = callback,
        Arguments = { ... }
    }
    function item:Cancel()
        if self.Status == 'Scheduled' then self.Status = 'Cancelled'; return true end
        return false
    end
    table.insert(robadClock.tasks, item)
    return item
end

function debris:AddItem(object, lifetime)
    if type(object) ~= 'table' or type(object.Destroy) ~= 'function' then return false end
    local delaySeconds = math.max(0, tonumber(lifetime) or 0)
    if delaySeconds == 0 then object:Destroy(); return true end
    table.insert(robadClock.debris, { Object = object, DueTime = robadClock.Time + delaySeconds })
    return true
end

function runService:Step(deltaTime)
    local dt = math.max(0, math.min(tonumber(deltaTime) or (1 / 60), 10))
    local previousTime = robadClock.Time
    robadClock.Time = robadClock.Time + dt
    self.Stepped:Fire(previousTime, dt)
    self.Heartbeat:Fire(dt)
    if self:IsClient() then
        self.RenderStepped:Fire(dt)
        local bindings = {}
        for name, binding in pairs(robadClock.renderBindings) do
            table.insert(bindings, { Name = name, Priority = binding.Priority, Callback = binding.Callback })
        end
        table.sort(bindings, function(a, b)
            if a.Priority == b.Priority then return a.Name < b.Name end
            return a.Priority < b.Priority
        end)
        for _, binding in ipairs(bindings) do
            local ok, err = pcall(binding.Callback, dt)
            if not ok and warn then warn('[Robad RenderStep] ' .. tostring(err)) end
        end
    end

    -- Execute due callbacks in order; cap the loop to prevent recursive task floods.
    for _ = 1, 128 do
        local selectedIndex, selectedTask
        for index, item in ipairs(robadClock.tasks) do
            if item.Status == 'Scheduled' and item.DueTime <= robadClock.Time
                and (not selectedTask or item.DueTime < selectedTask.DueTime or (item.DueTime == selectedTask.DueTime and item.Id < selectedTask.Id)) then
                selectedIndex, selectedTask = index, item
            end
        end
        if not selectedTask then break end
        table.remove(robadClock.tasks, selectedIndex)
        selectedTask.Status = 'Running'
        local ok, err = pcall(selectedTask.Callback, table.unpack(selectedTask.Arguments))
        selectedTask.Status = ok and 'Completed' or 'Failed'
        if not ok and warn then warn('[Robad task.delay] ' .. tostring(err)) end
    end

    for index = #robadClock.debris, 1, -1 do
        local entry = robadClock.debris[index]
        if entry.DueTime <= robadClock.Time then
            table.remove(robadClock.debris, index)
            if entry.Object and not entry.Object._destroyed then entry.Object:Destroy() end
        end
    end
    return robadClock.Time
end

function RobadStudioStep(deltaTime)
    return runService:Step(deltaTime)
end

-- task.delay and Debris use the deterministic simulation clock. The worker does not own a real-time loop.
task.delay = function(seconds, callback, ...) return scheduleRobadTask(seconds, callback, ...) end
task.cancel = function(thread)
    if type(thread) == 'table' and type(thread.Cancel) == 'function' then return thread:Cancel() end
    return false
end

-- PhysicsService stores collision-group rules. Actual part collision response remains engine-owned.
local collisionGroups = { Default = { name = 'Default', id = 0 } }
local collisionMatrix = {}
local nextCollisionGroupId = 1
local function collisionPairKey(first, second)
    first, second = tostring(first), tostring(second)
    if first > second then first, second = second, first end
    return first .. '\0' .. second
end
local physicsService = { Name = 'PhysicsService', ClassName = 'PhysicsService' }
function physicsService:RegisterCollisionGroup(name)
    name = tostring(name or '')
    if name == '' then error('El nombre del grupo de colisión no puede estar vacío') end
    if collisionGroups[name] then error('El grupo de colisión ya existe: ' .. name) end
    if nextCollisionGroupId >= 32 then error('Se alcanzó el límite de grupos de colisión de Robad') end
    collisionGroups[name] = { name = name, id = nextCollisionGroupId }
    nextCollisionGroupId = nextCollisionGroupId + 1
    return collisionGroups[name].id
end
function physicsService:UnregisterCollisionGroup(name)
    name = tostring(name or '')
    if name == 'Default' or not collisionGroups[name] then return false end
    collisionGroups[name] = nil
    for key in pairs(collisionMatrix) do
        local first, second = key:match('^(.-)%z(.-)$')
        if first == name or second == name then collisionMatrix[key] = nil end
    end
    for _, object in ipairs(objectRegistry) do
        if object.ClassName and isPartClass(object.ClassName) and object.CollisionGroup == name then object.CollisionGroup = 'Default' end
    end
    return true
end
function physicsService:CollisionGroupSetCollidable(first, second, collidable)
    if not collisionGroups[first] or not collisionGroups[second] then error('Grupo de colisión desconocido') end
    collisionMatrix[collisionPairKey(first, second)] = collidable ~= false
end
function physicsService:CollisionGroupsAreCollidable(first, second)
    if not collisionGroups[first] or not collisionGroups[second] then return false end
    local value = collisionMatrix[collisionPairKey(first, second)]
    return value == nil and true or value
end
function physicsService:GetRegisteredCollisionGroups()
    local result = {}
    for name, group in pairs(collisionGroups) do
        table.insert(result, { name = name, id = group.id, Name = name, Id = group.id })
    end
    table.sort(result, function(a, b) return a.id < b.id end)
    return result
end
function physicsService:GetCollisionGroupId(name)
    return collisionGroups[tostring(name or '')] and collisionGroups[tostring(name or '')].id or nil
end
function physicsService:GetCollisionGroupName(id)
    for name, group in pairs(collisionGroups) do if group.id == tonumber(id) then return name end end
    return nil
end
function physicsService:SetPartCollisionGroup(part, name)
    if type(part) ~= 'table' or not isPartClass(part.ClassName) then error('SetPartCollisionGroup necesita un BasePart') end
    if not collisionGroups[name] then error('Grupo de colisión desconocido: ' .. tostring(name)) end
    part.CollisionGroup = name
end
function physicsService:GetCollisionGroupContainsPart(name, part)
    return type(part) == 'table' and isPartClass(part.ClassName) and part.CollisionGroup == name
end

-- PathfindingService uses a bounded 2D A* grid against collidable Part AABBs.
local pathfindingService = { Name = 'PathfindingService', ClassName = 'PathfindingService' }
local function pathKey(x, z) return tostring(x) .. ':' .. tostring(z) end
local function octileDistance(x1, z1, x2, z2)
    local dx, dz = math.abs(x1 - x2), math.abs(z1 - z2)
    local low = math.min(dx, dz)
    return (dx + dz) + (math.sqrt(2) - 2) * low
end
function pathfindingService:CreatePath(agentParameters)
    local parameters = type(agentParameters) == 'table' and agentParameters or {}
    local path = Instance.new('Path')
    path.Status = Enum.PathStatus.NoPath
    rawset(path, 'Blocked', Signal.new())
    rawset(path, 'Unblocked', Signal.new())
    rawset(path, '_waypoints', {})
    rawset(path, '_agentParameters', parameters)

    rawset(path, 'GetWaypoints', function(self)
        local copy = {}
        for index, waypoint in ipairs(rawget(self, '_waypoints') or {}) do
            copy[index] = { Position = waypoint.Position, Action = waypoint.Action, Label = waypoint.Label }
        end
        return copy
    end)
    rawset(path, 'CheckOcclusion', function(self, startIndex)
        if self.Status ~= Enum.PathStatus.Success then return 0 end
        local waypoints = rawget(self, '_waypoints') or {}
        local first = math.max(1, math.floor(tonumber(startIndex) or 1))
        for index = first + 1, #waypoints do
            local from, to = waypoints[index - 1].Position, waypoints[index].Position
            local direction = to - from
            if direction.Magnitude > 0 then
                local hit = workspaceService:Raycast(from + Vector3.new(0, 1, 0), direction)
                if hit then return index end
            end
        end
        return -1
    end)
    rawset(path, 'ComputeAsync', function(self, startPosition, goalPosition)
        rawset(self, '_waypoints', {})
        self.Status = Enum.PathStatus.NoPath
        if type(startPosition) ~= 'table' or type(goalPosition) ~= 'table'
            or startPosition.X == nil or goalPosition.X == nil then
            error('Path:ComputeAsync necesita dos Vector3')
        end

        local spacing = math.max(2, math.min(tonumber(parameters.WaypointSpacing) or 4, 8))
        local radius = math.max(0, math.min(tonumber(parameters.AgentRadius) or 2, 8))
        local height = math.max(2, math.min(tonumber(parameters.AgentHeight) or 5, 20))
        local startX, startZ = math.floor(startPosition.X / spacing + 0.5), math.floor(startPosition.Z / spacing + 0.5)
        local goalX, goalZ = math.floor(goalPosition.X / spacing + 0.5), math.floor(goalPosition.Z / spacing + 0.5)
        local minX, maxX = math.min(startX, goalX) - 8, math.max(startX, goalX) + 8
        local minZ, maxZ = math.min(startZ, goalZ) - 8, math.max(startZ, goalZ) + 8
        if maxX - minX > 72 or maxZ - minZ > 72 then return end

        local startKey, goalKey = pathKey(startX, startZ), pathKey(goalX, goalZ)
        local cellCache = {}
        local function cellBlocked(x, z)
            if (x == startX and z == startZ) or (x == goalX and z == goalZ) then return false end
            local key = pathKey(x, z)
            if cellCache[key] ~= nil then return cellCache[key] end
            local worldX, worldZ = x * spacing, z * spacing
            local blocked = false
            for _, obstacle in ipairs(workspaceService:GetDescendants()) do
                if isPartClass(obstacle.ClassName) and obstacle.CanCollide ~= false and not obstacle._destroyed then
                    local position, size = obstacle.Position, obstacle.Size
                    if position and size then
                        local verticalOverlap = position.Y + size.Y / 2 > startPosition.Y
                            and position.Y - size.Y / 2 < startPosition.Y + height
                        local horizontalOverlap = math.abs(worldX - position.X) < size.X / 2 + radius
                            and math.abs(worldZ - position.Z) < size.Z / 2 + radius
                        if verticalOverlap and horizontalOverlap then blocked = true; break end
                    end
                end
            end
            cellCache[key] = blocked
            return blocked
        end

        local openList = { startKey }
        local openSet = { [startKey] = true }
        local cameFrom, gScore, fScore, coordinates = {}, { [startKey] = 0 }, {}, { [startKey] = { startX, startZ } }
        fScore[startKey] = octileDistance(startX, startZ, goalX, goalZ)
        local found, iterations = false, 0
        local neighbors = { {1,0}, {-1,0}, {0,1}, {0,-1}, {1,1}, {1,-1}, {-1,1}, {-1,-1} }
        while #openList > 0 and iterations < 2400 do
            iterations = iterations + 1
            local bestIndex, bestKey = 1, openList[1]
            for index = 2, #openList do
                local candidate = openList[index]
                if (fScore[candidate] or math.huge) < (fScore[bestKey] or math.huge) then bestIndex, bestKey = index, candidate end
            end
            table.remove(openList, bestIndex)
            openSet[bestKey] = nil
            if bestKey == goalKey then found = true; break end
            local current = coordinates[bestKey]
            for _, offset in ipairs(neighbors) do
                local nx, nz = current[1] + offset[1], current[2] + offset[2]
                if nx >= minX and nx <= maxX and nz >= minZ and nz <= maxZ and not cellBlocked(nx, nz) then
                    local diagonal = offset[1] ~= 0 and offset[2] ~= 0
                    local cornerBlocked = diagonal and (cellBlocked(current[1] + offset[1], current[2]) or cellBlocked(current[1], current[2] + offset[2]))
                    if not cornerBlocked then
                        local neighborKey = pathKey(nx, nz)
                        local tentative = (gScore[bestKey] or math.huge) + (diagonal and 1.41421356237 or 1)
                        if tentative < (gScore[neighborKey] or math.huge) then
                            cameFrom[neighborKey] = bestKey
                            coordinates[neighborKey] = { nx, nz }
                            gScore[neighborKey] = tentative
                            fScore[neighborKey] = tentative + octileDistance(nx, nz, goalX, goalZ)
                            if not openSet[neighborKey] then table.insert(openList, neighborKey); openSet[neighborKey] = true end
                        end
                    end
                end
            end
        end
        if not found then return end

        local reverse = { goalKey }
        local cursor = goalKey
        while cursor ~= startKey do
            cursor = cameFrom[cursor]
            if not cursor then return end
            table.insert(reverse, cursor)
        end
        local points = { { Position = startPosition, Action = Enum.PathWaypointAction.Walk, Label = '' } }
        for index = #reverse - 1, 2, -1 do
            local cell = coordinates[reverse[index]]
            table.insert(points, { Position = Vector3.new(cell[1] * spacing, startPosition.Y, cell[2] * spacing), Action = Enum.PathWaypointAction.Walk, Label = '' })
        end
        if (goalPosition - startPosition).Magnitude > 0 then
            table.insert(points, { Position = goalPosition, Action = Enum.PathWaypointAction.Walk, Label = '' })
        end
        rawset(self, '_waypoints', points)
        self.Status = Enum.PathStatus.Success
    end)
    return path
end

-- Publish the additional services through both game properties and GetService.
game.PhysicsService = physicsService
game.PathfindingService = pathfindingService
serviceTables.PhysicsService = physicsService
serviceTables.PathfindingService = pathfindingService
local previousGetService = game.GetService
function game:GetService(serviceName)
    local name = tostring(serviceName or '')
    if name == 'PhysicsService' then return physicsService end
    if name == 'PathfindingService' then return pathfindingService end
    return previousGetService(self, serviceName)
end

-- Compatibility aliases used in older Roblox/Lua examples.
PhysicsService = physicsService
PathfindingService = pathfindingService
RunService = runService
Debris = debris

-- Additional spatial helpers for common Model/BasePart scripts.
function ObjectMethods:GetBoundingBox()
    local parts = self.ClassName == 'Model' and self:GetDescendants() or { self }
    local minX, minY, minZ = math.huge, math.huge, math.huge
    local maxX, maxY, maxZ = -math.huge, -math.huge, -math.huge
    local found = false
    for _, part in ipairs(parts) do
        if isPartClass(part.ClassName) and part.Position and part.Size then
            local halfX, halfY, halfZ = math.abs(part.Size.X) / 2, math.abs(part.Size.Y) / 2, math.abs(part.Size.Z) / 2
            minX, minY, minZ = math.min(minX, part.Position.X - halfX), math.min(minY, part.Position.Y - halfY), math.min(minZ, part.Position.Z - halfZ)
            maxX, maxY, maxZ = math.max(maxX, part.Position.X + halfX), math.max(maxY, part.Position.Y + halfY), math.max(maxZ, part.Position.Z + halfZ)
            found = true
        end
    end
    if not found then return CFrame.new(0, 0, 0), Vector3.new(0, 0, 0) end
    local center = Vector3.new((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
    return CFrame.new(center), Vector3.new(maxX - minX, maxY - minY, maxZ - minZ)
end
function ObjectMethods:GetExtentsSize()
    local _, size = self:GetBoundingBox()
    return size
end
function ObjectMethods:GetTouchingParts()
    if not isPartClass(self.ClassName) then return {} end
    local params = OverlapParams.new()
    params.FilterType = Enum.RaycastFilterType.Exclude
    params.FilterDescendantsInstances = { self }
    return workspaceService:GetPartBoundsInBox(CFrame.new(self.Position), self.Size, params)
end
function ObjectMethods:CanCollideWith(otherPart)
    if not isPartClass(self.ClassName) or type(otherPart) ~= 'table' or not isPartClass(otherPart.ClassName) then return false end
    if self.CanCollide == false or otherPart.CanCollide == false then return false end
    return physicsService:CollisionGroupsAreCollidable(self.CollisionGroup or 'Default', otherPart.CollisionGroup or 'Default')
end
function physicsService:GetPartCollisionGroup(part)
    if type(part) ~= 'table' or not isPartClass(part.ClassName) then return nil end
    return part.CollisionGroup or 'Default'
end
function physicsService:CollisionGroupContainsPart(name, part)
    return self:GetPartCollisionGroup(part) == tostring(name or '')
end
physicsService.GetCollisionGroupContainsPart = physicsService.CollisionGroupContainsPart
