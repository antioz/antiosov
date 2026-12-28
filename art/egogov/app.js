import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildEnvironment } from './env.js';
import { buildAgentMesh, buildSmokeSystem } from './characters.js';

// Full video starts at 00:00.00 (6:28 = 388s)
const BASE_OFFSET_SEC = 0.0;
const OUTRO_TRIGGER_SEC = 386.8;

// --- Scene & Renderer ---
const container = document.getElementById('canvas-wrap');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.2, 420);
camera.position.set(0.0, 16.5, 22.5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 2.0;
controls.maxDistance = 165.0;
controls.target.set(0, 1.5, -13.8);
controls.update();

// --- Build Full 3-Zone SPb Environment & VFX ---
const { vehicleMeshes } = buildEnvironment(scene, renderer);
const smokeSystem = buildSmokeSystem(scene);

// --- Handheld Flare Sprite Helper (attached to Agent 143's raised right hand) ---
function createHandheldFlareRig() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 255, 245, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 195, 110, 0.96)');
  g.addColorStop(0.45, 'rgba(255, 78, 22, 0.72)');
  g.addColorStop(0.76, 'rgba(220, 28, 12, 0.26)');
  g.addColorStop(1.0, 'rgba(180, 10, 5, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  group.position.set(0, -0.29, 0.02);
  group.visible = false;

  // Small handheld flare tube
  const tubeGeo = new THREE.CylinderGeometry(0.018, 0.020, 0.22, 8);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.position.set(0, -0.05, 0);
  group.add(tube);

  // Hot white-orange inner core sprite
  const coreMat = new THREE.SpriteMaterial({
    map: tex,
    color: 0xffd7a8,
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const coreSprite = new THREE.Sprite(coreMat);
  coreSprite.position.set(0, -0.17, 0);
  coreSprite.scale.set(0.65, 0.65, 1);
  group.add(coreSprite);

  // Wide flickering red-orange flare halo sprite
  const haloMat = new THREE.SpriteMaterial({
    map: tex,
    color: 0xff4518,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.position.set(0, -0.17, 0);
  haloSprite.scale.set(1.65, 1.65, 1);
  group.add(haloSprite);

  return { group, coreSprite, coreMat, haloSprite, haloMat };
}

// --- Agents & Binary Trajectory Buffer ---
const agentMeshes = [];
const tacticalRings = [];
let sceneData = null;
let trajBuf = null; // Int16Array: num_frames * N * 3
let scalePos = 100.0;
let scaleYaw = 1000.0;
let handheldFlareRig = null;
let flareWaverAgentId = 143;
let railingClimbersMap = new Map();
let lateDownedSet = new Set();
let lateDownedWindow = [200.0, 250.0];

// --- App State ---
let currentTime = 0.0;
let isPlaying = false;
let soundEnabled = true;
let camMode = 'free';
let outroShown = false;
let introActive = true;

const CAM_MODES = [
  { id: 'free', label: 'Free Flight' },
  { id: 'bridge', label: 'Ледовый мост' },
  { id: 'window', label: 'Камера видео' },
  { id: 'top', label: 'Сверху' },
];

const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (introActive) return;
  if (e.code === 'Space') {
    e.preventDefault();
    togglePlay();
  } else if (e.code === 'ArrowRight') {
    stepFrame(1);
  } else if (e.code === 'ArrowLeft') {
    stepFrame(-1);
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// --- UI Elements ---
const btnSound = document.getElementById('btn-sound');
const btnPip = document.getElementById('btn-pip');
const btnCam = document.getElementById('btn-cam');
const btnRestart = document.getElementById('btn-restart');
const btnPipClose = document.getElementById('btn-pip-close');
const pipPanel = document.getElementById('pip-panel');
const pipTime = document.getElementById('pip-time');
const refVideo = document.getElementById('ref-video');
const camToast = document.getElementById('cam-toast');

const btnPlay = document.getElementById('btn-play');
const jogWheel = document.getElementById('jog-wheel');
const jogRotor = document.getElementById('jog-rotor');
const timeDisplay = document.getElementById('time-display');
const timeTotal = document.getElementById('time-total');
const scrubberTrack = document.getElementById('scrubber-track');
const scrubberFill = document.getElementById('scrubber-fill');
const scrubberThumb = document.getElementById('scrubber-thumb');

const introScreen = document.getElementById('intro-screen');
const introContent = document.getElementById('intro-content');
const introCountdown = document.getElementById('intro-countdown');
const btnStart = document.getElementById('btn-start');

const outroScreen = document.getElementById('outro-screen');
const btnReplay = document.getElementById('btn-replay');
const btnShare = document.getElementById('btn-share');
const shareLinks = document.getElementById('share-links');
if (btnShare) {
  const shareUrl = window.location.origin + window.location.pathname;
  const shareTitle = 'Проспект Большевиков, 2005 — 3D-реконструкция';
  const tg = document.getElementById('share-tg');
  const wa = document.getElementById('share-wa');
  const vk = document.getElementById('share-vk');
  if (tg) tg.href = `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareTitle)}`;
  if (wa) wa.href = `https://wa.me/?text=${encodeURIComponent(shareTitle + ' ' + shareUrl)}`;
  if (vk) vk.href = `https://vk.com/share.php?url=${encodeURIComponent(shareUrl)}&title=${encodeURIComponent(shareTitle)}`;
  btnShare.addEventListener('click', async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, url: shareUrl });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      btnShare.textContent = 'Ссылка скопирована ✓';
      setTimeout(() => { btnShare.textContent = 'Поделиться'; }, 2400);
    } catch (_) {}
    if (shareLinks) shareLinks.classList.remove('hidden');
  });
}

function getDuration() {
  return sceneData ? sceneData.meta.duration - 0.2 : 387.8;
}

function formatClock(sec) {
  const total = BASE_OFFSET_SEC + Math.max(0, sec);
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function formatShortClock(sec) {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

let toastTimer = null;
function showCamToast(label) {
  camToast.textContent = label;
  camToast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    camToast.classList.remove('visible');
  }, 1600);
}

function updatePlayIcon() {
  btnPlay.textContent = isPlaying ? '⏸' : '▶';
}

function updateSoundIcon() {
  btnSound.textContent = soundEnabled ? '🔊' : '🔇';
  btnSound.classList.toggle('active', soundEnabled);
}

function setPipOpen(open) {
  pipPanel.classList.toggle('hidden', !open);
  btnPip.classList.toggle('active', open);
  if (open) syncVideos(true);
}

function showOutro() {
  if (outroShown) return;
  outroShown = true;
  isPlaying = false;
  updatePlayIcon();
  updateAudioPlayback();
  outroScreen.classList.remove('hidden');
  requestAnimationFrame(() => {
    outroScreen.classList.add('visible');
  });
}

function hideOutro() {
  if (!outroShown && outroScreen.classList.contains('hidden')) return;
  outroShown = false;
  outroScreen.classList.remove('visible');
  outroScreen.classList.add('hidden');
}

function restartPlayback() {
  hideOutro();
  currentTime = 0.0;
  isPlaying = true;
  updatePlayIcon();
  syncVideos(true);
  updateAudioPlayback();
}

function togglePlay() {
  if (outroShown) {
    restartPlayback();
    return;
  }
  isPlaying = !isPlaying;
  updatePlayIcon();
  updateAudioPlayback();
}

function stepFrame(dir) {
  if (!sceneData) return;
  hideOutro();
  isPlaying = false;
  updatePlayIcon();
  const dt = 1.0 / sceneData.meta.fps;
  currentTime = THREE.MathUtils.clamp(currentTime + dir * dt, 0, getDuration());
  syncVideos(true);
  updateAudioPlayback();
}

// --- Top-Right Icon Bar Handlers ---
btnSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  updateSoundIcon();
  updateAudioPlayback();
});

