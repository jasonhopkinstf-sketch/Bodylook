// Cell close-ups: small animated drawings of what happens inside a few organs, opened from a tapped part.
// They are simplified illustrations, not to scale.

const TAU = Math.PI * 2;

export const CLOSEUPS = {
  alveolus: {
    title: 'Inside the lung: an air sac',
    match: /lung|bronch/,
    text: 'Each breath fills about 300 million air sacs. Oxygen (white) crosses a wall far thinner than a sheet of paper into the red blood cells squeezing through the capillary, which turn bright red. Carbon dioxide (grey) goes the other way and is breathed out.',
    draw: drawAlveolus,
  },
  sarcomere: {
    title: 'Inside a muscle fibre: sliding filaments',
    match: /muscle|rectus|vastus|gluteus|biceps|triceps|deltoid|pectoral|gastrocnem|soleus|latissimus|oblique|trapezius|brachi|semitend|semimem|adductor|tibialis|sartorius|psoas|iliacus|longissimus|iliocostalis|spinalis/,
    text: 'A muscle fibre is made of millions of repeating units called sarcomeres. When a nerve signal arrives, the myosin heads (orange) grab the thin actin strands (pink) and pull them towards the middle, so every unit shortens a little and the whole muscle contracts. Each pull uses energy from ATP.',
    draw: drawSarcomere,
  },
  villus: {
    title: 'Inside the small intestine: a villus',
    match: /duodenum|jejunum|ileum|intestin/,
    text: 'The gut lining is covered in finger-like villi. Digested food (small dots) is taken in by the lining cells and passed into tiny blood vessels inside each villus, which carry it to the liver.',
    draw: drawVillus,
  },
  synapse: {
    title: 'Inside the brain: a synapse',
    match: /gyrus|lobe|cortex|cerebell|hippocampus|thalamus|amygdala|brain|caudate|putamen|pallidus|white matter|corpus callosum/,
    text: 'Nerve cells pass signals across a tiny gap called a synapse. An electrical pulse runs down the first cell, which releases chemical messengers (yellow) that cross the gap and switch on the next cell. Your brain has around 100 trillion of these connections.',
    draw: drawSynapse,
  },
};

export function closeupFor(name) {
  const n = name.toLowerCase();
  if (/coronary|cardiac vein|artery|vein|valve/.test(n)) return null;
  for (const [k, c] of Object.entries(CLOSEUPS)) if (c.match.test(n)) return k;
  return null;
}

let raf = 0;
export function openCloseup(key, el) {
  const c = CLOSEUPS[key];
  el.innerHTML = `<div class="zbox"><button class="close" aria-label="Close">×</button><h3>${c.title}</h3><canvas width="640" height="400"></canvas><p>${c.text}</p><small>Simplified drawing, not to scale.</small></div>`;
  el.classList.add('show');
  const cv = el.querySelector('canvas'), g = cv.getContext('2d');
  const t0 = performance.now();
  cancelAnimationFrame(raf);
  const tick = (now) => { c.draw(g, cv.width, cv.height, (now - t0) / 1000); raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);
  const close = () => { cancelAnimationFrame(raf); el.classList.remove('show'); el.innerHTML = ''; };
  el.querySelector('.close').onclick = close;
  el.onclick = (e) => { if (e.target === el) close(); };
}

// ---- drawings ------------------------------------------------------------------------------------------------------

function bg(g, w, h, a, b) {
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, a); gr.addColorStop(1, b);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
const rnd = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };

