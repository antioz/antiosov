(() => {
  'use strict';

  const STAGE_SIZE = 720;
  const API = 'https://functions.yandexcloud.net/d4e4jvlnemvp9ft3r5dv';
  const MODE = window.NG_CUSTOM_MODE === 'predict' ? 'predict' : 'greet';
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(window.location.search);
  const ORDER_ID = (qs.get('id') || '').toLowerCase();
  const ORDER_K = qs.get('k') || '';
  const VIEW_CARD = (qs.get('c') || '').toLowerCase();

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
  const tuneToggleBtn = $('ct-tune-toggle');
  const tuneBox = $('ct-tune');
  const mouthYSlider = $('ct-mouth-y');
  const headWSlider = $('ct-head-w');
  const mouthValEl = $('ct-mouth-val');
  const widthValEl = $('ct-width-val');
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

  if (MODE === 'predict') {
    textWrap.hidden = true;
    nextTextWrap.hidden = true;
  }

  // State
  let allVoices = [];
  let selectedGender = 'male';
  let selectedVoiceId = 'm_announcer';
  let uploadedDataUrl = null;
  let state = null; // публичное состояние заказа (owner)
  let activeImage = null;
  let baseCanvas = null;
  let bottomCanvas = null;
  let topCanvas = null;
  let cutParams = { mouthY: 0.57, centerX: 0.5, headWidth: 0.54 };
  let cutSaveTimer = null;
  let showGuideUntil = 0;
  let snowOn = false;

  let demoAudio = null;
  let demoPlayingId = null;

  let audioCtx = null;
  let audioBuffer = null;
  let audioSource = null;
  let analyser = null;
  let freqData = null;
  let isPlaying = false;
  let playStartedAt = 0;
  let playDuration = 0;
  let phrases = [];
  let isRecording = false;
  let smoothLevel = 0;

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
  function setLoading(on, text = 'Делаю открытку…') {
    loadingOverlay.hidden = !on;
    loadingText.textContent = text;
  }
  async function api(action, { method = 'GET', body, params = {} } = {}) {
    const url = new URL(API);
    url.searchParams.set('a', action);
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    const res = await fetch(url.toString(), {
      method,
      headers: body ? { 'Content-Type': 'text/plain;charset=UTF-8' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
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
      play.className = 'ct-play-demo' + (demoPlayingId === v.id ? ' is-playing' : '');
      play.title = 'Послушать голос';
      play.textContent = demoPlayingId === v.id ? '■' : '▶';
      play.addEventListener('click', (e) => { e.stopPropagation(); toggleVoiceDemo(v.id); });
      row.addEventListener('click', () => { selectedVoiceId = v.id; renderVoices(); });
      row.appendChild(nameSpan);
      row.appendChild(play);
      voicesWrap.appendChild(row);
    });
  }
  function stopVoiceDemo() {
    if (demoAudio) { demoAudio.pause(); demoAudio = null; }
    demoPlayingId = null;
    renderVoices();
  }
  async function toggleVoiceDemo(voiceId) {
    if (demoPlayingId === voiceId) { stopVoiceDemo(); return; }
    stopVoiceDemo();
    try {
      const audio = new Audio(`${API}?a=custom/voice-demo&v=${encodeURIComponent(voiceId)}`);
      demoAudio = audio;
      demoPlayingId = voiceId;
      audio.onended = () => { if (demoAudio === audio) stopVoiceDemo(); };
      audio.onerror = () => { if (demoAudio === audio) stopVoiceDemo(); };
      renderVoices();
      await audio.play();
    } catch { stopVoiceDemo(); }
  }
  genderBtns.forEach((btn) => btn.addEventListener('click', () => {
    selectedGender = btn.dataset.gender;
    genderBtns.forEach((b) => b.classList.toggle('is-on', b === btn));
    renderVoices();
  }));

  const syncCounter = () => { counterEl.textContent = `${textInput.value.length} / 300`; };
  textInput.addEventListener('input', syncCounter); syncCounter();
  const syncNextCounter = () => { nextCounterEl.textContent = `${nextTextInput.value.length} / 300`; };
  nextTextInput.addEventListener('input', syncNextCounter); syncNextCounter();

  // ---------- upload ----------
  function readAndResizeFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Не удалось открыть изображение'));
        img.onload = () => {
          const maxSide = 1024;
          let w = img.naturalWidth, h = img.naturalHeight;
          if (w > maxSide || h > maxSide) {
            const s = maxSide / Math.max(w, h);
            w = Math.round(w * s); h = Math.round(h * s);
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.9));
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

  // ---------- character / cutter ----------
  function makeSquareCanvas(img) {
    const c = document.createElement('canvas');
    c.width = STAGE_SIZE; c.height = STAGE_SIZE;
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2, sy = Math.max(0, (sh - side) * 0.25);
    c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, STAGE_SIZE, STAGE_SIZE);
    return c;
  }
  function sampleBgColor(src) {
    const cctx = src.getContext('2d', { willReadFrequently: true });
    const rects = [[10, 10, 40, 40], [STAGE_SIZE - 50, 10, 40, 40], [10, 90, 30, 60], [STAGE_SIZE - 40, 90, 30, 60]];
    let r = 0, g = 0, b = 0, n = 0;
    try {
      for (const [x, y, w, h] of rects) {
        const d = cctx.getImageData(x, y, w, h).data;
        for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      }
    } catch { return 'rgb(116,140,132)'; }
    return n ? `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})` : 'rgb(116,140,132)';
  }
  function buildLayers() {
    if (!baseCanvas) return;
    const mouthPx = Math.round(cutParams.mouthY * STAGE_SIZE);
    const cx = Math.round(cutParams.centerX * STAGE_SIZE);
    const halfW = Math.round((cutParams.headWidth * STAGE_SIZE) / 2);
    const leftX = Math.max(0, cx - halfW), rightX = Math.min(STAGE_SIZE, cx + halfW);
    const bg = sampleBgColor(baseCanvas);

    const bot = document.createElement('canvas');
    bot.width = STAGE_SIZE; bot.height = STAGE_SIZE;
    const bctx = bot.getContext('2d');
    bctx.drawImage(baseCanvas, 0, 0);
    bctx.save();
    bctx.beginPath();
    bctx.moveTo(leftX - 8, mouthPx);
    bctx.lineTo(leftX - 18, Math.max(0, mouthPx - 280));
    bctx.quadraticCurveTo(cx, Math.max(0, mouthPx - 420), rightX + 18, Math.max(0, mouthPx - 280));
    bctx.lineTo(rightX + 8, mouthPx);
    bctx.closePath();
    bctx.fillStyle = bg;
    bctx.fill();
    bctx.restore();

    const top = document.createElement('canvas');
    top.width = STAGE_SIZE; top.height = STAGE_SIZE;
    const tctx = top.getContext('2d');
    tctx.save();
    tctx.beginPath();
    tctx.moveTo(leftX - 6, mouthPx + 1);
    tctx.lineTo(leftX - 16, 0);
    tctx.lineTo(rightX + 16, 0);
    tctx.lineTo(rightX + 6, mouthPx + 1);
    tctx.closePath();
    tctx.clip();
    tctx.drawImage(baseCanvas, 0, 0);
    tctx.restore();
    bottomCanvas = bot; topCanvas = top;
  }
  function syncSliders() {
    if (!mouthYSlider) return;
    mouthYSlider.value = String((cutParams.mouthY * 100).toFixed(1));
    headWSlider.value = String(Math.round(cutParams.headWidth * 100));
    mouthValEl.textContent = `${Math.round(cutParams.mouthY * 100)}%`;
    widthValEl.textContent = `${Math.round(cutParams.headWidth * 100)}%`;
  }
  async function detectCut(srcCanvas) {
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
          return {
            mouthY: Math.min(0.8, Math.max(0.32, my)),
            centerX: Math.min(0.75, Math.max(0.25, (box.x + box.width / 2) / STAGE_SIZE)),
            headWidth: Math.min(0.88, Math.max(0.32, (box.width * 1.48) / STAGE_SIZE))
          };
        }
      } catch {}
    }
    return { mouthY: 0.57, centerX: 0.5, headWidth: 0.54 };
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
    if (savedCut && Number.isFinite(savedCut.mouthY)) {
      cutParams = { mouthY: savedCut.mouthY, centerX: savedCut.centerX || 0.5, headWidth: savedCut.headWidth };
    } else {
      cutParams = await detectCut(baseCanvas);
      if (ORDER_ID && ORDER_K) scheduleCutSave();
    }
    syncSliders();
    buildLayers();
  }
  function scheduleCutSave() {
    clearTimeout(cutSaveTimer);
    cutSaveTimer = setTimeout(() => {
      api('custom/cut', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K, cutParams } }).catch(() => {});
    }, 700);
  }
  if (tuneToggleBtn) {
    mouthYSlider.addEventListener('input', () => {
      cutParams.mouthY = Number(mouthYSlider.value) / 100;
      mouthValEl.textContent = `${Math.round(cutParams.mouthY * 100)}%`;
      showGuideUntil = performance.now() + 1400;
      buildLayers(); scheduleCutSave();
    });
    headWSlider.addEventListener('input', () => {
      cutParams.headWidth = Number(headWSlider.value) / 100;
      widthValEl.textContent = `${Math.round(cutParams.headWidth * 100)}%`;
      showGuideUntil = performance.now() + 1400;
      buildLayers(); scheduleCutSave();
    });
    tuneToggleBtn.addEventListener('click', () => {
      tuneBox.hidden = !tuneBox.hidden;
      if (!tuneBox.hidden) showGuideUntil = performance.now() + 2000;
    });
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
  function drawBubble(text) {
    ctx.save();
    ctx.font = '500 22px Inter, -apple-system, sans-serif';
    const maxW = 540, words = text.split(' '), lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW - 36 && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    const lineH = 29, padX = 20, padY = 14;
    const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2);
    const bh = lines.length * lineH + padY * 2;
    const bx = Math.max(24, Math.min(STAGE_SIZE - bw - 24, STAGE_SIZE / 2 - bw / 2)), by = 22;
    ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2;
    ctx.fillRect(bx, by, bw, bh); ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, bx + bw / 2, by + padY + lineH * (i + 0.5)));
    ctx.restore();
  }
  function speechLevel() {
    if (!isPlaying || !analyser || !freqData) return 0;
    analyser.getByteFrequencyData(freqData);
    let sum = 0; const bins = Math.min(28, freqData.length);
    for (let i = 2; i < bins; i++) sum += freqData[i];
    return Math.min(1, Math.max(0, (sum / Math.max(1, bins - 2) - 18) / 110));
  }
  function renderFrame(now) {
    requestAnimationFrame(renderFrame);
    if (stageBox.hidden || !activeImage || !bottomCanvas || !topCanvas) return;
    ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);
    smoothLevel += (speechLevel() - smoothLevel) * 0.32;
    const mouthPx = Math.round(cutParams.mouthY * STAGE_SIZE);
    const pivotX = Math.round(cutParams.centerX * STAGE_SIZE);
    const halfW = Math.round((cutParams.headWidth * STAGE_SIZE) / 2);
    const lift = smoothLevel * 34, tilt = (smoothLevel * 5.2 * Math.PI) / 180;
    ctx.drawImage(bottomCanvas, 0, 0);
    if (lift > 2) {
      ctx.save(); ctx.fillStyle = '#1a1113'; ctx.beginPath();
      ctx.ellipse(pivotX, mouthPx - lift * 0.35, halfW * 0.42, lift * 0.62, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
    }
    ctx.save();
    ctx.translate(pivotX, mouthPx - lift); ctx.rotate(tilt); ctx.translate(-pivotX, -mouthPx);
    ctx.drawImage(topCanvas, 0, 0);
    ctx.restore();
    if (now < showGuideUntil) {
      ctx.save(); ctx.strokeStyle = 'rgba(107,26,46,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(0, mouthPx); ctx.lineTo(STAGE_SIZE, mouthPx); ctx.stroke(); ctx.restore();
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
    if (isPlaying && playDuration > 0 && phrases.length && audioCtx) {
      const p = Math.min(1, Math.max(0, (audioCtx.currentTime - playStartedAt) / playDuration));
      const cur = phrases.find((x) => p >= x.start && p <= x.end) || phrases[phrases.length - 1];
      if (cur) drawBubble(cur.text);
    }
  }
  requestAnimationFrame(renderFrame);

  // ---------- audio ----------
  function ensureAudioCtx() {
    if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; audioCtx = new AC(); }
    return audioCtx;
  }
  function stopAudio() {
    if (audioSource) { try { audioSource.stop(); } catch {} audioSource = null; }
    isPlaying = false;
    if (audioBuffer) playOverlay.hidden = false;
  }
  async function playAudio() {
    if (!audioBuffer) return;
    stopVoiceDemo(); stopAudio();
    const ac = ensureAudioCtx();
    if (ac.state === 'suspended') await ac.resume();
    const src = ac.createBufferSource();
    src.buffer = audioBuffer;
    analyser = ac.createAnalyser(); analyser.fftSize = 256;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    src.connect(analyser); analyser.connect(ac.destination);
    audioSource = src; playStartedAt = ac.currentTime; playDuration = audioBuffer.duration;
    isPlaying = true; playOverlay.hidden = true;
    src.onended = () => { if (audioSource === src) { isPlaying = false; audioSource = null; playOverlay.hidden = false; } };
    src.start(0);
  }
  async function loadAudio(url, text) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Не удалось загрузить озвучку');
    const arr = await res.arrayBuffer();
    audioBuffer = await ensureAudioCtx().decodeAudioData(arr.slice(0));
    phrases = splitPhrases(text);
  }
  playBtn.addEventListener('click', (e) => { e.stopPropagation(); playAudio(); });
  stageBox.addEventListener('click', () => {
    if (!audioBuffer || isRecording) return;
    if (isPlaying) stopAudio(); else playAudio();
  });

  downloadBtn.addEventListener('click', async () => {
    if (!audioBuffer || isRecording) return;
    if (typeof MediaRecorder === 'undefined') { showError('Запись видео не поддерживается в этом браузере.'); return; }
    stopAudio(); isRecording = true; recBadge.hidden = false; downloadBtn.disabled = true;
    try {
      const ac = ensureAudioCtx();
      if (ac.state === 'suspended') await ac.resume();
      const dest = ac.createMediaStreamDestination();
      const src = ac.createBufferSource(); src.buffer = audioBuffer;
      analyser = ac.createAnalyser(); analyser.fftSize = 256;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser); analyser.connect(dest); analyser.connect(ac.destination);
      const combined = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm';
      const rec = new MediaRecorder(combined, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise((r) => { rec.onstop = () => r(new Blob(chunks, { type: mime })); });
      rec.start();
      audioSource = src; playStartedAt = ac.currentTime; playDuration = audioBuffer.duration;
      isPlaying = true; playOverlay.hidden = true;
      src.onended = () => { isPlaying = false; audioSource = null; setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 250); };
      src.start(0);
      const blob = await done;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'otkrytka-2027.webm'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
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
    doneEl.hidden = !done;
    titleEl.hidden = done;
    subEl.hidden = done;
  }

  function renderOwner() {
    const s = state;
    snowOn = Boolean(s.snow);
    resultBox.hidden = false;
    syncDone();
    const left = Math.max(0, s.quotaTotal - s.quotaUsed);
    moreBtn.textContent = left > 0 ? `Ещё одно (осталось ${left})` : 'Открытки закончились';
    moreBtn.disabled = left === 0;
    if (s.usedAiStyle && s.aiRegensLeft > 0) {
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
    forEl.hidden = !nm; if (nm) forEl.textContent = `Для ${nm}`;
  }
  async function showOwnerCard(autoPlay) {
    const lc = state.latestCard;
    setLoading(true, 'Загружаю открытку…');
    await applyCharacter(state.charUrl, state.cutParams);
    await loadAudio(lc.audioUrl, lc.text);
    renderOwner();
    setLoading(false);
    if (autoPlay) { try { await playAudio(); } catch { playOverlay.hidden = false; } }
    else playOverlay.hidden = false;
  }

  async function startOwnerFlow() {
    form.hidden = true; stageBox.hidden = false;
    setLoading(true, 'Проверяю оплату…');
    try {
      let tries = 0;
      while (true) {
        state = await api('custom/state', { params: { id: ORDER_ID, k: ORDER_K } });
        if (state.status === 'paid') break;
        if (++tries > 40) throw new Error('Оплата ещё не подтверждена. Обновите страницу через минуту — ссылка на ваш заказ сохранена в адресной строке.');
        await sleep(3000);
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
    setLoading(true, state && state.usedAiStyle !== false && !forceRaw ? 'Делаю открытку… (до минуты)' : 'Делаю открытку…');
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

  refundBtn.addEventListener('click', async () => {
    refundBtn.disabled = true;
    try {
      await api('custom/refund', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K } });
      refundedLocal = true;
      refundBtn.hidden = true;
      errorBox.classList.remove('err');
      errorBox.hidden = false;
      errorBox.textContent = 'Оплата возвращена. Деньги вернутся на карту в срок до трёх рабочих дней.';
    } catch (err) {
      refundBtn.disabled = false;
      showError(err.message || 'Не удалось оформить возврат');
    }
  });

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
    if (!nextForm.hidden && MODE === 'greet') nextTextInput.focus();
  });
  nextSubmitBtn.addEventListener('click', async () => {
    showError('');
    const text = nextTextInput.value.trim();
    if (MODE === 'greet' && text.length < 2) { showError('Напишите текст поздравления.'); return; }
    stopAudio(); setLoading(true, 'Озвучиваю…'); nextSubmitBtn.disabled = true;
    try {
      const r = await api('custom/speak', { method: 'POST', body: { id: ORDER_ID, k: ORDER_K, name: nextNameInput.value.trim(), text } });
      state = r.state;
      await loadAudio(state.latestCard.audioUrl, state.latestCard.text);
      nextForm.hidden = true; nextTextInput.value = ''; syncNextCounter();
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

  // ---------- viewer ----------
  async function startViewerFlow() {
    form.hidden = true; stageBox.hidden = false;
    setLoading(true, 'Загружаю открытку…');
    try {
      const card = await api('custom/card', { params: { id: VIEW_CARD } });
      snowOn = Boolean(card.snow);
      await applyCharacter(card.imageUrl, card.cutParams);
      await loadAudio(card.audioUrl, card.text);
      const vf = $('ct-viewer-for');
      if (card.name && vf) { vf.hidden = false; vf.textContent = `Для ${card.name}`; }
      setLoading(false);
      viewerBox.hidden = false;
      playOverlay.hidden = false;
    } catch (err) { setLoading(false); showError('Открытка не найдена.'); }
  }

  // ---------- order submit ----------
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    stopVoiceDemo();
    if (!uploadedDataUrl) { showError('Загрузите фото.'); return; }
    const text = textInput.value.trim();
    if (MODE === 'greet' && text.length < 2) { showError('Напишите хотя бы пару слов для поздравления.'); textInput.focus(); return; }
    const email = emailInput.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showError('Укажите e-mail — на него придёт чек.'); emailInput.focus(); return; }
    if (!offerCheck.checked || !consentCheck.checked) { showError('Нужно принять оферту и согласие на обработку данных.'); return; }
    submitBtn.disabled = true;
    const oldLabel = submitBtn.textContent;
    submitBtn.textContent = 'Перехожу к оплате…';
    try {
      const r = await api('custom/order', {
        method: 'POST',
        body: {
          mode: MODE, email, offer: true, consent: true,
          name: nameInput.value.trim(), text, voiceId: selectedVoiceId,
          options: getOptions(), snow: snowCheck.checked, imageDataUrl: uploadedDataUrl
        }
      });
      window.location.href = r.paymentUrl;
    } catch (err) {
      showError(err.message);
      submitBtn.disabled = false; submitBtn.textContent = oldLabel;
    }
  });

  // ---------- init ----------
  if (qs.get('pay') === 'fail' && !ORDER_ID) showError('Оплата не прошла. Можно попробовать ещё раз.');
  api('custom/config').then((cfg) => { allVoices = cfg.voices || []; renderVoices(); })
    .catch(() => showError('Не удалось загрузить список голосов. Обновите страницу.'));

  if (VIEW_CARD) startViewerFlow();
  else if (ORDER_ID && ORDER_K) startOwnerFlow();
})();
