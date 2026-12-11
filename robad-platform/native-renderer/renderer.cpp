// AEmarcos browser renderer core. This file is compiled to WebAssembly and
// owns the WebGL draw pipeline. JavaScript only adapts the existing Three.js
// scene graph to flat GPU draw packets so the game keeps its current APIs.

using u32 = unsigned int;
using i32 = int;
using f32 = float;

#define IMPORT(name) __attribute__((import_module("env"), import_name(#name)))
#define EXPORT __attribute__((visibility("default")))

extern "C" {
IMPORT(gl_create_shader) i32 gl_create_shader(i32 type);
IMPORT(gl_shader_source) void gl_shader_source(i32 shader, const char* source, i32 length);
IMPORT(gl_compile_shader) i32 gl_compile_shader(i32 shader);
IMPORT(gl_delete_shader) void gl_delete_shader(i32 shader);
IMPORT(gl_create_program) i32 gl_create_program();
IMPORT(gl_attach_shader) void gl_attach_shader(i32 program, i32 shader);
IMPORT(gl_link_program) i32 gl_link_program(i32 program);
IMPORT(gl_delete_program) void gl_delete_program(i32 program);
IMPORT(gl_get_attrib_location) i32 gl_get_attrib_location(i32 program, const char* name);
IMPORT(gl_get_uniform_location) i32 gl_get_uniform_location(i32 program, const char* name);
IMPORT(gl_create_buffer) i32 gl_create_buffer();
IMPORT(gl_delete_buffer) void gl_delete_buffer(i32 buffer);
IMPORT(gl_bind_buffer) void gl_bind_buffer(i32 target, i32 buffer);
IMPORT(gl_buffer_data_f32) void gl_buffer_data_f32(i32 target, const f32* data, i32 count, i32 usage);
IMPORT(gl_buffer_data_u32) void gl_buffer_data_u32(i32 target, const u32* data, i32 count, i32 usage);
IMPORT(gl_use_program) void gl_use_program(i32 program);
IMPORT(gl_enable_vertex_attrib_array) void gl_enable_vertex_attrib_array(i32 location);
IMPORT(gl_vertex_attrib_pointer) void gl_vertex_attrib_pointer(i32 location, i32 size, i32 type, i32 normalized, i32 stride, i32 offset);
IMPORT(gl_uniform_matrix4fv) void gl_uniform_matrix4fv(i32 location, const f32* value);
IMPORT(gl_uniform1i) void gl_uniform1i(i32 location, i32 value);
IMPORT(gl_uniform1f) void gl_uniform1f(i32 location, f32 value);
IMPORT(gl_uniform3f) void gl_uniform3f(i32 location, f32 x, f32 y, f32 z);
IMPORT(gl_uniform4f) void gl_uniform4f(i32 location, f32 x, f32 y, f32 z, f32 w);
IMPORT(gl_clear_color) void gl_clear_color(f32 r, f32 g, f32 b, f32 a);
IMPORT(gl_clear) void gl_clear(i32 mask);
IMPORT(gl_viewport) void gl_viewport(i32 x, i32 y, i32 width, i32 height);
IMPORT(gl_enable) void gl_enable(i32 capability);
IMPORT(gl_disable) void gl_disable(i32 capability);
IMPORT(gl_blend_func) void gl_blend_func(i32 source, i32 destination);
IMPORT(gl_depth_mask) void gl_depth_mask(i32 enabled);
IMPORT(gl_cull_face) void gl_cull_face(i32 mode);
IMPORT(gl_draw_elements) void gl_draw_elements(i32 mode, i32 count, i32 type, i32 offset);
IMPORT(gl_draw_arrays) void gl_draw_arrays(i32 mode, i32 first, i32 count);
IMPORT(gl_active_texture) void gl_active_texture(i32 unit);
IMPORT(gl_bind_texture_id) void gl_bind_texture_id(i32 textureId);
IMPORT(gl_console_error) void gl_console_error(const char* message);
}

