/*
 * MobileStudio SceneRenderer -> WebGL 1 port for AEmarcos 2014.
 * The lit, sky, shadow and surface shader sources in this file are extracted
 * from the uploaded MobileStudio APK (classes8.dex).  Android GLES calls and
 * Activity/SurfaceView ownership are replaced by the browser WebGL context.
 *
 * This is a rendering-layer port.  AEmarcos still supplies its scene objects,
 * camera transforms and gameplay/physics state through the adapter below.
 */
import { APK_SCENE_FRAGMENT, APK_SCENE_VERTEX, APK_SKY_FRAGMENT, APK_SKY_VERTEX,
  APK_DEPTH_FRAGMENT, APK_DEPTH_VERTEX, APK_SURFACE_FRAGMENT } from './shaders.js';

const VERSION = 'MobileStudio SceneRenderer Web Port 1.0.0';
const MATERIALS = new Set([
  'wood','woodplanks','brick','grass','leafygrass','fabric','foil','metal',
  'diamondplate','rock','slate','sandstone','concrete','asphalt','granite','marble',
  'salt','mud','snow','ice','glacier','basalt','cobblestone','pebble','crackedlava',
  'corrodedmetal','glass','limestone','pavement','rubber','ceramictiles','clayrooftiles',
  'roofshingles','ground','sand'
]);

