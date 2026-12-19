import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadBody, makeMaterial, setLayerMode, animUniforms, LAYER_INFO, setGroups } from './model.js';
import { Motion, MODES, heartPulse, groupLevels } from './motion.js';
import { infoFor } from './info.js';
import { closeupFor, openCloseup } from './closeup.js';
import { BloodFlow, makeDrawnVessels } from './blood.js';
import './style.css';

const $ = (s) => document.querySelector(s);
const canvas = $('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: !!window.__shot });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 50);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.minDistance = 0.25; controls.maxDistance = 7;
controls.target.set(0, 0.95, 0.08);
camera.position.set(0.9, 1.25, 3.4);

scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2630, 0.9));
const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
key.position.set(1.6, 3.2, 2.4); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2, bottom: -0.2, near: 0.5, far: 8 });
key.shadow.bias = -0.0004;
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fb4ff, 1.4); rim.position.set(-2, 2, -2.5); scene.add(rim);

// floor: a soft disc with a grid that slides under the feet when walking or running
const floorMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uOff: { value: 0 } },
  vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `varying vec2 vP; uniform float uOff;
    void main(){ float r = length(vP); float fade = smoothstep(2.2, 0.2, r);
      vec2 g = vec2(vP.x, vP.y + uOff) / 0.25; vec2 f = abs(fract(g) - 0.5);
      float line = smoothstep(0.03, 0.0, min(f.x, f.y) * 0.25 * 4.0 - 0.0);
      float l = 1.0 - smoothstep(0.0, 0.035, min(f.x, f.y));
      gl_FragColor = vec4(mix(vec3(0.16,0.18,0.24), vec3(0.45,0.55,0.75), l * 0.6), fade * (0.55 + 0.25 * l)); }`,
});
const floor = new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), floorMat);
floor.rotation.x = -Math.PI / 2; floor.position.y = -0.001; scene.add(floor);
const shadowCatcher = new THREE.Mesh(new THREE.CircleGeometry(2.4, 64), new THREE.ShadowMaterial({ opacity: 0.35 }));
shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.receiveShadow = true; scene.add(shadowCatcher);

const state = { modes: {}, meshes: {}, blood: null, motion: null, bones: null, ready: false, bloodOn: true };

const PRESETS = {
  whole: { label: 'Whole body', layers: { skin: 'ghost', muscles: 'on', skeleton: 'on', organs: 'on', heart: 'on', lungs: 'on', vessels: 'on', brain: 'on' }, blood: false, view: 'front' },
  muscles: { label: 'Muscles', layers: { skin: 'off', muscles: 'on', skeleton: 'on', organs: 'off', heart: 'off', lungs: 'off', vessels: 'off', brain: 'off' }, blood: false, view: 'front' },
  bones: { label: 'Bones', layers: { skin: 'ghost', muscles: 'off', skeleton: 'on', organs: 'off', heart: 'off', lungs: 'off', vessels: 'off', brain: 'off' }, blood: false, view: 'front' },
  organs: { label: 'Organs', layers: { skin: 'ghost', muscles: 'off', skeleton: 'ghost', organs: 'on', heart: 'on', lungs: 'on', vessels: 'on', brain: 'on' }, blood: false, view: 'torso' },
  circulation: { label: 'Heart & blood', layers: { skin: 'ghost', muscles: 'off', skeleton: 'ghost', organs: 'off', heart: 'on', lungs: 'ghost', vessels: 'on', brain: 'off' }, blood: true, view: 'front' },
  breathing: { label: 'Heart & lungs', layers: { skin: 'ghost', muscles: 'off', skeleton: 'ghost', organs: 'off', heart: 'on', lungs: 'on', vessels: 'off', brain: 'off' }, blood: false, view: 'chest' },
  brain: { label: 'Brain', layers: { skin: 'ghost', muscles: 'off', skeleton: 'ghost', organs: 'off', heart: 'off', lungs: 'off', vessels: 'off', brain: 'on' }, blood: false, view: 'head' },
};

const VIEWS = {
  front: { t: [0, 0.92, 0.08], p: [0.55, 1.15, 3.6] },
  side: { t: [0, 0.92, 0.08], p: [3.6, 1.1, 0.2] },
  back: { t: [0, 0.92, 0.08], p: [-0.5, 1.15, -3.4] },
  torso: { t: [0, 1.12, 0.1], p: [0.45, 1.25, 2.0] },
  chest: { t: [0.01, 1.2, 0.1], p: [0.35, 1.3, 1.35] },
  head: { t: [0, 1.53, 0.09], p: [0.3, 1.58, 0.75] },
  heart: { t: [0.01, 1.22, 0.11], p: [0.12, 1.25, 0.62] },
};
let fly = null;
function goView(name, instant) {
  const v = VIEWS[name];
  const to = { t: new THREE.Vector3(...v.t), p: new THREE.Vector3(...v.p) };
  if (instant) { controls.target.copy(to.t); camera.position.copy(to.p); fly = null; return; }
  fly = { from: { t: controls.target.clone(), p: camera.position.clone() }, to, k: 0 };
}