namespace {
constexpr i32 GL_VERTEX_SHADER = 0x8B31;
constexpr i32 GL_FRAGMENT_SHADER = 0x8B30;
constexpr i32 GL_ARRAY_BUFFER = 0x8892;
constexpr i32 GL_ELEMENT_ARRAY_BUFFER = 0x8893;
constexpr i32 GL_STATIC_DRAW = 0x88E4;
constexpr i32 GL_FLOAT = 0x1406;
constexpr i32 GL_UNSIGNED_INT = 0x1405;
constexpr i32 GL_TRIANGLES = 0x0004;
constexpr i32 GL_LINES = 0x0001;
constexpr i32 GL_LINE_STRIP = 0x0003;
constexpr i32 GL_COLOR_BUFFER_BIT = 0x4000;
constexpr i32 GL_DEPTH_BUFFER_BIT = 0x0100;
constexpr i32 GL_DEPTH_TEST = 0x0B71;
constexpr i32 GL_BLEND = 0x0BE2;
constexpr i32 GL_CULL_FACE = 0x0B44;
constexpr i32 GL_BACK = 0x0405;
constexpr i32 GL_SRC_ALPHA = 0x0302;
constexpr i32 GL_ONE_MINUS_SRC_ALPHA = 0x0303;
constexpr i32 GL_TEXTURE0 = 0x84C0;
constexpr i32 GL_TEXTURE_2D = 0x0DE1;
constexpr i32 kMaxMeshes = 8192;

const char* vertexShader = R"GLSL(#version 300 es
precision highp float;
in vec3 aPosition;
in vec3 aNormal;
in vec2 aUv;
uniform mat4 uViewProjection;
uniform mat4 uModel;
out vec3 vWorldPosition;
out vec3 vNormal;
out vec2 vUv;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPosition = world.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vUv = aUv;
  gl_Position = uViewProjection * world;
}
)GLSL";

const char* fragmentShader = R"GLSL(#version 300 es
precision highp float;
in vec3 vWorldPosition;
in vec3 vNormal;
in vec2 vUv;
uniform vec4 uColor;
uniform float uOpacity;
uniform int uUseMap;
uniform int uUnlit;
uniform sampler2D uMap;
uniform vec3 uLightDirection;
uniform vec3 uHemiColor;
uniform vec3 uCameraPosition;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
out vec4 outColor;
void main() {
  vec4 base = uColor;
  if (uUseMap == 1) base *= texture(uMap, vUv);
  if (base.a * uOpacity < 0.003) discard;
  vec3 normal = normalize(vNormal);
  float diffuse = max(dot(normal, normalize(-uLightDirection)), 0.0);
  vec3 lit = uUnlit == 1 ? base.rgb : base.rgb * (uHemiColor + vec3(0.56 * diffuse));
  float distanceToCamera = distance(vWorldPosition, uCameraPosition);
  float fogAmount = clamp((distanceToCamera - uFogNear) / max(0.001, uFogFar - uFogNear), 0.0, 1.0);
  lit = mix(lit, uFogColor, fogAmount);
  lit = pow(max(lit, vec3(0.0)), vec3(1.0 / 2.2));
  outColor = vec4(lit, base.a * uOpacity);
}
)GLSL";

struct MeshGpu {
  i32 id;
  i32 positionBuffer;
  i32 normalBuffer;
  i32 uvBuffer;
  i32 indexBuffer;
  i32 indexCount;
  i32 vertexCount;
  bool used;
};
MeshGpu meshes[kMaxMeshes]{};
i32 program = 0;
i32 aPosition = -1, aNormal = -1, aUv = -1;
i32 uViewProjection = -1, uModel = -1, uColor = -1, uOpacity = -1;
i32 uUseMap = -1, uUnlit = -1, uMap = -1, uLightDirection = -1;
i32 uHemiColor = -1, uCameraPosition = -1, uFogColor = -1, uFogNear = -1, uFogFar = -1;
u32 tempHeap = 0;
extern "C" unsigned char __heap_base;

