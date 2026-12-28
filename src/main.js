import './style.css';
import { AM_MIN_KHZ, AM_MAX_KHZ, clampFrequency } from './amDial.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createRC1091Model } from './rc1091Model.js';
import { createWoodTableTextures } from './textures.js';
import { AM_STATIONS, RadioAudioEngine } from './radioAudio.js';

// ---------- Renderer & Scene ----------
const canvas = document.getElementById('scene-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeae4db);
scene.fog = new THREE.Fog(0xeae4db, 42, 95);

// Studio environment reflections for glossy black plastic, chrome hanger & crystal lens
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.65;

// ---------- Camera & Controls ----------
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.2, 200);
camera.zoom = Math.min(1, camera.aspect / 1.18);
camera.updateProjectionMatrix();
camera.position.set(17.5, 13.0, 31.0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.set(0, 7.2, 0.5);
controls.minDistance = 11;
controls.maxDistance = 56;
controls.maxPolarAngle = Math.PI * 0.94; // allow viewing underside with Base preset

// ---------- Studio Lighting ----------
const hemiLight = new THREE.HemisphereLight(0xfffaf0, 0x8b7355, 0.82);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.25);
keyLight.position.set(18, 28, 22);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 6;
keyLight.shadow.camera.far = 75;
keyLight.shadow.camera.left = -22;
keyLight.shadow.camera.right = 22;
keyLight.shadow.camera.top = 22;
keyLight.shadow.camera.bottom = -22;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xdce8f8, 1.05);
rimLight.position.set(-20, 14, -18);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0xfff0dc, 0.65);
fillLight.position.set(-16, 10, 18);
scene.add(fillLight);

// ---------- Day / Nite ----------
const THEMES = {
  day: {
    background: new THREE.Color(0xeae4db),
    key: new THREE.Color(0xfff5e4),
    hemi: 0.82, keyI: 2.25, rim: 1.05, fill: 0.65, env: 0.65, glow: 0,
  },
  nite: {
    background: new THREE.Color(0x0d1220),
    key: new THREE.Color(0x9db8f0), // moonlight
    hemi: 0.08, keyI: 0.3, rim: 0.28, fill: 0.05, env: 0.09, glow: 1,
  },
};
let niteAmount = 0; // 0 = day, 1 = nite, eased in the animation loop

function applyNiteAmount(t) {
  const { day, nite } = THEMES;
  const mix = (key) => THREE.MathUtils.lerp(day[key], nite[key], t);
  scene.background.lerpColors(day.background, nite.background, t);
  scene.fog.color.copy(scene.background);
  keyLight.color.lerpColors(day.key, nite.key, t);
  hemiLight.intensity = mix('hemi');
  keyLight.intensity = mix('keyI');
  rimLight.intensity = mix('rim');
  fillLight.intensity = mix('fill');
  scene.environmentIntensity = mix('env');
  radio.controls.setDialGlow(mix('glow'));
}

// ---------- Warm Wood Tabletop ----------
const { map: woodMap, roughnessMap: woodRough } = createWoodTableTextures();
const tableMat = new THREE.MeshStandardMaterial({
  map: woodMap,
  roughnessMap: woodRough,
  roughness: 0.72,
  metalness: 0.02,
});
const tableGeo = new THREE.CylinderGeometry(42, 42, 1.2, 64);
const table = new THREE.Mesh(tableGeo, tableMat);
table.position.y = -0.6;
table.receiveShadow = true;
scene.add(table);

// ---------- Build the Panasonic RC-1091 "Spencer" ----------
const radio = createRC1091Model();
scene.add(radio.root);

// ---------- Audio Engine ----------
const audio = new RadioAudioEngine();

// ---------- Interactive State ----------
// Remember the visitor's Day/Nite choice (storage can be blocked, so fail quietly)
function loadNite() {
  try {
    return localStorage.getItem('clock-radio-theme') === 'nite';
  } catch {
    return false;
  }
}

