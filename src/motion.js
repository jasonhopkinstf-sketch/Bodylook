// Procedural movement: standing, walking and running in place, plus heart and breathing rhythm.
import * as THREE from 'three';

const D = Math.PI / 180;
const bump = (p, a, b) => { // smooth 0..1..0 window between a and b (phase wraps)
  let x = (p - a) / (b - a); if (x < 0 || x > 1) return 0; return Math.sin(Math.PI * x) ** 2;
};

export const MODES = {
  stand: { label: 'Stand', freq: 0, heart: 66, breath: 12 },
  walk: { label: 'Walk', freq: 0.95, heart: 98, breath: 18, stride: 1.4 },
  run: { label: 'Run', freq: 1.45, heart: 152, breath: 32, stride: 2.3 },
};

export class Motion {
  constructor(bones, manifest) {
    this.b = bones; this.m = manifest;
    this.mode = 'stand'; this.blend = { stand: 1, walk: 0, run: 0 };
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
    }
  }
  setMode(m) { this.mode = m; }

  // pose for one gait at phase p (0 = right heel strike); returns angles in radians
  gait(kind, p) {
    const q = (p + 0.5) % 1; // left leg phase
    const A = {};
    if (kind === 'stand') {
      return { lean: 0, twist: 0, sway: 0, hipR: 0, hipL: 0, kneeR: 2 * D, kneeL: 2 * D, ankleR: 0, ankleL: 0, armR: 0, armL: 0, elbowR: 8 * D, elbowL: 8 * D, abd: 3 * D };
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
    const freq = MODES.walk.freq * this.blend.walk + MODES.run.freq * this.blend.run;
    this.phase = (this.phase + dt * freq) % 1;
    this.groundSpeed = MODES.walk.stride * MODES.walk.freq * this.blend.walk + MODES.run.stride * MODES.run.freq * this.blend.run;
    // heart and breathing follow the effort, with a lag like the real thing
    this.heartRate += (target.heart - this.heartRate) * Math.min(1, dt * 0.25);
    this.breathRate += (target.breath - this.breathRate) * Math.min(1, dt * 0.35);
    this.heartPhase = (this.heartPhase + dt * this.heartRate / 60) % 1;
    this.breathPhase = (this.breathPhase + dt * this.breathRate / 60) % 1;

    // blend gaits
    const poses = Object.keys(this.blend).map((k) => [this.gait(k, this.phase), this.blend[k]]);
    const A = {}; for (const [pose, w] of poses) for (const [k, v] of Object.entries(pose)) A[k] = (A[k] ?? 0) + v * w;

    const b = this.b;
    for (const k of Object.keys(b)) { b[k].rotation.set(0, 0, 0); b[k].position.copy(this.rest[k]); }
    const breathe = 0.5 - 0.5 * Math.cos(2 * Math.PI * this.breathPhase);
    b.pelvis.rotation.set(0, A.twist * 0.6, A.sway * 0.5);
    b.spine.rotation.set(A.lean * 0.4, -A.twist * 0.3, -A.sway * 0.3);
    b.chest.rotation.set(A.lean * 0.6 - breathe * 0.01, -A.twist * 0.6, -A.sway * 0.3);
    b.neck.rotation.set(-A.lean * 0.5, A.twist * 0.4, 0);
    b.head.rotation.set(-A.lean * 0.4 + breathe * 0.01, A.twist * 0.3, 0);
    for (const S of ['R', 'L']) {
      const m = S === 'R' ? -1 : 1;
      b['thigh' + S].rotation.set(-A['hip' + S], 0, 0);
      b['shin' + S].rotation.set(A['knee' + S], 0, 0);
      b['foot' + S].rotation.set(-A['ankle' + S], 0, 0);
      b['upperarm' + S].rotation.set(-A['arm' + S] - A.lean * 0.5, 0, m * A.abd);
      b['forearm' + S].rotation.set(-A['elbow' + S], 0, 0);
      b['hand' + S].rotation.set(0, 0, 0);
    }
    // keep the lowest point of either sole on the ground
    b.pelvis.updateMatrixWorld(true);
    let low = Infinity;
    for (const S of ['R', 'L']) {
      for (const p of this.sole[S]) { _v.copy(p.local); b['foot' + S].localToWorld(_v); low = Math.min(low, _v.y); }
    }
    if (Number.isFinite(low)) { b.pelvis.position.y -= low; b.pelvis.updateMatrixWorld(true); }
    return { breathe };
  }

}

const _v = new THREE.Vector3();

// heart: atrial squeeze then ventricular squeeze within each beat
export function heartPulse(phase) {
  return { atria: bump(phase, 0.0, 0.14), ventricles: bump(phase, 0.16, 0.5) };
}
