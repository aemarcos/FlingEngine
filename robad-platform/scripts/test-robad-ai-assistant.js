'use strict';

const assert = require('node:assert/strict');
const { buildAssistantResponse } = require('./robad-ai');

async function run() {
  const originalFetch = global.fetch;
  const oldUrl = process.env.ROBAD_LOCAL_LLM_URL;
  const oldModel = process.env.ROBAD_LOCAL_LLM_MODEL;
  try {
    process.env.ROBAD_LOCAL_LLM_URL = 'http://127.0.0.1:11434/v1';
    process.env.ROBAD_LOCAL_LLM_MODEL = 'test-local-model';
    let captured = null;
    const fence = String.fromCharCode(96).repeat(3);
    global.fetch = async (url, options) => {
      captured = { url, options };
      return {
        ok: true,
        json: async () => ({
          choices: [{
            message: {
              content: 'Aquí tienes el juego.\n\n' + fence + 'lua\nfunction onPlayerJoin(playerName)\n  print("Hola")\nend\n' + fence
            }
          }]
        })
      };
    };

    const result = await buildAssistantResponse({
      prompt: 'Crea un juego sencillo',
      mode: 'game',
      history: [{ role: 'user', content: 'Quiero plataformas' }]
    });
    assert.equal(result.provider, 'ubuntu-local-model');
    assert.match(result.code, /function onPlayerJoin/);
    assert.match(result.text, /Aquí tienes el juego/);
    assert.equal(captured.url, 'http://127.0.0.1:11434/v1/chat/completions');
    assert.equal(Object.prototype.hasOwnProperty.call(captured.options.headers, 'Authorization'), false);
    const sent = JSON.parse(captured.options.body);
    assert.equal(sent.model, 'test-local-model');
    assert.equal(sent.messages[0].role, 'system');

    process.env.ROBAD_LOCAL_LLM_URL = 'https://example.com/v1';
    await assert.rejects(
      () => buildAssistantResponse({ prompt: 'hola', mode: 'chat', history: [] }),
      /dirección privada/
    );
    console.log('Robad local AI assistant tests passed.');
  } finally {
    global.fetch = originalFetch;
    if (oldUrl === undefined) delete process.env.ROBAD_LOCAL_LLM_URL;
    else process.env.ROBAD_LOCAL_LLM_URL = oldUrl;
    if (oldModel === undefined) delete process.env.ROBAD_LOCAL_LLM_MODEL;
    else process.env.ROBAD_LOCAL_LLM_MODEL = oldModel;
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
