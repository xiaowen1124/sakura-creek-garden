// Unified spatial layout & analytical heightfield for Sakura Creek Garden (樱溪庭)
// All geometry (terrain, creek, bridge, cottage, pavilion, trees, stones, grass, koi, petals)
// queries this module so nothing ever floats, clips, or breaks alignment.

export const WATER_Y = 0.0;

// Deterministic PRNG (Mulberry32) for reproducible artistic placement
export function createRng(seed = 1337) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth 2D value noise & FBM for organic mossy mounds & creek banks
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3.0 - 2.0 * fx);
  const uz = fz * fz * (3.0 - 2.0 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, z * freq);
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return value / norm;
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Smooth C-infinity creek centerline:
// - Passes dead-center under red arched bridge at z = 0 (x = 0)
// - Gentle natural S-curve in foreground (z > 0)
// - Sweeps gracefully left (-x) upstream past the cottage into a misty wooded bend
export function getCreekCenterX(z) {
  const sp = Math.log(1.0 + Math.exp((-z - 2.2) * 0.36)) / 0.36;
  const sp0 = Math.log(1.0 + Math.exp(-2.2 * 0.36)) / 0.36;
  const upstream = -6.0 * (Math.tanh(sp * 0.078) - Math.tanh(sp0 * 0.078));
  return Math.sin(z * 0.12) * 0.65 + upstream;
}

// Tangent direction (dx/dz) of creek flow (water flows from -z toward +z)
export function getCreekTangent(z) {
  const eps = 0.15;
  const dx = (getCreekCenterX(z + eps) - getCreekCenterX(z - eps)) / (2 * eps);
  const len = Math.hypot(dx, 1);
  return { x: dx / len, z: 1 / len };
}

// Creek half-width: wider koi pool near bridge & just upstream, tapering into misty upstream glen
export function getCreekHalfWidth(z) {
  const pool = Math.exp(-Math.pow((z + 1.5) / 8.5, 2)) * 0.52;
  const downstreamWiden = smoothstep(4, 18, z) * 0.55;
  const upstreamNarrow = smoothstep(-8, -28, z) * 0.62;
  const naturalVariation = Math.sin(z * 0.27 + 0.5) * 0.18;
  return 2.15 + pool + downstreamWiden - upstreamNarrow + naturalVariation;
}

// Signed distance from creek edge: < 0 inside water, 0 at shoreline, > 0 on land
export function getCreekSignedDist(x, z) {
  const cx = getCreekCenterX(z);
  const hw = getCreekHalfWidth(z);
  return Math.abs(x - cx) - hw;
}

// Normalized creek depth factor: 1 at center, 0 at banks & land
export function getCreekChannelFactor(x, z) {
  const cx = getCreekCenterX(z);
  const hw = getCreekHalfWidth(z);
  const u = Math.abs(x - cx) / (hw * 1.15);
  if (u >= 1) return 0;
  const t = 1 - u * u;
  return t * t;
}

// Key architectural landmarks
export const LANDMARKS = {
  bridge: { x: 0, z: 0, span: 6.5, width: 2.2 },
  cottage: { x: 2.6, z: -11.6, rotY: -0.13, halfW: 3.8, halfD: 2.7, padY: 1.48 },
  pavilion: { x: 7.45, z: 0.35, rotY: -0.68, halfW: 1.9, halfD: 1.65, padY: 1.12 },
  lanternLeft: { x: -3.55, z: 1.85 },
  lanternRight: { x: 3.55, z: -2.65 },
  shishiOdoshi: { x: 2.95, z: -4.15 },
  bearLawn: { x: 6.0, z: 4.95, padY: 1.02 },
  bearCreek: { x: 3.85, z: 2.35, padY: 0.78 },
  vegGarden: { x: 24.5, z: -2.0, rotY: -0.22, halfW: 5.8, halfD: 4.6, padY: 2.35 },
  playground: { x: -24.5, z: 3.5, rotY: 0.28, halfW: 7.2, halfD: 5.8, padY: 2.25 },
  walkinHouse: { x: -25.8, z: -12.6, rotY: 0.22, halfW: 5.4, halfD: 4.5, padY: 2.65 },
  petLawn: { x: -23.0, z: -5.4, padY: 2.48 },
};