btnPip.addEventListener('click', () => {
  setPipOpen(pipPanel.classList.contains('hidden'));
});

btnPipClose.addEventListener('click', () => setPipOpen(false));

btnCam.addEventListener('click', () => {
  const idx = CAM_MODES.findIndex((m) => m.id === camMode);
  const next = CAM_MODES[(idx + 1) % CAM_MODES.length];
  camMode = next.id;
  applyCameraPreset(camMode);
  showCamToast(`Камера: ${next.label}`);
});

btnRestart.addEventListener('click', restartPlayback);
btnReplay.addEventListener('click', restartPlayback);
btnPlay.addEventListener('click', (e) => {
  e.stopPropagation();
  togglePlay();
});

// --- Audio & Master Clock Sync ---
function unlockAudioOnce() {
  if (!introActive) updateAudioPlayback();
  window.removeEventListener('pointerdown', unlockAudioOnce);
  window.removeEventListener('keydown', unlockAudioOnce);
}
window.addEventListener('pointerdown', unlockAudioOnce);
window.addEventListener('keydown', unlockAudioOnce);

function updateAudioPlayback() {
  if (!refVideo) return;
  const shouldPlayAudio = soundEnabled && isPlaying && !introActive;
  refVideo.muted = !shouldPlayAudio;
  if (shouldPlayAudio) {
    try {
      refVideo.playbackRate = 1.0;
      if (Math.abs(refVideo.currentTime - currentTime) > 0.28) {
        refVideo.currentTime = Math.min(Math.max(0, currentTime), (refVideo.duration || 387.8) - 0.05);
      }
      const p = refVideo.play();
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
  } else {
    try { refVideo.pause(); } catch (_) {}
  }
}

function applyCameraPreset(mode) {
  if (mode === 'free') {
    camera.fov = 44;
    camera.updateProjectionMatrix();
    camera.position.set(0.0, 16.5, 22.5);
    controls.target.set(0, 1.5, -13.8);
    controls.update();
  } else if (mode === 'bridge') {
    camera.fov = 44;
    camera.updateProjectionMatrix();
    camera.position.set(50.0, 18.0, 44.0);
    controls.target.set(76.0, 1.5, 24.0);
    controls.update();
  } else if (mode === 'top') {
    camera.fov = 48;
    camera.updateProjectionMatrix();
    camera.position.set(22.0, 115.0, 6.0);
    controls.target.set(22.0, 0, 5.99);
    controls.update();
  }
}

let lastVideoSync = 0;
function syncVideos(force = false) {
  const now = performance.now();
  const audioMaster = soundEnabled && isPlaying && !refVideo.paused;
  // When audio is playing forward, refVideo IS the master clock — NEVER fight it with seeks unless user explicitly scrubbed (force=true)!
  if (refVideo && refVideo.readyState >= 1) {
    if (force || (!audioMaster && (Math.abs(refVideo.currentTime - currentTime) > 0.18 || now - lastVideoSync > 160))) {
      try {
        refVideo.currentTime = Math.min(Math.max(0, currentTime), (refVideo.duration || 387.8) - 0.05);
      } catch (_) {}
    }
  }
  if (force || now - lastVideoSync > 160) lastVideoSync = now;
}
refVideo.addEventListener('loadedmetadata', () => syncVideos(true));

// --- Intro Countdown (3 -> 2 -> 1, 0.7s beats) ---
let countdownStarted = false;
function skipIntroImmediately(autoPlay = true) {
  introActive = false;
  introScreen.classList.add('hidden');
  isPlaying = autoPlay;
  updatePlayIcon();
  updateAudioPlayback();
}

function startIntroCountdown() {
  if (countdownStarted) return;
  countdownStarted = true;

  // Unlock browser audio cleanly inside the user click gesture
  if (refVideo) {
    try {
      refVideo.muted = false;
      refVideo.currentTime = 0;
      const p = refVideo.play();
      if (p && p.then) {
        p.then(() => {
          refVideo.pause();
          refVideo.currentTime = 0;
        }).catch(() => {});
      }
    } catch (_) {}
  }

  introContent.classList.add('hidden');
  introCountdown.classList.remove('hidden');

  const steps = ['3', '2', '1'];
  let idx = 0;
  const showStep = () => {
    introCountdown.textContent = steps[idx];
    introCountdown.style.animation = 'none';
    // Force reflow to re-trigger pop animation
    void introCountdown.offsetWidth;
    introCountdown.style.animation = '';
    idx++;
    if (idx < steps.length) {
      setTimeout(showStep, 700);
    } else {
      setTimeout(() => {
        introActive = false;
        currentTime = 0.0;
        isPlaying = true;
        updatePlayIcon();
        syncVideos(true);
        updateAudioPlayback();
        introScreen.classList.add('fading-out');
        setTimeout(() => {
          introScreen.classList.add('hidden');
        }, 680);
      }, 700);
    }
  };
  showStep();
}

btnStart.addEventListener('click', startIntroCountdown);

// --- Pro Broadcast Rotary Jog/Shuttle Wheel (12s per full revolution) ---
let jogAngleDeg = 0;
let jogScrubbing = false;
let jogLastPointerAngle = 0;
let jogWasPlaying = false;

function setJogVisualAngle(deg) {
  jogAngleDeg = deg;
  jogRotor.style.transform = `rotate(${deg.toFixed(2)}deg)`;
}

function getPointerAngleRad(el, clientX, clientY) {
  const rect = el.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  return Math.atan2(clientY - cy, clientX - cx);
}

jogWheel.addEventListener('pointerdown', (e) => {
  if (e.target === btnPlay || btnPlay.contains(e.target)) return;
  e.preventDefault();
  jogScrubbing = true;
  jogWasPlaying = isPlaying;
  if (isPlaying) {
    isPlaying = false;
    updatePlayIcon();
    updateAudioPlayback();
  }
  hideOutro();
  jogWheel.classList.add('scrubbing');
  jogWheel.setPointerCapture(e.pointerId);
  jogLastPointerAngle = getPointerAngleRad(jogWheel, e.clientX, e.clientY);
});

jogWheel.addEventListener('pointermove', (e) => {
  if (!jogScrubbing) return;
  const angle = getPointerAngleRad(jogWheel, e.clientX, e.clientY);
  let delta = angle - jogLastPointerAngle;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  jogLastPointerAngle = angle;

  // ~12s per full 2*PI revolution
  const secDelta = (delta / (Math.PI * 2)) * 12.0;
  currentTime = THREE.MathUtils.clamp(currentTime + secDelta, 0, getDuration());
  setJogVisualAngle(jogAngleDeg + THREE.MathUtils.radToDeg(delta));
  syncVideos(true);
});

function endJogScrub(e) {
  if (!jogScrubbing) return;
  jogScrubbing = false;
  jogWheel.classList.remove('scrubbing');
  try { jogWheel.releasePointerCapture(e.pointerId); } catch (_) {}
  if (jogWasPlaying && currentTime < OUTRO_TRIGGER_SEC) {
    isPlaying = true;
    updatePlayIcon();
    updateAudioPlayback();
  }
}

jogWheel.addEventListener('pointerup', endJogScrub);
jogWheel.addEventListener('pointercancel', endJogScrub);

// --- Ultra-Slim Timeline Scrubber ---
let scrubberDragging = false;
let scrubberWasPlaying = false;

function scrubToClientX(clientX) {
  const rect = scrubberTrack.getBoundingClientRect();
  const ratio = THREE.MathUtils.clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  currentTime = ratio * getDuration();
  hideOutro();
  syncVideos(true);
}

scrubberTrack.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  scrubberDragging = true;
  scrubberWasPlaying = isPlaying;
  if (isPlaying) {
    isPlaying = false;
    updatePlayIcon();
    updateAudioPlayback();
  }
  scrubberTrack.classList.add('dragging');
  scrubberTrack.setPointerCapture(e.pointerId);
  scrubToClientX(e.clientX);
});

