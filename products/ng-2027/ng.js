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
      animStyle: 'catMouth',
      pivot: [0.522, 0.558],
      maxLift: 14,
      maxTiltDeg: 0,
      bubbleAnchor: [0.50, 0.14],
      bubbleTailTo: [0.52, 0.36],
      snow: false
    },
    antiosov: {
      id: 'antiosov',
      name: 'Поэт Антиосов',
      role: '',
      base: '/products/ng-2027/hero-ny.jpg',
      bottom: '/products/ng-2027/hero-bottom.jpg',
      top: '/products/ng-2027/hero-top.png',
      animStyle: 'terrance',
      pivot: [0.562, 0.578],
      maxLift: 36,
      maxTiltDeg: 5.5,
      bubbleAnchor: [0.34, 0.12],
      bubbleTailTo: [0.46, 0.34],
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
    let blankStage = false;
    let levelGetter = () => 0;
    let isPlayingGetter = () => false;
    let progressGetter = () => -1; // 0..1 во время речи, -1 когда не играет
    let phrases = []; // [{ text, start, end }]

    function splitIntoPhrases(rawText) {
      const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
      if (!clean) return [];
      // 1. Сначала режем по концам предложений (. ! ? …) и длинному тире
      const rawParts = clean
        .split(/(?<=[.!?…])\s+|\s+[—–]\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      // 2. Слишком длинные части (> 46 символов) аккуратно делим по запятой или пополам по словам
      const out = [];
      for (const part of rawParts) {
        if (part.length <= 46) {
          out.push(part);
          continue;
        }
        const sub = part.split(/(?<=,)\s+/);
        let buf = '';
        for (const piece of sub) {
          if (buf && (buf + ' ' + piece).length > 46) {
            out.push(buf);
            buf = piece;
          } else {
            buf = buf ? buf + ' ' + piece : piece;
          }
        }
        if (buf) {
          if (buf.length > 52) {
            const words = buf.split(' ');
            const mid = Math.ceil(words.length / 2);
            out.push(words.slice(0, mid).join(' '));
            out.push(words.slice(mid).join(' '));
          } else {
            out.push(buf);
          }
        }
      }
      // 3. Раскладываем тайминги пропорционально длине фраз (с маленьким весом на паузы после !?.)
      const weights = out.map((t) => Math.max(8, t.length + (/[.!?…]$/.test(t) ? 7 : 2)));
      const total = weights.reduce((a, b) => a + b, 0) || 1;
      let acc = 0;
      return out.map((text, idx) => {
        const start = acc / total;
        acc += weights[idx];
        const end = acc / total;
        return { text, start, end };
      });
    }

    function wrapLines(ctx, text, maxW) {
      const words = text.split(' ');
      const lines = [];
      let line = '';
      for (const w of words) {
        const test = line ? `${line} ${w}` : w;
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = w;
        } else {
          line = test;
        }
      }
      if (line) lines.push(line);
      return lines;
    }

    function drawSpeechBubble(ctx, text, heroCfg, ageMs) {
      if (!text) return;
      const pop = Math.min(1, Math.max(0.75, 0.78 + (ageMs / 130) * 0.22));

      ctx.save();
      ctx.font = '600 22px Inter, system-ui, -apple-system, sans-serif';
      const maxTextW = 360;
      const lines = wrapLines(ctx, text, maxTextW);
      const lineH = 29;
      let textW = 0;
      for (const l of lines) textW = Math.max(textW, ctx.measureText(l).width);

      const padX = 22;
      const padY = 15;
      const bw = Math.min(STAGE_SIZE - 48, Math.max(150, textW + padX * 2));
      const bh = lines.length * lineH + padY * 2;
      const r = 18;

      const anchorX = heroCfg.bubbleAnchor[0] * STAGE_SIZE;
      const anchorY = heroCfg.bubbleAnchor[1] * STAGE_SIZE;
      const bx = Math.max(24, Math.min(STAGE_SIZE - bw - 24, anchorX - bw * 0.5));
      const by = Math.max(20, anchorY);

      const cx = bx + bw * 0.5;
      const cy = by + bh * 0.5;
      ctx.translate(cx, cy);
      ctx.scale(pop, pop);
      ctx.translate(-cx, -cy);

      const tailX = heroCfg.bubbleTailTo[0] * STAGE_SIZE;
      const tailY = Math.max(by + bh + 16, heroCfg.bubbleTailTo[1] * STAGE_SIZE);
      const baseLeft = Math.max(bx + r + 10, Math.min(bx + bw - r - 34, tailX - 18));
      const baseRight = baseLeft + 24;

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

    let lastPhraseIdx = -1;
    let phraseShownAt = 0;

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

      if (blankStage) {
        ctx.fillStyle = '#222222';
        ctx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);
        requestAnimationFrame(render);
        return;
      }

      function drawCatCartoonMouth(dropPx) {
        const S = STAGE_SIZE;
        const leftX = 0.520 * S;
        const rightX = 0.576 * S;
        const topY = 0.544 * S;
        const botY = 0.558 * S + dropPx;

        ctx.save();
        // 1. Закрываем исходную область нижних зубов и дуги точным серым цветом шерсти
        ctx.fillStyle = '#6b7477';
        ctx.fillRect(0.505 * S, 0.540 * S, 0.090 * S, 0.044 * S);

        // 2. Перерисовываем короткую палочку от носика к верхней губе
        ctx.strokeStyle = '#0e0e0e';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0.545 * S, 0.533 * S);
        ctx.lineTo(0.545 * S, topY + 2);
        ctx.stroke();

        // 3. Мультяшная открытая пасть в толстом чёрном контуре
        const mw = rightX - leftX;
        const mh = (botY + 3) - topY;
        const r = Math.min(11, mh * 0.45);
        ctx.beginPath();
        ctx.moveTo(leftX + r, topY);
        ctx.lineTo(rightX - r, topY);
        ctx.quadraticCurveTo(rightX, topY, rightX, topY + r);
        ctx.lineTo(rightX, topY + mh - r);
        ctx.quadraticCurveTo(rightX, topY + mh, rightX - r, topY + mh);
        ctx.lineTo(leftX + r, topY + mh);
        ctx.quadraticCurveTo(leftX, topY + mh, leftX, topY + mh - r);
        ctx.lineTo(leftX, topY + r);
        ctx.quadraticCurveTo(leftX, topY, leftX + r, topY);
        ctx.closePath();
        ctx.fillStyle = '#301216';
        ctx.fill();

        // 4. Розовый мультяшный язычок при открывании
        if (dropPx >= 5) {
          ctx.save();
          ctx.clip();
          ctx.beginPath();
          ctx.ellipse((leftX + rightX) * 0.5, botY + 2, mw * 0.34, Math.min(8, dropPx * 0.55), 0, Math.PI, Math.PI * 2);
          ctx.fillStyle = '#d66c72';
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#0e0e0e';
          ctx.stroke();
          ctx.restore();
        }

        // Обводка пасти поверх язычка
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0e0e0e';
        ctx.stroke();

        // 5. Нижние белые клыки + 3 мелких зубика, опускающиеся вместе с челюстью
        const ty = botY + 1;
        ctx.fillStyle = '#f8f8f5';
        ctx.strokeStyle = '#0e0e0e';
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';

        // Левый клык
        ctx.beginPath();
        ctx.moveTo(leftX + 4, ty);
        ctx.lineTo(leftX + 8.5, ty - 10.5);
        ctx.lineTo(leftX + 14, ty);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Правый клык
        ctx.beginPath();
        ctx.moveTo(rightX - 14, ty);
        ctx.lineTo(rightX - 8.5, ty - 10.5);
        ctx.lineTo(rightX - 4, ty);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 3 мелких нижних зуба
        for (const tx of [leftX + 16, leftX + 22, leftX + 28]) {
          ctx.fillRect(tx, ty - 5, 4.2, 5);
          ctx.strokeRect(tx, ty - 5, 4.2, 5);
        }

        // 6. Фирменная хмурая чёрная дуга нижней губы под зубами
        ctx.beginPath();
        ctx.strokeStyle = '#0e0e0e';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.moveTo(0.509 * S, botY + 13);
        ctx.quadraticCurveTo(0.548 * S, botY - 4, 0.589 * S, botY + 11);
        ctx.stroke();
        ctx.restore();
      }

      if (heroCfg.animStyle === 'catMouth') {
        if (imgs.base) {
          ctx.drawImage(imgs.base, 0, 0, STAGE_SIZE, STAGE_SIZE);
          if (animLift >= 1.2) {
            drawCatCartoonMouth(animLift);
          }
        } else {
          ctx.fillStyle = '#d9c553';
          ctx.fillRect(0, 0, STAGE_SIZE, STAGE_SIZE);
        }
      } else if (animLift < 1.0 || !imgs.bottom || !imgs.top) {
        if (imgs.base) {
          ctx.drawImage(imgs.base, 0, 0, STAGE_SIZE, STAGE_SIZE);
        } else {
          ctx.fillStyle = '#4e635d';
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

      // Комиксный бабл по фразам во время речи (и на паузе)
      const prog = progressGetter();
      if (prog >= 0 && phrases.length > 0) {
        let idx = phrases.findIndex((p) => prog >= p.start && prog <= p.end);
        if (idx === -1) idx = prog >= 1 ? phrases.length - 1 : 0;
        if (idx !== lastPhraseIdx) {
          lastPhraseIdx = idx;
          phraseShownAt = now;
        }
        drawSpeechBubble(ctx, phrases[idx].text, heroCfg, now - phraseShownAt);
      } else {
        lastPhraseIdx = -1;
      }

      requestAnimationFrame(render);
    }

    requestAnimationFrame(render);

    return {
      setBlank(on) {
        blankStage = Boolean(on);
      },
      setHero(id) {
        if (HEROES[id]) {
          activeHero = id;
          targetState = 0;
          animLift = 0;
          animTilt = 0;
        }
      },
      setText(text) {
        phrases = splitIntoPhrases(text);
        lastPhraseIdx = -1;
      },
      setProgressGetter(fn) {
        progressGetter = typeof fn === 'function' ? fn : () => -1;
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

    const titleEl = document.getElementById('ng-title');
    const subEl = document.getElementById('ng-sub');
    const defaultTitle = titleEl ? titleEl.textContent : '';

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
    const creatorActions = document.getElementById('ng-creator-actions');
    const viewerActions = document.getElementById('ng-viewer-actions');

    const downloadBtn = document.getElementById('ng-download');
    const downloadSmBtn = document.getElementById('ng-download-sm');
    const copyBtn = document.getElementById('ng-copy');
    const tgLink = document.getElementById('ng-tg');
    const igBtn = document.getElementById('ng-ig');
    const vkLink = document.getElementById('ng-vk');
    const againBtn = document.getElementById('ng-again');
    const viewerMakeOwnBtn = document.getElementById('ng-viewer-own');
    const promoBox = document.getElementById('ng-promo');

    const form = document.getElementById('ng-form');
    const heroesBox = document.getElementById('ng-heroes');
    const nameInput = document.getElementById('ng-name');
    const textInput = document.getElementById('ng-text');
    const counterEl = document.getElementById('ng-counter');
    const chipsBox = document.getElementById('ng-chips');
    const submitBtn = document.getElementById('ng-submit');
    const toastEl = document.getElementById('ng-toast');

    const initParams = new URLSearchParams(window.location.search);
    const initId = initParams.get('id');
    const initHeroParam = initParams.get('h');
    let selectedHero = (initHeroParam && HEROES[initHeroParam]) ? initHeroParam : defaultHero;
    const stage = buildStageEngine(canvas, selectedHero);
    if (initId && !HEROES[initHeroParam]) {
      stage.setBlank(true);
    }
    if (initId) {
      if (titleEl) titleEl.textContent = 'Вам открытка';
      if (subEl) subEl.hidden = true;
    }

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

    function ensureAudioCtx(allowResume = false) {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 1024;
        analyser.smoothingTimeConstant = 0.15;
        timeData = new Uint8Array(analyser.fftSize);
      }
      if (allowResume && audioCtx.state === 'suspended') {
        return Promise.race([
          audioCtx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 350))
        ]);
      }
      return Promise.resolve();
    }

    stage.setPlayingGetter(() => isPlaying);
    stage.setProgressGetter(() => {
      if (!currentAudioBuffer || !currentAudioBuffer.duration) return -1;
      if (isPlaying && audioCtx) {
        const elapsed = Math.max(0, audioCtx.currentTime - startedAt);
        return Math.min(1, elapsed / currentAudioBuffer.duration);
      }
      if (pausedAt > 0.05) {
        return Math.min(1, pausedAt / currentAudioBuffer.duration);
      }
      return -1;
    });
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
      const hasAudio = Boolean(currentAudioBuffer || currentRawAudio);
      const canToggle = hasAudio && !isRecording;
      if (stageBox) stageBox.classList.toggle('is-clickable', canToggle);
      if (playOverlay) {
        playOverlay.hidden = !hasAudio || isPlaying || isRecording;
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

      ensureAudioCtx(false);
      try {
        currentAudioBuffer = await audioCtx.decodeAudioData(arrBuf.slice(0));
      } catch (_) {
        currentAudioBuffer = null;
      }
      updatePlayUI();
    }

    async function playAudio(extraDest = null, onEndedCb = null, fromStart = false) {
      if (!currentAudioBuffer && !currentRawAudio) return false;
      await ensureAudioCtx(true);
      if (!currentAudioBuffer && currentRawAudio) {
        currentAudioBuffer = await audioCtx.decodeAudioData(currentRawAudio.slice(0));
      }
      if (!currentAudioBuffer) return false;
      if (audioCtx.state === 'suspended') {
        try { await Promise.race([audioCtx.resume(), new Promise((r) => setTimeout(r, 350))]); } catch (_) {}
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
      stage.setBlank(false);
      stage.setText(card.text || '');
      if (card.hero && HEROES[card.hero]) {
        selectHero(card.hero);
      }
      if (resultBox) resultBox.hidden = false;
      if (form) form.hidden = true;

      if (isViewer) {
        if (titleEl) {
          titleEl.textContent = card.name ? `${card.name}, вам открытка` : 'Вам открытка';
        }
        if (subEl) subEl.hidden = true;
        if (forEl) forEl.hidden = true;
        if (creatorActions) creatorActions.hidden = true;
        if (viewerActions) viewerActions.hidden = false;
      } else {
        if (titleEl) titleEl.textContent = defaultTitle;
        if (subEl) subEl.hidden = false;
        if (creatorActions) creatorActions.hidden = false;
        if (viewerActions) viewerActions.hidden = true;
        if (forEl) {
          if (card.name) {
            forEl.textContent = `Для ${card.name}`;
            forEl.hidden = false;
          } else {
            forEl.hidden = true;
          }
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
        againBtn.textContent = mode === 'predict' ? 'Ещё одно предсказание' : 'Сделать ещё одно';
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
      [downloadBtn, downloadSmBtn].forEach((b) => {
        if (b) { b.disabled = true; b.textContent = 'Записываю…'; }
      });
      updatePlayUI();

      try {
        await ensureAudioCtx(true);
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
        [downloadBtn, downloadSmBtn].forEach((b) => {
          if (b) { b.disabled = false; b.textContent = 'Скачать видео'; }
        });
        updatePlayUI();
      }
    }

    async function createCard(payload) {
      showError('');
      stopAudio(true);
      if (promoBox) promoBox.classList.remove('is-highlight');
      if (submitBtn) submitBtn.disabled = true;
      setLoading(true, selectedHero === 'cat' ? 'Кот набирает воздух…' : 'Озвучиваю…');

      await ensureAudioCtx(true);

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
        stage.setBlank(false);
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
        stage.setBlank(false);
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
        if (isRecording || (!currentAudioBuffer && !currentRawAudio)) return;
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
    if (downloadSmBtn) downloadSmBtn.addEventListener('click', handleDownloadVideo);
    if (copyBtn) copyBtn.addEventListener('click', () => handleCopyLink());
    if (igBtn) igBtn.addEventListener('click', handleInstagramShare);

    function resetToCreator() {
      stopAudio(true);
      stage.setText('');
      currentCard = null;
      currentAudioBuffer = null;
      currentRawAudio = null;
      if (titleEl) titleEl.textContent = defaultTitle;
      if (subEl) subEl.hidden = false;
      if (resultBox) resultBox.hidden = true;
      if (form) form.hidden = false;
      if (promoBox) promoBox.classList.remove('is-highlight');
      window.history.replaceState({}, '', window.location.pathname);
      updatePlayUI();
      if (mode === 'greet' && textInput) textInput.focus();
    }

    if (againBtn) againBtn.addEventListener('click', resetToCreator);
    if (viewerMakeOwnBtn) {
      viewerMakeOwnBtn.addEventListener('click', (e) => {
        e.preventDefault();
        resetToCreator();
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

    if (initId) {
      loadExistingCard(initId);
    } else {
      updatePlayUI();
    }

    // Счётчик нажатий на кнопку «Хочу так же со своим фото»
    document.querySelectorAll('[data-ng-cta="custom_photo"]').forEach((el) => {
      el.addEventListener('click', () => {
        const apiBase = String(window.NG_API_BASE || '').replace(/\/$/, '');
        if (!apiBase) return;
        const payload = JSON.stringify({ type: 'cta_click', target: 'custom_photo', mode });
        const url = `${apiBase}/api/event`;
        try {
          if (navigator.sendBeacon) {
            const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
            navigator.sendBeacon(url, blob);
          } else {
            fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: payload, keepalive: true }).catch(() => {});
          }
        } catch {}
      });
    });
  };
})();
