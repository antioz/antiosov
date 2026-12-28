import * as THREE from 'three';

// --- Deterministic PRNG / Hash per Agent ID ---
function hashId(id) {
  const s = String(id);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed, salt = 0) {
  let x = (seed ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function getHexLuminance(hex) {
  if (!hex || typeof hex !== 'string') return 128;
  const h = hex.replace('#', '');
  if (h.length !== 6) return 128;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return 128;
  return r * 0.299 + g * 0.587 + b * 0.114;
}

function isLightHex(hex) {
  return getHexLuminance(hex) > 175;
}

function isDarkHex(hex) {
  return getHexLuminance(hex) < 105;
}

// --- Shared Procedural Textures ---
function makeContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(10, 14, 18, 0.56)');
  g.addColorStop(0.45, 'rgba(10, 14, 18, 0.30)');
  g.addColorStop(0.78, 'rgba(10, 14, 18, 0.08)');
  g.addColorStop(1.0, 'rgba(10, 14, 18, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSmokePuffTexture(variant = 0) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Soft, dense, multi-lobe billowing cumulus-like pyro smoke cloud
  const seed = 137 + variant * 113;
  const lobes = 14;
  for (let i = 0; i < lobes; i++) {
    const angle = seededRand(seed, i * 3) * Math.PI * 2;
    const dist = i === 0 ? 0 : 10 + seededRand(seed, i * 3 + 1) * 46;
    const cx = size * 0.5 + Math.cos(angle) * dist;
    const cy = size * 0.5 + Math.sin(angle) * dist;
    const r = i === 0 ? 104 : 50 + seededRand(seed, i * 3 + 2) * 52;
    const alpha = i === 0 ? 0.44 : 0.22 + seededRand(seed, i * 7 + 5) * 0.16;

    const grad = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
    grad.addColorStop(0.0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
    grad.addColorStop(0.45, `rgba(244, 248, 252, ${(alpha * 0.68).toFixed(3)})`);
    grad.addColorStop(0.78, `rgba(226, 233, 241, ${(alpha * 0.24).toFixed(3)})`);
    grad.addColorStop(1.0, 'rgba(216, 224, 234, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Smooth circular vignette mask so edges never clip the sprite quad
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.12, size * 0.5, size * 0.5, size * 0.49);
  mask.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  mask.addColorStop(0.64, 'rgba(255, 255, 255, 0.86)');
  mask.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlareGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 255, 248, 1.0)');
  g.addColorStop(0.20, 'rgba(255, 235, 175, 0.96)');
  g.addColorStop(0.44, 'rgba(255, 148, 48, 0.62)');
  g.addColorStop(0.74, 'rgba(240, 82, 20, 0.20)');
  g.addColorStop(1.0, 'rgba(210, 48, 12, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- Organic Sculpted Athletic Lathe Builders (Shared across all 302 agents) ---
function createSculptedTorsoGeometry() {
  // Extends y = 0.04 .. +0.58 inside torsoGroup (athletic V-taper chest & shoulders)
  const pts = [
    new THREE.Vector2(0.001, 0.045),
    new THREE.Vector2(0.150, 0.060),
    new THREE.Vector2(0.156, 0.145),
    new THREE.Vector2(0.172, 0.260),
    new THREE.Vector2(0.198, 0.385),
    new THREE.Vector2(0.216, 0.485),
    new THREE.Vector2(0.202, 0.542),
    new THREE.Vector2(0.118, 0.574),
    new THREE.Vector2(0.064, 0.584),
    new THREE.Vector2(0.001, 0.584),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedThighGeometry() {
  // Extends from hip pivot (y = 0) down to knee pivot (y = -0.43), with rounded caps for seamless bending
  const pts = [
    new THREE.Vector2(0.001, 0.036),
    new THREE.Vector2(0.064, 0.024),
    new THREE.Vector2(0.083, -0.025),
    new THREE.Vector2(0.084, -0.115),
    new THREE.Vector2(0.077, -0.255),
    new THREE.Vector2(0.067, -0.375),
    new THREE.Vector2(0.059, -0.430),
    new THREE.Vector2(0.042, -0.452),
    new THREE.Vector2(0.001, -0.458),
  ];
  const geo = new THREE.LatheGeometry(pts, 9);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedCalfGeometry() {
  // Extends from knee pivot (y = 0) down to ankle (y = -0.39), with rounded knee cap for seamless bending
  const pts = [
    new THREE.Vector2(0.001, 0.032),
    new THREE.Vector2(0.048, 0.022),
    new THREE.Vector2(0.060, -0.020),
    new THREE.Vector2(0.066, -0.125),
    new THREE.Vector2(0.060, -0.235),
    new THREE.Vector2(0.049, -0.335),
    new THREE.Vector2(0.045, -0.390),
    new THREE.Vector2(0.001, -0.402),
  ];
  const geo = new THREE.LatheGeometry(pts, 9);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedUpperArmGeometry() {
  // Extends from shoulder pivot (y = 0) down to elbow pivot (y = -0.28)
  const pts = [
    new THREE.Vector2(0.001, 0.040),
    new THREE.Vector2(0.048, 0.028),
    new THREE.Vector2(0.057, -0.020),
    new THREE.Vector2(0.054, -0.110),
    new THREE.Vector2(0.049, -0.210),
    new THREE.Vector2(0.044, -0.280),
    new THREE.Vector2(0.032, -0.298),
    new THREE.Vector2(0.001, -0.302),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedForearmGeometry() {
  // Extends from elbow pivot (y = 0) down to wrist (y = -0.25)
  const pts = [
    new THREE.Vector2(0.001, 0.028),
    new THREE.Vector2(0.036, 0.018),
    new THREE.Vector2(0.044, -0.035),
    new THREE.Vector2(0.042, -0.105),
    new THREE.Vector2(0.036, -0.195),
    new THREE.Vector2(0.031, -0.250),
    new THREE.Vector2(0.001, -0.258),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.computeVertexNormals();
  return geo;
}

// --- Lazy-Initialized Shared Resources for All 302 Agents ---
let shared = null;

function getSharedResources() {
  if (shared) return shared;

  const geo = {
    // Articulated sculpted legs & sneakers
    thigh: createSculptedThighGeometry(),
    calf: createSculptedCalfGeometry(),
    shoeSole: new THREE.BoxGeometry(0.102, 0.028, 0.242),
    shoeUpper: new THREE.BoxGeometry(0.094, 0.052, 0.212),

    // Sculpted athletic torso & clothing details
    pelvis: new THREE.CylinderGeometry(0.156, 0.166, 0.130, 10),
    torso: createSculptedTorsoGeometry(),
    standCollar: new THREE.CylinderGeometry(0.078, 0.090, 0.066, 9),
    crewCollar: new THREE.TorusGeometry(0.074, 0.015, 6, 10),
    zipper: new THREE.BoxGeometry(0.015, 0.42, 0.014),
    chestStripe: new THREE.BoxGeometry(0.35, 0.050, 0.018),
    hoodBack: new THREE.SphereGeometry(0.096, 8, 6),

    // Articulated sculpted arms & clenched fists
    upperArmLong: createSculptedUpperArmGeometry(),
    shortSleeve: new THREE.CylinderGeometry(0.060, 0.052, 0.155, 8),
    bicepSkin: new THREE.CylinderGeometry(0.048, 0.043, 0.165, 8),
    forearm: createSculptedForearmGeometry(),
    fist: new THREE.SphereGeometry(0.042, 7, 6),

    // Neck & slightly oval Head
    neck: new THREE.CylinderGeometry(0.047, 0.056, 0.105, 8),
    head: new THREE.SphereGeometry(0.112, 10, 8),

    // Full back-and-top hair & headwear coverage (thetaLength = PI * 0.68, tilted backward -0.35)
    hairCap: new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.68),
    hairTop: new THREE.SphereGeometry(0.104, 9, 7),
    capCrown: new THREE.SphereGeometry(0.122, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    capBrim: new THREE.BoxGeometry(0.152, 0.014, 0.116),
    beanieCrown: new THREE.SphereGeometry(0.123, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.68),
    beanieCuff: new THREE.TorusGeometry(0.109, 0.019, 6, 12),
    hoodUp: new THREE.SphereGeometry(0.138, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.74),
    // Iconic white bucket hat (panama) for the 2.02m legend
    panamaCrown: new THREE.CylinderGeometry(0.108, 0.124, 0.115, 14),
    panamaBrim: new THREE.CylinderGeometry(0.122, 0.195, 0.048, 16, 1, true),

    // Ground markers
    shadowDisc: new THREE.CircleGeometry(0.42, 14),
    ring: new THREE.RingGeometry(0.31, 0.41, 20),
  };

  // Rich warm natural daylight skin tones (roughness 0.85 — NEVER bright white!)
  const skinMats = ['#b07e5d', '#a37252', '#ba8866', '#ac7a59', '#a87656', '#b58362'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, metalness: 0.0 })
  );

  // Dark brown / black / chestnut hair tones (matte 0.94)
  const hairMats = ['#141110', '#1d1611', '#291c13', '#382518', '#231b15', '#181412'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.94, metalness: 0.0 })
  );

  // Matte sneakers
  const shoeUpperMats = ['#1b1f26', '#282c33', '#352f29', '#222c3c', '#454a52', '#3a2222'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.86, metalness: 0.0 })
  );

  const soleMats = ['#c8ced6', '#1e2126'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0.0 })
  );

  // Dark caps & beanies (ZERO white caps)
  const capMats = ['#181c22', '#212c3f', '#2b2f35', '#343027', '#1c2520', '#541818', '#24272e'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0.0 })
  );

  const zipperMat = new THREE.MeshStandardMaterial({ color: '#1b1f25', roughness: 0.72, metalness: 0.15 });
  const panamaMat = new THREE.MeshStandardMaterial({
    color: '#f3f4f6',
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const lightStripeMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.90, metalness: 0.0 });
  const darkStripeMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.90, metalness: 0.0 });

  const ringMats = {
    zenit: new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    spartak: new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    civilian: new THREE.MeshBasicMaterial({ color: '#facc15', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
  };

  const shadowMat = new THREE.MeshBasicMaterial({
    map: makeContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });

  shared = {
    geo,
    skinMats,
    hairMats,
    shoeUpperMats,
    soleMats,
    capMats,
    zipperMat,
    panamaMat,
    lightStripeMat,
    darkStripeMat,
    ringMats,
    shadowMat,
    shirtMatCache: new Map(),
    pantsMatCache: new Map(),
  };
  return shared;
}

function getCachedFabricMat(cache, hex) {
  const key = String(hex || '#4b5563').toLowerCase();
  let mat = cache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color: key, roughness: 0.90, metalness: 0.0 });
    cache.set(key, mat);
  }
  return mat;
}

