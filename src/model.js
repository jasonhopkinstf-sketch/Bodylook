// Loads the packed body model (public/model/body.json + body.bin) into skinned three.js meshes.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const LAYER_INFO = {
  skin: { label: 'Skin', roughness: 0.75, clearcoat: 0 },
  muscles: { label: 'Muscles', roughness: 0.5, clearcoat: 0.25 },
  skeleton: { label: 'Skeleton', roughness: 0.6, clearcoat: 0.1 },
  organs: { label: 'Organs', roughness: 0.4, clearcoat: 0.5 },
  heart: { label: 'Heart', roughness: 0.4, clearcoat: 0.5 },
  lungs: { label: 'Lungs', roughness: 0.6, clearcoat: 0.2 },
  vessels: { label: 'Blood vessels', roughness: 0.35, clearcoat: 0.6 },
  brain: { label: 'Brain', roughness: 0.55, clearcoat: 0.3 },
};

// Shared uniforms that drive the heartbeat and breathing in the vertex shader, and the see-through look.
export const animUniforms = {
  uBeatA: { value: 0 }, uBeatV: { value: 0 }, uBreath: { value: 0 },
  uHeartBase: { value: new THREE.Vector3() }, uHeartApex: { value: new THREE.Vector3() },
  uLungR: { value: new THREE.Vector3() }, uLungL: { value: new THREE.Vector3() },
  uDiaTop: { value: 1.2 }, uDiaBottom: { value: 1.0 },
  uSel: { value: -1 }, uTime: { value: 0 },
};

const VERTEX_ANIM = /* glsl */ `
  if (animFlag > 0.5 && animFlag < 1.5) {
    vec3 ax = normalize(uHeartApex - uHeartBase);
    float along = dot(transformed - uHeartBase, ax);
    vec3 onAxis = uHeartBase + ax * along;
    float vent = smoothstep(-0.006, 0.018, along);
    float k = mix(uBeatA * 0.12, uBeatV * 0.16, vent);
    transformed = mix(transformed, onAxis, k);
    transformed -= ax * uBeatV * 0.01 * vent;
  } else if (animFlag > 1.5 && animFlag < 3.5) {
    vec3 c = animFlag < 2.5 ? uLungR : uLungL;
    vec3 d = transformed - c;
    float low = smoothstep(0.04, -0.08, d.y);
    transformed = c + d * (1.0 + uBreath * 0.05) + vec3(0.0, -uBreath * 0.022 * low, uBreath * 0.006);
  } else if (animFlag > 3.5 && animFlag < 4.5) {
    float h = clamp((transformed.y - uDiaBottom) / max(uDiaTop - uDiaBottom, 0.01), 0.0, 1.0);
    transformed.y -= uBreath * 0.024 * h;
  } else if (animFlag > 4.5) {
    float band = smoothstep(1.0, 1.14, transformed.y) * (1.0 - smoothstep(1.33, 1.41, transformed.y));
    float front = smoothstep(0.0, 0.2, transformed.z);
    transformed += vec3(transformed.x * 0.05, 0.004, 0.012) * uBreath * band * (0.4 + front);
  }
`;

export function makeMaterial(layer, colour) {
  const info = LAYER_INFO[layer] ?? { roughness: 0.5, clearcoat: 0 };
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: !colour, color: colour ?? 0xffffff, roughness: info.roughness, metalness: 0,
    clearcoat: info.clearcoat, clearcoatRoughness: 0.4, side: THREE.FrontSide,
  });
  mat.userData.ghost = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, animUniforms, { uGhost: mat.userData.ghost });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float animFlag;
        attribute float partId;
        uniform float uSel;
        varying float vSel;
        uniform float uBeatA, uBeatV, uBreath, uDiaTop, uDiaBottom;
        uniform vec3 uHeartBase, uHeartApex, uLungR, uLungL;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSel = abs(partId - uSel) < 0.5 ? 1.0 : 0.0;
        ${VERTEX_ANIM}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGhost, uTime;
        varying float vSel;`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.82, 0.25), vSel * (0.45 + 0.2 * sin(uTime * 6.0)));
        if (uGhost > 0.5) {
          float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.75, 0.85, 1.0), 0.35);
          gl_FragColor.a = clamp(0.045 + pow(rim, 3.0) * 0.55, 0.0, 1.0);
        }`);
  };
  mat.customProgramCacheKey = () => 'body-' + layer;
  return mat;
}

export function setLayerMode(meshes, mode) {
  // mode: 'on' | 'ghost' | 'off'
  for (const m of meshes) {
    m.visible = mode !== 'off';
    const mat = m.material;
    const ghost = mode === 'ghost';
    mat.transparent = ghost;
    mat.opacity = ghost ? 0.35 : 1;
    mat.depthWrite = !ghost;
    mat.side = ghost && m.userData.layer !== 'skin' && m.userData.layer !== 'muscles' ? THREE.DoubleSide : THREE.FrontSide;
    mat.userData.ghost.value = ghost ? 1 : 0;
    m.renderOrder = ghost ? 10 : 0;
    mat.needsUpdate = true;
  }
}

export async function loadBody(baseUrl, onProgress) {
  await MeshoptDecoder.ready;
  const manifest = await (await fetch(baseUrl + 'body.json')).json();
  const res = await fetch(baseUrl + 'body.bin');
  const total = +res.headers.get('content-length') || 0;
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress?.(total ? got / total : 0); }
  const bin = new Uint8Array(got); let o = 0; for (const c of chunks) { bin.set(c, o); o += c.length; }

  const { min, scale } = manifest.quant;
  // colours in the file are sRGB; three.js wants linear vertex colours
  const LIN = new Uint8Array(256).map((_, i) => Math.round(255 * Math.pow(i / 255, 1.9)));
  const layers = {};
  for (const L of manifest.layers) {
    const V = new Uint8Array(L.vertexCount * 16);
    MeshoptDecoder.decodeVertexBuffer(V, L.vertexCount, 16, bin.subarray(L.vertexOffset, L.vertexOffset + L.vertexBytes));
    const I = new Uint32Array(L.indexCount);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(I.buffer), L.indexCount, 4, bin.subarray(L.indexOffset, L.indexOffset + L.indexBytes));
    const n = L.vertexCount, dv = new DataView(V.buffer);
    const pos = new Float32Array(n * 3), col = new Uint8Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), flag = new Float32Array(n), part = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
      const b = i * 16;
      for (let a = 0; a < 3; a++) pos[i * 3 + a] = dv.getUint16(b + a * 2, true) * scale[a] + min[a];
      part[i] = dv.getUint16(b + 6, true);
      col[i * 3] = LIN[V[b + 8]]; col[i * 3 + 1] = LIN[V[b + 9]]; col[i * 3 + 2] = LIN[V[b + 10]];
      si[i * 4] = V[b + 11]; si[i * 4 + 1] = V[b + 12];
      const w = V[b + 13] / 255; sw[i * 4] = w; sw[i * 4 + 1] = 1 - w;
      flag[i] = V[b + 14];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setAttribute('animFlag', new THREE.BufferAttribute(flag, 1));
    const pf = new Float32Array(n); for (let i = 0; i < n; i++) pf[i] = part[i];
    g.setAttribute('partId', new THREE.BufferAttribute(pf, 1));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeVertexNormals();
    g.userData.part = part;
    layers[L.name] = g;
  }
  return { manifest, layers };
}