const nowDate = new Date();
const state = {
  // Start with current local clock time (plus live ticking!)
  clockMinutes: nowDate.getHours() * 60 + nowDate.getMinutes(),
  clockSeconds: nowDate.getSeconds(),
  alarmMinutes: 7 * 60 + 30,
  mode: 'OFF',            // 'AUTO' | 'OFF' | 'ON'
  freq: 1000,             // kHz (525..1605), starts at 1000
  volume: 0.55,           // 0..1
  setTarget: 'TIME',      // 'TIME' (pushed in) | 'ALARM' (pulled out)
  rearKnobAngle: 0,
  hangerOpen: false,
  hangerAngle: 0,
  nite: loadNite(),
  alarming: false,
  alarmLastTriggeredMin: -1,
};

// Apply initial visual state
radio.controls.setClockHands(state.clockMinutes, state.clockSeconds);
radio.controls.setAlarmHand(state.alarmMinutes);
radio.controls.setFrequency(state.freq);
radio.controls.setVolumeKnob(state.volume);
radio.controls.setModeKnob(state.mode);
radio.controls.setRearKnobPulled(false);

// ---------- DOM References ----------
const elTime = document.getElementById('readout-time');
const elAlarm = document.getElementById('readout-alarm');
const elMode = document.getElementById('readout-mode');
const elFreq = document.getElementById('readout-freq');
const elStation = document.getElementById('readout-station');
const elKablBtn = document.getElementById('btn-kabl');
const elStationListen = document.getElementById('station-listen');
const elTooltip = document.getElementById('knob-tooltip');
const elHint = document.getElementById('hint-chip');
const elSetBtn = document.getElementById('btn-set-toggle');
const elSetLabel = document.getElementById('set-mode-label');
const elHangerBtn = document.getElementById('btn-hanger');
const elAlarmBtn = document.getElementById('btn-alarm-test');
const elThemeBtn = document.getElementById('btn-theme');
const elThemeLabel = document.getElementById('theme-label');
const viewButtons = Array.from(document.querySelectorAll('[data-view]'));

function formatClock(totalMins) {
  const m = ((Math.round(totalMins) % 720) + 720) % 720;
  let hr = Math.floor(m / 60);
  if (hr === 0) hr = 12;
  const min = m % 60;
  return `${hr}:${String(min).padStart(2, '0')}`;
}

function updateHUD() {
  elTime.textContent = formatClock(state.clockMinutes);
  elAlarm.textContent = formatClock(state.alarmMinutes);
  elMode.textContent = state.mode;
  elMode.className = 'value mode-val' + (state.mode === 'ON' ? ' is-on' : state.mode === 'AUTO' ? ' is-auto' : '');
  elFreq.textContent = `${Math.round(state.freq)} kHz`;

  elSetLabel.textContent = state.setTarget;
  elSetBtn.classList.toggle('set-alarm', state.setTarget === 'ALARM');
  elHangerBtn.classList.toggle('active', state.hangerOpen);
  elAlarmBtn.classList.toggle('alarm-active', state.alarming);
  elAlarmBtn.textContent = state.alarming ? 'Stop Alarm' : 'Test Alarm';

  const info = audio.getStationInfo(state.freq);
  const externalTuned = Boolean(info.station?.listenUrl && info.strength > 0.35);
  const showLiveLink = externalTuned && state.mode === 'ON' && !state.alarming;
  elStationListen.hidden = !showLiveLink;
  if (showLiveLink) elStationListen.href = info.station.listenUrl;
  else elStationListen.removeAttribute('href');
  elKablBtn.setAttribute('aria-pressed', String(externalTuned));
  elStation.classList.remove('is-tuned', 'is-alarming');
  if (state.alarming) {
    elStation.classList.add('is-alarming');
    elStation.textContent = state.mode === 'AUTO'
      ? (info.station?.listenUrl ? 'ALARM · Electric Buzzer' : `ALARM · Radio Wake-Up (${Math.round(state.freq)} kHz)`)
      : 'ALARM · Electric Buzzer';
  } else if (!audio.initialized) {
    elStation.textContent = 'Click any knob to enable audio';
  } else if (state.mode === 'OFF') {
    elStation.textContent = info.station ? `Standby · ${info.station.name}` : 'Radio off';
  } else if (state.mode === 'AUTO') {
    elStation.textContent = `Auto wake armed for ${formatClock(state.alarmMinutes)}`;
  } else if (info.station && info.strength > 0.35) {
    elStation.classList.add('is-tuned');
    elStation.textContent = externalTuned ? `Tuned · ${info.station.name} (live)` : `Tuned · ${info.station.name}`;
  } else if (info.station) {
    elStation.textContent = `Weak signal · ${info.station.name}`;
  } else {
    elStation.textContent = 'Static · Turn TUNING knob';
  }
}