MeshGpu* findMesh(i32 id, bool create) {
  // Geometry IDs are allocated monotonically by the browser bridge.
  if (id <= 0 || id > kMaxMeshes) return nullptr;
  MeshGpu* slot = &meshes[id - 1];
  if (slot->used) return slot->id == id ? slot : nullptr;
  if (!create) return nullptr;
  slot->id = id;
  slot->used = true;
  return slot;
}
}

extern "C" EXPORT u32 renderer_alloc(i32 bytes) {
  if (bytes <= 0) return 0;
  if (!tempHeap) tempHeap = reinterpret_cast<u32>(&__heap_base);
  tempHeap = (tempHeap + 7u) & ~7u;
  const u32 result = tempHeap;
  const u32 end = tempHeap + static_cast<u32>(bytes);
  const u32 neededPages = (end + 65535u) / 65536u;
  const u32 currentPages = __builtin_wasm_memory_size(0);
  if (neededPages > currentPages) {
    const u32 grew = __builtin_wasm_memory_grow(0, neededPages - currentPages);
    if (grew == 0xffffffffu) return 0;
  }
  tempHeap = end;
  return result;
}
extern "C" EXPORT void renderer_reset_temp() {
  tempHeap = reinterpret_cast<u32>(&__heap_base);
}
extern "C" EXPORT i32 renderer_init() {
  const i32 vs = gl_create_shader(GL_VERTEX_SHADER);
  const i32 fs = gl_create_shader(GL_FRAGMENT_SHADER);
  if (!vs || !fs) return 0;
  // WebAssembly strings are null-terminated; the JS bridge reads them from WASM memory.
  i32 length = 0; while (vertexShader[length]) ++length;
  gl_shader_source(vs, vertexShader, length);
  i32 ok = gl_compile_shader(vs);
  if (!ok) { gl_console_error("No se pudo compilar el vertex shader C++."); return 0; }
  length = 0; while (fragmentShader[length]) ++length;
  gl_shader_source(fs, fragmentShader, length);
  ok = gl_compile_shader(fs);
  if (!ok) { gl_console_error("No se pudo compilar el fragment shader C++."); return 0; }
  program = gl_create_program();
  gl_attach_shader(program, vs); gl_attach_shader(program, fs);
  ok = gl_link_program(program);
  gl_delete_shader(vs); gl_delete_shader(fs);
  if (!ok) { gl_console_error("No se pudo enlazar el programa WebGL C++."); return 0; }
  aPosition = gl_get_attrib_location(program, "aPosition");
  aNormal = gl_get_attrib_location(program, "aNormal");
  aUv = gl_get_attrib_location(program, "aUv");
  uViewProjection = gl_get_uniform_location(program, "uViewProjection");
  uModel = gl_get_uniform_location(program, "uModel");
  uColor = gl_get_uniform_location(program, "uColor");
  uOpacity = gl_get_uniform_location(program, "uOpacity");
  uUseMap = gl_get_uniform_location(program, "uUseMap");
  uUnlit = gl_get_uniform_location(program, "uUnlit");
  uMap = gl_get_uniform_location(program, "uMap");
  uLightDirection = gl_get_uniform_location(program, "uLightDirection");
  uHemiColor = gl_get_uniform_location(program, "uHemiColor");
  uCameraPosition = gl_get_uniform_location(program, "uCameraPosition");
  uFogColor = gl_get_uniform_location(program, "uFogColor");
  uFogNear = gl_get_uniform_location(program, "uFogNear");
  uFogFar = gl_get_uniform_location(program, "uFogFar");
  gl_use_program(program);
  gl_uniform1i(uMap, 0);
  gl_enable(GL_DEPTH_TEST);
  gl_enable(GL_CULL_FACE);
  gl_cull_face(GL_BACK);
  gl_enable(GL_BLEND);
  gl_blend_func(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  return 1;
}
extern "C" EXPORT void renderer_resize(i32 width, i32 height) {
  gl_viewport(0, 0, width > 0 ? width : 1, height > 0 ? height : 1);
}
extern "C" EXPORT void renderer_begin_frame(const f32* viewProjection,
                                               const f32* cameraPosition,
                                               const f32* background,
                                               const f32* fogColor,
                                               f32 fogNear, f32 fogFar) {
  gl_clear_color(background[0], background[1], background[2], 1.0f);
  gl_clear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  gl_use_program(program);
  gl_uniform_matrix4fv(uViewProjection, viewProjection);
  gl_uniform3f(uLightDirection, -0.35f, -0.82f, -0.44f);
  gl_uniform3f(uHemiColor, 0.43f, 0.46f, 0.50f);
  gl_uniform3f(uCameraPosition, cameraPosition[0], cameraPosition[1], cameraPosition[2]);
  gl_uniform3f(uFogColor, fogColor[0], fogColor[1], fogColor[2]);
  gl_uniform1f(uFogNear, fogNear);
  gl_uniform1f(uFogFar, fogFar);
}
extern "C" EXPORT i32 renderer_upload_mesh(i32 id,
                                              const f32* positions,
                                              const f32* normals,
                                              const f32* uvs,
                                              const u32* indices,
                                              i32 vertexCount,
                                              i32 indexCount) {
  if (id <= 0 || vertexCount <= 0 || indexCount <= 0) return 0;
  MeshGpu* mesh = findMesh(id, true);
  if (!mesh) return 0;
  if (!mesh->positionBuffer) mesh->positionBuffer = gl_create_buffer();
  if (!mesh->normalBuffer) mesh->normalBuffer = gl_create_buffer();
  if (!mesh->uvBuffer) mesh->uvBuffer = gl_create_buffer();
  if (!mesh->indexBuffer) mesh->indexBuffer = gl_create_buffer();
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->positionBuffer);
  gl_buffer_data_f32(GL_ARRAY_BUFFER, positions, vertexCount * 3, GL_STATIC_DRAW);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->normalBuffer);
  gl_buffer_data_f32(GL_ARRAY_BUFFER, normals, vertexCount * 3, GL_STATIC_DRAW);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->uvBuffer);
  gl_buffer_data_f32(GL_ARRAY_BUFFER, uvs, vertexCount * 2, GL_STATIC_DRAW);
  gl_bind_buffer(GL_ELEMENT_ARRAY_BUFFER, mesh->indexBuffer);
  gl_buffer_data_u32(GL_ELEMENT_ARRAY_BUFFER, indices, indexCount, GL_STATIC_DRAW);
  mesh->vertexCount = vertexCount;
  mesh->indexCount = indexCount;
  return 1;
}
extern "C" EXPORT void renderer_delete_mesh(i32 id) {
  MeshGpu* mesh = findMesh(id, false);
  if (!mesh) return;
  if (mesh->positionBuffer) gl_delete_buffer(mesh->positionBuffer);
  if (mesh->normalBuffer) gl_delete_buffer(mesh->normalBuffer);
  if (mesh->uvBuffer) gl_delete_buffer(mesh->uvBuffer);
  if (mesh->indexBuffer) gl_delete_buffer(mesh->indexBuffer);
  *mesh = MeshGpu{};
}

