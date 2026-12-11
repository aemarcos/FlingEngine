'use strict';
const fs = require('node:fs');
const path = require('node:path');
const wasmPath = path.join(__dirname, '..', 'public', 'native-renderer', 'aemarcos-renderer.wasm');
const bytes = fs.readFileSync(wasmPath);
const sourceAdapter = fs.readFileSync(path.join(__dirname, 'renderer.js'), 'utf8');
const publicAdapterPath = path.join(__dirname, '..', 'public', 'native-renderer', 'renderer.js');
if (!fs.existsSync(publicAdapterPath)) throw new Error('Falta public/native-renderer/renderer.js; el import del cliente devolvería 404.');
const publicAdapter = fs.readFileSync(publicAdapterPath, 'utf8');
if (sourceAdapter !== publicAdapter) throw new Error('El adaptador público del renderizador no coincide con native-renderer/renderer.js.');
if (!sourceAdapter.includes("const WASM_URL = '/native-renderer/aemarcos-renderer.wasm';")) throw new Error('La ruta del WASM no coincide con la raíz pública.');
const wasmModule = new WebAssembly.Module(bytes);
const importNames = WebAssembly.Module.imports(wasmModule).map((entry) => entry.name);
const expectedImports = [
  'gl_create_shader', 'gl_shader_source', 'gl_compile_shader', 'gl_create_program',
  'gl_attach_shader', 'gl_link_program', 'gl_get_attrib_location', 'gl_get_uniform_location',
  'gl_create_buffer', 'gl_delete_buffer', 'gl_bind_buffer', 'gl_buffer_data_f32', 'gl_buffer_data_u32',
  'gl_use_program', 'gl_uniform_matrix4fv', 'gl_uniform4f', 'gl_uniform1f', 'gl_uniform1i',
  'gl_draw_elements', 'gl_draw_arrays', 'gl_clear', 'gl_viewport'
];
for (const name of expectedImports) {
  if (!importNames.includes(name)) throw new Error(`Falta la importación WebGL ${name}.`);
}
let wasmMemory;
let nextObject = 1;
let drawCalls = 0;
let uploadCalls = 0;
let shaderSourceCount = 0;
const objectHandles = new Map();
const register = (object) => { const id = nextObject++; objectHandles.set(id, object); return id; };
const get = (id) => objectHandles.get(id);
const imports = { env: {
  gl_create_shader: (type) => register({ type }),
  gl_shader_source: (id, ptr, length) => {
    const text = new TextDecoder().decode(new Uint8Array(wasmMemory.buffer, ptr, length));
    if (!text.includes('#version 300 es')) throw new Error('Shader WebGL 2 ausente.');
    shaderSourceCount++;
  },
  gl_compile_shader: () => 1,
  gl_delete_shader: (id) => objectHandles.delete(id),
  gl_create_program: () => register({ program: true }),
  gl_attach_shader: () => {},
  gl_link_program: () => 1,
  gl_delete_program: () => {},
  gl_get_attrib_location: (_p, ptr) => {
    let end = ptr; const bytes = new Uint8Array(wasmMemory.buffer); while (bytes[end]) end++;
    return ({ aPosition: 0, aNormal: 1, aUv: 2 })[new TextDecoder().decode(bytes.subarray(ptr, end))] ?? -1;
  },
  gl_get_uniform_location: (_p, ptr) => {
    let end = ptr; const bytes = new Uint8Array(wasmMemory.buffer); while (bytes[end]) end++;
    return register({ uniform: new TextDecoder().decode(bytes.subarray(ptr, end)) });
  },
  gl_create_buffer: () => register({ buffer: true }),
  gl_delete_buffer: (id) => objectHandles.delete(id),
  gl_bind_buffer: () => {},
  gl_buffer_data_f32: (_t, ptr, count) => { new Float32Array(wasmMemory.buffer, ptr, count); uploadCalls++; },
  gl_buffer_data_u32: (_t, ptr, count) => { new Uint32Array(wasmMemory.buffer, ptr, count); uploadCalls++; },
  gl_use_program: () => {},
  gl_enable_vertex_attrib_array: () => {},
  gl_vertex_attrib_pointer: () => {},
  gl_uniform_matrix4fv: (_l, ptr) => { new Float32Array(wasmMemory.buffer, ptr, 16); },
  gl_uniform1i: () => {}, gl_uniform1f: () => {}, gl_uniform3f: () => {}, gl_uniform4f: () => {},
  gl_clear_color: () => {}, gl_clear: () => {}, gl_viewport: () => {}, gl_enable: () => {},
  gl_disable: () => {}, gl_blend_func: () => {}, gl_depth_mask: () => {}, gl_cull_face: () => {},
  gl_draw_elements: (_mode, count) => { if (count > 0) drawCalls++; },
  gl_draw_arrays: (_mode, _start, count) => { if (count > 0) drawCalls++; },
  gl_active_texture: () => {}, gl_bind_texture_id: () => {}, gl_console_error: (ptr) => {
    let end = ptr; const bytes = new Uint8Array(wasmMemory.buffer); while (bytes[end]) end++;
    throw new Error(new TextDecoder().decode(bytes.subarray(ptr, end)));
  }
}};
(async () => {
  const { instance } = await WebAssembly.instantiate(bytes, imports);
  const e = instance.exports; wasmMemory = e.memory;
  if (!e.renderer_init()) throw new Error('renderer_init devolvió falso.');
  const alloc = (values, Type) => {
    const array = Type.from(values); const ptr = e.renderer_alloc(array.byteLength);
    new Type(e.memory.buffer, ptr, array.length).set(array); return ptr;
  };
  const p = alloc([-.5,0,0, .5,0,0, 0,1,0], Float32Array);
  const n = alloc([0,0,1, 0,0,1, 0,0,1], Float32Array);
  const uv = alloc([0,0, 1,0, .5,1], Float32Array);
  const ix = alloc([0,1,2], Uint32Array);
  if (!e.renderer_upload_mesh(1, p, n, uv, ix, 3, 3)) throw new Error('No se pudo subir la geometría al renderer.');
  e.renderer_reset_temp();
  const vp = alloc([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], Float32Array);
  const camera = alloc([0,0,5], Float32Array), bg = alloc([0.6,0.7,0.8], Float32Array), fog = alloc([0.6,0.7,0.8], Float32Array);
  e.renderer_begin_frame(vp, camera, bg, fog, 100000, 100001);
  e.renderer_reset_temp();
  const model = alloc([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1], Float32Array);
  e.renderer_draw_mesh(1, model, 1, 0, 0, 1, 0, 8, 0, 3);
  e.renderer_draw_lines(1, model, 1, 1, 1, 1, 5, 0, 3, 0);
  e.renderer_delete_mesh(1);
  e.renderer_end_frame();
  if (shaderSourceCount !== 2 || uploadCalls !== 4 || drawCalls !== 2) {
    throw new Error(`Conteos inesperados: shaders=${shaderSourceCount}, uploads=${uploadCalls}, draws=${drawCalls}`);
  }
  console.log('OK: módulo WASM, adaptador público, shaders, buffers y dibujo de mallas + líneas.');
})();