elKablBtn.addEventListener('click', () => {
  const kabl = AM_STATIONS.find((station) => station.name === 'KABL Radio');
  state.freq = kabl.freq;
  state.mode = 'ON';
  state.alarming = false;
  radio.controls.setFrequency(state.freq);
  radio.controls.setModeKnob(state.mode);
  audio.setFrequency(state.freq);
  audio.setMode(state.mode);
  audio.setAlarming(false);
  audio.ensureStarted();
  updateHUD();
});

updateHUD();

// ---------- Camera Presets ----------
const VIEW_PRESETS = {
  hero:   { pos: new THREE.Vector3(17.5, 13.0, 31.0), target: new THREE.Vector3(0, 6.8, 0.2), showTable: true },
  front:  { pos: new THREE.Vector3(0, 8.2, 34.5),     target: new THREE.Vector3(0, 6.8, 1.0), showTable: true },
  side:   { pos: new THREE.Vector3(26.5, 13.8, 5.2),  target: new THREE.Vector3(4.8, 7.6, 0.0), showTable: true },
  back:   { pos: new THREE.Vector3(-4.5, 11.2, -31.5),target: new THREE.Vector3(0, 6.6, -2.5), showTable: true },
  bottom: { pos: new THREE.Vector3(0.8, -22.5, 7.5),  target: new THREE.Vector3(0, 0.5, 0.14), showTable: false },
};

let camAnim = null;

function setView(name) {
  const preset = VIEW_PRESETS[name];
  if (!preset) return;
  viewButtons.forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  table.visible = preset.showTable;
  camAnim = {
    startPos: camera.position.clone(),
    endPos: preset.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: preset.target.clone(),
    t: 0,
  };
}

viewButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.ensureStarted();
    setView(btn.dataset.view);
  });
});

// Cancel camera transition if user manually grabs orbit
controls.addEventListener('start', () => {
  camAnim = null;
  elHint.classList.add('faded');
});

// ---------- Quick Controls in Dock ----------
elSetBtn.addEventListener('click', () => {
  audio.ensureStarted();
  state.setTarget = state.setTarget === 'TIME' ? 'ALARM' : 'TIME';
  radio.controls.setRearKnobPulled(state.setTarget === 'ALARM');
  audio.playClickSound(state.setTarget === 'ALARM' ? 760 : 580);
  updateHUD();
});

elHangerBtn.addEventListener('click', () => {
  audio.ensureStarted();
  state.hangerOpen = !state.hangerOpen;
  audio.playClickSound(state.hangerOpen ? 1200 : 880);
  updateHUD();
});

elAlarmBtn.addEventListener('click', () => {
  audio.ensureStarted();
  state.alarming = !state.alarming;
  audio.setAlarming(state.alarming);
  updateHUD();
});

function setNite(on) {
  state.nite = on;
  document.documentElement.dataset.theme = on ? 'nite' : 'day';
  elThemeLabel.textContent = on ? 'NITE' : 'DAY';
  try {
    localStorage.setItem('clock-radio-theme', on ? 'nite' : 'day');
  } catch {
    // Not remembered between visits, but still works now
  }
}

elThemeBtn.addEventListener('click', () => {
  audio.ensureStarted();
  setNite(!state.nite);
  audio.playClickSound(state.nite ? 620 : 1050);
  updateHUD();
});

setNite(state.nite);
niteAmount = state.nite ? 1 : 0;
applyNiteAmount(niteAmount);