// Analytical garden terrain elevation Y(x, z)
export function getTerrainHeight(x, z) {
  const cx = getCreekCenterX(z);
  const hw = getCreekHalfWidth(z);
  const dx = Math.abs(x - cx);

  // Base mossy park undulation
  const n1 = (fbm2D(x * 0.055 + 3.1, z * 0.055 - 1.7, 4) - 0.5) * 1.35;
  const n2 = (fbm2D(x * 0.16 - 5.2, z * 0.16 + 4.4, 3) - 0.5) * 0.28;

  // Gentle amphitheater rise toward outer hills & rear valley (expanded softly for outer meadows!)
  const rearRise = smoothstep(-8, -48, z) * 2.8;
  const sideRise = smoothstep(9, 44, Math.abs(x)) * 2.15;
  const outerRimRise = smoothstep(38, 76, Math.hypot(x, z)) * 3.8;
  const leftForegroundKnoll = Math.exp(-((x + 6.4) ** 2 / 18 + (z - 2.6) ** 2 / 16)) * 0.62;
  const farLeftHill = Math.exp(-((x + 15.5) ** 2 / 48 + (z + 18) ** 2 / 64)) * 3.1;
  const farRightHill = Math.exp(-((x - 16.0) ** 2 / 55 + (z + 17) ** 2 / 60)) * 2.8;

  let bankHeight =
    0.88 + n1 * 0.65 + n2 + rearRise * 0.55 + sideRise + outerRimRise + leftForegroundKnoll + farLeftHill + farRightHill;

  // Smoothly carve the creek bed down to -0.95m at center, closing naturally into rolling hills behind the z=-24 rock gorge
  const rawBankBlend = smoothstep(hw * 0.58, hw + 1.85, dx);
  const farUpstreamClose = smoothstep(-24, -38, z);
  const bankBlend = Math.min(1.0, rawBankBlend + farUpstreamClose);
  const bedDepth = -0.92 - 0.18 * smoothstep(-6, 8, z) + (noise2D(x * 0.6, z * 0.6) - 0.5) * 0.14;

  // Slightly raised upstream cascade shelf near z = -26 so water emerges organically from mossy boulders
  const upstreamBedLift = smoothstep(-18, -32, z) * 1.45;

  let h = (bedDepth + upstreamBedLift) * (1 - bankBlend) + bankHeight * bankBlend;

  // Flatten terrace pad cleanly under the main cottage (溪居)
  const cot = LANDMARKS.cottage;
  const cotCos = Math.cos(-cot.rotY);
  const cotSin = Math.sin(-cot.rotY);
  const clx = (x - cot.x) * cotCos - (z - cot.z) * cotSin;
  const clz = (x - cot.x) * cotSin + (z - cot.z) * cotCos;
  const cotDist = Math.max(Math.abs(clx) - (cot.halfW + 0.6), Math.abs(clz) - (cot.halfD + 0.6));
  const cotMask = 1 - smoothstep(0.0, 2.8, cotDist);
  h = h * (1 - cotMask) + cot.padY * cotMask;

  // Flatten terrace pad cleanly under the tea pavilion (茶亭)
  const pav = LANDMARKS.pavilion;
  const pavCos = Math.cos(-pav.rotY);
  const pavSin = Math.sin(-pav.rotY);
  const plx = (x - pav.x) * pavCos - (z - pav.z) * pavSin;
  const plz = (x - pav.x) * pavSin + (z - pav.z) * pavCos;
  const pavDist = Math.max(Math.abs(plx) - (pav.halfW + 0.4), Math.abs(plz) - (pav.halfD + 0.4));
  const pavMask = 1 - smoothstep(0.0, 2.2, pavDist);
  h = h * (1 - pavMask) + pav.padY * pavMask;

  // Keep bridge abutment approaches cleanly matched around y = 0.72 at x = ±3.25, z = 0
  const leftAbut = Math.exp(-((x + 3.45) ** 2 / 2.6 + z ** 2 / 3.2));
  const rightAbut = Math.exp(-((x - 3.45) ** 2 / 2.6 + z ** 2 / 3.2));
  const abutMask = Math.min(1, leftAbut + rightAbut);
  h = h * (1 - abutMask * 0.82) + 0.72 * (abutMask * 0.82);

  // Gently level the wide sunlit open lawn clearing for Yier & Bubu's picnic spot
  const lawn = LANDMARKS.bearLawn;
  const lawnDist = Math.hypot(x - lawn.x, z - lawn.z);
  const lawnMask = 1 - smoothstep(1.35, 3.0, lawnDist);
  h = h * (1 - lawnMask) + lawn.padY * lawnMask;

  // Gently level a clean cozy creekside clearing just downstream of the bridge
  const crk = LANDMARKS.bearCreek;
  const crkDist = Math.hypot(x - crk.x, z - crk.z);
  const crkMask = 1 - smoothstep(0.65, 1.65, crkDist);
  h = h * (1 - crkMask) + crk.padY * crkMask;

  // Flatten sunlit east hillside terrace for the distant Countryside Vegetable Garden (田园菜地)
  const vg = LANDMARKS.vegGarden;
  const vgCos = Math.cos(-vg.rotY);
  const vgSin = Math.sin(-vg.rotY);
  const vgx = (x - vg.x) * vgCos - (z - vg.z) * vgSin;
  const vgz = (x - vg.x) * vgSin + (z - vg.z) * vgCos;
  const vgDist = Math.max(Math.abs(vgx) - (vg.halfW + 0.8), Math.abs(vgz) - (vg.halfD + 0.8));
  const vgMask = 1 - smoothstep(0.0, 3.8, vgDist);
  h = h * (1 - vgMask) + vg.padY * vgMask;

  // Flatten wide west open meadow terrace for the distant Woodland Park Playground (林间乐园)
  const pg = LANDMARKS.playground;
  const pgCos = Math.cos(-pg.rotY);
  const pgSin = Math.sin(-pg.rotY);
  const pgx = (x - pg.x) * pgCos - (z - pg.z) * pgSin;
  const pgz = (x - pg.x) * pgSin + (z - pg.z) * pgCos;
  const pgDist = Math.max(Math.abs(pgx) - (pg.halfW + 0.9), Math.abs(pgz) - (pg.halfD + 0.9));
  const pgMask = 1 - smoothstep(0.0, 4.2, pgDist);
  h = h * (1 - pgMask) + pg.padY * pgMask;

  // Flatten sunlit rear-west terrace behind the playground for the Enterable House (林间小屋)
  const wh = LANDMARKS.walkinHouse;
  const whCos = Math.cos(-wh.rotY);
  const whSin = Math.sin(-wh.rotY);
  const whx = (x - wh.x) * whCos - (z - wh.z) * whSin;
  const whz = (x - wh.x) * whSin + (z - wh.z) * whCos;
  const whDist = Math.max(Math.abs(whx) - (wh.halfW + 1.0), Math.abs(whz) - (wh.halfD + 1.1));
  const whMask = 1 - smoothstep(0.0, 4.2, whDist);
  h = h * (1 - whMask) + wh.padY * whMask;

  // Gently level open sunlit meadow between playground & house for the playful Cat & Dog
  const pl = LANDMARKS.petLawn;
  const plDist = Math.hypot(x - pl.x, z - pl.z);
  const plMask = 1 - smoothstep(2.4, 5.2, plDist);
  h = h * (1 - plMask) + pl.padY * plMask;

  return h;
}

