// Step 2: build the rig, skin weights, blood routes and the packed model file the app loads.
// Usage: node tools/build.mjs <cache dir> <output dir>
import fs from 'node:fs';
import path from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';

const [cacheDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
await MeshoptEncoder.ready;

const index = JSON.parse(fs.readFileSync(path.join(cacheDir, 'index.json'), 'utf8'));
const parts = index.map((e, i) => {
  const b = fs.readFileSync(path.join(cacheDir, e.id + '.bin'));
  const nv = b.readUInt32LE(0), ni = b.readUInt32LE(4);
  const P = new Float32Array(b.buffer.slice(b.byteOffset + 8, b.byteOffset + 8 + nv * 12));
  const I = new Uint32Array(b.buffer.slice(b.byteOffset + 8 + nv * 12, b.byteOffset + 8 + nv * 12 + ni * 4));
  return { ...e, partId: i, P, I };
});
const byName = (n) => { const p = parts.find((p) => p.name.toLowerCase() === n.toLowerCase()); if (!p) throw new Error('missing part ' + n); return p; };

// ---------- small vector helpers ----------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const r3 = (a) => a.map((v) => Math.round(v * 10000) / 10000);

function verts(p, filter) {
  const out = [];
  for (let i = 0; i < p.P.length; i += 3) { const v = [p.P[i], p.P[i + 1], p.P[i + 2]]; if (!filter || filter(v)) out.push(v); }
  return out;
}
function centroid(vs) { let c = [0, 0, 0]; for (const v of vs) c = add(c, v); return mul(c, 1 / vs.length); }
function bounds(vs) { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (const v of vs) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], v[a]); mx[a] = Math.max(mx[a], v[a]); } return { mn, mx }; }
const partCentroid = (n) => centroid(verts(byName(n)));

// ---------- joints (rest pose, metres, Y up, front +Z) ----------
const J = {};
for (const S of ['R', 'L']) {
  const side = S === 'R' ? 'right' : 'left';
  const femur = verts(byName(side + ' femur'));
  const fb = bounds(femur);
  // femoral head: top 6 cm, the half nearest the midline
  const top = femur.filter((v) => v[1] > fb.mx[1] - 0.06);
  const medial = top.filter((v) => Math.abs(v[0]) < (Math.abs(fb.mn[0]) + Math.abs(fb.mx[0])) / 2);
  J['hip' + S] = centroid(medial.length ? medial : top);
  const tib = verts(byName(side + ' tibia')); const tb = bounds(tib);
  const kneeLow = centroid(femur.filter((v) => v[1] < fb.mn[1] + 0.025));
  J['knee' + S] = [kneeLow[0], (fb.mn[1] + tb.mx[1]) / 2 + 0.005, kneeLow[2]];
  J['ankle' + S] = partCentroid(side + ' talus');
  J['toe' + S] = partCentroid('distal phalanx of ' + side + ' big toe');
  const hum = verts(byName(side + ' humerus')); const hb = bounds(hum);
  J['shoulder' + S] = centroid(hum.filter((v) => v[1] > hb.mx[1] - 0.035));
  J['elbow' + S] = centroid(hum.filter((v) => v[1] < hb.mn[1] + 0.025));
  const fore = [...verts(byName(side + ' radius')), ...verts(byName(side + ' ulna'))]; const rb = bounds(fore);
  J['wrist' + S] = centroid(fore.filter((v) => v[1] < rb.mn[1] + 0.02));
  J['fingertip' + S] = partCentroid('distal phalanx of ' + side + ' middle finger');
}
const vertCentre = (n) => { const c = partCentroid(n); return c; };
J.pelvis = lerp(J.hipR, J.hipL, 0.5);
const L5 = bounds(verts(byName('fifth lumbar vertebra')));
const L1 = bounds(verts(byName('first lumbar vertebra')));
const C7 = bounds(verts(byName('seventh cervical vertebra')));
const atlas = bounds(verts(byName('atlas')));
const spineZ = (b) => (b.mn[2] + b.mx[2]) / 2 + 0.01;
J.spine = [0, L5.mx[1], spineZ(L5)];
J.chest = [0, L1.mx[1], spineZ(L1)];
J.neck = [0, C7.mn[1], spineZ(C7)];
J.head = [0, atlas.mx[1], spineZ(atlas)];
J.headTop = [0, bounds(verts(byName('skin'))).mx[1], J.head[2]];