// --- Helper: Build Articulated Leg (Hip -> Thigh -> Knee -> Calf + Sneaker) ---
// Rotating knee.rotation.x > 0 bends the knee backward naturally (facing +Z).
function createArticulatedLeg(res, sideX, pantsMat, shoeUpperMat, soleMat) {
  const g = res.geo;

  const leg = new THREE.Group();
  leg.position.set(sideX, 0, 0);

  const thigh = new THREE.Mesh(g.thigh, pantsMat);
  thigh.scale.set(1.0, 1.0, 1.06);
  thigh.castShadow = false;
  leg.add(thigh);

  const knee = new THREE.Group();
  knee.position.set(0, -0.43, 0);
  leg.add(knee);

  const calf = new THREE.Mesh(g.calf, pantsMat);
  calf.scale.set(1.0, 1.0, 1.05);
  calf.castShadow = false;
  knee.add(calf);

  // Sneaker centered around y = -0.41 inside knee (bottom flush at ground y = 0 when hipsGroup.y = 0.88)
  const upper = new THREE.Mesh(g.shoeUpper, shoeUpperMat);
  upper.position.set(0, -0.402, 0.036);
  knee.add(upper);

  const sole = new THREE.Mesh(g.shoeSole, soleMat);
  sole.position.set(0, -0.436, 0.044);
  knee.add(sole);

  return { leg, knee };
}

