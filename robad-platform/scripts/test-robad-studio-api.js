'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const pkg = JSON.parse(read('package.json'));
const api = read('scripts/robad-studio-api.lua');
const workerSource = read('lua-worker.js');
const server = read('server.js');
const html = read('public/index.html');

const script = String.raw`
local Players = game:GetService('Players')
Players.PlayerAdded:Connect(function(player)
    print('PlayerAdded:', player.Name)
    game.Broadcast('Bienvenido ' .. player.Name)
end)

local model = Instance.new('Model')
model.Name = 'ApiModel'
local part = Instance.new('Part')
part.Name = 'ApiPart'
part.Position = Vector3.new(4, 8, 12)
part.Size = Vector3.new(3, 2, 5)
part.Color = Color3.fromRGB(30, 120, 220)
part.Anchored = true
part.Parent = model
model.Parent = workspace
part.Position = Vector3.new(10, 11, 12)
part.Anchored = false

local screen = Instance.new('ScreenGui')
screen.Name = 'ApiGui'
screen.Parent = game:GetService('StarterGui')
local label = Instance.new('TextLabel')
label.Name = 'StatusLabel'
label.Text = 'Robad Studio API'
label.Parent = screen

-- Also retain the dot-call style used by Robad's older Lua API.
game.Workspace.CreatePart('LegacyDotPart', 0, 2, 0, 2, 2, 2, '#abcdef')
game.Players.SetWalkSpeed('StudioTester', 18)
game.ReplicatedStorage.CreateRemoteEvent('LegacyRemote')
game.ReplicatedStorage.FireAllClients('LegacyRemote', 'legacy-payload')
game.StarterGui.CreateScreenGui('LegacyGui')

local remote = Instance.new('RemoteEvent')
remote.Name = 'ApiRemote'
remote.OnServerEvent:Connect(function(player, payload)
    print('Remote:', player.Name, payload)
end)
remote.Parent = game:GetService('ReplicatedStorage')

-- Same Roblox-style default name must still produce independent server blocks.
local duplicateA = Instance.new('Part')
duplicateA.Parent = workspace
local duplicateB = Instance.new('Part')
duplicateB.Parent = workspace
duplicateB.Position = Vector3.new(20, 3, 20)
duplicateA:Destroy()

assert(typeof(part.Position) == 'Vector3')
assert(part:IsA('BasePart'))
assert(workspace:FindFirstChild('ApiPart', true) == part)
local modelBounds, modelSize = model:GetBoundingBox()
assert(modelBounds.Position.X == 10 and modelSize.X == 3 and model:GetExtentsSize().Y == 2)
assert(game:GetService('RunService'):IsServer())
assert(game:GetService('RunService'):IsClient() == false)
assert(Vector3.new(3, 4, 0).Magnitude == 5)
assert(Color3.toHex(Color3.fromRGB(30, 120, 220)) == '#1e78dc')

-- Advanced game systems: attributes, leaderstats, teams, tools and prompts.
local player = Players:GetPlayers()[1]
assert(player and player:IsA('Player'))
local leaderstats = Instance.new('Folder')
leaderstats.Name = 'leaderstats'
leaderstats.Parent = player
local coins = Instance.new('IntValue')
coins.Name = 'Coins'
coins.Value = 10
coins.Parent = leaderstats
local changedValue = 0
coins.Changed:Connect(function(value) changedValue = value end)
coins.Value = 15
assert(coins.Value == 15 and changedValue == 15)
assert(leaderstats:FindFirstChild('Coins') == coins)

part:SetAttribute('Level', 4)
assert(part:GetAttribute('Level') == 4)
local attrChanged = nil
part:GetAttributeChangedSignal('Level'):Connect(function(value) attrChanged = value end)
part:SetAttribute('Level', 5)
assert(attrChanged == 5 and part:GetAttributes().Level == 5)

local teams = game:GetService('Teams')
local builders = Instance.new('Team')
builders.Name = 'Builders'
builders.Parent = teams
player.Team = builders
assert(player.Team == builders and #builders:GetPlayers() == 1)
assert(#teams:GetTeams() == 1)

local collection = game:GetService('CollectionService')
local tagAdded = false
collection:GetInstanceAddedSignal('Buildable'):Connect(function(instance) tagAdded = instance == part end)
collection:AddTag(part, 'Buildable')
collection:AddTag(part, 'Buildable')
assert(tagAdded and collection:HasTag(part, 'Buildable') and #collection:GetTagged('Buildable') == 1)

local tool = Instance.new('Tool')
local toolActivated = false
tool.Activated:Connect(function() toolActivated = true end)
tool.Parent = player.Backpack
tool:Activate()
assert(toolActivated)
local prompt = Instance.new('ProximityPrompt')
local promptPlayer = nil
prompt.Triggered:Connect(function(who) promptPlayer = who end)
prompt.Parent = part
assert(prompt:Trigger(player) and promptPlayer == player)
local clickDetector = Instance.new('ClickDetector')
local clickedPlayer = nil
clickDetector.MouseClick:Connect(function(who) clickedPlayer = who end)
clickDetector.Parent = part
clickDetector:Click(player)
assert(clickedPlayer == player)

local humanoid = Instance.new('Humanoid')
local healthChanged = 0
humanoid.HealthChanged:Connect(function(value) healthChanged = value end)
humanoid:TakeDamage(25)
assert(humanoid.Health == 75 and healthChanged == 75)
humanoid:ChangeState(Enum.HumanoidStateType.Jumping)
assert(humanoid:GetState() == Enum.HumanoidStateType.Jumping)

local rayPart = Instance.new('Part')
rayPart.Name = 'RayTarget'
rayPart.Position = Vector3.new(50, 2, 50)
rayPart.Size = Vector3.new(4, 2, 4)
rayPart.Parent = workspace
local rayResult = workspace:Raycast(Vector3.new(50, 10, 50), Vector3.new(0, -20, 0))
assert(rayResult and rayResult.Instance == rayPart and rayResult.Position.Y >= 2.9)
assert(#workspace:GetPartBoundsInRadius(Vector3.new(50, 2, 50), 1) >= 1)
local touchingPart = Instance.new('Part')
touchingPart.Name = 'TouchingTestPart'
touchingPart.Position = rayPart.Position
touchingPart.Parent = workspace
assert(#rayPart:GetTouchingParts() >= 1)
local rayParams = RaycastParams.new()
rayParams.FilterDescendantsInstances = { rayPart }
local filteredRay = workspace:Raycast(Vector3.new(50, 10, 50), Vector3.new(0, -20, 0), rayParams)
assert(filteredRay and filteredRay.Instance == touchingPart)

local remoteFunction = Instance.new('RemoteFunction')
remoteFunction.OnServerInvoke = function(who, amount) return who.Name .. ':' .. tostring(amount) end
assert(remoteFunction:Invoke(7) == player.Name .. ':7')
local bindableFunction = Instance.new('BindableFunction')
bindableFunction.OnInvoke = function(a, b) return a + b end
assert(bindableFunction:Invoke(2, 3) == 5)
local random = Random.new(1234)
assert(random:NextInteger(2, 2) == 2)
assert(TweenInfo.new(1.5, Enum.EasingStyle.Sine).Time == 1.5)
assert(Color3.fromRGB(255, 0, 0):ToHex() == '#ff0000')
assert(Vector3.new(3, 4, 0):Angle(Vector3.new(3, 4, 0)) < 0.001)
local http = game:GetService('HttpService')
local jsonText = http:JSONEncode({ coins = 15, active = true, names = { 'Robad', 'Studio' } })
local decoded = http:JSONDecode(jsonText)
assert(decoded.coins == 15 and decoded.active == true and decoded.names[2] == 'Studio')
assert(http:UrlDecode(http:UrlEncode('Robad Studio!')) == 'Robad Studio!')
local transform = CFrame.lookAt(Vector3.new(1, 2, 3), Vector3.new(1, 2, 2))
assert(transform.LookVector.Z < -0.9)
local worldPoint = transform:PointToWorldSpace(Vector3.new(0, 0, -2))
assert(worldPoint.Z < transform.Position.Z)

-- PathfindingService finds a route around an axis-aligned obstacle.
local pathObstacle = Instance.new('Part')
pathObstacle.Name = 'PathObstacle'
pathObstacle.Position = Vector3.new(-40, 4, -50)
pathObstacle.Size = Vector3.new(6, 8, 6)
pathObstacle.Parent = workspace
local pathService = game:GetService('PathfindingService')
local route = pathService:CreatePath({ AgentRadius = 1, AgentHeight = 6, WaypointSpacing = 3 })
route:ComputeAsync(Vector3.new(-50, 4, -50), Vector3.new(-30, 4, -50))
assert(route.Status == Enum.PathStatus.Success)
assert(#route:GetWaypoints() > 2)

-- Collision groups keep metadata and pairwise collision rules.
local physics = game:GetService('PhysicsService')
physics:RegisterCollisionGroup('NPCs')
physics:CollisionGroupSetCollidable('NPCs', 'Default', false)
assert(physics:CollisionGroupsAreCollidable('NPCs', 'Default') == false)
physics:SetPartCollisionGroup(pathObstacle, 'NPCs')
assert(pathObstacle.CollisionGroup == 'NPCs')
assert(physics:GetCollisionGroupId('NPCs') ~= nil)
assert(physics:GetPartCollisionGroup(pathObstacle) == 'NPCs')
assert(pathObstacle:CanCollideWith(rayPart) == false)

-- The deterministic simulation clock drives Heartbeat, delayed tasks and Debris.
local runService = game:GetService('RunService')
local heartbeatCount, heartbeatDelta, delayedRan = 0, 0, false
runService.Heartbeat:Connect(function(dt) heartbeatCount = heartbeatCount + 1; heartbeatDelta = dt end)
task.delay(0.5, function() delayedRan = true end)
local debrisPart = Instance.new('Part')
debrisPart.Parent = workspace
game:GetService('Debris'):AddItem(debrisPart, 0.5)
assert(not debrisPart._destroyed and not delayedRan)
runService:Step(0.25)
assert(heartbeatCount == 1 and heartbeatDelta == 0.25 and not delayedRan)
runService:Step(0.25)
assert(heartbeatCount == 2 and delayedRan and debrisPart._destroyed)
assert(runService:IsStudio() and runService:GetServerTimeNow() >= 0.5)

function onPlayerJoin(playerName)
    print('Join callback:', playerName)
end
`;