function cycleMode() {
  const order = ['AUTO', 'OFF', 'ON'];
  const idx = (order.indexOf(state.mode) + 1) % order.length;
  state.mode = order[idx];
  radio.controls.setModeKnob(state.mode);
  audio.setMode(state.mode);
  if (state.mode === 'OFF') state.alarming = false;
  audio.playClickSound(state.mode === 'ON' ? 1050 : state.mode === 'AUTO' ? 840 : 620);
  updateHUD();
}

// ---------- Direct 3D Knob Raycasting & Dragging ----------
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let hoveredControl = null;
let dragState = null;

const CONTROL_LABELS = {
  tuning: `TUNING · Drag up/down (${AM_MIN_KHZ}–${AM_MAX_KHZ} kHz)`,
  volume: 'VOLUME · Drag up/down',
  mode:   'AUTO / OFF / ON · Click to switch',
  set:    () => state.setTarget === 'TIME'
    ? 'TIME SET · Drag to set clock, click to pull for Alarm'
    : 'ALARM SET · Drag to set alarm, click to push for Time',
};

function getControlHit(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(radio.interactiveMeshes, true);
  for (const h of hits) {
    if (h.object.userData && h.object.userData.controlId) {
      return h.object.userData.controlId;
    }
  }
  return null;
}

function showTooltip(controlId, x, y, customText) {
  if (!controlId) {
    elTooltip.classList.remove('visible');
    return;
  }
  const label = customText || (typeof CONTROL_LABELS[controlId] === 'function'
    ? CONTROL_LABELS[controlId]()
    : CONTROL_LABELS[controlId]);
  elTooltip.textContent = label;
  elTooltip.style.left = `${x}px`;
  elTooltip.style.top = `${y}px`;
  elTooltip.classList.add('visible');
}

renderer.domElement.addEventListener('pointermove', (e) => {
  if (dragState) {
    const dy = dragState.lastY - e.clientY;
    const dx = e.clientX - dragState.lastX;
    dragState.totalMove += Math.abs(dy) + Math.abs(dx);
    dragState.lastX = e.clientX;
    dragState.lastY = e.clientY;

    if (dragState.controlId === 'tuning') {
      state.freq = clampFrequency(state.freq + dy * 2.6);
      radio.controls.setFrequency(state.freq);
      audio.setFrequency(state.freq);
      const info = audio.getStationInfo(state.freq);
      showTooltip(
        'tuning',
        e.clientX,
        e.clientY,
        `AM ${Math.round(state.freq)} kHz${info.station ? ' · ' + info.station.name : ' · Static'}`
      );
      updateHUD();
    } else if (dragState.controlId === 'volume') {
      state.volume = Math.max(0, Math.min(1, state.volume + dy * 0.006));
      radio.controls.setVolumeKnob(state.volume);
      audio.setVolume(state.volume);
      showTooltip('volume', e.clientX, e.clientY, `Volume ${Math.round(state.volume * 100)}%`);
      updateHUD();
    } else if (dragState.controlId === 'set') {
      const deltaMins = dy * 1.15;
      state.rearKnobAngle -= dy * 0.06;
      radio.controls.setRearKnobAngle(state.rearKnobAngle);
      if (state.setTarget === 'TIME') {
        state.clockMinutes = (state.clockMinutes + deltaMins + 1440) % 1440;
        radio.controls.setClockHands(state.clockMinutes, state.clockSeconds);
        showTooltip('set', e.clientX, e.clientY, `Clock Time · ${formatClock(state.clockMinutes)}`);
      } else {
        state.alarmMinutes = (state.alarmMinutes + deltaMins + 1440) % 1440;
        radio.controls.setAlarmHand(state.alarmMinutes);
        showTooltip('set', e.clientX, e.clientY, `Alarm Set · ${formatClock(state.alarmMinutes)}`);
      }
      updateHUD();
    }
    return;
  }

  hoveredControl = getControlHit(e.clientX, e.clientY);
  renderer.domElement.classList.toggle('knob-hover', Boolean(hoveredControl && hoveredControl !== 'mode'));
  renderer.domElement.classList.toggle('knob-click', hoveredControl === 'mode');
  showTooltip(hoveredControl, e.clientX, e.clientY);
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  audio.ensureStarted();
  updateHUD();

  const controlId = getControlHit(e.clientX, e.clientY);
  if (!controlId) return;

  elHint.classList.add('faded');
  controls.enabled = false;
  dragState = {
    controlId,
    lastX: e.clientX,
    lastY: e.clientY,
    totalMove: 0,
  };
  renderer.domElement.setPointerCapture(e.pointerId);
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!dragState) return;
  const { controlId, totalMove } = dragState;
  dragState = null;
  controls.enabled = true;
  if (renderer.domElement.hasPointerCapture(e.pointerId)) {
    renderer.domElement.releasePointerCapture(e.pointerId);
  }

  // Click actions (no drag)
  if (totalMove < 6) {
    if (controlId === 'mode') {
      cycleMode();
      showTooltip('mode', e.clientX, e.clientY, `Mode: ${state.mode}`);
    } else if (controlId === 'set') {
      state.setTarget = state.setTarget === 'TIME' ? 'ALARM' : 'TIME';
      radio.controls.setRearKnobPulled(state.setTarget === 'ALARM');
      audio.playClickSound(state.setTarget === 'ALARM' ? 760 : 580);
      showTooltip('set', e.clientX, e.clientY);
      updateHUD();
    } else if (controlId === 'tuning' && state.mode === 'OFF') {
      state.mode = 'ON';
      radio.controls.setModeKnob('ON');
      audio.setMode('ON');
      audio.playClickSound(1050);
      updateHUD();
    }
  }
});