// --- Helper: Build Articulated Arm (Shoulder -> Upper Arm -> Elbow -> Forearm + Clenched Fist) ---
// Child of torsoGroup at (sideX, +0.51, 0).
// Rotating elbow.rotation.x < 0 bends the elbow forward naturally (e.g. -1.3 = boxer guard, -0.15 = punch).
function createArticulatedArm(res, sideX, shirtMat, skinMat, isShortSleeve) {
  const g = res.geo;

  const arm = new THREE.Group();
  arm.position.set(sideX, 0.51, 0);

  if (isShortSleeve) {
    const sleeve = new THREE.Mesh(g.shortSleeve, shirtMat);
    sleeve.position.set(0, -0.068, 0);
    sleeve.castShadow = false;
    arm.add(sleeve);

    const bicep = new THREE.Mesh(g.bicepSkin, skinMat);
    bicep.position.set(0, -0.205, 0);
    bicep.castShadow = false;
    arm.add(bicep);
  } else {
    const upper = new THREE.Mesh(g.upperArmLong, shirtMat);
    upper.castShadow = false;
    arm.add(upper);
  }

  const elbow = new THREE.Group();
  elbow.position.set(0, -0.28, 0);
  elbow.rotation.x = -0.30; // Natural relaxed athletic bend by default
  arm.add(elbow);

  const forearmMat = isShortSleeve ? skinMat : shirtMat;
  const forearm = new THREE.Mesh(g.forearm, forearmMat);
  forearm.castShadow = false;
  elbow.add(forearm);

  const fist = new THREE.Mesh(g.fist, skinMat);
  fist.position.set(0, -0.27, 0.008);
  fist.scale.set(0.88, 1.04, 1.08);
  elbow.add(fist);

  return { arm, elbow };
}

