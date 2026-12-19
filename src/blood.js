// Blood: glowing particles that follow the circulation routes, and the limb vessels drawn as tubes.
import * as THREE from 'three';

// a route point rides on two bones, like a skinned vertex
function skinPoint(bones, rest, pt, w, out) {
  const [a, b, wa] = w;
  const pa = _a.set(pt[0] - rest[a][0], pt[1] - rest[a][1], pt[2] - rest[a][2]).applyMatrix4(bones[a].matrixWorld);
  const pb = _b.set(pt[0] - rest[b][0], pt[1] - rest[b][1], pt[2] - rest[b][2]).applyMatrix4(bones[b].matrixWorld);
  return out.copy(pa).multiplyScalar(wa).addScaledVector(pb, 1 - wa);
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

const RED = new THREE.Color(0xff3b30), BLUE = new THREE.Color(0x5b7cff);

export class BloodFlow {
  constructor(manifest, boneList, total = 4200) {
    this.bones = boneList;
    this.rest = manifest.bones.map((b) => b.pos);
    this.routes = manifest.routes.map((r) => {
      const len = [0];
      for (let i = 1; i < r.p.length; i++) len.push(len[i - 1] + Math.hypot(...r.p[i].map((v, k) => v - r.p[i - 1][k])));
      return { ...r, len, total: len[len.length - 1], live: r.p.map(() => new THREE.Vector3()) };
    });
    const shareSum = this.routes.reduce((s, r) => s + r.share, 0);
    this.parts = [];
    for (const [ri, r] of this.routes.entries()) {
      const n = Math.round(total * r.share / shareSum);
      for (let i = 0; i < n; i++) this.parts.push({ r: ri, s: (i / n) * r.total, jitter: new THREE.Vector3((Math.random() - 0.5) * 0.007, (Math.random() - 0.5) * 0.007, (Math.random() - 0.5) * 0.007) });
    }
    const N = this.parts.length;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uSize: { value: 0.0042 }, uScale: { value: 700 } },
      vertexShader: /* glsl */ `
        attribute vec3 color; varying vec3 vColor; uniform float uSize, uScale;
        void main() { vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = max(1.5, uSize * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
          float core = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vColor * (0.8 + 0.4 * core), 0.85 * smoothstep(0.5, 0.2, r)); }`,
      transparent: true, depthWrite: false, depthTest: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
  }

  update(dt, heartRate, ventricles) {
    for (const r of this.routes) for (let i = 0; i < r.p.length; i++) skinPoint(this.bones, this.rest, r.p[i], r.w[i], r.live[i]);
    // one trip round a route takes about 8 s at 60 bpm; flow surges as the ventricles squeeze
    const base = heartRate / 60 / 8;
    const surge = 0.35 + 1.9 * ventricles;
    const v = new THREE.Vector3();
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k], r = this.routes[p.r];
      let i = 0; while (i < r.len.length - 2 && r.len[i + 1] < p.s) i++;
      const artery = i >= r.switchRed && i < r.switchBlue;
      p.s += dt * base * r.total * (artery ? surge : 0.8);
      if (p.s >= r.total) p.s -= r.total;
      while (i < r.len.length - 2 && r.len[i + 1] < p.s) i++;
      while (i > 0 && r.len[i] > p.s) i--;
      const t = Math.min(1, Math.max(0, (p.s - r.len[i]) / Math.max(1e-6, r.len[i + 1] - r.len[i])));
      v.copy(r.live[i]).lerp(r.live[Math.min(i + 1, r.live.length - 1)], t).add(p.jitter);
      this.pos.set([v.x, v.y, v.z], k * 3);
      // oxygen-rich (red) from the lungs to the body, oxygen-poor (blue) back to the heart and lungs
      const red = i >= r.switchRed && i < r.switchBlue;
      const c = red ? RED : BLUE;
      this.col.set([c.r, c.g, c.b], k * 3);
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// limb and head vessels that BodyParts3D doesn't include, drawn as skinned tubes
export function makeDrawnVessels(manifest, skeleton) {
  const group = [];
  for (const d of manifest.drawn) {
    const curve = new THREE.CatmullRomCurve3(d.p.map((p) => new THREE.Vector3(...p)));
    const segs = d.p.length * 8;
    const radius = d.kind === 'artery' ? 0.0032 : 0.004;
    const g = new THREE.TubeGeometry(curve, segs, radius, 8, false);
    const pos = g.attributes.position, n = pos.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), flag = new Float32Array(n), pid = new Float32Array(n).fill(-5);
    const q = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      q.fromBufferAttribute(pos, i);
      let best = 0, bd = Infinity;
      d.p.forEach((p, j) => { const dd = q.distanceToSquared(new THREE.Vector3(...p)); if (dd < bd) { bd = dd; best = j; } });
      const [a, b, w] = d.w[best];
      si[i * 4] = a; si[i * 4 + 1] = b; sw[i * 4] = w; sw[i * 4 + 1] = 1 - w;
    }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setAttribute('animFlag', new THREE.BufferAttribute(flag, 1));
    g.setAttribute('partId', new THREE.BufferAttribute(pid, 1));
    group.push({ geometry: g, kind: d.kind });
  }
  return group;
}
