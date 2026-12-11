import * as THREE from 'three';

const WASM_URL = '/native-renderer/aemarcos-renderer.wasm';
const GL = {
  ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893, STATIC_DRAW: 0x88E4,
  FLOAT: 0x1406, UNSIGNED_INT: 0x1405, TRIANGLES: 0x0004,
  COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x0100,
  VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30,
  TEXTURE_2D: 0x0DE1, TEXTURE0: 0x84C0, RGBA: 0x1908, UNSIGNED_BYTE: 0x1401,
  SRGB8_ALPHA8: 0x8C43, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803,
  NEAREST: 0x2600, LINEAR: 0x2601, LINEAR_MIPMAP_LINEAR: 0x2703,
  REPEAT: 0x2901, CLAMP_TO_EDGE: 0x812F, MIRRORED_REPEAT: 0x8370,
  UNPACK_FLIP_Y_WEBGL: 0x9240
};

const matrixScratch = new THREE.Matrix4();
const vectorScratch = new THREE.Vector3();
const backgroundScratch = new THREE.Color();
const fogScratch = new THREE.Color();

function typedAttribute(attribute, itemSize) {
  const output = new Float32Array(attribute.count * itemSize);
  if (attribute.isInterleavedBufferAttribute) {
    const getters = [attribute.getX, attribute.getY, attribute.getZ, attribute.getW];
    for (let i = 0; i < attribute.count; i++) {
      for (let c = 0; c < itemSize; c++) output[i * itemSize + c] = getters[c].call(attribute, i);
    }
  } else {
    output.set(attribute.array.subarray(0, output.length));
  }
  return output;
}

function sceneColor(value, fallback) {
  if (value?.isColor) return [value.r, value.g, value.b];
  if (typeof value === 'string' || typeof value === 'number') {
    try { backgroundScratch.set(value); return [backgroundScratch.r, backgroundScratch.g, backgroundScratch.b]; }
    catch { /* use a safe world color */ }
  }
  return fallback;
}

function decodeCString(memory, pointer) {
  const bytes = new Uint8Array(memory.buffer);
  let end = pointer;
  while (end < bytes.length && bytes[end] !== 0) end++;
  return new TextDecoder().decode(bytes.subarray(pointer, end));
}

/**
 * C++ / WebAssembly WebGL renderer. It keeps the existing Three.js scene API
 * as a scene-description layer, but the GPU pipeline and draw calls live in
 * renderer.cpp compiled to WebAssembly.
 */
export class AEmarcosCppRenderer {
  constructor(options = {}) {
    this.domElement = options.canvas || document.createElement('canvas');
    this.canvas = this.domElement;
    this.pixelRatio = 1;
    this.logicalWidth = this.canvas.clientWidth || this.canvas.width || 1;
    this.logicalHeight = this.canvas.clientHeight || this.canvas.height || 1;
    this.outputColorSpace = THREE.SRGBColorSpace;
    this.toneMapping = THREE.NoToneMapping;
    this.toneMappingExposure = 1;
    this.shadowMap = { enabled: false, type: THREE.PCFSoftShadowMap };
    this.info = { render: { calls: 0, triangles: 0, points: 0, lines: 0 } };
    this.disposed = false;
    this.ready = false;
    this.failed = null;
    this.pendingFrame = null;
    this.meshCache = new WeakMap();
    this.nextMeshId = 1;
    this.freeMeshIds = [];
    this.textureCache = new WeakMap();
    this.textureObjects = new Map();
    this.nextTextureId = 1;
    this.glObjects = new Map();
    this.nextGlObjectId = 1;
    this._fallback = null;
    this._contextOptions = {
      alpha: options.alpha === true,
      antialias: options.antialias !== false,
      depth: true,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: options.powerPreference || 'high-performance'
    };

    try {
      this.gl = this.canvas.getContext('webgl2', this._contextOptions);
      if (!this.gl) throw new Error('Este navegador no ofrece WebGL 2.');
    } catch (error) {
      this.failed = error;
      this._activateFallback(options);
      return;
    }

    this.readyPromise = this._initializeWasm();
  }

  _registerObject(object) {
    if (!object) return 0;
    const id = this.nextGlObjectId++;
    this.glObjects.set(id, object);
    return id;
  }

  _object(id) { return this.glObjects.get(id) || null; }

