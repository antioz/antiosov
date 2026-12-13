(() => {
  'use strict';

  const STAGE_SIZE = 720;

  const HEROES = {
    antiosov: {
      base: '/products/ng-2027/hero-ny.jpg',
      bottom: '/products/ng-2027/hero-bottom.jpg',
      top: '/products/ng-2027/hero-top.png',
      audio: '/products/ng-2027/promo-antiosov.mp3',
      animStyle: 'terrance',
      pivot: [0.562, 0.578],
      maxLift: 36,
      maxTiltDeg: 5.5,
      snow: true
    },
    cat: {
      base: '/products/ng-2027/cat-ny.jpg',
      audio: '/products/ng-2027/promo-kisa.mp3',
      animStyle: 'catMouth',
      pivot: [0.522, 0.558],
      maxLift: 14,
      maxTiltDeg: 0,
      snow: false
    }
  };

  window.initPromoPage = function initPromoPage(heroId) {
    const hero = HEROES[heroId] || HEROES.antiosov;
    const canvas = document.getElementById('ng-canvas');
    const stageBox = document.getElementById('ng-stage');
    const playOverlay = document.getElementById('ng-play-overlay');
    const playBtn = document.getElementById('ng-play-btn');
    const ctx = canvas.getContext('2d');
    canvas.width = STAGE_SIZE;
    canvas.height = STAGE_SIZE;

    let imgBase = null, imgBottom = null, imgTop = null;
    const loadImg = (src) => new Promise((r) => {
      if (!src) return r(null);
      const i = new Image();
      i.onload = () => r(i);
      i.onerror = () => r(null);
      i.src = src;
    });
    loadImg(hero.base).then((i) => { imgBase = i; });
    loadImg(hero.bottom).then((i) => { imgBottom = i; });
    loadImg(hero.top).then((i) => { imgTop = i; });

    const flakes = Array.from({ length: 24 }, (_, i) => ({
      x: (i * 73) % STAGE_SIZE,
      y: (i * 137) % STAGE_SIZE,
      r: 1.2 + (i % 4) * 0.6,
      vy: 14 + (i % 5) * 6,
      vx: -4 + (i % 3) * 4,
      phase: i * 0.9,
      alpha: 0.2 + (i % 4) * 0.09
    }));

    let audioCtx = null;
    let audioEl = null;
    let audioBlobUrl = null;
    let audioEnvelope = null;
    let isPlaying = false;

    // 4-ступенчатая канадская анимация Терренса и Филлипа (1-в-1 из ng.js)
    let targetState = 0;
    let animLift = 0;
    let animTilt = 0;
    let tiltSign = 1;
    let lastSwitch = 0;
    let smoothedLevel = 0;
    let lastTs = performance.now();

    function getLevel() {
      if (!isPlaying || !audioEl) return 0;
      if (audioEnvelope && audioEnvelope.length) {
        const idx = Math.floor(audioEl.currentTime * 60);
        if (idx >= 0 && idx < audioEnvelope.length) return audioEnvelope[idx];
      }
      return Math.abs(Math.sin(audioEl.currentTime * 15)) * 0.6;
    }

    function drawCatCartoonMouth(dropPx) {
      const S = STAGE_SIZE;
      const leftX = 0.520 * S;
      const rightX = 0.576 * S;
      const topY = 0.544 * S;
      const botY = 0.558 * S + dropPx;

      ctx.save();
      ctx.fillStyle = '#6b7477';
      ctx.fillRect(0.505 * S, 0.540 * S, 0.090 * S, 0.044 * S);

      ctx.strokeStyle = '#0e0e0e';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.545 * S, 0.533 * S);
      ctx.lineTo(0.545 * S, topY + 2);
      ctx.stroke();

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

      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0e0e0e';
      ctx.stroke();

      const ty = botY + 1;
      ctx.fillStyle = '#f8f8f5';
      ctx.strokeStyle = '#0e0e0e';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(leftX + 4, ty);
      ctx.lineTo(leftX + 8.5, ty - 10.5);
      ctx.lineTo(leftX + 14, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(rightX - 14, ty);
      ctx.lineTo(rightX - 8.5, ty - 10.5);
      ctx.lineTo(rightX - 4, ty);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      for (const tx of [leftX + 16, leftX + 22, leftX + 28]) {
        ctx.fillRect(tx, ty - 5, 4.2, 5);
        ctx.strokeRect(tx, ty - 5, 4.2, 5);
      }

      ctx.beginPath();
      ctx.strokeStyle = '#0e0e0e';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.moveTo(0.509 * S, botY + 13);
      ctx.quadraticCurveTo(0.548 * S, botY - 4, 0.589 * S, botY + 11);
      ctx.stroke();
      ctx.restore();
    }

    function render(now) {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const raw = getLevel();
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
      const targetLift = stateFrac * hero.maxLift;
      const targetTilt = (stateFrac * hero.maxTiltDeg * tiltSign * Math.PI) / 180;

      const k = 1 - Math.exp(-32 * dt);
      animLift += (targetLift - animLift) * k;
      animTilt += (targetTilt - animTilt) * k;

      ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);

      if (hero.animStyle === 'catMouth') {
        if (imgBase) {
          ctx.drawImage(imgBase, 0, 0, STAGE_SIZE, STAGE_SIZE);
          if (animLift >= 1.2) drawCatCartoonMouth(animLift);
        }
      } else if (animLift < 1.0 || !imgBottom || !imgTop) {
        if (imgBase) ctx.drawImage(imgBase, 0, 0, STAGE_SIZE, STAGE_SIZE);
      } else {
        ctx.drawImage(imgBottom, 0, 0, STAGE_SIZE, STAGE_SIZE);
        const px = hero.pivot[0] * STAGE_SIZE;
        const py = hero.pivot[1] * STAGE_SIZE;
        ctx.save();
        ctx.translate(px, py - animLift);
        ctx.rotate(animTilt);
        ctx.translate(-px, -py);
        ctx.drawImage(imgTop, 0, 0, STAGE_SIZE, STAGE_SIZE);
        ctx.restore();
      }

      if (hero.snow) {
        ctx.save();
        for (const f of flakes) {
          f.y += f.vy * dt;
          f.x += (f.vx + Math.sin(now * 0.0012 + f.phase) * 5) * dt;
          if (f.y > STAGE_SIZE + 8) { f.y = -8; f.x = (f.x + 173) % STAGE_SIZE; }
          if (f.x < -8) f.x = STAGE_SIZE + 8;
          if (f.x > STAGE_SIZE + 8) f.x = -8;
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

    let loadPromise = null;
    function ensureLoaded() {
      if (loadPromise) return loadPromise;
      loadPromise = (async () => {
        const res = await fetch(hero.audio);
        const arr = await res.arrayBuffer();
        audioBlobUrl = URL.createObjectURL(new Blob([arr], { type: 'audio/mpeg' }));
        const el = new Audio(audioBlobUrl);
        el.playsInline = true;
        el.preload = 'auto';
        el.onended = () => {
          isPlaying = false;
          playOverlay.hidden = false;
        };
        audioEl = el;
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!audioCtx && AC) audioCtx = new AC();
          if (audioCtx) {
            const buf = await audioCtx.decodeAudioData(arr.slice(0));
            audioEnvelope = buildEnvelope(buf);
          }
        } catch {}
        return el;
      })();
      return loadPromise;
    }

    // Предзагружаем аудио в фоне, чтобы при клике на iPhone играло синхронно в жесте
    ensureLoaded().catch(() => {});

    function stop() {
      if (audioEl) { try { audioEl.pause(); audioEl.currentTime = 0; } catch {} }
      isPlaying = false;
      playOverlay.hidden = false;
    }

    async function play() {
      stop();
      const el = await ensureLoaded();
      el.currentTime = 0;
      isPlaying = true;
      playOverlay.hidden = true;
      try {
        await el.play();
      } catch {
        isPlaying = false;
        playOverlay.hidden = false;
      }
    }

    playBtn.addEventListener('click', (e) => { e.stopPropagation(); play(); });
    stageBox.addEventListener('click', () => {
      if (isPlaying) stop(); else play();
    });
  };
})();