renderer.domElement.addEventListener('pointerleave', () => {
  if (!dragState) {
    hoveredControl = null;
    showTooltip(null, 0, 0);
  }
});

// ---------- Resize ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.zoom = Math.min(1, camera.aspect / 1.18);
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- Main Animation Loop ----------
let prevTime = performance.now();
let hudAccum = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.1, (now - prevTime) / 1000);
  prevTime = now;

  // Live synchronous electric clock progression
  if (!(dragState && dragState.controlId === 'set' && state.setTarget === 'TIME')) {
    state.clockSeconds += dt;
    if (state.clockSeconds >= 60) {
      state.clockSeconds -= 60;
      state.clockMinutes = (state.clockMinutes + 1) % 1440;
      // Trigger wake-up alarm when AUTO is armed and minute matches alarm hand
      const cMin = Math.floor(state.clockMinutes) % 720;
      const aMin = Math.floor(state.alarmMinutes) % 720;
      if (state.mode === 'AUTO' && cMin === aMin && state.alarmLastTriggeredMin !== cMin) {
        state.alarmLastTriggeredMin = cMin;
        state.alarming = true;
        audio.setAlarming(true);
        updateHUD();
      }
    }
    radio.controls.setClockHands(state.clockMinutes, state.clockSeconds);
  }

  // Smooth chrome wire hanger swing animation
  const targetHanger = state.hangerOpen ? Math.PI * 0.52 : 0;
  state.hangerAngle += (targetHanger - state.hangerAngle) * Math.min(1, dt * 8);
  radio.controls.setHangerAngle(state.hangerAngle);

  // Fade between Day and Nite
  const targetNite = state.nite ? 1 : 0;
  if (niteAmount !== targetNite) {
    niteAmount += (targetNite - niteAmount) * Math.min(1, dt * 5);
    if (Math.abs(targetNite - niteAmount) < 0.002) niteAmount = targetNite;
    applyNiteAmount(niteAmount);
  }

  // Smooth camera preset transitions
  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + dt * 1.9);
    const ease = 1 - Math.pow(1 - camAnim.t, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (camAnim.t >= 1) camAnim = null;
  }

  controls.update();
  renderer.render(scene, camera);

  hudAccum += dt;
  if (hudAccum > 0.5) {
    hudAccum = 0;
    updateHUD();
  }
}

requestAnimationFrame(animate);
