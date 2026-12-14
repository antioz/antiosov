(() => {
  'use strict';

  const STAGE_SIZE = 720;
  const API = 'https://functions.yandexcloud.net/d4e4jvlnemvp9ft3r5dv';
  const MODE = window.NG_CUSTOM_MODE === 'predict' ? 'predict' : 'greet';
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(window.location.search);
  let ORDER_ID = (qs.get('id') || '').toLowerCase();
  let ORDER_K = qs.get('k') || '';
  const VIEW_CARD = (qs.get('c') || '').toLowerCase();
  const DEMO_CODE = qs.get('demo') || '';
  const IS_DESKTOP = !/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(navigator.userAgent) && window.innerWidth >= 768;

  const form = $('ct-form');
  const stageBox = $('ct-stage');
  const canvas = $('ct-canvas');
  const ctx = canvas.getContext('2d');
  const recBadge = $('ct-rec-badge');
  const playOverlay = $('ct-play-overlay');
  const playBtn = $('ct-play-btn');
  const loadingOverlay = $('ct-loading');
  const loadingText = $('ct-loading-text');
  const errorBox = $('ct-error');
  const policyFallback = $('ct-policy-fallback');
  const retryRawBtn = $('ct-retry-raw');
  const refundBtn = $('ct-refund');
  let refundedLocal = false;

  const uploadBox = $('ct-upload');
  const fileInput = $('ct-file');
  const uploadEmpty = $('ct-upload-empty');
  const uploadFilled = $('ct-upload-filled');
  const thumbImg = $('ct-thumb');
  const filenameEl = $('ct-filename');

  const tagsWrap = $('ct-tags');
  const decorToggle = $('ct-decor-toggle');
  const decorBody = $('ct-decor-body');
  const decorMeta = $('ct-decor-meta');
  const snowCheck = $('ct-snow');
  const voicesWrap = $('ct-voices');
  const genderBtns = Array.from(document.querySelectorAll('[data-gender]'));

  const nameInput = $('ct-name');
  const senderInput = $('ct-sender');
  const supportLink = $('ct-support');
  const textWrap = $('ct-text-wrap');
  const textInput = $('ct-text');
  const counterEl = $('ct-counter');
  const emailInput = $('ct-email');
  const offerCheck = $('ct-offer');
  const consentCheck = $('ct-consent');
  const submitBtn = $('ct-submit');

  const resultBox = $('ct-result');
  const titleEl = $('ct-title');
  const subEl = $('ct-sub');
  const doneEl = $('ct-done');
  const forEl = $('ct-for');
  const downloadBtn = $('ct-download-btn');
  const moreBtn = $('ct-more-btn');
  const copyBtn = $('ct-copy-btn');
  const regenBtn = $('ct-regen-btn');
  const upsellBox = $('ct-upsell');
  const upsellText = $('ct-upsell-text');
  const upsellBtn = $('ct-upsell-btn');
  const nextForm = $('ct-next-form');
  const nextNameInput = $('ct-next-name');
  const nextTextWrap = $('ct-next-text-wrap');
  const nextTextInput = $('ct-next-text');
  const nextCounterEl = $('ct-next-counter');
  const nextSubmitBtn = $('ct-next-submit');
  const viewerBox = $('ct-viewer');
  const qrBox = $('ct-qr-box');
  const qrSvgWrap = $('ct-qr-svg');
  const qrStatusEl = $('ct-qr-status');
  const qrCardLink = $('ct-qr-card-link');
  const qrCancelBtn = $('ct-qr-cancel');
  let qrPollActive = false;

  if (MODE === 'predict') {
    if (textWrap) textWrap.hidden = true;
    if (nextTextWrap) nextTextWrap.hidden = true;
  }

  // State — все 6 голосов вшиты локально, чтобы список работал мгновенно на мобилке даже без ответа API
  let allVoices = [
    { id: 'm_announcer', gender: 'male', label: 'Первый' },
    { id: 'm_cringe', gender: 'male', label: 'Второй' },
    { id: 'm_plain', gender: 'male', label: 'Третий' },
    { id: 'f_announcer', gender: 'female', label: 'Первый' },
    { id: 'f_cringe', gender: 'female', label: 'Второй' },
    { id: 'f_plain', gender: 'female', label: 'Третий' }
  ];
  let selectedGender = 'male';
  let selectedVoiceId = 'm_announcer';
  let uploadedDataUrl = null;
  let state = null;
  let activeImage = null;
  let baseCanvas = null;
  let bottomCanvas = null;
  let topCanvas = null;
  let cutParams = { mouthY: 0.56, centerX: 0.5, headWidth: 0.52, topY: 0.06 };
  let snowOn = false;
  let sparklerOn = false;
  let garlandOn = false;
  let champagneOn = false;
  let sausageOn = false;
  let twinkleOn = false;

  // Искры для бенгальского огня (простые золотые брызги)
  const sparks = Array.from({ length: 28 }, (_, i) => ({
    angle: (i / 28) * Math.PI * 2 + Math.random() * 0.4,
    speed: 45 + Math.random() * 95,
    life: Math.random(),
    maxLife: 0.45 + Math.random() * 0.55,
    size: 1.4 + Math.random() * 2.2
  }));

  // Пузырьки шампанского (поднимаются вверх из левой-нижней зоны бокала)
  const bubbles = Array.from({ length: 18 }, () => ({
    x: STAGE_SIZE * (0.15 + Math.random() * 0.16),
    y: STAGE_SIZE * (0.45 + Math.random() * 0.35),
    r: 1.8 + Math.random() * 3.4,
    vy: 28 + Math.random() * 38,
    phase: Math.random() * Math.PI * 2
  }));

  // Лёгкий тёплый пар от сосиски на вилке
  const steam = Array.from({ length: 7 }, (_, i) => ({
    phase: i * 1.1,
    progress: i / 7
  }));

  // Мерцающие звёздочки-блики (для колпака / свитера)
  const twinkles = Array.from({ length: 14 }, (_, i) => ({
    x: STAGE_SIZE * (0.08 + ((i * 37) % 84) / 100),
    y: STAGE_SIZE * (0.08 + ((i * 53) % 72) / 100),
    r: 4 + (i % 4) * 2.5,
    phase: i * 0.9
  }));

  // Мягкие огни гирлянды (боке по верхнему краю и углам)
  const bokeh = [
    { x: 0.10, y: 0.10, r: 34, phase: 0.0, hue: '255, 224, 150' },
    { x: 0.24, y: 0.06, r: 22, phase: 1.1, hue: '255, 195, 120' },
    { x: 0.42, y: 0.08, r: 28, phase: 2.3, hue: '255, 235, 180' },
    { x: 0.64, y: 0.06, r: 24, phase: 0.7, hue: '255, 200, 130' },
    { x: 0.82, y: 0.11, r: 36, phase: 1.9, hue: '255, 228, 160' },
    { x: 0.92, y: 0.22, r: 26, phase: 2.8, hue: '255, 210, 140' },
    { x: 0.07, y: 0.26, r: 24, phase: 1.5, hue: '255, 215, 145' }
  ];

  const demoCache = new Map();
  let demoAudio = null;
  let demoPlayingId = null;
  let demoLoadingId = null;

  let audioCtx = null;
  let audioBuffer = null;
  let audioEl = null;
  let audioBlobUrl = null;
  let audioEnvelope = null; // 60 Гц RMS-огибающая для синхронизации рта без Web Audio вывода (работает на iPhone в Silent Mode!)
  let audioSource = null;
  let analyser = null;
  let timeData = null;
  let isPlaying = false;
  let playStartedAt = 0;
  let playDuration = 0;
  let phrases = [];
  let isRecording = false;

  // 4-ступенчатая канадская анимация Терренса и Филлипа (1-в-1 из ng.js)
  let targetState = 0;
  let animLift = 0;
  let animTilt = 0;
  let tiltSign = 1;
  let lastSwitch = 0;
  let smoothedLevel = 0;
  let lastTs = performance.now();

  const snowflakes = Array.from({ length: 42 }, () => ({
    x: Math.random() * STAGE_SIZE,
    y: Math.random() * STAGE_SIZE,
    r: 1.4 + Math.random() * 2.6,
    vy: 0.4 + Math.random() * 0.9,
    vx: (Math.random() - 0.5) * 0.35,
    phase: Math.random() * Math.PI * 2
  }));

  // ---------- helpers ----------
  function showError(msg) {
    errorBox.hidden = !msg;
    errorBox.textContent = msg || '';
    if (msg) errorBox.classList.add('err');
    if (refundBtn) refundBtn.hidden = !(msg && state && state.status === 'paid' && !refundedLocal);
  }
  function setLoading(on, text = 'Работаю…') {
    loadingOverlay.hidden = !on;
    loadingText.textContent = text;
  }
  async function api(action, { method = 'GET', body, params = {}, timeoutMs = 60000 } = {}) {
    const url = new URL(API);
    url.searchParams.set('a', action);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url.toString(), {
        method,
        headers: body ? { 'Content-Type': 'text/plain;charset=UTF-8' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: ctrl.signal
      });
    } catch (e) {
      clearTimeout(timer);
      if (e && e.name === 'AbortError') {
        throw new Error('Сервер долго не отвечает. Если включён VPN — выключите его и попробуйте ещё раз.');
      }
      throw new Error('Ошибка сети. Если включён VPN — выключите его и попробуйте ещё раз.');
    }
    clearTimeout(timer);
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const err = new Error((data && data.message) || `Ошибка ${res.status}`);
      err.code = data && data.error;
      err.status = res.status;
      throw err;
    }
    return data;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hasAnyAi = (opts) => Boolean(opts && Object.values(opts).some(Boolean));

  // ---------- decor / voices ----------
  function getOptions() {
    const o = {};
    tagsWrap.querySelectorAll('input[name="opt"]').forEach((cb) => { o[cb.value] = cb.checked; });
    return o;
  }
  function syncDecorMeta() {
    const n = tagsWrap.querySelectorAll('input[type="checkbox"]:checked').length;
    decorMeta.textContent = n ? `Выбрано: ${n}` : 'Без оформления';
  }
  decorToggle.addEventListener('click', () => {
    const open = decorBody.hidden;
    decorBody.hidden = !open;
    decorToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    decorToggle.querySelector('span').textContent = open ? '− Добавить оформление' : '+ Добавить оформление';
  });
  tagsWrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => cb.addEventListener('change', syncDecorMeta));
  syncDecorMeta();

  function renderVoices() {
    const list = allVoices.filter((v) => v.gender === selectedGender);
    if (!list.some((v) => v.id === selectedVoiceId) && list[0]) selectedVoiceId = list[0].id;
    voicesWrap.innerHTML = '';
    list.forEach((v) => {
      const row = document.createElement('div');
      row.className = 'ct-voice-row' + (v.id === selectedVoiceId ? ' is-on' : '');
      const nameSpan = document.createElement('span');
      nameSpan.className = 'ct-voice-name';
      nameSpan.textContent = v.label;
      const play = document.createElement('button');
      play.type = 'button';
      const playing = demoPlayingId === v.id;
      const loading = demoLoadingId === v.id;
      play.className = 'ct-play-demo' + (playing ? ' is-playing' : '');
      play.title = 'Послушать голос';
      play.disabled = loading;
      play.textContent = loading ? '…' : playing ? '■' : '▶';
      play.addEventListener('click', (e) => { e.stopPropagation(); toggleVoiceDemo(v.id); });
      row.addEventListener('click', () => { selectedVoiceId = v.id; renderVoices(); });
      row.appendChild(nameSpan);
      row.appendChild(play);
      voicesWrap.appendChild(row);
    });
  }
  function stopVoiceDemo() {
    if (demoAudio) { demoAudio.pause(); demoAudio.currentTime = 0; demoAudio = null; }
    demoPlayingId = null;
    demoLoadingId = null;
    renderVoices();
  }
  async function toggleVoiceDemo(voiceId) {
    if (demoPlayingId === voiceId) { stopVoiceDemo(); return; }
    stopVoiceDemo();
    demoLoadingId = voiceId;
    renderVoices();
    try {
      let audio = demoCache.get(voiceId);
      if (!audio) {
        audio = new Audio(`/products/ng-2027/voice-demos/${encodeURIComponent(voiceId)}.mp3`);
        audio.playsInline = true;
        demoCache.set(voiceId, audio);
      } else {
        audio.currentTime = 0;
      }
      demoAudio = audio;
      audio.onended = () => { if (demoAudio === audio) stopVoiceDemo(); };
      audio.onerror = () => { demoCache.delete(voiceId); if (demoAudio === audio) stopVoiceDemo(); };
      await audio.play();
      if (demoAudio === audio) {
        demoLoadingId = null;
        demoPlayingId = voiceId;
        renderVoices();
      }
    } catch {
      demoCache.delete(voiceId);
      stopVoiceDemo();
    }
  }
  genderBtns.forEach((btn) => btn.addEventListener('click', () => {
    selectedGender = btn.dataset.gender;
    genderBtns.forEach((b) => b.classList.toggle('is-on', b === btn));
    renderVoices();
  }));

  const syncCounter = () => { if (counterEl && textInput) counterEl.textContent = `${textInput.value.length} / 300`; };
  if (textInput) textInput.addEventListener('input', syncCounter);
  syncCounter();
  const syncNextCounter = () => { if (nextCounterEl && nextTextInput) nextCounterEl.textContent = `${nextTextInput.value.length} / 300`; };
  if (nextTextInput) nextTextInput.addEventListener('input', syncNextCounter);
  syncNextCounter();

  // ---------- upload (компактный ресайз 720px / 0.80 — в 6-8 раз быстрее через VPN!) ----------
  function readAndResizeFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Не удалось открыть изображение'));
        img.onload = () => {
          const maxSide = 640;
          let w = img.naturalWidth, h = img.naturalHeight;
          if (w > maxSide || h > maxSide) {
            const s = maxSide / Math.max(w, h);
            w = Math.round(w * s); h = Math.round(h * s);
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.72));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  async function handleFile(file) {
    if (!file) return;
    showError('');
    try {
      uploadedDataUrl = await readAndResizeFile(file);
      thumbImg.src = uploadedDataUrl;
      filenameEl.textContent = file.name || 'photo.jpg';
      uploadEmpty.hidden = true;
      uploadFilled.hidden = false;
    } catch (err) { showError(err.message); }
  }
  fileInput.addEventListener('change', (e) => handleFile(e.target.files && e.target.files[0]));
  uploadBox.addEventListener('dragover', (e) => { e.preventDefault(); uploadBox.classList.add('is-drag'); });
  uploadBox.addEventListener('dragleave', () => uploadBox.classList.remove('is-drag'));
  uploadBox.addEventListener('drop', (e) => {
    e.preventDefault(); uploadBox.classList.remove('is-drag');
    handleFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
  });

  // ---------- character / accurate mouth detection (MediaPipe + FaceDetector) ----------
  function makeSquareCanvas(img) {
    const c = document.createElement('canvas');
    c.width = STAGE_SIZE; c.height = STAGE_SIZE;
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2, sy = Math.max(0, (sh - side) * 0.22);
    c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, STAGE_SIZE, STAGE_SIZE);
    return c;
  }

  let mpTasksPromise = null;
  async function loadMediaPipe() {
    if (!mpTasksPromise) {
      mpTasksPromise = (async () => {
        const mod = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
        const fileset = await mod.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );
        const [landmarker, segmenter] = await Promise.all([
          mod.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
              delegate: 'CPU'
            },
            runningMode: 'IMAGE',
            numFaces: 1
          }),
          mod.ImageSegmenter.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
              delegate: 'CPU'
            },
            runningMode: 'IMAGE',
            outputCategoryMask: false,
            outputConfidenceMasks: true
          }).catch(() => null)
        ]);
        return { landmarker, segmenter };
      })();
    }
    return Promise.race([mpTasksPromise, sleep(12000).then(() => null)]);
  }

  function extractPersonMask(segmenter, srcCanvas, nosePt) {
    if (!segmenter) return null;
    try {
      const seg = segmenter.segment(srcCanvas);
      const masks = seg && seg.confidenceMasks;
      if (!masks || !masks.length) return null;
      const nx = nosePt ? Math.min(STAGE_SIZE - 1, Math.max(0, Math.round(nosePt.x * STAGE_SIZE))) : Math.floor(STAGE_SIZE / 2);
      const ny = nosePt ? Math.min(STAGE_SIZE - 1, Math.max(0, Math.round(nosePt.y * STAGE_SIZE))) : Math.floor(STAGE_SIZE / 2);

      // Выбираем маску (и при необходимости инвертируем), у которой в точке носа значение выше, чем в углах кадра
      let best = null;
      let bestScore = -2;
      for (let i = 0; i < masks.length; i++) {
        const m = masks[i];
        const arr = m.getAsFloat32Array();
        const mw = m.width, mh = m.height;
        const at = (px, py) => arr[Math.min(mh - 1, Math.floor((py * mh) / STAGE_SIZE)) * mw + Math.min(mw - 1, Math.floor((px * mw) / STAGE_SIZE))];
        const noseVal = at(nx, ny);
        const bgVal = (at(6, 6) + at(STAGE_SIZE - 7, 6) + at(6, Math.floor(STAGE_SIZE * 0.25)) + at(STAGE_SIZE - 7, Math.floor(STAGE_SIZE * 0.25))) / 4;
        const score = noseVal - bgVal;
        if (Math.abs(score) > bestScore) {
          bestScore = Math.abs(score);
          best = { arr: new Float32Array(arr), mw, mh, invert: score < 0 };
        }
      }
      if (typeof seg.close === 'function') seg.close();
      if (!best || bestScore < 0.15) return null;

      const out = new Float32Array(STAGE_SIZE * STAGE_SIZE);
      for (let y = 0; y < STAGE_SIZE; y++) {
        const sy = Math.min(best.mh - 1, Math.floor((y * best.mh) / STAGE_SIZE));
        for (let x = 0; x < STAGE_SIZE; x++) {
          const sx = Math.min(best.mw - 1, Math.floor((x * best.mw) / STAGE_SIZE));
          const v = best.arr[sy * best.mw + sx];
          out[y * STAGE_SIZE + x] = best.invert ? (1 - v) : v;
        }
      }
      return out;
    } catch {
      return null;
    }
  }

  async function detectWithMediaPipe(srcCanvas) {
    try {
      const mp = await loadMediaPipe();
      if (!mp || !mp.landmarker) return null;
      const res = mp.landmarker.detect(srcCanvas);
      const pts = res && res.faceLandmarks && res.faceLandmarks[0];
      if (!pts || pts.length < 455) return null;
      const upperLip = pts[13];
      const lowerLip = pts[14];
      const leftMouth = pts[61];
      const rightMouth = pts[291];
      const leftCheek = pts[234];
      const rightCheek = pts[454];
      const forehead = pts[10];
      const faceLeft = Math.min(pts[234].x, pts[93].x, pts[132].x, pts[58].x, pts[172].x);
      const faceRight = Math.max(pts[454].x, pts[323].x, pts[361].x, pts[288].x, pts[397].x);
      const mouthX = (upperLip.x + lowerLip.x) / 2;
      const mouthY = (upperLip.y + lowerLip.y) / 2;
      const centerX = (faceLeft + faceRight) / 2;
      const faceW = Math.max(faceRight - faceLeft, Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y));
      const headWidth = Math.min(0.88, Math.max(0.32, faceW * 1.48));
      const topY = Math.max(0.02, forehead.y - faceW * 0.65);
      // Точный угол наклона рта (ограничиваем ±35° от артефактов)
      let angle = Math.atan2(rightMouth.y - leftMouth.y, rightMouth.x - leftMouth.x);
      if (angle > 0.6) angle = 0.6;
      if (angle < -0.6) angle = -0.6;
      const leftContour = [127, 234, 93, 132, 58, 172].map((i) => [pts[i].x, pts[i].y]);
      const rightContour = [356, 454, 323, 361, 288, 397].map((i) => [pts[i].x, pts[i].y]);
      const earY = Math.min(pts[234].y, pts[454].y);
      const mask = extractPersonMask(mp.segmenter, srcCanvas, pts[1]);
      return {
        mouthX: Math.min(0.80, Math.max(0.20, mouthX)),
        mouthY: Math.min(0.82, Math.max(0.30, mouthY)),
        centerX: Math.min(0.75, Math.max(0.25, centerX)),
        faceLeft: Math.max(0.02, faceLeft),
        faceRight: Math.min(0.98, faceRight),
        faceW,
        headWidth,
        topY,
        earY,
        leftContour,
        rightContour,
        angle,
        mask
      };
    } catch {
      return null;
    }
  }

  async function detectCut(srcCanvas) {
    const mp = await detectWithMediaPipe(srcCanvas);
    if (mp) return mp;

    if ('FaceDetector' in window) {
      try {
        const det = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
        const faces = await det.detect(srcCanvas);
        if (faces && faces.length) {
          const box = faces[0].boundingBox;
          const lm = (faces[0].landmarks || []).find((l) => l.type === 'mouth');
          let my = (box.y + box.height * 0.78) / STAGE_SIZE;
          if (lm && lm.locations && lm.locations.length) {
            my = (lm.locations.reduce((a, p) => a + p.y, 0) / lm.locations.length) / STAGE_SIZE;
          }
          const cx = Math.min(0.75, Math.max(0.25, (box.x + box.width / 2) / STAGE_SIZE));
          return {
            mouthX: cx,
            mouthY: Math.min(0.8, Math.max(0.32, my)),
            centerX: cx,
            headWidth: Math.min(0.84, Math.max(0.30, (box.width * 1.42) / STAGE_SIZE)),
            topY: Math.max(0.02, (box.y - box.height * 0.45) / STAGE_SIZE),
            angle: 0,
            mask: null
          };
        }
      } catch {}
    }
    return { mouthX: 0.5, mouthY: 0.56, centerX: 0.5, headWidth: 0.52, topY: 0.06, angle: 0, mask: null };
  }

  function medianNum(arr) {
    if (!arr.length) return 128;
    arr.sort((a, b) => a - b);
    return arr[arr.length >> 1];
  }

  function interpContourX(pts, yNorm, fallbackX) {
    if (!Array.isArray(pts) || pts.length < 2) return fallbackX;
    if (yNorm <= pts[0][1]) return pts[0][0];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      if (yNorm >= y0 && yNorm <= y1) {
        const dy = y1 - y0;
        if (Math.abs(dy) < 1e-5) return (x0 + x1) / 2;
        return x0 + ((yNorm - y0) / dy) * (x1 - x0);
      }
    }
    return pts[pts.length - 1][0];
  }

  // Попиксельный вырез головы: ниже ушей — строго по овалу лица MediaPipe (воротник и плечи не попадают!), выше — по силуэту Selfie Segmenter
  function buildLayers(personMask) {
    if (!baseCanvas) return;
    const S = STAGE_SIZE;
    const mouthPx = Math.round((cutParams.mouthX ?? cutParams.centerX) * S);
    const mouthPy = Math.round(cutParams.mouthY * S);
    const centerPx = Math.round((cutParams.centerX ?? 0.5) * S);
    const angle = Number.isFinite(cutParams.angle) ? cutParams.angle : 0;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    const halfW = Math.round((cutParams.headWidth * S) / 2);
    const faceWPx = Math.round((cutParams.faceW || (cutParams.headWidth / 1.48)) * S);
    const faceLeftPx = Math.round((cutParams.faceLeft ?? (centerPx / S - (faceWPx / S) * 0.5)) * S);
    const faceRightPx = Math.round((cutParams.faceRight ?? (centerPx / S + (faceWPx / S) * 0.5)) * S);
    const topPx = Math.max(0, Math.round((cutParams.topY ?? 0.05) * S));
    const earPx = Math.round((cutParams.earY ?? Math.max(0.1, cutParams.mouthY - (cutParams.faceW || 0.35) * 0.45)) * S);
    const hasContour = Array.isArray(cutParams.leftContour) && cutParams.leftContour.length >= 2
      && Array.isArray(cutParams.rightContour) && cutParams.rightContour.length >= 2;

    const bot = document.createElement('canvas');
    bot.width = S; bot.height = S;
    const bctx = bot.getContext('2d');
    bctx.drawImage(baseCanvas, 0, 0);

    const top = document.createElement('canvas');
    top.width = S; top.height = S;
    const tctx = top.getContext('2d');

    try {
      const srcImg = baseCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, S, S);
      const src = srcImg.data;
      const topImg = tctx.createImageData(S, S);
      const topData = topImg.data;
      const botImg = bctx.getImageData(0, 0, S, S);
      const botData = botImg.data;

      const headH = Math.max(120, mouthPy - topPx);
      const upperMaxHalf = Math.max(halfW * 1.18, faceWPx * 0.98);
      const rowMinX = new Int32Array(S).fill(S);
      const rowMaxX = new Int32Array(S).fill(-1);

      // 1. Вырезаем верхнюю часть головы: ниже ушей — строго по овалу лица (без воротника и плеч!), выше — полный силуэт с волосами/колпаком
      for (let y = 0; y < S; y++) {
        const yNorm = y / S;
        const cLeftPx = hasContour ? interpContourX(cutParams.leftContour, yNorm, faceLeftPx / S) * S : faceLeftPx;
        const cRightPx = hasContour ? interpContourX(cutParams.rightContour, yNorm, faceRightPx / S) * S : faceRightPx;

        for (let x = 0; x < S; x++) {
          const dx = x - mouthPx;
          const dy = y - mouthPy;
          const ry = -dx * sinA + dy * cosA;
          if (ry > 0.5) continue;

          let boundL, boundR;
          if (y >= earPx) {
            // От ушей до рта: строго овал лица + запас на бороду (7% у рта → 14% у ушей)
            const earFrac = Math.min(1, Math.max(0, (mouthPy - y) / Math.max(1, mouthPy - earPx)));
            const jawPad = faceWPx * (0.07 + 0.07 * earFrac);
            boundL = cLeftPx - jawPad;
            boundR = cRightPx + jawPad;
          } else {
            // Выше ушей (виски, волосы, колпак): плеч и воротника тут нет
            const upFrac = Math.min(1, Math.max(0, -ry / headH));
            const expand = Math.sin(upFrac * Math.PI * 0.65);
            const halfSpan = faceWPx * 0.66 + (upperMaxHalf - faceWPx * 0.66) * expand;
            boundL = Math.min(faceLeftPx - faceWPx * 0.16, centerPx - halfSpan);
            boundR = Math.max(faceRightPx + faceWPx * 0.16, centerPx + halfSpan);
          }
          if (x < boundL || x > boundR) continue;

          let alpha = 0;
          if (personMask) {
            const m = personMask[y * S + x];
            if (m > 0.42) alpha = Math.min(1, (m - 0.42) / 0.22);
            // Внутри самого овала лица страхуем от дыр (очки, блики)
            if (x >= cLeftPx && x <= cRightPx && ry >= -faceWPx * 0.85) {
              alpha = Math.max(alpha, 1);
            }
          } else {
            const halfSpan = Math.max(1, (boundR - boundL) / 2);
            const midX = (boundL + boundR) / 2;
            const nx = (x - midX) / halfSpan;
            const ny = (ry + headH * 0.45) / (headH * 0.62);
            const d2 = nx * nx + ny * ny;
            if (d2 <= 1) alpha = d2 > 0.85 ? (1 - d2) / 0.15 : 1;
          }

          // Мягкий 2px край по границе овала челюсти (чтобы срез рядом с воротником был аккуратным)
          if (y >= earPx && alpha > 0) {
            const distEdge = Math.min(x - boundL, boundR - x);
            if (distEdge < 2) alpha *= Math.max(0, distEdge / 2);
          }

          if (alpha > 0.02) {
            const idx = (y * S + x) * 4;
            topData[idx] = src[idx];
            topData[idx + 1] = src[idx + 1];
            topData[idx + 2] = src[idx + 2];
            topData[idx + 3] = Math.round(alpha * 255);
            if (x < rowMinX[y]) rowMinX[y] = x;
            if (x > rowMaxX[y]) rowMaxX[y] = x;
          }
        }
      }

      // 2. Собираем глобальный медианный цвет чистого фона (где personMask < 0.08)
      const gR = [], gG = [], gB = [];
      const bgMaxY = Math.min(S - 4, Math.max(100, mouthPy));
      for (let y = 6; y < bgMaxY; y += 6) {
        for (let x = 6; x < S - 6; x += 6) {
          const isBg = personMask ? personMask[y * S + x] < 0.08 : (x < S * 0.14 || x > S * 0.86);
          if (!isBg) continue;
          const idx = (y * S + x) * 4;
          gR.push(src[idx]); gG.push(src[idx + 1]); gB.push(src[idx + 2]);
        }
      }
      const globalBg = [medianNum(gR), medianNum(gG), medianNum(gB)];

      // 3. Для каждой строки ищем ЧИСТЫЙ фон слева и справа (пропуская кожу/плечи/ореол, медиана против искр!)
      const rowBgL = new Array(S).fill(null);
      const rowBgR = new Array(S).fill(null);
      const sampleCleanBg = (y, startX, step) => {
        let x = startX;
        // Сначала выходим за пределы силуэта человека
        if (personMask) {
          while (x >= 2 && x < S - 2 && personMask[y * S + x] >= 0.08) x += step;
          x += step * 5; // отступаем от края маски, чтобы не цеплять ореол кожи/волос
        }
        const rs = [], gs = [], bs = [];
        for (let tries = 0; tries < 70 && rs.length < 28 && x >= 2 && x < S - 2; tries++, x += step) {
          if (personMask && personMask[y * S + x] >= 0.08) continue;
          const idx = (y * S + x) * 4;
          rs.push(src[idx]); gs.push(src[idx + 1]); bs.push(src[idx + 2]);
        }
        if (rs.length < 4) return null;
        return [medianNum(rs), medianNum(gs), medianNum(bs)];
      };

      for (let y = 0; y < S; y++) {
        if (rowMinX[y] > rowMaxX[y]) continue;
        const l = sampleCleanBg(y, rowMinX[y] - 6, -1);
        const r = sampleCleanBg(y, rowMaxX[y] + 6, 1);
        rowBgL[y] = l || r;
        rowBgR[y] = r || l;
      }

      // Заполняем возможные пропуски ближайшей валидной строкой сверху, затем снизу, затем globalBg
      let lastL = null, lastR = null;
      for (let y = 0; y < S; y++) {
        if (rowBgL[y]) lastL = rowBgL[y]; else if (lastL) rowBgL[y] = lastL;
        if (rowBgR[y]) lastR = rowBgR[y]; else if (lastR) rowBgR[y] = lastR;
      }
      lastL = null; lastR = null;
      for (let y = S - 1; y >= 0; y--) {
        if (rowBgL[y]) lastL = rowBgL[y]; else rowBgL[y] = lastL || globalBg;
        if (rowBgR[y]) lastR = rowBgR[y]; else rowBgR[y] = lastR || globalBg;
      }

      // 4. Сглаживаем цвета фона по вертикали (убираем любые горизонтальные полосы!)
      const smoothL = new Array(S);
      const smoothR = new Array(S);
      const win = 12;
      for (let y = 0; y < S; y++) {
        let lr = 0, lg = 0, lb = 0, rr = 0, rg = 0, rb = 0, cnt = 0;
        const y0 = Math.max(0, y - win);
        const y1 = Math.min(S - 1, y + win);
        for (let yy = y0; yy <= y1; yy++) {
          const cl = rowBgL[yy] || globalBg;
          const cr = rowBgR[yy] || globalBg;
          lr += cl[0]; lg += cl[1]; lb += cl[2];
          rr += cr[0]; rg += cr[1]; rb += cr[2];
          cnt++;
        }
        smoothL[y] = [lr / cnt, lg / cnt, lb / cnt];
        smoothR[y] = [rr / cnt, rg / cnt, rb / cnt];
      }

      // 5. Закрашиваем область головы на bottomCanvas чистым сглаженным фоном:
      // если снаружи от выреза — чистый фон, расширяем на 7px (убираем ореол бороды/волос);
      // если снаружи — воротник/плечо (personMask >= 0.45), не вылезаем на одежду (pad = 1px)!
      for (let y = 0; y < S; y++) {
        if (rowMinX[y] > rowMaxX[y]) continue;
        const leftIsBg = !personMask || rowMinX[y] < 10 || personMask[y * S + Math.max(0, rowMinX[y] - 8)] < 0.45;
        const rightIsBg = !personMask || rowMaxX[y] > S - 11 || personMask[y * S + Math.min(S - 1, rowMaxX[y] + 8)] < 0.45;
        const padL = (y >= earPx && !leftIsBg) ? 1 : 7;
        const padR = (y >= earPx && !rightIsBg) ? 1 : 7;
        const fillL = Math.max(0, rowMinX[y] - padL);
        const fillR = Math.min(S - 1, rowMaxX[y] + padR);
        const span = Math.max(1, fillR - fillL);
        const bgL = smoothL[y];
        const bgR = smoothR[y];
        for (let x = fillL; x <= fillR; x++) {
          const dx = x - mouthPx;
          const dy = y - mouthPy;
          const ry = -dx * sinA + dy * cosA;
          if (ry > 0.5) continue;
          const idx = (y * S + x) * 4;
          const t = (x - fillL) / span;
          const edgeL = (x - fillL) / (padL > 2 ? 3 : 1);
          const edgeR = (fillR - x) / (padR > 2 ? 3 : 1);
          const edge = Math.min(1, edgeL, edgeR);
          const bgRCh = bgL[0] * (1 - t) + bgR[0] * t;
          const bgGCh = bgL[1] * (1 - t) + bgR[1] * t;
          const bgBCh = bgL[2] * (1 - t) + bgR[2] * t;
          botData[idx] = Math.round(botData[idx] * (1 - edge) + bgRCh * edge);
          botData[idx + 1] = Math.round(botData[idx + 1] * (1 - edge) + bgGCh * edge);
          botData[idx + 2] = Math.round(botData[idx + 2] * (1 - edge) + bgBCh * edge);
        }
      }

      tctx.putImageData(topImg, 0, 0);
      bctx.putImageData(botImg, 0, 0);
    } catch {
      tctx.drawImage(baseCanvas, 0, 0);
    }

    bottomCanvas = bot;
    topCanvas = top;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const i = new Image();
      i.crossOrigin = 'anonymous';
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Не удалось загрузить картинку'));
      i.src = url;
    });
  }
  async function applyCharacter(url, savedCut) {
    activeImage = await loadImage(url);
    baseCanvas = makeSquareCanvas(activeImage);
    // Всегда прогоняем локальную детекцию + сегментацию силуэта (быстро и пиксель-в-пиксель!)
    const detected = await detectCut(baseCanvas);
    const mask = detected.mask || null;
    if (savedCut && Number.isFinite(savedCut.mouthY) && Number.isFinite(savedCut.angle)) {
      cutParams = {
        mouthX: savedCut.mouthX ?? savedCut.centerX ?? detected.mouthX ?? 0.5,
        mouthY: savedCut.mouthY,
        centerX: savedCut.centerX ?? detected.centerX ?? 0.5,
        faceLeft: savedCut.faceLeft ?? detected.faceLeft,
        faceRight: savedCut.faceRight ?? detected.faceRight,
        faceW: savedCut.faceW ?? detected.faceW,
        headWidth: savedCut.headWidth || detected.headWidth || 0.52,
        topY: savedCut.topY ?? detected.topY ?? 0.06,
        earY: detected.earY,
        leftContour: detected.leftContour,
        rightContour: detected.rightContour,
        angle: savedCut.angle || 0
      };
    } else {
      const { mask: _m, ...cleanCut } = detected;
      cutParams = cleanCut;
      if (ORDER_ID && ORDER_K) {
        api('custom/cut', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K, cutParams } }).catch(() => {});
      }
    }
    buildLayers(mask);
  }

  // ---------- render ----------
  function splitPhrases(raw) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const parts = clean.split(/(?<=[.!?…])\s+|\s+[—–]\s+/).map((s) => s.trim()).filter(Boolean);
    const out = [];
    for (const p of parts) {
      if (p.length <= 46) out.push(p);
      else { const w = p.split(' '); const m = Math.ceil(w.length / 2); out.push(w.slice(0, m).join(' ')); out.push(w.slice(m).join(' ')); }
    }
    const total = out.reduce((a, s) => a + s.length, 0) || 1;
    let acc = 0;
    return out.map((t) => { const start = acc / total; acc += t.length; return { text: t, start, end: acc / total }; });
  }
  let lastPhraseIdx = -1;
  let phraseShownAt = 0;

  function drawBubble(text, ageMs) {
    if (!text) return;
    const pop = Math.min(1, Math.max(0.75, 0.78 + (ageMs / 130) * 0.22));

    ctx.save();
    ctx.font = '600 22px Inter, system-ui, -apple-system, sans-serif';
    const maxTextW = 360;
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(t).width > maxTextW && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);

    const lineH = 29, padX = 22, padY = 15, r = 18;
    let textW = 0;
    for (const l of lines) textW = Math.max(textW, ctx.measureText(l).width);
    const bw = Math.min(STAGE_SIZE - 48, Math.max(150, textW + padX * 2));
    const bh = lines.length * lineH + padY * 2;

    // Ставим бабл по центру над головой, хвостик короткий и аккуратный на любой длине текста
    const headX = (cutParams.mouthX ?? cutParams.centerX ?? 0.5) * STAGE_SIZE;
    const anchorX = headX;
    const anchorY = 0.03 * STAGE_SIZE;
    const bx = Math.max(24, Math.min(STAGE_SIZE - bw - 24, anchorX - bw * 0.5));
    const by = Math.max(18, anchorY);

    const cx = bx + bw * 0.5;
    const cy = by + bh * 0.5;
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    ctx.translate(-cx, -cy);

    const baseLeft = Math.max(bx + r + 10, Math.min(bx + bw - r - 34, headX - 12));
    const baseRight = baseLeft + 24;
    const tailX = Math.max(baseLeft - 14, Math.min(baseRight + 14, headX));
    const tailY = by + bh + 20;

    function traceBubblePath(ox, oy) {
      const x = bx + ox;
      const y = by + oy;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + bw - r, y);
      ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
      ctx.lineTo(x + bw, y + bh - r);
      ctx.quadraticCurveTo(x + bw, y + bh, x + bw - r, y + bh);
      ctx.lineTo(baseRight + ox, y + bh);
      ctx.lineTo(tailX + ox, tailY + oy);
      ctx.lineTo(baseLeft + ox, y + bh);
      ctx.lineTo(x + r, y + bh);
      ctx.quadraticCurveTo(x, y + bh, x, y + bh - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    // Жёсткая комиксная тень
    traceBubblePath(5, 6);
    ctx.fillStyle = 'rgba(10, 10, 10, 0.28)';
    ctx.fill();

    // Белый бабл с чётким чёрным контуром
    traceBubblePath(0, 0);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#0a0a0a';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Текст внутри бабла
    ctx.fillStyle = '#0a0a0a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const startY = by + padY + lineH * 0.5;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], bx + bw * 0.5, startY + i * lineH);
    }
    ctx.restore();
  }
  function speechLevel() {
    if (!isPlaying) return 0;
    // При записи видео читаем из analyser
    if (isRecording && analyser && timeData) {
      analyser.getByteTimeDomainData(timeData);
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) {
        const v = (timeData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      return Math.min(1, Math.max(0, (rms - 0.012) * 5.6));
    }
    // Обычное воспроизведение через <audio> (работает на iPhone даже в беззвучном режиме!)
    if (audioEl && audioEnvelope && audioEnvelope.length) {
      const idx = Math.floor(audioEl.currentTime * 60);
      if (idx >= 0 && idx < audioEnvelope.length) return audioEnvelope[idx];
    }
    if (audioEl && !audioEl.paused) {
      return Math.abs(Math.sin(audioEl.currentTime * 15)) * 0.6;
    }
    return 0;
  }
  function renderFrame(now) {
    requestAnimationFrame(renderFrame);
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (stageBox.hidden || !activeImage || !bottomCanvas || !topCanvas) return;

    const raw = speechLevel();
    smoothedLevel = smoothedLevel * 0.45 + raw * 0.55;

    if (!isPlaying) {
      targetState = 0;
    } else if (now - lastSwitch >= 68) {
      let nextState = 0;
      if (smoothedLevel > 0.46) nextState = 3;
      else if (smoothedLevel > 0.24) nextState = 2;
      else if (smoothedLevel > 0.08) nextState = 1;
      else nextState = 0;

      if (nextState !== targetState) {
        if (nextState >= 2 && targetState < 2) {
          tiltSign = (Math.floor(now / 180) % 2 === 0) ? 1 : -1;
        }
        targetState = nextState;
        lastSwitch = now;
      }
    }

    const stateFrac = [0, 0.34, 0.68, 1.0][targetState];
    const targetLift = stateFrac * 36;
    const targetTilt = (stateFrac * 5.5 * tiltSign * Math.PI) / 180;
    const k = 1 - Math.exp(-32 * dt);
    animLift += (targetLift - animLift) * k;
    animTilt += (targetTilt - animTilt) * k;

    ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);
    const pivotX = Math.round((cutParams.mouthX ?? cutParams.centerX) * STAGE_SIZE);
    const mouthPx = Math.round(cutParams.mouthY * STAGE_SIZE);
    const baseAngle = Number.isFinite(cutParams.angle) ? cutParams.angle : 0;

    if (animLift < 1.0) {
      ctx.drawImage(baseCanvas, 0, 0);
    } else {
      ctx.drawImage(bottomCanvas, 0, 0);
      const liftX = Math.sin(baseAngle) * animLift;
      const liftY = -Math.cos(baseAngle) * animLift;
      ctx.save();
      ctx.translate(pivotX + liftX, mouthPx + liftY);
      ctx.rotate(animTilt);
      ctx.translate(-pivotX, -mouthPx);
      ctx.drawImage(topCanvas, 0, 0);
      ctx.restore();
    }

    // Живые золотые брызги бенгальского огня
    if (sparklerOn) {
      const ox = STAGE_SIZE * 0.24;
      const oy = STAGE_SIZE * 0.46;
      ctx.save();
      const glow = ctx.createRadialGradient(ox, oy, 2, ox, oy, 46 + Math.sin(now * 0.025) * 8);
      glow.addColorStop(0, 'rgba(255, 250, 220, 0.55)');
      glow.addColorStop(0.45, 'rgba(255, 205, 110, 0.22)');
      glow.addColorStop(1, 'rgba(255, 180, 80, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ox, oy, 56, 0, Math.PI * 2);
      ctx.fill();

      for (const sp of sparks) {
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.life = 0;
          sp.angle = Math.random() * Math.PI * 2;
          sp.speed = 45 + Math.random() * 105;
          sp.maxLife = 0.4 + Math.random() * 0.55;
        }
        const t = sp.life / sp.maxLife;
        const px = ox + Math.cos(sp.angle) * sp.speed * sp.life;
        const py = oy + Math.sin(sp.angle) * sp.speed * sp.life + 42 * sp.life * sp.life;
        const alpha = (1 - t) * 0.92;
        ctx.strokeStyle = `rgba(255, 232, 160, ${alpha})`;
        ctx.lineWidth = sp.size * (1 - t * 0.5);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - Math.cos(sp.angle) * 7, py - Math.sin(sp.angle) * 7);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Пузырьки шампанского
    if (champagneOn) {
      ctx.save();
      for (const b of bubbles) {
        b.y -= b.vy * dt;
        b.x += Math.sin(now * 0.004 + b.phase) * 14 * dt;
        if (b.y < STAGE_SIZE * 0.18) {
          b.y = STAGE_SIZE * (0.68 + Math.random() * 0.15);
          b.x = STAGE_SIZE * (0.14 + Math.random() * 0.16);
        }
        const alpha = Math.min(0.75, Math.max(0.15, (b.y - STAGE_SIZE * 0.18) / (STAGE_SIZE * 0.45)));
        ctx.strokeStyle = `rgba(255, 240, 190, ${alpha})`;
        ctx.fillStyle = `rgba(255, 248, 220, ${alpha * 0.35})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Лёгкий тёплый пар от сосиски на вилке
    if (sausageOn) {
      ctx.save();
      const sx = STAGE_SIZE * 0.22;
      const sy = STAGE_SIZE * 0.56;
      for (const st of steam) {
        st.progress = (st.progress + dt * 0.35) % 1;
        const p = st.progress;
        const px = sx + Math.sin(p * 6 + st.phase) * 14;
        const py = sy - p * 120;
        const alpha = Math.sin(p * Math.PI) * 0.28;
        const rad = 10 + p * 22;
        const g = ctx.createRadialGradient(px, py, 1, px, py, rad);
        g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Мягкие мерцающие звёздочки-блики (для колпака / свитера)
    if (twinkleOn) {
      ctx.save();
      for (const tw of twinkles) {
        const a = 0.12 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(now * 0.003 + tw.phase), 3);
        ctx.strokeStyle = `rgba(255, 246, 210, ${a})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tw.x - tw.r, tw.y);
        ctx.lineTo(tw.x + tw.r, tw.y);
        ctx.moveTo(tw.x, tw.y - tw.r);
        ctx.lineTo(tw.x, tw.y + tw.r);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Тёплый свет от гирлянд
    if (garlandOn) {
      ctx.save();
      for (const b of bokeh) {
        const pulse = 0.16 + 0.16 * (0.5 + 0.5 * Math.sin(now * 0.0022 + b.phase));
        const bx = b.x * STAGE_SIZE;
        const by = b.y * STAGE_SIZE;
        const g = ctx.createRadialGradient(bx, by, 1, bx, by, b.r);
        g.addColorStop(0, `rgba(${b.hue}, ${pulse})`);
        g.addColorStop(1, `rgba(${b.hue}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (snowOn) {
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.82)';
      for (const s of snowflakes) {
        s.y += s.vy; s.x += s.vx + Math.sin(now * 0.001 + s.phase) * 0.35;
        if (s.y > STAGE_SIZE + 6) { s.y = -6; s.x = Math.random() * STAGE_SIZE; }
        if (s.x < -6) s.x = STAGE_SIZE + 6;
        if (s.x > STAGE_SIZE + 6) s.x = -6;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    if (isPlaying && playDuration > 0 && phrases.length) {
      const elapsed = isRecording && audioCtx
        ? (audioCtx.currentTime - playStartedAt)
        : (audioEl ? audioEl.currentTime : 0);
      const p = Math.min(1, Math.max(0, elapsed / playDuration));
      let idx = phrases.findIndex((x) => p >= x.start && p <= x.end);
      if (idx === -1) idx = phrases.length - 1;
      if (idx !== lastPhraseIdx) {
        lastPhraseIdx = idx;
        phraseShownAt = now;
      }
      drawBubble(phrases[idx].text, now - phraseShownAt);
    } else {
      lastPhraseIdx = -1;
    }
  }
  requestAnimationFrame(renderFrame);

  // ---------- audio (нативный <audio> для iPhone + предрасчитанная RMS-огибающая) ----------
  function ensureAudioCtx() {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; audioCtx = new AC(); }
    return audioCtx;
  }
  function buildEnvelope(buf) {
    if (!buf) return null;
    const ch = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(buf.sampleRate / 60));
    const len = Math.ceil(ch.length / step);
    const env = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const start = i * step;
      const end = Math.min(ch.length, start + step);
      let sumSq = 0;
      for (let j = start; j < end; j++) sumSq += ch[j] * ch[j];
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      env[i] = Math.min(1, Math.max(0, (rms - 0.012) * 5.6));
    }
    return env;
  }
  function stopAudio() {
    if (audioEl) {
      try { audioEl.pause(); audioEl.currentTime = 0; } catch {}
    }
    if (audioSource) { try { audioSource.stop(); } catch {} audioSource = null; }
    isPlaying = false;
    if (audioEl || audioBuffer) playOverlay.hidden = false;
  }
  async function playAudio() {
    if (!audioEl) return;
    stopVoiceDemo(); stopAudio();
    audioEl.currentTime = 0;
    isPlaying = true;
    playOverlay.hidden = true;
    try {
      await audioEl.play();
    } catch {
      isPlaying = false;
      playOverlay.hidden = false;
    }
  }
  async function loadAudio(url, text) {
    stopAudio();
    const res = await fetch(url);
    if (!res.ok) throw new Error('Не удалось загрузить озвучку');
    const arr = await res.arrayBuffer();
    if (audioBlobUrl) { URL.revokeObjectURL(audioBlobUrl); audioBlobUrl = null; }
    const blob = new Blob([arr], { type: 'audio/mpeg' });
    audioBlobUrl = URL.createObjectURL(blob);

    const el = new Audio(audioBlobUrl);
    el.playsInline = true;
    el.preload = 'auto';
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) playDuration = el.duration;
    };
    el.onended = () => {
      if (audioEl === el) {
        isPlaying = false;
        playOverlay.hidden = false;
      }
    };
    audioEl = el;
    phrases = splitPhrases(text);

    // Декодируем для точной 60 Гц огибающей рта и для записи видео
    try {
      audioBuffer = await ensureAudioCtx().decodeAudioData(arr.slice(0));
      audioEnvelope = buildEnvelope(audioBuffer);
      if (audioBuffer && audioBuffer.duration) playDuration = audioBuffer.duration;
    } catch {
      audioBuffer = null;
      audioEnvelope = null;
    }
  }
  playBtn.addEventListener('click', (e) => { e.stopPropagation(); playAudio(); });
  stageBox.addEventListener('click', () => {
    if ((!audioEl && !audioBuffer) || isRecording) return;
    if (isPlaying) stopAudio(); else playAudio();
  });

  downloadBtn.addEventListener('click', async () => {
    if (isRecording) return;
    if (!audioBuffer) { showError('Озвучка ещё загружается или не поддерживается в этом браузере. Попробуйте обновить страницу.'); return; }
    if (typeof MediaRecorder === 'undefined') { showError('Запись видео не поддерживается в этом браузере.'); return; }
    stopAudio(); isRecording = true; recBadge.hidden = false; downloadBtn.disabled = true;
    try {
      const ac = ensureAudioCtx();
      if (ac.state === 'suspended') await ac.resume();
      const dest = ac.createMediaStreamDestination();
      const src = ac.createBufferSource(); src.buffer = audioBuffer;
      analyser = ac.createAnalyser(); analyser.fftSize = 512;
      timeData = new Uint8Array(analyser.fftSize);
      src.connect(analyser); analyser.connect(dest); analyser.connect(ac.destination);
      const combined = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const candidates = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm'
      ];
      const mime = (typeof MediaRecorder.isTypeSupported === 'function')
        ? (candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '')
        : '';
      const rec = mime ? new MediaRecorder(combined, { mimeType: mime }) : new MediaRecorder(combined);
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise((r) => {
        rec.onstop = () => r(new Blob(chunks, { type: rec.mimeType || mime || 'video/mp4' }));
      });
      rec.start();
      audioSource = src; playStartedAt = ac.currentTime; playDuration = audioBuffer.duration;
      isPlaying = true; playOverlay.hidden = true;
      src.onended = () => { isPlaying = false; audioSource = null; setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 250); };
      src.start(0);
      const blob = await done;
      const isMp4 = (blob.type || mime).includes('mp4');
      const fileName = isMp4 ? 'otkrytka-2027.mp4' : 'otkrytka-2027.webm';
      const file = new File([blob], fileName, { type: blob.type || (isMp4 ? 'video/mp4' : 'video/webm') });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); }
        catch (se) { if (se && se.name !== 'AbortError') { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } }
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = fileName; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    } catch (err) { showError('Не удалось записать видео: ' + err.message); }
    finally { isRecording = false; recBadge.hidden = true; downloadBtn.disabled = false; playOverlay.hidden = false; }
  });

  copyBtn.addEventListener('click', async () => {
    const link = state && state.latestCard && state.latestCard.shareUrl;
    if (!link) return;
    try { await navigator.clipboard.writeText(link); copyBtn.textContent = 'Ссылка скопирована'; }
    catch { window.prompt('Ссылка на открытку:', link); }
    setTimeout(() => { copyBtn.textContent = 'Скопировать ссылку'; }, 2000);
  });

  // ---------- owner result ----------
  function syncDone() {
    const done = !!(state && state.latestCard);
    if (doneEl) doneEl.hidden = !done;
    if (titleEl) titleEl.hidden = done;
    if (subEl) subEl.hidden = done;
  }

  function applyEffectsFrom(obj) {
    const opts = (obj && obj.options) || {};
    const usedAi = Boolean(obj && obj.usedAiStyle);
    sparklerOn = Boolean(opts.sparkler);
    champagneOn = Boolean(opts.champagne);
    sausageOn = Boolean(opts.sausage);
    twinkleOn = Boolean(opts.hat || opts.sweater);
    const hasOtherFx = sparklerOn || champagneOn || sausageOn || twinkleOn;
    garlandOn = Boolean(opts.bg) || !usedAi || !hasOtherFx;
    snowOn = Boolean(obj && obj.snow) || !usedAi || Boolean(opts.hat) || !hasOtherFx;
  }

  function renderOwner() {
    const s = state;
    applyEffectsFrom(s);
    resultBox.hidden = false;
    syncDone();
    if (supportLink && s && s.id) {
      supportLink.href = `mailto:dimaantiosov@yandex.ru?subject=${encodeURIComponent('Открытка NG-' + s.id)}`;
    }
    const left = Math.max(0, s.quotaTotal - s.quotaUsed);
    moreBtn.textContent = left > 0 ? `Сделать ещё одну открытку (осталось ${left})` : 'Открытки закончились';
    moreBtn.disabled = left === 0;
    if (s.usedAiStyle && hasAnyAi(s.options) && s.aiRegensLeft > 0) {
      regenBtn.hidden = false;
      regenBtn.textContent = `Перегенерировать фото (осталось ${s.aiRegensLeft})`;
    } else regenBtn.hidden = true;
    if (left === 0) {
      nextForm.hidden = true;
      upsellBox.hidden = false;
      if (s.tier === 0) {
        upsellText.textContent = '5 открыток использовано. Расширить до 15?';
        upsellBtn.textContent = 'Расширить до 15 за 100 ₽'; upsellBtn.disabled = false;
      } else if (s.tier === 1) {
        upsellText.textContent = '15 открыток использовано. Расширить до 30?';
        upsellBtn.textContent = 'Расширить до 30 за 100 ₽'; upsellBtn.disabled = false;
      } else {
        upsellText.textContent = 'Использовано 30 из 30 открыток.';
        upsellBtn.textContent = 'Максимум достигнут'; upsellBtn.disabled = true;
      }
    } else upsellBox.hidden = true;
    const nm = s.latestCard && s.latestCard.name;
    forEl.hidden = !nm; if (nm) forEl.textContent = `Для вас, ${nm}`;
  }
  async function showOwnerCard(autoPlay) {
    const lc = state.latestCard;
    showError('');
    if (refundBtn) refundBtn.hidden = true;
    setLoading(true, 'Загружаю открытку…');
    await Promise.all([
      applyCharacter(state.charUrl, state.cutParams),
      loadAudio(lc.audioUrl, lc.text)
    ]);
    renderOwner();
    setLoading(false);
    if (autoPlay) { try { await playAudio(); } catch { playOverlay.hidden = false; } }
    else playOverlay.hidden = false;
  }

  async function startOwnerFlow() {
    form.hidden = true; stageBox.hidden = false;
    if (titleEl) titleEl.hidden = true;
    if (subEl) subEl.hidden = true;
    setLoading(true, 'Проверяю оплату…');
    try {
      let tries = 0;
      while (true) {
        state = await api('custom/state', { params: { id: ORDER_ID, k: ORDER_K } });
        if (state.status === 'paid') break;
        if (state.status === 'refunded') {
          setLoading(false);
          stageBox.hidden = true;
          errorBox.classList.remove('err');
          errorBox.hidden = false;
          errorBox.textContent = 'Оплата по этому заказу возвращена.';
          return;
        }
        if (++tries > 40) throw new Error('Оплата ещё не подтверждена. Обновите страницу через минуту — ссылка на ваш заказ сохранена в адресной строке.');
        await sleep(1500);
      }
      if (!state.hasChar || !state.latestCard) await generateFirst(false);
      else await showOwnerCard(false);
    } catch (err) {
      setLoading(false);
      showError(err.message);
    }
  }
  async function generateFirst(forceRaw) {
    policyFallback.hidden = true;
    const willUseAi = !forceRaw && hasAnyAi(state && state.options);
    setLoading(true, 'Работаю…');
    try {
      const r = await api('custom/generate', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K, forceRaw } });
      state = r.state;
      await showOwnerCard(true);
    } catch (err) {
      setLoading(false);
      if (err.code === 'content_policy') policyFallback.hidden = false;
      showError(err.message);
    }
  }
  retryRawBtn.addEventListener('click', () => { showError(''); generateFirst(true); });

  if (refundBtn) {
    refundBtn.addEventListener('click', async () => {
      refundBtn.disabled = true;
      try {
        const r = await api('custom/refund', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K } });
        refundedLocal = true;
        refundBtn.hidden = true;
        errorBox.classList.remove('err');
        errorBox.hidden = false;
        errorBox.textContent = r.refunded
          ? 'Оплата возвращена. Деньги вернутся на карту в срок до трёх рабочих дней.'
          : 'Запрос на возврат отправлен владельцу сайта. Как он его подтвердит, деньги вернутся на карту в срок до трёх рабочих дней.';
      } catch (err) {
        refundBtn.disabled = false;
        showError(err.message || 'Не удалось оформить возврат');
      }
    });
  }

  regenBtn.addEventListener('click', async () => {
    showError(''); stopAudio(); setLoading(true, 'Перегенерирую фото…');
    try {
      const r = await api('custom/regen', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K } });
      state = r.state;
      await applyCharacter(state.charUrl + '&r=' + Date.now(), null);
      renderOwner(); setLoading(false); await playAudio();
    } catch (err) { setLoading(false); showError(err.message); }
  });

  moreBtn.addEventListener('click', () => {
    nextForm.hidden = !nextForm.hidden;
    if (!nextForm.hidden && MODE === 'greet' && nextTextInput) nextTextInput.focus();
  });
  nextSubmitBtn.addEventListener('click', async () => {
    showError('');
    const text = nextTextInput ? nextTextInput.value.trim() : '';
    if (MODE === 'greet' && text.length < 2) { showError('Напишите текст поздравления.'); return; }
    stopAudio(); setLoading(true, 'Озвучиваю…'); nextSubmitBtn.disabled = true;
    try {
      const r = await api('custom/speak', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K, name: nextNameInput.value.trim(), text } });
      state = r.state;
      await loadAudio(state.latestCard.audioUrl, state.latestCard.text);
      nextForm.hidden = true;
      if (nextTextInput) nextTextInput.value = '';
      syncNextCounter();
      renderOwner(); setLoading(false); await playAudio();
    } catch (err) { setLoading(false); showError(err.message); }
    finally { nextSubmitBtn.disabled = false; }
  });

  upsellBtn.addEventListener('click', async () => {
    upsellBtn.disabled = true;
    try {
      const r = await api('custom/upsell', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K } });
      window.location.href = r.paymentUrl;
    } catch (err) { showError(err.message); upsellBtn.disabled = false; }
  });

  // ---------- viewer (скрываем лишний заголовок и подзаголовок!) ----------
  async function startViewerFlow() {
    form.hidden = true; stageBox.hidden = false;
    if (titleEl) titleEl.hidden = true;
    if (subEl) subEl.hidden = true;
    setLoading(true, 'Загружаю открытку…');
    try {
      const card = await api('custom/card', { params: { id: VIEW_CARD } });
      applyEffectsFrom(card);
      await Promise.all([
        applyCharacter(card.imageUrl, card.cutParams),
        loadAudio(card.audioUrl, card.text)
      ]);
      const vf = $('ct-viewer-for');
      if (card.name && vf) { vf.hidden = false; vf.textContent = `Для вас, ${card.name}`; }
      setLoading(false);
      viewerBox.hidden = false;
      playOverlay.hidden = false;
    } catch { setLoading(false); showError('Открытка не найдена.'); }
  }

  function buildPaymentQrSvg(url) {
    if (typeof window.qrcode !== 'function' || !url) return null;
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      return qr.createSvgTag({ scalable: true, margin: 2 });
    } catch {
      return null;
    }
  }

  async function showDesktopQrPayment({ id, k, paymentUrl, qrSvg }) {
    const svg = qrSvg || buildPaymentQrSvg(paymentUrl);
    if (!qrBox || !qrSvgWrap || !svg) {
      window.location.href = paymentUrl;
      return;
    }
    form.hidden = true;
    qrBox.hidden = false;
    qrSvgWrap.innerHTML = svg;
    if (qrCardLink) qrCardLink.href = paymentUrl;
    if (qrStatusEl) qrStatusEl.textContent = 'Ждём оплату…';
    qrPollActive = true;

    const myId = id;
    const myK = k;
    let tries = 0;
    while (qrPollActive && tries < 300) {
      await sleep(2000);
      if (!qrPollActive) return;
      tries += 1;
      try {
        const st = await api('custom/state', { params: { id: myId, k: myK }, timeoutMs: 12000 });
        if (st && st.status === 'paid') {
          qrPollActive = false;
          qrBox.hidden = true;
          ORDER_ID = myId;
          ORDER_K = myK;
          const nextUrl = `${window.location.pathname}?id=${encodeURIComponent(myId)}&k=${encodeURIComponent(myK)}`;
          window.history.replaceState({}, '', nextUrl);
          startOwnerFlow();
          return;
        }
      } catch {
        // Продолжаем ждать оплату
      }
    }
    if (qrPollActive && qrStatusEl) {
      qrStatusEl.textContent = 'Время ожидания истекло — обновите страницу или оплатите по ссылке ниже';
    }
  }

  if (qrCancelBtn) {
    qrCancelBtn.addEventListener('click', () => {
      qrPollActive = false;
      qrBox.hidden = true;
      form.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = DEMO_CODE ? 'Сделать (демо без оплаты)' : 'Сделать за 107 ₽';
    });
  }

  // ---------- order submit ----------
  if (DEMO_CODE && submitBtn) {
    submitBtn.textContent = 'Сделать (демо без оплаты)';
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    stopVoiceDemo();
    if (!uploadedDataUrl) { showError('Загрузите фото.'); return; }
    const text = textInput ? textInput.value.trim() : '';
    if (MODE === 'greet' && text.length < 2) { showError('Напишите хотя бы пару слов для поздравления.'); textInput.focus(); return; }
    const email = emailInput.value.trim();
    if (!DEMO_CODE && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError('Укажите e-mail — на него придёт чек.'); emailInput.focus(); return; }
    if (!DEMO_CODE && (!offerCheck.checked || !consentCheck.checked)) { showError('Нужно принять оферту и согласие на обработку данных.'); return; }
    submitBtn.disabled = true;
    const oldLabel = submitBtn.textContent;
    submitBtn.textContent = DEMO_CODE ? 'Создаю демо-открытку…' : (IS_DESKTOP ? 'Готовлю QR для оплаты…' : 'Перехожу к оплате…');
    const slowTimer = setTimeout(() => {
      submitBtn.textContent = 'Подключаюсь… (с VPN может быть долго)';
    }, 4000);
    try {
      const r = await api('custom/order', {
        method: 'POST',
        timeoutMs: 25000,
        body: {
          mode: MODE,
          demo: DEMO_CODE || undefined,
          wantQr: !DEMO_CODE && IS_DESKTOP,
          email: email || (DEMO_CODE ? 'demo@antiosov.ru' : ''),
          offer: true,
          consent: true,
          name: nameInput.value.trim(),
          sender: senderInput ? senderInput.value.trim() : '',
          text, voiceId: selectedVoiceId,
          options: getOptions(), snow: snowCheck.checked, imageDataUrl: uploadedDataUrl
        }
      });
      clearTimeout(slowTimer);
      if (!DEMO_CODE && IS_DESKTOP && (r.qrSvg || typeof window.qrcode === 'function')) {
        submitBtn.disabled = false;
        submitBtn.textContent = oldLabel;
        showDesktopQrPayment(r);
      } else {
        window.location.href = r.paymentUrl;
      }
    } catch (err) {
      clearTimeout(slowTimer);
      showError(err.message);
      submitBtn.disabled = false; submitBtn.textContent = oldLabel;
    }
  });

  // ---------- init ----------
  if (qs.get('pay') === 'fail' && !ORDER_ID) showError('Оплата не прошла. Можно попробовать ещё раз.');

  renderVoices();

  if (VIEW_CARD) {
    startViewerFlow();
  } else if (ORDER_ID && ORDER_K) {
    startOwnerFlow();
  }
})();