  _createImports() {
    const gl = this.gl;
    let wasmMemory = null;
    const memory = () => {
      if (!wasmMemory) throw new Error('Memoria WASM no inicializada.');
      return wasmMemory;
    };
    const cstr = (ptr) => decodeCString(memory(), ptr);
    const object = (id) => this._object(id);
    return {
      env: {
        gl_create_shader: (type) => this._registerObject(gl.createShader(type)),
        gl_shader_source: (shaderId, pointer, length) => {
          const source = new TextDecoder().decode(new Uint8Array(memory().buffer, pointer, length));
          gl.shaderSource(object(shaderId), source);
        },
        gl_compile_shader: (shaderId) => {
          const shader = object(shaderId);
          gl.compileShader(shader);
          const okay = gl.getShaderParameter(shader, gl.COMPILE_STATUS);
          if (!okay) console.error('[AEmarcos C++ Renderer] Shader:', gl.getShaderInfoLog(shader));
          return okay ? 1 : 0;
        },
        gl_delete_shader: (shaderId) => { gl.deleteShader(object(shaderId)); this.glObjects.delete(shaderId); },
        gl_create_program: () => this._registerObject(gl.createProgram()),
        gl_attach_shader: (programId, shaderId) => gl.attachShader(object(programId), object(shaderId)),
        gl_link_program: (programId) => {
          const p = object(programId);
          gl.linkProgram(p);
          const okay = gl.getProgramParameter(p, gl.LINK_STATUS);
          if (!okay) console.error('[AEmarcos C++ Renderer] Program:', gl.getProgramInfoLog(p));
          return okay ? 1 : 0;
        },
        gl_delete_program: (programId) => { gl.deleteProgram(object(programId)); this.glObjects.delete(programId); },
        gl_get_attrib_location: (programId, namePointer) => gl.getAttribLocation(object(programId), cstr(namePointer)),
        gl_get_uniform_location: (programId, namePointer) => this._registerObject(gl.getUniformLocation(object(programId), cstr(namePointer))),
        gl_create_buffer: () => this._registerObject(gl.createBuffer()),
        gl_delete_buffer: (bufferId) => { gl.deleteBuffer(object(bufferId)); this.glObjects.delete(bufferId); },
        gl_bind_buffer: (target, bufferId) => gl.bindBuffer(target, object(bufferId)),
        gl_buffer_data_f32: (target, pointer, count, usage) => gl.bufferData(target, new Float32Array(memory().buffer, pointer, count), usage),
        gl_buffer_data_u32: (target, pointer, count, usage) => gl.bufferData(target, new Uint32Array(memory().buffer, pointer, count), usage),
        gl_use_program: (programId) => gl.useProgram(object(programId)),
        gl_enable_vertex_attrib_array: (location) => { if (location >= 0) gl.enableVertexAttribArray(location); },
        gl_vertex_attrib_pointer: (location, size, type, normalized, stride, offset) => {
          if (location >= 0) gl.vertexAttribPointer(location, size, type, !!normalized, stride, offset);
        },
        gl_uniform_matrix4fv: (location, pointer) => { const u = object(location); if (u) gl.uniformMatrix4fv(u, false, new Float32Array(memory().buffer, pointer, 16)); },
        gl_uniform1i: (location, value) => { const u = object(location); if (u) gl.uniform1i(u, value); },
        gl_uniform1f: (location, value) => { const u = object(location); if (u) gl.uniform1f(u, value); },
        gl_uniform3f: (location, x, y, z) => { const u = object(location); if (u) gl.uniform3f(u, x, y, z); },
        gl_uniform4f: (location, x, y, z, w) => { const u = object(location); if (u) gl.uniform4f(u, x, y, z, w); },
        gl_clear_color: (r, g, b, a) => gl.clearColor(r, g, b, a),
        gl_clear: (mask) => gl.clear(mask),
        gl_viewport: (x, y, width, height) => gl.viewport(x, y, width, height),
        gl_enable: (capability) => gl.enable(capability),
        gl_disable: (capability) => gl.disable(capability),
        gl_blend_func: (source, destination) => gl.blendFunc(source, destination),
        gl_depth_mask: (enabled) => gl.depthMask(!!enabled),
        gl_cull_face: (mode) => gl.cullFace(mode),
        gl_draw_elements: (mode, count, type, offset) => gl.drawElements(mode, count, type, offset),
        gl_draw_arrays: (mode, first, count) => gl.drawArrays(mode, first, count),
        gl_active_texture: (unit) => gl.activeTexture(unit),
        gl_bind_texture_id: (textureId) => gl.bindTexture(GL.TEXTURE_2D, this.textureObjects.get(textureId) || null),
        gl_console_error: (pointer) => console.error('[AEmarcos C++ Renderer]', cstr(pointer)),
        __setMemory: (value) => { wasmMemory = value; }
      }
    };
  }