// --- 1. Build Articulated Athletic 3D Human Agent ---
export function buildAgentMesh(scene, meta) {
  const res = getSharedResources();
  const g = res.geo;
  const seed = hashId(meta.id);

  const root = new THREE.Group();
  const s = (meta.height || 1.78) / 1.78;
  const buildScale = meta.panama ? 1.12 : (0.94 + seededRand(seed, 15) * 0.12);
  root.scale.set(s * buildScale, s, s * buildScale);

  const shirtMat = getCachedFabricMat(res.shirtMatCache, meta.shirt);
  const pantsMat = getCachedFabricMat(res.pantsMatCache, meta.pants);
  const skinMat = res.skinMats[Math.floor(seededRand(seed, 1) * res.skinMats.length)];
  const hairMat = res.hairMats[Math.floor(seededRand(seed, 2) * res.hairMats.length)];
  const shoeUpperMat = res.shoeUpperMats[Math.floor(seededRand(seed, 3) * res.shoeUpperMats.length)];
  const soleMat = res.soleMats[seededRand(seed, 4) < 0.55 ? 0 : 1];

  // Outfit style: 0 = zip track jacket, 1 = hoodie, 2 = t-shirt/short sleeve, 3 = sweatshirt
  const outfitRoll = seededRand(seed, 5);
  const outfitStyle = outfitRoll < 0.34 ? 0 : (outfitRoll < 0.62 ? 1 : (outfitRoll < 0.82 ? 2 : 3));
  const isShortSleeve = outfitStyle === 2;

  // Headwear / hairstyle: full dark back-and-top coverage; NEVER white hoodUp
  const hairRoll = seededRand(seed, 6);
  let headStyle = 0;
  if (outfitStyle === 1 && isDarkHex(meta.shirt) && hairRoll < 0.16) {
    headStyle = 4; // strictly dark hoodie hood up
  } else if (hairRoll < 0.34) {
    headStyle = 0; // close crop / buzzcut (full dark skull coverage)
  } else if (hairRoll < 0.68) {
    headStyle = 1; // fuller short hair (full dark skull coverage)
  } else if (hairRoll < 0.86) {
    headStyle = 2; // dark baseball cap + dark hair underneath
  } else {
    headStyle = 3; // dark knit beanie
  }

  // --- Hips Group (y = 0.88; moving down to 0.74..0.84 produces athletic crouches & slips) ---
  const hipsGroup = new THREE.Group();
  hipsGroup.position.set(0, 0.88, 0);
  root.add(hipsGroup);

  // Articulated legs (children of hipsGroup)
  const { leg: legL, knee: kneeL } = createArticulatedLeg(res, -0.105, pantsMat, shoeUpperMat, soleMat);
  const { leg: legR, knee: kneeR } = createArticulatedLeg(res, 0.105, pantsMat, shoeUpperMat, soleMat);
  hipsGroup.add(legL);
  hipsGroup.add(legR);

  // --- Torso Group (child of hipsGroup at y = 0; twisting torso moves arms & head naturally!) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0, 0);
  hipsGroup.add(torsoGroup);

  const pelvis = new THREE.Mesh(g.pelvis, pantsMat);
  pelvis.position.set(0, 0.025, 0);
  pelvis.scale.set(1.06, 1.0, 0.66);
  torsoGroup.add(pelvis);

  const torso = new THREE.Mesh(g.torso, shirtMat);
  torso.scale.set(1.06, 1.0, 0.64);
  torso.castShadow = false;
  torsoGroup.add(torso);

  // Clothing silhouette details
  if (outfitStyle === 0) {
    const collar = new THREE.Mesh(g.standCollar, shirtMat);
    collar.position.set(0, 0.580, -0.005);
    torsoGroup.add(collar);

    const zip = new THREE.Mesh(g.zipper, res.zipperMat);
    zip.position.set(0, 0.340, 0.132);
    torsoGroup.add(zip);

    if (seededRand(seed, 7) < 0.35) {
      const stripeMat = isLightHex(meta.shirt) ? res.darkStripeMat : res.lightStripeMat;
      const stripe = new THREE.Mesh(g.chestStripe, stripeMat);
      stripe.position.set(0, 0.430, 0.128);
      torsoGroup.add(stripe);
    }
  } else if (outfitStyle === 1) {
    if (headStyle !== 4) {
      const hoodBack = new THREE.Mesh(g.hoodBack, shirtMat);
      hoodBack.position.set(0, 0.555, -0.084);
      hoodBack.scale.set(1.20, 0.68, 0.84);
      torsoGroup.add(hoodBack);
    }
  } else {
    const collar = new THREE.Mesh(g.crewCollar, shirtMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(0, 0.572, 0.004);
    torsoGroup.add(collar);

    if (seededRand(seed, 8) < 0.25) {
      const stripeMat = meta.team === 'spartak' ? res.lightStripeMat : res.darkStripeMat;
      const stripe = new THREE.Mesh(g.chestStripe, stripeMat);
      stripe.position.set(0, 0.420, 0.128);
      torsoGroup.add(stripe);
    }
  }

  // Articulated arms (children of torsoGroup at x = ±0.235, y = +0.51, z = 0)
  const { arm: armL, elbow: elbowL } = createArticulatedArm(res, -0.235, shirtMat, skinMat, isShortSleeve);
  const { arm: armR, elbow: elbowR } = createArticulatedArm(res, 0.235, shirtMat, skinMat, isShortSleeve);
  torsoGroup.add(armL);
  torsoGroup.add(armR);

  // --- Head Group (child of torsoGroup at x = 0, y = +0.60, z = 0) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.60, 0);
  torsoGroup.add(headGroup);

  const neck = new THREE.Mesh(g.neck, skinMat);
  neck.position.set(0, 0.032, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(g.head, skinMat);
  head.position.set(0, 0.168, 0.006);
  head.scale.set(0.89, 1.12, 0.96);
  head.castShadow = false;
  headGroup.add(head);

  // Full back-and-top hair / dark headwear coverage (thetaLength = PI * 0.68, tilted backward -0.35)
  // Guarantees ZERO exposed pale/white domes on the back or top of any head.
  if (meta.panama) {
    // Iconic 2.02m fighter in WHITE PANAMA (bucket hat)
    const underHair = new THREE.Mesh(g.hairCap, hairMat);
    underHair.position.set(0, 0.178, -0.005);
    underHair.scale.set(0.95, 1.12, 1.00);
    underHair.rotation.x = -0.35;
    headGroup.add(underHair);

    const pCrown = new THREE.Mesh(g.panamaCrown, res.panamaMat);
    pCrown.position.set(0, 0.258, 0.002);
    headGroup.add(pCrown);

    const pBrim = new THREE.Mesh(g.panamaBrim, res.panamaMat);
    pBrim.position.set(0, 0.205, 0.002);
    headGroup.add(pBrim);
  } else if (headStyle === 0) {
    const hair = new THREE.Mesh(g.hairCap, hairMat);
    hair.position.set(0, 0.178, -0.005);
    hair.scale.set(0.92, 1.12, 0.99);
    hair.rotation.x = -0.35;
    headGroup.add(hair);
  } else if (headStyle === 1) {
    const hair = new THREE.Mesh(g.hairCap, hairMat);
    hair.position.set(0, 0.180, -0.006);
    hair.scale.set(0.95, 1.14, 1.02);
    hair.rotation.x = -0.35;
    headGroup.add(hair);

    const top = new THREE.Mesh(g.hairTop, hairMat);
    top.position.set(0, 0.244, 0.006);
    top.scale.set(0.94, 0.56, 1.00);
    headGroup.add(top);
  } else if (headStyle === 2) {
    // Dark hair underneath cap so the back of the head below the cap is also dark
    const underHair = new THREE.Mesh(g.hairCap, hairMat);
    underHair.position.set(0, 0.176, -0.006);
    underHair.scale.set(0.92, 1.11, 0.99);
    underHair.rotation.x = -0.35;
    headGroup.add(underHair);

    const capMat = res.capMats[Math.floor(seededRand(seed, 9) * res.capMats.length)];
    const crown = new THREE.Mesh(g.capCrown, capMat);
    crown.position.set(0, 0.186, 0.001);
    crown.scale.set(0.96, 1.06, 1.02);
    crown.rotation.x = -0.18;
    headGroup.add(crown);

    const backward = seededRand(seed, 10) < 0.18;
    const brim = new THREE.Mesh(g.capBrim, capMat);
    brim.position.set(0, 0.208, backward ? -0.114 : 0.128);
    brim.rotation.x = backward ? -0.10 : 0.12;
    headGroup.add(brim);
  } else if (headStyle === 3) {
    const beanieMat = res.capMats[Math.floor(seededRand(seed, 11) * res.capMats.length)];
    const crown = new THREE.Mesh(g.beanieCrown, beanieMat);
    crown.position.set(0, 0.182, -0.005);
    crown.scale.set(0.96, 1.12, 1.02);
    crown.rotation.x = -0.35;
    headGroup.add(crown);

    const cuff = new THREE.Mesh(g.beanieCuff, beanieMat);
    cuff.rotation.x = Math.PI * 0.5 - 0.25;
    cuff.position.set(0, 0.194, -0.003);
    cuff.scale.set(0.96, 1.01, 1.0);
    headGroup.add(cuff);
  } else if (headStyle === 4) {
    // Strictly dark hoodie hood up (isDarkHex(meta.shirt) guaranteed above)
    const hood = new THREE.Mesh(g.hoodUp, shirtMat);
    hood.position.set(0, 0.176, -0.010);
    hood.scale.set(0.97, 1.12, 1.05);
    hood.rotation.x = -0.35;
    headGroup.add(hood);
  }

  // Soft ground contact shadow disc
  const shadowDisc = new THREE.Mesh(g.shadowDisc, res.shadowMat);
  shadowDisc.rotation.x = -Math.PI * 0.5;
  shadowDisc.position.y = 0.009;
  root.add(shadowDisc);

  // Tactical team ring (initially hidden)
  const ringMat = res.ringMats[meta.team] || res.ringMats.civilian;
  const ring = new THREE.Mesh(g.ring, ringMat);
  ring.rotation.x = -Math.PI * 0.5;
  ring.position.y = 0.026;
  ring.visible = false;
  root.add(ring);

  scene.add(root);

  return {
    root,
    hipsGroup,
    torsoGroup,
    headGroup,
    legL,
    legR,
    kneeL,
    kneeR,
    armL,
    armR,
    elbowL,
    elbowR,
    ring,
    meta,
  };
}

// --- Helper: Massive Daylight White-Grey Crowd Smoke Plume (NO ground campfire blob!) ---
function createSmokePlume(parent, puffTextures, opts) {
  const {
    puffCount = 45,
    seedPrefix = 'plume',
    riseHeight = 12.0,
    baseScale = 2.0,
    expandScale = 4.8,
    windX = 3.2,
    windZ = -1.2,
    spreadBase = 0.65,
    spreadGrow = 2.4,
    maxOpacity = 0.72,
    speed = 0.19,
    baseColorHex = '#e8edf2',
    aloftColorHex = '#d5dde6',
  } = opts;

  const group = new THREE.Group();
  group.visible = false;
  parent.add(group);

  const baseColor = new THREE.Color(baseColorHex);
  const aloftColor = new THREE.Color(aloftColorHex);
  const puffs = [];

  for (let i = 0; i < puffCount; i++) {
    const seed = hashId(`${seedPrefix}_${i}`);
    const tex = puffTextures[i % puffTextures.length];
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: baseColor.clone(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: true,
    });
    const sprite = new THREE.Sprite(mat);
    group.add(sprite);

    puffs.push({
      sprite,
      mat,
      phase: i / puffCount,
      seedAngle: seededRand(seed, 1) * Math.PI * 2,
      swirlFreq: 2.6 + seededRand(seed, 2) * 2.2,
      rotSpeed: (seededRand(seed, 3) - 0.5) * 0.36,
      rotOffset: seededRand(seed, 4) * Math.PI * 2,
      sizeBias: 0.82 + seededRand(seed, 5) * 0.42,
      driftBias: 0.78 + seededRand(seed, 6) * 0.44,
      heightBias: 0.84 + seededRand(seed, 7) * 0.34,
    });
  }

  function updatePlume(sec, x, zWorld, intensity) {
    if (!intensity || intensity <= 0.004) {
      group.visible = false;
      return;
    }

    group.visible = true;
    const zThree = -zWorld;
    const clampedInt = Math.min(1.35, Math.max(0, intensity));

    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      // Positive modulo so scrubbing & reverse playback stay smooth
      const age = (((p.phase + sec * speed) % 1.0) + 1.0) % 1.0;

      const spread = spreadBase + Math.pow(age, 1.02) * spreadGrow;
      const px =
        x +
        age * windX * p.driftBias +
        Math.sin(age * p.swirlFreq + p.seedAngle) * spread;
      const py = 0.85 + Math.pow(age, 0.88) * riseHeight * p.heightBias;
      const pz =
        zThree +
        age * windZ * p.driftBias +
        Math.cos(age * (p.swirlFreq * 0.85) + p.seedAngle * 1.3) * (spread * 0.85);

      p.sprite.position.set(px, py, pz);

      const scale =
        (baseScale + Math.pow(age, 0.74) * expandScale) *
        p.sizeBias *
        (0.72 + 0.28 * Math.min(1, clampedInt));
      p.sprite.scale.set(scale, scale, 1);

      p.mat.rotation = p.rotOffset + sec * p.rotSpeed;

      const fadeIn = smoothstep(0.0, 0.12, age);
      const fadeOut = 1.0 - smoothstep(0.48, 1.0, age);
      p.mat.opacity = Math.min(0.78, clampedInt * fadeIn * fadeOut * maxOpacity);

      p.mat.color.copy(baseColor).lerp(aloftColor, smoothstep(0.10, 0.65, age));
    }
  }

  return { update: updatePlume };
}

