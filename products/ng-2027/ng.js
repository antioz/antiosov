(() => {
  'use strict';

  const STAGE_SIZE = 720;

  const HEROES = {
    cat: {
      id: 'cat',
      name: 'Ах ты ж Киса',
      role: '',
      base: '/products/ng-2027/cat-ny.jpg',
      bottom: '/products/ng-2027/cat-bottom.jpg',
      top: '/products/ng-2027/cat-top.png',
      pivot: [0.522, 0.558],
      maxLift: 38,
      maxTiltDeg: 6.5,
      snow: false
    },
    antiosov: {
      id: 'antiosov',
      name: 'Поэт Антиосов',
      role: '',
      base: '/products/ng-2027/hero-ny.jpg',
      bottom: '/products/ng-2027/hero-bottom.jpg',
      top: '/products/ng-2027/hero-top.png',
      pivot: [0.562, 0.578],
      maxLift: 36,
      maxTiltDeg: 5.5,
      snow: true
    }
  };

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

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function buildStageEngine(canvas, initialHero) {
    const ctx = canvas.getContext('2d');
    canvas.width = STAGE_SIZE;
    canvas.height = STAGE_SIZE;

    const assets = {
      cat: { base: null, bottom: null, top: null },
      antiosov: { base: null, bottom: null, top: null }
    };

    // Загружаем слои обоих героев заранее
    Object.values(HEROES).forEach((h) => {
      loadImage(h.base).then((img) => { assets[h.id].base = img; });
      loadImage(h.bottom).then((img) => { assets[h.id].bottom = img; });
      loadImage(h.top).then((img) => { assets[h.id].top = img; });
    });

    let activeHero = HEROES[initialHero] ? initialHero : 'antiosov';
    let levelGetter = () => 0;
    let isPlayingGetter = () => false;

    // 4-ступенчатая канадская анимация в стиле Терренса и Филлипа (South Park)
    let targetState = 0; // 0 = закрыт, 1 = чуть приоткрыт, 2 = средний, 3 = широко открыт
    let animLift = 0;
    let animTilt = 0;
    let tiltSign = 1;
    let lastSwitch = 0;
    let smoothedLevel = 0;

    const flakes = Array.from({ length: 24 }, (_, i) => ({
      x: ((i * 73) % STAGE_SIZE),
      y: ((i * 137) % STAGE_SIZE),
      r: 1.2 + (i % 4) * 0.6,
      vy: 14 + (i % 5) * 6,
      vx: -4 + (i % 3) * 4,
      phase: i * 0.9,
      alpha: 0.2 + (i % 4) * 0.09
    }));

    let lastTs = performance.now();

    function render(now) {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const heroCfg = HEROES[activeHero] || HEROES.antiosov;
      const imgs = assets[heroCfg.id];
      const playing = isPlayingGetter();
      const raw = playing ? levelGetter() : 0;
      smoothedLevel = smoothedLevel * 0.45 + raw * 0.55;

      // Квантуем громкость в 4 резких положения «Терренса и Филлипа» (~14 fps смены)
      if (!playing) {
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
      const targetLift = stateFrac * heroCfg.maxLift;
      const targetTilt = (stateFrac * heroCfg.maxTiltDeg * tiltSign * Math.PI) / 180;

      // Резкая мультяшная пружинка (как в South Park — почти мгновенно, без киселя)
      const k = 1 - Math.exp(-32 * dt);
      animLift += (targetLift - animLift) * k;
      animTilt += (targetTilt - animTilt) * k;

      ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);

      if (animLift < 1.0 || !imgs.bottom || !imgs.top) {
        if (imgs.base) {
          ctx.drawImage(imgs.base, 0, 0, STAGE_SIZE, STAGE_SIZE);
        } else {
          ctx.fillStyle = heroCfg.id === 'cat' ? '#d9c553' : '#4e635d';
          ctx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);
        }
      } else {
        // 1. Чистый фон + нижняя половина (через зазор видно реальный фон, как у Терренса и Филлипа!)
        ctx.drawImage(imgs.bottom, 0, 0, STAGE_SIZE, STAGE_SIZE);

        // 2. Откинутая верхняя половина головы целиком
        const px = heroCfg.pivot[0] * STAGE_SIZE;
        const py = heroCfg.pivot[1] * STAGE_SIZE;
        ctx.save();
        ctx.translate(px, py - animLift);
        ctx.rotate(animTilt);
        ctx.translate(-px, -py);
        ctx.drawImage(imgs.top, 0, 0, STAGE_SIZE, STAGE_SIZE);
        ctx.restore();
      }

      // Лёгкий снег только на зимнем портрете Антиосова
      if (heroCfg.snow) {
        ctx.save();
        for (const f of flakes) {
          f.y += f.vy * dt;
          f.x += (f.vx + Math.sin(now * 0.001 + f.phase) * 8) * dt;
          if (f.y > STAGE_SIZE + 6) {
            f.y = -6;
            f.x = (f.x + 193) % STAGE_SIZE;
          }
          if (f.x < -6) f.x = STAGE_SIZE + 6;
          if (f.x > STAGE_SIZE + 6) f.x = -6;
          ctx.fillStyle = `rgba(255,255,255,${f.alpha})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      requestAnimationFrame(render);
    }

    requestAnimationFrame(render);

    return {
      setHero(id) {
        if (HEROES[id]) {
          activeHero = id;
          targetState = 0;
          animLift = 0;
          animTilt = 0;
        }
      },
      setLevelGetter(fn) {
        levelGetter = typeof fn === 'function' ? fn : () => 0;
      },
      setPlayingGetter(fn) {
        isPlayingGetter = typeof fn === 'function' ? fn : () => false;
      }
    };
  }

  function pickRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const list = [
      'video/mp4;codecs=avc1,mp4a',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (const m of list) {
      if (MediaRecorder.isTypeSupported(m)) return m;
    }
    return '';
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  window.initNgPage = function initNgPage(options) {
    const mode = options && options.mode === 'predict' ? 'predict' : 'greet';
    const defaultHero = (options && options.defaultHero) || (mode === 'predict' ? 'cat' : 'antiosov');
    const apiBase = String(window.NG_API_BASE || '').replace(/\/+$/, '');
    const filePrefix = mode === 'predict' ? 'predskazalka-2027' : 'pozdravlyalka-2027';

    const stageBox = document.getElementById('ng-stage');
    const canvas = document.getElementById('ng-canvas');
    const playOverlay = document.getElementById('ng-play-overlay');
    const playOverlayBtn = document.getElementById('ng-play-btn');
    const loadingOverlay = document.getElementById('ng-loading');
    const loadingText = document.getElementById('ng-loading-text');
    const recBadge = document.getElementById('ng-rec-badge');

    const errorBox = document.getElementById('ng-error');
    const resultBox = document.getElementById('ng-result');
    const forEl = document.getElementById('ng-for');

    const downloadBtn = document.getElementById('ng-download');
    const copyBtn = document.getElementById('ng-copy');
    const tgLink = document.getElementById('ng-tg');
    const igBtn = document.getElementById('ng-ig');
    const vkLink = document.getElementById('ng-vk');
    const againBtn = document.getElementById('ng-again');
    const promoBox = document.getElementById('ng-promo');

    const form = document.getElementById('ng-form');
    const heroesBox = document.getElementById('ng-heroes');
    const nameInput = document.getElementById('ng-name');
    const textInput = document.getElementById('ng-text');
    const counterEl = document.getElementById('ng-counter');
    const chipsBox = document.getElementById('ng-chips');
    const submitBtn = document.getElementById('ng-submit');
    const toastEl = document.getElementById('ng-toast');

    let selectedHero = defaultHero;
    const stage = buildStageEngine(canvas, selectedHero);

    let audioCtx = null;
    let analyser = null;
    let timeData = null;
    let currentSource = null;
    let currentAudioBuffer = null;
    let currentRawAudio = null;
    let currentCard = null;
    let isPlaying = false;
    let isRecording = false;
    let startedAt = 0;
    let pausedAt = 0;
    let toastTimer = null;

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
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
        analyser.smoothingTimeConstant = 0.15;
        timeData = new Uint8Array(analyser.fftSize);
      }
      if (audioCtx.state === 'suspended') {
        return audioCtx.resume().catch(() => {});
      }
      return Promise.resolve();
    }

    stage.setPlayingGetter(() => isPlaying);
    stage.setLevelGetter(() => {
      if (!isPlaying || !analyser || !timeData) return 0;
      analyser.getByteTimeDomainData(timeData);
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) {
        const v = (timeData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      return Math.min(1, Math.max(0, (rms - 0.012) * 5.6));
    });

    function selectHero(id) {
      if (!HEROES[id]) return;
      selectedHero = id;
      stage.setHero(id);
      if (heroesBox) {
        heroesBox.querySelectorAll('.ng-hero-btn').forEach((btn) => {
          btn.classList.toggle('on', btn.dataset.hero === id);
        });
      }
    }

    if (heroesBox) {
      const order = mode === 'predict' ? ['cat', 'antiosov'] : ['antiosov', 'cat'];
      heroesBox.innerHTML = order.map((id) => {
        const h = HEROES[id];
        return `<button type="button" class="ng-hero-btn${id === selectedHero ? ' on' : ''}" data-hero="${h.id}">
          <img src="${h.base}" alt="${h.name}" />
          <span class="ng-hero-info">
            <span class="ng-hero-name">${h.name}</span>${h.role ? `<span class="ng-hero-role">${h.role}</span>` : ''}
          </span>
        </button>`;
      }).join('');
      heroesBox.querySelectorAll('.ng-hero-btn').forEach((btn) => {
        btn.addEventListener('click', () => selectHero(btn.dataset.hero));
      });
    }

    function updatePlayUI() {
      const canToggle = Boolean(currentAudioBuffer) && !isRecording;
      if (stageBox) stageBox.classList.toggle('is-clickable', canToggle);
      if (playOverlay) {
        playOverlay.hidden = !currentAudioBuffer || isPlaying || isRecording;
      }
      if (playOverlayBtn) {
        playOverlayBtn.textContent = pausedAt > 0.05 ? '▶ Продолжить' : '▶ Включить';
      }
    }

    function stopAudio(resetOffset = true) {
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
      if (resetOffset) pausedAt = 0;
      updatePlayUI();
    }

    function pauseAudio() {
      if (!isPlaying || !audioCtx || isRecording) return;
      const elapsed = audioCtx.currentTime - startedAt;
      pausedAt = Math.min(currentAudioBuffer ? currentAudioBuffer.duration : 0, Math.max(0, elapsed));
      stopAudio(false);
    }

    async function loadAudio(url) {
      stopAudio(true);
      currentAudioBuffer = null;
      currentRawAudio = null;
      updatePlayUI();

      const resp = await fetch(url);
      if (!resp.ok) throw new Error('Не удалось загрузить аудио');
      const arrBuf = await resp.arrayBuffer();
      currentRawAudio = arrBuf;

      await ensureAudioCtx();
      currentAudioBuffer = await audioCtx.decodeAudioData(arrBuf.slice(0));
      updatePlayUI();
    }

    async function playAudio(extraDest = null, onEndedCb = null, fromStart = false) {
      if (!currentAudioBuffer) return false;
      await ensureAudioCtx();
      if (audioCtx.state === 'suspended') {
        try { await audioCtx.resume(); } catch (_) {}
      }
      if (audioCtx.state === 'suspended') return false;

      const offset = fromStart ? 0 : pausedAt;
      stopAudio(false);

      const src = audioCtx.createBufferSource();
      src.buffer = currentAudioBuffer;
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
      if (extraDest) src.connect(extraDest);

      currentSource = src;
      isPlaying = true;
      startedAt = audioCtx.currentTime - offset;
      updatePlayUI();

      src.onended = () => {
        if (currentSource === src) {
          currentSource = null;
          isPlaying = false;
          pausedAt = 0;
          if (promoBox) promoBox.classList.add('is-highlight');
          updatePlayUI();
        }
        if (typeof onEndedCb === 'function') onEndedCb();
      };

      src.start(0, offset);
      return true;
    }

    function cardShareUrl() {
      if (currentCard && currentCard.shareUrl) return currentCard.shareUrl;
      return window.location.href;
    }

    function cardShareText() {
      if (mode === 'predict') {
        return currentCard && currentCard.name
          ? `Предсказание на 2027 для ${currentCard.name}`
          : 'Предсказание на 2027 год';
      }
      return currentCard && currentCard.name
        ? `Поздравление с 2027 для ${currentCard.name}`
        : 'Новогоднее поздравление 2027';
    }

    function renderCard(card, isViewer) {
      currentCard = card;
      if (card.hero && HEROES[card.hero]) {
        selectHero(card.hero);
      }
      if (resultBox) resultBox.hidden = false;
      if (form) form.hidden = true;

      if (forEl) {
        if (card.name) {
          forEl.textContent = `Для ${card.name}`;
          forEl.hidden = false;
        } else {
          forEl.hidden = true;
        }
      }

      const share = cardShareUrl();
      const shareText = cardShareText();

      if (tgLink) {
        tgLink.href = `https://t.me/share/url?url=${encodeURIComponent(share)}&text=${encodeURIComponent(shareText)}`;
      }
      if (vkLink) {
        vkLink.href = `https://vk.com/share.php?url=${encodeURIComponent(share)}&title=${encodeURIComponent(shareText)}`;
      }
      if (againBtn) {
        againBtn.textContent = isViewer
          ? (mode === 'predict' ? 'Получить своё предсказание' : 'Сделать своё поздравление')
          : (mode === 'predict' ? 'Ещё одно предсказание' : 'Сделать ещё одно');
      }
    }

    async function handleCopyLink(customToast) {
      const url = cardShareUrl();
      try {
        await navigator.clipboard.writeText(url);
        showToast(customToast || 'Ссылка скопирована');
      } catch (_) {
        const tmp = document.createElement('input');
        tmp.value = url;
        document.body.appendChild(tmp);
        tmp.select();
        try {
          document.execCommand('copy');
          showToast(customToast || 'Ссылка скопирована');
        } catch (__) {
          showToast('Скопируйте ссылку из адресной строки');
        }
        tmp.remove();
      }
    }

    async function handleInstagramShare() {
      const url = cardShareUrl();
      const text = cardShareText();
      if (navigator.share) {
        try {
          await navigator.share({ title: text, text, url });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      await handleCopyLink('Ссылка скопирована — вставьте в Stories или Direct');
    }

    async function handleDownloadVideo() {
      if (!currentAudioBuffer || isRecording) return;
      showError('');

      const mime = pickRecorderMime();
      if (!mime || typeof canvas.captureStream !== 'function') {
        if (currentRawAudio) {
          triggerDownload(new Blob([currentRawAudio], { type: 'audio/mpeg' }), `${filePrefix}.mp3`);
          showToast('Ваш браузер не поддерживает запись видео — скачали аудио MP3');
        } else {
          showError('Запись видео не поддерживается этим браузером.');
        }
        return;
      }

      isRecording = true;
      if (recBadge) recBadge.hidden = false;
      if (downloadBtn) {
        downloadBtn.disabled = true;
        downloadBtn.textContent = 'Записываю…';
      }
      updatePlayUI();

      try {
        await ensureAudioCtx();
        const canvasStream = canvas.captureStream(30);
        const audioDest = audioCtx.createMediaStreamDestination();
        const combined = new MediaStream([
          ...canvasStream.getVideoTracks(),
          ...audioDest.stream.getAudioTracks()
        ]);

        const chunks = [];
        const recorder = new MediaRecorder(combined, { mimeType: mime, videoBitsPerSecond: 2500000 });
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        const stopped = new Promise((resolve) => {
          recorder.onstop = resolve;
        });

        recorder.start(200);

        await new Promise((resolve) => {
          playAudio(audioDest, () => setTimeout(resolve, 260), true);
        });

        if (recorder.state !== 'inactive') recorder.stop();
        await stopped;

        canvasStream.getTracks().forEach((tr) => tr.stop());
        const outType = (recorder.mimeType || mime || 'video/webm').split(';')[0];
        const ext = outType.includes('mp4') ? 'mp4' : 'webm';
        triggerDownload(new Blob(chunks, { type: outType }), `${filePrefix}.${ext}`);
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

    async function createCard(payload) {
      showError('');
      stopAudio(true);
      if (promoBox) promoBox.classList.remove('is-highlight');
      if (submitBtn) submitBtn.disabled = true;
      setLoading(true, selectedHero === 'cat' ? 'Кот набирает воздух…' : 'Озвучиваю…');

      await ensureAudioCtx();

      try {
        const resp = await fetch(`${apiBase}/api/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.message || data.error || `Ошибка сервера (${resp.status})`);

        const audioUrl = data.audioUrl || data.audio_url;
        if (!data.id || !audioUrl) throw new Error('Сервер вернул неполный ответ');

        window.history.replaceState({}, '', `${window.location.pathname}?id=${encodeURIComponent(data.id)}`);

        renderCard(data, false);
        setLoading(true, 'Загружаю голос…');
        await loadAudio(audioUrl);
        setLoading(false);

        const started = await playAudio(null, null, true);
        if (!started) updatePlayUI();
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
        if (!resp.ok) throw new Error(data.error || 'Открытка не найдена');
        const audioUrl = data.audioUrl || data.audio_url;
        if (!audioUrl) throw new Error('У открытки нет аудио');

        renderCard(data, true);
        await loadAudio(audioUrl);
        setLoading(false);
        updatePlayUI();
      } catch (err) {
        setLoading(false);
        showError(err && err.message ? err.message : 'Не удалось загрузить открытку');
        if (form) form.hidden = false;
      }
    }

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

    if (stageBox) {
      stageBox.addEventListener('click', (e) => {
        if (isRecording || !currentAudioBuffer) return;
        if (e.target && e.target.closest && e.target.closest('#ng-play-btn')) return;
        if (isPlaying) pauseAudio();
        else playAudio();
      });
    }

    if (playOverlayBtn) {
      playOverlayBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playAudio();
      });
    }

    if (downloadBtn) downloadBtn.addEventListener('click', handleDownloadVideo);
    if (copyBtn) copyBtn.addEventListener('click', () => handleCopyLink());
    if (igBtn) igBtn.addEventListener('click', handleInstagramShare);

    if (againBtn) {
      againBtn.addEventListener('click', () => {
        stopAudio(true);
        currentCard = null;
        currentAudioBuffer = null;
        currentRawAudio = null;
        if (resultBox) resultBox.hidden = true;
        if (form) form.hidden = false;
        if (promoBox) promoBox.classList.remove('is-highlight');
        window.history.replaceState({}, '', window.location.pathname);
        updatePlayUI();
        if (mode === 'greet' && textInput) textInput.focus();
      });
    }

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = nameInput ? nameInput.value.trim().slice(0, 40) : '';
        if (mode === 'greet') {
          const text = textInput ? textInput.value.trim() : '';
          if (text.length < 2) {
            showError('Напишите хотя бы пару слов для поздравления.');
            if (textInput) textInput.focus();
            return;
          }
          createCard({ mode: 'greet', hero: selectedHero, name, text });
        } else {
          createCard({ mode: 'predict', hero: selectedHero, name });
        }
      });
    }

    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (id) {
      loadExistingCard(id);
    } else {
      updatePlayUI();
    }
  };
})();
