import * as THREE from 'three';

// --- Deterministic PRNG for reproducible procedural textures & placement ---
function createRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (Sky, AO, Asphalt, Grass, 2048x1024 Facade, Tile)
// ============================================================================

function makeSkyTexture() {
  // Rich golden-hour / dusk St. Petersburg sky dome (1024x512 equirectangular, ptikh.net/spb style)
  // Baked into PMREMGenerator so every window, windshield & metallic surface reflects deep cobalt & golden sunset
  const W = 1024;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const rng = createRng(137);

  // Vertical deep cobalt-slate zenith -> warm peach-gold horizon -> dark urban ground bounce
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, '#2a4163');   // Deep zenith twilight cobalt
  grad.addColorStop(0.14, '#38557d');  // Deep cobalt-slate zenith
  grad.addColorStop(0.30, '#5a7394');  // Cool dusk steel-blue mid-sky
  grad.addColorStop(0.41, '#9c8e8c');  // Atmospheric lavender-amber transition
  grad.addColorStop(0.475, '#e2a36c'); // Warm apricot-gold lower sky
  grad.addColorStop(0.505, '#f0b074'); // Rich peach-gold horizon band
  grad.addColorStop(0.54, '#a68772');  // Warm dusk horizon haze
  grad.addColorStop(0.64, '#564e48');  // Deep urban ground bounce (for high-contrast glass reflections)
  grad.addColorStop(0.82, '#34302c');
  grad.addColorStop(1.0, '#22201e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Low-angled glowing sunset orb aligned with sunLight at (42, 16, 22) (~19° elevation)
  const sunX = 668;
  const sunY = 208;

  const wideGlow = ctx.createRadialGradient(sunX, sunY, 14, sunX, sunY, 340);
  wideGlow.addColorStop(0.0, 'rgba(255, 227, 176, 0.92)');
  wideGlow.addColorStop(0.18, 'rgba(246, 184, 118, 0.62)');
  wideGlow.addColorStop(0.48, 'rgba(232, 154, 96, 0.26)');
  wideGlow.addColorStop(1.0, 'rgba(210, 130, 88, 0.0)');
  ctx.fillStyle = wideGlow;
  ctx.fillRect(0, 0, W, H * 0.60);

  // Glowing low sunset orb (#ffe3b0)
  const sunCore = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, 54);
  sunCore.addColorStop(0.0, 'rgba(255, 244, 214, 1.0)');
  sunCore.addColorStop(0.32, 'rgba(255, 227, 176, 0.82)');
  sunCore.addColorStop(0.7, 'rgba(245, 186, 118, 0.28)');
  sunCore.addColorStop(1.0, 'rgba(240, 176, 116, 0.0)');
  ctx.fillStyle = sunCore;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
  ctx.fill();

  // Warm golden-peach horizon belt spread across the sunward half
  const belt = ctx.createLinearGradient(0, H * 0.41, 0, H * 0.56);
  belt.addColorStop(0.0, 'rgba(240, 176, 116, 0.0)');
  belt.addColorStop(0.55, 'rgba(246, 178, 112, 0.34)');
  belt.addColorStop(1.0, 'rgba(160, 134, 116, 0.0)');
  ctx.fillStyle = belt;
  ctx.fillRect(0, H * 0.41, W, H * 0.15);

  // Layered dramatic backlit cloud bands (seamless wrap across x = 0 / W)
  const drawCloudPuff = (cx, cy, rx, ry, innerColor, midColor, outerColor) => {
    for (const offset of [-W, 0, W]) {
      const px = cx + offset;
      if (px + rx < 0 || px - rx > W) continue;
      ctx.save();
      ctx.translate(px, cy);
      ctx.scale(1, ry / rx);
      const cg = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
      cg.addColorStop(0.0, innerColor);
      cg.addColorStop(0.55, midColor);
      cg.addColorStop(1.0, outerColor);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  // High dramatic dusk cloud deck: cool slate-blue tops with subtle warm rim
  for (let i = 0; i < 46; i++) {
    const cx = rng() * W;
    const cy = 28 + rng() * 130;
    const rx = 68 + rng() * 175;
    const ry = 10 + rng() * 24;
    const distToSun = Math.min(Math.abs(cx - sunX), W - Math.abs(cx - sunX));
    const warmFactor = Math.max(0, 1 - distToSun / 420);
    const alpha = 0.12 + rng() * 0.18;

    // Cool slate-blue top volume
    drawCloudPuff(
      cx, cy - ry * 0.18, rx, ry,
      `rgba(52, 70, 96, ${alpha})`,
      `rgba(68, 86, 114, ${alpha * 0.55})`,
      'rgba(68, 86, 114, 0)'
    );
    // Warm golden backlit underside
    if (warmFactor > 0.15) {
      drawCloudPuff(
        cx, cy + ry * 0.34, rx * 0.9, ry * 0.55,
        `rgba(255, 206, 146, ${alpha * (0.45 + warmFactor * 0.85)})`,
        `rgba(240, 170, 108, ${alpha * 0.35})`,
        'rgba(240, 170, 108, 0)'
      );
    }
  }

  // Lower dramatic backlit stratus bands near the horizon (cool slate tops + glowing gold undersides)
  for (let i = 0; i < 60; i++) {
    const cx = rng() * W;
    const cy = 142 + rng() * 98;
    const rx = 55 + rng() * 145;
    const ry = 5 + rng() * 14;
    const distToSun = Math.min(Math.abs(cx - sunX), W - Math.abs(cx - sunX));
    const warmFactor = Math.max(0, 1 - distToSun / 390);
    const alpha = 0.13 + rng() * 0.18;

    // Cool slate-blue upper shadow body
    drawCloudPuff(
      cx, cy - ry * 0.28, rx, ry * 0.9,
      `rgba(64, 78, 102, ${alpha * 0.9})`,
      `rgba(84, 96, 118, ${alpha * 0.45})`,
      'rgba(84, 96, 118, 0)'
    );

    // Warm golden-peach backlit rim along underside
    if (warmFactor > 0.12) {
      drawCloudPuff(
        cx, cy + ry * 0.36, rx * 0.94, ry * 0.62,
        `rgba(255, 214, 152, ${alpha * (0.65 + warmFactor * 0.95)})`,
        `rgba(242, 168, 104, ${alpha * 0.45})`,
        'rgba(242, 168, 104, 0)'
      );
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

function makeAOStripTexture() {
  // Rich grounded ambient occlusion gradient strip (cool-indigo charcoal shadow fading smoothly to 0)
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, 'rgba(12, 16, 24, 0.0)');
  g.addColorStop(0.26, 'rgba(12, 16, 24, 0.48)');
  g.addColorStop(0.5, 'rgba(10, 14, 22, 0.78)');
  g.addColorStop(0.74, 'rgba(12, 16, 24, 0.48)');
  g.addColorStop(1.0, 'rgba(12, 16, 24, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeRadialAOTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(10, 14, 22, 0.72)');
  g.addColorStop(0.52, 'rgba(12, 16, 24, 0.34)');
  g.addColorStop(1.0, 'rgba(12, 16, 24, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addGroundAOStrip(parent, aoTex, x, z, width, depth, rotY = 0, opacity = 0.72, y = 0.012) {
  const mat = new THREE.MeshBasicMaterial({
    map: aoTex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rotY;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function makeAsphaltTextures(repeatX = 7, repeatY = 3) {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = roughC.height = size;
  const rCtx = roughC.getContext('2d');

  const rng = createRng(2005);

  // Balanced daylight St. Petersburg asphalt base
  dCtx.fillStyle = '#6c727a';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  // Broad weathering & damp-dry patches
  for (let i = 0; i < 56; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 26 + rng() * 78;
    const isLight = rng() > 0.54;
    const shade = isLight ? 'rgba(104,110,118,0.16)' : 'rgba(34,37,42,0.24)';
    const g = dCtx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(76,81,88,0)');
    dCtx.fillStyle = g;
    dCtx.fillRect(x - r, y - r, r * 2, r * 2);

    if (!isLight) {
      const rg = rCtx.createRadialGradient(x, y, 4, x, y, r * 0.85);
      rg.addColorStop(0, 'rgba(135,135,135,0.28)');
      rg.addColorStop(1, 'rgba(200,200,200,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  // Dark rubber tire tracks along X driving direction (polished sheen catches low golden sun!)
  for (const ty of [108, 174, 336, 402]) {
    const tg = dCtx.createLinearGradient(0, ty - 30, 0, ty + 30);
    tg.addColorStop(0, 'rgba(24,27,32,0)');
    tg.addColorStop(0.5, 'rgba(24,27,32,0.34)');
    tg.addColorStop(1, 'rgba(24,27,32,0)');
    dCtx.fillStyle = tg;
    dCtx.fillRect(0, ty - 30, size, 60);

    // Polished smoother roughness along tire tracks (catches low golden sun sheen!)
    const rg = rCtx.createLinearGradient(0, ty - 26, 0, ty + 26);
    rg.addColorStop(0, 'rgba(118,118,118,0)');
    rg.addColorStop(0.5, 'rgba(118,118,118,0.62)');
    rg.addColorStop(1, 'rgba(118,118,118,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(0, ty - 26, size, 52);
  }

  // Oil & brake-dust stains
  for (let i = 0; i < 8; i++) {
    const ox = rng() * size;
    const oy = rng() * size;
    const or = 10 + rng() * 19;
    const og = dCtx.createRadialGradient(ox, oy, 2, ox, oy, or);
    og.addColorStop(0, 'rgba(18,20,24,0.50)');
    og.addColorStop(1, 'rgba(18,20,24,0)');
    dCtx.fillStyle = og;
    dCtx.beginPath();
    dCtx.arc(ox, oy, or, 0, Math.PI * 2);
    dCtx.fill();

    rCtx.fillStyle = 'rgba(92,92,92,0.48)';
    rCtx.beginPath();
    rCtx.arc(ox, oy, or * 0.7, 0, Math.PI * 2);
    rCtx.fill();
  }

  // High-contrast mineral aggregate grain (diffuse + bump)
  const dImg = dCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < dImg.data.length; i += 4) {
    const n = (rng() - 0.5) * 42;
    const speck = rng() > 0.955 ? 32 : rng() < 0.045 ? -28 : 0;
    const delta = n + speck;
    dImg.data[i] = Math.min(255, Math.max(0, dImg.data[i] + delta));
    dImg.data[i + 1] = Math.min(255, Math.max(0, dImg.data[i + 1] + delta));
    dImg.data[i + 2] = Math.min(255, Math.max(0, dImg.data[i + 2] + delta + 1));

    const bv = Math.min(255, Math.max(0, 128 + delta * 1.6));
    bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv;
  }
  dCtx.putImageData(dImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Hairline meandering cracks + glossy black tar repair seams
  for (let c = 0; c < 9; c++) {
    let cx = rng() * size;
    let cy = rng() * size;
    const isTar = c < 2;
    dCtx.beginPath();
    bCtx.beginPath();
    rCtx.beginPath();
    dCtx.moveTo(cx, cy);
    bCtx.moveTo(cx, cy);
    rCtx.moveTo(cx, cy);
    const steps = 12 + Math.floor(rng() * 14);
    let ang = rng() * Math.PI * 2;
    for (let s = 0; s < steps; s++) {
      ang += (rng() - 0.5) * 0.72;
      cx += Math.cos(ang) * (8 + rng() * 14);
      cy += Math.sin(ang) * (8 + rng() * 14);
      dCtx.lineTo(cx, cy);
      bCtx.lineTo(cx, cy);
      rCtx.lineTo(cx, cy);
    }
    dCtx.strokeStyle = isTar ? 'rgba(18,20,24,0.78)' : 'rgba(26,29,34,0.68)';
    dCtx.lineWidth = isTar ? 3.4 : 1.3;
    dCtx.stroke();

    bCtx.strokeStyle = isTar ? '#383838' : '#1e1e1e';
    bCtx.lineWidth = isTar ? 3.0 : 1.5;
    bCtx.stroke();

    if (isTar) {
      rCtx.strokeStyle = '#545454';
      rCtx.lineWidth = 3.5;
      rCtx.stroke();
    }
  }

  const configure = (canvas, isColor) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: configure(diffC, true),
    bumpMap: configure(bumpC, false),
    roughnessMap: configure(roughC, false),
  };
}

function makeGrassTextures() {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(303);

  // Richer deep Russian summer meadow green (#3f592c) with varied organic patches
  dCtx.fillStyle = '#3f592c';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Natural SPb late-summer courtyard meadow variation (deep moss, olive, shadow earth, golden-brown tufts)
  const patchColors = [
    'rgba(44, 68, 30, 0.34)',
    'rgba(74, 94, 42, 0.28)',
    'rgba(34, 52, 24, 0.32)',
    'rgba(86, 78, 46, 0.22)',
  ];
  for (let i = 0; i < 115; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 68;
    const g = dCtx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, patchColors[Math.floor(rng() * patchColors.length)]);
    g.addColorStop(1, 'rgba(63,89,44,0)');
    dCtx.fillStyle = g;
    dCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine organic grass blade strokes
  for (let i = 0; i < 6600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 3 + rng() * 6;
    const ang = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
    const gVal = 62 + Math.floor(rng() * 44);
    const rVal = Math.floor(gVal * (0.64 + rng() * 0.2));
    const bVal = Math.floor(gVal * (0.36 + rng() * 0.14));
    dCtx.strokeStyle = `rgb(${rVal},${gVal},${bVal})`;
    dCtx.lineWidth = 1;
    dCtx.beginPath();
    dCtx.moveTo(x, y);
    dCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    dCtx.stroke();

    const bv = 92 + Math.floor(rng() * 88);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(22, 22);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(22, 22);

  return { map, bumpMap };
}

function makeConcretePanelTextures(baseHex = '#9e9384', repeatX = 4, repeatY = 2) {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(404);
  dCtx.fillStyle = baseHex;
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  // Subtle weathered concrete mottling
  for (let i = 0; i < 70; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 54;
    const g = dCtx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, rng() > 0.5 ? 'rgba(255,248,236,0.09)' : 'rgba(56,54,50,0.11)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    dCtx.fillStyle = g;
    dCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral plaster grain
  const img = dCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 16;
    img.data[i] = Math.min(255, Math.max(0, img.data[i] + n));
    img.data[i + 1] = Math.min(255, Math.max(0, img.data[i + 1] + n));
    img.data[i + 2] = Math.min(255, Math.max(0, img.data[i + 2] + n));
    const bv = Math.min(255, Math.max(0, 134 + n * 1.6));
    bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv;
  }
  dCtx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Precast panel horizontal & vertical joints + rainwater streaks
  const rowH = 128;
  const colW = 128;
  dCtx.strokeStyle = 'rgba(42,40,38,0.40)';
  dCtx.lineWidth = 3;
  bCtx.strokeStyle = '#282828';
  bCtx.lineWidth = 4;

  for (let y = 0; y <= size; y += rowH) {
    dCtx.beginPath(); dCtx.moveTo(0, y); dCtx.lineTo(size, y); dCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();

    const sg = dCtx.createLinearGradient(0, y, 0, y + 20);
    sg.addColorStop(0, 'rgba(50,48,44,0.16)');
    sg.addColorStop(1, 'rgba(50,48,44,0)');
    dCtx.fillStyle = sg;
    dCtx.fillRect(0, y, size, 20);
  }
  for (let x = 0; x <= size; x += colW) {
    dCtx.beginPath(); dCtx.moveTo(x, 0); dCtx.lineTo(x, size); dCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(x, 0); bCtx.lineTo(x, size); bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  return { map, bumpMap };
}

function make137FacadeTextures() {
  // High-resolution 2048x1024 architectural facade texture for the 7 upper floors of the 137-series building
  // Includes weathered Soviet concrete panels, vertical AO, rainwater streaks, and deep blue-slate reflective
  // windows with crisp recessed frames & subtle interior depth + matching roughness, metalness & bump maps!
  const W = 2048;
  const H = 1024;
  const diffC = document.createElement('canvas');
  diffC.width = W;
  diffC.height = H;
  const dCtx = diffC.getContext('2d');

  const roughC = document.createElement('canvas');
  roughC.width = W;
  roughC.height = H;
  const rCtx = roughC.getContext('2d');

  const metalC = document.createElement('canvas');
  metalC.width = W;
  metalC.height = H;
  const mCtx = metalC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = W;
  bumpC.height = H;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(1370);

  // Base warm weathered Soviet concrete (#9e9384)
  dCtx.fillStyle = '#9e9384';
  dCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#e0e0e0'; // Rough matte concrete (~0.88)
  rCtx.fillRect(0, 0, W, H);
  mCtx.fillStyle = '#060606'; // Non-metallic concrete (~0.02)
  mCtx.fillRect(0, 0, W, H);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, W, H);

  // Subtle architectural weathering mottling
  for (let i = 0; i < 240; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const r = 35 + rng() * 115;
    const g = dCtx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, rng() > 0.48 ? 'rgba(218, 204, 186, 0.09)' : 'rgba(46, 40, 34, 0.13)');
    g.addColorStop(1, 'rgba(120, 112, 102, 0)');
    dCtx.fillStyle = g;
    dCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine mineral grain across concrete
  const cols = 12;
  const floors = 7;
  const cellW = W / cols;
  const cellH = H / floors;

  for (let i = 0; i < 16000; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const v = rng() > 0.5 ? 205 : 70;
    dCtx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.07)`;
    dCtx.fillRect(x, y, 2, 2);
  }

  // Precast concrete panel joints (horizontal per floor + vertical per bay) + rainwater streaks
  for (let f = 0; f <= floors; f++) {
    const y = Math.round(f * cellH);
    dCtx.fillStyle = 'rgba(34, 30, 28, 0.58)';
    dCtx.fillRect(0, y - 2, W, 4);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y - 2, W, 5);

    // Dark rainwater weathering streak below each horizontal panel seam
    const sg = dCtx.createLinearGradient(0, y + 2, 0, y + 26);
    sg.addColorStop(0, 'rgba(42, 38, 34, 0.22)');
    sg.addColorStop(1, 'rgba(42, 38, 34, 0)');
    dCtx.fillStyle = sg;
    dCtx.fillRect(0, y + 2, W, 24);
  }

  for (let c = 0; c <= cols; c++) {
    const x = Math.round(c * cellW);
    dCtx.fillStyle = 'rgba(34, 30, 28, 0.52)';
    dCtx.fillRect(x - 2, 0, 4, H);
    bCtx.fillStyle = '#262626';
    bCtx.fillRect(x - 2, 0, 4, H);
  }

  // Vertical architectural AO shading: darker under the rooftop cornice (top) & near the plinth drip ledge (bottom)
  const topAO = dCtx.createLinearGradient(0, 0, 0, 96);
  topAO.addColorStop(0.0, 'rgba(24, 28, 36, 0.44)');
  topAO.addColorStop(1.0, 'rgba(24, 28, 36, 0.0)');
  dCtx.fillStyle = topAO;
  dCtx.fillRect(0, 0, W, 96);

  const botAO = dCtx.createLinearGradient(0, H - 104, 0, H);
  botAO.addColorStop(0.0, 'rgba(28, 24, 22, 0.0)');
  botAO.addColorStop(1.0, 'rgba(28, 24, 22, 0.36)');
  dCtx.fillStyle = botAO;
  dCtx.fillRect(0, H - 104, W, 104);

  // Paint crisp recessed windows with deep blue-slate reflective glass (#2c3e52) & subtle interior depth
  const loggiaCols = new Set([1, 2, 5, 6, 9, 10]);
  const curtainPalette = ['#9a9285', '#74828f', '#8d7d6c', '#6e767d', '#a49b8e', '#5f6c78'];

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cellW;
      const cy = (f + 0.5) * cellH;
      const isLoggia = loggiaCols.has(c);

      const winW = isLoggia ? cellW * 0.64 : cellW * 0.56;
      const winH = isLoggia ? cellH * 0.72 : cellH * 0.54;
      const wx = cx - winW / 2;
      const wy = cy - winH / 2;

      // Crisp recessed concrete reveal shadow around opening
      dCtx.fillStyle = 'rgba(26, 30, 38, 0.54)';
      dCtx.fillRect(wx - 7, wy - 7, winW + 14, winH + 14);
      bCtx.fillStyle = '#282828';
      bCtx.fillRect(wx - 5, wy - 5, winW + 10, winH + 10);

      // Outer weathered off-white window frame
      dCtx.fillStyle = '#c8c3b8';
      dCtx.fillRect(wx, wy, winW, winH);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(wx, wy, winW, winH);

      // Inner glass area: deep blue-slate reflective glass (#2c3e52 base)
      const pad = 7;
      const gx = wx + pad;
      const gy = wy + pad;
      const gw = winW - pad * 2;
      const gh = winH - pad * 2;

      const warmInterior = rng() > 0.70;
      const glassGrad = dCtx.createLinearGradient(gx, gy, gx, gy + gh);
      if (warmInterior) {
        glassGrad.addColorStop(0.0, '#364b62');  // Deep sky-slate top
        glassGrad.addColorStop(0.48, '#2e3e4e'); // Blended interior + dusk sky
        glassGrad.addColorStop(1.0, '#4a3f34');  // Subtle warm interior depth
      } else {
        glassGrad.addColorStop(0.0, '#3a516a');  // Deep cobalt-slate sky reflection
        glassGrad.addColorStop(0.5, '#2c3e52');  // Core deep blue-slate glass
        glassGrad.addColorStop(1.0, '#1e2c3a');  // Cool interior shadow depth
      }
      dCtx.fillStyle = glassGrad;
      dCtx.fillRect(gx, gy, gw, gh);

      // Low roughness (0.08) + metallic sheen (0.35) on glass for rich golden-blue PMREM sky reflections
      rCtx.fillStyle = '#141414'; // ~0.08 roughness
      rCtx.fillRect(gx, gy, gw, gh);
      mCtx.fillStyle = '#595959'; // ~0.35 metalness
      mCtx.fillRect(gx, gy, gw, gh);
      bCtx.fillStyle = '#585858';
      bCtx.fillRect(gx, gy, gw, gh);

      // Subtle interior curtains / blinds for lived-in depth
      if (rng() > 0.34) {
        const curtColor = curtainPalette[Math.floor(rng() * curtainPalette.length)];
        dCtx.save();
        dCtx.globalAlpha = 0.22 + rng() * 0.20;
        dCtx.fillStyle = curtColor;
        const cw = gw * (0.18 + rng() * 0.22);
        dCtx.fillRect(gx, gy, cw, gh);
        if (rng() > 0.35) {
          dCtx.fillRect(gx + gw - cw * 0.85, gy, cw * 0.85, gh);
        }
        dCtx.restore();
      }

      // Subtle golden-hour diagonal sky glint across glass
      const glint = dCtx.createLinearGradient(gx, gy, gx + gw, gy + gh);
      glint.addColorStop(0.0, 'rgba(255, 212, 162, 0.22)');
      glint.addColorStop(0.4, 'rgba(240, 185, 130, 0.05)');
      glint.addColorStop(1.0, 'rgba(80, 115, 155, 0.0)');
      dCtx.fillStyle = glint;
      dCtx.fillRect(gx, gy, gw, gh);

      // Crisp weathered off-white window mullions (center vertical + top transom bar)
      dCtx.fillStyle = '#bfb9ae';
      dCtx.fillRect(cx - 3, gy, 6, gh);
      dCtx.fillRect(gx, gy + gh * 0.3, gw, 5);
      rCtx.fillStyle = '#b0b0b0';
      rCtx.fillRect(cx - 3, gy, 6, gh);
      rCtx.fillRect(gx, gy + gh * 0.3, gw, 5);
      mCtx.fillStyle = '#080808';
      mCtx.fillRect(cx - 3, gy, 6, gh);
      mCtx.fillRect(gx, gy + gh * 0.3, gw, 5);

      // Concrete sill + dark rainwater streak underneath sill
      dCtx.fillStyle = '#b4ada0';
      dCtx.fillRect(wx - 7, wy + winH, winW + 14, 9);
      const streak = dCtx.createLinearGradient(0, wy + winH + 9, 0, wy + winH + 36);
      streak.addColorStop(0, 'rgba(38, 34, 30, 0.30)');
      streak.addColorStop(1, 'rgba(38, 34, 30, 0)');
      dCtx.fillStyle = streak;
      dCtx.fillRect(wx - 4, wy + winH + 9, winW + 8, 27);
    }
  }

  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.anisotropy = 8;

  const metalnessMap = new THREE.CanvasTexture(metalC);
  metalnessMap.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.anisotropy = 8;

  return { map, roughnessMap, metalnessMap, bumpMap };
}

function makeGlazedTilePlinthTextures() {
  // Authentic Leningrad 137-series rich dark umber (#422c22) glazed ceramic-tile 2-story plinth
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(505);

  dCtx.fillStyle = '#241813';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);

  const tileW = 16;
  const tileH = 16;
  const grout = 1.5;

  for (let row = 0; row < size / tileH; row++) {
    const y = row * tileH;
    for (let col = 0; col < size / tileW; col++) {
      const x = col * tileW;
      const v = rng();
      const r = Math.floor(54 + v * 24);
      const g = Math.floor(36 + v * 17);
      const b = Math.floor(28 + v * 13);
      dCtx.fillStyle = `rgb(${r},${g},${b})`;
      dCtx.fillRect(x + grout, y + grout, tileW - grout * 2, tileH - grout * 2);

      // Subtle ceramic glaze highlight
      dCtx.fillStyle = `rgba(255, 224, 190, ${0.04 + v * 0.05})`;
      dCtx.fillRect(x + grout, y + grout, tileW - grout * 2, 3);

      const bv = Math.floor(175 + (rng() - 0.5) * 26);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + grout, y + grout, tileW - grout * 2, tileH - grout * 2);
    }
  }

  // Horizontal & vertical precast seams
  dCtx.strokeStyle = 'rgba(16,12,10,0.62)';
  dCtx.lineWidth = 3;
  for (let y = 128; y < size; y += 128) {
    dCtx.beginPath(); dCtx.moveTo(0, y); dCtx.lineTo(size, y); dCtx.stroke();
  }
  for (let x = 128; x < size; x += 128) {
    dCtx.beginPath(); dCtx.moveTo(x, 0); dCtx.lineTo(x, size); dCtx.stroke();
  }

  // Ground-level weathering AO at bottom
  const grime = dCtx.createLinearGradient(0, size * 0.70, 0, size);
  grime.addColorStop(0, 'rgba(16,14,12,0)');
  grime.addColorStop(1, 'rgba(16,14,12,0.46)');
  dCtx.fillStyle = grime;
  dCtx.fillRect(0, size * 0.70, size, size * 0.30);

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(7, 1.5);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(7, 1.5);

  return { map, bumpMap };
}

function makeBarkTextures() {
  const size = 256;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(606);
  dCtx.fillStyle = '#4e3929';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 220; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 2 + rng() * 5;
    const h = 24 + rng() * 70;
    const dark = rng() > 0.45;
    dCtx.fillStyle = dark ? 'rgba(38,26,18,0.55)' : 'rgba(104,78,56,0.42)';
    dCtx.fillRect(x, y, w, h);
    bCtx.fillStyle = dark ? '#353535' : '#c8c8c8';
    bCtx.fillRect(x, y, w, h);
  }

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 3);
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 3);

  return { map, bumpMap };
}

function makeWeatheredPaintTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  const rng = createRng(707);

  ctx.fillStyle = '#e0e3e6';
  ctx.fillRect(0, 0, 64, 256);

  for (let i = 0; i < 240; i++) {
    const x = rng() * 64;
    const y = rng() * 256;
    const r = 1 + rng() * 5;
    ctx.clearRect(x, y, r, r * (1 + rng() * 2));
  }
  ctx.clearRect(0, 0, 3, 256);
  ctx.clearRect(61, 0, 3, 256);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// ARCHITECTURAL HELPERS (137-Series Panel Building, Neighbors, White Bldg, Crane)
// ============================================================================

function makeArchitecturalGlassMat(colorHex = '#2c3e52', roughness = 0.08, metalness = 0.35) {
  // Deep blue-slate reflective glass catching rich golden-blue PMREM sky reflections
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness,
    metalness,
    envMapIntensity: 2.2,
  });
}

function buildPanelBuilding(panelTex, glazedTileTex, facadeTex, aoTex) {
  // Authentic Leningrad 137-series 9-story panel building (Prospekt Pyatiletok 1, SPb)
  const group = new THREE.Group();
  const W = 38;
  const D = 12;
  const plinthH = 6.2;
  const upperH = 21.3; // 7 upper floors: Y = 6.2 .. 27.5
  const frontZ = D / 2;

  const glazedTileMat = new THREE.MeshStandardMaterial({
    map: glazedTileTex.map,
    bumpMap: glazedTileTex.bumpMap,
    bumpScale: 0.045,
    roughness: 0.34,
    metalness: 0.14,
    envMapIntensity: 1.1,
  });

  const sidePanelMat = new THREE.MeshStandardMaterial({
    map: panelTex.map,
    bumpMap: panelTex.bumpMap,
    bumpScale: 0.038,
    roughness: 0.88,
  });

  // High-res 2048x1024 facade material applied to the +Z front face of the upper 7-story volume
  // Uses roughnessMap (0.08 on glass, 0.88 on concrete) & metalnessMap (0.35 on glass, 0.02 on concrete)
  const frontFacadeMat = new THREE.MeshStandardMaterial({
    map: facadeTex.map,
    roughnessMap: facadeTex.roughnessMap,
    metalnessMap: facadeTex.metalnessMap,
    bumpMap: facadeTex.bumpMap,
    bumpScale: 0.045,
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 2.1,
  });

  const concreteTrimMat = new THREE.MeshStandardMaterial({
    color: '#b2aa9c',
    roughness: 0.86,
  });

  // Deep cool-slate interior shadow
  const interiorRecessMat = new THREE.MeshStandardMaterial({
    color: '#2a333e',
    roughness: 0.92,
  });

  // Deep blue-slate reflective glass catching golden-blue sky reflections
  const coolGlassMat = makeArchitecturalGlassMat('#2c3e52', 0.08, 0.35);
  const warmGlassMat = makeArchitecturalGlassMat('#3a3c42', 0.09, 0.32);
  const loggiaGlazeMat = makeArchitecturalGlassMat('#27394c', 0.08, 0.36);

  const frameMat = new THREE.MeshStandardMaterial({
    color: '#c6c2b8',
    roughness: 0.58,
  });

  const balconyWallMat = new THREE.MeshStandardMaterial({
    color: '#c2bcb0',
    roughness: 0.82,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    color: '#2c3238',
    roughness: 0.62,
    metalness: 0.32,
  });

  // Stronger grounded AO shadow strip along the building's front & side plinth edges
  addGroundAOStrip(group, aoTex, 0, frontZ + 0.55, W + 2.6, 2.5, 0, 0.85, 0.015);
  addGroundAOStrip(group, aoTex, -W / 2 - 0.5, 0, D + 2.0, 2.0, Math.PI / 2, 0.72, 0.015);
  addGroundAOStrip(group, aoTex, W / 2 + 0.5, 0, D + 2.0, 2.0, Math.PI / 2, 0.72, 0.015);

  // 1. Two-story dark brown glazed ceramic-tile plinth base (Y: 0..6.2)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.24, plinthH, D + 0.24), glazedTileMat);
  plinth.position.y = plinthH / 2;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Light concrete drip cornice ledge separating plinth and upper floors
  const plinthLedge = new THREE.Mesh(new THREE.BoxGeometry(W + 0.54, 0.32, D + 0.54), concreteTrimMat);
  plinthLedge.position.y = plinthH + 0.08;
  plinthLedge.castShadow = true;
  plinthLedge.receiveShadow = true;
  group.add(plinthLedge);

  // 2. Upper 7 floors main volume with 2048x1024 front facade texture
  // BoxGeometry material order: [+X, -X, +Y, -Y, +Z (front), -Z (back)]
  const upperMats = [sidePanelMat, sidePanelMat, sidePanelMat, sidePanelMat, frontFacadeMat, sidePanelMat];
  const upperBody = new THREE.Mesh(new THREE.BoxGeometry(W, upperH, D), upperMats);
  upperBody.position.y = plinthH + upperH / 2;
  upperBody.castShadow = true;
  upperBody.receiveShadow = true;
  group.add(upperBody);

  // 137-series characteristic vertical stepped façade ribs between sections
  for (const rx of [-12.6, 0.0, 12.6]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.46, upperH, 0.44), concreteTrimMat);
    rib.position.set(rx, plinthH + upperH / 2, frontZ + 0.18);
    rib.castShadow = true;
    rib.receiveShadow = true;
    group.add(rib);
  }

  // 3. Rooftop Technical Floor (техэтаж: Y = 27.5..29.4) & White Frieze
  const techH = 1.9;
  const techFloor = new THREE.Mesh(new THREE.BoxGeometry(W - 0.15, techH, D - 0.15), concreteTrimMat);
  techFloor.position.y = plinthH + upperH + techH / 2;
  techFloor.castShadow = true;
  techFloor.receiveShadow = true;
  group.add(techFloor);

  const upperCornice = new THREE.Mesh(new THREE.BoxGeometry(W + 0.62, 0.3, D + 0.62), balconyWallMat);
  upperCornice.position.y = plinthH + upperH + techH + 0.08;
  upperCornice.castShadow = true;
  group.add(upperCornice);

  // Horizontal ventilation slots on tech floor
  const ventGeo = new THREE.BoxGeometry(1.35, 0.42, 0.14);
  for (let vx = -16.5; vx <= 16.5; vx += 3.0) {
    const vent = new THREE.Mesh(ventGeo, interiorRecessMat);
    vent.position.set(vx, plinthH + upperH + 1.0, frontZ - 0.02);
    group.add(vent);
  }

  // Roof parapet walls & metal coping
  const roofY = plinthH + upperH + techH;
  const parapetFront = new THREE.Mesh(new THREE.BoxGeometry(W + 0.15, 0.85, 0.36), balconyWallMat);
  parapetFront.position.set(0, roofY + 0.48, frontZ - 0.14);
  parapetFront.castShadow = true;
  group.add(parapetFront);

  const parapetBack = new THREE.Mesh(new THREE.BoxGeometry(W + 0.15, 0.85, 0.36), balconyWallMat);
  parapetBack.position.set(0, roofY + 0.48, -frontZ + 0.14);
  group.add(parapetBack);

  for (const sx of [-W / 2 + 0.15, W / 2 - 0.15]) {
    const pSide = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.85, D), balconyWallMat);
    pSide.position.set(sx, roofY + 0.48, 0);
    group.add(pSide);
  }

  const copingMat = new THREE.MeshStandardMaterial({ color: '#586068', roughness: 0.48, metalness: 0.48 });
  const coping = new THREE.Mesh(new THREE.BoxGeometry(W + 0.26, 0.08, 0.46), copingMat);
  coping.position.set(0, roofY + 0.94, frontZ - 0.14);
  group.add(coping);

  // Elevator machine rooms (лифтовые надстройки 137-й серии)
  for (const ex of [-10.5, 1.5, 12.2]) {
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.0, 4.6), concreteTrimMat);
    shaft.position.set(ex, roofY + 1.5, -1.0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.2, 4.9), copingMat);
    cap.position.set(ex, roofY + 3.08, -1.0);
    group.add(cap);
  }

  // Rooftop Soviet TV / radio antennas
  const metalMat = new THREE.MeshStandardMaterial({ color: '#4c545c', roughness: 0.48, metalness: 0.65 });
  for (const [ax, az, ah] of [[-14, 1.5, 5.2], [-3.5, -0.5, 6.0], [7.5, 1.8, 4.8], [15.5, -1.0, 5.5]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, ah, 6), metalMat);
    mast.position.set(ax, roofY + ah / 2, az);
    group.add(mast);
    for (let k = 0; k < 3; k++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4 - k * 0.28, 0.03, 0.03), metalMat);
      bar.position.set(ax, roofY + ah - 0.4 - k * 0.55, az);
      bar.rotation.y = k * 0.6 + 0.3;
      group.add(bar);
    }
  }

  // 4. Recessed Entrance Lobbies (3 подъезда) on ground floor
  const entranceXs = [-12.0, 0.0, 12.0];
  for (const ex of entranceXs) {
    const recess = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.75, 0.4), interiorRecessMat);
    recess.position.set(ex, 1.38, frontZ + 0.02);
    group.add(recess);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.25, 0.12), doorMat);
    door.position.set(ex, 1.18, frontZ + 0.14);
    group.add(door);

    const step = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 1.3), concreteTrimMat);
    step.position.set(ex, 0.12, frontZ + 0.75);
    step.receiveShadow = true;
    step.castShadow = true;
    group.add(step);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.22, 1.65), concreteTrimMat);
    canopy.position.set(ex, 2.95, frontZ + 0.85);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    group.add(canopy);

    for (const sx of [-1.4, 1.4]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.2, 6), metalMat);
      strut.position.set(ex + sx, 2.52, frontZ + 0.82);
      strut.rotation.x = Math.PI * 0.28;
      group.add(strut);
    }
  }

  // 5. 3D Framed Windows (Plinth + Upper Floors) & Stepped White-Parapet Loggias
  const rng = createRng(909);
  const cols = 12;
  const colSpacing = W / cols; // Matches 2048x1024 facade grid exactly!
  const startX = -W / 2 + colSpacing / 2;

  const winGlassMatrices = [];
  const winWarmMatrices = [];
  const winFrameMatrices = [];
  const winSillMatrices = [];
  const loggiaFloorMatrices = [];
  const loggiaParapetMatrices = [];
  const loggiaSideMatrices = [];
  const loggiaGlazeMatrices = [];

  const dummy = new THREE.Object3D();
  const pushMat = (arr, x, y, z, sx = 1, sy = 1, sz = 1) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    arr.push(dummy.matrix.clone());
  };

  // Plinth floors (floors 0 & 1: Y = 1.7 and Y = 4.55) with crisp frames, mullions & sky-reflecting glass
  for (let floor = 0; floor < 2; floor++) {
    const fy = floor === 0 ? 1.7 : 4.55;
    for (let c = 0; c < cols; c++) {
      const wx = startX + c * colSpacing;
      if (floor === 0 && entranceXs.some((ex) => Math.abs(wx - ex) < 1.9)) continue;
      const wW = 1.62;
      const wH = 1.48;
      const zFace = frontZ + 0.14;
      pushMat(winFrameMatrices, wx, fy, zFace, wW + 0.18, wH + 0.18, 0.12);
      pushMat(rng() > 0.68 ? winWarmMatrices : winGlassMatrices, wx, fy, zFace + 0.03, wW, wH, 0.08);
      // Vertical & horizontal mullions
      pushMat(winFrameMatrices, wx, fy, zFace + 0.075, 0.06, wH, 0.04);
      pushMat(winFrameMatrices, wx, fy + 0.25, zFace + 0.075, wW, 0.05, 0.04);
      pushMat(winSillMatrices, wx, fy - wH / 2 - 0.06, zFace + 0.13, wW + 0.3, 0.11, 0.28);
    }
  }

  // Upper 7 floors: signature 137-series stepped loggias + 3D recessed window trim & sills
  const loggiaCols = new Set([1, 2, 5, 6, 9, 10]);
  const floorH = upperH / 7;
  for (let floor = 0; floor < 7; floor++) {
    const fy = plinthH + (floor + 0.5) * floorH;
    for (let c = 0; c < cols; c++) {
      const wx = startX + c * colSpacing;
      if (loggiaCols.has(c)) {
        const isSteppedOut = c === 2 || c === 5 || c === 10;
        const bW = colSpacing - 0.32;
        const bD = isSteppedOut ? 1.25 : 0.88;
        const bY = fy - floorH * 0.46;
        const zOut = frontZ + bD / 2;

        // Bottom slab & top overhang
        pushMat(loggiaFloorMatrices, wx, bY, zOut, bW, 0.16, bD);
        if (floor === 6) {
          pushMat(loggiaFloorMatrices, wx, bY + floorH - 0.12, zOut, bW, 0.16, bD);
        }
        // Left & right divider walls
        pushMat(loggiaSideMatrices, wx - bW / 2 + 0.07, bY + floorH * 0.47, zOut, 0.14, floorH - 0.2, bD);
        pushMat(loggiaSideMatrices, wx + bW / 2 - 0.07, bY + floorH * 0.47, zOut, 0.14, floorH - 0.2, bD);
        // Signature crisp white 137-series front parapet wall
        pushMat(loggiaParapetMatrices, wx, bY + 0.58, frontZ + bD - 0.07, bW + 0.04, 1.06, 0.15);

        // ~64% of SPb 137-series loggias have glazed enclosures (sky-reflecting glass + white mullions!)
        if (rng() > 0.36) {
          pushMat(loggiaGlazeMatrices, wx, bY + 1.9, frontZ + bD - 0.12, bW - 0.22, 1.56, 0.07);
          pushMat(winFrameMatrices, wx - 0.68, bY + 1.9, frontZ + bD - 0.08, 0.06, 1.58, 0.08);
          pushMat(winFrameMatrices, wx + 0.68, bY + 1.9, frontZ + bD - 0.08, 0.06, 1.58, 0.08);
          pushMat(winFrameMatrices, wx, bY + 2.68, frontZ + bD - 0.08, bW - 0.16, 0.08, 0.09);
        }
      } else {
        // 3D protruding concrete sill & thin frame lip aligned with 2048x1024 painted window
        const wW = colSpacing * 0.56;
        const wH = floorH * 0.54;
        const zFace = frontZ + 0.02;
        pushMat(winSillMatrices, wx, fy - wH / 2 - 0.06, zFace + 0.12, wW + 0.28, 0.11, 0.26);
        // Subtle 3D top lintel lip for crisp sun shadows
        pushMat(winSillMatrices, wx, fy + wH / 2 + 0.06, zFace + 0.06, wW + 0.18, 0.08, 0.14);
      }
    }
  }

  const addInstanced = (geo, mat, matrices, castShadow = false, receiveShadow = true) => {
    if (!matrices.length) return;
    const im = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    group.add(im);
  };

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  addInstanced(unitBox, frameMat, winFrameMatrices, false, true);
  addInstanced(unitBox, coolGlassMat, winGlassMatrices, false, false);
  addInstanced(unitBox, warmGlassMat, winWarmMatrices, false, false);
  addInstanced(unitBox, concreteTrimMat, winSillMatrices, true, true);
  addInstanced(unitBox, concreteTrimMat, loggiaFloorMatrices, true, true);
  addInstanced(unitBox, balconyWallMat, loggiaParapetMatrices, true, true);
  addInstanced(unitBox, concreteTrimMat, loggiaSideMatrices, true, true);
  addInstanced(unitBox, loggiaGlazeMat, loggiaGlazeMatrices, false, false);

  group.position.set(-8, 0, -39);
  return group;
}

function buildNeighbor137Block(x, z, width, floors, panelTex, glazedTileTex, aoTex, rotY = 0) {
  // Neighboring 137-series residential blocks along Prospekt Pyatiletok (with sky-reflecting framed windows!)
  const group = new THREE.Group();
  const plinthH = 6.0;
  const upperH = floors * 3.0;
  const D = 12;
  const frontZ = D / 2;

  const plinthMat = new THREE.MeshStandardMaterial({
    map: glazedTileTex.map,
    roughness: 0.42,
    metalness: 0.12,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: panelTex.map,
    roughness: 0.88,
  });
  const parapetMat = new THREE.MeshStandardMaterial({ color: '#bfb9ad', roughness: 0.82 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#c4c0b6', roughness: 0.58 });
  const glassMat = makeArchitecturalGlassMat('#2c3e52', 0.08, 0.35);
  const warmGlassMat = makeArchitecturalGlassMat('#3b3d42', 0.09, 0.32);
  const recessMat = new THREE.MeshStandardMaterial({ color: '#2b333d', roughness: 0.9 });

  addGroundAOStrip(group, aoTex, 0, frontZ + 0.5, width + 2.0, 2.2, 0, 0.75, 0.014);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, plinthH, D + 0.2), plinthMat);
  plinth.position.y = plinthH / 2;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, upperH, D), wallMat);
  body.position.y = plinthH + upperH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const roofBand = new THREE.Mesh(new THREE.BoxGeometry(width + 0.35, 1.8, D + 0.35), parapetMat);
  roofBand.position.y = plinthH + upperH + 0.9;
  group.add(roofBand);

  const rng = createRng(Math.abs(Math.round(x * 13 + z * 7)) + 19);
  const cols = Math.max(4, Math.floor((width - 2) / 3.2));
  const startX = -((cols - 1) * 3.2) / 2;
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();
  const balcMats = [];
  const frameMats = [];
  const glassMats = [];
  const warmMats = [];
  const recMats = [];

  for (let f = 0; f < floors; f++) {
    const fy = plinthH + 1.5 + f * 3.0;
    for (let c = 0; c < cols; c++) {
      const wx = startX + c * 3.2;
      if (c % 3 !== 0) {
        dummy.position.set(wx, fy - 0.65, frontZ + 0.55);
        dummy.scale.set(2.6, 1.0, 0.16);
        dummy.updateMatrix();
        balcMats.push(dummy.matrix.clone());

        dummy.position.set(wx, fy + 0.15, frontZ + 0.1);
        dummy.scale.set(2.4, 2.15, 0.12);
        dummy.updateMatrix();
        recMats.push(dummy.matrix.clone());

        if (rng() > 0.38) {
          dummy.position.set(wx, fy + 0.52, frontZ + 0.48);
          dummy.scale.set(2.42, 1.38, 0.08);
          dummy.updateMatrix();
          glassMats.push(dummy.matrix.clone());
        }
      } else {
        dummy.position.set(wx, fy, frontZ + 0.04);
        dummy.scale.set(1.82, 1.66, 0.1);
        dummy.updateMatrix();
        frameMats.push(dummy.matrix.clone());

        dummy.position.set(wx, fy, frontZ + 0.07);
        dummy.scale.set(1.62, 1.48, 0.08);
        dummy.updateMatrix();
        (rng() > 0.72 ? warmMats : glassMats).push(dummy.matrix.clone());
      }
    }
  }

  const addInst = (mat, arr) => {
    if (!arr.length) return;
    const im = new THREE.InstancedMesh(unitBox, mat, arr.length);
    for (let i = 0; i < arr.length; i++) im.setMatrixAt(i, arr[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };
  addInst(parapetMat, balcMats);
  addInst(frameMat, frameMats);
  addInst(recessMat, recMats);
  addInst(glassMat, glassMats);
  addInst(warmGlassMat, warmMats);

  group.position.set(x, 0, z);
  group.rotation.y = rotY;
  return group;
}

function buildWhiteBuilding(aoTex) {
  const group = new THREE.Group();
  const W = 17.5;
  const H = 11.4;
  const D = 10.5;
  const frontZ = D / 2;

  // Warm weathered plaster (#b5afa4 - NOT blinding white!)
  const wallTex = makeConcretePanelTextures('#b5afa4', 2, 1);
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map,
    bumpMap: wallTex.bumpMap,
    bumpScale: 0.028,
    roughness: 0.86,
  });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#5c5f63', roughness: 0.9 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: '#9e998e', roughness: 0.82 });
  const glassMat = makeArchitecturalGlassMat('#2c3e52', 0.08, 0.35);
  const warmGlassMat = makeArchitecturalGlassMat('#3c3e44', 0.09, 0.32);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#c8c4bc', roughness: 0.55 });

  // Grounded AO shadow strip around base
  addGroundAOStrip(group, aoTex, 0, frontZ + 0.5, W + 2.0, 2.2, 0, 0.80, 0.015);
  addGroundAOStrip(group, aoTex, -W / 2 - 0.45, 0, D + 1.6, 1.8, Math.PI / 2, 0.68, 0.015);

  const base = new THREE.Mesh(new THREE.BoxGeometry(W + 0.25, 1.3, D + 0.25), baseMat);
  base.position.y = 0.65;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H - 1.3, D), wallMat);
  body.position.y = 1.3 + (H - 1.3) / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(W + 0.65, 0.38, D + 0.65), corniceMat);
  cornice.position.y = H + 0.1;
  cornice.castShadow = true;
  group.add(cornice);

  const parapet = new THREE.Mesh(new THREE.BoxGeometry(W + 0.1, 0.55, D + 0.1), wallMat);
  parapet.position.y = H + 0.52;
  group.add(parapet);

  // 3 floors of realistic framed sky-reflecting windows with mullions & sills (NO black squares!)
  const rng = createRng(2242);
  const frameGeo = new THREE.BoxGeometry(1.86, 1.9, 0.14);
  const glassGeo = new THREE.BoxGeometry(1.66, 1.7, 0.08);
  const vMullGeo = new THREE.BoxGeometry(0.06, 1.72, 0.05);
  const hMullGeo = new THREE.BoxGeometry(1.68, 0.06, 0.05);
  const sillGeo = new THREE.BoxGeometry(2.1, 0.12, 0.28);

  for (let row = 0; row < 3; row++) {
    const wy = 2.85 + row * 3.15;
    for (let col = 0; col < 5; col++) {
      const wx = -6.4 + col * 3.2;
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.position.set(wx, wy, frontZ + 0.02);
      group.add(frame);

      const glass = new THREE.Mesh(glassGeo, rng() > 0.72 ? warmGlassMat : glassMat);
      glass.position.set(wx, wy, frontZ + 0.06);
      group.add(glass);

      const vm = new THREE.Mesh(vMullGeo, frameMat);
      vm.position.set(wx, wy, frontZ + 0.095);
      group.add(vm);

      const hm = new THREE.Mesh(hMullGeo, frameMat);
      hm.position.set(wx, wy + 0.32, frontZ + 0.095);
      group.add(hm);

      const sill = new THREE.Mesh(sillGeo, corniceMat);
      sill.position.set(wx, wy - 0.98, frontZ + 0.12);
      sill.castShadow = true;
      group.add(sill);
    }
  }

  group.position.set(22, 0, -42);
  return group;
}

function buildTowerCrane() {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#b95134', roughness: 0.56, metalness: 0.45 });
  const lightSteelMat = new THREE.MeshStandardMaterial({ color: '#dad6ca', roughness: 0.62, metalness: 0.35 });
  const cabMat = new THREE.MeshStandardMaterial({ color: '#e2dfd5', roughness: 0.48 });
  const glassMat = makeArchitecturalGlassMat('#6d889f', 0.1, 0.28);
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#8f9293', roughness: 0.9 });
  const cableMat = new THREE.MeshStandardMaterial({ color: '#30343a', roughness: 0.65, metalness: 0.6 });

  const mastH = 38;
  const halfW = 0.82;

  const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.4, 3.8), concreteMat);
  base.position.y = 0.7;
  group.add(base);

  const chordGeo = new THREE.BoxGeometry(0.14, mastH, 0.14);
  for (const cx of [-halfW, halfW]) {
    for (const cz of [-halfW, halfW]) {
      const chord = new THREE.Mesh(chordGeo, steelMat);
      chord.position.set(cx, mastH / 2, cz);
      chord.castShadow = true;
      group.add(chord);
    }
  }

  const bayH = 2.0;
  const bays = Math.floor(mastH / bayH);
  const strutGeo = new THREE.BoxGeometry(1, 0.08, 0.08);
  const strutMatrices = [];
  const dummy = new THREE.Object3D();

  for (let b = 0; b < bays; b++) {
    const y0 = b * bayH + 1.0;
    const diagLen = Math.hypot(halfW * 2, bayH);
    const diagAng = Math.atan2(bayH, halfW * 2);

    for (const fz of [-halfW, halfW]) {
      dummy.position.set(0, y0, fz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(halfW * 2, 1, 1);
      dummy.updateMatrix();
      strutMatrices.push(dummy.matrix.clone());

      dummy.position.set(0, y0 + bayH * 0.5, fz);
      dummy.rotation.set(0, 0, b % 2 === 0 ? diagAng : -diagAng);
      dummy.scale.set(diagLen, 0.85, 0.85);
      dummy.updateMatrix();
      strutMatrices.push(dummy.matrix.clone());
    }
    for (const fx of [-halfW, halfW]) {
      dummy.position.set(fx, y0, 0);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(halfW * 2, 1, 1);
      dummy.updateMatrix();
      strutMatrices.push(dummy.matrix.clone());

      dummy.position.set(fx, y0 + bayH * 0.5, 0);
      dummy.rotation.set(0, Math.PI / 2, b % 2 === 0 ? -diagAng : diagAng);
      dummy.scale.set(diagLen, 0.85, 0.85);
      dummy.updateMatrix();
      strutMatrices.push(dummy.matrix.clone());
    }
  }

  const mastBracing = new THREE.InstancedMesh(strutGeo, lightSteelMat, strutMatrices.length);
  for (let i = 0; i < strutMatrices.length; i++) mastBracing.setMatrixAt(i, strutMatrices[i]);
  mastBracing.instanceMatrix.needsUpdate = true;
  group.add(mastBracing);

  const head = new THREE.Group();
  head.position.y = mastH;
  head.rotation.y = 0.28;
  group.add(head);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.2, 1.5), cabMat);
  cab.position.set(-1.35, -0.4, 1.15);
  head.add(cab);
  const cabWin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.1, 1.56), glassMat);
  cabWin.position.set(-1.35, -0.15, 1.15);
  head.add(cabWin);

  const apexH = 5.4;
  for (const ax of [-halfW, halfW]) {
    for (const az of [-halfW, halfW]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, apexH + 0.5, 0.12), steelMat);
      leg.position.set(ax * 0.5, apexH / 2, az * 0.5);
      leg.rotation.z = ax > 0 ? 0.14 : -0.14;
      leg.rotation.x = az > 0 ? -0.14 : 0.14;
      head.add(leg);
    }
  }

  const jibLen = 28;
  const counterLen = 10;
  const totalLen = jibLen + counterLen;
  const centerX = -(jibLen - counterLen) / 2;

  const topChord = new THREE.Mesh(new THREE.BoxGeometry(totalLen, 0.13, 0.13), steelMat);
  topChord.position.set(centerX, 1.45, 0);
  head.add(topChord);

  for (const bz of [-0.65, 0.65]) {
    const botChord = new THREE.Mesh(new THREE.BoxGeometry(totalLen, 0.13, 0.13), steelMat);
    botChord.position.set(centerX, 0.1, bz);
    head.add(botChord);
  }

  const jibMatrices = [];
  for (let x = -jibLen + 1; x <= counterLen - 1; x += 2.2) {
    for (const side of [-1, 1]) {
      dummy.position.set(x, 0.78, side * 0.32);
      dummy.rotation.set(side * 0.44, 0, 0.35);
      dummy.scale.set(0.08, 1.55, 0.08);
      dummy.updateMatrix();
      jibMatrices.push(dummy.matrix.clone());
    }
  }
  const jibBracing = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lightSteelMat, jibMatrices.length);
  for (let i = 0; i < jibMatrices.length; i++) jibBracing.setMatrixAt(i, jibMatrices[i]);
  jibBracing.instanceMatrix.needsUpdate = true;
  head.add(jibBracing);

  const cw = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 1.7), concreteMat);
  cw.position.set(counterLen - 2.0, 0.8, 0);
  head.add(cw);

  const addTieRod = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), cableMat);
    rod.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
    rod.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
    head.add(rod);
  };
  addTieRod(0, apexH, -jibLen * 0.72, 1.45);
  addTieRod(0, apexH, -jibLen * 0.38, 1.45);
  addTieRod(0, apexH, counterLen - 1.2, 1.45);

  const trolley = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.32, 1.1), cableMat);
  trolley.position.set(-16.5, -0.08, 0);
  head.add(trolley);

  const hoistCable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 11.5, 5), cableMat);
  hoistCable.position.set(-16.5, -5.9, 0);
  head.add(hoistCable);

  const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.65, 0.35), steelMat);
  hookBlock.position.set(-16.5, -11.7, 0);
  head.add(hookBlock);

  group.position.set(27.5, 0, -53);
  return group;
}

function buildHorizonDistrict() {
  const group = new THREE.Group();
  const silhouettes = [
    [-92, -82, 30, 32, 14, '#7d838c'],
    [-54, -84, 34, 34, 14, '#83878e'],
    [-2, -88, 40, 36, 14, '#878b92'],
    [40, -84, 32, 32, 13, '#82868d'],
    [82, -92, 32, 36, 14, '#7c828b'],
    [122, -86, 30, 34, 14, '#7b818a'],
    [-86, -18, 18, 22, 14, '#747a82'],
    [128, -22, 22, 24, 14, '#787e86'],
  ];

  for (const [x, z, w, h, d, col] of silhouettes) {
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.94 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, h / 2, z);
    group.add(mesh);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.25, 2.2, d * 0.45), mat);
    roof.position.set(x + w * 0.15, h + 1.1, z);
    group.add(roof);
  }
  return group;
}

// ============================================================================
// STREET FURNITURE (Curbs + AO, Footpath, Manholes, Streetlights, Lawn Fence)
// ============================================================================

function buildBeveledCurbs(envGroup, aoTex) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.12, 0);
  shape.lineTo(0.12, 0);
  shape.lineTo(0.12, 0.13);
  shape.lineTo(0.08, 0.17);
  shape.lineTo(-0.08, 0.17);
  shape.lineTo(-0.12, 0.13);
  shape.closePath();

  const blockLen = 1.48;
  const geo = new THREE.ExtrudeGeometry(shape, { depth: blockLen, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-blockLen / 2, 0, 0);

  const curbMat = new THREE.MeshStandardMaterial({ color: '#86898d', roughness: 0.88 });
  const matrices = [];
  const dummy = new THREE.Object3D();

  const addLine = (zPos, xMin, xMax) => {
    const step = 1.51;
    for (let x = xMin + step / 2; x <= xMax - step / 2; x += step) {
      dummy.position.set(x, 0, zPos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
    }
    // Contact AO strip along each curb base
    addGroundAOStrip(envGroup, aoTex, (xMin + xMax) / 2, zPos, xMax - xMin, 0.85, 0, 0.62, 0.011);
  };

  addLine(0.15, -56, 60.5);
  addLine(-18.65, -56, 46);
  addLine(-24.5, -66, 38);
  addLine(-30.5, -66, 38);

  const im = new THREE.InstancedMesh(geo, curbMat, matrices.length);
  for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true;
  im.receiveShadow = true;
  envGroup.add(im);
}

function buildCurvedFootpath(envGroup) {
  const slabMat = new THREE.MeshStandardMaterial({ color: '#918c82', roughness: 0.94 });
  const curve = new THREE.QuadraticBezierCurve(
    new THREE.Vector2(0.8, -18.8),
    new THREE.Vector2(5.2, -21.0),
    new THREE.Vector2(11.4, -24.35)
  );

  const count = 13;
  const slabGeo = new THREE.BoxGeometry(1.02, 0.06, 1.38);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const pt = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.position.set(pt.x, 0.015, pt.y);
    slab.rotation.y = -Math.atan2(tan.y, tan.x);
    slab.receiveShadow = true;
    envGroup.add(slab);
  }
}

function buildManholeCovers(envGroup) {
  const collarMat = new THREE.MeshStandardMaterial({ color: '#919599', roughness: 0.9 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#3b4046', roughness: 0.68, metalness: 0.55 });

  for (const [mx, mz] of [[-13.8, -3.4], [9.4, -15.1], [-2.8, -27.4]]) {
    const g = new THREE.Group();
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.48, 0.025, 16), collarMat);
    collar.position.y = 0.01;
    collar.receiveShadow = true;
    g.add(collar);

    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.032, 16), ironMat);
    lid.position.y = 0.015;
    lid.receiveShadow = true;
    g.add(lid);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 6, 16), ironMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.032;
    g.add(ring);

    g.position.set(mx, 0, mz);
    envGroup.add(g);
  }
}

function buildStreetlights(envGroup) {
  const poleMat = new THREE.MeshStandardMaterial({ color: '#7f878f', roughness: 0.52, metalness: 0.52 });
  const baseMat = new THREE.MeshStandardMaterial({ color: '#929699', roughness: 0.9 });
  const housingMat = new THREE.MeshStandardMaterial({ color: '#586068', roughness: 0.48, metalness: 0.48 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#f5efe2',
    emissive: '#423a2c',
    emissiveIntensity: 0.35,
    roughness: 0.28,
  });

  const positions = [-55.0, -38.5, -21.5, -4.0, 14.5, 32.0];
  for (const lx of positions) {
    const g = new THREE.Group();

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.65, 8), baseMat);
    base.position.y = 0.32;
    base.castShadow = true;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.135, 7.6, 8), poleMat);
    pole.position.y = 3.85;
    pole.castShadow = true;
    g.add(pole);

    const armCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 7.45, 0),
      new THREE.Vector3(0, 8.2, -0.55),
      new THREE.Vector3(0, 8.05, -1.65)
    );
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 10, 0.045, 6, false), poleMat);
    arm.castShadow = true;
    g.add(arm);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.68), housingMat);
    head.position.set(0, 8.05, -1.85);
    head.castShadow = true;
    g.add(head);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.48), glassMat);
    diffuser.position.set(0, 7.95, -1.88);
    g.add(diffuser);

    g.position.set(lx, 0, -24.2);
    envGroup.add(g);
  }
}

function buildCourtyardRailing(envGroup) {
  // Classic Russian low green-painted metal lawn fence along Z = -18.8
  const railMat = new THREE.MeshStandardMaterial({ color: '#395543', roughness: 0.64, metalness: 0.35 });
  const sections = [
    [-25.0, -1.2],
    [3.8, 25.0],
  ];

  const postGeo = new THREE.BoxGeometry(0.055, 0.62, 0.055);
  const diagGeo = new THREE.BoxGeometry(1.48, 0.03, 0.03);
  const postMatrices = [];
  const diagMatrices = [];
  const dummy = new THREE.Object3D();

  for (const [xStart, xEnd] of sections) {
    const len = xEnd - xStart;
    const midX = (xStart + xEnd) / 2;

    for (const ry of [0.16, 0.56]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.038, 0.038), railMat);
      rail.position.set(midX, ry, -18.8);
      rail.castShadow = true;
      envGroup.add(rail);
    }

    const step = 1.45;
    for (let x = xStart; x <= xEnd + 0.05; x += step) {
      dummy.position.set(x, 0.31, -18.8);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());

      if (x + step <= xEnd + 0.1) {
        const cx = x + step / 2;
        for (const sign of [-1, 1]) {
          dummy.position.set(cx, 0.36, -18.8);
          dummy.rotation.set(0, 0, sign * 0.27);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          diagMatrices.push(dummy.matrix.clone());
        }
      }
    }
  }

  const posts = new THREE.InstancedMesh(postGeo, railMat, postMatrices.length);
  for (let i = 0; i < postMatrices.length; i++) posts.setMatrixAt(i, postMatrices[i]);
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = true;
  envGroup.add(posts);

  const diags = new THREE.InstancedMesh(diagGeo, railMat, diagMatrices.length);
  for (let i = 0; i < diagMatrices.length; i++) diags.setMatrixAt(i, diagMatrices[i]);
  diags.instanceMatrix.needsUpdate = true;
  envGroup.add(diags);
}

// ============================================================================
// REALISTIC MULTI-BRANCH TREES & SHRUBS
// ============================================================================

function makeJitteredClusterGeo(radius, detail, seed, stretchX = 1.35, stretchY = 0.65, stretchZ = 1.35) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const rng = createRng(seed);
  for (let i = 0; i < pos.count; i++) {
    const jitter = 0.8 + rng() * 0.42;
    pos.setXYZ(
      i,
      pos.getX(i) * stretchX * jitter,
      pos.getY(i) * stretchY * jitter,
      pos.getZ(i) * stretchZ * jitter
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function makeRealisticPine(x, z, scale = 1.0, seed = 11, radialAOTex = null) {
  const rng = createRng(seed);
  const g = new THREE.Group();
  const barkTex = makeBarkTextures();
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.94,
  });

  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8 * scale, 3.8 * scale),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.62, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.015;
    g.add(ao);
  }

  const trunkH = 5.4 * scale;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06 * scale, 0.21 * scale, trunkH, 8, 4),
    barkMat
  );
  trunk.position.y = trunkH / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const pineMats = ['#1c361b', '#254422', '#2f5229', '#162b16'].map(
    (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88, flatShading: true })
  );

  const boughGeoA = makeJitteredClusterGeo(0.56 * scale, 1, seed + 1, 1.45, 0.58, 1.15);
  const boughGeoB = makeJitteredClusterGeo(0.48 * scale, 1, seed + 2, 1.3, 0.68, 1.3);
  const branchMat = new THREE.MeshStandardMaterial({ color: '#473425', roughness: 0.95 });

  const tiers = 7;
  for (let t = 0; t < tiers; t++) {
    const frac = t / (tiers - 1);
    const tierY = (1.65 + frac * 4.25) * scale;
    const branchesInTier = t < 2 ? 4 : t < 5 ? 4 : t === 5 ? 3 : 2;
    const tierRadius = (1.26 - frac * 0.9) * scale;
    const clusterScale = 1.1 - frac * 0.55;

    for (let b = 0; b < branchesInTier; b++) {
      const ang = (b / branchesInTier) * Math.PI * 2 + t * 0.85 + (rng() - 0.5) * 0.45;
      const r = tierRadius * (0.78 + rng() * 0.35);
      const bx = Math.cos(ang) * r;
      const bz = Math.sin(ang) * r;
      const by = tierY + (rng() - 0.5) * 0.28 * scale;

      const brLen = r * 0.95;
      const br = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02 * scale, 0.045 * scale, brLen, 5),
        branchMat
      );
      br.position.set(bx * 0.48, by - 0.1 * scale, bz * 0.48);
      br.rotation.z = Math.PI / 2 - 0.22;
      br.rotation.y = -ang;
      g.add(br);

      const mat = pineMats[Math.floor(rng() * pineMats.length)];
      const cluster = new THREE.Mesh(b % 2 === 0 ? boughGeoA : boughGeoB, mat);
      cluster.position.set(bx, by, bz);
      cluster.rotation.set((rng() - 0.5) * 0.35, -ang, (rng() - 0.5) * 0.25);
      cluster.scale.setScalar(clusterScale * (0.85 + rng() * 0.3));
      cluster.castShadow = true;
      cluster.receiveShadow = true;
      g.add(cluster);
    }
  }

  const topTuft = new THREE.Mesh(
    makeJitteredClusterGeo(0.42 * scale, 1, seed + 9, 0.85, 1.55, 0.85),
    pineMats[3]
  );
  topTuft.position.y = 6.25 * scale;
  topTuft.castShadow = true;
  g.add(topTuft);

  g.position.set(x, 0, z);
  return g;
}

function makeDeciduousTree(x, z, scale = 1.0, seed = 42, radialAOTex = null) {
  const rng = createRng(seed);
  const g = new THREE.Group();
  const barkTex = makeBarkTextures();
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.94,
  });

  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4 * scale, 4.4 * scale),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.58, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.015;
    g.add(ao);
  }

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14 * scale, 0.23 * scale, 2.4 * scale, 8),
    barkMat
  );
  trunk.position.y = 1.2 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const limbTips = [];
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    const len = (1.45 + rng() * 0.55) * scale;
    const tilt = 0.38 + rng() * 0.24;
    const limb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05 * scale, 0.1 * scale, len, 6),
      barkMat
    );
    const dx = Math.cos(ang) * Math.sin(tilt) * len;
    const dy = Math.cos(tilt) * len;
    const dz = Math.sin(ang) * Math.sin(tilt) * len;
    limb.position.set(dx * 0.5, 2.1 * scale + dy * 0.5, dz * 0.5);
    limb.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(dx, dy, dz).normalize()
    );
    limb.castShadow = true;
    g.add(limb);
    limbTips.push(new THREE.Vector3(dx, 2.1 * scale + dy, dz));
  }

  const leafMats = ['#294521', '#355729', '#416630', '#1f3819'].map(
    (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88, flatShading: true })
  );
  const leafGeo = makeJitteredClusterGeo(0.86 * scale, 1, seed + 7, 1.12, 0.9, 1.12);

  for (let i = 0; i < 16; i++) {
    const tip = limbTips[i % limbTips.length];
    const m = new THREE.Mesh(leafGeo, leafMats[i % leafMats.length]);
    m.position.set(
      tip.x + (rng() - 0.5) * 1.25 * scale,
      tip.y + (rng() - 0.3) * 1.0 * scale,
      tip.z + (rng() - 0.5) * 1.25 * scale
    );
    m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    m.scale.setScalar(0.62 + rng() * 0.5);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  g.position.set(x, 0, z);
  return g;
}

function buildBackgroundBushes(envGroup, radialAOTex) {
  const rng = createRng(808);
  const bushMats = ['#243d1d', '#2e4b24', '#1d3318'].map(
    (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92, flatShading: true })
  );
  const geo = makeJitteredClusterGeo(0.75, 1, 809, 1.3, 0.85, 1.2);

  const spots = [
    [-24, -31.8], [-17, -31.9], [-6, -32.0], [5, -31.8], [10.5, -32.2],
    [16.5, -34.0], [26.0, -34.2], [-22.0, -22.2], [19.5, -22.5],
  ];
  for (const [bx, bz] of spots) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 2.2),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.45, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(bx, 0.014, bz);
    envGroup.add(ao);

    const clusters = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < clusters; k++) {
      const m = new THREE.Mesh(geo, bushMats[Math.floor(rng() * bushMats.length)]);
      m.position.set(bx + (rng() - 0.5) * 1.4, 0.45 + rng() * 0.25, bz + (rng() - 0.5) * 0.9);
      m.scale.setScalar(0.75 + rng() * 0.55);
      m.castShadow = true;
      m.receiveShadow = true;
      envGroup.add(m);
    }
  }
}

// ============================================================================
// DETAILED 2005-ERA CARS & 2 TOUR BUSES (Sky-Reflecting Tinted Glass!)
// ============================================================================

function makeDetailedCar({ color, style = 'sedan', radialAOTex = null }) {
  const g = new THREE.Group();
  const isHatch = style === 'hatch';
  const length = isHatch ? 3.95 : 4.25;
  const width = 1.72;

  const paintMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.26,
    metalness: 0.34,
    envMapIntensity: 1.25,
  });
  const bumperMat = new THREE.MeshStandardMaterial({
    color: '#2a2e34',
    roughness: 0.72,
    metalness: 0.14,
  });
  // Deep blue-slate tinted automotive glass reflecting the golden-hour PMREM sky
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#2c3e52',
    roughness: 0.08,
    metalness: 0.35,
    envMapIntensity: 2.3,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#bcc3ca',
    roughness: 0.28,
    metalness: 0.68,
    envMapIntensity: 1.3,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#eef4fa',
    emissive: '#35383c',
    roughness: 0.14,
    metalness: 0.35,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#b81d1d',
    emissive: '#3a0606',
    roughness: 0.22,
    metalness: 0.28,
  });
  const plateMat = new THREE.MeshStandardMaterial({ color: '#e6e8ea', roughness: 0.58 });

  // Grounded contact shadow under the vehicle
  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(length + 1.0, width + 0.9),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.82, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.016;
    g.add(ao);
  }

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(length - 0.12, 0.22, width - 0.08), bumperMat);
  chassis.position.y = 0.34;
  chassis.castShadow = true;
  g.add(chassis);

  const body = new THREE.Mesh(new THREE.BoxGeometry(length - 0.08, 0.56, width), paintMat);
  body.position.y = 0.66;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  const hoodLen = isHatch ? 1.05 : 1.18;
  const hood = new THREE.Mesh(new THREE.BoxGeometry(hoodLen, 0.14, width - 0.12), paintMat);
  hood.position.set(length / 2 - hoodLen / 2 - 0.08, 0.94, 0);
  hood.rotation.z = -0.09;
  hood.castShadow = true;
  g.add(hood);

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, width + 0.04), bumperMat);
  frontBumper.position.set(length / 2, 0.44, 0);
  frontBumper.castShadow = true;
  g.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, width + 0.04), bumperMat);
  rearBumper.position.set(-length / 2, 0.44, 0);
  rearBumper.castShadow = true;
  g.add(rearBumper);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.72), bumperMat);
  grille.position.set(length / 2 - 0.02, 0.7, 0);
  g.add(grille);

  const plateGeo = new THREE.BoxGeometry(0.03, 0.11, 0.46);
  const fPlate = new THREE.Mesh(plateGeo, plateMat);
  fPlate.position.set(length / 2 + 0.09, 0.44, 0);
  g.add(fPlate);
  const rPlate = new THREE.Mesh(plateGeo, plateMat);
  rPlate.position.set(-length / 2 - 0.09, 0.52, 0);
  g.add(rPlate);

  const cabShape = new THREE.Shape();
  if (isHatch) {
    cabShape.moveTo(-1.72, 0.92);
    cabShape.lineTo(-1.38, 1.46);
    cabShape.lineTo(0.45, 1.46);
    cabShape.lineTo(1.02, 0.92);
  } else {
    cabShape.moveTo(-1.35, 0.92);
    cabShape.lineTo(-0.88, 1.44);
    cabShape.lineTo(0.48, 1.44);
    cabShape.lineTo(1.06, 0.92);
  }
  cabShape.closePath();

  const cabW = width - 0.26;
  const cabinGeo = new THREE.ExtrudeGeometry(cabShape, { depth: cabW, bevelEnabled: false });
  cabinGeo.translate(0, 0, -cabW / 2);
  const cabin = new THREE.Mesh(cabinGeo, paintMat);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  g.add(cabin);

  const glassShape = new THREE.Shape();
  if (isHatch) {
    glassShape.moveTo(-1.62, 0.97);
    glassShape.lineTo(-1.31, 1.40);
    glassShape.lineTo(0.39, 1.40);
    glassShape.lineTo(0.94, 0.97);
  } else {
    glassShape.moveTo(-1.25, 0.97);
    glassShape.lineTo(-0.83, 1.38);
    glassShape.lineTo(0.42, 1.38);
    glassShape.lineTo(0.98, 0.97);
  }
  glassShape.closePath();

  const glassGeo = new THREE.ExtrudeGeometry(glassShape, { depth: cabW + 0.04, bevelEnabled: false });
  glassGeo.translate(0, 0, -(cabW + 0.04) / 2);
  const glassWrap = new THREE.Mesh(glassGeo, glassMat);
  g.add(glassWrap);

  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, cabW - 0.14), glassMat);
  ws.position.set(0.75, 1.19, 0);
  ws.rotation.z = 0.78;
  g.add(ws);

  const rw = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, cabW - 0.16), glassMat);
  rw.position.set(isHatch ? -1.53 : -1.10, 1.19, 0);
  rw.rotation.z = isHatch ? -0.58 : -0.72;
  g.add(rw);

  for (const sz of [-1, 1]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.2), paintMat);
    mirror.position.set(0.58, 0.98, sz * (width / 2 + 0.06));
    mirror.castShadow = true;
    g.add(mirror);
  }

  for (const sz of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.34), headlightMat);
    hl.position.set(length / 2 - 0.02, 0.73, sz);
    g.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.36), tailMat);
    tl.position.set(-length / 2 + 0.02, 0.74, sz);
    g.add(tl);
  }

  const wheelX = isHatch ? 1.2 : 1.32;
  const tireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16);
  const rimGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.235, 12);
  const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.245, 8);
  const wellGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12, 1, false, 0, Math.PI);

  for (const wx of [-wheelX, wheelX]) {
    for (const wz of [-width / 2 + 0.06, width / 2 - 0.06]) {
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(wx, 0.32, wz);
      tire.castShadow = true;
      g.add(tire);

      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.32, wz);
      g.add(rim);

      const hub = new THREE.Mesh(hubGeo, bumperMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.32, wz);
      g.add(hub);

      const well = new THREE.Mesh(wellGeo, bumperMat);
      well.rotation.x = Math.PI / 2;
      well.rotation.z = -Math.PI / 2;
      well.position.set(wx, 0.36, wz * 0.95);
      g.add(well);
    }
  }

  return g;
}

function makeCoachLiveryTexture({ livery = 'submariner', textureUrl = null } = {}) {
  // Seamless 1024x256 full-body European tourist coach flank paint + luggage seams + marker lights
  const W = 1024;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const isDark = livery === 'vdvizhe';

  const drawLivery = (logoImg = null) => {
    ctx.clearRect(0, 0, W, H);

    // 1. Base automotive metallic coach paint gradient
    const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
    if (isDark) {
      baseGrad.addColorStop(0.0, '#16191f');
      baseGrad.addColorStop(0.32, '#0c0d11');
      baseGrad.addColorStop(0.76, '#090a0d');
      baseGrad.addColorStop(1.0, '#181b21');
    } else {
      baseGrad.addColorStop(0.0, '#f4f6f9');
      baseGrad.addColorStop(0.38, '#eceff3');
      baseGrad.addColorStop(0.80, '#dfe4eb');
      baseGrad.addColorStop(1.0, '#ced4dd');
    }
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, W, H);

    // 2. Sweeping Tourismo / Setra livery graphics
    if (isDark) {
      // Dynamic diagonal gold-yellow wrap stripes framing front & rear flanks
      ctx.save();
      const goldGrad = ctx.createLinearGradient(0, 0, W, H);
      goldGrad.addColorStop(0.0, '#f2c632');
      goldGrad.addColorStop(0.5, '#d9a41a');
      goldGrad.addColorStop(1.0, '#f5ce45');

      // Rear sweeping diagonal gold blades (left side of flank)
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.14);
      ctx.lineTo(W * 0.20, H * 0.04);
      ctx.lineTo(W * 0.13, H * 0.84);
      ctx.lineTo(0, H * 0.92);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(242, 198, 50, 0.32)';
      ctx.beginPath();
      ctx.moveTo(W * 0.22, H * 0.04);
      ctx.lineTo(W * 0.26, H * 0.04);
      ctx.lineTo(W * 0.19, H * 0.84);
      ctx.lineTo(W * 0.15, H * 0.84);
      ctx.closePath();
      ctx.fill();

      // Front sweeping diagonal gold accent (right side of flank)
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.moveTo(W * 0.86, H * 0.10);
      ctx.lineTo(W, H * 0.02);
      ctx.lineTo(W, H * 0.42);
      ctx.lineTo(W * 0.80, H * 0.88);
      ctx.lineTo(W * 0.76, H * 0.88);
      ctx.closePath();
      ctx.fill();

      // Crisp gold beltline pinstripe across entire coach flank
      ctx.fillStyle = '#e5b828';
      ctx.fillRect(0, 6, W, 8);
      ctx.fillStyle = '#b98b14';
      ctx.fillRect(0, H - 24, W, 6);
      ctx.restore();
    } else {
      // Sleek pearl-white coach with sweeping navy-blue & ice-silver Tourismo swoosh
      ctx.save();
      const navyGrad = ctx.createLinearGradient(0, 0, W, 0);
      navyGrad.addColorStop(0.0, '#17375c');
      navyGrad.addColorStop(0.5, '#255282');
      navyGrad.addColorStop(1.0, '#183c66');

      // Sweeping lower-rear to upper-front wave swoosh
      ctx.fillStyle = navyGrad;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.56);
      ctx.bezierCurveTo(W * 0.18, H * 0.78, W * 0.42, H * 0.90, W * 0.68, H * 0.82);
      ctx.bezierCurveTo(W * 0.84, H * 0.76, W * 0.94, H * 0.58, W, H * 0.42);
      ctx.lineTo(W, H * 0.64);
      ctx.bezierCurveTo(W * 0.90, H * 0.86, W * 0.70, H * 0.98, W * 0.36, H * 0.98);
      ctx.lineTo(0, H * 0.94);
      ctx.closePath();
      ctx.fill();

      // Secondary crisp sky-silver accent swoosh ribbon
      ctx.fillStyle = '#6da0cc';
      ctx.beginPath();
      ctx.moveTo(0, H * 0.47);
      ctx.bezierCurveTo(W * 0.16, H * 0.68, W * 0.40, H * 0.84, W * 0.72, H * 0.76);
      ctx.bezierCurveTo(W * 0.86, H * 0.71, W * 0.95, H * 0.52, W, H * 0.34);
      ctx.lineTo(W, H * 0.40);
      ctx.bezierCurveTo(W * 0.94, H * 0.56, W * 0.85, H * 0.74, W * 0.70, H * 0.80);
      ctx.bezierCurveTo(W * 0.40, H * 0.88, W * 0.17, H * 0.74, 0, H * 0.53);
      ctx.closePath();
      ctx.fill();

      // Subtle navy top beltline pin-stripe under panoramic glass
      ctx.fillStyle = '#1e4672';
      ctx.fillRect(0, 4, W, 9);
      ctx.restore();
    }

    // 3. Seamless painted brand logo integrated directly into the coach body paint
    if (logoImg) {
      ctx.save();
      if (isDark) {
        // Crop inner 86% to trim outer grey corners and blend gold artwork seamlessly onto obsidian black
        const sx = logoImg.width * 0.05;
        const sy = logoImg.height * 0.06;
        const sw = logoImg.width * 0.90;
        const sh = logoImg.height * 0.88;
        const destH = H * 0.74;
        const destW = Math.min(W * 0.50, destH * (sw / sh));
        const dx = (W - destW) / 2;
        const dy = (H - destH) / 2 - 4;
        ctx.globalCompositeOperation = 'lighten';
        ctx.drawImage(logoImg, sx, sy, sw, sh, dx, dy, destW, destH);
      } else {
        // Crop the middle vertical band containing the helmet + SUBMARINER lettering;
        // 'multiply' makes the white background 100% invisible on pearl-white paint!
        const sx = logoImg.width * 0.03;
        const sy = logoImg.height * 0.35;
        const sw = logoImg.width * 0.94;
        const sh = logoImg.height * 0.30;
        const destW = W * 0.52;
        const destH = Math.min(H * 0.56, destW * (sh / sw));
        const dx = (W - destW) / 2 - 12;
        const dy = H * 0.16;
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(logoImg, sx, sy, sw, sh, dx, dy, destW, destH);
      }
      ctx.restore();
    } else {
      // Crisp immediate vector fallback while PNG finishes loading
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (isDark) {
        ctx.fillStyle = '#f0c430';
        ctx.font = 'bold 74px sans-serif';
        ctx.fillText('В ДВИЖЕ', W * 0.5, H * 0.48);
      } else {
        ctx.fillStyle = '#182433';
        ctx.font = 'bold 64px sans-serif';
        ctx.fillText('SUBMARINER', W * 0.5, H * 0.42);
      }
      ctx.restore();
    }

    // 4. Realistic vertical luggage-compartment door seams, rub-rail & recessed latch handles
    ctx.save();
    const seamDark = isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(26, 34, 44, 0.36)';
    const seamHi = isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.55)';

    // Horizontal luggage bay top crease line
    ctx.fillStyle = seamDark;
    ctx.fillRect(W * 0.24, H * 0.28, W * 0.52, 2);
    ctx.fillStyle = seamHi;
    ctx.fillRect(W * 0.24, H * 0.28 + 2, W * 0.52, 1.5);

    // Vertical luggage-bay door seams (between rear and front wheel arches)
    const baySeams = [0.24, 0.37, 0.50, 0.63, 0.76];
    for (const u of baySeams) {
      const sx = Math.round(u * W);
      ctx.fillStyle = seamDark;
      ctx.fillRect(sx, H * 0.28, 2.5, H * 0.68);
      ctx.fillStyle = seamHi;
      ctx.fillRect(sx + 2.5, H * 0.28, 1.5, H * 0.68);
    }

    // Recessed dark latch handles centered near bottom of each luggage bay
    for (let i = 0; i < baySeams.length - 1; i++) {
      const mx = ((baySeams[i] + baySeams[i + 1]) / 2) * W;
      ctx.fillStyle = isDark ? '#2a2e36' : '#2c333b';
      ctx.fillRect(mx - 12, H * 0.80, 24, 9);
      ctx.fillStyle = isDark ? '#060708' : '#14181d';
      ctx.fillRect(mx - 9, H * 0.815, 18, 5);
    }

    // Glowing amber LED side marker lights along lower skirt
    const markerUs = [0.06, 0.31, 0.50, 0.69, 0.93];
    for (const u of markerUs) {
      const mx = u * W;
      const my = H * 0.90;
      ctx.fillStyle = '#22262b';
      ctx.fillRect(mx - 11, my - 5, 22, 10);
      ctx.fillStyle = '#ff9d1c';
      ctx.fillRect(mx - 8, my - 3, 16, 6);
      ctx.fillStyle = '#ffe08a';
      ctx.fillRect(mx - 4, my - 1.5, 8, 3);
    }
    ctx.restore();

    tex.needsUpdate = true;
  };

  drawLivery(null);

  if (textureUrl && typeof Image !== 'undefined') {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => drawLivery(img);
    img.src = textureUrl;
  }

  return tex;
}

function makeTourBus({
  livery = 'submariner',
  bodyColor = null,
  textureUrl = null,
  radialAOTex = null,
} = {}) {
  // Sculpted 11.5m European Tourist Coach (Mercedes Tourismo / Setra style)
  // Length along X (+X = Front, -X = Rear), width along Z (W = 2.52m), height H = 3.42m
  const g = new THREE.Group();
  const L = 11.5;
  const W = 2.52;
  const H = 3.40;
  const halfL = L / 2; // 5.75
  const halfW = W / 2; // 1.26
  const isDark = livery === 'vdvizhe';

  const paintHex = bodyColor ?? (isDark ? '#111318' : '#eceff3');
  const bodyMat = new THREE.MeshStandardMaterial({
    color: paintHex,
    roughness: isDark ? 0.22 : 0.24,
    metalness: isDark ? 0.26 : 0.18,
    envMapIntensity: 1.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#1f2328',
    roughness: 0.68,
    metalness: 0.22,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cfd6de',
    roughness: 0.18,
    metalness: 0.85,
    envMapIntensity: 1.6,
  });
  // Deep blue-slate panoramic coach glass reflecting the bright daylight sky
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#1b2b3b',
    roughness: 0.06,
    metalness: 0.38,
    envMapIntensity: 2.3,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#17191d', roughness: 0.90 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: '#c8cfd6',
    roughness: 0.22,
    metalness: 0.78,
    envMapIntensity: 1.5,
  });
  const wheelWellMat = new THREE.MeshStandardMaterial({ color: '#0d0f12', roughness: 0.96 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#f5f9ff',
    emissive: '#6e7b88',
    emissiveIntensity: 0.55,
    roughness: 0.10,
    metalness: 0.30,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#d8ecff',
    emissiveIntensity: 0.85,
    roughness: 0.12,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#cc1f1f',
    emissive: '#580a0a',
    emissiveIntensity: 0.55,
    roughness: 0.18,
    metalness: 0.25,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#e88b18',
    emissive: '#6e3b05',
    emissiveIntensity: 0.45,
    roughness: 0.22,
  });

  // Ground contact ambient occlusion shadow
  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(L + 1.8, W + 1.4),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.84, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.018;
    g.add(ao);
  }

  // 1. SCULPTED COACH BODY SHELL (ExtrudeGeometry side profile with wheel-arch cutouts,
  //    aerodynamic sloped front nose, beveled roofline & chamfered rear transom)
  const rearWheelX = -3.35;
  const frontWheelX = 3.55;
  const archR = 0.62;
  const archCY = 0.48;
  const sillY = 0.42;

  const profile = new THREE.Shape();
  profile.moveTo(-halfL + 0.06, sillY + 0.06);
  // Rear lower skirt up to rear wheel arch
  profile.lineTo(rearWheelX - archR, sillY);
  profile.absarc(rearWheelX, archCY, archR, Math.PI, 0, true);
  // Mid luggage-bay sill between rear and front axles
  profile.lineTo(frontWheelX - archR, sillY);
  profile.absarc(frontWheelX, archCY, archR, Math.PI, 0, true);
  // Front overhang & rounded aerodynamic nose bumper
  profile.lineTo(halfL - 0.18, sillY + 0.02);
  profile.quadraticCurveTo(halfL + 0.04, sillY + 0.06, halfL + 0.04, 0.72);
  profile.lineTo(halfL + 0.02, 1.24);
  // Sloped panoramic windshield & curved upper brow
  profile.quadraticCurveTo(halfL - 0.06, 2.08, halfL - 0.34, 2.94);
  profile.quadraticCurveTo(halfL - 0.46, H - 0.02, halfL - 0.92, H);
  // Subtle crowned roofline back to rear chamfer
  profile.lineTo(-halfL + 0.42, H);
  profile.quadraticCurveTo(-halfL + 0.06, H - 0.02, -halfL + 0.02, H - 0.36);
  // Slightly tapered rear engine transom
  profile.lineTo(-halfL, 0.85);
  profile.quadraticCurveTo(-halfL, sillY + 0.06, -halfL + 0.06, sillY + 0.06);

  const extrudeDepth = W - 0.16; // 2.36m + 2 * 0.08 bevel = 2.52m exact coach width
  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.065,
    bevelSegments: 4,
    curveSegments: 16,
  });
  bodyGeo.translate(0, 0, -extrudeDepth / 2);
  bodyGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  g.add(bodyMesh);

  // Dark underbody chassis & recessed wheel-well liners behind the wheel cutouts
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(L - 0.4, 0.24, W - 0.36), wheelWellMat);
  chassis.position.set(0, 0.46, 0);
  g.add(chassis);

  const wellGeo = new THREE.CylinderGeometry(archR - 0.02, archR - 0.02, W - 0.18, 18, 1, false, -Math.PI / 2, Math.PI);
  for (const wx of [rearWheelX, frontWheelX]) {
    const well = new THREE.Mesh(wellGeo, wheelWellMat);
    well.rotation.x = -Math.PI / 2;
    well.position.set(wx, archCY, 0);
    g.add(well);
  }

  // 2. SEAMLESS FULL-BODY LIVERY PAINT FLANKS (flush with sculpted side skin, wheel-arch cutouts!)
  //    NO protruding rectangle sticker board — painted directly onto the full coach flank!
  const liveryTex = makeCoachLiveryTexture({ livery, textureUrl });
  const liveryMat = new THREE.MeshStandardMaterial({
    map: liveryTex,
    roughness: isDark ? 0.22 : 0.25,
    metalness: isDark ? 0.24 : 0.16,
    envMapIntensity: 1.3,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const flankXMin = -halfL + 0.12;
  const flankXMax = halfL - 0.24;
  const flankYMin = sillY + 0.03;
  const flankYMax = 1.86;

  const flankShape = new THREE.Shape();
  flankShape.moveTo(flankXMin, flankYMin);
  flankShape.lineTo(rearWheelX - archR - 0.02, flankYMin);
  flankShape.absarc(rearWheelX, archCY, archR + 0.02, Math.PI, 0, true);
  flankShape.lineTo(frontWheelX - archR - 0.02, flankYMin);
  flankShape.absarc(frontWheelX, archCY, archR + 0.02, Math.PI, 0, true);
  flankShape.lineTo(flankXMax, flankYMin);
  flankShape.lineTo(flankXMax, flankYMax);
  flankShape.lineTo(flankXMin, flankYMax);
  flankShape.closePath();

  const makeFlankMesh = (sideZ) => {
    const geo = new THREE.ShapeGeometry(flankShape, 16);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      // Both +Z and -Z sides read cleanly left-to-right from the outside!
      const u = sideZ > 0
        ? (px - flankXMin) / (flankXMax - flankXMin)
        : (flankXMax - px) / (flankXMax - flankXMin);
      const v = (py - flankYMin) / (flankYMax - flankYMin);
      uv.setXY(i, u, v);
    }
    uv.needsUpdate = true;

    const mesh = new THREE.Mesh(geo, liveryMat);
    if (sideZ < 0) {
      // Flip triangle winding so normal faces -Z cleanly while keeping exact world X coordinates
      const idx = geo.index;
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        idx.setX(i + 1, c);
        idx.setX(i + 2, b);
      }
      idx.needsUpdate = true;
      geo.computeVertexNormals();
    }
    mesh.position.z = sideZ * (halfW + 0.004);
    mesh.receiveShadow = true;
    return mesh;
  };

  g.add(makeFlankMesh(1));
  g.add(makeFlankMesh(-1));

  // 3. RECESSED PANORAMIC SIDE WINDOW BAND + ANGLED FRONT PASSENGER DOOR GLASS + SLIM PILLARS
  const winShape = new THREE.Shape();
  winShape.moveTo(-halfL + 0.28, 1.90);
  winShape.lineTo(halfL - 0.42, 1.90);
  winShape.quadraticCurveTo(halfL - 0.30, 2.48, halfL - 0.56, 3.04);
  winShape.lineTo(-halfL + 0.34, 3.04);
  winShape.closePath();

  const winFrameMat = new THREE.MeshStandardMaterial({ color: '#14171c', roughness: 0.55, metalness: 0.25 });

  for (const sz of [-1, 1]) {
    // Dark window surround backing
    const winGeo = new THREE.ShapeGeometry(winShape, 12);
    if (sz < 0) {
      const idx = winGeo.index;
      for (let i = 0; i < idx.count; i += 3) {
        const b = idx.getX(i + 1);
        const c = idx.getX(i + 2);
        idx.setX(i + 1, c);
        idx.setX(i + 2, b);
      }
      idx.needsUpdate = true;
      winGeo.computeVertexNormals();
    }
    const winBand = new THREE.Mesh(winGeo, glassMat);
    winBand.position.z = sz * (halfW + 0.008);
    g.add(winBand);

    // Slim glossy dark vertical window pillars
    for (const px of [-4.15, -2.55, -0.95, 0.65, 2.25, 3.85]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.15, 0.025), winFrameMat);
      pil.position.set(px, 2.47, sz * (halfW + 0.014));
      g.add(pil);
    }

    // Top & bottom black rubber window trim strips
    const topTrim = new THREE.Mesh(new THREE.BoxGeometry(L - 0.92, 0.045, 0.026), winFrameMat);
    topTrim.position.set(-0.14, 3.05, sz * (halfW + 0.012));
    g.add(topTrim);
    const botTrim = new THREE.Mesh(new THREE.BoxGeometry(L - 0.72, 0.045, 0.026), winFrameMat);
    botTrim.position.set(-0.06, 1.89, sz * (halfW + 0.012));
    g.add(botTrim);
  }

  // Iconic angled front passenger entry door glass (curb side +Z, ahead of front wheel)
  const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.38, 0.028), glassMat);
  doorGlass.position.set(4.62, 1.38, halfW + 0.010);
  g.add(doorGlass);
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.44, 0.020), winFrameMat);
  doorFrame.position.set(4.62, 1.38, halfW + 0.006);
  g.add(doorFrame);

  // 4. SLOPED PANORAMIC FRONT WINDSHIELD + WIPERS + SCULPTED FRONT FASCIA
  const wsPitch = 0.195; // Matches sloped front nose contour
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.72, W - 0.24), glassMat);
  frontGlass.position.set(halfL - 0.14, 2.18, 0);
  frontGlass.rotation.z = wsPitch;
  g.add(frontGlass);

  // Dark upper destination display header behind top of windshield
  const destBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.20, W - 0.42), winFrameMat);
  destBar.position.set(halfL - 0.26, 2.86, 0);
  destBar.rotation.z = wsPitch;
  g.add(destBar);

  // Twin pantograph windshield wipers parked at base of windshield
  for (const wz of [-0.52, 0.48]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, 0.88), trimMat);
    wiper.position.set(halfL + 0.03, 1.36, wz);
    wiper.rotation.x = 0.08;
    g.add(wiper);
  }

  // Sculpted front bumper, dark lower air-intake grille & chrome coach emblem bar
  const fBumper = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, W + 0.02), isDark ? trimMat : bodyMat);
  fBumper.position.set(halfL + 0.01, 0.62, 0);
  g.add(fBumper);

  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 1.24), trimMat);
  frontGrille.position.set(halfL + 0.06, 0.94, 0);
  g.add(frontGrille);

  const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 1.48), chromeMat);
  chromeBar.position.set(halfL + 0.07, 1.12, 0);
  g.add(chromeBar);

  // Sculpted twin headlight + LED DRL + lower foglight clusters
  for (const sz of [-1, 1]) {
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.48), winFrameMat);
    hlHousing.position.set(halfL + 0.04, 0.94, sz * 0.92);
    g.add(hlHousing);

    const hlLens = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.38), headlightMat);
    hlLens.position.set(halfL + 0.05, 0.96, sz * 0.92);
    g.add(hlLens);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.035, 0.40), drlMat);
    drl.position.set(halfL + 0.055, 0.85, sz * 0.92);
    g.add(drl);

    const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 10), headlightMat);
    fog.rotation.z = Math.PI / 2;
    fog.position.set(halfL + 0.07, 0.60, sz * 0.88);
    g.add(fog);
  }

  // 5. TWIN HANGING CURVED-ARM AERODYNAMIC COACH MIRRORS
  for (const sz of [-1, 1]) {
    const mirrorCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(halfL - 0.36, 2.74, sz * (halfW - 0.02)),
      new THREE.Vector3(halfL + 0.16, 2.78, sz * (halfW + 0.18)),
      new THREE.Vector3(halfL + 0.38, 2.52, sz * (halfW + 0.22)),
      new THREE.Vector3(halfL + 0.40, 2.26, sz * (halfW + 0.20)),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(mirrorCurve, 12, 0.024, 6, false), trimMat);
    arm.castShadow = true;
    g.add(arm);

    const mirHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.40, 0.17), isDark ? trimMat : bodyMat);
    mirHead.position.set(halfL + 0.40, 2.12, sz * (halfW + 0.20));
    mirHead.castShadow = true;
    g.add(mirHead);

    const mirGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.34), glassMat);
    mirGlass.rotation.y = -Math.PI / 2;
    mirGlass.position.set(halfL + 0.325, 2.12, sz * (halfW + 0.20));
    g.add(mirGlass);
  }

  // 6. REAR FASCIA: Tinted upper window, engine louver grille & sculpted red/amber taillights
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.88, W - 0.36), glassMat);
  rearGlass.position.set(-halfL - 0.01, 2.54, 0);
  g.add(rearGlass);

  // Rear engine louver grille
  const louverBack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 1.38), winFrameMat);
  louverBack.position.set(-halfL - 0.01, 1.18, 0);
  g.add(louverBack);
  for (let ly = 0.94; ly <= 1.42; ly += 0.09) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.03, 1.30), trimMat);
    slat.position.set(-halfL - 0.02, ly, 0);
    g.add(slat);
  }

  const rBumper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, W + 0.02), trimMat);
  rBumper.position.set(-halfL - 0.02, 0.58, 0);
  g.add(rBumper);

  for (const sz of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.24), tailMat);
    tl.position.set(-halfL - 0.02, 1.24, sz * 1.02);
    g.add(tl);

    const turn = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, 0.22), amberMat);
    turn.position.set(-halfL - 0.025, 1.54, sz * 1.02);
    g.add(turn);
  }

  // 7. STREAMLINED AERODYNAMIC ROOFTOP AC POD (sloped front/rear fairing + intake vents)
  const acShape = new THREE.Shape();
  acShape.moveTo(-2.1, 0);
  acShape.lineTo(2.1, 0);
  acShape.quadraticCurveTo(1.85, 0.26, 1.35, 0.28);
  acShape.lineTo(-1.45, 0.28);
  acShape.quadraticCurveTo(-1.90, 0.26, -2.1, 0);
  const acGeo = new THREE.ExtrudeGeometry(acShape, {
    depth: 1.52,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 3,
  });
  acGeo.translate(0, 0, -0.76);
  const acPod = new THREE.Mesh(acGeo, bodyMat);
  acPod.position.set(0.25, H + 0.03, 0);
  acPod.castShadow = true;
  g.add(acPod);

  for (const vx of [-0.65, 0.65]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.03, 1.05), trimMat);
    vent.position.set(0.25 + vx, H + 0.34, 0);
    g.add(vent);
  }

  // 8. DEEP 3D COACH TIRES + RECESSED METALLIC 6-LUG RIMS & HUBS
  const tireCylGeo = new THREE.CylinderGeometry(0.49, 0.49, 0.30, 22);
  const sidewallGeo = new THREE.TorusGeometry(0.39, 0.10, 8, 22);
  const rimDishGeo = new THREE.CylinderGeometry(0.29, 0.27, 0.08, 18);
  const hubGeo = new THREE.CylinderGeometry(0.10, 0.11, 0.12, 12);
  const lugGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6);

  for (const wx of [rearWheelX, frontWheelX]) {
    for (const sz of [-1, 1]) {
      const wg = new THREE.Group();
      wg.position.set(wx, archCY, sz * (halfW - 0.14));

      const tire = new THREE.Mesh(tireCylGeo, tireMat);
      tire.rotation.x = Math.PI / 2;
      tire.castShadow = true;
      wg.add(tire);

      const sidewall = new THREE.Mesh(sidewallGeo, tireMat);
      sidewall.position.z = sz * 0.10;
      wg.add(sidewall);

      const rim = new THREE.Mesh(rimDishGeo, rimMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.z = sz * 0.11;
      wg.add(rim);

      const hub = new THREE.Mesh(hubGeo, chromeMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.z = sz * 0.12;
      wg.add(hub);

      // 6-lug coach wheel bolts
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const lug = new THREE.Mesh(lugGeo, trimMat);
        lug.rotation.x = Math.PI / 2;
        lug.position.set(Math.cos(ang) * 0.175, Math.sin(ang) * 0.175, sz * 0.145);
        wg.add(lug);
      }

      g.add(wg);
    }
  }

  return g;
}

// ============================================================================
// ZONE 1 (FAR LEFT) & ZONE 3 (OKKERVIL RIVER, BRIDGE, HANGAR, PARK & TOWERS)
// ============================================================================

// Straight North-South Okkervil River centerline (Real Yandex Map geometry):
// Centered at X = +77.0 (14m wide water: X ∈ [+70.0, +84.0]), z_three ∈ [-95, +95],
// running strictly perpendicular to the parking lot & Klochkov per. / Ledovy bridge
const OKKERVIL_CENTER_X = 77.0;

function riverCenterX(_z) {
  return OKKERVIL_CENTER_X;
}

function makeCorrugatedMetalTextures(baseHex = '#27598a', repeatX = 12, repeatY = 1, seed = 1401) {
  const size = 256;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(seed);
  dCtx.fillStyle = baseHex;
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Vertical trapezoidal corrugation ribs
  const ribs = 16;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    const g = dCtx.createLinearGradient(x, 0, x + ribW, 0);
    g.addColorStop(0.0, 'rgba(0,0,0,0.28)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.04)');
    g.addColorStop(0.82, 'rgba(0,0,0,0.22)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.32)');
    dCtx.fillStyle = g;
    dCtx.fillRect(x, 0, ribW, size);

    const bg = bCtx.createLinearGradient(x, 0, x + ribW, 0);
    bg.addColorStop(0.0, '#2a2a2a');
    bg.addColorStop(0.25, '#dcdcdc');
    bg.addColorStop(0.65, '#c8c8c8');
    bg.addColorStop(0.88, '#383838');
    bg.addColorStop(1.0, '#242424');
    bCtx.fillStyle = bg;
    bCtx.fillRect(x, 0, ribW, size);
  }

  // Subtle bottom dust & weathering streaks
  const grime = dCtx.createLinearGradient(0, size * 0.72, 0, size);
  grime.addColorStop(0.0, 'rgba(58, 52, 44, 0)');
  grime.addColorStop(1.0, 'rgba(58, 52, 44, 0.34)');
  dCtx.fillStyle = grime;
  dCtx.fillRect(0, size * 0.72, size, size * 0.28);

  for (let i = 0; i < 45; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    dCtx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(20,24,30,0.08)';
    dCtx.fillRect(sx, sy, 2 + rng() * 6, 10 + rng() * 32);
  }

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  return { map, bumpMap };
}

function makeBillboardTexture() {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Telegram channel "Да, Антиосов" billboard graphic (text + Telegram logo)
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0.0, '#0f253d');
  bg.addColorStop(0.55, '#173d66');
  bg.addColorStop(1.0, '#0c1d30');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle diagonal light beam
  ctx.fillStyle = 'rgba(42, 171, 238, 0.14)';
  ctx.beginPath();
  ctx.moveTo(W * 0.55, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, H);
  ctx.lineTo(W * 0.35, H);
  ctx.closePath();
  ctx.fill();

  // Bottom accent strip
  ctx.fillStyle = '#2AABEE';
  ctx.fillRect(0, H - 14, W, 14);

  // Crisp Telegram circular logo on the left
  const lx = 96;
  const ly = H * 0.48;
  const lr = 58;
  const tgGrad = ctx.createLinearGradient(lx, ly - lr, lx, ly + lr);
  tgGrad.addColorStop(0, '#37aee2');
  tgGrad.addColorStop(1, '#1e96c8');
  ctx.fillStyle = tgGrad;
  ctx.beginPath();
  ctx.arc(lx, ly, lr, 0, Math.PI * 2);
  ctx.fill();

  // White paper plane inside Telegram circle
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(lx - 32, ly + 1);
  ctx.lineTo(lx + 27, ly - 23);
  ctx.lineTo(lx + 17, ly + 26);
  ctx.lineTo(lx - 1, ly + 13);
  ctx.lineTo(lx - 12, ly + 23);
  ctx.lineTo(lx - 10, ly + 7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d2eaf7';
  ctx.beginPath();
  ctx.moveTo(lx - 10, ly + 7);
  ctx.lineTo(lx + 18, ly - 15);
  ctx.lineTo(lx - 1, ly + 13);
  ctx.closePath();
  ctx.fill();

  // Channel label + Title + handle
  ctx.fillStyle = '#7dd3fc';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('TELEGRAM-КАНАЛ', 176, 76);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px sans-serif';
  ctx.fillText('Да, Антиосов', 174, 134);

  ctx.fillStyle = '#bae6fd';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('@antiosov', 176, 178);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeWaterBumpTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rng = createRng(7711);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 6 + rng() * 22;
    const ry = 2 + rng() * 6;
    const bright = rng() > 0.5;
    const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
    g.addColorStop(0, bright ? 'rgba(210,210,210,0.28)' : 'rgba(45,45,45,0.28)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 14);
  return tex;
}

function buildBlueConstructionFence(aoTex) {
  // Zone 1 iconic blue corrugated metal construction fence along z_three = -32, X ∈ [-62, -26]
  const group = new THREE.Group();
  const xMin = -62;
  const xMax = -26;
  const len = xMax - xMin;
  const midX = (xMin + xMax) / 2;
  const zPos = -32.0;
  const fenceH = 2.35;

  const metalTex = makeCorrugatedMetalTextures('#245a92', 14, 1, 1405);
  const sheetMat = new THREE.MeshStandardMaterial({
    map: metalTex.map,
    bumpMap: metalTex.bumpMap,
    bumpScale: 0.06,
    roughness: 0.46,
    metalness: 0.42,
    envMapIntensity: 1.1,
  });
  const postMat = new THREE.MeshStandardMaterial({ color: '#47525e', roughness: 0.62, metalness: 0.55 });
  const baseBlockMat = new THREE.MeshStandardMaterial({ color: '#8f908c', roughness: 0.92 });

  addGroundAOStrip(group, aoTex, midX, zPos + 0.15, len + 1.0, 1.5, 0, 0.72, 0.013);

  // Main continuous corrugated blue sheet wall
  const wall = new THREE.Mesh(new THREE.BoxGeometry(len, fenceH, 0.08), sheetMat);
  wall.position.set(midX, fenceH / 2 + 0.08, zPos);
  wall.castShadow = true;
  wall.receiveShadow = true;
  group.add(wall);

  // Top galvanized trim cap
  const cap = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.06, 0.12), postMat);
  cap.position.set(midX, fenceH + 0.11, zPos);
  group.add(cap);

  // Steel posts & concrete ФБС footing blocks every 3m
  const postGeo = new THREE.BoxGeometry(0.10, fenceH + 0.18, 0.12);
  const blockGeo = new THREE.BoxGeometry(0.55, 0.34, 0.44);
  for (let x = xMin; x <= xMax + 0.05; x += 3.0) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(x, (fenceH + 0.18) / 2, zPos - 0.04);
    post.castShadow = true;
    group.add(post);

    const block = new THREE.Mesh(blockGeo, baseBlockMat);
    block.position.set(x, 0.17, zPos);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);
  }

  return group;
}

function buildStreetBillboard(x, z, rotY, radialAOTex) {
  // Classic 6x3m Russian roadside billboard on grey steel monopole
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#6b737c', roughness: 0.52, metalness: 0.55 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#394048', roughness: 0.58, metalness: 0.45 });
  const adMat = new THREE.MeshStandardMaterial({ map: makeBillboardTexture(), roughness: 0.44 });
  const backMat = new THREE.MeshStandardMaterial({ color: '#7d838a', roughness: 0.72, metalness: 0.25 });

  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 2.8),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.6, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.015;
    g.add(ao);
  }

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 1.15), new THREE.MeshStandardMaterial({ color: '#8e908e', roughness: 0.9 }));
  base.position.y = 0.275;
  base.castShadow = true;
  g.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 5.2, 10), steelMat);
  pole.position.y = 2.6;
  pole.castShadow = true;
  g.add(pole);

  const boardW = 6.0;
  const boardH = 3.0;
  const boardY = 6.35;
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(boardW + 0.24, boardH + 0.24, 0.24), frameMat);
  boardFrame.position.y = boardY;
  boardFrame.castShadow = true;
  g.add(boardFrame);

  const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), adMat);
  frontFace.position.set(0, boardY, 0.13);
  g.add(frontFace);

  const backFace = new THREE.Mesh(new THREE.PlaneGeometry(boardW, boardH), backMat);
  backFace.position.set(0, boardY, -0.13);
  backFace.rotation.y = Math.PI;
  g.add(backFace);

  // Top floodlight arms illuminating the billboard
  for (const lx of [-1.8, 0, 1.8]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.85), steelMat);
    arm.position.set(lx, boardY + boardH / 2 + 0.14, 0.45);
    g.add(arm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.18), frameMat);
    lamp.position.set(lx, boardY + boardH / 2 + 0.14, 0.88);
    g.add(lamp);
  }

  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  return g;
}

function buildFloodlightMast(x, z, radialAOTex) {
  // Tall twin-head parking lot floodlight mast (Zone 3: X = +26, +44, +58, z_three = -18.6)
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: '#8f9295', roughness: 0.9 });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#838c94', roughness: 0.48, metalness: 0.58 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#464e56', roughness: 0.46, metalness: 0.52 });
  const lensMat = new THREE.MeshStandardMaterial({
    color: '#f2f0e6',
    emissive: '#4d4638',
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });

  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 2.4),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.58, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.015;
    g.add(ao);
  }

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.72, 8), baseMat);
  pedestal.position.y = 0.36;
  pedestal.castShadow = true;
  g.add(pedestal);

  const mastH = 11.4;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, mastH, 10), poleMat);
  pole.position.y = mastH / 2 + 0.35;
  pole.castShadow = true;
  g.add(pole);

  // T-crossbar at top
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.11, 0.11), poleMat);
  crossbar.position.set(0, mastH + 0.25, 0.12);
  crossbar.castShadow = true;
  g.add(crossbar);

  // Twin floodlight heads angled toward the parking lot (+Z)
  for (const sx of [-0.78, 0.78]) {
    const fixture = new THREE.Group();
    fixture.position.set(sx, mastH + 0.22, 0.28);
    fixture.rotation.x = 0.52;

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.22, 0.44), headMat);
    housing.castShadow = true;
    fixture.add(housing);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.34), lensMat);
    lens.position.y = -0.10;
    fixture.add(lens);

    g.add(fixture);
  }

  g.position.set(x, 0, z);
  return g;
}

function buildSportsHangar(aoTex) {
  // Grey corrugated metal sports hangar / ice rink set back at (28, 0, -48) for a clean open view of bridge & river
  const g = new THREE.Group();
  const W = 24.0;
  const D = 10.2;
  const wallH = 6.8;
  const archRise = 1.9;

  const metalTex = makeCorrugatedMetalTextures('#7e868f', 10, 2, 1411);
  const wallMat = new THREE.MeshStandardMaterial({
    map: metalTex.map,
    bumpMap: metalTex.bumpMap,
    bumpScale: 0.045,
    roughness: 0.54,
    metalness: 0.38,
    envMapIntensity: 1.05,
  });
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#565d66', roughness: 0.86 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#454d56', roughness: 0.55, metalness: 0.48 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#6b737c', roughness: 0.58, metalness: 0.42 });
  const glassMat = makeArchitecturalGlassMat('#32485e', 0.10, 0.34);

  addGroundAOStrip(g, aoTex, 0, D / 2 + 0.5, W + 2.2, 2.2, 0, 0.78, 0.015);
  addGroundAOStrip(g, aoTex, -W / 2 - 0.5, 0, D + 1.8, 1.8, Math.PI / 2, 0.65, 0.015);
  addGroundAOStrip(g, aoTex, W / 2 + 0.5, 0, D + 1.8, 1.8, Math.PI / 2, 0.65, 0.015);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 1.4, D + 0.2), plinthMat);
  plinth.position.y = 0.7;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const body = new THREE.Mesh(new THREE.BoxGeometry(W, wallH - 1.4, D), wallMat);
  body.position.y = 1.4 + (wallH - 1.4) / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Gently arched hangar barrel roof extruded along X
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-D / 2 - 0.35, 0);
  roofShape.quadraticCurveTo(0, archRise * 2.0, D / 2 + 0.35, 0);
  roofShape.lineTo(D / 2 + 0.35, 0.25);
  roofShape.quadraticCurveTo(0, archRise * 2.0 + 0.25, -D / 2 - 0.35, 0.25);
  roofShape.closePath();

  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: W + 0.5, bevelEnabled: false });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-(W + 0.5) / 2, wallH - 0.05, 0);
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  g.add(roof);

  // Horizontal structural accent fascia band & clerestory ribbon windows along front (+Z)
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, 0.32, D + 0.3), trimMat);
  fascia.position.y = wallH - 0.12;
  g.add(fascia);

  const clerestory = new THREE.Mesh(new THREE.BoxGeometry(W - 2.4, 1.15, 0.12), glassMat);
  clerestory.position.set(0, 5.15, D / 2 + 0.03);
  g.add(clerestory);

  for (let px = -10.0; px <= 10.0; px += 4.0) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 0.16), trimMat);
    mullion.position.set(px, 5.15, D / 2 + 0.05);
    g.add(mullion);
  }

  // Front entrance vestibule
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.0, 1.3), trimMat);
  lobby.position.set(-4.5, 1.5, D / 2 + 0.65);
  lobby.castShadow = true;
  g.add(lobby);

  const lobbyGlass = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.08), glassMat);
  lobbyGlass.position.set(-4.5, 1.35, D / 2 + 1.31);
  g.add(lobbyGlass);

  // Rooftop ventilation cowls
  for (const vx of [-7, 0, 7]) {
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.85, 8), trimMat);
    cowl.position.set(vx, wallH + archRise + 0.45, 0);
    cowl.castShadow = true;
    g.add(cowl);
  }

  g.position.set(28, 0, -48);
  return g;
}

function buildTireRing(x, z, radialAOTex) {
  // Distinctive ring of black rubber tires along наб. РЕКИ ОККЕРВИЛЬ at (X = +62.5, z_three = +14.0)
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: '#1b1e22', roughness: 0.92, metalness: 0.04 });
  const innerMat = new THREE.MeshStandardMaterial({ color: '#3b3e38', roughness: 0.96 });

  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 5.6),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.68, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.015;
    g.add(ao);
  }

  // Subtle dark gravel/earth disc inside the tire ring
  const core = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, 0.06, 20), innerMat);
  core.position.y = 0.03;
  core.receiveShadow = true;
  g.add(core);

  const count = 14;
  const ringR = 1.92;
  const tireGeo = new THREE.TorusGeometry(0.32, 0.13, 10, 18);
  const rng = createRng(6106);

  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.x = Math.PI / 2 + (rng() - 0.5) * 0.08;
    tire.position.set(
      Math.cos(ang) * ringR + (rng() - 0.5) * 0.05,
      0.135,
      Math.sin(ang) * ringR + (rng() - 0.5) * 0.05
    );
    tire.castShadow = true;
    tire.receiveShadow = true;
    g.add(tire);
  }

  g.position.set(x, 0, z);
  return g;
}

function buildOkkervilRiver(envGroup, radialAOTex) {
  // Bright blue-teal reflective Okkervil River channel (Real Yandex Map geometry):
  // Straight North-South perpendicular to parking lot, centered at X = +77.0,
  // 14m wide water (plane X ∈ [69.5, 84.5], z_three ∈ [-95, +95]) at y = -0.45m
  // above the deeply carved riverbed (y = -1.8m across X ∈ [70, 84]).
  const waterW = 15.0; // X ∈ [69.5, 84.5]
  const waterL = 190.0; // z_three ∈ [-95, +95]

  const waterBump = makeWaterBumpTexture();
  waterBump.repeat.set(3, 36);

  const waterMat = new THREE.MeshStandardMaterial({
    color: '#28728a',
    roughness: 0.12,
    metalness: 0.22,
    bumpMap: waterBump,
    bumpScale: 0.025,
    envMapIntensity: 1.55,
  });

  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(waterW, waterL, 12, 96), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(OKKERVIL_CENTER_X, -0.45, 0);
  waterMesh.receiveShadow = true;
  envGroup.add(waterMesh);

  // Subtle riverside reed tufts & bank shrubs along both edges of the Okkervil channel
  const reedMat = new THREE.MeshStandardMaterial({ color: '#39572a', roughness: 0.92, flatShading: true });
  const reedGeo = makeJitteredClusterGeo(0.55, 1, 7733, 1.35, 0.95, 1.2);
  const rng = createRng(7744);
  for (let z = -90; z <= 90; z += 5.5) {
    // Keep clear of Клочков мост (z = -26 ± 6) and Ледовый мост (z = +24 ± 5.5)
    if (Math.abs(z - (-26)) < 6.2 || Math.abs(z - 24) < 5.8) continue;
    for (const bx of [68.8, 85.2]) {
      if (rng() > 0.36) {
        const tuft = new THREE.Mesh(reedGeo, reedMat);
        tuft.position.set(bx + (rng() - 0.5) * 0.7, -0.18, z + (rng() - 0.5) * 1.4);
        tuft.scale.setScalar(0.65 + rng() * 0.55);
        tuft.castShadow = true;
        tuft.receiveShadow = true;
        envGroup.add(tuft);
      }
    }
  }

  // Lush riverbank & far-bank park trees framing the Okkervil valley
  // (strictly clear of X ∈ [60, 88.5], Клочков мост z = -26, Ледовый мост exit (88..98, +20..+32), & SE park footpath)
  const riverTrees = [
    [52.5, -42.0, 0.98, 511],
    [56.5, -56.0, 1.06, 512],
    [94.5, -48.0, 1.04, 513],
    [97.0, -37.0, 1.08, 514],
    [95.5, -14.5, 1.05, 515],
    [104.5, -16.0, 0.98, 516],
    [95.0, -3.5, 1.02, 517],
    [106.5, -4.0, 1.08, 518],
    [95.5, 7.5, 0.98, 519],
  ];
  for (const [tx, tz, sc, sd] of riverTrees) {
    envGroup.add(makeDeciduousTree(tx, tz, sc, sd, radialAOTex));
  }
}

function buildEmbankmentRoad(envGroup, aoTex) {
  // наб. РЕКИ ОККЕРВИЛЬ (Embankment Road along the west bank):
  // Runs straight along X ∈ [+60.5, +66.5] (width 6.0m, center X = 63.5)
  // from z_three = -28 down past the parking lot (z = 0) and past the northeast side
  // of Ледовый дворец (z = 0 .. +65), unobstructed between Ледовый дворец and Okkervil River!
  const g = new THREE.Group();
  const roadW = 6.0;
  const roadL = 93.0; // z ∈ [-28, +65]
  const centerX = 63.5;
  const centerZ = 18.5;

  const embTex = makeAsphaltTextures(12, 1.1);
  const embMat = new THREE.MeshStandardMaterial({
    map: embTex.map,
    bumpMap: embTex.bumpMap,
    bumpScale: 0.036,
    roughnessMap: embTex.roughnessMap,
    roughness: 0.78,
    envMapIntensity: 0.9,
  });

  // Plane rotated so asphalt tire tracks run North-South along Z
  const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(roadL, roadW), embMat);
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.rotation.z = Math.PI / 2;
  roadMesh.position.set(centerX, 0.008, centerZ);
  roadMesh.receiveShadow = true;
  g.add(roadMesh);

  // Subtle concrete curbs along west (X = 60.5) & east (X = 66.5) edges, leaving openings at
  // Клочков пер. (z ∈ [-29, -22.5]), parking lot (z ∈ [-19, 0.5]), and Ледовый мост (z ∈ [20.5, 27.5])
  const curbMat = new THREE.MeshStandardMaterial({ color: '#8a8d91', roughness: 0.88 });
  const addCurbSpan = (xPos, z0, z1) => {
    const len = z1 - z0;
    if (len <= 0.2) return;
    const cz = (z0 + z1) / 2;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, len), curbMat);
    curb.position.set(xPos, 0.06, cz);
    curb.castShadow = true;
    curb.receiveShadow = true;
    g.add(curb);
    addGroundAOStrip(g, aoTex, xPos, cz, len, 0.72, Math.PI / 2, 0.48, 0.011);
  };

  // West curb (X = 60.5): open at parking lot (-19..0.5) & promenade (+4..+8)
  addCurbSpan(60.5, -22.5, -19.0);
  addCurbSpan(60.5, 0.5, 4.0);
  addCurbSpan(60.5, 8.0, 65.0);

  // East curb (X = 66.5): open at Клочков мост (-29..-22.5) and Ледовый мост (+20.5..+27.5)
  addCurbSpan(66.5, -22.5, 20.5);
  addCurbSpan(66.5, 27.5, 65.0);

  envGroup.add(g);
}

function buildKlochkovBridge(envGroup, aoTex, roadMat, paintMat) {
  // Клочков мост (Road Bridge at z_three = -26.0):
  // Carries Клочков пер. straight across the 14m Okkervil River (X = 66.0 .. 88.0)
  // with concrete deck, abutment piers, and sturdy concrete side barriers.
  const g = new THREE.Group();
  const bridgeZ = -26.0;
  const xA = 66.0;
  const xB = 88.0;
  const span = xB - xA; // 22.0m
  const roadW = 6.4;
  const totalW = 8.4; // 6.4m roadway + 1.0m concrete sidewalk/barrier on each side

  // West approach linking upper road (X = +38) to Клочков мост west abutment (X = +66.5)
  const westApproach = new THREE.Mesh(new THREE.PlaneGeometry(29.0, 6.8), roadMat);
  westApproach.rotation.x = -Math.PI / 2;
  westApproach.position.set(52.0, 0.006, -26.5);
  westApproach.receiveShadow = true;
  g.add(westApproach);

  // East bank road continuation beyond Клочков мост (X = 87.5 .. 128)
  const eastRoad = new THREE.Mesh(new THREE.PlaneGeometry(41.0, roadW), roadMat);
  eastRoad.rotation.x = -Math.PI / 2;
  eastRoad.position.set(108.0, 0.006, bridgeZ);
  eastRoad.receiveShadow = true;
  g.add(eastRoad);

  const concreteTex = makeConcretePanelTextures('#9b9890', 4, 1);
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    bumpMap: concreteTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.88,
  });
  const barrierMat = new THREE.MeshStandardMaterial({ color: '#b8b5ad', roughness: 0.85 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#3b424a', roughness: 0.52, metalness: 0.60 });

  const bridgeY = (s) => {
    const t = Math.max(0, Math.min(1, s / span));
    return 0.04 + 0.34 * Math.sin(Math.PI * t);
  };

  const segs = 16;
  const ds = span / segs;
  const deckH = 0.56;

  for (let i = 0; i < segs; i++) {
    const s0 = i * ds;
    const s1 = s0 + ds;
    const sm = (s0 + s1) / 2;
    const y0 = bridgeY(s0);
    const y1 = bridgeY(s1);
    const ym = (y0 + y1) / 2;
    const segLen = Math.hypot(ds, y1 - y0) + 0.04;
    const slope = Math.atan2(y1 - y0, ds);
    const wx = xA + sm;

    // Structural concrete deck slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segLen, deckH, totalW), concreteMat);
    slab.position.set(wx, ym - deckH / 2, bridgeZ);
    slab.rotation.z = slope;
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    // Asphalt roadway surface
    const surface = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.04, roadW), roadMat);
    surface.position.set(wx, ym + 0.01, bridgeZ);
    surface.rotation.z = slope;
    surface.receiveShadow = true;
    g.add(surface);

    // Concrete side barriers + low metal guardrail on both sides (z = -26 ± 3.92)
    for (const side of [-1, 1]) {
      const bz = bridgeZ + side * (totalW / 2 - 0.28);
      const barrier = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.86, 0.44), barrierMat);
      barrier.position.set(wx, ym + 0.43, bz);
      barrier.rotation.z = slope;
      barrier.castShadow = true;
      barrier.receiveShadow = true;
      g.add(barrier);

      const topRail = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.06, 0.08), railMat);
      topRail.position.set(wx, ym + 1.04, bz);
      topRail.rotation.z = slope;
      topRail.castShadow = true;
      g.add(topRail);
    }
  }

  // Concrete abutment piers & support pillars seated into both riverbanks
  for (const ax of [xA + 2.4, xB - 2.4]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, totalW - 0.4), concreteMat);
    pier.position.set(ax, bridgeY(ax - xA) - 1.35, bridgeZ);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);
  }

  // Dashed white centerline across approach, bridge & east continuation
  const dashGeo = new THREE.PlaneGeometry(2.4, 0.13);
  for (let x = 40; x <= 124; x += 5.2) {
    const onBridge = x >= xA && x <= xB;
    const dy = onBridge ? bridgeY(x - xA) + 0.036 : 0.018;
    const dash = new THREE.Mesh(dashGeo, paintMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, dy, bridgeZ);
    g.add(dash);
  }

  addGroundAOStrip(g, aoTex, xA - 0.6, bridgeZ, 1.8, totalW + 1.2, Math.PI / 2, 0.50, 0.015);
  addGroundAOStrip(g, aoTex, xB + 0.6, bridgeZ, 1.8, totalW + 1.2, Math.PI / 2, 0.50, 0.015);

  envGroup.add(g);
}

function buildBridgeStele(x, z, radialAOTex) {
  // Distinctive tall vertical grey concrete monument / stele (two curved concrete blades)
  // standing next to Ледовый мост entrance at (63.5, 0, +29.0)
  const g = new THREE.Group();
  const steleTex = makeConcretePanelTextures('#a6a39c', 1, 3);
  const bladeMat = new THREE.MeshStandardMaterial({
    map: steleTex.map,
    bumpMap: steleTex.bumpMap,
    bumpScale: 0.032,
    roughness: 0.84,
    metalness: 0.04,
  });
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#8d8a83', roughness: 0.90 });

  if (radialAOTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4),
      new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.66, depthWrite: false })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.015;
    g.add(ao);
  }

  // Two-stepped concrete plinth
  const base1 = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.32, 1.75), plinthMat);
  base1.position.y = 0.16;
  base1.castShadow = true;
  base1.receiveShadow = true;
  g.add(base1);

  const base2 = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.28, 1.32), bladeMat);
  base2.position.y = 0.46;
  base2.castShadow = true;
  base2.receiveShadow = true;
  g.add(base2);

  // Two graceful tall vertical curved concrete blades with a crisp vertical slit between them
  const makeBlade = (mirror, height) => {
    const s = new THREE.Shape();
    // Local 2D silhouette: X = width along monument face, Y = height above plinth
    s.moveTo(0.10 * mirror, 0);
    s.lineTo(0.74 * mirror, 0);
    s.bezierCurveTo(
      0.86 * mirror, height * 0.30,
      0.66 * mirror, height * 0.72,
      0.34 * mirror, height
    );
    s.lineTo(0.14 * mirror, height - 0.22);
    s.bezierCurveTo(
      0.24 * mirror, height * 0.65,
      0.26 * mirror, height * 0.30,
      0.10 * mirror, 0
    );
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 2,
      curveSegments: 20,
    });
    geo.translate(0, 0.58, -0.17);
    const mesh = new THREE.Mesh(geo, bladeMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  g.add(makeBlade(-1, 6.85));
  g.add(makeBlade(1, 6.25));

  g.position.set(x, 0, z);
  g.rotation.y = 0.35; // Angled cleanly toward наб. РЕКИ ОККЕРВИЛЬ & Ледовый мост approach
  return g;
}

function buildOkkervilBridge(envGroup, aoTex, radialAOTex) {
  // Real Yandex Map geometry for Ледовый мост (Iconic Okkervil Pedestrian Bridge at z_three = +24.0):
  // Spans straight East-West across the 14m blue Okkervil River:
  // West embankment A = (66.0, +24.0) -> East park bank B = (88.0, +24.0)
  // Length L = 22.0m, width = 5.6m (railings at z = +21.2 and z = +26.8),
  // arch height y(t) = 0.06 + 1.05 * sin(PI * t) for t ∈ [0, 1]
  const g = new THREE.Group();

  const ax = 66.0;
  const az = 24.0;
  const bx = 88.0;
  const bz = 24.0;
  const span = Math.hypot(bx - ax, bz - az); // 22.0m
  const yaw = Math.atan2(-(bz - az), bx - ax); // 0 (straight East-West)

  const width = 5.6;
  const deckHalfW = width / 2; // 2.8m -> z_three = +21.2 and +26.8
  const bridgeY = (s) => {
    const t = Math.max(0, Math.min(1, s / span));
    return 0.06 + 1.05 * Math.sin(Math.PI * t);
  };

  const concreteTex = makeConcretePanelTextures('#9e9b93', 4, 1);
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTex.map,
    bumpMap: concreteTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.88,
  });
  const deckSurfaceMat = new THREE.MeshStandardMaterial({
    color: '#797d82',
    roughness: 0.84,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#262c32',
    roughness: 0.56,
    metalness: 0.62,
  });
  const whiteParapetMat = new THREE.MeshStandardMaterial({
    color: '#dcd8cf',
    roughness: 0.84,
  });
  const curbConcreteMat = new THREE.MeshStandardMaterial({
    color: '#a8a399',
    roughness: 0.86,
  });

  // Bridge group anchored at A = (66.0, 0, +24.0), running straight along +X to B = (88.0, 0, +24.0)
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(ax, 0, az);
  bridgeGroup.rotation.y = yaw;
  g.add(bridgeGroup);

  // Smooth transition ramp from наб. РЕКИ ОККЕРВИЛЬ onto bridge deck entry (s = 0)
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, width - 0.15), deckSurfaceMat);
  ramp.position.set(-0.8, 0.015, 0);
  ramp.rotation.z = 0.028;
  ramp.receiveShadow = true;
  bridgeGroup.add(ramp);

  // Far-bank exit transition ramp from bridge end B (s = span) onto park footpath
  const exitRamp = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, width - 0.15), deckSurfaceMat);
  exitRamp.position.set(span + 0.8, 0.015, 0);
  exitRamp.rotation.z = -0.028;
  exitRamp.receiveShadow = true;
  bridgeGroup.add(exitRamp);

  // 1. Smooth arched concrete deck + wearing course + side curbs (26 segments)
  const segs = 26;
  const ds = span / segs;
  const deckThickness = 0.36;

  for (let i = 0; i < segs; i++) {
    const s0 = i * ds;
    const s1 = s0 + ds;
    const sm = (s0 + s1) / 2;
    const y0 = bridgeY(s0);
    const y1 = bridgeY(s1);
    const ym = (y0 + y1) / 2;
    const segLen = Math.hypot(ds, y1 - y0) + 0.04;
    const slope = Math.atan2(y1 - y0, ds);

    // Structural concrete deck slab
    const slab = new THREE.Mesh(new THREE.BoxGeometry(segLen, deckThickness, width), concreteMat);
    slab.position.set(sm, ym - deckThickness / 2, 0);
    slab.rotation.z = slope;
    slab.castShadow = true;
    slab.receiveShadow = true;
    bridgeGroup.add(slab);

    // Walkway asphalt/concrete wearing course on top
    const surface = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.04, width - 0.44), deckSurfaceMat);
    surface.position.set(sm, ym + 0.005, 0);
    surface.rotation.z = slope;
    surface.receiveShadow = true;
    bridgeGroup.add(surface);

    // Raised curb ledges along both edges (z_three = +21.2 and +26.8)
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.14, 0.24), curbConcreteMat);
      curb.position.set(sm, ym + 0.06, side * (deckHalfW - 0.12));
      curb.rotation.z = slope;
      curb.castShadow = true;
      curb.receiveShadow = true;
      bridgeGroup.add(curb);
    }
  }

  // Concrete abutment piers seated into both riverbanks
  for (const as of [2.6, span - 2.6]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.2, width - 0.3), concreteMat);
    pier.position.set(as, bridgeY(as) - 1.32, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    bridgeGroup.add(pier);
  }

  // 2. Dark iron vertical-bar railings along z_three = +21.2 (local -2.8) and z_three = +26.8 (local +2.8)
  const railH = 1.08;
  const picketGeo = new THREE.BoxGeometry(0.032, railH - 0.14, 0.032);
  const postGeo = new THREE.BoxGeometry(0.085, railH + 0.06, 0.085);
  const picketMatrices = [];
  const postMatrices = [];
  const dummy = new THREE.Object3D();

  for (const railZ of [-deckHalfW, deckHalfW]) {
    for (let i = 0; i < segs; i++) {
      const s0 = i * ds;
      const s1 = s0 + ds;
      const sm = (s0 + s1) / 2;
      const y0 = bridgeY(s0);
      const y1 = bridgeY(s1);
      const ym = (y0 + y1) / 2;
      const segLen = Math.hypot(ds, y1 - y0) + 0.02;
      const slope = Math.atan2(y1 - y0, ds);

      const topBar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.055, 0.075), ironMat);
      topBar.position.set(sm, ym + railH, railZ);
      topBar.rotation.z = slope;
      topBar.castShadow = true;
      bridgeGroup.add(topBar);

      const botBar = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.04, 0.05), ironMat);
      botBar.position.set(sm, ym + 0.22, railZ);
      botBar.rotation.z = slope;
      bridgeGroup.add(botBar);
    }

    // Main railing posts every 2.0m (inset inside the bridgehead parapet blocks)
    for (let s = 1.9; s <= span - 1.8; s += 2.0) {
      dummy.position.set(s, bridgeY(s) + (railH + 0.06) / 2, railZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMatrices.push(dummy.matrix.clone());
    }

    // Dense vertical iron pickets every 0.25m
    for (let s = 1.75; s <= span - 1.70; s += 0.25) {
      dummy.position.set(s, bridgeY(s) + 0.22 + (railH - 0.22) / 2, railZ);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      picketMatrices.push(dummy.matrix.clone());
    }
  }

  const postsIM = new THREE.InstancedMesh(postGeo, ironMat, postMatrices.length);
  for (let i = 0; i < postMatrices.length; i++) postsIM.setMatrixAt(i, postMatrices[i]);
  postsIM.instanceMatrix.needsUpdate = true;
  postsIM.castShadow = true;
  bridgeGroup.add(postsIM);

  const picketsIM = new THREE.InstancedMesh(picketGeo, ironMat, picketMatrices.length);
  for (let i = 0; i < picketMatrices.length; i++) picketsIM.setMatrixAt(i, picketMatrices[i]);
  picketsIM.instanceMatrix.needsUpdate = true;
  picketsIM.castShadow = true;
  bridgeGroup.add(picketsIM);

  // 3. White concrete bridgehead parapet blocks at exact world coordinates:
  //    West entrance: (66.5, +21.0) [where White Panama climbs & jumps!] and (66.5, +27.0)
  //    East exit:     (87.5, +21.0) and (87.5, +27.0)
  for (const ps of [0.5, span - 0.5]) {
    const py = bridgeY(ps);
    for (const side of [-1, 1]) {
      const pz = side * 3.0; // world z = 24 ± 3.0 = +21.0 and +27.0
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.18, 0.78), whiteParapetMat);
      parapet.position.set(ps, py + 0.56, pz);
      parapet.castShadow = true;
      parapet.receiveShadow = true;
      bridgeGroup.add(parapet);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.14, 0.90), concreteMat);
      cap.position.set(ps, py + 1.20, pz);
      cap.castShadow = true;
      cap.receiveShadow = true;
      bridgeGroup.add(cap);
    }
    addGroundAOStrip(bridgeGroup, aoTex, ps, 0, 2.2, width + 2.0, Math.PI / 2, 0.58, 0.016);
  }

  // 4. Tall twin-blade concrete stele at (63.5, +29.0)
  g.add(buildBridgeStele(63.5, 29.0, radialAOTex));

  envGroup.add(g);
}

function buildParkFootpath(envGroup) {
  // White/light-gray concrete park footpath coming off the east end of Ледовый мост B = (88.0, +24.0),
  // going slightly east and curving RIGHT (+z_three, toward south-east) across the open park meadow:
  // (88, +24) -> (104, +30) -> (128, +48) -> (150, +62)
  const pathMat = new THREE.MeshStandardMaterial({ color: '#d4cfc6', roughness: 0.90 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#aca69c', roughness: 0.93 });

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(88.0, 0.02, 24.0),
    new THREE.Vector3(96.5, 0.02, 26.2),
    new THREE.Vector3(104.0, 0.02, 30.0),
    new THREE.Vector3(116.0, 0.02, 38.5),
    new THREE.Vector3(128.0, 0.02, 48.0),
    new THREE.Vector3(139.0, 0.02, 55.5),
    new THREE.Vector3(150.0, 0.02, 62.0),
  ]);

  const segs = 64;
  const pathW = 3.2;
  const slabGeo = new THREE.BoxGeometry(1.45, 0.05, pathW);
  const edgeGeo = new THREE.BoxGeometry(1.46, 0.07, 0.14);

  const slabIM = new THREE.InstancedMesh(slabGeo, pathMat, segs);
  const edgeIM = new THREE.InstancedMesh(edgeGeo, edgeMat, segs * 2);
  const dummy = new THREE.Object3D();
  let edgeIdx = 0;

  for (let i = 0; i < segs; i++) {
    const t = (i + 0.5) / segs;
    const pt = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const yaw = -Math.atan2(tan.z, tan.x);

    dummy.position.set(pt.x, 0.015, pt.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slabIM.setMatrixAt(i, dummy.matrix);

    for (const side of [-1, 1]) {
      const nx = -tan.z * side * (pathW / 2);
      const nz = tan.x * side * (pathW / 2);
      dummy.position.set(pt.x + nx, 0.025, pt.z + nz);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      edgeIM.setMatrixAt(edgeIdx++, dummy.matrix);
    }
  }

  slabIM.instanceMatrix.needsUpdate = true;
  slabIM.receiveShadow = true;
  envGroup.add(slabIM);

  edgeIM.instanceMatrix.needsUpdate = true;
  edgeIM.receiveShadow = true;
  envGroup.add(edgeIM);
}

function buildHighRiseTower({ x, z, width = 20, depth = 13, floors = 14, brickHex = '#944a3b', trimHex = '#cbc5ba', rotY = 0, aoTex }) {
  // Tall 12-16 story Leningrad/SPb red-brick & white (or pale-concrete) high-rise apartment tower
  const group = new THREE.Group();
  const floorH = 2.95;
  const totalH = floors * floorH;
  const frontZ = depth / 2;

  const brickTex = makeConcretePanelTextures(brickHex, 3, Math.round(floors / 3));
  const bodyMat = new THREE.MeshStandardMaterial({
    map: brickTex.map,
    bumpMap: brickTex.bumpMap,
    bumpScale: 0.032,
    roughness: 0.88,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.82 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#5c5854', roughness: 0.9 });
  const frameMat = new THREE.MeshStandardMaterial({ color: '#cfc9be', roughness: 0.58 });
  const glassMat = makeArchitecturalGlassMat('#2c3e52', 0.08, 0.35);
  const warmGlassMat = makeArchitecturalGlassMat('#3e3f44', 0.09, 0.32);

  if (aoTex) {
    addGroundAOStrip(group, aoTex, 0, frontZ + 0.5, width + 2.4, 2.4, 0, 0.72, 0.015);
  }

  // Ground plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(width + 0.3, 3.2, depth + 0.3), plinthMat);
  plinth.position.y = 1.6;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);

  // Main tower shaft
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, totalH, depth), bodyMat);
  body.position.y = 3.2 + totalH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Signature SPb white horizontal cornice bands & rooftop tech floor
  const techFloor = new THREE.Mesh(new THREE.BoxGeometry(width + 0.4, 2.1, depth + 0.4), trimMat);
  techFloor.position.y = 3.2 + totalH + 1.05;
  techFloor.castShadow = true;
  group.add(techFloor);

  const elevatorPenthouse = new THREE.Mesh(new THREE.BoxGeometry(width * 0.34, 3.2, depth * 0.46), trimMat);
  elevatorPenthouse.position.set(0, 3.2 + totalH + 3.6, -0.5);
  elevatorPenthouse.castShadow = true;
  group.add(elevatorPenthouse);

  // Vertical white/cream architectural accent ribs
  for (const rx of [-width * 0.32, width * 0.32]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1, totalH + 0.5, 0.45), trimMat);
    rib.position.set(rx, 3.2 + totalH / 2, frontZ + 0.14);
    group.add(rib);
  }

  // Instanced windows & white loggia parapets
  const rng = createRng(Math.abs(Math.round(x * 17 + z * 11 + floors * 5)) + 31);
  const cols = Math.max(4, Math.floor((width - 2.4) / 3.1));
  const startX = -((cols - 1) * 3.1) / 2;
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();

  const glassMats = [];
  const warmMats = [];
  const frameMats = [];
  const balcMats = [];

  for (let f = 0; f < floors; f++) {
    const fy = 3.2 + (f + 0.5) * floorH;
    for (let c = 0; c < cols; c++) {
      const wx = startX + c * 3.1;
      const isLoggia = c === 1 || c === cols - 2 || (cols >= 6 && c === Math.floor(cols / 2));

      if (isLoggia) {
        dummy.position.set(wx, fy - 0.58, frontZ + 0.55);
        dummy.scale.set(2.55, 1.05, 0.18);
        dummy.updateMatrix();
        balcMats.push(dummy.matrix.clone());

        dummy.position.set(wx, fy + 0.48, frontZ + 0.46);
        dummy.scale.set(2.35, 1.32, 0.08);
        dummy.updateMatrix();
        glassMats.push(dummy.matrix.clone());
      } else {
        dummy.position.set(wx, fy, frontZ + 0.04);
        dummy.scale.set(1.75, 1.62, 0.10);
        dummy.updateMatrix();
        frameMats.push(dummy.matrix.clone());

        dummy.position.set(wx, fy, frontZ + 0.08);
        dummy.scale.set(1.55, 1.44, 0.08);
        dummy.updateMatrix();
        (rng() > 0.72 ? warmMats : glassMats).push(dummy.matrix.clone());
      }
    }
  }

  const addInst = (mat, arr) => {
    if (!arr.length) return;
    const im = new THREE.InstancedMesh(unitBox, mat, arr.length);
    for (let i = 0; i < arr.length; i++) im.setMatrixAt(i, arr[i]);
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
  };
  addInst(trimMat, balcMats);
  addInst(frameMat, frameMats);
  addInst(glassMat, glassMats);
  addInst(warmGlassMat, warmMats);

  group.position.set(x, 0, z);
  group.rotation.y = rotY;
  return group;
}

// ============================================================================
// SOUTH SIDE LANDMARKS (z_three > 0): PROMENADE, ICE PALACE, PROSPEKT BOLSHEVIKOV,
// METRO PAVILION & SOUTHERN OKKERVIL RIVER PARK
// ============================================================================

function makeGranitePlazaTextures(repeatX = 12, repeatY = 10, baseHex = '#c2c0ba', seed = 4201) {
  const size = 512;
  const diffC = document.createElement('canvas');
  diffC.width = diffC.height = size;
  const dCtx = diffC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = bumpC.height = size;
  const bCtx = bumpC.getContext('2d');

  const rng = createRng(seed);
  dCtx.fillStyle = baseHex;
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#8a8a8a';
  bCtx.fillRect(0, 0, size, size);

  const tiles = 8;
  const tileSz = size / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const shade = Math.floor((rng() - 0.5) * 18);
      const isAccentBand = r === 0 || c === 0;
      const base = isAccentBand ? 174 : 194;
      const vR = Math.min(240, Math.max(120, base + shade));
      const vG = Math.min(240, Math.max(120, base - 2 + shade));
      const vB = Math.min(240, Math.max(120, base - 5 + shade));
      dCtx.fillStyle = `rgb(${vR},${vG},${vB})`;
      dCtx.fillRect(c * tileSz + 2, r * tileSz + 2, tileSz - 4, tileSz - 4);

      const bv = Math.min(230, Math.max(100, 146 + shade));
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(c * tileSz + 2, r * tileSz + 2, tileSz - 4, tileSz - 4);
    }
  }

  // Subtle granite mineral speckles
  for (let i = 0; i < 4200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const v = rng() > 0.5 ? 235 : 95;
    dCtx.fillStyle = `rgba(${v},${v},${v},0.10)`;
    dCtx.fillRect(x, y, 2, 2);
  }

  // Crisp geometric stone tile joints
  dCtx.strokeStyle = 'rgba(72, 74, 78, 0.45)';
  dCtx.lineWidth = 2.5;
  bCtx.strokeStyle = '#2d2d2d';
  bCtx.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    const p = i * tileSz;
    dCtx.beginPath(); dCtx.moveTo(0, p); dCtx.lineTo(size, p); dCtx.stroke();
    dCtx.beginPath(); dCtx.moveTo(p, 0); dCtx.lineTo(p, size); dCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, p); bCtx.lineTo(size, p); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(p, 0); bCtx.lineTo(p, size); bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diffC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 8;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);

  return { map, bumpMap };
}

function makeBirchBarkTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const rng = createRng(9123);

  ctx.fillStyle = '#e4e0d8';
  ctx.fillRect(0, 0, size, size);

  // Subtle warm-grey bark patches
  for (let i = 0; i < 35; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(205,198,186,0.35)' : 'rgba(245,243,238,0.35)';
    ctx.fillRect(rng() * size, rng() * size, 18 + rng() * 44, 8 + rng() * 22);
  }

  // Characteristic dark horizontal birch lenticels
  for (let i = 0; i < 150; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 10 + rng() * 34;
    const h = 1.5 + rng() * 3.2;
    ctx.fillStyle = `rgba(38,36,34,${0.45 + rng() * 0.4})`;
    ctx.fillRect(x, y, w, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeIcePalaceSignTexture() {
  const W = 1024;
  const H = 192;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#274361');
  bg.addColorStop(0.5, '#315478');
  bg.addColorStop(1, '#203852');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(220,232,244,0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, W - 16, H - 16);

  ctx.fillStyle = '#eef4fa';
  ctx.font = 'bold 74px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ЛЕДОВЫЙ ДВОРЕЦ', W / 2, H / 2 + 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeMetroSignTexture() {
  const W = 512;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#184b8c';
  ctx.fillRect(0, 0, W, H);

  // Classic SPb Metro white circle + bold blue M
  ctx.fillStyle = '#f2f6fa';
  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#184b8c';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M', 64, 68);

  ctx.fillStyle = '#f4f7fb';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ПРОСПЕКТ', 124, 50);
  ctx.fillText('БОЛЬШЕВИКОВ', 124, 86);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createParkBench(woodMat, ironMat) {
  const g = new THREE.Group();
  for (const sx of [-0.72, 0.72]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 0.48), ironMat);
    leg.position.set(sx, 0.22, 0);
    leg.castShadow = true;
    g.add(leg);
    const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.52, 0.06), ironMat);
    backPost.position.set(sx, 0.66, -0.22);
    backPost.rotation.x = -0.18;
    backPost.castShadow = true;
    g.add(backPost);
  }
  for (const sz of [-0.14, 0.0, 0.14]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.045, 0.11), woodMat);
    slat.position.set(0, 0.45, sz);
    slat.castShadow = true;
    slat.receiveShadow = true;
    g.add(slat);
  }
  for (const sy of [0.64, 0.80]) {
    const bSlat = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.11, 0.045), woodMat);
    bSlat.position.set(0, sy, -0.24 - (sy - 0.64) * 0.18);
    bSlat.rotation.x = -0.18;
    bSlat.castShadow = true;
    g.add(bSlat);
  }
  return g;
}

function buildSouthSidewalkAndBoulevard(envGroup, aoTex, radialAOTex) {
  // 1. Concrete paved pedestrian promenade (z_three = +4.0..+8.0, X ∈ [-56, +60.5])
  //    Stops cleanly at X = +60.5 so наб. РЕКИ ОККЕРВИЛЬ (X = 60.5..66.5) runs unobstructed!
  const promW = 116.5;
  const promD = 4.0;
  const promX = 2.25;
  const promZ = 6.0;

  const walkTex = makeGranitePlazaTextures(26, 2, '#b9b7b0', 4211);
  const walkMat = new THREE.MeshStandardMaterial({
    map: walkTex.map,
    bumpMap: walkTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.88,
  });
  const promenade = new THREE.Mesh(new THREE.PlaneGeometry(promW, promD), walkMat);
  promenade.rotation.x = -Math.PI / 2;
  promenade.position.set(promX, 0.014, promZ);
  promenade.receiveShadow = true;
  envGroup.add(promenade);

  // Concrete curbs along both sides of promenade (z = +4.0 and z = +8.0)
  const curbMat = new THREE.MeshStandardMaterial({ color: '#8a8d91', roughness: 0.88 });
  const curbGeo = new THREE.BoxGeometry(promW, 0.14, 0.18);
  for (const cz of [4.0, 8.0]) {
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.position.set(promX, 0.06, cz);
    curb.castShadow = true;
    curb.receiveShadow = true;
    envGroup.add(curb);
    addGroundAOStrip(envGroup, aoTex, promX, cz, promW, 0.78, 0, 0.52, 0.011);
  }

  // Street furniture along promenade: benches, trash bins & boulevard streetlamps
  const woodMat = new THREE.MeshStandardMaterial({ color: '#7a5234', roughness: 0.84 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#2e343b', roughness: 0.56, metalness: 0.58 });
  const binMat = new THREE.MeshStandardMaterial({ color: '#3b4a42', roughness: 0.62, metalness: 0.42 });

  const benchXs = [-42, -24, -10, 10, 24, 40, 54];
  for (const bx of benchXs) {
    const bench = createParkBench(woodMat, ironMat);
    bench.position.set(bx, 0.014, 4.65);
    envGroup.add(bench);

    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.62, 10), binMat);
    bin.position.set(bx + 1.35, 0.32, 4.65);
    bin.castShadow = true;
    envGroup.add(bin);
  }

  // Boulevard streetlamps (kept outside X ∈ [-14, +14] so Zone 2 camera window stays 100% clear)
  const poleMat = new THREE.MeshStandardMaterial({ color: '#7c858e', roughness: 0.48, metalness: 0.58 });
  const headMat = new THREE.MeshStandardMaterial({ color: '#4d555e', roughness: 0.48, metalness: 0.52 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: '#f6efe0',
    emissive: '#473e2e',
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  for (const lx of [-48, -32, -17, 17, 33, 49]) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.55, 8), curbMat);
    base.position.y = 0.28;
    base.castShadow = true;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.115, 6.4, 8), poleMat);
    pole.position.y = 3.25;
    pole.castShadow = true;
    g.add(pole);

    const armCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 6.3, 0),
      new THREE.Vector3(0, 6.9, -0.45),
      new THREE.Vector3(0, 6.8, -1.25)
    );
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 8, 0.04, 6, false), poleMat);
    arm.castShadow = true;
    g.add(arm);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.58), headMat);
    lamp.position.set(0, 6.78, -1.38);
    lamp.castShadow = true;
    g.add(lamp);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.42), glowMat);
    lens.position.set(0, 6.70, -1.40);
    g.add(lens);

    g.position.set(lx, 0, 7.6);
    envGroup.add(g);
  }

  // Additional spaced pines & birches along far-left and far-right edges of grassy verge (z = +0.3..+4.0)
  // Carefully clear of Zone 2 window (X ∈ [-14, +14])
  envGroup.add(makeRealisticPine(-38, 2.2, 0.96, 6101, radialAOTex));
  envGroup.add(makeDeciduousTree(-26, 2.1, 0.88, 6102, radialAOTex));
  envGroup.add(makeDeciduousTree(28, 2.2, 0.90, 6103, radialAOTex));
  envGroup.add(makeRealisticPine(44, 2.3, 1.02, 6104, radialAOTex));
}

function buildIcePalaceAndPlaza(envGroup, aoTex, radialAOTex) {
  // ICONIC ЛЕДОВЫЙ ДВОРЕЦ (Ice Palace, St. Petersburg)
  // Arena centered at (X = +6, z_three = +50) with footprint ~68m × 43m (rx = 34, rz = 21.5)
  // Northernmost arena wall is at z_three = +28.5, keeping camera at z_three = +22.5 100% unobstructed!
  const g = new THREE.Group();
  const cx = 6.0;
  const cz = 50.0;

  // 1. Wide paved light-grey granite entrance plaza (X ∈ [-36, +48], z_three ∈ [+8, +78])
  const plazaW = 84;
  const plazaD = 70;
  const plazaTex = makeGranitePlazaTextures(16, 14, '#c4c2bc', 4225);
  const plazaMat = new THREE.MeshStandardMaterial({
    map: plazaTex.map,
    bumpMap: plazaTex.bumpMap,
    bumpScale: 0.028,
    roughness: 0.84,
    metalness: 0.04,
  });
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(plazaW, plazaD), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(6.0, 0.012, 43.0);
  plaza.receiveShadow = true;
  g.add(plaza);

  // Darker granite geometric accent bands on the entrance plaza
  const darkGraniteMat = new THREE.MeshStandardMaterial({ color: '#8f9194', roughness: 0.80 });
  for (const bx of [-16, 6, 28]) {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 20.0), darkGraniteMat);
    band.rotation.x = -Math.PI / 2;
    band.position.set(bx, 0.017, 18.0);
    band.receiveShadow = true;
    g.add(band);
  }
  const crossBand = new THREE.Mesh(new THREE.PlaneGeometry(58, 1.8), darkGraniteMat);
  crossBand.rotation.x = -Math.PI / 2;
  crossBand.position.set(6.0, 0.017, 16.0);
  crossBand.receiveShadow = true;
  g.add(crossBand);

  // 2. Wide monumental granite entrance stairs leading up to the north concourse (z = +24.8..+28.4)
  const stairGraniteMat = new THREE.MeshStandardMaterial({ color: '#b8b6af', roughness: 0.82 });
  for (let s = 0; s < 4; s++) {
    const stepW = 30.0 - s * 1.2;
    const stepD = 3.8 - s * 0.78;
    const stepH = 0.22;
    const step = new THREE.Mesh(new THREE.BoxGeometry(stepW, stepH, stepD), stairGraniteMat);
    step.position.set(cx, stepH * (s + 0.5), 26.8 + s * 0.38);
    step.castShadow = true;
    step.receiveShadow = true;
    g.add(step);
  }

  // 3. Low granite planters with trimmed green boxwood flanking the entrance plaza
  const planterMat = new THREE.MeshStandardMaterial({ color: '#9c9b96', roughness: 0.82 });
  const soilMat = new THREE.MeshStandardMaterial({ color: '#3b332b', roughness: 0.96 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: '#2b4d24', roughness: 0.9, flatShading: true });
  const bushGeo = makeJitteredClusterGeo(0.72, 1, 4290, 1.5, 0.65, 1.2);

  for (const [px, pz] of [[-24, 13], [-15, 13], [27, 13], [36, 13], [-24, 23], [36, 23]]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.65, 2.2), planterMat);
    box.position.set(px, 0.325, pz);
    box.castShadow = true;
    box.receiveShadow = true;
    g.add(box);

    const soil = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.08, 1.8), soilMat);
    soil.position.set(px, 0.63, pz);
    g.add(soil);

    for (const dx of [-1.2, 0, 1.2]) {
      const hedge = new THREE.Mesh(bushGeo, hedgeMat);
      hedge.position.set(px + dx, 0.85, pz);
      hedge.scale.set(0.65, 0.72, 0.62);
      hedge.castShadow = true;
      g.add(hedge);
    }
    addGroundAOStrip(g, aoTex, px, pz, 5.2, 2.8, 0, 0.45, 0.016);
  }

  // 4. Row of tall silver flagpoles along z_three = +16 (X = -12..+24)
  const silverPoleMat = new THREE.MeshStandardMaterial({
    color: '#cfd6de',
    roughness: 0.24,
    metalness: 0.78,
    envMapIntensity: 1.5,
  });
  const flagColors = ['#1d4e89', '#e8edf2', '#b83232', '#26619c', '#e8edf2', '#b83232', '#1d4e89'];
  const flagPoleXs = [-12, -6, 0, 6, 12, 18, 24];

  for (let i = 0; i < flagPoleXs.length; i++) {
    const fx = flagPoleXs[i];
    const fz = 16.0;
    const poleH = 7.8;

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.38, 10), darkGraniteMat);
    plinth.position.set(fx, 0.19, fz);
    plinth.castShadow = true;
    g.add(plinth);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.085, poleH, 10), silverPoleMat);
    mast.position.set(fx, poleH / 2 + 0.3, fz);
    mast.castShadow = true;
    g.add(mast);

    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), silverPoleMat);
    finial.position.set(fx, poleH + 0.32, fz);
    g.add(finial);

    // Subtle fluttering arena pennant
    const flagMat = new THREE.MeshStandardMaterial({
      color: flagColors[i % flagColors.length],
      roughness: 0.72,
      side: THREE.DoubleSide,
    });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.92), flagMat);
    flag.position.set(fx + 0.78, poleH - 0.35, fz);
    flag.rotation.y = 0.18;
    flag.castShadow = true;
    g.add(flag);
  }

  // 5. ICONIC OVAL ARENA BUILDING (Ледовый дворец)
  const arena = new THREE.Group();
  arena.position.set(cx, 0, cz);

  const rx = 34.0; // X semi-axis -> 68m wide
  const rz = 21.5; // Z semi-axis -> 43m deep (north wall at z = 50 - 21.5 = +28.5!)

  // Grounded contact AO under the arena footprint
  const arenaAO = new THREE.Mesh(
    new THREE.PlaneGeometry(rx * 2.28, rz * 2.28),
    new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  arenaAO.rotation.x = -Math.PI / 2;
  arenaAO.position.y = 0.02;
  arena.add(arenaAO);

  // Materials for the Ice Palace
  const plinthConcreteTex = makeConcretePanelTextures('#b8b5ae', 12, 2);
  const plinthMat = new THREE.MeshStandardMaterial({
    map: plinthConcreteTex.map,
    bumpMap: plinthConcreteTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.82,
  });
  const silverRibMat = new THREE.MeshStandardMaterial({
    color: '#d8dee4',
    roughness: 0.30,
    metalness: 0.62,
    envMapIntensity: 1.45,
  });
  const darkPortalMat = new THREE.MeshStandardMaterial({
    color: '#233242',
    roughness: 0.12,
    metalness: 0.42,
    envMapIntensity: 1.9,
  });
  // Dramatic sloped blue-silver reflective glass curtain wall catching the PMREM sky!
  const curtainGlassMat = new THREE.MeshStandardMaterial({
    color: '#4c769a',
    roughness: 0.08,
    metalness: 0.38,
    envMapIntensity: 2.35,
  });
  const roofMetalMat = new THREE.MeshStandardMaterial({
    color: '#aeb8c2',
    roughness: 0.30,
    metalness: 0.56,
    envMapIntensity: 1.55,
  });

  // 5a. Lower concrete/granite concourse plinth (y = 0..5.5)
  const plinthH = 5.5;
  const plinthDrum = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.01, plinthH, 48), plinthMat);
  plinthDrum.scale.set(rx * 0.96, 1, rz * 0.96);
  plinthDrum.position.y = plinthH / 2;
  plinthDrum.castShadow = true;
  plinthDrum.receiveShadow = true;
  arena.add(plinthDrum);

  // Dark glazed lower concourse ribbon recessed behind perimeter columns
  const lowerGlaze = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3.6, 48), darkPortalMat);
  lowerGlaze.scale.set(rx * 0.975, 1, rz * 0.975);
  lowerGlaze.position.y = 2.4;
  arena.add(lowerGlaze);

  // Rhythmic architectural perimeter columns around the entire oval plinth (36 columns, instanced!)
  const colCount = 36;
  const colGeo = new THREE.CylinderGeometry(0.42, 0.48, plinthH, 10);
  const colIM = new THREE.InstancedMesh(colGeo, plinthMat, colCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < colCount; i++) {
    const ang = (i / colCount) * Math.PI * 2;
    dummy.position.set(Math.cos(ang) * (rx * 1.005), plinthH / 2, Math.sin(ang) * (rz * 1.005));
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colIM.setMatrixAt(i, dummy.matrix);
  }
  colIM.instanceMatrix.needsUpdate = true;
  colIM.castShadow = true;
  colIM.receiveShadow = true;
  arena.add(colIM);

  // Wide concourse ring slab separating plinth and sloped glass drum (y = 5.5)
  const beltRing = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.03, 0.55, 48), silverRibMat);
  beltRing.scale.set(rx, 1, rz);
  beltRing.position.y = plinthH + 0.15;
  beltRing.castShadow = true;
  beltRing.receiveShadow = true;
  arena.add(beltRing);

  // Monumental North Entrance Portal (facing the plaza & camera at -Z local)
  const portalCanopy = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.55, 4.2), silverRibMat);
  portalCanopy.position.set(0, 4.85, -rz - 0.6);
  portalCanopy.castShadow = true;
  arena.add(portalCanopy);

  const signMat = new THREE.MeshStandardMaterial({
    map: makeIcePalaceSignTexture(),
    roughness: 0.28,
    metalness: 0.25,
  });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(15.6, 2.2, 0.22), signMat);
  signBoard.position.set(0, 6.25, -rz - 1.15);
  arena.add(signBoard);

  // Glazed vestibule doors under the north canopy
  const vestibule = new THREE.Mesh(new THREE.BoxGeometry(18.0, 4.2, 1.8), darkPortalMat);
  vestibule.position.set(0, 2.35, -rz + 0.4);
  arena.add(vestibule);

  // 5b. Dramatic sloped blue-silver reflective glass curtain wall (y = 5.5..15.5)
  const glassH = 10.0;
  const glassTopScale = 0.92;
  const glassBotScale = 1.01;
  const glassDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(glassTopScale, glassBotScale, glassH, 48),
    curtainGlassMat
  );
  glassDrum.scale.set(rx, 1, rz);
  glassDrum.position.y = plinthH + glassH / 2;
  glassDrum.castShadow = true;
  glassDrum.receiveShadow = true;
  arena.add(glassDrum);

  // 36 sloped white-silver structural mullions dividing the curtain wall (instanced!)
  const ribGeo = new THREE.BoxGeometry(0.30, glassH + 0.4, 0.55);
  const ribIM = new THREE.InstancedMesh(ribGeo, silverRibMat, colCount);
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const pBot = new THREE.Vector3();
  const pTop = new THREE.Vector3();

  for (let i = 0; i < colCount; i++) {
    const ang = (i / colCount) * Math.PI * 2;
    pBot.set(Math.cos(ang) * rx * (glassBotScale + 0.012), plinthH, Math.sin(ang) * rz * (glassBotScale + 0.012));
    pTop.set(Math.cos(ang) * rx * (glassTopScale + 0.012), plinthH + glassH, Math.sin(ang) * rz * (glassTopScale + 0.012));
    dirVec.subVectors(pTop, pBot);
    const len = dirVec.length();
    dirVec.normalize();

    dummy.position.copy(pBot).addScaledVector(dirVec, len * 0.5);
    dummy.quaternion.setFromUnitVectors(upVec, dirVec);
    dummy.scale.set(1, len / (glassH + 0.4), 1);
    dummy.updateMatrix();
    ribIM.setMatrixAt(i, dummy.matrix);
  }
  ribIM.instanceMatrix.needsUpdate = true;
  ribIM.castShadow = true;
  arena.add(ribIM);

  // 2 horizontal silver spandrel rings across the sloped glass wall + bold cornice ring at y = 15.5
  for (const [ry, frac, h] of [
    [8.8, 0.985, 0.32],
    [12.2, 0.955, 0.32],
    [15.55, 0.935, 0.72],
  ]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(frac, frac, h, 48, 1, true), silverRibMat);
    ring.scale.set(rx * 1.012, 1, rz * 1.012);
    ring.position.y = ry;
    arena.add(ring);
  }

  // 5c. Iconic shallow domed ribbed silver-grey metallic roof (y = 15.5..22.5)
  const domeTheta = Math.PI * 0.35; // Shallow sweeping dome profile
  const domeGeo = new THREE.SphereGeometry(1, 48, 18, 0, Math.PI * 2, 0, domeTheta);
  const domeScaleY = 12.2;
  const domeBaseY = 15.5 - Math.cos(domeTheta) * domeScaleY; // Seats dome rim cleanly at y = 15.5!
  const dome = new THREE.Mesh(domeGeo, roofMetalMat);
  dome.scale.set((rx * 0.935) / Math.sin(domeTheta), domeScaleY, (rz * 0.935) / Math.sin(domeTheta));
  dome.position.y = domeBaseY;
  dome.castShadow = true;
  dome.receiveShadow = true;
  arena.add(dome);

  // 24 radial arched roof trusses curving from the cornice ring up to the central crown ring
  const roofRibCount = 24;
  const domeRadX = (rx * 0.935) / Math.sin(domeTheta);
  const domeRadZ = (rz * 0.935) / Math.sin(domeTheta);
  for (let i = 0; i < roofRibCount; i++) {
    const ang = (i / roofRibCount) * Math.PI * 2;
    const pts = [];
    for (let s = 0; s <= 8; s++) {
      const phi = domeTheta * (1 - (s / 8) * 0.84);
      const px = Math.cos(ang) * Math.sin(phi) * domeRadX;
      const pz = Math.sin(ang) * Math.sin(phi) * domeRadZ;
      const py = domeBaseY + Math.cos(phi) * domeScaleY + 0.14;
      pts.push(new THREE.Vector3(px, py, pz));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const truss = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.19, 6, false), silverRibMat);
    truss.castShadow = true;
    arena.add(truss);
  }

  // Raised central crown ring & skylight cap at apex (y ≈ 22.3)
  const apexY = domeBaseY + domeScaleY;
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.08, 10, 32), silverRibMat);
  crownRing.rotation.x = Math.PI / 2;
  crownRing.scale.set(7.8, 5.2, 4.5);
  crownRing.position.y = apexY - 0.15;
  crownRing.castShadow = true;
  arena.add(crownRing);

  const crownCap = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.65, 24), curtainGlassMat);
  crownCap.scale.set(1, 1, 5.2 / 7.8);
  crownCap.position.y = apexY + 0.05;
  arena.add(crownCap);

  g.add(arena);
  envGroup.add(g);
}

function buildProspektBolshevikovAndMetro(envGroup, aoTex, radialAOTex, paintMat, panelTex, glazedTileTex) {
  const g = new THREE.Group();

  // 1. Wide 6-lane north-south asphalt avenue: X = -68, width = 20m (X ∈ [-78, -58]), z_three ∈ [-45, +85]
  const aveTex = makeAsphaltTextures(18, 3);
  const aveMat = new THREE.MeshStandardMaterial({
    map: aveTex.map,
    bumpMap: aveTex.bumpMap,
    bumpScale: 0.038,
    roughnessMap: aveTex.roughnessMap,
    roughness: 0.78,
    envMapIntensity: 0.9,
  });
  const ave = new THREE.Mesh(new THREE.PlaneGeometry(130, 20), aveMat);
  ave.rotation.x = -Math.PI / 2;
  ave.rotation.z = Math.PI / 2; // Align tire tracks north-south along Z
  ave.position.set(-68.0, 0.008, 20.0);
  ave.receiveShadow = true;
  g.add(ave);

  // Double solid centerline + 4 dashed lane dividers (gapped at Prospekt Pyatiletok intersection z ∈ [-31.2, -23.8])
  const addSolidLineSeg = (xPos, zStart, zEnd) => {
    const len = zEnd - zStart;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, len), paintMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(xPos, 0.019, (zStart + zEnd) / 2);
    g.add(m);
  };
  for (const dx of [-0.14, 0.14]) {
    addSolidLineSeg(-68.0 + dx, -44.0, -31.2);
    addSolidLineSeg(-68.0 + dx, -23.8, 84.0);
  }

  const dashGeo = new THREE.PlaneGeometry(0.13, 3.0);
  for (const lx of [-74.6, -71.3, -64.7, -61.4]) {
    for (let z = -42; z <= 82; z += 6.2) {
      if (z > -32.0 && z < -23.0) continue;
      const dash = new THREE.Mesh(dashGeo, paintMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(lx, 0.019, z);
      g.add(dash);
    }
  }

  // Pedestrian zebra crosswalks flanking the Prospekt Pyatiletok intersection
  const zebraGeo = new THREE.PlaneGeometry(0.55, 2.8);
  for (const cz of [-32.5, -22.5]) {
    for (let x = -76.5; x <= -59.5; x += 1.25) {
      const stripe = new THREE.Mesh(zebraGeo, paintMat);
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(x, 0.02, cz);
      g.add(stripe);
    }
  }

  // Concrete curbs along both sides of Prospekt Bolshevikov (gapped at intersection & parking entry)
  const curbMat = new THREE.MeshStandardMaterial({ color: '#878a8e', roughness: 0.88 });
  const addCurbSpan = (xPos, zMin, zMax) => {
    const len = zMax - zMin;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, len), curbMat);
    curb.position.set(xPos, 0.07, (zMin + zMax) / 2);
    curb.castShadow = true;
    curb.receiveShadow = true;
    g.add(curb);
    addGroundAOStrip(g, aoTex, xPos, (zMin + zMax) / 2, len, 0.85, Math.PI / 2, 0.52, 0.012);
  };
  // West edge (X = -78.1)
  addCurbSpan(-78.1, -45.0, -30.8);
  addCurbSpan(-78.1, -24.2, 85.0);
  // East edge (X = -57.9)
  addCurbSpan(-57.9, -45.0, -30.8);
  addCurbSpan(-57.9, -24.2, -18.8);
  addCurbSpan(-57.9, 0.2, 85.0);

  // Sidewalks flanking Prospekt Bolshevikov
  const sideWalkTex = makeGranitePlazaTextures(2, 24, '#b6b4ad', 4310);
  const sideWalkMat = new THREE.MeshStandardMaterial({
    map: sideWalkTex.map,
    bumpMap: sideWalkTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.88,
  });
  const westWalk = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 130), sideWalkMat);
  westWalk.rotation.x = -Math.PI / 2;
  westWalk.position.set(-80.8, 0.013, 20.0);
  westWalk.receiveShadow = true;
  g.add(westWalk);

  // Avenue streetlights along both sides of Prospekt Bolshevikov
  const poleMat = new THREE.MeshStandardMaterial({ color: '#7a828a', roughness: 0.5, metalness: 0.56 });
  const lampMat = new THREE.MeshStandardMaterial({ color: '#505860', roughness: 0.48, metalness: 0.5 });
  for (let z = -16; z <= 78; z += 22) {
    for (const [sx, dir] of [[-78.8, 1], [-57.2, -1]]) {
      const lampG = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 8.4, 8), poleMat);
      pole.position.y = 4.2;
      pole.castShadow = true;
      lampG.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.08, 0.08), poleMat);
      arm.position.set(dir * 1.0, 8.35, 0);
      lampG.add(arm);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.16, 0.34), lampMat);
      head.position.set(dir * 2.0, 8.28, 0);
      lampG.add(head);

      lampG.position.set(sx, 0, z);
      g.add(lampG);
    }
  }

  // A few cars along Prospekt Bolshevikov for realistic urban scale
  const aveCars = [
    { x: -63.0, z: 10.0, yaw: Math.PI / 2, color: '#394c5e', style: 'sedan' },
    { x: -66.2, z: 46.0, yaw: Math.PI / 2, color: '#c4c7ca', style: 'hatch' },
    { x: -72.8, z: 28.0, yaw: -Math.PI / 2, color: '#7a2f2e', style: 'sedan' },
    { x: -69.8, z: 66.0, yaw: -Math.PI / 2, color: '#3b4a41', style: 'sedan' },
  ];
  for (const ac of aveCars) {
    const car = makeDetailedCar({ color: ac.color, style: ac.style, radialAOTex });
    car.position.set(ac.x, 0, ac.z);
    car.rotation.y = ac.yaw;
    g.add(car);
  }

  // 2. Paved Metro Square seamlessly linking Prospekt Bolshevikov (X = -57.8) and Ice Palace Plaza (X = -36)
  const sqTex = makeGranitePlazaTextures(6, 10, '#bebcb6', 4322);
  const sqMat = new THREE.MeshStandardMaterial({
    map: sqTex.map,
    bumpMap: sqTex.bumpMap,
    bumpScale: 0.028,
    roughness: 0.86,
  });
  const metroSquare = new THREE.Mesh(new THREE.PlaneGeometry(22.2, 42.0), sqMat);
  metroSquare.rotation.x = -Math.PI / 2;
  metroSquare.position.set(-46.9, 0.013, 43.0);
  metroSquare.receiveShadow = true;
  g.add(metroSquare);

  // 3. ICONIC ROUND DOMED PAVILION OF METRO STATION «ПРОСПЕКТ БОЛЬШЕВИКОВ» at (-48, 0, +42)
  const metro = new THREE.Group();
  metro.position.set(-48.0, 0, 42.0);

  const metroAO = new THREE.Mesh(
    new THREE.PlaneGeometry(24.5, 24.5),
    new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  metroAO.rotation.x = -Math.PI / 2;
  metroAO.position.y = 0.02;
  metro.add(metroAO);

  const whiteConcreteMat = new THREE.MeshStandardMaterial({ color: '#d4d1c9', roughness: 0.76 });
  const metroGlassMat = new THREE.MeshStandardMaterial({
    color: '#3c6282',
    roughness: 0.08,
    metalness: 0.38,
    envMapIntensity: 2.3,
  });
  const metroTrimMat = new THREE.MeshStandardMaterial({ color: '#bfc6ce', roughness: 0.35, metalness: 0.55 });
  const domeMat = new THREE.MeshStandardMaterial({ color: '#c4c8cc', roughness: 0.44, metalness: 0.35 });

  // Stepped circular granite plinth
  const mBase = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 11.2, 0.36, 36), curbMat);
  mBase.position.y = 0.18;
  mBase.receiveShadow = true;
  metro.add(mBase);

  // Cylindrical glazed base drum (radius = 8.4m, height = 4.6m)
  const mDrum = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.4, 4.6, 36), metroGlassMat);
  mDrum.position.y = 2.6;
  mDrum.castShadow = true;
  metro.add(mDrum);

  // 24 vertical silver glazing mullions + 16 slim perimeter columns supporting the wide canopy ring
  const mullGeo = new THREE.BoxGeometry(0.14, 4.65, 0.20);
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const mull = new THREE.Mesh(mullGeo, metroTrimMat);
    mull.position.set(Math.cos(ang) * 8.44, 2.6, Math.sin(ang) * 8.44);
    mull.rotation.y = -ang;
    metro.add(mull);
  }
  const colGeo = new THREE.CylinderGeometry(0.18, 0.20, 4.5, 8);
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const col = new THREE.Mesh(colGeo, whiteConcreteMat);
    col.position.set(Math.cos(ang) * 9.85, 2.5, Math.sin(ang) * 9.85);
    col.castShadow = true;
    metro.add(col);
  }

  // Iconic overhanging white concrete canopy ring (radius = 10.7m, y = 4.6..5.45)
  const canopyRing = new THREE.Mesh(new THREE.CylinderGeometry(10.7, 10.5, 0.85, 36), whiteConcreteMat);
  canopyRing.position.y = 5.02;
  canopyRing.castShadow = true;
  canopyRing.receiveShadow = true;
  metro.add(canopyRing);

  // Shallow ribbed dome (y = 5.45..8.8, radius = 8.7m)
  const mTheta = Math.PI * 0.34;
  const mDomeScaleY = 6.2;
  const mDomeRad = 8.7 / Math.sin(mTheta);
  const mDomeBaseY = 5.42 - Math.cos(mTheta) * mDomeScaleY;
  const mDome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, mTheta),
    domeMat
  );
  mDome.scale.set(mDomeRad, mDomeScaleY, mDomeRad);
  mDome.position.y = mDomeBaseY;
  mDome.castShadow = true;
  mDome.receiveShadow = true;
  metro.add(mDome);

  // 16 radial concrete ribs across the metro pavilion dome
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const pts = [];
    for (let s = 0; s <= 6; s++) {
      const phi = mTheta * (1 - (s / 6) * 0.82);
      pts.push(new THREE.Vector3(
        Math.cos(ang) * Math.sin(phi) * mDomeRad,
        mDomeBaseY + Math.cos(phi) * mDomeScaleY + 0.08,
        Math.sin(ang) * Math.sin(phi) * mDomeRad
      ));
    }
    const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.11, 5, false), whiteConcreteMat);
    metro.add(rib);
  }

  // Central circular crown skylight on metro dome
  const mApexY = mDomeBaseY + mDomeScaleY;
  const mLantern = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 0.55, 20), whiteConcreteMat);
  mLantern.position.y = mApexY - 0.1;
  metro.add(mLantern);

  // Illuminated SPb Metro «М ПРОСПЕКТ БОЛЬШЕВИКОВ» sign mounted on the NW canopy fascia
  const mSignMat = new THREE.MeshStandardMaterial({
    map: makeMetroSignTexture(),
    emissive: '#143866',
    emissiveIntensity: 0.35,
    roughness: 0.32,
  });
  const mSign = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.35, 0.24), mSignMat);
  mSign.position.set(-7.6, 5.15, -7.6);
  mSign.rotation.y = Math.PI * 0.25;
  metro.add(mSign);

  g.add(metro);

  // 4. Far-west 12-story Soviet/SPb residential blocks across Prospekt Bolshevikov (X = -91, z = +15, +55)
  g.add(buildHighRiseTower({
    x: -91, z: 15, width: 24, depth: 12, floors: 12,
    brickHex: '#a59e92', trimHex: '#d2ccc2', rotY: Math.PI / 2, aoTex,
  }));
  g.add(buildHighRiseTower({
    x: -91, z: 55, width: 26, depth: 12, floors: 12,
    brickHex: '#965446', trimHex: '#d0cac0', rotY: Math.PI / 2, aoTex,
  }));

  envGroup.add(g);
}

function buildSouthOkkervilPark(envGroup, aoTex, radialAOTex, panelTex, glazedTileTex) {
  const g = new THREE.Group();

  // 1. Curved pale park footpaths on BOTH banks of the southern Okkervil River (InstancedMesh for 60 FPS)
  const pathMat = new THREE.MeshStandardMaterial({ color: '#c4bdb1', roughness: 0.92 });
  const edgeMat = new THREE.MeshStandardMaterial({ color: '#9c968b', roughness: 0.94 });
  const pathW = 2.8;
  const slabGeo = new THREE.BoxGeometry(1.45, 0.05, pathW);
  const edgeGeo = new THREE.BoxGeometry(1.46, 0.07, 0.13);

  const westCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(55.0, 0.02, 10.0),
    new THREE.Vector3(55.0, 0.02, 26.0),
    new THREE.Vector3(55.0, 0.02, 44.0),
    new THREE.Vector3(55.0, 0.02, 62.0),
    new THREE.Vector3(55.0, 0.02, 82.0),
  ]);
  const eastSouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(91.0, 0.02, 26.8),
    new THREE.Vector3(91.0, 0.02, 42.0),
    new THREE.Vector3(91.0, 0.02, 58.0),
    new THREE.Vector3(91.0, 0.02, 72.0),
    new THREE.Vector3(91.0, 0.02, 82.0),
  ]);
  const eastNorthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(91.0, 0.02, 21.2),
    new THREE.Vector3(91.0, 0.02, 8.0),
    new THREE.Vector3(91.0, 0.02, -6.0),
    new THREE.Vector3(91.0, 0.02, -21.0),
  ]);

  const slabMatrices = [];
  const edgeMatrices = [];
  const dummy = new THREE.Object3D();

  for (const [curve, segs, widthScale] of [
    [westCurve, 56, 1.0],
    [eastSouthCurve, 44, 0.78],
    [eastNorthCurve, 34, 0.78],
  ]) {
    const halfW = (pathW * widthScale) / 2;
    for (let i = 0; i < segs; i++) {
      const t = (i + 0.5) / segs;
      const pt = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const yaw = -Math.atan2(tan.z, tan.x);

      dummy.position.set(pt.x, 0.015, pt.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, widthScale);
      dummy.updateMatrix();
      slabMatrices.push(dummy.matrix.clone());

      for (const side of [-1, 1]) {
        const nx = -tan.z * side * halfW;
        const nz = tan.x * side * halfW;
        dummy.position.set(pt.x + nx, 0.025, pt.z + nz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        edgeMatrices.push(dummy.matrix.clone());
      }
    }
  }

  const slabIM = new THREE.InstancedMesh(slabGeo, pathMat, slabMatrices.length);
  for (let i = 0; i < slabMatrices.length; i++) slabIM.setMatrixAt(i, slabMatrices[i]);
  slabIM.instanceMatrix.needsUpdate = true;
  slabIM.receiveShadow = true;
  g.add(slabIM);

  const edgeIM = new THREE.InstancedMesh(edgeGeo, edgeMat, edgeMatrices.length);
  for (let i = 0; i < edgeMatrices.length; i++) edgeIM.setMatrixAt(i, edgeMatrices[i]);
  edgeIM.instanceMatrix.needsUpdate = true;
  edgeIM.receiveShadow = true;
  g.add(edgeIM);

  // 2. Park benches along riverfront footpaths (strictly clear of bridge exit 88..98, z=20..32)
  const woodMat = new THREE.MeshStandardMaterial({ color: '#7a5234', roughness: 0.84 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#2e343b', roughness: 0.56, metalness: 0.58 });
  for (const t of [0.18, 0.42, 0.66, 0.86]) {
    const wp = westCurve.getPoint(t);
    const wb = createParkBench(woodMat, ironMat);
    wb.position.set(wp.x + 1.9, 0.015, wp.z);
    wb.rotation.y = Math.PI / 2;
    g.add(wb);

    const ep = eastSouthCurve.getPoint(t);
    if (ep.z > 36.0) {
      const eb = createParkBench(woodMat, ironMat);
      eb.position.set(ep.x - 1.7, 0.015, ep.z);
      eb.rotation.y = -Math.PI / 2;
      g.add(eb);
    }
  }

  // 3. Clusters of 42 lush birch / oak / pine trees using shared geometries & InstancedMesh (60 FPS!)
  const rng = createRng(8842);
  const birchBarkMat = new THREE.MeshStandardMaterial({ map: makeBirchBarkTexture(), roughness: 0.86 });
  const darkBarkTex = makeBarkTextures();
  const darkBarkMat = new THREE.MeshStandardMaterial({
    map: darkBarkTex.map,
    bumpMap: darkBarkTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.94,
  });
  const birchLeafMat = new THREE.MeshStandardMaterial({ color: '#456d31', roughness: 0.88, flatShading: true });
  const oakLeafMat = new THREE.MeshStandardMaterial({ color: '#2c4c23', roughness: 0.88, flatShading: true });
  const pineNeedleMat = new THREE.MeshStandardMaterial({ color: '#1e3a1d', roughness: 0.88, flatShading: true });

  const trunkGeo = new THREE.CylinderGeometry(0.10, 0.20, 3.6, 7);
  trunkGeo.translate(0, 1.8, 0);
  const birchCrownGeo = makeJitteredClusterGeo(1.35, 1, 8843, 0.95, 1.35, 0.95);
  const oakCrownGeo = makeJitteredClusterGeo(1.55, 1, 8844, 1.25, 0.95, 1.25);
  const pineTierGeo = makeJitteredClusterGeo(1.15, 1, 8845, 1.25, 0.65, 1.25);
  const aoDiscGeo = new THREE.PlaneGeometry(4.2, 4.2);
  aoDiscGeo.rotateX(-Math.PI / 2);

  // Curated park tree clusters on West Bank (X = 52..69) & extended Far-East Bank Meadow (X = 94..160, z = -56..+88)
  // Leaving plenty of open green meadow directly east & southeast of Ледовый мост (X = 88..138, z = 14..50)
  // for the fleeing Zenit crowd to scatter across!
  const treeSpots = [
    // West bank grove (between Ice Palace plaza X=48 and west river bank)
    [53.5, 11.5, 'birch', 1.05], [57.8, 14.0, 'oak', 0.96], [52.5, 20.5, 'pine', 1.08],
    [58.5, 25.5, 'birch', 0.94], [54.0, 31.5, 'oak', 1.12], [58.0, 36.5, 'birch', 0.98],
    [53.0, 44.5, 'pine', 1.04], [58.5, 49.0, 'oak', 1.00], [54.5, 56.5, 'birch', 1.08],
    [59.5, 62.5, 'oak', 0.95], [53.5, 69.5, 'pine', 1.10], [60.5, 74.0, 'birch', 1.02],
    [55.0, 79.0, 'oak', 0.96], [69.0, 16.5, 'birch', 0.88], [69.5, 34.0, 'birch', 0.92],
    [70.2, 52.0, 'oak', 0.94], [71.5, 71.0, 'birch', 0.90],
    // East bank northern park meadow (z = -56..-34 and -18..+10)
    [106.0, -52.0, 'birch', 1.06], [118.0, -45.0, 'oak', 1.10], [132.0, -50.0, 'birch', 1.02],
    [146.0, -42.0, 'oak', 1.08], [156.0, -54.0, 'birch', 1.04], [114.0, -35.0, 'birch', 0.96],
    [138.0, -36.0, 'oak', 1.04], [154.0, -34.0, 'birch', 1.00],
    [116.0, -14.0, 'birch', 1.04], [128.0, -16.5, 'oak', 1.10], [144.0, -12.0, 'birch', 1.02],
    [156.0, -16.0, 'oak', 1.08], [118.0, -2.0, 'birch', 0.98], [134.0, -4.5, 'oak', 1.06],
    [152.0, -1.5, 'birch', 1.05], [102.0, 6.5, 'birch', 1.00], [116.0, 8.0, 'oak', 1.04],
    [136.0, 6.0, 'birch', 1.02], [154.0, 8.5, 'oak', 1.10],
    // Far-east meadow backdrop behind the open grass field (X = 140..160, z = +16..+52)
    [144.0, 18.0, 'birch', 1.04], [155.0, 22.0, 'oak', 1.12], [147.0, 31.0, 'birch', 0.98],
    [158.0, 36.0, 'oak', 1.06], [152.0, 46.0, 'birch', 1.04],
    // Southern far-bank meadow & park (z = +44..+86, keeping SE footpath & open field clear)
    [96.0, 44.0, 'oak', 1.06], [103.5, 52.0, 'birch', 1.00], [112.5, 56.5, 'oak', 1.08],
    [97.0, 62.0, 'birch', 1.04], [108.0, 66.0, 'pine', 1.08], [122.0, 64.0, 'birch', 1.02],
    [136.0, 68.0, 'oak', 1.10], [152.0, 72.0, 'birch', 1.04], [99.5, 74.5, 'oak', 1.08],
    [112.0, 77.5, 'birch', 1.02], [128.0, 79.0, 'oak', 1.06], [144.0, 82.0, 'birch', 1.00],
    [104.5, 84.5, 'oak', 0.98], [158.0, 84.0, 'oak', 1.04],
  ];

  const birchTrunks = [];
  const darkTrunks = [];
  const birchCrowns = [];
  const oakCrowns = [];
  const pineCrowns = [];
  const aoDiscs = [];

  for (const [tx, tz, kind, sc] of treeSpots) {
    // Keep all park trees strictly clear of наб. РЕКИ ОККЕРВИЛЬ (X = 60.5..66.5),
    // the 14m Okkervil River + banks + east riverside path (X = 67..93.2),
    // and Ледовый мост exit (X = 88..100, z = +19..+33)
    if (tx > 58.2 && tx < 93.5) continue;
    if (tx > 86.0 && tx < 102.0 && tz > 18.0 && tz < 34.0) continue;
    // Ground contact AO
    dummy.position.set(tx, 0.016, tz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sc, 1, sc);
    dummy.updateMatrix();
    aoDiscs.push(dummy.matrix.clone());

    // Trunk
    const trunkHScale = kind === 'pine' ? sc * 1.45 : kind === 'birch' ? sc * 1.15 : sc * 0.92;
    dummy.position.set(tx, 0, tz);
    dummy.rotation.set((rng() - 0.5) * 0.06, rng() * Math.PI * 2, (rng() - 0.5) * 0.06);
    dummy.scale.set(sc * (kind === 'birch' ? 0.72 : 1.0), trunkHScale, sc * (kind === 'birch' ? 0.72 : 1.0));
    dummy.updateMatrix();
    if (kind === 'birch') birchTrunks.push(dummy.matrix.clone());
    else darkTrunks.push(dummy.matrix.clone());

    // Layered multi-cluster canopy
    if (kind === 'birch') {
      for (let k = 0; k < 3; k++) {
        dummy.position.set(
          tx + (rng() - 0.5) * 0.85 * sc,
          (3.6 + k * 1.05) * sc,
          tz + (rng() - 0.5) * 0.85 * sc
        );
        dummy.rotation.set(rng() * 2, rng() * 3, rng() * 2);
        dummy.scale.setScalar(sc * (0.95 - k * 0.16));
        dummy.updateMatrix();
        birchCrowns.push(dummy.matrix.clone());
      }
    } else if (kind === 'oak') {
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI * 2 + rng();
        dummy.position.set(
          tx + Math.cos(ang) * 0.75 * sc,
          (3.4 + (k % 2) * 0.95) * sc,
          tz + Math.sin(ang) * 0.75 * sc
        );
        dummy.rotation.set(rng() * 2, rng() * 3, rng() * 2);
        dummy.scale.setScalar(sc * (0.85 + rng() * 0.28));
        dummy.updateMatrix();
        oakCrowns.push(dummy.matrix.clone());
      }
    } else {
      for (let t = 0; t < 4; t++) {
        dummy.position.set(tx, (2.2 + t * 1.25) * sc, tz);
        dummy.rotation.set(0, t * 1.1 + rng(), 0);
        dummy.scale.setScalar(sc * (1.22 - t * 0.24));
        dummy.updateMatrix();
        pineCrowns.push(dummy.matrix.clone());
      }
    }
  }

  const pushIM = (geo, mat, mats, cast = true, recv = true) => {
    if (!mats.length) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = cast;
    im.receiveShadow = recv;
    g.add(im);
  };

  pushIM(trunkGeo, birchBarkMat, birchTrunks, true, true);
  pushIM(trunkGeo, darkBarkMat, darkTrunks, true, true);
  pushIM(birchCrownGeo, birchLeafMat, birchCrowns, true, true);
  pushIM(oakCrownGeo, oakLeafMat, oakCrowns, true, true);
  pushIM(pineTierGeo, pineNeedleMat, pineCrowns, true, true);
  pushIM(
    aoDiscGeo,
    new THREE.MeshBasicMaterial({ map: radialAOTex, transparent: true, opacity: 0.55, depthWrite: false }),
    aoDiscs,
    false,
    false
  );

  // 3b. Scattered low-poly park bushes across the far-east meadow (X = 95..162, z = -54..+86),
  // keeping the bridge exit (88..102, 18..34) and central open grass field directly east/SE of the bridge clear
  const bushGeo = makeJitteredClusterGeo(0.85, 1, 8846, 1.35, 0.78, 1.25);
  const bushMat = new THREE.MeshStandardMaterial({ color: '#395e29', roughness: 0.90, flatShading: true });
  const bushSpots = [
    [98.0, -44.0, 1.05], [112.0, -48.0, 1.15], [126.0, -41.0, 0.95], [142.0, -48.0, 1.10],
    [102.0, -14.0, 1.00], [121.0, -12.0, 1.12], [139.0, -15.0, 0.98], [153.0, -9.0, 1.08],
    [98.0, -1.0, 0.95], [114.0, 4.0, 1.05], [131.0, 2.0, 1.15], [148.0, 5.0, 1.00],
    [142.0, 24.0, 1.12], [154.0, 28.0, 1.05], [146.0, 40.0, 0.98], [157.0, 48.0, 1.10],
    [97.5, 48.5, 1.02], [107.0, 58.0, 1.15], [118.0, 62.0, 0.96], [134.0, 72.0, 1.08],
    [148.0, 76.0, 1.04], [103.0, 78.0, 1.00], [124.0, 82.0, 1.12],
  ];
  const bushMats = [];
  for (const [bx, bz, bs] of bushSpots) {
    dummy.position.set(bx, 0.42 * bs, bz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(bs);
    dummy.updateMatrix();
    bushMats.push(dummy.matrix.clone());
  }
  pushIM(bushGeo, bushMat, bushMats, true, true);

  // 4. Distant SPb residential blocks framing the southern horizon (z_three ≈ +85..+90, facing north)
  g.add(buildHighRiseTower({
    x: -42, z: 89, width: 22, depth: 12, floors: 12,
    brickHex: '#9c958a', trimHex: '#cec8be', rotY: Math.PI, aoTex,
  }));
  g.add(buildNeighbor137Block(12, 90, 32, 9, panelTex, glazedTileTex, aoTex, Math.PI));
  g.add(buildHighRiseTower({
    x: 56, z: 87, width: 20, depth: 12, floors: 12,
    brickHex: '#934b3d', trimHex: '#d0cac0', rotY: Math.PI, aoTex,
  }));
  g.add(buildHighRiseTower({
    x: 122, z: 85, width: 20, depth: 13, floors: 14,
    brickHex: '#b7b1a6', trimHex: '#8d4739', rotY: Math.PI - 0.08, aoTex,
  }));

  envGroup.add(g);
}

// ============================================================================
// MAIN EXPORT: buildEnvironment(scene, renderer)
// ============================================================================

export function buildEnvironment(scene, renderer) {
  // 1. Atmosphere, Rich Golden-Hour Sky Dome & Balanced PMREM Environment Map (ptikh.net/spb style)
  scene.background = new THREE.Color('#b8b0a8');
  scene.fog = new THREE.FogExp2('#b8b0a8', 0.0052);

  const skyTex = makeSkyTexture();

  // Bake procedural sky dome into PMREM environment map (balanced at 0.65 so shadows stay deep & crisp!)
  if (renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(skyTex);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.65;
    pmrem.dispose();
  }

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(280, 48, 24),
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  scene.add(skyDome);

  // Bright warm afternoon sun + cool-blue sky fill (clear daylight, NOT dark!)
  const hemiLight = new THREE.HemisphereLight('#c4dcf6', '#696258', 1.25);
  scene.add(hemiLight);

  // Warm afternoon sun (~35° elevation) casting crisp, grounded shadows
  const sunLight = new THREE.DirectionalLight('#ffecd4', 2.55);
  sunLight.position.set(36, 30, 24);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 6;
  sunLight.shadow.camera.far = 200;
  sunLight.shadow.camera.left = -64;
  sunLight.shadow.camera.right = 76;
  sunLight.shadow.camera.top = 56;
  sunLight.shadow.camera.bottom = -56;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);

  const envGroup = new THREE.Group();
  scene.add(envGroup);

  const aoTex = makeAOStripTexture();
  const radialAOTex = makeRadialAOTexture();

  // 2. Ground (380x310 sculpted with deeply carved Okkervil River channel, covering X ∈ [-154, +226]), Asphalt Lot & Upper Road
  const grassTex = makeGrassTextures();
  grassTex.map.repeat.set(38, 31);
  grassTex.bumpMap.repeat.set(38, 31);

  const groundGeo = new THREE.PlaneGeometry(380, 310, 270, 140);
  groundGeo.rotateX(-Math.PI / 2);
  // Deeply carve the straight North-South Okkervil River channel (centered at X = +77.0):
  // Flat riverbed y = -1.8m across X ∈ [70, 84], sloping smoothly up to y = 0 at X = 67 and X = 87,
  // guaranteeing ZERO grass pokes through the blue-teal water plane at y = -0.45m!
  const gPos = groundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const wx = gPos.getX(i) + 36;
    const wz = gPos.getZ(i) - 5;
    if (wz >= -98 && wz <= 98) {
      const dist = Math.abs(wx - OKKERVIL_CENTER_X);
      if (dist <= 7.0) {
        gPos.setY(i, -1.8);
      } else if (dist < 10.0) {
        const u = (10.0 - dist) / 3.0;
        const smooth = u * u * (3 - 2 * u);
        gPos.setY(i, -1.8 * smooth);
      }
    }
  }
  groundGeo.computeVertexNormals();

  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({
      map: grassTex.map,
      bumpMap: grassTex.bumpMap,
      bumpScale: 0.048,
      roughness: 0.95,
    })
  );
  ground.position.set(36, -0.025, -5);
  ground.receiveShadow = true;
  envGroup.add(ground);

  // Seamless extended asphalt parking lot: X ∈ [-56, +62] (width 118m, centered at X = +3.0), z_three ∈ [-18.8, 0]
  const lotTex = makeAsphaltTextures(15, 3);
  const lotMat = new THREE.MeshStandardMaterial({
    map: lotTex.map,
    bumpMap: lotTex.bumpMap,
    bumpScale: 0.038,
    roughnessMap: lotTex.roughnessMap,
    roughness: 0.78,
    envMapIntensity: 0.9,
  });
  const lot = new THREE.Mesh(new THREE.PlaneGeometry(118, 18.8), lotMat);
  lot.rotation.x = -Math.PI / 2;
  lot.position.set(3.0, 0.0, -9.4);
  lot.receiveShadow = true;
  envGroup.add(lot);

  // Prospekt Pyatiletok upper road: X ∈ [-68, +38] (width 106m, centered at X = -15.0), z_three = -27.5
  const roadTex = makeAsphaltTextures(14, 1.1);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex.map,
    bumpMap: roadTex.bumpMap,
    bumpScale: 0.038,
    roughnessMap: roadTex.roughnessMap,
    roughness: 0.78,
    envMapIntensity: 0.9,
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(106, 6.0), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(-15.0, 0.005, -27.5);
  road.receiveShadow = true;
  envGroup.add(road);

  // Beveled concrete curbs (with AO contact shadows), footpath, manholes, streetlights & low fence
  buildBeveledCurbs(envGroup, aoTex);
  buildCurvedFootpath(envGroup);
  buildManholeCovers(envGroup);
  buildStreetlights(envGroup);
  buildCourtyardRailing(envGroup);

  // Grounded AO strips along the lawn edges framing the courtyard
  addGroundAOStrip(envGroup, aoTex, -5, -18.95, 102, 1.0, 0, 0.45, 0.01);
  addGroundAOStrip(envGroup, aoTex, -14, -24.15, 104, 0.95, 0, 0.45, 0.01);

  // Slightly weathered painted white parking stall lines + dashed road centerline
  const paintTex = makeWeatheredPaintTexture();
  const paintMat = new THREE.MeshStandardMaterial({
    map: paintTex,
    color: '#d4d0c6',
    transparent: true,
    opacity: 0.80,
    roughness: 0.88,
    depthWrite: false,
  });

  // Main Zone 2 + Zone 1 & Zone 3 extended parking lines
  const midLine = new THREE.Mesh(new THREE.PlaneGeometry(102, 0.14), paintMat);
  midLine.rotation.x = -Math.PI / 2;
  midLine.position.set(1.5, 0.015, -8.8);
  midLine.receiveShadow = true;
  envGroup.add(midLine);

  const stallGeo = new THREE.PlaneGeometry(0.13, 7.2);
  for (let x = -48.6; x <= 51.4; x += 2.7) {
    const stall = new THREE.Mesh(stallGeo, paintMat);
    stall.rotation.x = -Math.PI / 2;
    stall.rotation.z = 0.12;
    stall.position.set(x, 0.015, -8.8);
    stall.receiveShadow = true;
    envGroup.add(stall);
  }

  const dashGeo = new THREE.PlaneGeometry(2.6, 0.13);
  for (let x = -62; x <= 35; x += 5.4) {
    const dash = new THREE.Mesh(dashGeo, paintMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(x, 0.018, -27.5);
    envGroup.add(dash);
  }

  // 3 distant parked cars along the far road edge (Z = -29.35)
  const distantCars = [
    { x: -18.5, z: -29.35, yaw: 0.02, color: '#4a5a6a', style: 'sedan' },
    { x: 6.2, z: -29.35, yaw: Math.PI - 0.03, color: '#a29b88', style: 'sedan' },
    { x: 24.8, z: -29.35, yaw: 0.01, color: '#3e5447', style: 'hatch' },
  ];
  for (const dc of distantCars) {
    const car = makeDetailedCar({ color: dc.color, style: dc.style, radialAOTex });
    car.position.set(dc.x, 0, dc.z);
    car.rotation.y = dc.yaw;
    envGroup.add(car);
  }

  // ZONE 1 (FAR LEFT) parked Lada/Zhiguli sedans on left parking edge
  const zone1Cars = [
    { x: -38, z: -4, yaw: 0.08, color: '#8d3632', style: 'sedan' },
    { x: -30, z: -6, yaw: -0.06, color: '#586e82', style: 'sedan' },
  ];
  for (const zc of zone1Cars) {
    const car = makeDetailedCar({ color: zc.color, style: zc.style, radialAOTex });
    car.position.set(zc.x, 0, zc.z);
    car.rotation.y = zc.yaw;
    envGroup.add(car);
  }

  // ZONE 3 (FAR RIGHT) parked cars in Zone 3 parking lot
  const zone3Cars = [
    { x: 40, z: -12, yaw: Math.PI + 0.05, color: '#2b323b', style: 'sedan' },
    { x: 32, z: -9, yaw: -0.04, color: '#bfc7d0', style: 'sedan' },
  ];
  for (const zc of zone3Cars) {
    const car = makeDetailedCar({ color: zc.color, style: zc.style, radialAOTex });
    car.position.set(zc.x, 0, zc.z);
    car.rotation.y = zc.yaw;
    envGroup.add(car);
  }

  // 3. Authentic SPb Prospekt Pyatiletok Streetscape:
  //    Zone 2 landmarks + Zone 1 blue fence, billboard & 12-story towers + Zone 3 hangar, masts, tires, river, bridge & high-rises
  const panelTex = makeConcretePanelTextures('#9e9384', 4, 2);
  const glazedTileTex = makeGlazedTilePlinthTextures();
  const facadeTex = make137FacadeTextures();

  // Zone 2 core architecture (preserved identically!)
  envGroup.add(buildPanelBuilding(panelTex, glazedTileTex, facadeTex, aoTex));
  envGroup.add(buildWhiteBuilding(aoTex));
  envGroup.add(buildTowerCrane());
  envGroup.add(buildHorizonDistrict());

  // Zone 1 far-left: blue corrugated construction fence, roadside billboard & tall 12-story SPb apartment towers
  envGroup.add(buildBlueConstructionFence(aoTex));
  envGroup.add(buildStreetBillboard(-39, -31.2, 0.14, radialAOTex));
  envGroup.add(buildHighRiseTower({ x: -38, z: -47, width: 19, depth: 12, floors: 12, brickHex: '#a9a296', trimHex: '#d0cac0', rotY: 0.03, aoTex }));
  envGroup.add(buildHighRiseTower({ x: -60, z: -45, width: 21, depth: 12, floors: 12, brickHex: '#9d978c', trimHex: '#c8c2b7', rotY: 0.05, aoTex }));
  envGroup.add(buildNeighbor137Block(-80, -45.5, 22, 9, panelTex, glazedTileTex, aoTex, 0.07));

  // Zone 3 far-right: 3 tall twin-head parking floodlight masts, sports hangar/rink, tire ring,
  // наб. РЕКИ ОККЕРВИЛЬ, Клочков мост, 14m Okkervil River & Ледовый мост
  for (const mx of [26, 44, 58.8]) {
    envGroup.add(buildFloodlightMast(mx, -18.6, radialAOTex));
  }
  envGroup.add(buildSportsHangar(aoTex));
  envGroup.add(buildNeighbor137Block(128, -58.0, 26, 9, panelTex, glazedTileTex, aoTex, -0.04));
  envGroup.add(buildTireRing(62.5, 14.0, radialAOTex));
  buildEmbankmentRoad(envGroup, aoTex);
  buildKlochkovBridge(envGroup, aoTex, roadMat, paintMat);
  buildOkkervilRiver(envGroup, radialAOTex);
  buildOkkervilBridge(envGroup, aoTex, radialAOTex);
  buildParkFootpath(envGroup);

  // Distant St. Petersburg 137-series & panel apartment high-rises on the far-east horizon (X = +165..+185, z_three = -35..+35),
  // leaving a wide open green park/meadow across the far bank directly east & southeast of Ледовый мост (X = 88..165)
  envGroup.add(buildNeighbor137Block(172, -32, 28, 12, panelTex, glazedTileTex, aoTex, -Math.PI / 2));
  envGroup.add(buildHighRiseTower({ x: 178, z: -10, width: 22, depth: 13, floors: 16, brickHex: '#c6bfb4', trimHex: '#8f4b3c', rotY: -Math.PI / 2 + 0.03, aoTex }));
  envGroup.add(buildNeighbor137Block(170, 12, 30, 12, panelTex, glazedTileTex, aoTex, -Math.PI / 2 - 0.02));
  envGroup.add(buildHighRiseTower({ x: 180, z: 34, width: 22, depth: 13, floors: 15, brickHex: '#a39c91', trimHex: '#d2ccc2', rotY: -Math.PI / 2 - 0.04, aoTex }));
  envGroup.add(buildHighRiseTower({ x: 168, z: -54, width: 20, depth: 13, floors: 14, brickHex: '#944a3b', trimHex: '#d2ccc2', rotY: -0.10, aoTex }));

  // South Side (z_three > 0): Near Promenade, Iconic Ice Palace (Ледовый дворец), Prospekt Bolshevikov & Metro Pavilion, Southern Okkervil Park
  buildSouthSidewalkAndBoulevard(envGroup, aoTex, radialAOTex);
  buildIcePalaceAndPlaza(envGroup, aoTex, radialAOTex);
  buildProspektBolshevikovAndMetro(envGroup, aoTex, radialAOTex, paintMat, panelTex, glazedTileTex);
  buildSouthOkkervilPark(envGroup, aoTex, radialAOTex, panelTex, glazedTileTex);

  // 4. Realistic Multi-Branch Trees & Background Bushes (ALL collisions resolved!)
  const pineGroup = new THREE.Group();
  scene.add(pineGroup);
  // Placed well clear of silver_car at (-20.5, -8.5)
  pineGroup.add(makeRealisticPine(-11.5, 2.2, 1.02, 101, radialAOTex));
  pineGroup.add(makeRealisticPine(12.5, 2.0, 0.98, 202, radialAOTex));

  // Clearly on the lawn (Z = -21.8), completely clear of road (Z = -24.5..-30.5) & buses (Z = -27.4)
  envGroup.add(makeDeciduousTree(-8.5, -21.8, 0.88, 303, radialAOTex));
  envGroup.add(makeDeciduousTree(-36.0, -21.8, 0.92, 304, radialAOTex));
  envGroup.add(makeDeciduousTree(-52.0, -22.0, 0.96, 305, radialAOTex));
  envGroup.add(makeDeciduousTree(35.0, -21.8, 0.90, 306, radialAOTex));
  buildBackgroundBushes(envGroup, radialAOTex);

  // 5. Detailed 2005-Era Active Vehicles (dark_hatch, red_sedan, silver_car, tour_bus, tour_bus_2)
  const tourBus1 = makeTourBus({
    livery: 'submariner',
    bodyColor: '#eef1f5',
    textureUrl: 'assets/submariner.png',
    radialAOTex,
  });

  const tourBus2 = makeTourBus({
    livery: 'vdvizhe',
    bodyColor: '#111318',
    textureUrl: 'assets/vdvizhe.png',
    radialAOTex,
  });
  tourBus2.visible = false; // Shown automatically when driven by scene_data.json

  const vehicleMeshes = {
    dark_hatch: makeDetailedCar({ color: '#3d4a46', style: 'hatch', radialAOTex }),
    red_sedan: makeDetailedCar({ color: '#ad2626', style: 'sedan', radialAOTex }),
    silver_car: makeDetailedCar({ color: '#c6cfd8', style: 'sedan', radialAOTex }),
    tour_bus: tourBus1,
    tour_bus_2: tourBus2,
  };
  Object.values(vehicleMeshes).forEach((m) => scene.add(m));

  return { pineGroup, vehicleMeshes };
}