// Bone hierarchy: name, joint (pivot), parent, end point (for the bone direction)
const BONES = [
  ['pelvis', 'pelvis', null, 'spine'],
  ['spine', 'spine', 'pelvis', 'chest'],
  ['chest', 'chest', 'spine', 'neck'],
  ['neck', 'neck', 'chest', 'head'],
  ['head', 'head', 'neck', 'headTop'],
];
for (const S of ['R', 'L']) {
  BONES.push(['thigh' + S, 'hip' + S, 'pelvis', 'knee' + S], ['shin' + S, 'knee' + S, 'thigh' + S, 'ankle' + S], ['foot' + S, 'ankle' + S, 'shin' + S, 'toe' + S]);
  BONES.push(['upperarm' + S, 'shoulder' + S, 'chest', 'elbow' + S], ['forearm' + S, 'elbow' + S, 'upperarm' + S, 'wrist' + S], ['hand' + S, 'wrist' + S, 'forearm' + S, 'fingertip' + S]);
}
const segIndex = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
const PARENTS = { pelvis: [], spine: ['pelvis'], chest: ['spine'], neck: ['chest'], head: ['neck'] };
const neighbours = (s) => {
  const out = new Set([s]);
  for (const b of BONES) { if (b[0] === s && b[2]) out.add(b[2]); if (b[2] === s) out.add(b[0]); }
  return out;
};

// ---------- spatial grid over bone vertices ----------
class Grid {
  constructor(cell) { this.cell = cell; this.map = new Map(); }
  key(x, y, z) { return ((Math.floor(x / this.cell) + 512) * 1024 + (Math.floor(y / this.cell) + 512)) * 1024 + (Math.floor(z / this.cell) + 512); }
  add(v, data) { const k = this.key(...v); let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push([v, data]); }
  // nearest per label within radius r
  nearestByLabel(v, r) {
    const res = new Map(); const c = this.cell; const n = Math.ceil(r / c);
    const cx = Math.floor(v[0] / c), cy = Math.floor(v[1] / c), cz = Math.floor(v[2] / c);
    for (let dx = -n; dx <= n; dx++) for (let dy = -n; dy <= n; dy++) for (let dz = -n; dz <= n; dz++) {
      const a = this.map.get(((cx + dx + 512) * 1024 + (cy + dy + 512)) * 1024 + (cz + dz + 512)); if (!a) continue;
      for (const [p, d] of a) { const dd = Math.hypot(p[0] - v[0], p[1] - v[1], p[2] - v[2]); if (dd <= r) { const cur = res.get(d); if (cur === undefined || dd < cur) res.set(d, dd); } }
    }
    return res;
  }
  nearest(v, r) {
    let best = null, bd = Infinity; const c = this.cell; const n = Math.ceil(r / c);
    const cx = Math.floor(v[0] / c), cy = Math.floor(v[1] / c), cz = Math.floor(v[2] / c);
    for (let dx = -n; dx <= n; dx++) for (let dy = -n; dy <= n; dy++) for (let dz = -n; dz <= n; dz++) {
      const a = this.map.get(((cx + dx + 512) * 1024 + (cy + dy + 512)) * 1024 + (cz + dz + 512)); if (!a) continue;
      for (const [p, d] of a) { const dd = Math.hypot(p[0] - v[0], p[1] - v[1], p[2] - v[2]); if (dd < bd) { bd = dd; best = d; } }
    }
    return best;
  }
}

const boneGrid = new Grid(0.02);
for (const p of parts) if (p.layer === 'skeleton') {
  const s = segIndex[p.rigid];
  for (let i = 0; i < p.P.length; i += 3) boneGrid.add([p.P[i], p.P[i + 1], p.P[i + 2]], s);
}