  async _initializeWasm() {
    try {
      const response = await fetch(WASM_URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`No se pudo cargar el motor C++ (${response.status}).`);
      const bytes = await response.arrayBuffer();
      const imports = this._createImports();
      const result = await WebAssembly.instantiate(bytes, imports);
      this.wasm = result.instance.exports;
      imports.env.__setMemory(this.wasm.memory);
      if (!this.wasm.renderer_init()) throw new Error('El motor C++ no pudo iniciar sus shaders WebGL.');
      this.ready = true;
      this.setSize(this.logicalWidth, this.logicalHeight, false);
      console.info('[AEmarcos] Renderizador 3D C++/WebAssembly activo en la página.');
      if (this.pendingFrame) {
        const [scene, camera] = this.pendingFrame;
        this.pendingFrame = null;
        this.render(scene, camera);
      }
    } catch (error) {
      this.failed = error;
      console.error('[AEmarcos] No se pudo iniciar el renderizador C++:', error);
      this._activateFallback({ canvas: this.canvas, ...this._contextOptions });
      if (this.pendingFrame) {
        const [scene, camera] = this.pendingFrame;
        this.pendingFrame = null;
        this.render(scene, camera);
      }
    }
  }

  _activateFallback(options = {}) {
    try {
      this._fallback = new THREE.WebGLRenderer({
        canvas: this.canvas,
        context: this.gl || undefined,
        alpha: options.alpha === true,
        antialias: options.antialias !== false,
        powerPreference: options.powerPreference || 'high-performance'
      });
      this._fallback.setPixelRatio(this.pixelRatio || 1);
      this._fallback.setSize(this.logicalWidth || 1, this.logicalHeight || 1);
      console.warn('[AEmarcos] Se activó el renderizador de compatibilidad Three.js.');
    } catch (error) {
      console.error('[AEmarcos] Tampoco se pudo iniciar el renderizador de compatibilidad:', error);
    }
  }

  setPixelRatio(ratio) {
    this.pixelRatio = Math.max(0.25, Number(ratio) || 1);
    this.setSize(this.logicalWidth, this.logicalHeight, false);
    this._fallback?.setPixelRatio(this.pixelRatio);
  }

  getPixelRatio() { return this.pixelRatio; }

  setSize(width, height, updateStyle = true) {
    this.logicalWidth = Math.max(1, Number(width) || 1);
    this.logicalHeight = Math.max(1, Number(height) || 1);
    const pixelWidth = Math.max(1, Math.floor(this.logicalWidth * this.pixelRatio));
    const pixelHeight = Math.max(1, Math.floor(this.logicalHeight * this.pixelRatio));
    this.canvas.width = pixelWidth;
    this.canvas.height = pixelHeight;
    if (updateStyle && this.canvas.style) {
      this.canvas.style.width = `${this.logicalWidth}px`;
      this.canvas.style.height = `${this.logicalHeight}px`;
    }
    if (this.ready) this.wasm.renderer_resize(pixelWidth, pixelHeight);
    this._fallback?.setSize(this.logicalWidth, this.logicalHeight, updateStyle);
  }

  _uploadMesh(geometry) {
    const position = geometry?.attributes?.position;
    if (!position?.count) return null;
    const normalAttribute = geometry.attributes.normal;
    const uvAttribute = geometry.attributes.uv;
    const indexAttribute = geometry.index;
    const signature = [
      position.version || 0, position.count,
      normalAttribute?.version || 0, normalAttribute?.count || 0,
      uvAttribute?.version || 0, uvAttribute?.count || 0,
      indexAttribute?.version || 0, indexAttribute?.count || 0
    ].join(':');
    let cache = this.meshCache.get(geometry);
    if (cache?.signature === signature) return cache;

    const positions = typedAttribute(position, 3);
    const normals = normalAttribute ? typedAttribute(normalAttribute, 3) : new Float32Array(position.count * 3);
    if (!normalAttribute) {
      for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
    }
    const uvs = uvAttribute ? typedAttribute(uvAttribute, 2) : new Float32Array(position.count * 2);
    let indices;
    if (indexAttribute) indices = Uint32Array.from(indexAttribute.array);
    else {
      indices = new Uint32Array(position.count);
      for (let i = 0; i < indices.length; i++) indices[i] = i;
    }
    const wasm = this.wasm;
    const alloc = (array) => {
      const ptr = wasm.renderer_alloc(array.byteLength);
      if (!ptr) throw new Error('No hay memoria disponible para subir la geometría al renderer C++.');
      new array.constructor(wasm.memory.buffer, ptr, array.length).set(array);
      return ptr;
    };
    const p = alloc(positions), n = alloc(normals), uv = alloc(uvs), ix = alloc(indices);
    const id = cache?.id || this.freeMeshIds.pop() || this.nextMeshId++;
    const okay = wasm.renderer_upload_mesh(id, p, n, uv, ix, position.count, indices.length);
    wasm.renderer_reset_temp();
    if (!okay) throw new Error('El motor C++ rechazó una geometría 3D o alcanzó su límite de mallas.');
    if (!cache) {
      cache = { id, signature, indexCount: indices.length };
      geometry.addEventListener?.('dispose', () => {
        if (this.ready && this.wasm) this.wasm.renderer_delete_mesh(id);
        this.freeMeshIds.push(id);
        this.meshCache.delete(geometry);
      }, { once: true });
    } else {
      cache.signature = signature;
      cache.indexCount = indices.length;
    }
    this.meshCache.set(geometry, cache);
    return cache;
  }