function setMode(layer, mode) {
  state.modes[layer] = mode;
  setLayerMode(state.meshes[layer] ?? [], mode);
  for (const m of state.meshes[layer] ?? []) m.castShadow = mode === 'on';
  // the limb vessels are simplified paths, so keep them out of sight while the muscles are solid
  for (const t of state.drawn ?? []) t.visible = state.modes.vessels !== 'off' && state.modes.muscles !== 'on';
  document.querySelectorAll(`[data-layer="${layer}"] button`).forEach((b) => b.classList.toggle('sel', b.dataset.mode === mode));
}
// an exercise lights its working muscles orange and its stretching muscles blue, and shows the muscle layer
function setMove(move) {
  const was = state.motion.mode;
  state.motion.setMode(move);
  document.querySelectorAll('#motion button').forEach((x) => x.classList.toggle('sel', x.dataset.move === move));
  const M = MODES[move];
  setGroups(state.meshes.muscles[0].geometry, state.manifest.parts, M.groups ?? []);
  animUniforms.uDim.value = M.ex ? 1 : 0;
  $('#excap').innerHTML = M.ex ? `<b>${M.label}</b> ${M.caption.replace(/^[^:]*: /, '')}<div class="key"><span class="sw o"></span>working <span class="sw b"></span>stretching</div>` : '';
  $('#excap').classList.toggle('show', !!M.ex);
  if (M.ex && !MODES[was].ex && state.modes.muscles !== 'on') applyPreset('muscles');
  if (M.ex && !MODES[was].ex) goView('side');
}
function setBlood(on) {
  state.bloodOn = on;
  if (state.blood) state.blood.points.visible = on;
  $('#bloodToggle').classList.toggle('sel', on);
}
function applyPreset(name) {
  const p = PRESETS[name];
  for (const [l, m] of Object.entries(p.layers)) setMode(l, m);
  setBlood(p.blood);
  goView(p.view);
  document.querySelectorAll('#presets button').forEach((b) => b.classList.toggle('sel', b.dataset.preset === name));
}

function buildUI() {
  if (window.innerWidth <= 760) document.body.classList.remove('panel-open');
  $('#presets').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button data-preset="${k}">${p.label}</button>`).join('');
  $('#presets').onclick = (e) => { const b = e.target.closest('button'); if (b) applyPreset(b.dataset.preset); };
  $('#layers').innerHTML = Object.entries(LAYER_INFO).map(([k, i]) => `
    <div class="row" data-layer="${k}"><span>${i.label}</span>
      <div class="seg"><button data-mode="on">On</button><button data-mode="ghost">See-through</button><button data-mode="off">Off</button></div></div>`).join('')
    + `<div class="row"><span>Blood flow</span><div class="seg"><button id="bloodToggle">Show</button></div></div>`;
  $('#layers').onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'bloodToggle') return setBlood(!state.bloodOn);
    const row = b.closest('[data-layer]'); if (row) setMode(row.dataset.layer, b.dataset.mode);
  };
  $('#motion').innerHTML = Object.entries(MODES).map(([k, m]) => `<button data-move="${k}"${m.ex ? ' class="ex"' : ''}>${m.label}</button>`).join('');
  $('#motion').onclick = (e) => { const b = e.target.closest('button'); if (b) setMove(b.dataset.move); };
  $('#views').innerHTML = ['front', 'side', 'back', 'chest', 'head'].map((v) => `<button data-view="${v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join('');
  $('#views').onclick = (e) => { const b = e.target.closest('button'); if (b) goView(b.dataset.view); };
  $('#speed').oninput = (e) => { state.motion.slow = +e.target.value; $('#speedVal').textContent = (+e.target.value).toFixed(2) + '×'; };
  $('#panelToggle').onclick = () => document.body.classList.toggle('panel-open');
}