// weights from distances: top two segments
function weightsFromDistances(dmap) {
  const arr = [...dmap.entries()].map(([s, d]) => [s, 1 / Math.pow(Math.max(d, 0.006), 4)]).sort((a, b) => b[1] - a[1]);
  if (!arr.length) return [segIndex.chest, segIndex.chest, 1];
  if (arr.length === 1) return [arr[0][0], arr[0][0], 1];
  const w = arr[0][1] / (arr[0][1] + arr[1][1]);
  return [arr[0][0], arr[1][0], w];
}

// ---------- animation flags (heart beat, breathing) ----------
// 0 none, 1 heart, 2 right lung, 3 left lung, 4 diaphragm, 5 chest wall
function animFlag(p) {
  const n = p.name.toLowerCase();
  if (p.layer === 'heart') return 1;
  if (/lobe of right lung/.test(n)) return 2;
  if (/lobe of left lung/.test(n)) return 3;
  if (n === 'diaphragm') return 4;
  if (/\brib\b|costal cartilage|body of sternum|manubrium|xiphoid|intercostal|transversus thoracis|pectoralis|serratus anterior/.test(n)) return 5;
  return 0;
}

// ---------- per-vertex skin weights ----------
const t0 = Date.now();
const soft = [];
for (const p of parts) {
  const nv = p.P.length / 3;
  p.J0 = new Uint8Array(nv); p.J1 = new Uint8Array(nv); p.W = new Uint8Array(nv); p.F = new Uint8Array(nv).fill(animFlag(p));
  if (p.rigid) { p.J0.fill(segIndex[p.rigid]); p.J1.fill(segIndex[p.rigid]); p.W.fill(255); continue; }
  if (p.layer === 'skin') { soft.push(p); continue; }
  // candidate segments: those with bone within reach of this part, plus their neighbours
  const reach = p.layer === 'vessels' ? 0.05 : 0.035;
  const cand = new Set();
  for (let i = 0; i < p.P.length; i += 9) for (const s of boneGrid.nearestByLabel([p.P[i], p.P[i + 1], p.P[i + 2]], reach).keys()) cand.add(s);
  if (!cand.size) { const c = centroid(verts(p)); const s = boneGrid.nearest(c, 0.4); cand.add(s ?? segIndex.chest); }
  for (let i = 0; i < nv; i++) {
    const v = [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]];
    const d = boneGrid.nearestByLabel(v, 0.3); for (const s of [...d.keys()]) if (!cand.has(s)) d.delete(s);
    const [a, b, w] = weightsFromDistances(d);
    p.J0[i] = a; p.J1[i] = b; p.W[i] = Math.round(w * 255);
  }
}
console.log('soft tissue weights', (Date.now() - t0) / 1000 + 's');

// skin copies weights from the nearest muscle or bone under it
const underGrid = new Grid(0.02);
for (const p of parts) if (p.layer === 'muscles' || p.layer === 'skeleton') for (let i = 0; i < p.P.length / 3; i++) underGrid.add([p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]], [p.J0[i], p.J1[i], p.W[i], p.F[i]]);
for (const p of soft) for (let i = 0; i < p.P.length / 3; i++) {
  const v = [p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]];
  let r = 0.03, d = null; while (!d && r < 0.5) { d = underGrid.nearest(v, r); r *= 2; }
  const [a, b, w, f] = d ?? [segIndex.chest, segIndex.chest, 255, 0];
  p.J0[i] = a; p.J1[i] = b; p.W[i] = w; p.F[i] = f === 5 ? 5 : 0;
}
console.log('skin weights', (Date.now() - t0) / 1000 + 's');

// ---------- blood routes ----------
// centre line of a vessel: slice along its main axis
function centreline(name, bins = 8) {
  const vs = verts(byName(name)); const c = centroid(vs);
  // principal axis by power iteration on covariance
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const v of vs) { const d = sub(v, c); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; }
  let ax = [0.3, 1, 0.2]; for (let k = 0; k < 30; k++) ax = norm([dot(C[0], ax), dot(C[1], ax), dot(C[2], ax)]);
  const t = vs.map((v) => dot(sub(v, c), ax)); const lo = Math.min(...t), hi = Math.max(...t);
  const pts = [];
  for (let b = 0; b < bins; b++) {
    const a0 = lo + ((hi - lo) * b) / bins, a1 = lo + ((hi - lo) * (b + 1)) / bins;
    const sel = vs.filter((v, i) => t[i] >= a0 && t[i] <= a1); if (sel.length) pts.push(centroid(sel));
  }
  return pts;
}
// orient a polyline so it starts nearest `from`
const from = (pts, p) => (len(sub(pts[0], p)) <= len(sub(pts[pts.length - 1], p)) ? pts : [...pts].reverse());
const ends = (pts) => [pts[0], pts[pts.length - 1]];

