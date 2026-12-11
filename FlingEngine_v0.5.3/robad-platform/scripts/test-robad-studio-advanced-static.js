#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const api = fs.readFileSync('scripts/robad-studio-api.lua', 'utf8');
const docs = fs.readFileSync('ROBAD_STUDIO_LUA_API.md', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const client = fs.readFileSync('public/client-v1.9.110.js', 'utf8');
const checks = [
  ['release package is Security 1.9.110', pkg.version === '1.9.110'],
  ['instance attributes and change signals', api.includes('function ObjectMethods:SetAttribute') && api.includes('function ObjectMethods:GetAttributeChangedSignal')],
  ['ValueBase and leaderstats classes', api.includes('IntValue') && api.includes('NumberValue') && api.includes('StringValue') && api.includes('BoolValue')],
  ['Teams service and memberships', api.includes("Name = 'Teams'") && api.includes('function teamsService:GetTeams') && api.includes('function ObjectMethods:GetPlayers')],
  ['Tool and interaction APIs', api.includes("className == 'Tool'") && api.includes('function ObjectMethods:Trigger') && api.includes('function ObjectMethods:Click')],
  ['Humanoid state and health APIs', api.includes('function ObjectMethods:TakeDamage') && api.includes('function ObjectMethods:ChangeState')],
  ['Raycast and overlap queries', api.includes('function workspaceService:Raycast') && api.includes('function workspaceService:GetPartBoundsInBox') && api.includes('function workspaceService:GetPartBoundsInRadius')],
  ['CollectionService added/removed signals', api.includes('GetInstanceAddedSignal') && api.includes('GetInstanceRemovedSignal')],
  ['RemoteFunction and BindableFunction invocation', api.includes('function ObjectMethods:Invoke') && api.includes('BindableFunction')],
  ['numeric helpers and Random constructors', api.includes('Random = { new = RandomNew }') && api.includes('TweenInfo =') && api.includes('Vector3.FromNormalId')],
  ['HttpService JSON and URL helpers', api.includes('function httpService:JSONEncode') && api.includes('function httpService:JSONDecode') && api.includes('function httpService:UrlEncode') && api.includes('function httpService:UrlDecode')],
  ['advanced features are documented with limitations', docs.includes('leaderstats') && docs.includes('AABB') && docs.includes('LocalScript') && docs.includes('JSONEncode')],
  ['active HTML points to the Security Lua Studio bundle', html.includes('client-v1.9.110.js?v=1.9.110-multipart-body-pressure-whole-avatar')],
  ['PWA cache has new bundle and cache key', sw.includes('robad-shell-v120-1-9-110-multipart-body-pressure-whole-avatar') && sw.includes('/client-v1.9.110.js')],
  ['client handshake expects the same release version', client.includes("data.version !== '1.9.110'") && client.includes('1.9.110-r0b70x-multipart-whole-body-pressure')],
  ['PathfindingService A-star grid and waypoint APIs', api.includes('function pathfindingService:CreatePath') && api.includes('function(self, startPosition, goalPosition)') && api.includes('GetWaypoints')],
  ['PhysicsService collision-group registry and rules', api.includes('function physicsService:RegisterCollisionGroup') && api.includes('CollisionGroupSetCollidable') && api.includes('GetRegisteredCollisionGroups') && api.includes('GetPartCollisionGroup')],
  ['RunService simulation clock and Heartbeat stepping', api.includes('function runService:Step(deltaTime)') && api.includes('function RobadStudioStep(deltaTime)') && api.includes('GetServerTimeNow')],
  ['Debris and deferred task scheduler', api.includes('function debris:AddItem') && api.includes('task.delay = function') && api.includes('task.cancel = function')],
  ['remote-event worker initializes the actual invoking player', fs.readFileSync('lua-worker.js', 'utf8').includes("workerData.event === 'onRemoteEvent' ? initialArgs[1] : initialArgs[0]")],
  ['Model bounding boxes and BasePart overlap helpers', api.includes('function ObjectMethods:GetBoundingBox') && api.includes('function ObjectMethods:GetExtentsSize') && api.includes('function ObjectMethods:GetTouchingParts') && api.includes('function ObjectMethods:CanCollideWith')]
];
for (const [label, passed] of checks) { console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`); assert.equal(passed, true, label); }
console.log(`Robad Studio advanced static checks: ${checks.length}/${checks.length} passed.`);