// --- 2. Massive Daylight Crowd Smoke Clouds + Flying Parabolic Flare & Persistent White Smoke Arc ---
export function buildSmokeSystem(scene) {
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const puffTextures = [
    makeSmokePuffTexture(0),
    makeSmokePuffTexture(1),
    makeSmokePuffTexture(2),
  ];
  const flareTex = makeFlareGlowTexture();

  // 1) Right crowd smoke cloud (45 puffs, rises ~11.5m, scale 2.0..6.5m)
  const rightPlume = createSmokePlume(rootGroup, puffTextures, {
    puffCount: 45,
    seedPrefix: 'smoke_right',
    riseHeight: 11.5,
    baseScale: 2.0,
    expandScale: 4.5,
    windX: 3.4,
    windZ: -1.1,
    spreadBase: 0.75,
    spreadGrow: 2.5,
    maxOpacity: 0.72,
    speed: 0.19,
    baseColorHex: '#e8edf2',
    aloftColorHex: '#d5dde6',
  });

  // 2) Giant central brawl smoke cloud (48 puffs, wide & dense — engulfs the melee at 01:30-01:55!)
  const centerPlume = createSmokePlume(rootGroup, puffTextures, {
    puffCount: 48,
    seedPrefix: 'smoke_center',
    riseHeight: 15.5,
    baseScale: 3.6,
    expandScale: 7.4,
    windX: 3.0,
    windZ: -0.9,
    spreadBase: 2.6,
    spreadGrow: 6.2,
    maxOpacity: 0.86,
    speed: 0.14,
    baseColorHex: '#edf1f6',
    aloftColorHex: '#d7dfe8',
  });

  // 3) Left flank smoke cloud (28 puffs, rises ~10.0m, scale 2.0..5.8m)
  const leftPlume = createSmokePlume(rootGroup, puffTextures, {
    puffCount: 28,
    seedPrefix: 'smoke_left',
    riseHeight: 10.0,
    baseScale: 2.0,
    expandScale: 3.8,
    windX: 2.9,
    windZ: -1.0,
    spreadBase: 0.65,
    spreadGrow: 2.1,
    maxOpacity: 0.68,
    speed: 0.20,
    baseColorHex: '#e8edf2',
    aloftColorHex: '#d5dde6',
  });

  // 4) All 3 Flying Parabolic Flares + Persistent 40-Puff Curved White Smoke Arc Ribbon
  const FLARE_EVENTS = [
    { start: 60.5, end: 62.5, fadeEnd: 65.0, launch: { x: -24.0, y: 1.6, zThree: -13.5 }, land: { x: -18.0, y: 0.3, zThree: -7.5 }, apex: 2.3 },
    { start: 76.2, end: 78.2, fadeEnd: 80.2, launch: { x: 12.0, y: 1.8, zThree: -15.5 }, land: { x: -4.0, y: 0.5, zThree: -14.5 }, apex: 7.4 },
    { start: 82.2, end: 84.6, fadeEnd: 87.5, launch: { x: -19.0, y: 1.5, zThree: -16.5 }, land: { x: 13.0, y: 1.2, zThree: -15.8 }, apex: 10.5 },
  ];

  const flareGroup = new THREE.Group();
  flareGroup.visible = false;
  rootGroup.add(flareGroup);

  const projCoreMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: new THREE.Color('#fffef2'),
    transparent: true,
    opacity: 0.98,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const projCore = new THREE.Sprite(projCoreMat);
  flareGroup.add(projCore);

  const projHaloMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: new THREE.Color('#ff9238'),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const projHalo = new THREE.Sprite(projHaloMat);
  flareGroup.add(projHalo);

  const ARC_PUFFS = 40;
  const arcPuffs = [];
  const arcFreshColor = new THREE.Color('#f4f7fa');
  const arcAgedColor = new THREE.Color('#dce4ec');

  for (let i = 0; i < ARC_PUFFS; i++) {
    const seed = hashId(`flare_arc_puff_${i}`);
    const mat = new THREE.SpriteMaterial({
      map: puffTextures[i % puffTextures.length],
      color: arcFreshColor.clone(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: true,
    });
    const sprite = new THREE.Sprite(mat);
    flareGroup.add(sprite);

    arcPuffs.push({
      sprite,
      mat,
      rotOffset: seededRand(seed, 1) * Math.PI * 2,
      rotSpeed: (seededRand(seed, 2) - 0.5) * 0.4,
      jitterX: (seededRand(seed, 3) - 0.5) * 0.32,
      jitterY: (seededRand(seed, 4) - 0.5) * 0.28,
      jitterZ: (seededRand(seed, 5) - 0.5) * 0.30,
      sizeBias: 0.88 + seededRand(seed, 6) * 0.26,
    });
  }

  function updateFlyingFlare(sec, flareFrame) {
    const isActive = Boolean(flareFrame && flareFrame.active);
    const ev = sec < 67.0 ? FLARE_EVENTS[0] : (sec < 81.5 ? FLARE_EVENTS[1] : FLARE_EVENTS[2]);
    const FLARE_START_SEC = ev.start;
    const FLARE_END_SEC = ev.end;
    const FLARE_DUR = ev.end - ev.start;
    const FLARE_FADE_END_SEC = ev.fadeEnd;
    const LAUNCH = ev.launch;
    const LAND = ev.land;
    let fittedApex = ev.apex;

    // Determine trail_alpha (prefer explicit flareFrame.trail_alpha; fallback to time window)
    let trailAlpha = 0.0;
    if (flareFrame && typeof flareFrame.trail_alpha === 'number') {
      trailAlpha = flareFrame.trail_alpha;
    } else if (sec >= FLARE_START_SEC && sec <= FLARE_FADE_END_SEC) {
      if (sec <= FLARE_END_SEC) {
        trailAlpha = smoothstep(FLARE_START_SEC, FLARE_START_SEC + 0.12, sec);
      } else {
        trailAlpha = 1.0 - smoothstep(FLARE_END_SEC, FLARE_FADE_END_SEC, sec);
      }
    }
    if (isActive) {
      trailAlpha = Math.max(trailAlpha, 1.0);
    }

    if (!isActive && trailAlpha <= 0.004) {
      flareGroup.visible = false;
      return;
    }

    flareGroup.visible = true;

    // Determine normalized flight progress u in [0..1]
    let u = THREE.MathUtils.clamp((sec - FLARE_START_SEC) / FLARE_DUR, 0.0, 1.0);

    if (isActive) {
      const fx = flareFrame.x ?? THREE.MathUtils.lerp(LAUNCH.x, LAND.x, u);
      const fy = Math.max(0.25, flareFrame.y ?? (THREE.MathUtils.lerp(LAUNCH.y, LAND.y, u) + 4 * fittedApex * u * (1 - u)));
      const fz = flareFrame.z !== undefined ? -flareFrame.z : THREE.MathUtils.lerp(LAUNCH.zThree, LAND.zThree, u);

      // Sync progress u and apex height directly to flareFrame coordinates so ribbon always meets the flare head
      const uFromX = THREE.MathUtils.clamp((fx - LAUNCH.x) / (LAND.x - LAUNCH.x), 0.01, 1.0);
      if (Math.abs(fx) > 0.001 || Math.abs(fy) > 0.001) {
        u = uFromX;
        if (u > 0.08 && u < 0.92) {
          const baseY = THREE.MathUtils.lerp(LAUNCH.y, LAND.y, u);
          const inferredApex = (fy - baseY) / (4 * u * (1 - u));
          if (inferredApex > 2.0 && inferredApex < 28.0) {
            fittedApex = inferredApex;
          }
        }
      }

      const flicker =
        1.0 +
        Math.sin(sec * 47.0) * 0.14 +
        Math.cos(sec * 31.0) * 0.09;

      projCore.visible = true;
      projHalo.visible = true;
      projCore.position.set(fx, fy, fz);
      projHalo.position.set(fx, fy, fz);
      projCore.scale.setScalar(1.05 * flicker);
      projHalo.scale.setScalar(2.6 * (0.92 + 0.10 * flicker));
    } else {
      projCore.visible = false;
      projHalo.visible = false;
      // During post-landing linger (19.6..22.5), full arc hangs across the sky
      if (sec >= FLARE_END_SEC) {
        u = 1.0;
      }
    }

    // Render 40 soft overlapping white smoke puffs spaced along the parabolic arc from LAUNCH up to u
    const postFlightAge = Math.max(0, sec - FLARE_END_SEC);

    for (let i = 0; i < ARC_PUFFS; i++) {
      const tp = arcPuffs[i];
      const frac = i / (ARC_PUFFS - 1); // 0 = launch point, 1 = current flare head (or landing point)
      const s = frac * u;

      const emitSec = FLARE_START_SEC + s * FLARE_DUR;
      const puffAge = Math.max(0, sec - emitSec);

      // Parabolic trajectory + gentle wind drift upward & rightward as smoke ages
      const baseX = THREE.MathUtils.lerp(LAUNCH.x, LAND.x, s);
      const baseZ = THREE.MathUtils.lerp(LAUNCH.zThree, LAND.zThree, s);
      const baseY = THREE.MathUtils.lerp(LAUNCH.y, LAND.y, s) + 4 * fittedApex * s * (1 - s);

      const px = baseX + puffAge * 0.55 + tp.jitterX * (0.4 + puffAge * 0.5);
      const py = baseY + puffAge * 0.48 + tp.jitterY * (0.4 + puffAge * 0.4);
      const pz = baseZ - puffAge * 0.20 + tp.jitterZ * (0.4 + puffAge * 0.4);

      tp.sprite.position.set(px, py, pz);

      // Crisp narrow streak near flare head, expanding into soft billowing ribbon behind & while lingering
      const scale = (0.68 + Math.min(2.8, puffAge * 0.62) + postFlightAge * 0.35) * tp.sizeBias;
      tp.sprite.scale.set(scale, scale, 1);
      tp.mat.rotation = tp.rotOffset + sec * tp.rotSpeed;

      // Continuous opaque white ribbon with soft taper at launch end and smooth fade via trailAlpha
      const launchTaper = smoothstep(0.0, 0.08, s);
      const ageFade = 1.0 - smoothstep(1.8, 5.2, puffAge);
      tp.mat.opacity = Math.min(0.76, trailAlpha * launchTaper * ageFade * 0.72);
      tp.mat.color.copy(arcFreshColor).lerp(arcAgedColor, smoothstep(0.2, 2.5, puffAge));
    }
  }

  // Handheld red-orange flare inside center brawl (visible 01:25-01:51 in PIP!)
  const meleeFlareMat = new THREE.SpriteMaterial({
    map: flareTex,
    color: new THREE.Color('#ff3d1e'),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const meleeFlare = new THREE.Sprite(meleeFlareMat);
  meleeFlare.visible = false;
  rootGroup.add(meleeFlare);

  // Supports both:
  //   update(sec, smokeFrame, flareFrame)
  //   update(sec, x, zWorld, intensity)  [legacy fallback]
  function update(sec, smokeFrameOrX, flareFrameOrZ, legacyIntensity) {
    if (typeof smokeFrameOrX === 'number') {
      rightPlume.update(sec, smokeFrameOrX, flareFrameOrZ || 0, legacyIntensity || 0);
      centerPlume.update(sec, -1, 14, 0);
      leftPlume.update(sec, -15, 15, 0);
      updateFlyingFlare(sec, null);
      meleeFlare.visible = false;
      return;
    }

    const sf = smokeFrameOrX || {};
    const cx = sf.center_x ?? -1;
    const cz = (sf.center_z ?? 15) - 1.5; // right in the thick of the brawl, not over the bus
    rightPlume.update(sec, sf.x ?? 7, sf.z ?? 15, sf.intensity ?? 0);
    centerPlume.update(sec, cx, cz, sf.center_intensity ?? 0);
    leftPlume.update(sec, sf.left_x ?? -15, sf.left_z ?? 15.5, sf.left_intensity ?? 0);
    updateFlyingFlare(sec, flareFrameOrZ || null);

    // Handheld red flare burning in the melee during 01:25-01:52 (sec 85..112 in full video)
    if (sec >= 85.0 && sec <= 112.0) {
      const env = Math.min(1, (sec - 85.0) / 2.0) * Math.min(1, (112.0 - sec) / 2.5);
      const flick = 0.82 + 0.18 * Math.sin(sec * 29.0);
      meleeFlare.visible = true;
      meleeFlare.position.set(cx + Math.sin(sec * 0.9) * 1.6, 2.0 + Math.sin(sec * 3.1) * 0.2, -cz);
      meleeFlare.scale.setScalar(2.8 + flick * 1.4);
      meleeFlareMat.opacity = env * 0.78 * flick;
    } else {
      meleeFlare.visible = false;
    }
  }

  return { update };
}
