// Step 1: read BodyParts3D STL files, sort into layers, convert to metres / Y-up, simplify, cache.
// Usage: node tools/prepare.mjs <BodyParts3D_data dir> <cache dir>
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';
import { readStl } from './stl.mjs';
import { layerOf, sideOf, colourOf, rigidSegment } from './classify.mjs';

const [dataDir, cacheDir] = process.argv.slice(2);
fs.mkdirSync(cacheDir, { recursive: true });
await MeshoptSimplifier.ready;

// Share of original triangles kept per layer (BodyParts3D is very dense).
const KEEP = { muscles: 0.014, skeleton: 0.07, brain: 0.035, organs: 0.1, vessels: 0.1, heart: 0.07, skin: 0.045, lungs: 0.09 };
const MIN_TRIS = 120;

// names
const names = {};
for (const line of fs.readFileSync(path.join(dataDir, 'FMA.csv'), 'utf8').split('\n').slice(1)) {
  const m = line.match(/^(\d+),(?:"([^"]*)"|([^,]*)),/); if (m) names['FMA' + m[1]] = m[2] ?? m[3];
}
for (const line of fs.readFileSync(path.join(dataDir, 'parts_list_e.txt'), 'utf8').split('\n')) {
  const [id, n] = line.split('\t'); if (id && n && !(id in names)) names[id] = n.trim();
}

const files = fs.readdirSync(path.join(dataDir, 'stl')).filter((f) => f.endsWith('.stl')).sort();
const index = [];
let t0 = Date.now(), done = 0, keptTris = 0;
for (const f of files) {
  const id = f.slice(0, -4);
  const name = names[id] ?? id;
  const layer = layerOf(name);
  if (!layer) continue;
  const out = path.join(cacheDir, id + '.bin');
  const mesh = readStl(path.join(dataDir, 'stl', f));
  // BodyParts3D: millimetres, Z up, front = -Y, patient's right = -X.  three.js: metres, Y up, front = +Z.
  const p = mesh.positions, n = p.length / 3, q = new Float32Array(p.length);
  for (let i = 0; i < n; i++) { q[i * 3] = p[i * 3] / 1000; q[i * 3 + 1] = p[i * 3 + 2] / 1000; q[i * 3 + 2] = -p[i * 3 + 1] / 1000; }
  const triCount = mesh.indices.length / 3;
  const target = Math.max(MIN_TRIS, Math.floor(triCount * KEEP[layer])) * 3;
  let idx = mesh.indices;
  if (target < idx.length) {
    const [simp] = MeshoptSimplifier.simplify(idx, q, 3, target, 0.02, []);
    idx = simp;
    if (idx.length > target * 1.6) idx = MeshoptSimplifier.simplifySloppy(idx, q, 3, null, target, 0.02)[0];
  }
  // compact vertices
  const remap = new Int32Array(n).fill(-1); const pos = [];
  const newIdx = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) { let r = remap[idx[i]]; if (r < 0) { r = remap[idx[i]] = pos.length / 3; pos.push(q[idx[i] * 3], q[idx[i] * 3 + 1], q[idx[i] * 3 + 2]); } newIdx[i] = r; }
  const P = new Float32Array(pos);
  let cx = 0; for (let i = 0; i < P.length; i += 3) cx += P[i]; cx /= P.length / 3;
  const side = sideOf(name, cx);
  fs.writeFileSync(out, Buffer.concat([Buffer.from(new Uint32Array([P.length / 3, newIdx.length]).buffer), Buffer.from(P.buffer), Buffer.from(newIdx.buffer)]));
  index.push({ id, name, layer, side, colour: colourOf(name, layer), rigid: rigidSegment(name, layer, side), verts: P.length / 3, tris: newIdx.length / 3, srcTris: triCount });
  keptTris += newIdx.length / 3;
  if (++done % 50 === 0) console.log(done, 'parts', Math.round((Date.now() - t0) / 1000) + 's', keptTris, 'tris kept');
}
fs.writeFileSync(path.join(cacheDir, 'index.json'), JSON.stringify(index, null, 1));
const byLayer = {}; for (const e of index) { byLayer[e.layer] ??= 0; byLayer[e.layer] += e.tris; }
console.log('done', index.length, 'parts', keptTris, 'triangles', byLayer);