  _uploadTexture(texture) {
    if (!texture?.image) return 0;
    let cache = this.textureCache.get(texture);
    const image = texture.image;
    const version = texture.version || 0;
    if (cache && cache.version === version) return cache.id;
    try {
      const gl = this.gl;
      const id = cache?.id || this.nextTextureId++;
      const glTexture = cache?.texture || gl.createTexture();
      gl.bindTexture(GL.TEXTURE_2D, glTexture);
      gl.pixelStorei(GL.UNPACK_FLIP_Y_WEBGL, texture.flipY ? 1 : 0);
      const internal = texture.colorSpace === THREE.SRGBColorSpace ? GL.SRGB8_ALPHA8 : GL.RGBA;
      if (image.data && Number.isFinite(image.width) && Number.isFinite(image.height)) {
        gl.texImage2D(GL.TEXTURE_2D, 0, internal, image.width, image.height, 0, GL.RGBA, GL.UNSIGNED_BYTE, image.data);
      } else {
        gl.texImage2D(GL.TEXTURE_2D, 0, internal, GL.RGBA, GL.UNSIGNED_BYTE, image);
      }
      const min = texture.minFilter === THREE.NearestFilter ? GL.NEAREST
        : texture.minFilter === THREE.LinearMipmapLinearFilter ? GL.LINEAR_MIPMAP_LINEAR : GL.LINEAR;
      const mag = texture.magFilter === THREE.NearestFilter ? GL.NEAREST : GL.LINEAR;
      const wrap = (value) => value === THREE.RepeatWrapping ? GL.REPEAT
        : value === THREE.MirroredRepeatWrapping ? GL.MIRRORED_REPEAT : GL.CLAMP_TO_EDGE;
      gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_MIN_FILTER, min);
      gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_MAG_FILTER, mag);
      gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_WRAP_S, wrap(texture.wrapS));
      gl.texParameteri(GL.TEXTURE_2D, GL.TEXTURE_WRAP_T, wrap(texture.wrapT));
      if (min === GL.LINEAR_MIPMAP_LINEAR) gl.generateMipmap(GL.TEXTURE_2D);
      this.textureObjects.set(id, glTexture);
      cache = { id, version, texture: glTexture };
      if (!this.textureCache.has(texture)) {
        texture.addEventListener?.('dispose', () => {
          const existing = this.textureCache.get(texture);
          if (!existing) return;
          this.gl?.deleteTexture(existing.texture);
          this.textureObjects.delete(existing.id);
          this.textureCache.delete(texture);
        }, { once: true });
      }
      this.textureCache.set(texture, cache);
      return id;
    } catch (error) {
      console.warn('[AEmarcos C++ Renderer] No se pudo subir una textura; se dibujará el color base.', error);
      return 0;
    }
  }

  _materialPacket(material) {
    if (!material || material.visible === false) return null;
    const color = material.color || { r: 1, g: 1, b: 1 };
    const opacity = Number.isFinite(material.opacity) ? material.opacity : 1;
    const textureId = material.map ? this._uploadTexture(material.map) : 0;
    let flags = 0;
    if (material.transparent || opacity < 0.999) flags |= 1;
    if (material.side === THREE.DoubleSide) flags |= 2;
    if (material.isMeshBasicMaterial || material.isMeshNormalMaterial || material.isLineBasicMaterial) flags |= 4;
    if (material.depthWrite !== false) flags |= 8;
    return { color: [color.r ?? 1, color.g ?? 1, color.b ?? 1], opacity, textureId, flags };
  }

  _drawObject(object, opaque, transparent) {
    const isLine = object.isLine === true;
    if ((!object.isMesh && !isLine) || !object.geometry || !object.material) return;
    const geometry = object.geometry;
    const gpu = this._uploadMesh(geometry);
    if (!gpu) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const groups = Array.isArray(object.material) && geometry.groups.length
      ? geometry.groups
      : [{ start: 0, count: gpu.indexCount, materialIndex: 0 }];
    for (const group of groups) {
      const material = materials[group.materialIndex || 0];
      const packet = this._materialPacket(material);
      if (!packet) continue;
      const count = Math.min(group.count ?? gpu.indexCount, gpu.indexCount - (group.start || 0));
      if (count <= 0) continue;
      const record = {
        meshId: gpu.id,
        model: object.matrixWorld.elements,
        start: group.start || 0,
        count,
        ...packet,
        renderOrder: object.renderOrder || 0,
        distance: object.getWorldPosition(vectorScratch).distanceToSquared(this.cameraWorldPosition),
        isLine,
        lineSegments: object.isLineSegments === true
      };
      (packet.flags & 1 ? transparent : opaque).push(record);
    }
  }

  render(scene, camera) {
    if (this.disposed) return;
    if (this.failed && this._fallback) { this._fallback.render(scene, camera); return; }
    if (!this.ready) { this.pendingFrame = [scene, camera]; return; }
    if (!scene || !camera) return;
    try {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      this.cameraWorldPosition = camera.getWorldPosition(vectorScratch).clone();
      matrixScratch.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const background = sceneColor(scene.background, [0.62, 0.73, 0.83]);
      const fog = scene.fog;
      const fogColor = fog?.color ? [fog.color.r, fog.color.g, fog.color.b] : background;
      const fogNear = Number.isFinite(fog?.near) ? fog.near : 1e8;
      const fogFar = Number.isFinite(fog?.far) ? fog.far : 1e8 + 1;
      const wasm = this.wasm;
      const allocArray = (values) => {
        const ptr = wasm.renderer_alloc(values.byteLength);
        if (!ptr) throw new Error('Memoria WASM insuficiente para la cámara.');
        new Float32Array(wasm.memory.buffer, ptr, values.length).set(values);
        return ptr;
      };
      const vp = allocArray(matrixScratch.elements);
      const cam = allocArray(this.cameraWorldPosition.toArray());
      const bg = allocArray(background);
      const fogPtr = allocArray(fogColor);
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      wasm.renderer_begin_frame(vp, cam, bg, fogPtr, fogNear, fogFar);
      wasm.renderer_reset_temp();

      const opaque = [], transparent = [];
      const visit = (object, parentVisible = true) => {
        if (!parentVisible || object.visible === false) return;
        if (object.isMesh) this._drawObject(object, opaque, transparent);
        for (const child of object.children || []) visit(child, true);
      };
      visit(scene, true);
      opaque.sort((a, b) => a.renderOrder - b.renderOrder);
      transparent.sort((a, b) => a.renderOrder - b.renderOrder || b.distance - a.distance);
      let calls = 0, triangles = 0;
      const draw = (packet) => {
        const ptr = wasm.renderer_alloc(16 * 4);
        if (!ptr) throw new Error('Memoria WASM insuficiente para una matriz de objeto.');
        new Float32Array(wasm.memory.buffer, ptr, 16).set(packet.model);
        const [r, g, b] = packet.color;
        if (packet.isLine) {
          wasm.renderer_draw_lines(packet.meshId, ptr, r, g, b, packet.opacity, packet.flags,
            packet.start, packet.count, packet.lineSegments ? 1 : 0);
        } else {
          wasm.renderer_draw_mesh(packet.meshId, ptr, r, g, b, packet.opacity, packet.textureId,
            packet.flags, packet.start, packet.count);
        }
        wasm.renderer_reset_temp();
        calls++;
        triangles += Math.floor(packet.count / 3);
      };
      for (const packet of opaque) draw(packet);
      for (const packet of transparent) draw(packet);
      wasm.renderer_end_frame();
      this.info.render.calls = calls;
      this.info.render.triangles = triangles;
    } catch (error) {
      console.error('[AEmarcos C++ Renderer] Error al dibujar frame:', error);
      // Fail over once, rather than leaving the game canvas permanently black.
      this.failed = error;
      this._activateFallback({ canvas: this.canvas, ...this._contextOptions });
      this._fallback?.render(scene, camera);
    }
  }

  dispose() {
    this.disposed = true;
    this._fallback?.dispose();
    for (const texture of this.textureObjects.values()) this.gl?.deleteTexture(texture);
    this.textureObjects.clear();
    this.glObjects.clear();
  }
}