function runWorker(event = 'onPlayerJoin', args = ['StudioTester']) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(root, 'lua-worker.js'), {
      workerData: { script, event, args },
      resourceLimits: { maxOldGenerationSizeMb: 32, maxYoungGenerationSizeMb: 8, stackSizeMb: 2 }
    });
    const messages = [];
    const timer = setTimeout(() => {
      worker.terminate().catch(() => {});
      reject(new Error('Robad Studio Lua API worker timed out'));
    }, 8000);
    worker.on('message', (message) => messages.push(message));
    worker.once('error', (error) => { clearTimeout(timer); reject(error); });
    worker.once('exit', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`Lua worker exited with code ${code}`));
      resolve(messages);
    });
  });
}

(async () => {
  assert.ok(api.includes('function Instance.new(className)'));
  assert.ok(api.includes('ScriptService = runService'), 'ScriptService debe compartir Heartbeat local del servidor.');
  assert.ok(api.includes('function Vector3.new') || api.includes('Vector3 = {'));
  assert.ok(workerSource.includes("scripts', 'robad-studio-api.lua"));
  assert.ok(server.includes("action.type === 'updatePart'"));
  assert.ok(html.includes('Robad Studio Lua API'));
  const messages = await runWorker();
  const remoteMessages = await runWorker('onRemoteEvent', ['ApiRemote', 'StudioTester', 'remote-payload']);
  const remoteErrors = remoteMessages.filter((entry) => entry.type === 'scriptError');
  assert.deepEqual(remoteErrors, [], `RemoteEvent Lua errors: ${JSON.stringify(remoteErrors)}`);
  assert.ok(remoteMessages.some((entry) => entry.type === 'scriptOutput' && entry.message.includes('remote-payload')));
  const errors = messages.filter((entry) => entry.type === 'scriptError');
  assert.deepEqual(errors, [], `Lua errors: ${JSON.stringify(errors)}`);
  assert.ok(messages.some((entry) => entry.type === 'scriptTestComplete' && entry.handlerFound));
  for (const type of ['createPart', 'updatePart', 'destroyPart', 'guiCreateScreen', 'guiAddElement', 'remoteEventCreate', 'remoteEventFireAll', 'walkSpeed', 'broadcast']) {
    assert.ok(messages.some((entry) => entry.type === type), `Expected ${type}, got ${messages.map((entry) => entry.type).join(', ')}`);
  }
  const createdParts = messages.filter((entry) => entry.type === 'createPart');
  const createdPartIds = createdParts.map((entry) => entry.partId);
  assert.ok(createdParts.length >= 4, 'expected all Parts, including duplicate default names, to be created');
  assert.ok(createdPartIds.every(Boolean) && new Set(createdPartIds).size === createdPartIds.length, 'each server Part needs a unique persistent ID');
  assert.ok(messages.some((entry) => entry.type === 'updatePart' && createdPartIds.includes(entry.partId)), 'property changes must address the exact created Part ID');
  assert.ok(messages.some((entry) => entry.type === 'destroyPart' && createdPartIds.includes(entry.partId)), 'Destroy must address the exact created Part ID');
  assert.ok(messages.some((entry) => entry.type === 'scriptOutput' && entry.message.includes('PlayerAdded')));
  console.log('PASS Instance.new, Vector3, Color3, Model and Workspace hierarchy');
  console.log('PASS Part create/update/anchor actions use unique IDs, including duplicate names');
  console.log('PASS Players.PlayerAdded and script Output callbacks');
  console.log('PASS ScreenGui/TextLabel and RemoteEvent creation');
  console.log('PASS RunService and type/property compatibility');
  console.log('PASS legacy Robad dot-call API remains compatible');
  console.log('PASS Attributes, ValueBase/leaderstats, Teams and CollectionService signals');
  console.log('PASS Tools, ProximityPrompt, ClickDetector and Humanoid state/health');
  console.log('PASS Raycast, overlap queries, RemoteFunction and BindableFunction');
  console.log('PASS Random, TweenInfo and expanded Vector3/Color3 helpers');
  console.log('PASS PathfindingService A* obstacle routing and waypoints');
  console.log('PASS PhysicsService collision-group metadata and pair rules');
  console.log('PASS RunService stepping, task.delay and Debris cleanup');
  console.log('PASS RemoteEvent dispatch uses the real invoking Player instance');
  console.log('PASS Model bounding boxes, overlap queries and collision filtering');
  console.log(`PASS Robad Studio API checks (package ${pkg.version})`);
})().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
