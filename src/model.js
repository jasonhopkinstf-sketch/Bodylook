// Loads the packed body model (public/model/body.json + body.bin) into skinned three.js meshes.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const LAYER_INFO = {
  skin: { label: 'Skin', roughness: 0.75, clearcoat: 0 },
  muscles: { label: 'Muscles', roughness: 0.55, clearcoat: 0.5 },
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
  // exercises: per muscle group, how hard it works (x) and how far it stretches (y); index 0 is no group
  uGrp: { value: Array.from({ length: 8 }, () => new THREE.Vector2()) }, uDim: { value: 0 },
};

// muscle fibres: fine lengthwise grooves that follow each muscle's long axis, as a bump on the surface and a slight
// change of shade, so the muscles read as bundles of fibres rather than paint
const FIBRE_FRAG = /* glsl */ `
  // fibre height at p: two sizes of bundle, each faded out where it would be finer than a pixel
  float fibreH(vec3 p, vec3 ax, vec3 c) {
    vec3 q = p - c; float t = dot(q, ax); vec3 r = q - ax * t;
    vec3 u = normalize(cross(ax, abs(ax.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))); vec3 v = cross(ax, u);
    float a = atan(dot(r, v), dot(r, u));
    float p1 = a * 46.0 + sin(t * 38.0) * 1.2 + sin(t * 9.0 + a * 5.0) * 1.5;
    float p2 = a * 150.0 + sin(t * 70.0) * 2.0;
    float f1 = 1.0 - smoothstep(0.8, 2.4, fwidth(p1));
    float f2 = 1.0 - smoothstep(0.8, 2.4, fwidth(p2));
    return (0.7 * sin(p1) * f1 + 0.3 * sin(p2) * f2);
  }
`;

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
        #ifdef MUSCLE
          attribute vec3 fibreDir; attribute vec3 fibreC; attribute float grp;
          varying vec3 vRest; varying vec3 vFib; varying vec3 vFibC; varying float vGrp;
        #endif
        uniform float uBeatA, uBeatV, uBreath, uDiaTop, uDiaBottom;
        uniform vec3 uHeartBase, uHeartApex, uLungR, uLungL;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSel = abs(partId - uSel) < 0.5 ? 1.0 : 0.0;
        #ifdef MUSCLE
          vRest = position; vFib = fibreDir; vFibC = fibreC; vGrp = grp;
        #endif
        ${VERTEX_ANIM}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGhost, uTime;
        varying float vSel;
        #ifdef MUSCLE
          varying vec3 vRest; varying vec3 vFib; varying vec3 vFibC; varying float vGrp;
          uniform vec2 uGrp[8]; uniform float uDim;
          ${FIBRE_FRAG}
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef MUSCLE
          float fibreAmt = step(vColor.g, 0.3) * (1.0 - uGhost);
          float fibre = fibreH(vRest, vFib, vFibC) * fibreAmt;
          vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition);
          vec3 R1 = cross(sY, normal), R2 = cross(normal, sX);
          float fDet = dot(sX, R1);
          vec2 dH = vec2(dFdx(fibre), dFdy(fibre)) * 0.0007;
          normal = normalize(abs(fDet) * normal - sign(fDet) * (dH.x * R1 + dH.y * R2));
        #endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef MUSCLE
          { float fa = step(vColor.g, 0.3);
            float fh0 = fibreH(vRest, vFib, vFibC);
            // deeper, less saturated red than the flat colour, with lighter and darker bundles
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.045, 0.04), fa * 0.45);
            diffuseColor.rgb *= mix(1.0, 0.9 + 0.2 * fh0, fa);
            vec2 gw = uGrp[int(vGrp + 0.5)];
            float none = 1.0 - step(0.5, vGrp);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * 0.7, uDim * none * 0.75);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.42, 0.06), clamp(gw.x, 0.0, 1.0) * 0.75);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.55, 1.0), clamp(gw.y, 0.0, 1.0) * 0.7); }
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef MUSCLE
          { vec2 gw2 = uGrp[int(vGrp + 0.5)];
            totalEmissiveRadiance += vec3(0.9, 0.25, 0.02) * clamp(gw2.x, 0.0, 1.0) * 0.22 + vec3(0.05, 0.25, 0.6) * clamp(gw2.y, 0.0, 1.0) * 0.18; }
        #endif`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.82, 0.25), vSel * (0.45 + 0.2 * sin(uTime * 6.0)));
        if (uGhost > 0.5) {
          float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.75, 0.85, 1.0), 0.35);
          gl_FragColor.a = clamp(0.045 + pow(rim, 3.0) * 0.55, 0.0, 1.0);
        }`);
  };
  if (layer === 'muscles' && !colour) mat.defines = { MUSCLE: '' };
  mat.customProgramCacheKey = () => 'body-' + layer + (colour ? '-c' : '');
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
    if (L.name === 'muscles') addFibres(g, pos, part, n);
    layers[L.name] = g;
  }
  return { manifest, layers };
}

// each muscle's long axis (the way its fibres mostly run) and centre, from the spread of its vertices
function addFibres(g, pos, part, n) {
  const parts = new Map();
  for (let i = 0; i < n; i++) { let a = parts.get(part[i]); if (!a) parts.set(part[i], (a = [])); a.push(i); }
  const dir = new Float32Array(n * 3), cen = new Float32Array(n * 3);
  for (const idx of parts.values()) {
    let cx = 0, cy = 0, cz = 0;
    for (const i of idx) { cx += pos[i * 3]; cy += pos[i * 3 + 1]; cz += pos[i * 3 + 2]; }
    cx /= idx.length; cy /= idx.length; cz /= idx.length;
    let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
    for (const i of idx) { const x = pos[i * 3] - cx, y = pos[i * 3 + 1] - cy, z = pos[i * 3 + 2] - cz; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
    let v = [0.2, 1, 0.1];
    for (let k = 0; k < 24; k++) {
      const w = [xx * v[0] + xy * v[1] + xz * v[2], xy * v[0] + yy * v[1] + yz * v[2], xz * v[0] + yz * v[1] + zz * v[2]];
      const l = Math.hypot(...w) || 1; v = w.map((c) => c / l);
    }
    for (const i of idx) { dir.set(v, i * 3); cen.set([cx, cy, cz], i * 3); }
  }
  g.setAttribute('fibreDir', new THREE.BufferAttribute(dir, 3));
  g.setAttribute('fibreC', new THREE.BufferAttribute(cen, 3));
  g.setAttribute('grp', new THREE.BufferAttribute(new Float32Array(n), 1));
}

// mark which muscles belong to each group of an exercise (group numbers start at 1)
export function setGroups(g, partsList, groups) {
  const part = g.userData.part, pos = g.attributes.position.array, grp = g.attributes.grp.array;
  const nameOf = partsList.map((p) => p[0].toLowerCase());
  const memo = new Map();
  for (let i = 0; i < part.length; i++) {
    const side = pos[i * 3] < 0 ? 'R' : 'L';
    const key = part[i] * 2 + (side === 'R' ? 0 : 1);
    let v = memo.get(key);
    if (v === undefined) {
      v = 0;
      const name = nameOf[part[i]];
      for (let k = 0; k < (groups?.length ?? 0); k++) {
        const G = groups[k];
        const nameSide = /\bright\b/.test(name) ? 'R' : /\bleft\b/.test(name) ? 'L' : side;
        if (G.re.test(name) && (!G.side || G.side === nameSide)) { v = k + 1; break; }
      }
      memo.set(key, v);
    }
    grp[i] = v;
  }
  g.attributes.grp.needsUpdate = true;
}