// heart landmarks
const TV = partCentroid('tricuspid valve'), MV = partCentroid('mitral valve'), PV = partCentroid('pulmonary valve');
const heartV = verts(byName('wall of heart'));
const base = lerp(TV, MV, 0.5);
let apex = heartV[0]; for (const v of heartV) if (len(sub(v, base)) > len(sub(apex, base))) apex = v;
const SVC = centreline('superior vena cava', 5), IVC = centreline('inferior vena cava', 10);
const RA = lerp(TV, lerp(SVC[0], SVC[SVC.length - 1], 0.5), 0.0);
const raPoint = add(lerp(TV, [TV[0] - 0.02, TV[1] + 0.015, TV[2] - 0.005], 1), [0, 0, 0]);
const RV = lerp(TV, apex, 0.45), LV = lerp(MV, apex, 0.5);
const pulmVeinC = partCentroid('pulmonary vein');
const LA = lerp(MV, pulmVeinC, 0.5);

const ascAorta = from(centreline('ascending aorta', 5), MV);
const arch = from(centreline('arch of aorta', 8), ascAorta[ascAorta.length - 1]);
const descAorta = from(centreline('descending aorta', 14), arch[arch.length - 1]);
const lungC = (side) => ['upper', side === 'right' ? 'middle' : null, 'lower'].filter(Boolean).map((l) => partCentroid(`${l} lobe of ${side} lung`));
const paC = partCentroid('pulmonary artery');
const pulmonaryLoop = (side) => {
  const lobes = lungC(side); const hilum = lerp(lobes[0], lobes[lobes.length - 1], 0.5);
  const medial = [hilum[0] * 0.6, hilum[1], hilum[2]];
  const out = [raPoint, TV, RV, PV, paC, lerp(paC, medial, 0.6), medial, ...lobes];
  const back = [...lobes].reverse().map((v) => add(v, [0, -0.01, -0.012]));
  return { pts: [...out, ...back, lerp(medial, pulmVeinC, 0.5), pulmVeinC, LA, MV, LV], switchRed: out.length + 1 };
};

// SVC flows downward into the right atrium; IVC flows upward into it
const svcDown = from(SVC, [0, 2, 0]);
const ivcUp = from(IVC, [0, 0, 0]);
const intoRA = (pts) => [...pts, raPoint];

