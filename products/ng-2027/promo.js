(() => {
  'use strict';

  const STAGE_SIZE = 720;
  const PROMO_TEXT = 'Эй! Теперь ты можешь сделать такую открытку со своей фотографией и своим текстом, взять да порадовать друзей и близких.';

  const HEROES = {
    antiosov: {
      base: '/products/ng-2027/hero-ny.jpg',
      bottom: '/products/ng-2027/hero-bottom.jpg',
      top: '/products/ng-2027/hero-top.png',
      audio: '/products/ng-2027/promo-antiosov.mp3',
      pivot: [0.562, 0.578],
      maxLift: 36,
      maxTiltDeg: 5.5,
      snow: true
    },
    cat: {
      base: '/products/ng-2027/cat-ny.jpg',
      bottom: '/products/ng-2027/cat-bottom.jpg',
      top: '/products/ng-2027/cat-top.png',
      audio: '/products/ng-2027/promo-kisa.mp3',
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
      const i = new Image();
      i.onload = () => r(i);
      i.onerror = () => r(null);
      i.src = src;
    });
    loadImg(hero.base).then((i) => { imgBase = i; });
    loadImg(hero.bottom).then((i) => { imgBottom = i; });
    loadImg(hero.top).then((i) => { imgTop = i; });

    const snowflakes = Array.from({ length: 42 }, () => ({
      x: Math.random() * STAGE_SIZE,
      y: Math.random() * STAGE_SIZE,
      r: 1.4 + Math.random() * 2.6,
      vy: 0.4 + Math.random() * 0.9,
      vx: (Math.random() - 0.5) * 0.35,
      phase: Math.random() * Math.PI * 2
    }));

    const phrases = [
      { text: 'Эй! Теперь ты можешь сделать такую открытку', start: 0, end: 0.36 },
      { text: 'со своей фотографией и своим текстом,', start: 0.36, end: 0.68 },
      { text: 'взять да порадовать друзей и близких.', start: 0.68, end: 1 }
    ];

    let audioCtx = null;
    let audioBuffer = null;
    let audioSource = null;
    let analyser = null;
    let freqData = null;
    let isPlaying = false;
    let playStartedAt = 0;
    let playDuration = 0;
    let smoothLevel = 0;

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
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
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

    function speechLevel() {
      if (!isPlaying || !analyser || !freqData) return 0;
      analyser.getByteFrequencyData(freqData);
      let sum = 0; const bins = Math.min(28, freqData.length);
      for (let i = 2; i < bins; i++) sum += freqData[i];
      return Math.min(1, Math.max(0, (sum / Math.max(1, bins - 2) - 18) / 110));
    }

    function render(now) {
      requestAnimationFrame(render);
      ctx.clearRect(0, 0, STAGE_SIZE, STAGE_SIZE);
      smoothLevel += (speechLevel() - smoothLevel) * 0.34;

      if (imgBottom && imgTop) {
        const px = hero.pivot[0] * STAGE_SIZE;
        const py = hero.pivot[1] * STAGE_SIZE;
        const lift = smoothLevel * hero.maxLift;
        const tilt = (smoothLevel * hero.maxTiltDeg * Math.PI) / 180;
        ctx.drawImage(imgBottom, 0, 0, STAGE_SIZE, STAGE_SIZE);
        ctx.save();
        ctx.translate(px, py - lift);
        ctx.rotate(tilt);
        ctx.translate(-px, -py);
        ctx.drawImage(imgTop, 0, 0, STAGE_SIZE, STAGE_SIZE);
        ctx.restore();
      } else if (imgBase) {
        ctx.drawImage(imgBase, 0, 0, STAGE_SIZE, STAGE_SIZE);
      }

      if (hero.snow) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        for (const s of snowflakes) {
          s.y += s.vy; s.x += s.vx + Math.sin(now * 0.001 + s.phase) * 0.35;
          if (s.y > STAGE_SIZE + 6) { s.y = -6; s.x = Math.random() * STAGE_SIZE; }
          if (s.x < -6) s.x = STAGE_SIZE + 6;
          if (s.x > STAGE_SIZE + 6) s.x = -6;
          ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      if (isPlaying && playDuration > 0 && audioCtx) {
        const p = Math.min(1, Math.max(0, (audioCtx.currentTime - playStartedAt) / playDuration));
        const cur = phrases.find((x) => p >= x.start && p <= x.end) || phrases[phrases.length - 1];
        if (cur) drawBubble(cur.text);
      } else {
        drawBubble(PROMO_TEXT);
      }
    }
    requestAnimationFrame(render);

    function ensureAudioCtx() {
      if (!audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; audioCtx = new AC(); }
      return audioCtx;
    }

    async function ensureLoaded() {
      if (audioBuffer) return audioBuffer;
      const res = await fetch(hero.audio);
      const arr = await res.arrayBuffer();
      audioBuffer = await ensureAudioCtx().decodeAudioData(arr.slice(0));
      return audioBuffer;
    }

    function stop() {
      if (audioSource) { try { audioSource.stop(); } catch {} audioSource = null; }
      isPlaying = false;
      playOverlay.hidden = false;
    }

    async function play() {
      stop();
      const ac = ensureAudioCtx();
      if (ac.state === 'suspended') await ac.resume();
      const buf = await ensureLoaded();
      const src = ac.createBufferSource();
      src.buffer = buf;
      analyser = ac.createAnalyser();
      analyser.fftSize = 256;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser);
      analyser.connect(ac.destination);
      audioSource = src;
      playStartedAt = ac.currentTime;
      playDuration = buf.duration;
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

    playBtn.addEventListener('click', (e) => { e.stopPropagation(); play(); });
    stageBox.addEventListener('click', () => {
      if (isPlaying) stop(); else play();
    });
  };
})();