// Stepping stone path coordinates (bridge right approach -> pavilion & curving along bank -> cottage stairs)
export const STEPPING_STONES = [
  // From bridge right abutment toward tea pavilion
  { x: 3.95, z: 0.15, rx: 0.44, rz: 0.34, rot: 0.18 },
  { x: 4.82, z: 0.45, rx: 0.48, rz: 0.36, rot: -0.22 },
  { x: 5.65, z: 0.82, rx: 0.44, rz: 0.34, rot: 0.35 },
  // Branch curving along right creek bank toward cottage steps
  { x: 4.25, z: -0.95, rx: 0.46, rz: 0.35, rot: -0.35 },
  { x: 4.05, z: -2.05, rx: 0.42, rz: 0.34, rot: 0.25 },
  { x: 3.35, z: -3.35, rx: 0.48, rz: 0.36, rot: -0.15 },
  { x: 2.55, z: -4.45, rx: 0.46, rz: 0.34, rot: 0.42 },
  { x: 1.85, z: -5.55, rx: 0.50, rz: 0.38, rot: -0.28 },
  { x: 1.48, z: -6.65, rx: 0.46, rz: 0.36, rot: 0.18 },
  { x: 1.62, z: -7.70, rx: 0.48, rz: 0.36, rot: -0.12 },
  { x: 2.02, z: -8.62, rx: 0.52, rz: 0.38, rot: 0.08 },
];