scrubberTrack.addEventListener('pointermove', (e) => {
  if (!scrubberDragging) return;
  scrubToClientX(e.clientX);
});

function endScrubberDrag(e) {
  if (!scrubberDragging) return;
  scrubberDragging = false;
  scrubberTrack.classList.remove('dragging');
  try { scrubberTrack.releasePointerCapture(e.pointerId); } catch (_) {}
  if (scrubberWasPlaying && currentTime < OUTRO_TRIGGER_SEC) {
    isPlaying = true;
    updatePlayIcon();
    updateAudioPlayback();
  }
}

scrubberTrack.addEventListener('pointerup', endScrubberDrag);
scrubberTrack.addEventListener('pointercancel', endScrubberDrag);

// --- 2 Translucent Virtual Flight Sticks (Mouse + Touch via Pointer Events) ---
function createVirtualStick(elId, knobId) {
  const el = document.getElementById(elId);
  const knob = document.getElementById(knobId);
  const state = { x: 0, y: 0, active: false, pointerId: null };
  const maxRadius = 32;

  function updateFromEvent(e) {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    state.x = dx / maxRadius;
    state.y = dy / maxRadius;
    knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  }

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    state.active = true;
    state.pointerId = e.pointerId;
    el.classList.add('engaged');
    el.setPointerCapture(e.pointerId);
    updateFromEvent(e);
  });

  el.addEventListener('pointermove', (e) => {
    if (!state.active || e.pointerId !== state.pointerId) return;
    updateFromEvent(e);
  });

  function release(e) {
    if (!state.active || e.pointerId !== state.pointerId) return;
    state.active = false;
    state.pointerId = null;
    state.x = 0;
    state.y = 0;
    el.classList.remove('engaged');
    knob.style.transform = 'translate3d(0px, 0px, 0px)';
    try { el.releasePointerCapture(e.pointerId); } catch (_) {}
  }

  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  return state;
}

const stickMove = createVirtualStick('stick-move', 'stick-move-knob');
const stickLook = createVirtualStick('stick-look', 'stick-look-knob');

// --- Ground Height Helper: Exact Yandex Map Ледовый мост A=(66.0, -24.0) -> B=(88.0, -24.0) [z_three = +24.0] ---
const BR_AX = 66.0, BR_AZ = -24.0;
const BR_BX = 88.0, BR_BZ = -24.0;
const BR_DX = BR_BX - BR_AX, BR_DZ = BR_BZ - BR_AZ;
const BR_LEN2 = BR_DX * BR_DX + BR_DZ * BR_DZ;

function getGroundY(x, zWorld) {
  const t = ((x - BR_AX) * BR_DX + (zWorld - BR_AZ) * BR_DZ) / BR_LEN2;
  if (t > 0.0 && t < 1.0) {
    const px = BR_AX + t * BR_DX;
    const pz = BR_AZ + t * BR_DZ;
    const perp = Math.hypot(x - px, zWorld - pz);
    if (perp < 3.85) {
      return 0.06 + 1.05 * Math.sin(Math.PI * t);
    }
  }
  return 0.0;
}

// --- Load Scene Metadata + Binary Trajectories ---
async function init() {
  const metaRes = await fetch('data/scene_meta.json');
  sceneData = await metaRes.json();
  scalePos = sceneData.meta.scale_pos || 100.0;
  scaleYaw = sceneData.meta.scale_yaw || 1000.0;
  flareWaverAgentId = sceneData.meta.flare_waver_id ?? 143;

  railingClimbersMap = new Map();
  if (Array.isArray(sceneData.meta.railing_climbers)) {
    for (const rc of sceneData.meta.railing_climbers) {
      if (rc && rc.id !== undefined) {
        railingClimbersMap.set(rc.id, rc);
      }
    }
  }
  lateDownedSet = new Set(Array.isArray(sceneData.meta.late_downed_ids) ? sceneData.meta.late_downed_ids : []);
  if (Array.isArray(sceneData.meta.late_downed_window) && sceneData.meta.late_downed_window.length >= 2) {
    lateDownedWindow = [Number(sceneData.meta.late_downed_window[0]), Number(sceneData.meta.late_downed_window[1])];
  }

  const binRes = await fetch(sceneData.meta.binary_url || 'data/trajectories.bin');
  const buf = await binRes.arrayBuffer();
  trajBuf = new Int16Array(buf);

  timeTotal.textContent = formatShortClock(sceneData.meta.duration);

  for (const meta of sceneData.agents) {
    const ag = buildAgentMesh(scene, meta);
    agentMeshes.push(ag);
    tacticalRings.push(ag.ring);
  }

  // Attach handheld flare rig to Agent 143's raised right hand (elbowR)
  if (agentMeshes[flareWaverAgentId]) {
    handheldFlareRig = createHandheldFlareRig();
    agentMeshes[flareWaverAgentId].elbowR.add(handheldFlareRig.group);
  }

  // URL params: ?t=...&cam=...&no_intro=1&pip=1
  const params = new URLSearchParams(window.location.search);
  const hasT = params.has('t');
  const noIntro = params.get('no_intro') === '1';

  if (hasT) {
    currentTime = THREE.MathUtils.clamp(parseFloat(params.get('t')) || 0, 0, getDuration());
  }
  if (params.has('cam')) {
    const reqCam = params.get('cam');
    if (CAM_MODES.some((m) => m.id === reqCam)) {
      camMode = reqCam;
      applyCameraPreset(camMode);
    }
  }
  if (params.get('pip') === '1') {
    setPipOpen(true);
  }
  if (params.get('tactical') === '1') {
    tacticalRings.forEach((r) => { r.visible = true; });
  }

  if (hasT || noIntro) {
    skipIntroImmediately(!hasT);
  }

  updateSoundIcon();
  updatePlayIcon();
  updateSceneAtTime(currentTime);
  syncVideos(true);
}