extern "C" EXPORT void renderer_draw_mesh(i32 id,
                                            const f32* model,
                                            f32 red, f32 green, f32 blue, f32 alpha,
                                            i32 textureId, i32 flags,
                                            i32 startIndex, i32 indexCount) {
  MeshGpu* mesh = findMesh(id, false);
  if (!mesh || !program) return;
  const bool transparent = (flags & 1) != 0;
  const bool doubleSided = (flags & 2) != 0;
  const bool unlit = (flags & 4) != 0;
  const bool depthWrite = (flags & 8) != 0;
  gl_use_program(program);
  gl_uniform_matrix4fv(uModel, model);
  gl_uniform4f(uColor, red, green, blue, 1.0f);
  gl_uniform1f(uOpacity, alpha);
  gl_uniform1i(uUnlit, unlit ? 1 : 0);
  gl_uniform1i(uUseMap, textureId > 0 ? 1 : 0);
  if (textureId > 0) {
    gl_active_texture(GL_TEXTURE0);
    gl_bind_texture_id(textureId);
  }
  if (transparent) {
    gl_enable(GL_BLEND);
    gl_depth_mask(depthWrite ? 1 : 0);
  } else {
    gl_disable(GL_BLEND);
    gl_depth_mask(1);
  }
  if (doubleSided) gl_disable(GL_CULL_FACE); else { gl_enable(GL_CULL_FACE); gl_cull_face(GL_BACK); }
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->positionBuffer);
  gl_enable_vertex_attrib_array(aPosition);
  gl_vertex_attrib_pointer(aPosition, 3, GL_FLOAT, 0, 0, 0);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->normalBuffer);
  gl_enable_vertex_attrib_array(aNormal);
  gl_vertex_attrib_pointer(aNormal, 3, GL_FLOAT, 0, 0, 0);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->uvBuffer);
  gl_enable_vertex_attrib_array(aUv);
  gl_vertex_attrib_pointer(aUv, 2, GL_FLOAT, 0, 0, 0);
  gl_bind_buffer(GL_ELEMENT_ARRAY_BUFFER, mesh->indexBuffer);
  i32 safeStart = startIndex < 0 ? 0 : startIndex;
  if (safeStart > mesh->indexCount) safeStart = mesh->indexCount;
  i32 safeCount = indexCount < 0 ? mesh->indexCount - safeStart : indexCount;
  if (safeCount > mesh->indexCount - safeStart) safeCount = mesh->indexCount - safeStart;
  if (safeCount > 0) gl_draw_elements(GL_TRIANGLES, safeCount, GL_UNSIGNED_INT, safeStart * 4);
  gl_depth_mask(1);
}
extern "C" EXPORT void renderer_draw_lines(i32 id,
                                             const f32* model,
                                             f32 red, f32 green, f32 blue, f32 alpha,
                                             i32 flags, i32 first, i32 count,
                                             i32 segments) {
  MeshGpu* mesh = findMesh(id, false);
  if (!mesh || !program) return;
  const bool transparent = (flags & 1) != 0;
  const bool unlit = (flags & 4) != 0;
  gl_use_program(program);
  gl_uniform_matrix4fv(uModel, model);
  gl_uniform4f(uColor, red, green, blue, 1.0f);
  gl_uniform1f(uOpacity, alpha);
  gl_uniform1i(uUnlit, unlit ? 1 : 0);
  gl_uniform1i(uUseMap, 0);
  if (transparent) gl_enable(GL_BLEND); else gl_disable(GL_BLEND);
  gl_depth_mask((flags & 8) != 0 ? 1 : 0);
  gl_disable(GL_CULL_FACE);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->positionBuffer);
  gl_enable_vertex_attrib_array(aPosition);
  gl_vertex_attrib_pointer(aPosition, 3, GL_FLOAT, 0, 0, 0);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->normalBuffer);
  gl_enable_vertex_attrib_array(aNormal);
  gl_vertex_attrib_pointer(aNormal, 3, GL_FLOAT, 0, 0, 0);
  gl_bind_buffer(GL_ARRAY_BUFFER, mesh->uvBuffer);
  gl_enable_vertex_attrib_array(aUv);
  gl_vertex_attrib_pointer(aUv, 2, GL_FLOAT, 0, 0, 0);
  const i32 safeFirst = first < 0 ? 0 : first;
  const i32 safeCount = count < 0 ? mesh->vertexCount - safeFirst : count;
  if (safeCount > 0 && safeFirst + safeCount <= mesh->vertexCount)
    gl_draw_arrays(segments ? GL_LINES : GL_LINE_STRIP, safeFirst, safeCount);
  gl_depth_mask(1);
}

extern "C" EXPORT void renderer_end_frame() {
  gl_disable(GL_BLEND);
  gl_enable(GL_CULL_FACE);
  gl_depth_mask(1);
}