const leftOrRight = (S) => (S === 'R' ? 'right' : 'left');
const offset = (p, o) => add(p, o);
function armRoute(S) {
  const side = leftOrRight(S), m = S === 'R' ? 1 : -1; // m: direction to the midline in x
  let subA = centreline(side + ' subclavian artery', 5);
  const preface = S === 'R' ? from(centreline('brachiocephalic artery, nsn', 4), arch[0]) : [];
  subA = from(subA, preface.length ? preface[preface.length - 1] : arch[Math.floor(arch.length / 2)]);
  const sh = J['shoulder' + S], el = J['elbow' + S], wr = J['wrist' + S], ft = J['fingertip' + S];
  const palm = lerp(wr, ft, 0.45);
  const art = [offset(lerp(subA[subA.length - 1], sh, 0.5), [0, -0.02, 0.01]), offset(sh, [m * 0.025, -0.04, 0.02]), offset(lerp(sh, el, 0.5), [m * 0.018, 0, 0.012]), offset(el, [m * 0.005, 0.005, 0.02]), offset(lerp(el, wr, 0.5), [0, 0, 0.015]), offset(wr, [0, 0, 0.01]), offset(palm, [0, 0, 0.005])];
  const vein = [offset(lerp(wr, ft, 0.3), [0, 0, -0.008]), offset(wr, [0, 0, -0.008]), offset(lerp(el, wr, 0.5), [-m * 0.012, 0, 0]), offset(el, [m * 0.015, 0, 0.005]), offset(lerp(sh, el, 0.5), [m * 0.022, 0, -0.004]), offset(sh, [m * 0.03, -0.045, 0.0])];
  let subV = from(centreline(side + ' subclavian vein', 4), sh);
  const brV = from(centreline(side + ' brachiocephalic vein', 4), subV[subV.length - 1]);
  return { systemic: [...ascAorta, ...arch.slice(0, S === 'R' ? 2 : Math.ceil(arch.length / 2)), ...preface, ...subA, ...art], back: intoRA([...vein, ...subV, ...brV, ...svcDown]), limb: { art, vein } };
}
function headRoute(S) {
  const side = leftOrRight(S), m = S === 'R' ? 1 : -1;
  const preface = S === 'R' ? from(centreline('brachiocephalic artery, nsn', 4), arch[0]) : [];
  const car = from(centreline(side + ' common carotid artery', 6), preface.length ? preface[preface.length - 1] : arch[Math.floor(arch.length / 2)]);
  const brain = bounds(parts.filter((p) => p.layer === 'brain' && !/spinal|optic/i.test(p.name)).flatMap((p) => verts(p)));
  const bc = centroid([brain.mn, brain.mx]);
  const top = car[car.length - 1];
  const art = [offset(top, [0, 0.03, 0]), [bc[0] - m * 0.03, brain.mn[1] + 0.01, bc[2] + 0.02], [bc[0] - m * 0.04, bc[1] + 0.02, brain.mx[2] - 0.02], [bc[0] - m * 0.02, brain.mx[1] - 0.015, bc[2]]];
  const ven = [[bc[0] - m * 0.02, brain.mx[1] - 0.02, brain.mn[2] + 0.03], [bc[0] - m * 0.04, bc[1], brain.mn[2] + 0.015], [bc[0] - m * 0.035, brain.mn[1], bc[2] - 0.01]];
  const jug = from(centreline(side + ' internal jugular vein', 5), ven[ven.length - 1]);
  const brV = from(centreline(side + ' brachiocephalic vein', 4), jug[jug.length - 1]);
  return { systemic: [...ascAorta, ...arch.slice(0, S === 'R' ? 2 : Math.ceil(arch.length / 2)), ...preface, ...car, ...art], back: intoRA([...ven, ...jug, ...brV, ...svcDown]), limb: { art: [top, ...art], vein: [...ven, jug[0]] } };
}
function legRoute(S) {
  const side = leftOrRight(S), m = S === 'R' ? 1 : -1;
  const cia = from(centreline(side + ' common iliac artery', 4), descAorta[descAorta.length - 1]);
  const eia = from(centreline(side + ' external iliac artery', 4), cia[cia.length - 1]);
  const hip = J['hip' + S], kn = J['knee' + S], an = J['ankle' + S], toe = J['toe' + S];
  const art = [offset(hip, [m * 0.025, -0.02, 0.05]), offset(lerp(hip, kn, 0.35), [m * 0.03, 0, 0.03]), offset(lerp(hip, kn, 0.75), [m * 0.02, 0, -0.005]), offset(kn, [0, 0, -0.035]), offset(lerp(kn, an, 0.4), [0, 0, -0.03]), offset(lerp(kn, an, 0.85), [m * 0.01, 0, -0.02]), offset(an, [m * 0.025, -0.02, 0.0]), offset(lerp(an, toe, 0.6), [0, 0.01, 0.0])];
  const vein = [offset(lerp(an, toe, 0.8), [0, 0.02, 0]), offset(lerp(an, toe, 0.35), [-m * 0.01, 0.025, 0]), offset(an, [m * 0.035, 0.01, 0.02]), offset(lerp(kn, an, 0.6), [m * 0.03, 0, -0.01]), offset(kn, [m * 0.025, 0, -0.025]), offset(lerp(hip, kn, 0.6), [m * 0.04, 0, 0.0]), offset(lerp(hip, kn, 0.25), [m * 0.04, 0, 0.025]), offset(hip, [m * 0.045, -0.015, 0.035])];
  const eiv = from(centreline(side + ' external iliac vein', 4), vein[vein.length - 1]);
  const civ = from(centreline(side + ' common iliac vein', 4), eiv[eiv.length - 1]);
  return { systemic: [...ascAorta, ...arch, ...descAorta, ...cia, ...eia, ...art], back: intoRA([...vein, ...eiv, ...civ, ...ivcUp.filter((v) => v[1] > civ[civ.length - 1][1])]), limb: { art, vein } };
}
function kidneyRoute(S) {
  const side = leftOrRight(S);
  const k = partCentroid(side + ' kidney');
  const ra = from(centreline(side + ' renal artery', 4), [0, k[1], k[2]]);
  const rv = from(centreline(side + ' renal vein', 4), k);
  const cut = descAorta.filter((v) => v[1] > ra[0][1]);
  return { systemic: [...ascAorta, ...arch, ...cut, ...ra, k], back: intoRA([...rv, ...ivcUp.filter((v) => v[1] > rv[rv.length - 1][1])]) };
}
function gutRoute() {
  const sma = from(centreline('superior mesenteric artery', 4), descAorta[Math.floor(descAorta.length / 2)]);
  const cut = descAorta.filter((v) => v[1] > sma[0][1]);
  const gut = [partCentroid('jejunum'), partCentroid('ileum'), partCentroid('colon, nsn')];
  const smv = from(centreline('superior mesenteric vein', 4), gut[gut.length - 1]);
  const liver = partCentroid('liver');
  return { systemic: [...ascAorta, ...arch, ...cut, ...sma, gut[0], gut[1]], back: intoRA([gut[2], ...smv, liver, ...ivcUp.filter((v) => v[1] > liver[1] - 0.02)]) };
}