// Reusable typed arrays for zero GC per frame + cached opponent lookup (5Hz)
let posX = null;
let posZ = null;
let baseYaw = null;
let speeds = null;
let cachedOpp = null;
let cachedDist2 = null;
let lastOppFrame = -999;

// --- Per-Frame Update ---
function updateSceneAtTime(sec) {
  if (!sceneData || !trajBuf) return;
  const fps = sceneData.meta.fps;
  const maxIdx = sceneData.meta.num_frames - 1;
  const fFloat = THREE.MathUtils.clamp(sec * fps, 0, maxIdx);
  const f0 = Math.floor(fFloat);
  const f1 = Math.min(maxIdx, f0 + 1);
  const alpha = fFloat - f0;

  const N = agentMeshes.length;
  if (!posX || posX.length !== N) {
    posX = new Float32Array(N);
    posZ = new Float32Array(N);
    baseYaw = new Float32Array(N);
    speeds = new Float32Array(N);
    cachedOpp = new Int16Array(N);
    cachedDist2 = new Float32Array(N);
    cachedOpp.fill(-1);
  }

  const strideFrame = N * 3;
  const base0 = f0 * strideFrame;
  const base1 = f1 * strideFrame;
  const basePrev = Math.max(0, f0 - 1) * strideFrame;

  const invPos = 1.0 / scalePos;
  const invYaw = 1.0 / scaleYaw;

  // Pass 1: decode binary trajectories & compute sub-frame interpolated positions + speeds
  for (let i = 0; i < N; i++) {
    const o = i * 3;
    const x0 = trajBuf[base0 + o] * invPos;
    const z0 = trajBuf[base0 + o + 1] * invPos;
    const y0 = trajBuf[base0 + o + 2] * invYaw;

    const x1 = trajBuf[base1 + o] * invPos;
    const z1 = trajBuf[base1 + o + 1] * invPos;
    const y1 = trajBuf[base1 + o + 2] * invYaw;

    const xp = trajBuf[basePrev + o] * invPos;
    const zp = trajBuf[basePrev + o + 1] * invPos;

    posX[i] = x0 + (x1 - x0) * alpha;
    posZ[i] = z0 + (z1 - z0) * alpha;
    baseYaw[i] = y0 + (y1 - y0) * alpha;
    speeds[i] = Math.hypot(x1 - xp, z1 - zp) * fps * 0.5;
  }

  // Active combat windows across the full 6:28 video
  const inMeleePhase =
    (sec >= 77.6 && sec <= 152.0) ||
    (sec >= 178.0 && sec <= 212.0) ||
    (sec >= 252.0 && sec <= 368.0);

  const downedId = sceneData.meta.downed_id ?? -1;
  const downedStart = sceneData.meta.downed_start_sec ?? 117.5;
  const downedEnd = sceneData.meta.downed_end_sec ?? 145.0;
  const greenShirtId = sceneData.meta.green_shirt_id ?? -1;
  const panamaId = sceneData.meta.panama_id ?? 140;
  const panamaEvents = sceneData.meta.panama_events || {};
  const pWalkStart = panamaEvents.walk_start ?? 325.0;
  const pClimbStart = panamaEvents.climb_start ?? 338.5;
  const pJumpStart = panamaEvents.jump_start ?? 340.5;
  const pJumpEnd = panamaEvents.jump_end ?? 342.2;

  // Recompute nearest opponent pairs only when keyframe changes (5Hz)
  if (f0 !== lastOppFrame) {
    lastOppFrame = f0;
    if (inMeleePhase) {
      for (let i = 0; i < N; i++) {
        const team = agentMeshes[i].meta.team;
        if (team === 'civilian') { cachedOpp[i] = -1; continue; }
        const oppTeam = team === 'zenit' ? 'spartak' : 'zenit';
        const xi = posX[i], zi = posZ[i];
        let best = -1, bestD2 = 1.45 * 1.45;
        for (let j = 0; j < N; j++) {
          if (agentMeshes[j].meta.team !== oppTeam) continue;
          const dx = posX[j] - xi;
          if (dx > 1.45 || dx < -1.45) continue;
          const dz = posZ[j] - zi;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestD2) { bestD2 = d2; best = j; }
        }
        cachedOpp[i] = best;
        cachedDist2[i] = bestD2;
      }
    } else {
      cachedOpp.fill(-1);
    }
  }

  // Toggle handheld flare visibility & flicker (Agent 143, sec 85.5..96.5)
  const flareWaverActive = sec >= 85.5 && sec <= 96.5;
  if (handheldFlareRig) {
    handheldFlareRig.group.visible = flareWaverActive;
    if (flareWaverActive) {
      const flicker = 0.86 + 0.14 * Math.sin(sec * 37.0) + 0.10 * Math.cos(sec * 61.0);
      handheldFlareRig.coreSprite.scale.set(0.62 * flicker, 0.62 * flicker, 1);
      handheldFlareRig.haloSprite.scale.set(1.65 * flicker, 1.65 * flicker, 1);
      handheldFlareRig.haloMat.opacity = 0.72 + 0.22 * Math.sin(sec * 29.0);
    }
  }

  // Pass 2: real face-to-face combat pairing & natural athletic skeletal animation
  for (let i = 0; i < N; i++) {
    const x = posX[i];
    const z = posZ[i];
    const groundY = getGroundY(x, z);
    const yaw = baseYaw[i];
    const speed = speeds[i];
    const ag = agentMeshes[i];
    const team = ag.meta.team;

    // Reset skeletal pose
    ag.root.rotation.set(0, 0, 0);
    ag.hipsGroup.position.set(0, 0.88, 0);
    ag.hipsGroup.rotation.set(0, 0, 0);
    ag.torsoGroup.rotation.set(0, 0, 0);
    ag.headGroup.rotation.set(0, 0, 0);
    ag.legL.rotation.set(0, 0, 0);
    ag.legR.rotation.set(0, 0, 0);
    ag.kneeL.rotation.set(0, 0, 0);
    ag.kneeR.rotation.set(0, 0, 0);
    ag.armL.rotation.set(0, 0, 0);
    ag.armR.rotation.set(0, 0, 0);
    ag.elbowL.rotation.set(-0.20, 0, 0);
    ag.elbowR.rotation.set(-0.20, 0, 0);

    // Point 10: 2.02m White Panama (id === 140) — outside-railing sidestep + rail climb + two-footed flying leap onto Zenit
    if (i === panamaId && sec >= pWalkStart && sec <= pJumpEnd) {
      const inwardYaw = (-z < 24.0) ? 0.0 : Math.PI;
      if (sec < pClimbStart) {
        // Phase A (walk_start .. climb_start): Sidestepping carefully outside the iron railing (water side)
        ag.root.position.set(x, groundY + 0.12, -z);
        ag.root.rotation.y = inwardYaw;
        const stepCyc = sec * 4.2 + ag.meta.phase;
        const st = Math.sin(stepCyc);
        ag.hipsGroup.position.y = 0.85 + Math.abs(Math.cos(stepCyc)) * 0.025;
        ag.legL.rotation.x = st * 0.22;
        ag.legR.rotation.x = -st * 0.22;
        ag.legL.rotation.z = 0.08 + Math.max(0, st) * 0.12;
        ag.legR.rotation.z = -0.08 - Math.max(0, -st) * 0.12;
        ag.kneeL.rotation.x = 0.18 + Math.max(0, st) * 0.22;
        ag.kneeR.rotation.x = 0.18 + Math.max(0, -st) * 0.22;
        ag.torsoGroup.rotation.x = 0.18;
        // Reaching forward/inward to hold onto the top of the iron railing
        ag.armL.rotation.x = -1.15;
        ag.armR.rotation.x = -1.05;
        ag.armL.rotation.z = 0.14;
        ag.armR.rotation.z = -0.14;
        ag.elbowL.rotation.x = -0.55;
        ag.elbowR.rotation.x = -0.55;
      } else if (sec < pJumpStart) {
        // Phase B (climb_start .. jump_start): Climbing onto the top of the 0.95m iron railing & coiling to spring
        const u = THREE.MathUtils.clamp((sec - pClimbStart) / Math.max(0.01, pJumpStart - pClimbStart), 0, 1);
        const climbY = groundY + 0.12 + 0.88 * Math.min(1, u * 1.4);
        ag.root.position.set(x, climbY, -z);
        ag.root.rotation.y = inwardYaw;
        ag.hipsGroup.position.y -= 0.18;
        ag.legL.rotation.x = -0.65;
        ag.legR.rotation.x = -0.65;
        ag.kneeL.rotation.x = 1.15;
        ag.kneeR.rotation.x = 1.15;
        ag.torsoGroup.rotation.x = 0.35;
        // Arms spread for balance on top of the iron rail
        ag.armL.rotation.x = -0.55;
        ag.armR.rotation.x = -0.55;
        ag.armL.rotation.z = 0.55;
        ag.armR.rotation.z = -0.55;
        ag.elbowL.rotation.x = -0.45;
        ag.elbowR.rotation.x = -0.45;
      } else {
        // Phase C (jump_start .. jump_end): Two-footed flying leap from railing top into Zenit crowd
        const u = THREE.MathUtils.clamp((sec - pJumpStart) / Math.max(0.01, pJumpEnd - pJumpStart), 0, 1);
        const startY = 1.00;
        const arcY = startY * (1 - u) + 0.78 * Math.sin(Math.PI * u);
        ag.root.position.set(x, groundY + arcY, -z);
        ag.root.rotation.y = Math.PI * 0.5 - yaw;
        ag.legL.rotation.x = -1.05 + 0.35 * u;
        ag.legR.rotation.x = -1.05 + 0.35 * u;
        ag.kneeL.rotation.x = 0.75 - 0.3 * u;
        ag.kneeR.rotation.x = 0.75 - 0.3 * u;
        ag.torsoGroup.rotation.x = -0.22;
        ag.armL.rotation.x = -1.4;
        ag.armR.rotation.x = -1.4;
        ag.armL.rotation.z = 0.55;
        ag.armR.rotation.z = -0.55;
        ag.elbowL.rotation.x = -0.25;
        ag.elbowR.rotation.x = -0.25;
      }
      continue;
    }

    // Point 9: Bridge Railing Climbers (05:15 - 05:45) perched on iron railings throwing downward punches
    const rc = railingClimbersMap.get(ag.meta.id);
    if (rc && sec >= rc.t_start && sec <= rc.t_end) {
      const ramp = Math.max(0, Math.min(1, (sec - rc.t_start) / 0.8, (rc.t_end - sec) / 0.8));
      ag.root.position.set(x, groundY + 0.92 * ramp, -z);
      ag.root.rotation.y = rc.side === 'south' ? Math.PI : 0.0;
      const swingCyc = sec * (5.2 + (i % 4) * 0.45) + ag.meta.phase * 2.3;
      const swingL = Math.max(0, Math.sin(swingCyc));
      const swingR = Math.max(0, -Math.sin(swingCyc));
      ag.hipsGroup.position.y = 0.88 - 0.14 * ramp;
      ag.legL.rotation.x = -0.55 * ramp;
      ag.legR.rotation.x = -0.55 * ramp;
      ag.kneeL.rotation.x = 1.05 * ramp;
      ag.kneeR.rotation.x = 1.05 * ramp;
      ag.torsoGroup.rotation.x = 0.42 * ramp;
      ag.torsoGroup.rotation.y = Math.sin(swingCyc) * 0.34 * ramp;
      ag.armL.rotation.x = (-0.85 - swingL * 0.75) * ramp;
      ag.armL.rotation.z = (0.22 + swingL * 0.18) * ramp;
      ag.elbowL.rotation.x = -0.95 + swingL * 0.65;
      ag.armR.rotation.x = (-0.85 - swingR * 0.75) * ramp;
      ag.armR.rotation.z = (-0.22 - swingR * 0.18) * ramp;
      ag.elbowR.rotation.x = -0.95 + swingR * 0.65;
      continue;
    }

    // Downed fighter on asphalt bottom-right at 01:58 - 02:25
    if (i === downedId && sec >= downedStart && sec <= downedEnd) {
      ag.root.position.set(x, groundY + 0.16, -z);
      ag.root.rotation.set(Math.PI * 0.49, Math.PI * 0.5 - yaw, 0.25);
      ag.legL.rotation.x = -0.35;
      ag.kneeL.rotation.x = 0.85;
      ag.legR.rotation.x = -0.15;
      ag.kneeR.rotation.x = 0.45;
      ag.armL.rotation.x = -0.8;
      ag.elbowL.rotation.x = -1.1;
      ag.armR.rotation.x = -0.3;
      ag.elbowR.rotation.x = -0.6;
      continue;
    }

    // Point 2: Late downed fighters on Zone 2 parking lot (smooth 1.5s fall/get-up transitions)
    if (lateDownedSet.has(ag.meta.id) && sec >= lateDownedWindow[0] && sec <= lateDownedWindow[1]) {
      const ldDrop = Math.max(
        0,
        Math.min(1, (sec - lateDownedWindow[0]) / 1.5, (lateDownedWindow[1] - sec) / 1.5)
      );
      ag.root.position.set(x, groundY + 0.16 * ldDrop, -z);
      ag.root.rotation.set(Math.PI * 0.49 * ldDrop, Math.PI * 0.5 - yaw, 0.25 * ldDrop);
      ag.legL.rotation.x = -0.35 * ldDrop;
      ag.kneeL.rotation.x = 0.85 * ldDrop;
      ag.legR.rotation.x = -0.15 * ldDrop;
      ag.kneeR.rotation.x = 0.45 * ldDrop;
      ag.armL.rotation.x = -0.8 * ldDrop;
      ag.elbowL.rotation.x = -0.20 - 0.90 * ldDrop;
      ag.armR.rotation.x = -0.3 * ldDrop;
      ag.elbowR.rotation.x = -0.20 - 0.40 * ldDrop;
      continue;
    }

    const nearestOpp = cachedOpp[i];
    const minD2 = cachedDist2[i];
    const isMovingFast = speed > 1.05;

    // Occasional temporary knockdown inside heavy melee (only when standing/fighting, not while sprinting)
    if (nearestOpp !== -1 && !isMovingFast && (i % 19 === 3) && !(i === flareWaverAgentId && flareWaverActive)) {
      const kdCycle = (sec + ag.meta.phase * 4.5) % 14.0;
      if (kdCycle > 5.5 && kdCycle < 9.0) {
        const drop = Math.min(1, (kdCycle - 5.5) * 3.0) * Math.min(1, (9.0 - kdCycle) * 2.2);
        ag.root.position.set(x, groundY + 0.16 * drop, -z);
        ag.root.rotation.set(Math.PI * 0.47 * drop, Math.PI * 0.5 - yaw, 0.3 * drop);
        ag.legL.rotation.x = -0.45 * drop;
        ag.kneeL.rotation.x = 1.05 * drop;
        ag.legR.rotation.x = -0.20 * drop;
        ag.kneeR.rotation.x = 0.65 * drop;
        ag.armL.rotation.x = -1.0 * drop;
        ag.elbowL.rotation.x = -1.2 * drop;
        ag.armR.rotation.x = -0.6 * drop;
        ag.elbowR.rotation.x = -0.9 * drop;
        continue;
      }
    }

    // --- ACTIVE MELEE COMBAT (only when planted/stationary; movers chase or flee instead!) ---
    if (nearestOpp !== -1 && !isMovingFast && !(i === flareWaverAgentId && flareWaverActive)) {
      const dx = posX[nearestOpp] - x;
      const dz = posZ[nearestOpp] - z;
      const faceOppYaw = Math.atan2(dz, dx);
      const dist = Math.sqrt(minD2);

      ag.root.position.set(x, groundY, -z);
      ag.root.rotation.y = Math.PI * 0.5 + faceOppYaw;

      const tCycle = sec * (4.6 + (i % 5) * 0.5) + ag.meta.phase * 2.9;
      const pattern = (i * 7 + Math.floor(sec * 0.6)) % 5;

      // Grounded planted boxing stance (no running legs while fighting)
      const bounce = Math.sin(tCycle * 1.4);
      ag.hipsGroup.position.y = 0.81 + bounce * 0.022;
      ag.legL.rotation.x = -0.22 + bounce * 0.04;
      ag.kneeL.rotation.x = 0.34 - bounce * 0.04;
      ag.legR.rotation.x = 0.18 - bounce * 0.03;
      ag.kneeR.rotation.x = 0.28 + bounce * 0.03;

      if (dist < 0.85 || pattern === 3) {
        const w = Math.sin(tCycle * 1.7);
        ag.hipsGroup.position.y = 0.74;
        ag.kneeL.rotation.x = 0.72;
        ag.kneeR.rotation.x = 0.65;
        ag.torsoGroup.rotation.x = 0.38;
        ag.torsoGroup.rotation.y = w * 0.35;
        ag.torsoGroup.rotation.z = w * 0.14;
        ag.armL.rotation.x = -1.15 + w * 0.22;
        ag.armL.rotation.z = 0.24;
        ag.elbowL.rotation.x = -1.05;
        ag.armR.rotation.x = -1.15 - w * 0.22;
        ag.armR.rotation.z = -0.24;
        ag.elbowR.rotation.x = -1.05;
        ag.headGroup.rotation.x = 0.20;
      } else if (pattern === 0) {
        const s = Math.pow(Math.max(0, Math.sin(tCycle)), 2.2);
        ag.hipsGroup.position.y = 0.77 - s * 0.04;
        ag.legL.rotation.x = -0.45 - s * 0.15;
        ag.kneeL.rotation.x = 0.62 + s * 0.18;
        ag.legR.rotation.x = 0.35 + s * 0.15;
        ag.kneeR.rotation.x = 0.25;
        ag.torsoGroup.rotation.y = -0.42 + s * 1.05;
        ag.torsoGroup.rotation.x = 0.18 + s * 0.24;
        ag.armR.rotation.x = -0.55 - s * 0.95;
        ag.armR.rotation.z = -0.18 - s * 0.15;
        ag.elbowR.rotation.x = -1.45 + s * 1.32;
        ag.armL.rotation.x = -0.68;
        ag.armL.rotation.z = 0.28;
        ag.elbowL.rotation.x = -1.55;
        ag.headGroup.rotation.y = -ag.torsoGroup.rotation.y * 0.65;
      } else if (pattern === 1) {
        const s = Math.sin(tCycle);
        if (s > 0) {
          const strike = s * s;
          ag.torsoGroup.rotation.y = 0.35 - strike * 0.95;
          ag.torsoGroup.rotation.x = 0.16 + strike * 0.20;
          ag.armL.rotation.x = -0.60 - strike * 0.85;
          ag.armL.rotation.z = 0.25 + strike * 0.35;
          ag.elbowL.rotation.x = -1.35 + strike * 0.45;
          ag.armR.rotation.x = -0.72;
          ag.armR.rotation.z = -0.25;
          ag.elbowR.rotation.x = -1.55;
        } else {
          const duck = -s;
          ag.hipsGroup.position.y = 0.80 - duck * 0.14;
          ag.kneeL.rotation.x = 0.50 + duck * 0.55;
          ag.kneeR.rotation.x = 0.45 + duck * 0.55;
          ag.torsoGroup.rotation.x = 0.18 + duck * 0.35;
          ag.torsoGroup.rotation.z = 0.26 * duck;
          ag.armL.rotation.x = -0.82;
          ag.elbowL.rotation.x = -1.60;
          ag.armR.rotation.x = -0.82;
          ag.elbowR.rotation.x = -1.60;
        }
      } else if (pattern === 2) {
        const raw = Math.max(0, Math.sin(tCycle * 0.9));
        const lift = Math.min(1, raw * 1.8);
        const snap = Math.pow(raw, 2.5);
        ag.hipsGroup.position.y = 0.84;
        ag.legL.rotation.x = -0.15;
        ag.kneeL.rotation.x = 0.32;
        ag.legR.rotation.x = 0.20 - lift * 1.45;
        ag.kneeR.rotation.x = 0.35 + lift * 1.05 - snap * 1.25;
        ag.torsoGroup.rotation.x = 0.10 - snap * 0.32;
        ag.armL.rotation.x = -0.75;
        ag.elbowL.rotation.x = -1.40;
        ag.armR.rotation.x = -0.35 + snap * 0.65;
        ag.elbowR.rotation.x = -0.95;
      } else {
        const rec = Math.pow(Math.max(0, Math.sin(tCycle)), 1.5);
        ag.hipsGroup.position.y = 0.78 - rec * 0.05;
        ag.kneeL.rotation.x = 0.55 + rec * 0.22;
        ag.kneeR.rotation.x = 0.48 + rec * 0.22;
        ag.torsoGroup.rotation.x = 0.08 - rec * 0.34;
        ag.headGroup.rotation.x = -0.42 * rec;
        ag.armL.rotation.x = -0.85 - rec * 0.35;
        ag.elbowL.rotation.x = -1.65;
        ag.armR.rotation.x = -0.85 - rec * 0.35;
        ag.elbowR.rotation.x = -1.65;
      }
      continue;
    }

    // --- NON-ENGAGED: NATURAL WALKING, SPRINTING, CHANTING, OR RELAXED STANDING ---
    ag.root.position.set(x, groundY, -z);
    ag.root.rotation.y = Math.PI * 0.5 - yaw;

    if (speed > 2.2) {
      // Natural athletic run (compact stride + proper knee bend on both phases, no speed-skater splits)
      const cyc = sec * 6.8 + ag.meta.phase;
      const s = Math.sin(cyc);
      ag.hipsGroup.position.y = 0.835 + Math.abs(Math.cos(cyc)) * 0.038;
      ag.legL.rotation.x = s * 0.44 - 0.06;
      ag.legR.rotation.x = -s * 0.44 - 0.06;
      ag.kneeL.rotation.x = 0.28 + (s > 0 ? s * 0.52 : -s * 0.26);
      ag.kneeR.rotation.x = 0.28 + (s < 0 ? -s * 0.52 : s * 0.26);
      ag.torsoGroup.rotation.x = 0.16;
      ag.torsoGroup.rotation.y = -s * 0.14;
      ag.armL.rotation.x = -s * 0.50;
      ag.armR.rotation.x = s * 0.50;
      ag.armL.rotation.z = 0.08;
      ag.armR.rotation.z = -0.08;
      ag.elbowL.rotation.x = -0.78 - Math.max(0, -s) * 0.22;
      ag.elbowR.rotation.x = -0.78 - Math.max(0, s) * 0.22;
    } else if (speed > 0.35) {
      // Natural brisk walk / jog (controlled stride, soft knees)
      const cyc = sec * (3.4 + Math.min(1.8, speed * 0.85)) + ag.meta.phase;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      const stride = Math.min(0.32, 0.12 + speed * 0.10);
      ag.hipsGroup.position.y = 0.855 + Math.abs(c) * 0.024;
      ag.hipsGroup.rotation.z = s * 0.04;
      ag.hipsGroup.rotation.y = s * 0.06;
      ag.legL.rotation.x = s * stride - 0.03;
      ag.legR.rotation.x = -s * stride - 0.03;
      ag.kneeL.rotation.x = 0.18 + (s > 0 ? s * 0.38 : -s * 0.16);
      ag.kneeR.rotation.x = 0.18 + (s < 0 ? -s * 0.38 : s * 0.16);
      ag.torsoGroup.rotation.x = 0.06 + speed * 0.03;
      ag.torsoGroup.rotation.y = -s * 0.12;
      ag.torsoGroup.rotation.z = -s * 0.03;
      ag.headGroup.rotation.y = s * 0.08 + Math.sin(sec * 1.3 + ag.meta.phase) * 0.10;
      ag.armL.rotation.x = -s * stride * 0.85 + 0.03;
      ag.armR.rotation.x = s * stride * 0.85 + 0.03;
      ag.armL.rotation.z = 0.09;
      ag.armR.rotation.z = -0.09;
      ag.elbowL.rotation.x = -0.30 - Math.max(0, -s) * 0.22;
      ag.elbowR.rotation.x = -0.30 - Math.max(0, s) * 0.22;
    } else {
      const b = Math.sin(sec * (2.2 + (i % 4) * 0.35) + ag.meta.phase);
      ag.hipsGroup.position.y = 0.865 + b * 0.012;
      ag.hipsGroup.rotation.z = b * 0.03;
      ag.legL.rotation.x = -0.08;
      ag.legR.rotation.x = 0.08;
      ag.kneeL.rotation.x = 0.14;
      ag.kneeR.rotation.x = 0.12;
      ag.torsoGroup.rotation.x = 0.05;
      ag.torsoGroup.rotation.y = b * 0.08;
      ag.headGroup.rotation.y = Math.sin(sec * 1.1 + ag.meta.phase) * 0.18;
      ag.armL.rotation.x = 0.03 + b * 0.04;
      ag.armR.rotation.x = 0.03 - b * 0.04;
      ag.armL.rotation.z = 0.09;
      ag.armR.rotation.z = -0.09;
      ag.elbowL.rotation.x = -0.22;
      ag.elbowR.rotation.x = -0.22;
    }

    // Chanting arms raised HIGH
    const chantingZenit = team === 'zenit' && sec >= 27.0 && sec <= 34.0 && (i % 3 !== 0);
    const chantingSpartakEarly = team === 'spartak' && sec >= 39.0 && sec <= 52.0 && (i % 7 !== 0);
    const victorySpartak = team === 'spartak' && sec >= 370.0 && (i % 2 === 0);
    if (chantingZenit || chantingSpartakEarly || victorySpartak) {
      const wave = Math.sin(sec * 7.2 + ag.meta.phase) * 0.28;
      const bounce = Math.abs(Math.sin(sec * 4.5 + ag.meta.phase)) * 0.05;
      ag.hipsGroup.position.y = 0.85 + bounce;
      ag.armR.rotation.x = -2.65 + wave;
      ag.armR.rotation.z = -0.18;
      ag.elbowR.rotation.x = -0.22;
      if (i % 2 === 0) {
        ag.armL.rotation.x = -2.55 - wave;
        ag.armL.rotation.z = 0.18;
        ag.elbowL.rotation.x = -0.25;
      }
    }

    // Iconic green-shirt guy waves his arm high at 01:07.2 - 01:09.8 (sec 67.2..69.8)
    if ((i === greenShirtId || ag.meta.shirt === '#22c55e') && sec >= 67.2 && sec <= 69.8) {
      ag.armR.rotation.x = -2.65;
      ag.elbowR.rotation.x = -0.20;
    }

    // Handheld Foreground Flare Waver (Agent 143, sec 85.5..96.5, 01:25.5-01:36.5)
    if (i === flareWaverAgentId && flareWaverActive) {
      ag.armR.rotation.x = -2.4 + Math.sin(sec * 7.0) * 0.4;
      ag.armR.rotation.z = -0.35 + Math.cos(sec * 7.0) * 0.45;
      ag.elbowR.rotation.x = -0.18;
    }
  }

  // Vehicles
  const v0 = sceneData.vehicles[f0];
  const v1 = sceneData.vehicles[f1];
  for (let i = 0; i < v0.length; i++) {
    const mesh = vehicleMeshes[v0[i].id];
    if (!mesh) continue;
    mesh.visible = v0[i].visible;
    mesh.position.set(
      THREE.MathUtils.lerp(v0[i].x, v1[i].x, alpha),
      0,
      -THREE.MathUtils.lerp(v0[i].z, v1[i].z, alpha)
    );
    let dYaw = v1[i].yaw - v0[i].yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    mesh.rotation.y = v0[i].yaw + dYaw * alpha;
  }

  // Multi-source smoke plumes + flying parabolic flare
  const s0 = sceneData.smoke[f0];
  const s1 = sceneData.smoke[f1];
  const smokeFrame = {
    x: THREE.MathUtils.lerp(s0.x, s1.x, alpha),
    z: THREE.MathUtils.lerp(s0.z, s1.z, alpha),
    intensity: THREE.MathUtils.lerp(s0.intensity, s1.intensity, alpha),
    center_x: THREE.MathUtils.lerp(s0.center_x ?? -1.0, s1.center_x ?? -1.0, alpha),
    center_z: THREE.MathUtils.lerp(s0.center_z ?? 15.5, s1.center_z ?? 15.5, alpha),
    center_intensity: THREE.MathUtils.lerp(s0.center_intensity || 0, s1.center_intensity || 0, alpha),
    left_x: THREE.MathUtils.lerp(s0.left_x ?? -16.0, s1.left_x ?? -16.0, alpha),
    left_z: THREE.MathUtils.lerp(s0.left_z ?? 16.0, s1.left_z ?? 16.0, alpha),
    left_intensity: THREE.MathUtils.lerp(s0.left_intensity || 0, s1.left_intensity || 0, alpha),
  };

  let flareFrame = null;
  if (sceneData.flare_arc && sceneData.flare_arc[f0]) {
    const fl0 = sceneData.flare_arc[f0];
    const fl1 = sceneData.flare_arc[f1] || fl0;
    const bothActive = Boolean(fl0.active && fl1.active);
    const active = bothActive || Boolean(fl0.active && alpha < 0.5) || Boolean(fl1.active && alpha >= 0.5);
    const src0 = fl0.active ? fl0 : fl1;
    const src1 = fl1.active ? fl1 : fl0;
    flareFrame = {
      active,
      x: THREE.MathUtils.lerp(src0.x, src1.x, alpha),
      y: THREE.MathUtils.lerp(src0.y, src1.y, alpha),
      z: THREE.MathUtils.lerp(src0.z, src1.z, alpha),
      trail_alpha: THREE.MathUtils.lerp(fl0.trail_alpha ?? 0, fl1.trail_alpha ?? 0, alpha),
    };
  }
  smokeSystem.update(sec, smokeFrame, flareFrame);

  // Original Window Camera mode (follows cameraman across all 3 zones)
  if (camMode === 'window' && sceneData.camera_track && sceneData.camera_track[f0]) {
    const c0 = sceneData.camera_track[f0];
    const c1 = sceneData.camera_track[f1] || c0;
    const px = THREE.MathUtils.lerp(c0.px ?? 0.0, c1.px ?? 0.0, alpha);
    const py = THREE.MathUtils.lerp(c0.py ?? 15.0, c1.py ?? 15.0, alpha);
    const pz = THREE.MathUtils.lerp(c0.pz ?? 20.0, c1.pz ?? 20.0, alpha);
    const tx = THREE.MathUtils.lerp(c0.tx, c1.tx, alpha);
    const tz = THREE.MathUtils.lerp(c0.tz, c1.tz, alpha);
    const fov = THREE.MathUtils.lerp(c0.fov, c1.fov, alpha);
    camera.position.set(px, py, pz);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    controls.target.set(tx, 1.5, -tz);
    controls.update();
  }

  // Minimalist HUD updates
  const clockStr = formatClock(sec);
  timeDisplay.textContent = clockStr;
  pipTime.textContent = clockStr;
  const pct = THREE.MathUtils.clamp((sec / getDuration()) * 100, 0, 100);
  scrubberFill.style.width = `${pct.toFixed(3)}%`;
  scrubberThumb.style.left = `${pct.toFixed(3)}%`;
  scrubberTrack.setAttribute('aria-valuenow', sec.toFixed(1));
}

