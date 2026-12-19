// Procedural movement: standing, walking and running in place, plus heart and breathing rhythm.
import * as THREE from 'three';

const D = Math.PI / 180;
const bump = (p, a, b) => { // smooth 0..1..0 window between a and b (phase wraps)
  let x = (p - a) / (b - a); if (x < 0 || x > 1) return 0; return Math.sin(Math.PI * x) ** 2;
};

const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
const wave = (p) => 0.5 - 0.5 * Math.cos(2 * Math.PI * p); // 0 -> 1 -> 0 over one cycle

// group: which muscles an exercise works or stretches. side 'R' or 'L' limits it to one side of the body.
export const MODES = {
  stand: { label: 'Stand', freq: 0, heart: 66, breath: 12 },
  walk: { label: 'Walk', freq: 0.95, heart: 98, breath: 18, stride: 1.4 },
  run: { label: 'Run', freq: 1.45, heart: 152, breath: 32, stride: 2.3 },
  squat: {
    label: 'Squat', ex: true, freq: 0.28, heart: 112, breath: 22, plant: 'both',
    caption: 'Squat: orange muscles are working. The thighs and buttocks do most of it, the hamstrings and core steady you.',
    groups: [
      { name: 'Quadriceps (front of thigh)', re: /rectus femoris|vastus/ },
      { name: 'Buttocks', re: /gluteus maximus|gluteus medius/ },
      { name: 'Hamstrings and inner thigh', re: /biceps femoris|semitendinosus|semimembranosus|adductor magnus/ },
      { name: 'Core and lower back', re: /rectus abdominis|external oblique|internal oblique|iliocostalis|longissimus thoracis|spinalis thoracis/ },
      { name: 'Calves', re: /soleus|gastrocnemius/ },
    ],
  },
  calfraise: {
    label: 'Calf raise', ex: true, freq: 0.45, heart: 88, breath: 15,
    caption: 'Calf raise: the calves lift your whole body weight onto your toes.',
    groups: [
      { name: 'Calves', re: /soleus|gastrocnemius/ },
      { name: 'Front of shin (controls the way down)', re: /tibialis anterior/ },
    ],
  },
  curl: {
    label: 'Arm curl', ex: true, freq: 0.38, heart: 84, breath: 14,
    caption: 'Arm curl: the biceps and the muscles under it bend the elbow; the triceps lengthen on the back of the arm.',
    groups: [
      { name: 'Biceps and elbow flexors', re: /biceps brachii|brachialis|brachioradialis/ },
      { name: 'Triceps (stretching)', re: /triceps brachii/ },
    ],
  },
  quadstretch: {
    label: 'Thigh stretch', ex: true, freq: 0.12, heart: 72, breath: 10, plant: 'L',
    caption: 'Standing thigh stretch: blue muscles are stretching. The front of the right thigh and hip lengthen; the left leg works to balance.',
    groups: [
      { name: 'Right quadriceps and hip flexors (stretching)', re: /rectus femoris|vastus|psoas major|iliacus/, side: 'R' },
      { name: 'Left leg (balancing)', re: /gluteus medius|gluteus maximus|soleus|gastrocnemius|vastus/, side: 'L' },
    ],
  },
  hamstretch: {
    label: 'Toe touch', ex: true, freq: 0.1, heart: 72, breath: 10, plant: 'both',
    caption: 'Forward fold: blue muscles are stretching. The hamstrings, calves, buttocks and back muscles all lengthen.',
    groups: [
      { name: 'Hamstrings (stretching)', re: /biceps femoris|semitendinosus|semimembranosus/ },
      { name: 'Calves (stretching)', re: /gastrocnemius|soleus/ },
      { name: 'Buttocks and back (stretching)', re: /gluteus maximus|iliocostalis|longissimus|spinalis|semispinalis/ },
    ],
  },
  sidestretch: {
    label: 'Side stretch', ex: true, freq: 0.08, heart: 70, breath: 10, plant: 'both',
    caption: 'Side stretch: blue muscles are stretching. Leaning one way lengthens the latissimus and obliques on the other side.',
    groups: [
      { name: 'Left side: latissimus and obliques (stretching)', re: /latissimus dorsi|external oblique|internal oblique/, side: 'L' },
      { name: 'Right side: latissimus and obliques (stretching)', re: /latissimus dorsi|external oblique|internal oblique/, side: 'R' },
      { name: 'Shoulders (holding the arms up)', re: /deltoid|trapezius/ },
    ],
  },
};

