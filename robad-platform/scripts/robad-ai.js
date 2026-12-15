'use strict';

const ALLOWED_PATCH_KEYS = new Set(['name', 'x', 'y', 'z', 'w', 'h', 'd', 'color', 'dynamic']);

function clamp(value, minimum, maximum) {
  const number = Number(value);
  if (!Number.isFinite(number)) return minimum;
  return Math.min(maximum, Math.max(minimum, number));
}

function safeBlockPatch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const patch = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_PATCH_KEYS.has(key)) continue;
    if (key === 'name') {
      const name = String(value || '').replace(/[<>\r\n]/g, '').trim().slice(0, 24);
      if (name) patch.name = name;
    } else if (key === 'color') {
      const color = String(value || '').trim();
      if (/^#[0-9a-f]{6}$/i.test(color)) patch.color = color;
    } else if (key === 'dynamic') {
      if (typeof value === 'boolean') patch.dynamic = value;
    } else {
      const limits = { x: [-1000000, 1000000], y: [-1000000, 1000000], z: [-1000000, 1000000], w: [0.05, 10000], h: [0.05, 10000], d: [0.05, 10000] };
      if (Number.isFinite(Number(value))) patch[key] = clamp(value, ...limits[key]);
    }
  }
  return Object.keys(patch).length ? patch : null;
}

function findColor(prompt) {
  const value = String(prompt || '').toLowerCase();
  const colors = [
    ['rojo', '#e53935'], ['red', '#e53935'], ['azul', '#2878d0'], ['blue', '#2878d0'],
    ['verde', '#35a853'], ['green', '#35a853'], ['amarillo', '#f1c40f'], ['yellow', '#f1c40f'],
    ['negro', '#222222'], ['black', '#222222'], ['blanco', '#f2f2f2'], ['white', '#f2f2f2'],
    ['morado', '#8e44ad'], ['purple', '#8e44ad'], ['rosa', '#ec70a6'], ['pink', '#ec70a6'],
    ['naranja', '#e67e22'], ['orange', '#e67e22'], ['gris', '#888888'], ['gray', '#888888'], ['grey', '#888888']
  ];
  const found = colors.find(([word]) => new RegExp(`\\b${word}\\b`, 'i').test(value));
  return found ? found[1] : '';
}

function localLuaFor(prompt, currentScript = '') {
  const text = String(prompt || '').toLowerCase();
  const color = findColor(text);
  if (/bienvenid|salud|welcome|mensaje.*entr|cuando.*entre/.test(text)) {
    return `function onPlayerJoin(playerName)\n    local name = tostring(playerName or "jugador")\n    game.Broadcast("¡Bienvenido a Robad, " .. name .. "!")\nend`;
  }
  if (/crea|crear|gener|añad|agreg|spawn|insert/.test(text) && /bloque|pieza|part|plataforma|plataform/.test(text)) {
    const rgb = color === '#e53935' ? '229, 57, 53' : color === '#2878d0' ? '40, 120, 208' : color === '#35a853' ? '53, 168, 83' : '180, 180, 180';
    return `function onPlayerJoin(playerName)\n    local part = Instance.new("Part")\n    part.Name = "RobadPart"\n    part.Size = Vector3.new(6, 1, 6)\n    part.Position = Vector3.new(0, 2, 0)\n    part.Color = Color3.fromRGB(${rgb})\n    part.Anchored = true\n    part.Parent = workspace\n    print("Robad creó una pieza para " .. tostring(playerName or "Studio"))\nend`;
  }
  if (/temporizador|contador|timer|cuenta regresiva/.test(text)) {
    return `function onPlayerJoin(playerName)\n    local seconds = 30\n    game.Broadcast("La ronda comienza en " .. tostring(seconds) .. " segundos")\n    timerday(seconds, "seconds")\nend\n\nfunction onTimerDay()\n    game.Broadcast("¡La ronda ha comenzado!")\nend`;
  }
  if (/físic|fisic|caiga|caer|gravedad|dinámic|dinamic/.test(text)) {
    return `function onPlayerJoin(playerName)\n    print("Física preparada para " .. tostring(playerName or "jugador"))\n    local physics = game.Physics\n    if physics then\n        print("Usa game.Physics.SetVelocity(partName, x, y, z) para controlar una pieza")\n    end\nend`;
  }
  if (/puerta|door/.test(text)) {
    return `function onPlayerJoin(playerName)\n    local door = Instance.new("Part")\n    door.Name = "RobadDoor"\n    door.Size = Vector3.new(4, 8, 1)\n    door.Position = Vector3.new(0, 4, 8)\n    door.Anchored = true\n    door.Color = Color3.fromRGB(120, 75, 40)\n    door.Parent = workspace\n    local prompt = Instance.new("ProximityPrompt")\n    prompt.ActionText = "Abrir"\n    prompt.ObjectText = "Puerta"\n    prompt.Parent = door\n    prompt.Triggered:Connect(function(player)\n        door.Transparency = door.Transparency >= 1 and 0 or 1\n        door.CanCollide = door.Transparency < 1\n    end)\nend`;
  }
  if (/código|codigo|script|program|lua|función|funcion/.test(text) && currentScript.trim()) return currentScript.slice(0, 6000);
  return `function onPlayerJoin(playerName)\n    local name = tostring(playerName or "jugador")\n    print("Robad Studio: script iniciado para " .. name)\nend`;
}