// Helper: check if (x, z) falls inside a structure footprint, bridge deck, or stepping stone
export function isClearedForStructure(x, z, margin = 0.45) {
  // Bridge approach footprint
  if (Math.abs(x) < 3.8 + margin && Math.abs(z) < 1.35 + margin) return true;

  // Cottage rotated box
  const cot = LANDMARKS.cottage;
  const cc = Math.cos(-cot.rotY), cs = Math.sin(-cot.rotY);
  const clx = (x - cot.x) * cc - (z - cot.z) * cs;
  const clz = (x - cot.x) * cs + (z - cot.z) * cc;
  if (Math.abs(clx) < cot.halfW + margin && Math.abs(clz) < cot.halfD + margin) return true;

  // Pavilion rotated box
  const pav = LANDMARKS.pavilion;
  const pc = Math.cos(-pav.rotY), ps = Math.sin(-pav.rotY);
  const plx = (x - pav.x) * pc - (z - pav.z) * ps;
  const plz = (x - pav.x) * ps + (z - pav.z) * pc;
  if (Math.abs(plx) < pav.halfW + margin && Math.abs(plz) < pav.halfD + margin) return true;

  // Keep open lawn picnic spot & creekside viewing clearing free of tall grass blades clipping characters
  if (Math.hypot(x - LANDMARKS.bearLawn.x, z - LANDMARKS.bearLawn.z) < 1.75) return true;
  if (Math.hypot(x - LANDMARKS.bearCreek.x, z - LANDMARKS.bearCreek.z) < 0.92) return true;

  // Keep distant Vegetable Garden & Playground footprints clear of wild meadow grass blades
  const vg = LANDMARKS.vegGarden;
  const vgc = Math.cos(-vg.rotY), vgs = Math.sin(-vg.rotY);
  const vgx = (x - vg.x) * vgc - (z - vg.z) * vgs;
  const vgz = (x - vg.x) * vgs + (z - vg.z) * vgc;
  if (Math.abs(vgx) < vg.halfW + margin && Math.abs(vgz) < vg.halfD + margin) return true;

  const pg = LANDMARKS.playground;
  const pgc = Math.cos(-pg.rotY), pgs = Math.sin(-pg.rotY);
  const pgx = (x - pg.x) * pgc - (z - pg.z) * pgs;
  const pgz = (x - pg.x) * pgs + (z - pg.z) * pgc;
  if (Math.abs(pgx) < pg.halfW + margin && Math.abs(pgz) < pg.halfD + margin) return true;

  // Keep enterable house footprint & pet play lawn clear of tall grass blades clipping floors/paws
  const wh = LANDMARKS.walkinHouse;
  const whc = Math.cos(-wh.rotY), whs = Math.sin(-wh.rotY);
  const whx = (x - wh.x) * whc - (z - wh.z) * whs;
  const whz = (x - wh.x) * whs + (z - wh.z) * whc;
  if (Math.abs(whx) < wh.halfW + margin + 0.4 && Math.abs(whz) < wh.halfD + margin + 0.9) return true;
  if (Math.hypot(x - LANDMARKS.petLawn.x, z - LANDMARKS.petLawn.z) < 2.65) return true;

  // Stepping stones
  for (let i = 0; i < STEPPING_STONES.length; i++) {
    const s = STEPPING_STONES[i];
    if (Math.hypot(x - s.x, z - s.z) < Math.max(s.rx, s.rz) + 0.18) return true;
  }

  return false;
}

