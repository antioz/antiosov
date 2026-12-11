(() => {
  'use strict';

  const STAGE_SIZE = 720;
  const HERO_SRC = '/products/ng-2027/hero-ny.jpg';

  const GREET_PRESETS = [
    {
      label: 'Земляные червяки',
      text: 'С Новым годом, земляные червяки! Желаю, чтобы сосиска на вилке всегда была тёплой, а 2027-й не кусался.'
    },
    {
      label: 'Без созвонов',
      text: 'Желаю в 2027 году поменьше бессмысленных созвонов, побольше живых встреч и чтобы всё задуманное сбывалось без правок.'
    },
    {
      label: 'Денежный',
      text: 'С 2027-м! Пусть деньги приходят легко, нервы остаются на месте, а поводов улыбнуться будет больше, чем рабочих задач.'
    }
  ];

  // Нормализованные координаты (0..1) для hero-ny.jpg (1024x1024 -> 720x720)
  // Нижняя челюсть сразу под усами (U-образный контур)
  const JAW_POLY = [
    [0.456, 0.585],
    [0.495, 0.574],
    [0.548, 0.574],
    [0.602, 0.580],
    [0.642, 0.590],
    [0.634, 0.624],
    [0.598, 0.652],
    [0.546, 0.662],
    [0.494, 0.651],
    [0.462, 0.620]
  ];
  const JAW_PIVOT = [0.548, 0.578];

  // Вилка с сосиской в левом нижнем углу (плотный контур без захвата руки и футболки)
  const FORK_POLY = [
    [0.106, 0.728],
    [0.110, 0.695],
    [0.200, 0.672],
    [0.285, 0.663],
    [0.299, 0.688],
    [0.287, 0.719],
    [0.239, 0.735],
    [0.247, 0.785],
    [0.238, 0.835],
    [0.244, 0.884],
    [0.222, 0.884],
    [0.214, 0.835],
    [0.185, 0.785],
    [0.185, 0.739],
    [0.124, 0.751]
  ];
  const FORK_PIVOT = [0.232, 0.882];

  function tracePoly(ctx, pts, scale) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i][0] * scale;
      const y = pts[i][1] * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function traceSmoothClosed(ctx, pts, scale) {
    const n = pts.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % n];
      const mx = ((p0[0] + p1[0]) * 0.5) * scale;
      const my = ((p0[1] + p1[1]) * 0.5) * scale;
      if (i === 0) {
        const prev = pts[n - 1];
        ctx.moveTo(((prev[0] + p0[0]) * 0.5) * scale, ((prev[1] + p0[1]) * 0.5) * scale);
      }
      ctx.quadraticCurveTo(p0[0] * scale, p0[1] * scale, mx, my);
    }
    ctx.closePath();
  }

  function createSnowflakes(count) {
    const arr = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        x: Math.random() * STAGE_SIZE,
        y: Math.random() * STAGE_SIZE,
        r: 1.1 + Math.random() * 2.2,
        vy: 14 + Math.random() * 24,
        amp: 6 + Math.random() * 14,
        freq: 0.4 + Math.random() * 0.8,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.22 + Math.random() * 0.42
      });
    }
    return arr;
  }

  function pickVideoMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    const candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (const mime of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (_) {}
    }
    return '';
  }

  function buildStageEngine(canvas) {
    const ctx = canvas.getContext('2d');
    canvas.width = STAGE_SIZE;
    canvas.height = STAGE_SIZE;

    const snow = createSnowflakes(34);
    let ready = false;
    let bgCleanCanvas = null;
    let jawCanvas = null;
    let forkCanvas = null;

    let levelGetter = () => 0;
    let smoothLevel = 0;
    let lastTs = performance.now();

    function prepareLayers(img) {
      // 1. Базовый слой с мягкой заплаткой фона за вилкой и сосиской
      bgCleanCanvas = document.createElement('canvas');
      bgCleanCanvas.width = STAGE_SIZE;
      bgCleanCanvas.height = STAGE_SIZE;
      const bctx = bgCleanCanvas.getContext('2d');
      bctx.drawImage(img, 0, 0, STAGE_SIZE, STAGE_SIZE);

      // Заполняем область под сосиской/вилкой чистым бирюзовым фоном, взятым чуть выше (y: 0.50..0.63)
      bctx.save();
      tracePoly(bctx, FORK_POLY, STAGE_SIZE);
      bctx.clip();
      bctx.drawImage(
        img,
        img.naturalWidth * 0.08,
        img.naturalHeight * 0.50,
        img.naturalWidth * 0.24,
        img.naturalHeight * 0.13,
        STAGE_SIZE * 0.08,
        STAGE_SIZE * 0.65,
        STAGE_SIZE * 0.24,
        STAGE_SIZE * 0.245
      );
      bctx.restore();

      // 2. Вырезка нижней челюсти
      jawCanvas = document.createElement('canvas');
      jawCanvas.width = STAGE_SIZE;
      jawCanvas.height = STAGE_SIZE;
      const jctx = jawCanvas.getContext('2d');
      jctx.save();
      traceSmoothClosed(jctx, JAW_POLY, STAGE_SIZE);
      jctx.clip();
      jctx.drawImage(img, 0, 0, STAGE_SIZE, STAGE_SIZE);
      jctx.restore();

      // 3. Вырезка вилки с сосиской
      forkCanvas = document.createElement('canvas');
      forkCanvas.width = STAGE_SIZE;
      forkCanvas.height = STAGE_SIZE;
      const fctx = forkCanvas.getContext('2d');
      fctx.save();
      tracePoly(fctx, FORK_POLY, STAGE_SIZE);
      fctx.clip();
      fctx.drawImage(img, 0, 0, STAGE_SIZE, STAGE_SIZE);
      fctx.restore();

      ready = true;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => prepareLayers(img);
    img.src = HERO_SRC;

    function drawFrame(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const t = now / 1000;

      const raw = levelGetter();
      // Быстрая атака для чёткой артикуляции слогов, плавное закрытие
      const rate = raw > smoothLevel ? 0.48 : 0.22;
      smoothLevel += (raw - smoothLevel) * rate;
      if (smoothLevel < 0.004) smoothLevel = 0;

      if (!ready) {
        ctx.fillStyle = '#4e635d';
        ctx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);
      } else {
        // 1. Фон + голова без движущейся вилки
        ctx.drawImage(bgCleanCanvas, 0, 0);

        // 2. Анимация вилки с сосиской (живое дыхание в покое + весёлое покачивание при речи)
        const forkAngle =
          (Math.sin(t * 6.5) * 3.6 * smoothLevel + Math.sin(t * 1.4) * 0.65) *
          (Math.PI / 180);
        const forkBob = Math.sin(t * 8.8) * 4.5 * smoothLevel + Math.sin(t * 1.4) * 1.2;

        ctx.save();
        ctx.translate(FORK_PIVOT[0] * STAGE_SIZE, FORK_PIVOT[1] * STAGE_SIZE + forkBob);
        ctx.rotate(forkAngle);
        ctx.translate(-FORK_PIVOT[0] * STAGE_SIZE, -FORK_PIVOT[1] * STAGE_SIZE);
        ctx.drawImage(forkCanvas, 0, 0);
        ctx.restore();

        // 3. Рот (тёмная полость #1a0909) + падающая челюсть в стиле South Park
        const jawOpen = Math.min(28, smoothLevel * 32);
        const jawAngle =
          Math.sin(t * 17.5) * (smoothLevel * 1.5) * (Math.PI / 180);

        if (jawOpen > 0.35) {
          ctx.save();
          // Контур полости рта от линии усов вниз за смещённую челюсть
          const topPts = [
            [0.465, 0.585],
            [0.495, 0.574],
            [0.548, 0.574],
            [0.602, 0.580],
            [0.633, 0.590]
          ];
          const botOffset = jawOpen / STAGE_SIZE;
          const botPts = [
            [0.625, 0.616 + botOffset],
            [0.590, 0.636 + botOffset],
            [0.546, 0.642 + botOffset],
            [0.500, 0.635 + botOffset],
            [0.470, 0.614 + botOffset]
          ];
          tracePoly(ctx, topPts.concat(botPts), STAGE_SIZE);
          ctx.fillStyle = '#1a0909';
          ctx.fill();

          // Лёгкая внутренняя тень сразу под усами
          const grad = ctx.createLinearGradient(
            0,
            0.572 * STAGE_SIZE,
            0,
            0.572 * STAGE_SIZE + jawOpen + 16
          );
          grad.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
          grad.addColorStop(0.45, 'rgba(26, 9, 9, 0)');
          ctx.fillStyle = grad;
          ctx.fill();
          ctx.restore();
        }

        // Сама нижняя челюсть
        ctx.save();
        ctx.translate(
          JAW_PIVOT[0] * STAGE_SIZE,
          JAW_PIVOT[1] * STAGE_SIZE + jawOpen
        );
        ctx.rotate(jawAngle);
        ctx.translate(
          -JAW_PIVOT[0] * STAGE_SIZE,
          -JAW_PIVOT[1] * STAGE_SIZE
        );
        ctx.drawImage(jawCanvas, 0, 0);
        ctx.restore();
      }

      // 4. Мягкий падающий снег поверх портрета
      ctx.save();
      for (let i = 0; i < snow.length; i++) {
        const s = snow[i];
        s.y += s.vy * dt;
        if (s.y > STAGE_SIZE + 8) {
          s.y = -8;
          s.x = Math.random() * STAGE_SIZE;
        }
        const sx = s.x + Math.sin(t * s.freq + s.phase) * s.amp;
        ctx.beginPath();
        ctx.arc(sx, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${s.alpha})`;
        ctx.fill();
      }
      ctx.restore();

      requestAnimationFrame(drawFrame);
    }

    requestAnimationFrame(drawFrame);

    return {
      setLevelGetter(fn) {
        levelGetter = typeof fn === 'function' ? fn : () => 0;
      }
    };
  }

  window.initNgPage = function initNgPage(options) {
    const mode = options && options.mode === 'predict' ? 'predict' : 'greet';
    const apiBase = String(window.NG_API_BASE || '').replace(/\/+$/, '');
    const filePrefix = mode === 'predict' ? 'predskazalka-2027' : 'pozdravlyalka-2027';

    // Элементы DOM
    const canvas = document.getElementById('ng-canvas');
    const playOverlay = document.getElementById('ng-play-overlay');
    const playOverlayBtn = document.getElementById('ng-play-btn');
    const loadingOverlay = document.getElementById('ng-loading');
    const loadingText = document.getElementById('ng-loading-text');
    const recBadge = document.getElementById('ng-rec-badge');

    const errorBox = document.getElementById('ng-error');
    const resultBox = document.getElementById('ng-result');
    const forEl = document.getElementById('ng-for');
    const captionEl = document.getElementById('ng-caption');

    const replayBtn = document.getElementById('ng-replay');
    const downloadBtn = document.getElementById('ng-download');
    const copyBtn = document.getElementById('ng-copy');
    const tgLink = document.getElementById('ng-tg');
    const againBtn = document.getElementById('ng-again');

    const form = document.getElementById('ng-form');
    const nameInput = document.getElementById('ng-name');
    const textInput = document.getElementById('ng-text');
    const counterEl = document.getElementById('ng-counter');
    const chipsBox = document.getElementById('ng-chips');
    const submitBtn = document.getElementById('ng-submit');
    const toastEl = document.getElementById('ng-toast');

    const stage = buildStageEngine(canvas);

    // Состояние аудио и текущей открытки
    let audioCtx = null;
    let analyser = null;
    let timeData = null;
    let currentSource = null;
    let currentAudioBuffer = null;
    let currentRawAudio = null;
    let currentCard = null;
    let isPlaying = false;
    let isRecording = false;
    let viewerMode = false;
    let toastTimer = null;

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
    }

    function showError(msg) {
      if (!errorBox) return;
      if (!msg) {
        errorBox.hidden = true;
        errorBox.textContent = '';
      } else {
        errorBox.hidden = false;
        errorBox.textContent = msg;
      }
    }

    function setLoading(on, label) {
      if (loadingOverlay) loadingOverlay.hidden = !on;
      if (loadingText && label) loadingText.textContent = label;
    }

    function ensureAudioCtx() {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.25;
        timeData = new Uint8Array(analyser.fftSize);
      }
      if (audioCtx.state === 'suspended') {
        return audioCtx.resume().catch(() => {});
      }
      return Promise.resolve();
    }

    stage.setLevelGetter(() => {
      if (!isPlaying || !analyser || !timeData) return 0;
      analyser.getByteTimeDomainData(timeData);
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) {
        const v = (timeData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      // Масштабируем RMS речи (обычно 0.02..0.28) к 0..1
      return Math.min(1, Math.max(0, (rms - 0.012) * 5.2));
    });

    function stopAudio() {
      if (currentSource) {
        try {
          currentSource.onended = null;
          currentSource.stop();
        } catch (_) {}
        try {
          currentSource.disconnect();
        } catch (_) {}
        currentSource = null;
      }
      isPlaying = false;
      updatePlayUI();
    }

    function updatePlayUI() {
      if (playOverlay) {
        playOverlay.hidden = !currentAudioBuffer || isPlaying || isRecording;
      }
      if (replayBtn) {
        replayBtn.textContent = isPlaying ? 'Пауза' : 'Повторить';
        replayBtn.disabled = !currentAudioBuffer || isRecording;
      }
    }

    async function loadAudio(url) {
      stopAudio();
      currentAudioBuffer = null;
      currentRawAudio = null;
      updatePlayUI();

      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Не удалось загрузить аудио');
      const arrBuf = await resp.arrayBuffer();
      currentRawAudio = arrBuf;

      await ensureAudioCtx();
      // Копия буфера, т.к. decodeAudioData отсоединяет ArrayBuffer
      currentAudioBuffer = await audioCtx.decodeAudioData(arrBuf.slice(0));
      updatePlayUI();
      return currentAudioBuffer;
    }

    async function playAudio(extraDest, onFinish) {
      if (!currentAudioBuffer) return false;
      stopAudio();
      await ensureAudioCtx();

      if (audioCtx.state === 'suspended') {
        // Автовоспроизведение заблокировано браузером — покажем кнопку Play
        updatePlayUI();
        return false;
      }

      const src = audioCtx.createBufferSource();
      src.buffer = currentAudioBuffer;
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
      if (extraDest) {
        analyser.connect(extraDest);
      }

      currentSource = src;
      isPlaying = true;
      updatePlayUI();

      src.onended = () => {
        if (currentSource === src) {
          currentSource = null;
          isPlaying = false;
          updatePlayUI();
        }
        if (extraDest) {
          try {
            analyser.disconnect(extraDest);
          } catch (_) {}
        }
        if (typeof onFinish === 'function') onFinish();
      };

      src.start(0);
      return true;
    }

    function cardShareUrl() {
      return window.location.href;
    }

    function updateShareControls(card) {
      const shareUrl = cardShareUrl();
      const shareText =
        mode === 'predict'
          ? (card.name ? `Предсказание на 2027 для ${card.name}` : 'Моё предсказание на 2027 год')
          : (card.name ? `Новогоднее поздравление для ${card.name}` : 'Новогоднее поздравление на 2027');

      if (tgLink) {
        tgLink.href =
          'https://t.me/share/url?url=' +
          encodeURIComponent(shareUrl) +
          '&text=' +
          encodeURIComponent(shareText);
      }
    }

    function renderCard(card, isViewer) {
      currentCard = card;
      viewerMode = Boolean(isViewer);

      if (form) form.hidden = true;
      if (resultBox) resultBox.hidden = false;

      if (forEl) {
        if (card.name && card.name.trim()) {
          forEl.textContent = 'Для ' + card.name.trim();
          forEl.hidden = false;
        } else {
          forEl.hidden = true;
        }
      }

      if (captionEl) {
        captionEl.textContent = card.text || '';
      }

      if (againBtn) {
        if (viewerMode) {
          againBtn.textContent = 'Сделать своё';
        } else {
          againBtn.textContent =
            mode === 'predict' ? 'Ещё одно предсказание' : 'Сделать ещё';
        }
      }

      updateShareControls(card);
    }

    function openCreatorMode(clearUrl) {
      stopAudio();
      currentAudioBuffer = null;
      currentRawAudio = null;
      currentCard = null;
      viewerMode = false;
      showError('');
      updatePlayUI();

      if (resultBox) resultBox.hidden = true;
      if (form) form.hidden = false;

      if (clearUrl) {
        const clean = window.location.pathname;
        window.history.replaceState({}, '', clean);
      }
    }

    function triggerDownload(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    async function handleDownloadVideo() {
      if (!currentAudioBuffer || isRecording) return;

      const mime = pickVideoMime();
      const canCapture =
        typeof canvas.captureStream === 'function' &&
        mime !== null &&
        typeof audioCtx.createMediaStreamDestination === 'function';

      if (!canCapture) {
        if (currentRawAudio) {
          showToast('Видео не поддерживается — скачиваю аудио');
          triggerDownload(
            new Blob([currentRawAudio], { type: 'audio/mpeg' }),
            `${filePrefix}.mp3`
          );
        } else {
          showToast('Запись видео не поддерживается в этом браузере');
        }
        return;
      }

      isRecording = true;
      stopAudio();
      if (downloadBtn) {
        downloadBtn.disabled = true;
        downloadBtn.textContent = 'Записываю видео…';
      }
      if (replayBtn) replayBtn.disabled = true;
      if (recBadge) recBadge.hidden = false;

      try {
        await ensureAudioCtx();
        const canvasStream = canvas.captureStream(30);
        const audioDest = audioCtx.createMediaStreamDestination();
        const combined = new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...audioDest.stream.getAudioTracks()
        ]);

        const recOpts = mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : {};
        const recorder = new MediaRecorder(combined, recOpts);
        const chunks = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        const stopped = new Promise((resolve) => {
          recorder.onstop = resolve;
        });

        recorder.start(200);

        await new Promise((resolve) => {
          playAudio(audioDest, () => {
            setTimeout(resolve, 260);
          });
        });

        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        await stopped;

        canvasStream.getTracks().forEach((tr) => tr.stop());
        const outType = (recorder.mimeType || mime || 'video/webm').split(';')[0];
        const ext = outType.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type: outType });
        triggerDownload(blob, `${filePrefix}.${ext}`);
        showToast('Видео сохранено');
      } catch (err) {
        showError('Не удалось записать видео: ' + (err && err.message ? err.message : 'ошибка'));
      } finally {
        isRecording = false;
        if (recBadge) recBadge.hidden = true;
        if (downloadBtn) {
          downloadBtn.disabled = false;
          downloadBtn.textContent = 'Скачать видео';
        }
        updatePlayUI();
      }
    }

    async function handleCopyLink() {
      const url = cardShareUrl();
      try {
        await navigator.clipboard.writeText(url);
        showToast('Ссылка скопирована');
      } catch (_) {
        const tmp = document.createElement('input');
        tmp.value = url;
        document.body.appendChild(tmp);
        tmp.select();
        try {
          document.execCommand('copy');
          showToast('Ссылка скопирована');
        } catch (__) {
          showToast('Скопируйте ссылку из адресной строки');
        }
        tmp.remove();
      }
    }

    async function createCard(payload) {
      showError('');
      stopAudio();
      if (submitBtn) submitBtn.disabled = true;
      setLoading(
        true,
        mode === 'predict' ? 'Гадаю на сосиске…' : 'Озвучиваю поздравление…'
      );

      // Разблокируем AudioContext в момент клика пользователя
      await ensureAudioCtx();

      try {
        const resp = await fetch(`${apiBase}/api/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || `Ошибка сервера (${resp.status})`);
        }

        const audioUrl = data.audioUrl || data.audio_url;
        if (!data.id || !audioUrl) {
          throw new Error('Сервер вернул неполный ответ');
        }

        const nextUrl = `${window.location.pathname}?id=${encodeURIComponent(data.id)}`;
        window.history.replaceState({}, '', nextUrl);

        renderCard(data, false);
        setLoading(true, 'Загружаю голос…');
        await loadAudio(audioUrl);
        setLoading(false);

        const started = await playAudio();
        if (!started) {
          updatePlayUI();
        }
      } catch (err) {
        setLoading(false);
        showError(err && err.message ? err.message : 'Не удалось создать. Попробуйте ещё раз.');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    }

    async function loadExistingCard(id) {
      showError('');
      if (form) form.hidden = true;
      setLoading(true, 'Загружаю открытку…');

      try {
        const resp = await fetch(`${apiBase}/api/card/${encodeURIComponent(id)}`);
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || 'Открытка не найдена');
        }
        const audioUrl = data.audioUrl || data.audio_url;
        if (!audioUrl) {
          throw new Error('У открытки нет аудио');
        }

        renderCard(data, true);
        await loadAudio(audioUrl);
        setLoading(false);
        // В режиме просмотра показываем большую кнопку «▶ Включить»
        updatePlayUI();
      } catch (err) {
        setLoading(false);
        showError(err && err.message ? err.message : 'Не удалось загрузить открытку');
        if (form) form.hidden = false;
      }
    }

    // Инициализация пресетов для «Поздравлялки»
    if (mode === 'greet' && chipsBox && textInput) {
      chipsBox.innerHTML = '';
      for (const preset of GREET_PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ng-chip';
        btn.textContent = preset.label;
        btn.addEventListener('click', () => {
          textInput.value = preset.text;
          updateCounter();
          textInput.focus();
        });
        chipsBox.appendChild(btn);
      }
    }

    function updateCounter() {
      if (!textInput || !counterEl) return;
      const len = textInput.value.length;
      counterEl.textContent = `${len} / 300`;
      counterEl.classList.toggle('near', len >= 270);
    }

    if (textInput) {
      textInput.addEventListener('input', updateCounter);
      updateCounter();
    }

    // События кнопок
    if (playOverlayBtn) {
      playOverlayBtn.addEventListener('click', () => playAudio());
    }

    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        if (isPlaying) stopAudio();
        else playAudio();
      });
    }

    if (downloadBtn) {
      downloadBtn.addEventListener('click', handleDownloadVideo);
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', handleCopyLink);
    }

    if (againBtn) {
      againBtn.addEventListener('click', () => {
        if (!viewerMode && mode === 'predict') {
          // В предсказалке «Ещё одно предсказание» сразу генерит новое (с тем же именем)
          const name = nameInput ? nameInput.value.trim() : (currentCard && currentCard.name) || '';
          createCard({ mode: 'predict', name });
        } else {
          openCreatorMode(true);
        }
      });
    }

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = nameInput ? nameInput.value.trim().slice(0, 40) : '';
        if (mode === 'greet') {
          const text = textInput ? textInput.value.trim().slice(0, 300) : '';
          if (!text) {
            showError('Напишите текст поздравления');
            if (textInput) textInput.focus();
            return;
          }
          createCard({ mode: 'greet', name, text });
        } else {
          createCard({ mode: 'predict', name });
        }
      });
    }

    // Старт: проверяем ?id=...
    const params = new URLSearchParams(window.location.search);
    const cardId = params.get('id');
    if (cardId && cardId.trim()) {
      loadExistingCard(cardId.trim());
    } else {
      openCreatorMode(false);
    }
  };
})();