function localBlockPatch(prompt, selectedBlock) {
  if (!selectedBlock) return null;
  const text = String(prompt || '').toLowerCase();
  const patch = {};
  const color = findColor(text);
  if (color) patch.color = color;
  if (/más grande|mas grande|aumenta(r)? el tamaño|hacer.*grande|bigger|larger/.test(text)) {
    for (const key of ['w', 'h', 'd']) patch[key] = clamp(Number(selectedBlock[key]) * 1.5, 0.05, 10000);
  } else if (/más pequeño|mas pequeño|más chica|mas chica|reduce.*tamaño|smaller|tiny/.test(text)) {
    for (const key of ['w', 'h', 'd']) patch[key] = clamp(Number(selectedBlock[key]) * 0.65, 0.05, 10000);
  }
  if (/más alto|mas alto|sube|eleva|arriba|higher|move up/.test(text)) patch.y = clamp(Number(selectedBlock.y) + 2, -1000000, 1000000);
  else if (/más bajo|mas bajo|baja|abajo|lower|move down/.test(text)) patch.y = clamp(Number(selectedBlock.y) - 2, -1000000, 1000000);
  if (/físic|fisic|dinámic|dinamic|que caiga|que se mueva/.test(text)) patch.dynamic = true;
  if (/quieto|estático|estatico|anclado|anchored/.test(text)) patch.dynamic = false;
  const rename = text.match(/(?:llama(?:lo|la)?|nombra(?:lo|la)?|rename(?: it)?|name it)\s+["']?([a-z0-9 _-]{1,24})/i);
  if (rename?.[1]) patch.name = rename[1].trim();
  return safeBlockPatch(patch);
}

function buildLocalResponse({ prompt, selectedBlock, script, thinkMore }) {
  const blockPatch = localBlockPatch(prompt, selectedBlock);
  const luaCode = localLuaFor(prompt, script);
  const changes = [];
  if (blockPatch) {
    if (blockPatch.color) changes.push(`color ${blockPatch.color}`);
    if (['w', 'h', 'd'].some((key) => blockPatch[key] !== undefined)) changes.push('tamaño actualizado');
    if (blockPatch.y !== undefined) changes.push(`altura ${blockPatch.y}`);
    if (blockPatch.dynamic !== undefined) changes.push(blockPatch.dynamic ? 'física dinámica activada' : 'pieza anclada');
    if (blockPatch.name) changes.push(`nombre ${blockPatch.name}`);
  }
  let message = blockPatch
    ? `Preparé cambios para la pieza seleccionada: ${changes.join(', ')}. Revisa la vista 3D antes de guardar.`
    : 'Preparé un ejemplo Lua para el servidor. El modo local usa plantillas y reglas, no un modelo generativo conectado.';
  if (thinkMore) message += ' Modo Pensar más: revisé la solicitud con reglas adicionales y validaré el script en el worker Lua.';
  return { message, luaCode, blockPatch, provider: 'local-rules' };
}

function extractJson(text) {
  const raw = String(text || '').trim();
  try { return JSON.parse(raw); } catch {}
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(raw.slice(start, end + 1)); } catch {}
  }
  return null;
}