// how hard each group of the current exercise works (x) and how far it stretches (y), 0 to 1, at phase p
export function groupLevels(mode, p) {
  const d = wave(p);
  switch (mode) {
    case 'squat': return [[0.35 + 0.65 * d, 0], [0.3 + 0.7 * d, 0], [0.25 + 0.45 * d, 0], [0.4, 0], [0.25 + 0.2 * d, 0]];
    case 'calfraise': { const up = rise(p); return [[0.3 + 0.7 * up, 0], [0.25 * (1 - up), 0]]; }
    case 'curl': { const f = curlFlex(p); return [[0.3 + 0.7 * f, 0], [0, 0.25 + 0.5 * f]]; }
    case 'quadstretch': return [[0, 0.95], [0.45, 0]];
    case 'hamstretch': { const h = hold(p); return [[0, h], [0, 0.8 * h], [0, 0.7 * h]]; }
    case 'sidestretch': { const b = Math.sin(2 * Math.PI * p); return [[0, Math.max(0, b)], [0, Math.max(0, -b)], [0.45, 0]]; }
    default: return [];
  }
}
const rise = (p) => ease(Math.min(1, Math.max(0, (p < 0.5 ? p : 1 - p) * 2.6 - 0.15)));
const curlFlex = (p) => ease(p < 0.45 ? p / 0.45 : p < 0.55 ? 1 : 1 - (p - 0.55) / 0.45);
// stretches ease in, hold, and ease out a little with the breath
const hold = (p) => 0.85 + 0.15 * Math.sin(2 * Math.PI * p);

export class Motion {
  constructor(bones, manifest) {
    this.b = bones; this.m = manifest;
    this.mode = 'stand'; this.blend = Object.fromEntries(Object.keys(MODES).map((k) => [k, k === 'stand' ? 1 : 0]));
    this.phase = 0; this.heartPhase = 0; this.breathPhase = 0;
    this.heartRate = 66; this.breathRate = 12; this.groundSpeed = 0;
    this.rest = Object.fromEntries(Object.entries(bones).map(([k, v]) => [k, v.position.clone()]));
    this.slow = 1;
    // heel and toe points on the sole of each foot, in the foot bone's frame
    this.sole = {};
    for (const S of ['R', 'L']) {
      const foot = manifest.bones.find((x) => x.name === 'foot' + S).pos;
      const ank = manifest.joints['ankle' + S], toe = manifest.joints['toe' + S];
      const pts = [[ank[0], 0, ank[2] - 0.045], [toe[0], 0, toe[2]], [(ank[0] + toe[0]) / 2, 0, (ank[2] + toe[2]) / 2]];
      this.sole[S] = pts.map((p) => ({ local: new THREE.Vector3(p[0] - foot[0], p[1] - foot[1], p[2] - foot[2]) }));
      (this.ankleLocal ??= {})[S] = new THREE.Vector3(ank[0] - foot[0], ank[1] - foot[1], ank[2] - foot[2]);
      (this.ankleRest ??= {})[S] = new THREE.Vector3(...ank);
    }
  }
  setMode(m) { if (m !== this.mode && MODES[m].ex) this.exPhase = 0; this.mode = m; }