const routes = [];
const addRoute = (name, share, sys, lungSide) => {
  const pul = pulmonaryLoop(lungSide);
  const pts = [...pul.pts, ...sys.systemic, ...sys.back];
  routes.push({ name, share, pts, switchRed: pul.switchRed, switchBlue: pul.pts.length + sys.systemic.length - 1 });
};
addRoute('leg R', 0.14, legRoute('R'), 'right');
addRoute('leg L', 0.14, legRoute('L'), 'left');
addRoute('arm R', 0.08, armRoute('R'), 'right');
addRoute('arm L', 0.08, armRoute('L'), 'left');
addRoute('head R', 0.1, headRoute('R'), 'right');
addRoute('head L', 0.1, headRoute('L'), 'left');
addRoute('kidney R', 0.09, kidneyRoute('R'), 'right');
addRoute('kidney L', 0.09, kidneyRoute('L'), 'left');
addRoute('gut', 0.18, gutRoute(), 'left');

// drawn vessels for the limbs and head (BodyParts3D has no limb vessels): artery and vein polylines
const drawn = [];
for (const S of ['R', 'L']) for (const f of [armRoute, legRoute, headRoute]) { const r = f(S); drawn.push({ kind: 'artery', pts: r.limb.art }, { kind: 'vein', pts: r.limb.vein }); }

// weights for route and drawn-vessel points: nearest bones (any segment)
function pointWeights(v) {
  // heart and lungs ride with the chest; head loop with the head
  const d = boneGrid.nearestByLabel(v, 0.25);
  return weightsFromDistances(d);
}
const pack = (pts) => ({ p: pts.map(r3), w: pts.map((v) => { const [a, b, w] = pointWeights(v); return [a, b, Math.round(w * 1000) / 1000]; }) });

