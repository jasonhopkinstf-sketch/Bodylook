// Minimal binary/ASCII STL reader that welds duplicate vertices into an indexed mesh.
import fs from 'node:fs';

export function readStl(file) {
  const buf = fs.readFileSync(file);
  const isAscii = buf.slice(0, 5).toString() === 'solid' && buf.indexOf('facet', 0) !== -1 && buf.length !== 84 + buf.readUInt32LE(80) * 50;
  let tris = [];
  if (isAscii) {
    const txt = buf.toString();
    const re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g;
    let m; while ((m = re.exec(txt))) tris.push(+m[1], +m[2], +m[3]);
  } else {
    const n = buf.readUInt32LE(80);
    tris = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      for (let v = 0; v < 9; v++) tris[i * 9 + v] = buf.readFloatLE(o + v * 4);
    }
  }
  // weld
  const map = new Map(); const pos = []; const idx = new Uint32Array(tris.length / 3);
  for (let i = 0; i < tris.length; i += 3) {
    const k = (Math.round((tris[i] + 2000) * 20) * 131072 + Math.round((tris[i + 1] + 2000) * 20)) * 131072 + Math.round((tris[i + 2] + 2000) * 20);
    let id = map.get(k);
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(tris[i], tris[i + 1], tris[i + 2]); }
    idx[i / 3] = id;
  }
  return { positions: new Float32Array(pos), indices: idx };
}

export function bbox(p) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], p[i + a]); mx[a] = Math.max(mx[a], p[i + a]); }
  return { min: mn, max: mx };
}