const TEXTURE_VERTEX = `
precision highp float;
uniform mat4 uVP;
uniform mat4 uModel;
uniform mat3 uNrm;
attribute vec3 aPos;
attribute vec3 aNrm;
attribute vec2 aUv;
varying vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uVP * uModel * vec4(aPos, 1.0);
}`;
const LINE_VERTEX = `
precision highp float;
uniform mat4 uVP;
uniform mat4 uModel;
attribute vec3 aPos;
void main() { gl_Position = uVP * uModel * vec4(aPos, 1.0); }`;
const LINE_FRAGMENT = `
precision mediump float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }`;
function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'sin detalles';
    gl.deleteShader(shader);
    throw new Error(`${label}: ${log}`);
  }
  return shader;
}
function linkProgram(gl, vsSource, fsSource, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource, `${label} vertex`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource, `${label} fragment`);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'sin detalles';
    gl.deleteProgram(program);
    throw new Error(`${label}: ${log}`);
  }
  return program;
}
function locations(gl, program, attributes, uniforms) {
  const out = { a: {}, u: {} };
  for (const name of attributes) out.a[name] = gl.getAttribLocation(program, name);
  for (const name of uniforms) out.u[name] = gl.getUniformLocation(program, name);
  return out;
}
function vec3(value, fallback = [0, 0, 0]) {
  if (!value) return fallback;
  if (Array.isArray(value)) return value.slice(0, 3).map(Number);
  if ('r' in value) return [value.r, value.g, value.b];
  if ('x' in value) return [value.x, value.y, value.z];
  return fallback;
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function inverse4(a) {
  const out = new Float32Array(16);
  const a00=a[0],a01=a[1],a02=a[2],a03=a[3],a10=a[4],a11=a[5],a12=a[6],a13=a[7],a20=a[8],a21=a[9],a22=a[10],a23=a[11],a30=a[12],a31=a[13],a32=a[14],a33=a[15];
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12;
  const b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let det=b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if (!det) return identity4();
  det=1/det;
  out[0]=(a11*b11-a12*b10+a13*b09)*det; out[1]=(a02*b10-a01*b11-a03*b09)*det; out[2]=(a31*b05-a32*b04+a33*b03)*det; out[3]=(a22*b04-a21*b05-a23*b03)*det;
  out[4]=(a12*b08-a10*b11-a13*b07)*det; out[5]=(a00*b11-a02*b08+a03*b07)*det; out[6]=(a32*b02-a30*b05-a33*b01)*det; out[7]=(a20*b05-a22*b02+a23*b01)*det;
  out[8]=(a10*b10-a11*b08+a13*b06)*det; out[9]=(a01*b08-a00*b10-a03*b06)*det; out[10]=(a30*b04-a31*b02+a33*b00)*det; out[11]=(a21*b02-a20*b04-a23*b00)*det;
  out[12]=(a11*b07-a10*b09-a12*b06)*det; out[13]=(a00*b09-a01*b07+a02*b06)*det; out[14]=(a31*b01-a30*b03-a32*b00)*det; out[15]=(a20*b03-a21*b01+a22*b00)*det;
  return out;
}
function identity4() { return new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]); }
function lookAt(eye, target, up) {
  const z=normalize([eye[0]-target[0],eye[1]-target[1],eye[2]-target[2]]);
  let x=normalize([up[1]*z[2]-up[2]*z[1],up[2]*z[0]-up[0]*z[2],up[0]*z[1]-up[1]*z[0]]);
  if (Math.hypot(...x) < 1e-5) x=[1,0,0];
  const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]),-(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]),-(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]),1]);
}
function ortho(left,right,bottom,top,near,far) {
  const w=1/(right-left),h=1/(top-bottom),p=1/(far-near);
  return new Float32Array([2*w,0,0,0,0,2*h,0,0,0,0,-2*p,0,-(right+left)*w,-(top+bottom)*h,-(far+near)*p,1]);
}
function normalMatrix3(m) {
  const a=m[0],b=m[4],c=m[8],d=m[1],e=m[5],f=m[9],g=m[2],h=m[6],i=m[10];
  const A=e*i-f*h,B=f*g-d*i,C=d*h-e*g,det=a*A+b*B+c*C;
  if (!det) return new Float32Array([1,0,0,0,1,0,0,0,1]);
  const q=1/det;
  // inverse-transpose of the upper-left 3x3, column-major.
  return new Float32Array([A*q,(c*h-b*i)*q,(b*f-c*e)*q,B*q,(a*i-c*g)*q,(c*d-a*f)*q,C*q,(b*g-a*h)*q,(a*e-b*d)*q]);
}
function colorArray(color, fallback=[0.75,0.75,0.72]) { return vec3(color, fallback).map((v)=>clamp(Number(v)||0,0,1)); }
function getBackground(scene) {
  const c=scene?.background;
  if (c && 'r' in c) return colorArray(c);
  if (typeof c==='string' && /^#?[0-9a-f]{6}$/i.test(c)) {
    const h=c.replace('#',''); return [0,2,4].map((i)=>parseInt(h.slice(i,i+2),16)/255);
  }
  return [0.62,0.73,0.83];
}
function materialName(object, material) {
  const raw=object?.userData?.apkMaterial || object?.userData?.block?.material || object?.userData?.block?.Material || material?.userData?.apkMaterial || material?.name || '';
  const key=String(raw).toLowerCase().replace(/[^a-z]/g,'');
  return MATERIALS.has(key) ? key : '';
}
function glColor(gl, loc, color, alpha=1) { if (loc) gl.uniform4f(loc,color[0],color[1],color[2],alpha); }