// Camera Presets matching the 6 curated views of 樱溪庭
export const CAMERA_VIEWS = {
  bridge: {
    label: '溪桥',
    pos: [0.2, 3.05, 10.6],
    target: [0.25, 1.85, -1.2],
  },
  sakura: {
    label: '樱下',
    pos: [-2.8, 3.85, 9.2],
    target: [-2.1, 2.75, -0.8],
  },
  koi: {
    label: '观鱼',
    pos: [-2.4, 4.35, 5.2],
    target: [0.35, 0.35, -0.7],
  },
  pavilion: {
    label: '茶亭',
    pos: [3.2, 2.75, 4.9],
    target: [7.4, 2.05, 0.25],
  },
  cottage: {
    label: '溪居',
    pos: [-3.9, 3.25, -4.4],
    target: [2.45, 2.7, -11.4],
  },
  vegGarden: {
    label: '菜地',
    pos: [27.8, 5.4, 8.6],
    target: [24.2, 3.05, -1.8],
  },
  playground: {
    label: '乐园',
    pos: [-16.2, 6.6, 13.8],
    target: [-24.5, 3.45, 3.5],
  },
  house: {
    label: '小屋',
    pos: [-20.2, 6.75, 2.15],
    target: [-24.8, 3.55, -10.4],
  },
  overview: {
    label: '全庭',
    pos: [-2.2, 27.8, 59.5],
    target: [-2.2, 2.6, -4.5],
  },
};