function drawAlveolus(g, w, h, t) {
  bg(g, w, h, '#1b1420', '#120d16');
  const cx = w * 0.42, cy = h * 0.5, breath = 0.5 - 0.5 * Math.cos(t * TAU / 4), R = 120 + 14 * breath;
  // capillary wrapping round the sac
  g.lineCap = 'round';
  const path = (s) => { const a = -2.4 + s * 4.8; return [cx + Math.cos(a) * (R + 26), cy + Math.sin(a) * (R + 26)]; };
  g.strokeStyle = '#5a1d28'; g.lineWidth = 34; g.beginPath();
  for (let s = 0; s <= 1.001; s += 0.02) { const [x, y] = path(s); s ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  // the air sac
  const gr = g.createRadialGradient(cx - 30, cy - 30, 10, cx, cy, R);
  gr.addColorStop(0, '#f6d7dc'); gr.addColorStop(1, '#d99aa6');
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
  g.strokeStyle = '#f3c2cb'; g.lineWidth = 3; g.stroke();
  // airway coming in
  g.fillStyle = '#d99aa6'; g.fillRect(cx - 22, cy - R - 90, 44, 92);
  // oxygen in from the airway, out to the cells; carbon dioxide the other way
  for (let i = 0; i < 26; i++) {
    const p = (t * 0.22 + rnd(i)) % 1, ang = -2.4 + rnd(i + 9) * 4.8;
    const r = p < 0.5 ? (p / 0.5) * R * 0.9 : R * 0.9 + ((p - 0.5) / 0.5) * 36;
    const x0 = cx + (rnd(i + 3) - 0.5) * 20, y0 = cy - R - 70;
    const k = Math.min(1, p * 2.2);
    const x = (1 - k) * x0 + k * (cx + Math.cos(ang) * r), y = (1 - k) * y0 + k * (cy + Math.sin(ang) * r);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, 3.2, 0, TAU); g.fill();
  }
  for (let i = 0; i < 12; i++) {
    const p = (t * 0.18 + rnd(i + 40)) % 1, ang = -2.4 + rnd(i + 50) * 4.8;
    const r = R + 30 - p * (R + 30), x = cx + Math.cos(ang) * r * (1 - p * 0.2), y = cy + Math.sin(ang) * r - p * p * (R + 60);
    g.fillStyle = '#9aa0aa'; g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
  }
  // red blood cells moving along the capillary, darker before the sac and bright after it
  for (let i = 0; i < 14; i++) {
    const s = (t * 0.08 + i / 14) % 1, [x, y] = path(s);
    const col = s < 0.35 ? '#6d2238' : s < 0.65 ? '#a3202e' : '#e2242b';
    g.fillStyle = col; g.beginPath(); g.ellipse(x, y, 11, 7, s * 6, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x, y, 4, 2.5, s * 6, 0, TAU); g.fill();
  }
  g.fillStyle = '#5a2430'; g.font = '15px system-ui, sans-serif'; g.fillText('air sac', cx - 24, cy + 6);
  label(g, 'capillary', cx + R + 50, cy + 70);
  key(g, w, [['#ffffff', 'oxygen'], ['#9aa0aa', 'carbon dioxide'], ['#e2242b', 'blood cell']]);
}

function drawSarcomere(g, w, h, t) {
  bg(g, w, h, '#1d1214', '#140c0e');
  const c = 0.5 - 0.5 * Math.cos(t * TAU / 2.6); // contraction 0..1
  const mid = w / 2, half = 250 - 70 * c, top = 110, bot = 290;
  // Z lines
  g.fillStyle = '#e8dccf';
  g.fillRect(mid - half - 4, top - 20, 8, bot - top + 40); g.fillRect(mid + half - 4, top - 20, 8, bot - top + 40);
  label(g, 'Z line', mid - half - 22, top - 30); label(g, 'Z line', mid + half - 22, top - 30);
  const rows = 5;
  for (let r = 0; r < rows; r++) {
    const y = top + (r + 0.5) * (bot - top) / rows;
    // actin from each Z line
    g.strokeStyle = '#f08aa0'; g.lineWidth = 4;
    for (const dy of [-13, 13]) {
      g.beginPath(); g.moveTo(mid - half, y + dy); g.lineTo(mid - 40 + 20 * c, y + dy); g.stroke();
      g.beginPath(); g.moveTo(mid + half, y + dy); g.lineTo(mid + 40 - 20 * c, y + dy); g.stroke();
    }
    // myosin in the middle, with heads that pull
    g.strokeStyle = '#c96a1b'; g.lineWidth = 9; g.beginPath(); g.moveTo(mid - 150, y); g.lineTo(mid + 150, y); g.stroke();
    for (let k = 0; k < 9; k++) {
      for (const side of [-1, 1]) {
        const x = mid + side * (25 + k * 14);
        const swing = Math.sin(t * TAU * 1.6 + k * 0.9 + r) * 0.5 + 0.5;
        for (const dy of [-1, 1]) {
          g.strokeStyle = '#f7a54a'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y + dy * 4);
          g.lineTo(x - side * (4 + 6 * swing), y + dy * 12); g.stroke();
        }
      }
    }
  }
  label(g, 'myosin', mid - 26, bot + 34); label(g, 'actin', mid - half + 40, bot + 34);
  g.fillStyle = '#c9b3a6'; g.font = '15px system-ui, sans-serif';
  g.fillText(c > 0.5 ? 'contracting: the unit shortens' : 'relaxing: the unit lengthens', 20, h - 20);
}