// ---------- pack layers ----------
const LAYERS = ['skin', 'muscles', 'skeleton', 'organs', 'heart', 'lungs', 'vessels', 'brain'];
const all = bounds(parts.flatMap((p) => [[...p.P.slice(0, 3)]]).concat(parts.map((p) => { const b = bounds(verts(p)); return b.mn; }), parts.map((p) => bounds(verts(p)).mx)));
const qmin = all.mn.map((v) => v - 0.01), qmax = all.mx.map((v) => v + 0.01), qscale = qmax.map((v, a) => (v - qmin[a]) / 65535);
const bin = []; let offset2 = 0; const layersOut = [];
for (const L of LAYERS) {
  const ps = parts.filter((p) => p.layer === L);
  const nv = ps.reduce((a, p) => a + p.P.length / 3, 0), ni = ps.reduce((a, p) => a + p.I.length, 0);
  const V = new Uint8Array(nv * 16); const dv = new DataView(V.buffer); const I = new Uint32Array(ni);
  let vo = 0, io = 0;
  for (const p of ps) {
    const n = p.P.length / 3;
    for (let i = 0; i < n; i++) {
      const o = (vo + i) * 16;
      for (let a = 0; a < 3; a++) dv.setUint16(o + a * 2, Math.round((p.P[i * 3 + a] - qmin[a]) / qscale[a]), true);
      dv.setUint16(o + 6, p.partId, true);
      V[o + 8] = p.colour[0]; V[o + 9] = p.colour[1]; V[o + 10] = p.colour[2]; V[o + 11] = p.J0[i];
      V[o + 12] = p.J1[i]; V[o + 13] = p.W[i]; V[o + 14] = p.F[i]; V[o + 15] = 0;
    }
    for (let i = 0; i < p.I.length; i++) I[io + i] = p.I[i] + vo;
    vo += n; io += p.I.length;
  }
  // vertex cache / fetch order, then compress
  const [remap, unique] = MeshoptEncoder.reorderMesh(I, true, false);
  const V2 = new Uint8Array(unique * 16);
  for (let i = 0; i < nv; i++) if (remap[i] !== 0xffffffff) V2.set(V.subarray(i * 16, i * 16 + 16), remap[i] * 16);
  const vbuf = MeshoptEncoder.encodeVertexBuffer(V2, unique, 16);
  const ibuf = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(I.buffer), I.length, 4);
  layersOut.push({ name: L, vertexCount: unique, indexCount: I.length, vertexOffset: offset2, vertexBytes: vbuf.length, indexOffset: offset2 + vbuf.length, indexBytes: ibuf.length });
  bin.push(Buffer.from(vbuf), Buffer.from(ibuf)); offset2 += vbuf.length + ibuf.length;
  console.log(L, unique, 'verts', I.length / 3, 'tris', vbuf.length + ibuf.length, 'bytes');
}
// lung centres for breathing
const lungCentre = { R: centroid(['upper', 'middle', 'lower'].map((l) => partCentroid(`${l} lobe of right lung`))), L: centroid(['upper', 'lower'].map((l) => partCentroid(`${l} lobe of left lung`))) };
const diaphragmB = bounds(verts(byName('diaphragm')));

const manifest = {
  version: 1,
  source: 'BodyParts3D 3.0, (c) The Database Center for Life Science, CC BY 4.0. See ATTRIBUTION.md.',
  quant: { min: qmin.map((v) => +v.toFixed(5)), scale: qscale.map((v) => +v.toPrecision(7)) },
  layers: layersOut,
  bones: BONES.map(([name, joint, parent]) => ({ name, parent, pos: r3(J[joint]) })),
  joints: Object.fromEntries(Object.entries(J).map(([k, v]) => [k, r3(v)])),
  heart: { base: r3(base), apex: r3(apex), tricuspid: r3(TV), mitral: r3(MV) },
  lungs: { R: r3(lungCentre.R), L: r3(lungCentre.L) },
  diaphragm: { top: +diaphragmB.mx[1].toFixed(4), bottom: +diaphragmB.mn[1].toFixed(4) },
  routes: routes.map((r) => ({ name: r.name, share: r.share, switchRed: r.switchRed, switchBlue: r.switchBlue, ...pack(r.pts) })),
  drawn: drawn.map((d) => ({ kind: d.kind, ...pack(d.pts) })),
  parts: parts.map((p) => [p.name, p.layer]),
};
fs.writeFileSync(path.join(outDir, 'body.bin'), Buffer.concat(bin));
fs.writeFileSync(path.join(outDir, 'body.json'), JSON.stringify(manifest));
console.log('wrote', offset2, 'bytes of mesh data;', routes.length, 'blood routes;', ((Date.now() - t0) / 1000).toFixed(1) + 's');
console.log(JSON.stringify(manifest.joints));