// Three atmospheric lighting themes
export const LIGHT_THEMES = {
  morning: {
    id: 'morning',
    caption: '春日 · 晨光',
    skyZenith: '#5b92b2',
    skyMid: '#9bc2ce',
    skyHorizon: '#dfe2d2',
    fogColor: '#c9d7ce',
    fogDensity: 0.0092,
    sunColor: '#fff3d6',
    sunIntensity: 2.35,
    sunPos: [18, 22, 13],
    hemiSky: '#d2e6ec',
    hemiGround: '#4a5739',
    hemiIntensity: 1.05,
    fillColor: '#f5dbe2',
    fillIntensity: 0.38,
    waterDeep: '#284546',
    waterShallow: '#6c8d7e',
    waterSpec: '#fff6e0',
    shojiGlow: 0.08,
    lanternIntensity: 0.0,
    lanternGlow: 0.12,
    bloomStrength: 0.14,
    bloomThreshold: 0.92,
    exposure: 1.05,
    fireflyOpacity: 0.0,
    starOpacity: 0.0,
    moonOpacity: 0.0,
    sunDiscOpacity: 0.65,
    sunDiscColor: '#fff7e0',
    mistOpacity: 0.34,
    mistColor: '#e8eee3',
    sssTint: '#ffe8ee',
    sssStrength: 0.55,
  },
  dusk: {
    id: 'dusk',
    caption: '春日 · 暮色',
    skyZenith: '#4c5778',
    skyMid: '#b97e7f',
    skyHorizon: '#f0b688',
    fogColor: '#c99b84',
    fogDensity: 0.0108,
    sunColor: '#ffae66',
    sunIntensity: 2.15,
    sunPos: [-22, 9.5, -16],
    hemiSky: '#e8a894',
    hemiGround: '#3d332c',
    hemiIntensity: 0.82,
    fillColor: '#8d7ea6',
    fillIntensity: 0.32,
    waterDeep: '#2c2f3f',
    waterShallow: '#7e665c',
    waterSpec: '#ffc98d',
    shojiGlow: 1.15,
    lanternIntensity: 2.2,
    lanternGlow: 1.45,
    bloomStrength: 0.34,
    bloomThreshold: 0.78,
    exposure: 1.02,
    fireflyOpacity: 0.25,
    starOpacity: 0.18,
    moonOpacity: 0.12,
    sunDiscOpacity: 0.85,
    sunDiscColor: '#ffc885',
    mistOpacity: 0.28,
    mistColor: '#e2b69a',
    sssTint: '#ffbd9e',
    sssStrength: 0.78,
  },
  night: {
    id: 'night',
    caption: '春夜 · 月光',
    skyZenith: '#131d33',
    skyMid: '#233252',
    skyHorizon: '#384c6b',
    fogColor: '#25344d',
    fogDensity: 0.0116,
    sunColor: '#a6c6f0',
    sunIntensity: 1.15,
    sunPos: [-14, 21, -18],
    hemiSky: '#4e6c99',
    hemiGround: '#1a2328',
    hemiIntensity: 0.62,
    fillColor: '#6d8bb5',
    fillIntensity: 0.26,
    waterDeep: '#121d2d',
    waterShallow: '#283d4f',
    waterSpec: '#c7ddff',
    shojiGlow: 2.25,
    lanternIntensity: 4.2,
    lanternGlow: 2.35,
    bloomStrength: 0.56,
    bloomThreshold: 0.68,
    exposure: 1.0,
    fireflyOpacity: 1.0,
    starOpacity: 1.0,
    moonOpacity: 1.0,
    sunDiscOpacity: 0.0,
    sunDiscColor: '#dbe9ff',
    mistOpacity: 0.26,
    mistColor: '#566d8e',
    sssTint: '#c8d6f5',
    sssStrength: 0.45,
  },
};

