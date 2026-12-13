(() => {
  'use strict';

  const STAGE_SIZE = 720;
  const API_BASE = '';
  const $ = (id) => document.getElementById(id);

  // DOM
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
  const consentCheck = $('ct-consent');
  const submitBtn = $('ct-submit');

  const resultBox = $('ct-result');
  const forEl = $('ct-for');
  const downloadBtn = $('ct-download-btn');
  const moreBtn = $('ct-more-btn');
  const regenBtn = $('ct-regen-btn');
  const tuneToggleBtn = $('ct-tune-toggle');
  const startOverBtn = $('ct-start-over');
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

  // Режим задаётся страницей (?mode=predict для Предсказалки, по умолчанию greet)
  const pageMode = new URLSearchParams(window.location.search).get('mode') === 'predict' ? 'predict' : 'greet';
  if (pageMode === 'predict') {
    $('ct-title').textContent = 'Предсказалка';
    $('ct-sub').textContent = 'Загрузи фото и выбери голос — будет новогоднее предсказание на 2027 год.';
    $('ct-price-note').textContent = 'В цену входит 5 предсказаний и 2 бесплатные перегенерации фото.';
    textWrap.hidden = true;
    nextTextWrap.hidden = true;
  }

  // State
  let allVoices = [];
  let selectedGender = 'male';
  let selectedVoiceId = 'm_announcer';
  const cardKind = pageMode;
  const nextCardKind = pageMode;

  let uploadedDataUrl = null;
  let usedAiStyle = false;
  let activeImage = null;
  let baseCanvas = null;
  let bottomCanvas = null;
  let topCanvas = null;

  let cutParams = { mouthY: 0.57, centerX: 0.50, headWidth: 0.54 };
  let showGuideUntil = 0;

  // Quota state (5 -> +10 for 100 -> +15 for 100; 2 photo regens)
  let quotaTier = 0;
  let quotaTotal = 5;
  let quotaUsed = 0;
  let aiRegensLeft = 2;

  // Demo voice audio element
  let demoAudio = null;
  let demoPlayingId = null;

  // Main Web Audio playback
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

  // Snowflakes
  const snowflakes = Array.from({ length: 42 }, () => ({
    x: Math.random() * STAGE_SIZE,
    y: Math.random() * STAGE_SIZE,
    r: 1.4 + Math.random() * 2.6,
    vy: 0.4 + Math.random() * 0.9,
    vx: (Math.random() - 0.5) * 0.35,
    phase: Math.random() * Math.PI * 2
  }));

  function showError(msg) {
    if (!msg) {
      errorBox.hidden = true;
      errorBox.textContent = '';
      return;
    }
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }

  function setLoading(on, text = 'Делаю открытку…') {
    loadingOverlay.hidden = !on;
    loadingText.textContent = text;
  }

  function getAiOptions() {
    const opts = {};
    let any = false;
    tagsWrap.querySelectorAll('input[name="opt"]').forEach((cb) => {
      opts[cb.value] = cb.checked;
      if (cb.checked) any = true;
    });
    return { opts, any };
  }

  // Свёрнутый блок оформления
  function syncDecorMeta() {
    const picked = [];
    tagsWrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      if (cb.checked) picked.push(cb.parentElement.textContent.trim());
    });
    decorMeta.textContent = picked.length ? `Выбрано: ${picked.length}` : 'Без оформления';
  }

  decorToggle.addEventListener('click', () => {
    const open = decorBody.hidden;
    decorBody.hidden = !open;
    decorToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    decorToggle.querySelector('span').textContent = open ? '− Добавить оформление' : '+ Добавить оформление';
  });

  tagsWrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', syncDecorMeta);
  });
  syncDecorMeta();

  // Gender switch & voice list with Play demo button
  function renderVoices() {
    const list = allVoices.filter((v) => v.gender === selectedGender);
    if (!list.some((v) => v.id === selectedVoiceId) && list[0]) {
      selectedVoiceId = list[0].id;
    }
    voicesWrap.innerHTML = '';
    list.forEach((v) => {
      const row = document.createElement('div');
      row.className = 'ct-voice-row' + (v.id === selectedVoiceId ? ' is-on' : '');
      row.dataset.voiceId = v.id;

      const nameSpan = document.createElement('span');
      nameSpan.className = 'ct-voice-name';
      nameSpan.textContent = v.label;

      const play = document.createElement('button');
      play.type = 'button';
      play.className = 'ct-play-demo' + (demoPlayingId === v.id ? ' is-playing' : '');
      play.title = 'Послушать голос';
      play.textContent = demoPlayingId === v.id ? '■' : '▶';

      play.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleVoiceDemo(v.id, play);
      });

      row.addEventListener('click', () => {
        selectedVoiceId = v.id;
        renderVoices();
      });

      row.appendChild(nameSpan);
      row.appendChild(play);
      voicesWrap.appendChild(row);
    });
  }

  function stopVoiceDemo() {
    if (demoAudio) {
      demoAudio.pause();
      demoAudio.currentTime = 0;
      demoAudio = null;
    }
    demoPlayingId = null;
    renderVoices();
  }

  async function toggleVoiceDemo(voiceId, btnEl) {
    if (demoPlayingId === voiceId) {
      stopVoiceDemo();
      return;
    }
    stopVoiceDemo();
    btnEl.disabled = true;
    btnEl.textContent = '…';
    try {
      const audio = new Audio(`${API_BASE}/api/custom/voice-demo/${encodeURIComponent(voiceId)}`);
      demoAudio = audio;
      demoPlayingId = voiceId;
      audio.onended = () => {
        if (demoAudio === audio) stopVoiceDemo();
      };
      audio.onerror = () => {
        if (demoAudio === audio) stopVoiceDemo();
        showError('Не удалось загрузить демо голоса.');
      };
      await audio.play();
      renderVoices();
    } catch {
      stopVoiceDemo();
    }
  }

  genderBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedGender = btn.dataset.gender;
      genderBtns.forEach((b) => b.classList.toggle('is-on', b === btn));
      renderVoices();
    });
  });

  // Counters
  const syncCounter = () => { counterEl.textContent = `${textInput.value.length} / 300`; };
  textInput.addEventListener('input', syncCounter);
  syncCounter();

  const syncNextCounter = () => { nextCounterEl.textContent = `${nextTextInput.value.length} / 300`; };
  nextTextInput.addEventListener('input', syncNextCounter);
  syncNextCounter();

  // Image resize & upload
  function readAndResizeFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Не удалось декодировать изображение'));
        img.onload = () => {
          const maxSide = 1024;
          let w = img.naturalWidth;
          let h = img.naturalHeight;
          if (w > maxSide || h > maxSide) {
            const scale = maxSide / Math.max(w, h);
            w = Math.round(w * scale);
            h = Math.round(h * scale);
          }
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.92));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handleFile(file) {
    if (!file) return;
    showError('');
    policyFallback.hidden = true;
    try {
      uploadedDataUrl = await readAndResizeFile(file);
      thumbImg.src = uploadedDataUrl;
      filenameEl.textContent = file.name || 'photo.jpg';
      uploadEmpty.hidden = true;
      uploadFilled.hidden = false;
    } catch (err) {
      showError(err.message);
    }
  }

  fileInput.addEventListener('change', (e) => handleFile(e.target.files?.[0]));
  uploadBox.addEventListener('dragover', (e) => { e.preventDefault(); uploadBox.classList.add('is-drag'); });
  uploadBox.addEventListener('dragleave', () => uploadBox.classList.remove('is-drag'));
  uploadBox.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadBox.classList.remove('is-drag');
    handleFile(e.dataTransfer?.files?.[0]);
  });

  // Terrance & Phillip cutter
  function makeSquareCanvas(img) {
    const c = document.createElement('canvas');
    c.width = STAGE_SIZE;
    c.height = STAGE_SIZE;
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2;
    const sy = Math.max(0, (sh - side) * 0.25);
    c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, STAGE_SIZE, STAGE_SIZE);
    return c;
  }

  function sampleBgColor(srcCanvas) {
    const cctx = srcCanvas.getContext('2d', { willReadFrequently: true });
    const rects = [
      [10, 10, 40, 40],
      [STAGE_SIZE - 50, 10, 40, 40],
      [10, 90, 30, 60],
      [STAGE_SIZE - 40, 90, 30, 60]
    ];
    let r = 0, g = 0, b = 0, n = 0;
    for (const [x, y, w, h] of rects) {
      const d = cctx.getImageData(x, y, w, h).data;
      for (let i = 0; i < d.length; i += 16) {
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n += 1;
      }
    }
    return n ? `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})` : 'rgb(116, 140, 132)';
  }

  function buildTerranceLayers() {
    if (!baseCanvas) return;
    const mouthPx = Math.round(cutParams.mouthY * STAGE_SIZE);
    const cx = Math.round(cutParams.centerX * STAGE_SIZE);
    const halfW = Math.round((cutParams.headWidth * STAGE_SIZE) / 2);
    const leftX = Math.max(0, cx - halfW);
    const rightX = Math.min(STAGE_SIZE, cx + halfW);
    const bgColor = sampleBgColor(baseCanvas);

    const bot = document.createElement('canvas');
    bot.width = STAGE_SIZE;
    bot.height = STAGE_SIZE;
    const bctx = bot.getContext('2d');
    bctx.drawImage(baseCanvas, 0, 0);
    bctx.save();
    bctx.beginPath();
    bctx.moveTo(leftX - 8, mouthPx);
    bctx.lineTo(leftX - 18, Math.max(0, mouthPx - 280));
    bctx.quadraticCurveTo(cx, Math.max(0, mouthPx - 420), rightX + 18, Math.max(0, mouthPx - 280));
    bctx.lineTo(rightX + 8, mouthPx);
    bctx.closePath();
    bctx.fillStyle = bgColor;
    bctx.fill();
    bctx.restore();

    const top = document.createElement('canvas');
    top.width = STAGE_SIZE;
    top.height = STAGE_SIZE;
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

    bottomCanvas = bot;
    topCanvas = top;
  }

  async function autoDetectMouth(srcCanvas) {
    let ok = false;
    if ('FaceDetector' in window) {
      try {
        const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
        const faces = await detector.detect(srcCanvas);
        if (faces && faces.length > 0) {
          const face = faces[0];
          const box = face.boundingBox;
          const mouthLm = (face.landmarks || []).find((l) => l.type === 'mouth');
          const cx = (box.x + box.width / 2) / STAGE_SIZE;
          let my = (box.y + box.height * 0.78) / STAGE_SIZE;
          if (mouthLm?.locations?.length) {
            my = (mouthLm.locations.reduce((a, p) => a + p.y, 0) / mouthLm.locations.length) / STAGE_SIZE;
          }
          cutParams = {
            mouthY: Math.min(0.80, Math.max(0.32, my)),
            centerX: Math.min(0.75, Math.max(0.25, cx)),
            headWidth: Math.min(0.88, Math.max(0.32, (box.width * 1.48) / STAGE_SIZE))
          };
          ok = true;
        }
      } catch {}
    }
    if (!ok) {
      cutParams = { mouthY: 0.57, centerX: 0.50, headWidth: 0.54 };
    }
    mouthYSlider.value = String((cutParams.mouthY * 100).toFixed(1));
    headWSlider.value = String(Math.round(cutParams.headWidth * 100));
    mouthValEl.textContent = `${Math.round(cutParams.mouthY * 100)}%`;
    widthValEl.textContent = `${Math.round(cutParams.headWidth * 100)}%`;
  }

  async function applyCharacterImage(dataUrl) {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Не удалось загрузить картинку'));
      i.src = dataUrl;
    });
    activeImage = img;
    baseCanvas = makeSquareCanvas(img);
    await autoDetectMouth(baseCanvas);
    buildTerranceLayers();
  }

  // Subtitles
  function splitIntoPhrases(rawText) {
    const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const parts = clean.split(/(?<=[.!?…])\s+|\s+[—–]\s+/).map((s) => s.trim()).filter(Boolean);
    const out = [];
    for (const p of parts) {
      if (p.length <= 46) out.push(p);
      else {
        const w = p.split(' ');
        const m = Math.ceil(w.length / 2);
        out.push(w.slice(0, m).join(' '));
        out.push(w.slice(m).join(' '));
      }
    }
    const total = out.reduce((a, s) => a + s.length, 0) || 1;
    let acc = 0;
    return out.map((t) => {
      const start = acc / total;
      acc += t.length;
      return { text: t, start, end: acc / total };
    });
  }

  function drawBubble(text) {
    if (!text) return;
    ctx.save();
    ctx.font = '500 22px Inter, -apple-system, sans-serif';
    const maxW = 540;
    const words = text.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW - 36 && cur) { lines.push(cur); cur = w; }
      else cur = t;
    }
    if (cur) lines.push(cur);
    const lineH = 29, padX = 20, padY = 14;
    const bw = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2);
    const bh = lines.length * lineH + padY * 2;
    const bx = Math.max(24, Math.min(STAGE_SIZE - bw - 24, STAGE_SIZE / 2 - bw / 2));
    const by = 22;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, bx + bw / 2, by + padY + lineH * (i + 0.5)));
    ctx.restore();
  }

  function getSpeechLevel() {
    if (!isPlaying || !analyser || !freqData) return 0;
    analyser.getByteFrequencyData(freqData);
    let sum = 0;
    const bins = Math.min(28, freqData.length);
    for (let i = 2; i < bins; i++) sum += freqData[i];
    return Math.min(1, Math.max(0, (sum / Math.max(1, bins - 2) - 18) / 110));
  }

  function renderFrame(now) {
    requestAnimationFrame(renderFrame);
    if (stageBox.hidden || !activeImage || !bottomCanvas || !topCanvas) return;

    ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);
    const rawLevel = getSpeechLevel();
    smoothLevel += (rawLevel - smoothLevel) * 0.32;

    const mouthPx = Math.round(cutParams.mouthY * STAGE_SIZE);
    const pivotX = Math.round(cutParams.centerX * STAGE_SIZE);
    const halfW = Math.round((cutParams.headWidth * STAGE_SIZE) / 2);
    const lift = smoothLevel * 34;
    const tiltRad = (smoothLevel * 5.2 * Math.PI) / 180;

    ctx.drawImage(bottomCanvas, 0, 0);

    if (lift > 2) {
      ctx.save();
      ctx.fillStyle = '#1a1113';
      ctx.beginPath();
      ctx.ellipse(pivotX, mouthPx - lift * 0.35, halfW * 0.42, lift * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(pivotX, mouthPx - lift);
    ctx.rotate(tiltRad);
    ctx.translate(-pivotX, -mouthPx);
    ctx.drawImage(topCanvas, 0, 0);
    ctx.restore();

    if (now < showGuideUntil) {
      ctx.save();
      ctx.strokeStyle = 'rgba(107, 26, 46, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, mouthPx);
      ctx.lineTo(STAGE_SIZE, mouthPx);
      ctx.stroke();
      ctx.restore();
    }

    if (snowCheck.checked) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      for (const s of snowflakes) {
        s.y += s.vy;
        s.x += s.vx + Math.sin(now * 0.001 + s.phase) * 0.35;
        if (s.y > STAGE_SIZE + 6) { s.y = -6; s.x = Math.random() * STAGE_SIZE; }
        if (s.x < -6) s.x = STAGE_SIZE + 6;
        if (s.x > STAGE_SIZE + 6) s.x = -6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (isPlaying && playDuration > 0 && phrases.length > 0 && audioCtx) {
      const progress = Math.min(1, Math.max(0, (audioCtx.currentTime - playStartedAt) / playDuration));
      const cur = phrases.find((p) => progress >= p.start && progress <= p.end) || phrases[phrases.length - 1];
      if (cur) drawBubble(cur.text);
    }
  }
  requestAnimationFrame(renderFrame);

  // Audio playback
  function stopAudio() {
    if (audioSource) {
      try { audioSource.stop(); } catch {}
      audioSource = null;
    }
    isPlaying = false;
    if (audioBuffer) playOverlay.hidden = false;
  }

  async function playAudio() {
    if (!audioBuffer) return;
    stopVoiceDemo();
    stopAudio();
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') await audioCtx.resume();

    const src = audioCtx.createBufferSource();
    src.buffer = audioBuffer;
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    src.connect(analyser);
    analyser.connect(audioCtx.destination);

    audioSource = src;
    playStartedAt = audioCtx.currentTime;
    playDuration = audioBuffer.duration;
    isPlaying = true;
    playOverlay.hidden = true;

    src.onended = () => {
      if (audioSource === src) {
        isPlaying = false;
        audioSource = null;
        playOverlay.hidden = false;
      }
    };
    src.start(0);
  }

  async function synthesizeAndPlay({ mode, name, text }) {
    const res = await fetch(`${API_BASE}/api/custom/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, name, text, voiceId: selectedVoiceId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Ошибка озвучки (${res.status})`);
    }
    const spokenHeader = res.headers.get('X-Spoken-Text');
    const spokenText = spokenHeader ? decodeURIComponent(spokenHeader) : text;
    const arr = await res.arrayBuffer();
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    audioBuffer = await audioCtx.decodeAudioData(arr.slice(0));
    phrases = splitIntoPhrases(spokenText);

    if (name) {
      forEl.textContent = mode === 'predict' ? `Для ${name}` : `Для ${name}`;
      forEl.hidden = false;
    } else {
      forEl.hidden = true;
    }

    await playAudio();
  }

  function updateResultButtons() {
    const left = Math.max(0, quotaTotal - quotaUsed);
    moreBtn.textContent = left > 0 ? `Ещё одно (осталось ${left})` : 'Открытки закончились';
    moreBtn.disabled = left === 0;

    if (usedAiStyle && aiRegensLeft > 0) {
      regenBtn.hidden = false;
      regenBtn.textContent = `Перегенерировать фото (осталось ${aiRegensLeft})`;
    } else {
      regenBtn.hidden = true;
    }

    if (left === 0) {
      nextForm.hidden = true;
      if (quotaTier === 0) {
        upsellBox.hidden = false;
        upsellText.textContent = '5 открыток использовано. Расширить персонажа до 15 открыток?';
        upsellBtn.textContent = 'Расширить до 15 за 100 ₽';
        upsellBtn.disabled = false;
      } else if (quotaTier === 1) {
        upsellBox.hidden = false;
        upsellText.textContent = '15 открыток использовано. Расширить до 30 открыток?';
        upsellBtn.textContent = 'Расширить до 30 за 100 ₽';
        upsellBtn.disabled = false;
      } else {
        upsellBox.hidden = false;
        upsellText.textContent = 'Использовано 30 из 30 открыток для этого персонажа.';
        upsellBtn.textContent = 'Максимум достигнут';
        upsellBtn.disabled = true;
      }
    } else {
      upsellBox.hidden = true;
    }
  }

  // Main submit («Сделать за 107 ₽»)
  async function runCreate({ forceRaw = false } = {}) {
    showError('');
    policyFallback.hidden = true;
    stopVoiceDemo();

    if (!uploadedDataUrl) {
      showError('Загрузите фото.');
      return;
    }
    if (!consentCheck.checked) {
      showError('Подтвердите право на использование фото.');
      return;
    }
    const name = nameInput.value.trim().slice(0, 40);
    const text = textInput.value.trim();
    if (cardKind === 'greet' && text.length < 2) {
      showError('Напишите хотя бы пару слов для поздравления.');
      textInput.focus();
      return;
    }

    const { opts, any } = getAiOptions();
    const useAi = !forceRaw && any;

    form.hidden = true;
    stageBox.hidden = false;
    resultBox.hidden = true;
    setLoading(true, useAi ? 'Оформляю фото… (~15–30 сек)' : 'Готовлю открытку…');

    try {
      let charDataUrl = uploadedDataUrl;
      if (useAi) {
        const res = await fetch(`${API_BASE}/api/custom/stylize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageDataUrl: uploadedDataUrl, options: opts, quality: 'medium' })
        });
        const data = await res.json();
        if (!res.ok) {
          if (data.error === 'content_policy') {
            policyFallback.hidden = false;
          }
          throw new Error(data.message || `Ошибка обработки фото (${res.status})`);
        }
        charDataUrl = data.imageDataUrl;
        usedAiStyle = true;
      } else {
        usedAiStyle = false;
      }

      setLoading(true, 'Озвучиваю…');
      await applyCharacterImage(charDataUrl);
      await synthesizeAndPlay({ mode: cardKind, name, text });

      quotaTier = 0;
      quotaTotal = 5;
      quotaUsed = 1;
      aiRegensLeft = 2;

      resultBox.hidden = false;
      nextForm.hidden = true;
      updateResultButtons();
    } catch (err) {
      stageBox.hidden = true;
      form.hidden = false;
      showError(err.message);
    } finally {
      setLoading(false);
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    runCreate({ forceRaw: false });
  });

  retryRawBtn.addEventListener('click', () => {
    runCreate({ forceRaw: true });
  });

  // Regenerate photo (up to 2 times)
  regenBtn.addEventListener('click', async () => {
    if (aiRegensLeft <= 0 || !uploadedDataUrl) return;
    showError('');
    stopAudio();
    const { opts } = getAiOptions();
    setLoading(true, 'Перегенерирую фото…');
    try {
      const res = await fetch(`${API_BASE}/api/custom/stylize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: uploadedDataUrl, options: opts, quality: 'medium' })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `Ошибка (${res.status})`);
      aiRegensLeft -= 1;
      await applyCharacterImage(data.imageDataUrl);
      updateResultButtons();
      await playAudio();
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
    }
  });

  // Make another greeting with same character
  moreBtn.addEventListener('click', () => {
    nextForm.hidden = !nextForm.hidden;
    if (!nextForm.hidden && nextCardKind === 'greet') nextTextInput.focus();
  });

  nextSubmitBtn.addEventListener('click', async () => {
    showError('');
    const left = Math.max(0, quotaTotal - quotaUsed);
    if (left <= 0) return;
    const name = nextNameInput.value.trim().slice(0, 40);
    const text = nextTextInput.value.trim();
    if (nextCardKind === 'greet' && text.length < 2) {
      showError('Напишите текст поздравления.');
      nextTextInput.focus();
      return;
    }
    stopAudio();
    setLoading(true, 'Озвучиваю…');
    nextSubmitBtn.disabled = true;
    try {
      await synthesizeAndPlay({ mode: nextCardKind, name, text });
      quotaUsed += 1;
      nextForm.hidden = true;
      nextTextInput.value = '';
      syncNextCounter();
      updateResultButtons();
    } catch (err) {
      showError(err.message);
    } finally {
      setLoading(false);
      nextSubmitBtn.disabled = false;
    }
  });

  upsellBtn.addEventListener('click', () => {
    if (quotaTier === 0) { quotaTier = 1; quotaTotal = 15; }
    else if (quotaTier === 1) { quotaTier = 2; quotaTotal = 30; }
    updateResultButtons();
  });

  // Tune mouth sliders
  tuneToggleBtn.addEventListener('click', () => {
    tuneBox.hidden = !tuneBox.hidden;
    if (!tuneBox.hidden) showGuideUntil = performance.now() + 2000;
  });

  mouthYSlider.addEventListener('input', () => {
    cutParams.mouthY = Number(mouthYSlider.value) / 100;
    mouthValEl.textContent = `${Math.round(cutParams.mouthY * 100)}%`;
    showGuideUntil = performance.now() + 1400;
    buildTerranceLayers();
  });

  headWSlider.addEventListener('input', () => {
    cutParams.headWidth = Number(headWSlider.value) / 100;
    widthValEl.textContent = `${Math.round(cutParams.headWidth * 100)}%`;
    showGuideUntil = performance.now() + 1400;
    buildTerranceLayers();
  });

  startOverBtn.addEventListener('click', () => {
    stopAudio();
    stageBox.hidden = true;
    resultBox.hidden = true;
    tuneBox.hidden = true;
    nextForm.hidden = true;
    form.hidden = false;
    showError('');
  });

  playBtn.addEventListener('click', (e) => { e.stopPropagation(); playAudio(); });
  stageBox.addEventListener('click', () => {
    if (!audioBuffer || isRecording) return;
    if (isPlaying) stopAudio();
    else playAudio();
  });

  // Download video
  downloadBtn.addEventListener('click', async () => {
    if (!audioBuffer || isRecording) return;
    if (typeof MediaRecorder === 'undefined') {
      showError('Запись видео не поддерживается в этом браузере.');
      return;
    }
    stopAudio();
    isRecording = true;
    recBadge.hidden = false;
    downloadBtn.disabled = true;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      const dest = audioCtx.createMediaStreamDestination();
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffer;
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser);
      analyser.connect(dest);
      analyser.connect(audioCtx.destination);

      const combined = new MediaStream([
        ...canvas.captureStream(30).getVideoTracks(),
        ...dest.stream.getAudioTracks()
      ]);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(combined, { mimeType: mime });
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      const done = new Promise((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });
      recorder.start();
      audioSource = src;
      playStartedAt = audioCtx.currentTime;
      playDuration = audioBuffer.duration;
      isPlaying = true;
      playOverlay.hidden = true;
      src.onended = () => {
        isPlaying = false;
        audioSource = null;
        setTimeout(() => { if (recorder.state !== 'inactive') recorder.stop(); }, 250);
      };
      src.start(0);
      const blob = await done;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'svoya-otkrytka-2027.webm';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (err) {
      showError('Не удалось записать видео: ' + err.message);
    } finally {
      isRecording = false;
      recBadge.hidden = true;
      downloadBtn.disabled = false;
      playOverlay.hidden = false;
    }
  });

  // Init
  fetch(`${API_BASE}/api/custom/config`)
    .then((r) => r.json())
    .then((cfg) => {
      allVoices = cfg.voices || [];
      renderVoices();
    })
    .catch(() => showError('Не удалось загрузить настройки голосов.'));
})();