async function buildProviderResponse({ prompt, selectedBlock, script, thinkMore }) {
  const baseUrl = String(process.env.ROBAD_AI_BASE_URL || '').trim().replace(/\/+$/, '');
  const model = String(process.env.ROBAD_AI_MODEL || '').trim();
  if (!baseUrl || !model) return null;
  let endpoint;
  try {
    const parsed = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    endpoint = `${baseUrl}/chat/completions`;
  } catch { return null; }
  const controller = new AbortController();
  const timeoutMs = thinkMore ? 70_000 : 35_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const system = [
    'Eres Robad, el asistente de programación integrado en Robad Studio.',
    'Responde en español, de forma clara. Ayuda con Lua compatible con el runtime de Robad Studio.',
    'No afirmes compatibilidad completa con Roblox. No inventes APIs; usa solo APIs estándar de Lua y APIs documentadas en el contexto.',
    'Devuelve únicamente un objeto JSON con message (string), luaCode (string) y blockPatch (objeto o null).',
    'blockPatch solo puede contener name, x, y, z, w, h, d, color (#RRGGBB) y dynamic (boolean).',
    'No incluyas HTML, etiquetas Markdown ni llamadas de red. Mantén el código bajo 6000 caracteres.'
  ].join(' ');
  const context = {
    request: String(prompt || '').slice(0, 1200),
    selectedBlock: selectedBlock && typeof selectedBlock === 'object' ? selectedBlock : null,
    currentLua: String(script || '').slice(0, 6000),
    thinkMore: Boolean(thinkMore),
    runtime: 'Server Lua worker; API docs: ROBAD_STUDIO_LUA_API.md'
  };
  try {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const apiKey = String(process.env.ROBAD_AI_API_KEY || '').trim();
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const response = await fetch(endpoint, {
      method: 'POST', headers, signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(context) }],
        temperature: thinkMore ? 0.35 : 0.55,
        max_tokens: thinkMore ? 3000 : 1300
      })
    });
    if (!response.ok) throw new Error(`Proveedor IA respondió HTTP ${response.status}.`);
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    const parsed = extractJson(Array.isArray(content) ? content.map((part) => part.text || '').join('') : content);
    if (!parsed || typeof parsed !== 'object') throw new Error('La respuesta de IA no contiene JSON válido.');
    const luaCode = String(parsed.luaCode || '').slice(0, 6000);
    const blockPatch = safeBlockPatch(parsed.blockPatch);
    return {
      message: String(parsed.message || 'He preparado una propuesta para Robad Studio.').slice(0, 1200),
      luaCode: luaCode || String(script || '').slice(0, 6000),
      blockPatch,
      provider: 'configured-model'
    };
  } finally {
    clearTimeout(timer);
  }
}



function isPrivateAssistantHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
    || host.endsWith('.local')
    || /^10\./.test(host)
    || /^192\.168\./.test(host)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

function extractAssistantCode(content) {
  const raw = String(content || '').trim();
  const fence = String.fromCharCode(96).repeat(3);
  const pattern = new RegExp(fence + '(?:lua)?\\s*([\\s\\S]*?)' + fence, 'i');
  const fenced = raw.match(pattern);
  if (!fenced) return { text: raw, code: '' };
  const code = String(fenced[1] || '').trim().slice(0, 6000);
  const text = raw.replace(fenced[0], '').trim() || 'He preparado un borrador de juego para Robad Studio.';
  return { text, code };
}