// --- WASD + QE + Dual Translucent Flight Sticks ---
const fwdVec = new THREE.Vector3();
const flatFwdVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const offsetVec = new THREE.Vector3();
const upAxis = new THREE.Vector3(0, 1, 0);

function handleFlightControls(dt) {
  if (camMode === 'window') return;

  const baseSpeed = (keys['ShiftLeft'] || keys['ShiftRight'] ? 32 : 16) * dt;
  camera.getWorldDirection(fwdVec);
  flatFwdVec.set(fwdVec.x, 0, fwdVec.z);
  if (flatFwdVec.lengthSq() < 1e-6) flatFwdVec.set(0, 0, -1);
  flatFwdVec.normalize();
  rightVec.crossVectors(flatFwdVec, camera.up).normalize();

  const delta = new THREE.Vector3();

  // Keyboard WASD + QE
  if (keys['KeyW']) delta.addScaledVector(fwdVec, baseSpeed);
  if (keys['KeyS']) delta.addScaledVector(fwdVec, -baseSpeed);
  if (keys['KeyD']) delta.addScaledVector(rightVec, baseSpeed);
  if (keys['KeyA']) delta.addScaledVector(rightVec, -baseSpeed);
  if (keys['KeyE']) delta.y += baseSpeed;
  if (keys['KeyQ']) delta.y -= baseSpeed;

  // Bottom-left flight stick (#stick-move): 360° forward/back/strafe in camera's facing direction
  if (Math.abs(stickMove.x) > 0.04 || Math.abs(stickMove.y) > 0.04) {
    const stickSpeed = 20.0 * dt;
    delta.addScaledVector(flatFwdVec, -stickMove.y * stickSpeed);
    delta.addScaledVector(rightVec, stickMove.x * stickSpeed);
  }

  // Bottom-right flight stick (#stick-look): left/right = smooth camera yaw, up/down = altitude
  if (Math.abs(stickLook.y) > 0.04) {
    delta.y += -stickLook.y * 14.0 * dt;
  }

  if (delta.lengthSq() > 0) {
    camera.position.add(delta);
    controls.target.add(delta);
    // Keep camera above ground
    if (camera.position.y < 1.2) {
      const lift = 1.2 - camera.position.y;
      camera.position.y += lift;
      controls.target.y += lift;
    }
  }

  if (Math.abs(stickLook.x) > 0.04) {
    const yawDelta = -stickLook.x * 1.45 * dt;
    offsetVec.subVectors(controls.target, camera.position);
    offsetVec.applyAxisAngle(upAxis, yawDelta);
    controls.target.copy(camera.position).add(offsetVec);
  }
}

// --- Main Loop ---
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (sceneData && isPlaying && !introActive) {
    const audioMaster = soundEnabled && refVideo && !refVideo.paused && refVideo.readyState >= 2;
    const dur = getDuration();
    if (audioMaster) {
      // Video/audio element is the master clock — ZERO audio chewing, ZERO re-seek stutter!
      currentTime = THREE.MathUtils.clamp(refVideo.currentTime, 0, dur);
    } else {
      currentTime = THREE.MathUtils.clamp(currentTime + dt, 0, dur);
    }

    // Gently rotate jog wheel visual indicator while playing (30 deg/s = 12s per rev)
    if (!jogScrubbing) {
      setJogVisualAngle((currentTime / 12.0) * 360.0);
    }

    if (currentTime >= OUTRO_TRIGGER_SEC || (audioMaster && refVideo.ended)) {
      currentTime = Math.min(currentTime, dur);
      showOutro();
    } else {
      syncVideos(false);
    }
  }

  handleFlightControls(dt);
  if (camMode !== 'window') controls.update();
  updateSceneAtTime(currentTime);
  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

init();
requestAnimationFrame(animate);