  // pose for one movement at phase p (walk and run: 0 = right heel strike); angles in radians
  gait(kind, p) {
    const q = (p + 0.5) % 1; // left leg phase
    const A = {};
    if (kind === 'stand') {
      return { hipR: 0, hipL: 0, kneeR: 2 * D, kneeL: 2 * D, armR: 0, armL: 0, elbowR: 8 * D, elbowL: 8 * D, abd: 3 * D };
    }
    if (kind === 'squat') {
      const d = ease(wave(p) * 1.15); // a short pause at the bottom
      const tilt = (2 + 22 * d) * D, hip = (4 + 98 * d) * D, knee = (3 + 112 * d) * D;
      const ankle = tilt - hip + knee; // keeps the feet flat on the floor
      return { tilt, hipR: hip, hipL: hip, kneeR: knee, kneeL: knee, ankleR: ankle, ankleL: ankle, spineFlex: 6 * d * D, chestFlex: 4 * d * D,
        neckFlex: -12 * d * D, armR: (10 + 75 * d) * D, armL: (10 + 75 * d) * D, elbowR: 10 * D, elbowL: 10 * D, abd: 4 * D };
    }
    if (kind === 'calfraise') {
      const up = rise(p);
      return { hipR: 0, hipL: 0, kneeR: 2 * D, kneeL: 2 * D, ankleR: -32 * up * D, ankleL: -32 * up * D, armR: 0, armL: 0, elbowR: 15 * D, elbowL: 15 * D, abd: 12 * D };
    }
    if (kind === 'curl') {
      const f = curlFlex(p);
      return { hipR: 0, hipL: 0, kneeR: 3 * D, kneeL: 3 * D, armR: (4 + 10 * f) * D, armL: (4 + 10 * f) * D, elbowR: (8 + 130 * f) * D, elbowL: (8 + 130 * f) * D, abd: 6 * D };
    }
    if (kind === 'quadstretch') {
      const s = 0.04 * Math.sin(2 * Math.PI * p);
      return { hipR: (-14 + 8 * s) * D, kneeR: 158 * D, ankleR: -35 * D, hipL: 2 * D, kneeL: 4 * D, ankleL: 2 * D,
        armR: -58 * D, elbowR: 22 * D, armL: 10 * D, elbowL: 12 * D, abdL: 72 * D, abd: 4 * D, sway: 2 * D };
    }
    if (kind === 'hamstretch') {
      const h = hold(p);
      const tilt = 72 * h * D;
      return { tilt, hipR: tilt, hipL: tilt, kneeR: 2 * D, kneeL: 2 * D, ankleR: tilt - tilt, ankleL: 0, spineFlex: 14 * h * D, chestFlex: 12 * h * D,
        neckFlex: 10 * h * D, armR: (12 + 108 * h) * D, armL: (12 + 108 * h) * D, elbowR: 6 * D, elbowL: 6 * D, abd: 2 * D };
    }
    if (kind === 'sidestretch') {
      const bend = 24 * Math.sin(2 * Math.PI * p) * D;
      return { hipR: 0, hipL: 0, kneeR: 2 * D, kneeL: 2 * D, armR: 0, armL: 0, elbowR: 12 * D, elbowL: 12 * D, abd: 0,
        abdR: 165 * D, abdL: 165 * D, sideBend: bend };
    }
    const walk = kind === 'walk';
    const hip = (x) => (walk ? 8 + 20 * Math.cos(2 * Math.PI * x) : 12 + 34 * Math.cos(2 * Math.PI * x)) * D;
    const knee = (x) => (walk ? 4 + 15 * bump(x, 0, 0.35) + 58 * bump(x, 0.5, 0.95) : 8 + 35 * bump(x, 0, 0.4) + 105 * bump(x, 0.45, 0.95)) * D;
    const ankle = (x) => (walk ? 10 * bump(x, 0.1, 0.5) - 18 * bump(x, 0.5, 0.75) + 4 * bump(x, 0.75, 1) : 15 * bump(x, 0.05, 0.4) - 25 * bump(x, 0.4, 0.7)) * D;
    const arm = (x) => -(walk ? 18 : 40) * Math.cos(2 * Math.PI * x) * D;
    A.hipR = hip(p); A.hipL = hip(q); A.kneeR = knee(p); A.kneeL = knee(q); A.ankleR = ankle(p); A.ankleL = ankle(q);
    A.armR = arm(p); A.armL = arm(q);
    A.elbowR = (walk ? 18 + 10 * Math.sin(2 * Math.PI * p) : 88 + 12 * Math.sin(2 * Math.PI * p)) * D;
    A.elbowL = (walk ? 18 + 10 * Math.sin(2 * Math.PI * q) : 88 + 12 * Math.sin(2 * Math.PI * q)) * D;
    A.lean = (walk ? 3 : 10) * D;
    A.twist = (walk ? 5 : 9) * Math.sin(2 * Math.PI * p) * D;
    A.sway = (walk ? 3 : 2) * Math.sin(2 * Math.PI * p) * D;
    A.abd = (walk ? 5 : 10) * D;
    return A;
  }