async function buildAssistantResponse({ prompt, mode, history }) {
  const baseUrl = String(process.env.ROBAD_LOCAL_LLM_URL || '').trim().replace(/\/+$/, '');
  const model = String(process.env.ROBAD_LOCAL_LLM_MODEL || '').trim();
  if (!baseUrl || !model) return null;
  let parsedUrl;
  try {
    parsedUrl = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) return null;
    if (!isPrivateAssistantHost(parsedUrl.hostname)) {
      throw new Error('El modelo de Robad debe estar alojado en Ubuntu o en una dirección privada de tu red.');
    }
  } catch (error) {
    if (error && error.message && error.message.includes('dirección privada')) throw error;
    return null;
  }
  const endpointBase = /\/v1$/i.test(parsedUrl.pathname) ? baseUrl : baseUrl + '/v1';
  const endpoint = endpointBase + '/chat/completions';
  const selectedMode = ['chat', 'write', 'game'].includes(String(mode)) ? String(mode) : 'chat';
  const timeoutMs = selectedMode === 'game' ? 120000 : 90000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const systems = {
    chat: 'Eres Robad, un asistente útil integrado en la aplicación Robad. Responde en español salvo que el usuario pida otro idioma. Explica con claridad y no inventes datos ni capacidades.',
    write: 'Eres Robad, un asistente de escritura. Ayuda a redactar, corregir y organizar textos, guiones y descripciones. Entrega un texto completo y listo para editar, en el tono solicitado. Responde en español salvo que se solicite otro idioma.',
    game: [
      'Eres Robad, asistente de creación de juegos para Robad Studio.',
      'Responde en español. Propón un juego pequeño y funcional y genera código Lua compatible con el runtime documentado de Robad Studio.',
      'No afirmes que el código se publicó ni lo ejecutes. El usuario debe revisarlo, probarlo y aceptarlo dentro de Studio.',
      'Para crear un juego, devuelve una explicación breve seguida de un único bloque de código Lua completo.',
      'El script debe usar function onPlayerJoin(playerName) y únicamente APIs documentadas en ROBAD_STUDIO_LUA_API.md.',
      'No inventes métodos, no incluyas llamadas de red, acceso al sistema operativo ni operaciones externas. Mantén el código por debajo de 6000 caracteres.',
      'Mantén las ideas apropiadas para un público adolescente y evita contenido peligroso.'
    ].join(' ')
  };
  const safeHistory = Array.isArray(history) ? history.slice(-8).map((item) => ({
    role: item && item.role === 'assistant' ? 'assistant' : 'user',
    content: String(item && item.content || '').slice(0, 1800)
  })).filter((item) => item.content.trim()) : [];
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: controller.signal,
      // Deliberately no Authorization header: this talks to the user's private Ubuntu model.
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systems[selectedMode] },
          ...safeHistory,
          { role: 'user', content: String(prompt || '').slice(0, 4000) }
        ],
        temperature: selectedMode === 'game' ? 0.35 : 0.65,
        max_tokens: selectedMode === 'game' ? 3200 : 2200
      })
    });
    if (!response.ok) throw new Error('El modelo local respondió HTTP ' + response.status + '.');
    const payload = await response.json();
    const rawContent = payload && payload.choices && payload.choices[0] &&
      payload.choices[0].message && payload.choices[0].message.content;
    const content = Array.isArray(rawContent)
      ? rawContent.map((part) => part && part.text || '').join('')
      : String(rawContent || '');
    if (!content.trim()) throw new Error('El modelo local devolvió una respuesta vacía.');
    const extracted = selectedMode === 'game'
      ? extractAssistantCode(content)
      : { text: content.trim().slice(0, 12000), code: '' };
    return {
      text: extracted.text.slice(0, 9000),
      code: extracted.code,
      provider: 'ubuntu-local-model',
      model
    };
  } finally {
    clearTimeout(timer);
  }
}


module.exports = { buildLocalResponse, buildProviderResponse, buildAssistantResponse, safeBlockPatch };