export class ApkSceneRenderer {
  constructor({ canvas, THREE = null, antialias = false, powerPreference = 'high-performance', shadowSize = 512 } = {}) {
    if (!canvas) throw new Error('ApkSceneRenderer necesita un canvas.');
    this.canvas=canvas; this.THREE=THREE; this.pixelRatio=1; this.width=1; this.height=1;
    this.gl=canvas.getContext('webgl',{alpha:false,antialias,depth:true,stencil:false,preserveDrawingBuffer:false,powerPreference});
    if (!this.gl) throw new Error('WebGL 1 no está disponible en este navegador.');
    const gl=this.gl;
    this.program=linkProgram(gl, APK_SCENE_VERTEX, '#define ADVANCED 1\n'+APK_SCENE_FRAGMENT, 'MobileStudio SceneRenderer');
    this.texturedProgram=linkProgram(gl, '#define TEXTURED 1\n'+APK_SCENE_VERTEX, '#define ADVANCED 1\n#define TEXTURED 1\n'+APK_SCENE_FRAGMENT, 'MobileStudio MaterialRenderer');
    this.skyProgram=linkProgram(gl,APK_SKY_VERTEX,APK_SKY_FRAGMENT,'MobileStudio SkyRenderer');
    this.depthProgram=linkProgram(gl,APK_DEPTH_VERTEX,APK_DEPTH_FRAGMENT,'MobileStudio ShadowRenderer');
    this.surfaceProgram=linkProgram(gl,TEXTURE_VERTEX,'#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n'+APK_SURFACE_FRAGMENT,'MobileStudio SurfaceGuiRenderer');
    this.lineProgram=linkProgram(gl,LINE_VERTEX,LINE_FRAGMENT,'MobileStudio AdornmentRenderer');
    const common=['aPos','aNrm'];
    const sceneUniforms=['uVP','uModel','uNrm','uShadowVP','uColor','uLight','uCam','uEmissive','uGrid','uSize','uHorizon','uZenith','uSun','uAmbient','uFogColor','uFog','uMat','uSurfA','uSurfB','uShadow','uShadowOn','uShadowTexel','uExposure','uTime','uTruss','uSurfTex','uHasSurfTex'];
    this.sceneLoc=locations(gl,this.program,common,sceneUniforms);
    this.texturedLoc=locations(gl,this.texturedProgram,[...common,'aTan','aBit'],[...sceneUniforms,'uMatTex','uMatNrm','uTexScale','uHasNrm']);
    this.skyLoc=locations(gl,this.skyProgram,['aPos'],['uInvVP','uCam','uSunDir','uZenith','uHorizon','uSunColor','uTime','uDay']);
    this.depthLoc=locations(gl,this.depthProgram,['aPos'],['uVP','uModel']);
    this.surfaceLoc=locations(gl,this.surfaceProgram,['aPos','aNrm','aUv'],['uVP','uModel','uNrm','uTex','uTint','uNormal','uLight','uSun','uAmbient']);
    this.lineLoc=locations(gl,this.lineProgram,['aPos'],['uVP','uModel','uColor']);
    this.geometryCache=new WeakMap(); this.imageTextures=new WeakMap(); this.urlTextures=new Map();
    this.surfaceTexture=this._loadUrlTexture('/apk-engine/materials/surfaces.png',true);
    this.whiteTexture=this._solidTexture([255,255,255,255]);
    this.normalTexture=this._solidTexture([128,128,255,255]);
    this.quadBuffer=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,this.quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    this.shadowMap={enabled:true,type:null,size:shadowSize};
    this.toneMapping=0; this.toneMappingExposure=1; this.outputColorSpace=null;
    this._createShadowTarget(shadowSize);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    this.setSize(canvas.clientWidth||canvas.width||1,canvas.clientHeight||canvas.height||1);
  }
  setPixelRatio(ratio) { this.pixelRatio=clamp(Number(ratio)||1,0.25,2); this.setSize(this.width,this.height); }
  setSize(width,height,updateStyle=true) {
    this.width=Math.max(1,Math.floor(width)); this.height=Math.max(1,Math.floor(height));
    const w=Math.max(1,Math.floor(this.width*this.pixelRatio)),h=Math.max(1,Math.floor(this.height*this.pixelRatio));
    if(this.canvas.width!==w)this.canvas.width=w; if(this.canvas.height!==h)this.canvas.height=h;
    if(updateStyle!==false && this.canvas.style){this.canvas.style.width=`${this.width}px`;this.canvas.style.height=`${this.height}px`;}
    this.gl.viewport(0,0,w,h);
  }
  _createShadowTarget(size) {
    const gl=this.gl; this.shadowSize=size;
    const texture=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    const depth=gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER,depth); gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
    const fb=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,fb); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    this.shadowReady=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.bindRenderbuffer(gl.RENDERBUFFER,null); this.shadowFramebuffer=fb; this.shadowTexture=texture; this.shadowDepth=depth;
  }
  _solidTexture(rgba) {
    const gl=this.gl,t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(rgba));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST); return t;
  }
  _loadUrlTexture(url,repeat=false) {
    if(this.urlTextures.has(url))return this.urlTextures.get(url);
    const gl=this.gl,texture=gl.createTexture(); this.urlTextures.set(url,texture);
    gl.bindTexture(gl.TEXTURE_2D,texture); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([128,128,128,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    const image=new Image(); image.onload=()=>{try{gl.bindTexture(gl.TEXTURE_2D,texture);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);const pot=(image.width&(image.width-1))===0&&(image.height&(image.height-1))===0;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,repeat&&pot?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,repeat&&pot?gl.REPEAT:gl.CLAMP_TO_EDGE);if(pot)gl.generateMipmap(gl.TEXTURE_2D);}catch(e){console.warn('[APK Engine] texture upload failed',url,e);}}; image.onerror=()=>console.warn('[APK Engine] no se pudo cargar',url); image.src=url;
    return texture;
  }
  _textureFromThree(texture) {
    if(!texture?.image)return this.whiteTexture;
    let cached=this.imageTextures.get(texture); if(cached)return cached;
    const gl=this.gl,tex=gl.createTexture(); this.imageTextures.set(texture,tex);
    const img=texture.image;
    try{gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}catch(e){console.warn('[APK Engine] texture object no compatible',e);return this.whiteTexture;}
    return tex;
  }
  _materialMaps(name) {
    if(!name)return null;
    return {color:this._loadUrlTexture(`/apk-engine/materials/modern/${name}_c.jpg`,true),normal:this._loadUrlTexture(`/apk-engine/materials/modern/${name}_n.jpg`,true)};
  }
  _geometry(geometry) {
    let entry=this.geometryCache.get(geometry);
    const p=geometry?.attributes?.position, n=geometry?.attributes?.normal, uv=geometry?.attributes?.uv, idx=geometry?.index;
    if(!p)return null;
    const signature=[p.version||0,n?.version||0,uv?.version||0,idx?.version||0,p.count,n?.count||0,uv?.count||0,idx?.count||0].join(':');
    if(entry?.signature===signature)return entry;
    const gl=this.gl;
    const positions=new Float32Array(p.array);
    const normals=new Float32Array(p.count*3);
    if(n?.array)normals.set(n.array.subarray(0,Math.min(n.array.length,normals.length)));
    else for(let i=1;i<normals.length;i+=3)normals[i]=1;
    const uvs=new Float32Array(p.count*2); if(uv?.array)uvs.set(uv.array.subarray(0,uvs.length));
    const tangents=new Float32Array(p.count*3),bitangents=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const nx=normals[i*3],ny=normals[i*3+1],nz=normals[i*3+2];
      let tx,ty,tz;if(Math.abs(ny)>0.9){tx=1;ty=0;tz=0;}else{tx=0;ty=1;tz=0;}
      const tl=Math.hypot(tx,ty,tz)||1;tx/=tl;ty/=tl;tz/=tl;
      const bx=ny*tz-nz*ty,by=nz*tx-nx*tz,bz=nx*ty-ny*tx;
      tangents.set([tx,ty,tz],i*3);bitangents.set([bx,by,bz],i*3);
    }
    const makeBuffer=(target,data)=>{const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b;};
    entry={signature,count:p.count,position:makeBuffer(gl.ARRAY_BUFFER,positions),normal:makeBuffer(gl.ARRAY_BUFFER,normals),uv:makeBuffer(gl.ARRAY_BUFFER,uvs),tangent:makeBuffer(gl.ARRAY_BUFFER,tangents),bitangent:makeBuffer(gl.ARRAY_BUFFER,bitangents),index:null,indexType:null,indexCount:0,groups:geometry.groups||[],mode:geometry.isLineSegments?gl.LINES:geometry.isLine?gl.LINE_STRIP:gl.TRIANGLES};
    if(idx?.array?.length){
      let data=idx.array;
      if(data instanceof Uint32Array&&!this.uint32Ext){
        const expandedPos=new Float32Array(data.length*3),expandedNorm=new Float32Array(data.length*3),expandedUv=new Float32Array(data.length*2),expandedTan=new Float32Array(data.length*3),expandedBit=new Float32Array(data.length*3);
        for(let i=0;i<data.length;i++){const j=data[i];expandedPos.set(positions.subarray(j*3,j*3+3),i*3);expandedNorm.set(normals.subarray(j*3,j*3+3),i*3);expandedUv.set(uvs.subarray(j*2,j*2+2),i*2);expandedTan.set(tangents.subarray(j*3,j*3+3),i*3);expandedBit.set(bitangents.subarray(j*3,j*3+3),i*3);}
        for(const b of [entry.position,entry.normal,entry.uv,entry.tangent,entry.bitangent])gl.deleteBuffer(b);
        entry.position=makeBuffer(gl.ARRAY_BUFFER,expandedPos);entry.normal=makeBuffer(gl.ARRAY_BUFFER,expandedNorm);entry.uv=makeBuffer(gl.ARRAY_BUFFER,expandedUv);entry.tangent=makeBuffer(gl.ARRAY_BUFFER,expandedTan);entry.bitangent=makeBuffer(gl.ARRAY_BUFFER,expandedBit);entry.count=data.length;entry.indexCount=0;entry.groups=[];
      }else{entry.index=makeBuffer(gl.ELEMENT_ARRAY_BUFFER,data);entry.indexCount=data.length;entry.indexType=data instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT;}
    }
    this.geometryCache.set(geometry,entry);return entry;
  }
  _bindAttrib(buffer,location,size) { if(location<0||!buffer)return;const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,0,0); }
  _lights(scene) {
    let ambient=0.42,light=[-0.35,0.86,-0.35],sun=[1.0,0.94,0.82];
    const visit=(o)=>{if(o.isHemisphereLight){ambient=clamp(0.25+o.intensity*0.28,0.25,1.1);}else if(o.isDirectionalLight){const p=o.position||{x:-40,y:80,z:-30},t=o.target?.position||{x:0,y:0,z:0};light=normalize([p.x-t.x,p.y-t.y,p.z-t.z]);const c=colorArray(o.color,[1,1,1]);sun=c.map(v=>v*(o.intensity||1));}};
    scene?.traverse?.(visit);
    return {ambient,light,sun};
  }
  _cameraPosition(camera) {
    const e=camera?.matrixWorld?.elements;
    if(e)return [e[12],e[13],e[14]];
    return [camera?.position?.x||0,camera?.position?.y||0,camera?.position?.z||0];
  }
  _background(scene) { return getBackground(scene); }
  _buildShadowVP(camera,lightDir) {
    const camPos=this._cameraPosition(camera);
    const m=camera?.matrixWorld?.elements;
    const forward=m?[-m[8],-m[9],-m[10]]:[0,0,-1];
    const center=[camPos[0]+forward[0]*24,camPos[1]+forward[1]*24,camPos[2]+forward[2]*24];
    const eye=[center[0]+lightDir[0]*110,center[1]+lightDir[1]*110,center[2]+lightDir[2]*110];
    const up=Math.abs(lightDir[1])>0.96?[0,0,1]:[0,1,0];
    return mul4(ortho(-90,90,-90,90,1,260),lookAt(eye,center,up));
  }
  _drawSky(scene,camera,vp,camPos,light) {
    const gl=this.gl,l=this.skyLoc,bg=this._background(scene),zenith=[Math.min(1,bg[0]*0.62+0.08),Math.min(1,bg[1]*0.68+0.10),Math.min(1,bg[2]*0.74+0.12)];
    gl.useProgram(this.skyProgram);this._bindAttrib(this.quadBuffer,l.a.aPos,2);
    gl.uniformMatrix4fv(l.u.uInvVP,false,inverse4(vp));gl.uniform3fv(l.u.uCam,new Float32Array(camPos));gl.uniform3fv(l.u.uSunDir,new Float32Array(light.light));gl.uniform3fv(l.u.uZenith,new Float32Array(zenith));gl.uniform3fv(l.u.uHorizon,new Float32Array(bg));gl.uniform3fv(l.u.uSunColor,new Float32Array(light.sun));gl.uniform1f(l.u.uTime,performance.now()*0.001);gl.uniform1f(l.u.uDay,1.0);
    gl.depthMask(false);gl.disable(gl.BLEND);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.depthMask(true);
  }
  _collect(scene) {
    const opaque=[],transparent=[],lines=[];
    scene?.traverse?.((o)=>{
      if(!o?.visible||!o.geometry||!o.material)return;
      if(o.isLine||o.isLineSegments){lines.push(o);return;}
      if(!o.isMesh)return;
      const mats=Array.isArray(o.material)?o.material:[o.material];
      const isTransparent=mats.some(m=>m?.transparent||m?.opacity<0.999);
      (isTransparent?transparent:opaque).push(o);
    });
    return {opaque,transparent,lines};
  }
  _drawShadow(opaque,lightVP) {
    if(!this.shadowReady||!this.shadowMap.enabled)return false;
    const gl=this.gl,l=this.depthLoc;
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFramebuffer);gl.viewport(0,0,this.shadowSize,this.shadowSize);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(this.depthProgram);
    gl.uniformMatrix4fv(l.u.uVP,false,lightVP);
    for(const o of opaque){const g=this._geometry(o.geometry);if(!g)continue;gl.uniformMatrix4fv(l.u.uModel,false,o.matrixWorld.elements);this._bindAttrib(g.position,l.a.aPos,3);if(g.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.index);gl.drawElements(gl.TRIANGLES,g.indexCount,g.indexType,0);}else gl.drawArrays(gl.TRIANGLES,0,g.count);}
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);return true;
  }
  _sceneUniforms(program,loc,vp,shadowVP,camPos,light,scene,time,shadowOn) {
    const gl=this.gl,u=loc.u,bg=this._background(scene),fog=scene?.fog;
    gl.uniformMatrix4fv(u.uVP,false,vp);gl.uniformMatrix4fv(u.uShadowVP,false,shadowVP);gl.uniform3fv(u.uLight,new Float32Array(light.light));gl.uniform3fv(u.uCam,new Float32Array(camPos));gl.uniform3fv(u.uSun,new Float32Array(light.sun));gl.uniform1f(u.uAmbient,light.ambient);
    gl.uniform3fv(u.uHorizon,new Float32Array(bg));gl.uniform3fv(u.uZenith,new Float32Array([bg[0]*0.62+0.08,bg[1]*0.68+0.1,bg[2]*0.74+0.12]));
    gl.uniform3fv(u.uFogColor,new Float32Array(colorArray(fog?.color,bg)));
    if(fog?.isFogExp2)gl.uniform3f(u.uFog,fog.density||0.001,1,2);else if(fog)gl.uniform3f(u.uFog,Number(fog.near)||80,Number(fog.far)||220,1);else gl.uniform3f(u.uFog,0,0,0);
    gl.uniform1f(u.uExposure,1.0);gl.uniform1f(u.uTime,time);gl.uniform1f(u.uShadowOn,shadowOn?1:0);gl.uniform2f(u.uShadowTexel,1/this.shadowSize,1/this.shadowSize);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture||this.whiteTexture);gl.uniform1i(u.uShadow,0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.surfaceTexture||this.whiteTexture);gl.uniform1i(u.uSurfTex,1);gl.uniform1f(u.uHasSurfTex,1);
  }
  _drawMesh(object,material,entry,program,loc,vp,shadowVP,camPos,light,scene,time,shadowOn,group) {
    const gl=this.gl,u=loc.u,a=loc.a,g=entry;
    const useMat=program===this.texturedProgram;
    gl.useProgram(program);this._sceneUniforms(program,loc,vp,shadowVP,camPos,light,scene,time,shadowOn);
    gl.uniformMatrix4fv(u.uModel,false,object.matrixWorld.elements);gl.uniformMatrix3fv(u.uNrm,false,normalMatrix3(object.matrixWorld.elements));
    const c=colorArray(material?.color,[0.72,0.72,0.7]);const opacity=clamp(Number(material?.opacity??1),0,1);glColor(gl,u.uColor,c,opacity);
    const block=object.userData?.block||{};const isBase=block.type==='base'||object.userData?.isStudioBase;
    gl.uniform1f(u.uEmissive,material?.emissiveIntensity>0.05?1:0);gl.uniform1f(u.uGrid,0);gl.uniform3f(u.uSize,1,1,1);gl.uniform1f(u.uTruss,object.userData?.isTruss?1:0);
    const name=materialName(object,material);const materialId=name?1:1;gl.uniform4f(u.uMat,materialId,0.18,1.0,0.08);
    gl.uniform3f(u.uSurfA,0,isBase?3:0,0);gl.uniform3f(u.uSurfB,0,0,0);
    this._bindAttrib(g.position,a.aPos,3);this._bindAttrib(g.normal,a.aNrm,3);
    if(useMat){this._bindAttrib(g.tangent,a.aTan,3);this._bindAttrib(g.bitangent,a.aBit,3);const maps=this._materialMaps(name);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,maps?.color||this.whiteTexture);gl.uniform1i(u.uMatTex,2);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,maps?.normal||this.normalTexture);gl.uniform1i(u.uMatNrm,3);gl.uniform1f(u.uTexScale,0.5);gl.uniform1f(u.uHasNrm,maps?.normal?1:0);}
    const start=group?.start||0,count=group?.count??(g.index?g.indexCount:g.count);
    if(g.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.index);gl.drawElements(gl.TRIANGLES,count,g.indexType,start*(g.indexType===gl.UNSIGNED_INT?4:2));}
    else gl.drawArrays(gl.TRIANGLES,start,count);
  }
  _drawSurface(object,material,entry,vp,camPos,light,group=null) {
    const gl=this.gl,l=this.surfaceLoc,u=l.u,g=entry;
    gl.useProgram(this.surfaceProgram);gl.uniformMatrix4fv(u.uVP,false,vp);gl.uniformMatrix4fv(u.uModel,false,object.matrixWorld.elements);gl.uniformMatrix3fv(u.uNrm,false,normalMatrix3(object.matrixWorld.elements));
    const c=colorArray(material?.color,[1,1,1]);gl.uniform4f(u.uTint,c[0],c[1],c[2],clamp(Number(material?.opacity??1),0,1));gl.uniform3fv(u.uNormal,new Float32Array([0,1,0]));gl.uniform3fv(u.uLight,new Float32Array(light.light));gl.uniform3fv(u.uSun,new Float32Array(light.sun));gl.uniform1f(u.uAmbient,light.ambient);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this._textureFromThree(material.map));gl.uniform1i(u.uTex,0);this._bindAttrib(g.position,l.a.aPos,3);this._bindAttrib(g.normal,l.a.aNrm,3);this._bindAttrib(g.uv,l.a.aUv,2);
    const start=group?.start||0,count=group?.count??(g.index?g.indexCount:g.count);if(g.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.index);gl.drawElements(gl.TRIANGLES,count,g.indexType,start*(g.indexType===gl.UNSIGNED_INT?4:2));}else gl.drawArrays(gl.TRIANGLES,start,count);
  }
  _drawLines(lines,vp) {
    const gl=this.gl,l=this.lineLoc;gl.useProgram(this.lineProgram);gl.uniformMatrix4fv(l.u.uVP,false,vp);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    for(const o of lines){const g=this._geometry(o.geometry);if(!g)continue;const c=colorArray(o.material?.color,[0.4,0.45,0.5]);gl.uniformMatrix4fv(l.u.uModel,false,o.matrixWorld.elements);gl.uniform4f(l.u.uColor,c[0],c[1],c[2],clamp(Number(o.material?.opacity??1),0,1));this._bindAttrib(g.position,l.a.aPos,3);if(g.index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,g.index);gl.drawElements(o.isLineSegments?gl.LINES:gl.LINE_STRIP,g.indexCount,g.indexType,0);}else gl.drawArrays(o.isLineSegments?gl.LINES:gl.LINE_STRIP,0,g.count);}gl.disable(gl.BLEND);
  }
  render(scene,camera) {
    if(!scene||!camera)return;
    const gl=this.gl;scene.updateMatrixWorld?.(true);camera.updateMatrixWorld?.(true);
    const proj=camera.projectionMatrix?.elements||identity4(),view=camera.matrixWorldInverse?.elements||identity4(),vp=mul4(proj,view),camPos=this._cameraPosition(camera),light=this._lights(scene),time=performance.now()*0.001;
    const {opaque,transparent,lines}=this._collect(scene);const shadowVP=this._buildShadowVP(camera,light.light);
    const shadowOn=this._drawShadow(opaque,shadowVP);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0.2,0.25,0.3,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    this._drawSky(scene,camera,vp,camPos,light);
    gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);
    for(const o of opaque){const g=this._geometry(o.geometry);if(!g)continue;const mats=Array.isArray(o.material)?o.material:[o.material];if(g.groups?.length){for(const group of g.groups){const m=mats[group.materialIndex||0]||mats[0];if(m?.map){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);this._drawSurface(o,m,g,vp,camPos,light,group);gl.disable(gl.BLEND);}else{const textured=Boolean(materialName(o,m));this._drawMesh(o,m,g,textured?this.texturedProgram:this.program,textured?this.texturedLoc:this.sceneLoc,vp,shadowVP,camPos,light,scene,time,shadowOn,group);}}}else{const m=mats[0];if(m?.map){gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);this._drawSurface(o,m,g,vp,camPos,light);gl.disable(gl.BLEND);}else{const textured=Boolean(materialName(o,m));this._drawMesh(o,m,g,textured?this.texturedProgram:this.program,textured?this.texturedLoc:this.sceneLoc,vp,shadowVP,camPos,light,scene,time,shadowOn,null);}}}
    transparent.sort((a,b)=>{const pa=a.position||{x:0,y:0,z:0},pb=b.position||{x:0,y:0,z:0};return Math.hypot(pb.x-camPos[0],pb.y-camPos[1],pb.z-camPos[2])-Math.hypot(pa.x-camPos[0],pa.y-camPos[1],pa.z-camPos[2]);});
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    for(const o of transparent){const g=this._geometry(o.geometry);if(!g)continue;const mats=Array.isArray(o.material)?o.material:[o.material];const m=mats[0];if(m?.map)this._drawSurface(o,m,g,vp,camPos,light);else this._drawMesh(o,m,g,this.program,this.sceneLoc,vp,shadowVP,camPos,light,scene,time,shadowOn,null);}
    gl.depthMask(true);gl.disable(gl.BLEND);this._drawLines(lines,vp);
  }
  dispose() {
    const gl=this.gl;for(const p of [this.program,this.texturedProgram,this.skyProgram,this.depthProgram,this.surfaceProgram,this.lineProgram])gl.deleteProgram(p);
    for(const t of [this.surfaceTexture,this.whiteTexture,this.normalTexture,this.shadowTexture])if(t)gl.deleteTexture(t);
    if(this.shadowFramebuffer)gl.deleteFramebuffer(this.shadowFramebuffer);if(this.shadowDepth)gl.deleteRenderbuffer(this.shadowDepth);if(this.quadBuffer)gl.deleteBuffer(this.quadBuffer);
  }
}

export const APK_ENGINE_VERSION = VERSION;
export const APK_ENGINE_CAPABILITIES = Object.freeze({
  source: 'MobileStudio Android APK / render.SceneRenderer',
  backend: 'WebGL 1 / GLES 2 shader port',
  shaders: ['advanced-lit', 'material-textures', 'procedural-materials', 'surface-types', 'skybox', 'encoded-shadow-map', 'surface-gui', 'adornments'],
  assets: ['modern material color maps', 'modern material normal maps', 'Roblox surface atlas'],
  adapter: 'Three.js scene graph and geometry -> MobileStudio SceneRenderer Web port'
});