function drawVillus(g, w, h, t) {
  bg(g, w, h, '#1e1712', '#120e0b');
  const base = h - 60;
  for (let v = 0; v < 3; v++) {
    const x = 140 + v * 180, sway = Math.sin(t * 1.2 + v) * 6;
    g.fillStyle = '#d9a37a'; g.beginPath();
    g.moveTo(x - 45, base); g.bezierCurveTo(x - 48 + sway, 140, x - 30 + sway, 80, x + sway, 80);
    g.bezierCurveTo(x + 30 + sway, 80, x + 48 + sway, 140, x + 45, base); g.fill();
    // blood vessels inside
    g.strokeStyle = '#c62a2a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 18, base); g.quadraticCurveTo(x - 20 + sway, 120, x + sway, 110); g.stroke();
    g.strokeStyle = '#4a5fd0'; g.beginPath(); g.moveTo(x + 18, base); g.quadraticCurveTo(x + 20 + sway, 120, x + sway, 110); g.stroke();
    // nutrients going in and down the vessel
    for (let i = 0; i < 9; i++) {
      const p = (t * 0.25 + rnd(i + v * 20)) % 1, side = rnd(i + 5 + v) < 0.5 ? -1 : 1;
      let px, py;
      if (p < 0.45) { const k = p / 0.45; px = x + side * (90 - 60 * k) + sway; py = 120 + rnd(i + v) * 120; }
      else { const k = (p - 0.45) / 0.55; px = x + 18 * side * k + sway * (1 - k); py = 120 + rnd(i + v) * 120 + k * (base - 120 - rnd(i + v) * 120); }
      g.fillStyle = ['#ffe17a', '#8fe08a', '#f5f5f5'][i % 3]; g.beginPath(); g.arc(px, py, 3.5, 0, TAU); g.fill();
    }
  }
  g.fillStyle = '#7a4e36'; g.fillRect(0, base, w, h - base);
  label(g, 'villus', 120, 70); label(g, 'to the liver', w - 130, base + 30);
  key(g, w, [['#ffe17a', 'sugars'], ['#8fe08a', 'amino acids'], ['#f5f5f5', 'fats']]);
}

function drawSynapse(g, w, h, t) {
  bg(g, w, h, '#12141f', '#0b0c14');
  const gap = w / 2;
  // first cell (left) and next cell (right)
  g.fillStyle = '#6c7bd6'; g.beginPath(); g.moveTo(0, 120); g.lineTo(gap - 70, 140); g.quadraticCurveTo(gap - 12, 200, gap - 70, 260); g.lineTo(0, 280); g.fill();
  g.fillStyle = '#7fc2b0'; g.beginPath(); g.moveTo(w, 110); g.lineTo(gap + 50, 130); g.quadraticCurveTo(gap + 18, 200, gap + 50, 270); g.lineTo(w, 290); g.fill();
  // electrical pulse arriving
  const cyc = (t / 2.2) % 1, pulseX = cyc < 0.45 ? (cyc / 0.45) * (gap - 40) : -100;
  const gl = g.createRadialGradient(pulseX, 200, 0, pulseX, 200, 50); gl.addColorStop(0, 'rgba(255,255,255,0.9)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gl; g.fillRect(pulseX - 50, 150, 100, 100);
  // messengers released after the pulse arrives, crossing the gap
  for (let i = 0; i < 40; i++) {
    const p = (cyc - 0.45 - rnd(i) * 0.15) / 0.4;
    if (p < 0 || p > 1) continue;
    const y = 160 + rnd(i + 7) * 80, x = gap - 30 + p * 60 + Math.sin(i + t * 8) * 2;
    g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
  }
  // receptors light up on the next cell
  const on = cyc > 0.7 && cyc < 0.95;
  for (let r = 0; r < 6; r++) { g.fillStyle = on ? '#ffffff' : '#3d6f62'; g.fillRect(gap + 22 + (r % 2) * 3, 162 + r * 14, 8, 8); }
  label(g, 'nerve cell', 30, 110); label(g, 'next cell', w - 110, 100); label(g, 'gap', gap - 14, 300);
  key(g, w, [['#ffffff', 'electrical pulse'], ['#ffd34d', 'chemical messenger']]);
}

function label(g, s, x, y) { g.fillStyle = '#e8e2dc'; g.font = '15px system-ui, sans-serif'; g.fillText(s, x, y); }
function key(g, w, items) {
  g.font = '13px system-ui, sans-serif';
  let x = w - 12;
  for (const [c, s] of items.slice().reverse()) {
    const tw = g.measureText(s).width; x -= tw;
    g.fillStyle = '#c9c2bb'; g.fillText(s, x, 24); x -= 16;
    g.fillStyle = c; g.beginPath(); g.arc(x + 6, 19, 5, 0, TAU); g.fill(); x -= 16;
  }
}