// tap a part to see its name
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
$('#info').addEventListener('click', (e) => {
  if (e.target.closest('.close')) { $('#info').classList.remove('show'); animUniforms.uSel.value = -1; }
  const z = e.target.closest('.cells'); if (z) openCloseup(z.dataset.zoom, $('#zoom'));
});
let downAt = null;
canvas.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY, performance.now()]; });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || !state.ready) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  if (moved > 6 || performance.now() - downAt[2] > 400) return;
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  // solid layers first; see-through layers only if nothing solid is hit
  const pick = (mode) => Object.entries(state.meshes).filter(([l]) => state.modes[l] === mode).flatMap(([, ms]) => ms.filter((m) => m.geometry.userData.part));
  let hit = ray.intersectObjects(pick('on'), false)[0] ?? ray.intersectObjects(pick('ghost'), false)[0];
  if (!hit) { animUniforms.uSel.value = -1; $('#info').classList.remove('show'); return; }
  if (!hit.object.geometry.userData.part) return;
  const g = hit.object.geometry, id = g.userData.part[hit.face.a];
  const [name, layer] = state.manifest.parts[id];
  animUniforms.uSel.value = id;
  const about = infoFor(name);
  let now = '';
  const M = MODES[state.motion.mode];
  if (M.ex && layer === 'muscles') {
    const gi = hit.object.geometry.attributes.grp.array[hit.face.a];
    if (gi > 0) { const lv = groupLevels(state.motion.mode, state.motion.exPhase)[gi - 1] ?? [0, 0]; now = `<p class="now">${lv[1] > lv[0] ? 'Stretching' : 'Working'} in this ${M.label.toLowerCase()}: ${M.groups[gi - 1].name.replace(/ \(.*\)$/, '').toLowerCase()}.</p>`; }
  }
  $('#info').innerHTML = `<b>${name[0].toUpperCase() + name.slice(1)}</b><small>${LAYER_INFO[layer]?.label ?? layer}</small>${about ? `<p>${about}</p>` : ''}${now}${closeupFor(name) ? `<button class="cells" data-zoom="${closeupFor(name)}">See it up close</button>` : ''}<button class="close" aria-label="Close">×</button>`;
  $('#info').classList.add('show');
});

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 42 : 32;
  camera.updateProjectionMatrix();
  if (state.blood) state.blood.points.material.uniforms.uScale.value = (renderer.getPixelRatio() * h) / (2 * Math.tan((camera.fov * Math.PI) / 360));
}
window.addEventListener('resize', resize);

// small live trace of heartbeat and breathing
const trace = $('#trace').getContext('2d');
const hist = [];
function drawTrace(beat, breath) {
  hist.push([beat, breath]); if (hist.length > 160) hist.shift();
  const c = trace.canvas, W = c.width, H = c.height;
  trace.clearRect(0, 0, W, H);
  const line = (k, col, y0, amp) => { trace.strokeStyle = col; trace.lineWidth = 2; trace.beginPath();
    hist.forEach((h, i) => { const x = (i / 159) * W, y = y0 - h[k] * amp; i ? trace.lineTo(x, y) : trace.moveTo(x, y); }); trace.stroke(); };
  line(0, '#ff5a5a', H * 0.45, H * 0.35);
  line(1, '#7fb2ff', H * 0.95, H * 0.35);
}