// Four Seasons Artistic Presets (春 · 夏 · 秋 · 冬)
// Modulate foliage palette, sky hue bias, terrain/grass tone, snow cover, water lilies & poetic titles
export const SEASON_PRESETS = {
  spring: {
    id: 'spring',
    label: '春',
    dayWord: '春日',
    nightWord: '春夜',
    titleZh: '樱溪庭',
    titleEn: 'Sakura Creek Garden',
    snowAmount: 0.0,
    terrainTint: '#ffffff',
    grassTint: '#ffffff',
    fernTint: '#ffffff',
    mapleTint: '#ffffff',
    sakuraTint: '#ffffff',
    pineTint: '#ffffff',
    shrubTint: '#ffffff',
    lilyPadScale: 1.0,
    lilyBloomVisible: true,
    skyHueTint: '#ffffff',
    fogTint: '#ffffff',
    sssOverride: null,
    fireflyBoost: 1.0,
    particleMode: 'petals',
  },
  summer: {
    id: 'summer',
    label: '夏',
    dayWord: '夏日',
    nightWord: '夏夜',
    titleZh: '翠溪庭',
    titleEn: 'Emerald Creek Garden',
    snowAmount: 0.0,
    terrainTint: '#92be7e',
    grassTint: '#8dc46e',
    fernTint: '#7ec068',
    mapleTint: '#8cb87a',
    sakuraTint: '#a6c88a',
    pineTint: '#8ab084',
    shrubTint: '#88b48a',
    lilyPadScale: 1.18,
    lilyBloomVisible: true,
    skyHueTint: '#d8f0ff',
    fogTint: '#d6eadc',
    sssOverride: '#dcf7ba',
    fireflyBoost: 1.55,
    particleMode: 'summer',
  },
  autumn: {
    id: 'autumn',
    label: '秋',
    dayWord: '秋日',
    nightWord: '秋夜',
    titleZh: '枫溪庭',
    titleEn: 'Crimson Maple Garden',
    snowAmount: 0.0,
    terrainTint: '#c8a66e',
    grassTint: '#c9a056',
    fernTint: '#b88b48',
    mapleTint: '#ffffff',
    sakuraTint: '#ffffff',
    pineTint: '#9ea88e',
    shrubTint: '#c89b72',
    lilyPadScale: 0.82,
    lilyBloomVisible: false,
    skyHueTint: '#ffe8d4',
    fogTint: '#e6cdb4',
    sssOverride: '#ffbe78',
    fireflyBoost: 0.35,
    particleMode: 'autumn',
  },
  winter: {
    id: 'winter',
    label: '冬',
    dayWord: '冬日',
    nightWord: '冬夜',
    titleZh: '雪溪庭',
    titleEn: 'Snowy Creek Garden',
    snowAmount: 1.0,
    terrainTint: '#b6c0c8',
    grassTint: '#929c94',
    fernTint: '#76827c',
    mapleTint: '#e2ebf5',
    sakuraTint: '#f2f7fc',
    pineTint: '#dfe8f0',
    shrubTint: '#c2ced8',
    lilyPadScale: 0.01,
    lilyBloomVisible: false,
    skyHueTint: '#d8e6f6',
    fogTint: '#d2deea',
    sssOverride: '#d8ecff',
    fireflyBoost: 0.0,
    particleMode: 'snow',
  },
};

// Dynamic Weather Presets (晴 · 云 · 雨 · 雪)
export const WEATHER_PRESETS = {
  clear: {
    id: 'clear',
    label: '晴',
    captionSuffix: '',
    cloudOpacity: 0.62,
    cloudCoverage: 0.52,
    cloudDarkness: 0.0,
    sunMult: 1.0,
    hemiMult: 1.0,
    fogMult: 1.0,
    fogGreyBlend: 0.0,
    rainStrength: 0.0,
    snowStrength: 0.0,
    extraSnowDust: 0.0,
    windBonus: 0.0,
    mistBonus: 0.0,
  },
  cloudy: {
    id: 'cloudy',
    label: '云',
    captionSuffix: ' · 流云',
    cloudOpacity: 0.94,
    cloudCoverage: 0.96,
    cloudDarkness: 0.22,
    sunMult: 0.68,
    hemiMult: 1.12,
    fogMult: 1.16,
    fogGreyBlend: 0.22,
    rainStrength: 0.0,
    snowStrength: 0.0,
    extraSnowDust: 0.0,
    windBonus: 0.25,
    mistBonus: 0.14,
  },
  rain: {
    id: 'rain',
    label: '雨',
    captionSuffix: ' · 细雨',
    cloudOpacity: 0.98,
    cloudCoverage: 1.0,
    cloudDarkness: 0.48,
    sunMult: 0.36,
    hemiMult: 0.96,
    fogMult: 1.42,
    fogGreyBlend: 0.46,
    rainStrength: 1.0,
    snowStrength: 0.0,
    extraSnowDust: 0.0,
    windBonus: 0.42,
    mistBonus: 0.28,
  },
  snow: {
    id: 'snow',
    label: '雪',
    captionSuffix: ' · 飘雪',
    cloudOpacity: 0.92,
    cloudCoverage: 0.92,
    cloudDarkness: 0.18,
    sunMult: 0.56,
    hemiMult: 1.18,
    fogMult: 1.36,
    fogGreyBlend: 0.34,
    rainStrength: 0.0,
    snowStrength: 1.0,
    extraSnowDust: 0.48,
    windBonus: 0.18,
    mistBonus: 0.22,
  },
};