  update(dt) {
    dt *= this.slow;
    const target = MODES[this.mode];
    for (const k of Object.keys(this.blend)) this.blend[k] += ((k === this.mode ? 1 : 0) - this.blend[k]) * Math.min(1, dt * 2.5);
    // walk and run share one phase; an exercise keeps its own, starting from the top of the movement
    const freq = MODES.walk.freq * this.blend.walk + MODES.run.freq * this.blend.run;
    this.phase = (this.phase + dt * freq) % 1;
    this.exPhase = ((this.exPhase ?? 0) + dt * (MODES[this.mode].ex ? MODES[this.mode].freq : 0)) % 1;
    this.groundSpeed = MODES.walk.stride * MODES.walk.freq * this.blend.walk + MODES.run.stride * MODES.run.freq * this.blend.run;
    // heart and breathing follow the effort, with a lag like the real thing
    this.heartRate += (target.heart - this.heartRate) * Math.min(1, dt * 0.25);
    this.breathRate += (target.breath - this.breathRate) * Math.min(1, dt * 0.35);
    this.heartPhase = (this.heartPhase + dt * this.heartRate / 60) % 1;
    this.breathPhase = (this.breathPhase + dt * this.breathRate / 60) % 1;

    // blend gaits
    const poses = Object.keys(this.blend).filter((k) => this.blend[k] > 0.001).map((k) => [this.gait(k, MODES[k].ex ? this.exPhase : this.phase), this.blend[k]]);
    const A = {}; for (const [pose, w] of poses) for (const [k, v] of Object.entries(pose)) A[k] = (A[k] ?? 0) + v * w;

    const b = this.b;
    for (const k of Object.keys(b)) { b[k].rotation.set(0, 0, 0); b[k].position.copy(this.rest[k]); }
    const breathe = 0.5 - 0.5 * Math.cos(2 * Math.PI * this.breathPhase);
    const g = (k) => A[k] ?? 0;
    b.pelvis.rotation.set(g('tilt'), g('twist') * 0.6, g('sway') * 0.5);
    b.spine.rotation.set(g('lean') * 0.4 + g('spineFlex'), -g('twist') * 0.3, -g('sway') * 0.3 + g('sideBend') * 0.4);
    b.chest.rotation.set(g('lean') * 0.6 + g('chestFlex') - breathe * 0.01, -g('twist') * 0.6, -g('sway') * 0.3 + g('sideBend') * 0.6);
    b.neck.rotation.set(-g('lean') * 0.5 + g('neckFlex'), g('twist') * 0.4, -g('sideBend') * 0.3);
    b.head.rotation.set(-g('lean') * 0.4 + breathe * 0.01, g('twist') * 0.3, 0);
    for (const S of ['R', 'L']) {
      const m = S === 'R' ? -1 : 1;
      b['thigh' + S].rotation.set(-g('hip' + S), 0, 0);
      b['shin' + S].rotation.set(g('knee' + S), 0, 0);
      b['foot' + S].rotation.set(-g('ankle' + S), 0, 0);
      b['upperarm' + S].rotation.set(-g('arm' + S) - g('lean') * 0.5, 0, m * (g('abd') + g('abd' + S)));
      b['forearm' + S].rotation.set(-g('elbow' + S), 0, 0);
      b['hand' + S].rotation.set(0, 0, 0);
    }
    // keep the lowest point of either sole on the ground
    b.pelvis.updateMatrixWorld(true);
    let low = Infinity;
    for (const S of ['R', 'L']) {
      for (const p of this.sole[S]) { _v.copy(p.local); b['foot' + S].localToWorld(_v); low = Math.min(low, _v.y); }
    }
    if (Number.isFinite(low)) { b.pelvis.position.y -= low; b.pelvis.updateMatrixWorld(true); }
    // exercises keep the standing foot or feet where they were, so the hips move back in a squat
    let wBoth = 0, wL = 0;
    for (const [k, w] of Object.entries(this.blend)) { if (MODES[k].plant === 'both') wBoth += w; else if (MODES[k].plant === 'L') wL += w; }
    if (wBoth + wL > 0.001) {
      const ank = {};
      for (const S of ['R', 'L']) { _v.copy(this.ankleLocal[S]); b['foot' + S].localToWorld(_v); ank[S] = _v.clone().sub(this.ankleRest[S]); }
      const dx = wBoth * (ank.R.x + ank.L.x) / 2 + wL * ank.L.x, dz = wBoth * (ank.R.z + ank.L.z) / 2 + wL * ank.L.z;
      b.pelvis.position.x -= dx; b.pelvis.position.z -= dz; b.pelvis.updateMatrixWorld(true);
    }
    return { breathe };
  }

}

const _v = new THREE.Vector3();

// heart: atrial squeeze then ventricular squeeze within each beat
export function heartPulse(phase) {
  return { atria: bump(phase, 0.0, 0.14), ventricles: bump(phase, 0.16, 0.5) };
}