async function start() {
  buildUI(); resize();
  const { manifest, layers } = await loadBody('./model/', (f) => { $('#bar').style.width = (f * 100).toFixed(0) + '%'; });
  state.manifest = manifest;

  // skeleton: bones at the joints, rest orientation lined up with the world axes
  const bones = {}, boneList = [];
  for (const b of manifest.bones) {
    const bone = new THREE.Bone(); bone.name = b.name;
    const par = b.parent ? manifest.bones.find((x) => x.name === b.parent).pos : [0, 0, 0];
    bone.position.set(b.pos[0] - par[0], b.pos[1] - par[1], b.pos[2] - par[2]);
    if (b.parent) bones[b.parent].add(bone);
    bones[b.name] = bone; boneList.push(bone);
  }
  const body = new THREE.Group(); scene.add(body);
  body.add(bones.pelvis); body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneList);
  state.bones = bones;

  // heart axis from the heart's own shape: the apex points down, forward and to the body's left
  const hp = layers.heart.attributes.position, hc = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < hp.count; i++) hc.add(q.fromBufferAttribute(hp, i)); hc.divideScalar(hp.count);
  const dir = new THREE.Vector3(0.55, -0.6, 0.45).normalize();
  let apex = hc.clone(), best = -Infinity;
  for (let i = 0; i < hp.count; i++) { q.fromBufferAttribute(hp, i); const d = q.clone().sub(hc).dot(dir); if (d > best) { best = d; apex.copy(q); } }
  animUniforms.uHeartApex.value.copy(apex);
  animUniforms.uHeartBase.value.copy(hc).addScaledVector(apex.clone().sub(hc), -0.55);
  animUniforms.uLungR.value.set(...manifest.lungs.R); animUniforms.uLungL.value.set(...manifest.lungs.L);
  animUniforms.uDiaTop.value = manifest.diaphragm.top; animUniforms.uDiaBottom.value = manifest.diaphragm.bottom;

  for (const [name, g] of Object.entries(layers)) {
    const mesh = new THREE.SkinnedMesh(g, makeMaterial(name));
    mesh.userData.layer = name;
    mesh.bind(skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = true;
    body.add(mesh);
    state.meshes[name] = [mesh];
  }
  const vmat = { artery: makeMaterial('vessels', 0xc8262b), vein: makeMaterial('vessels', 0x3a4fc4) };
  for (const d of makeDrawnVessels(manifest, skeleton)) {
    const m = new THREE.SkinnedMesh(d.geometry, vmat[d.kind]);
    m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false;
    body.add(m); state.meshes.vessels.push(m); (state.drawn ??= []).push(m);
  }

  state.motion = new Motion(bones, manifest);
  state.blood = new BloodFlow(manifest, boneList);
  scene.add(state.blood.points);
  resize();

  const params = new URLSearchParams(location.search);
  applyPreset(params.get('preset') ?? 'whole');
  for (const kv of (params.get('L') ?? '').split(',').filter(Boolean)) { const [l, md] = kv.split('.'); if (LAYER_INFO[l]) setMode(l, md); }
  const move = params.get('move') ?? 'stand';
  setMove(move);
  if (params.get('preset')) applyPreset(params.get('preset'));
  for (const kv of (params.get('L') ?? '').split(',').filter(Boolean)) { const [l, md] = kv.split('.'); if (LAYER_INFO[l]) setMode(l, md); }
  if (params.get('view')) goView(params.get('view'), true); else if (MODES[move].ex) goView('side', true); else goView(PRESETS[params.get('preset') ?? 'whole'].view, true);
  if (params.get('move')) { for (const k of Object.keys(state.motion.blend)) state.motion.blend[k] = k === move ? 1 : 0; state.motion.heartRate = MODES[move].heart; state.motion.breathRate = MODES[move].breath; }
  if (params.get('t')) { state.motion.phase = +params.get('t'); state.motion.exPhase = +params.get('t'); }
  if (params.get('zoom')) openCloseup(params.get('zoom'), $('#zoom'));
  if (params.get('hp')) state.motion.heartPhase = +params.get('hp');
  if (params.get('bp')) state.motion.breathPhase = +params.get('bp');
  $('#loading').classList.add('done');
  state.ready = true;
  window.__ready = true;
}

const clock = new THREE.Clock();
let floorOff = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (fly) {
    fly.k = Math.min(1, fly.k + dt * 1.6); const e = 1 - (1 - fly.k) ** 3;
    controls.target.lerpVectors(fly.from.t, fly.to.t, e); camera.position.lerpVectors(fly.from.p, fly.to.p, e);
    if (fly.k >= 1) fly = null;
  }
  controls.update();
  if (state.ready) {
    const m = state.motion;
    const { breathe } = m.update(window.__shot ? 0 : dt);
    const hb = heartPulse(m.heartPhase);
    animUniforms.uBeatA.value = hb.atria; animUniforms.uBeatV.value = hb.ventricles;
    animUniforms.uBreath.value = breathe;
    animUniforms.uTime.value += dt;
    const lv = groupLevels(m.mode, m.exPhase ?? 0);
    const ex = MODES[m.mode].ex ? m.blend[m.mode] : 0;
    for (let i = 0; i < 7; i++) animUniforms.uGrp.value[i + 1].set((lv[i]?.[0] ?? 0) * ex, (lv[i]?.[1] ?? 0) * ex);
    animUniforms.uDim.value = ex;
    if (state.bloodOn) state.blood.update(window.__shot ? 0.016 : dt * m.slow, m.heartRate, hb.ventricles);
    floorOff = (floorOff + dt * m.slow * m.groundSpeed) % 1000;
    floorMat.uniforms.uOff.value = floorOff;
    $('#hr').textContent = Math.round(m.heartRate);
    $('#br').textContent = Math.round(m.breathRate);
    drawTrace(hb.ventricles * 0.8 + hb.atria * 0.3, breathe);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
start().catch((e) => { $('#loading').innerHTML = `<p>Couldn't load the body model: ${e.message}</p>`; console.error(e); });
window.__state = state;
