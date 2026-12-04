import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so procedural textures look consistent & crisp every run.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(canvas, { srgb = true, repeatX = 1, repeatY = 1, wrap = THREE.RepeatWrapping } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates tactile short-pile velboa plush maps (albedo, micro-fiber bump, roughness).
 * Carefully tuned so characters look touchably soft and velvety, never glossy plastic.
 */
export function createPlushTextureSet({
  baseHex = '#faf6f0',
  shadowHex = '#ebe2d6',
  highlightHex = '#ffffff',
  seed = 101,
  fiberCount = 26000,
  repeat = 2
} = {}) {
  const size = 512;
  const rand = mulberry32(seed);

  // 1. Albedo Canvas
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d');

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);

  // Subtle soft organic cloud mottling (like real brushed velboa fleece pile)
  const baseColor = new THREE.Color(baseHex);
  const shadowColor = new THREE.Color(shadowHex);
  const highlightColor = new THREE.Color(highlightHex);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 14 + rand() * 44;
    const isLight = rand() > 0.45;
    const col = isLight ? highlightColor : shadowColor;
    const alpha = 0.035 + rand() * 0.045;
    const grad = aCtx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)}, ${alpha})`);
    grad.addColorStop(1, `rgba(${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)}, 0)`);
    aCtx.fillStyle = grad;
    // Tile-wrap across edges for seamless UV repeat
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        aCtx.beginPath();
        aCtx.arc(x + ox * size, y + oy * size, r, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  // 2. Bump Canvas (directional fine short-pile plush fibers)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // 3. Roughness Canvas (velvety matte 0.86 - 0.96 with micro fiber tips)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');
  rCtx.fillStyle = '#e2e2e2';
  rCtx.fillRect(0, 0, size, size);

  aCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  rCtx.lineCap = 'round';

  for (let i = 0; i < fiberCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    // Gently combed downward-ish with slight organic swirl
    const angle = Math.PI * 0.5 + (rand() - 0.5) * 0.85 + Math.sin(x * 0.03) * 0.18;
    const len = 3.0 + rand() * 5.2;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    const width = 0.7 + rand() * 0.9;

    // Micro albedo strand
    const t = rand();
    const c = baseColor.clone().lerp(t > 0.5 ? highlightColor : shadowColor, 0.25 + rand() * 0.35);
    const aAlpha = 0.09 + rand() * 0.12;
    aCtx.strokeStyle = `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${aAlpha})`;
    aCtx.lineWidth = width;

    // Micro bump strand
    const bVal = Math.round(92 + rand() * 145);
    bCtx.strokeStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.28)`;
    bCtx.lineWidth = width;

    // Micro roughness strand
    const rVal = Math.round(212 + rand() * 38);
    rCtx.strokeStyle = `rgba(${rVal}, ${rVal}, ${rVal}, 0.24)`;
    rCtx.lineWidth = width;

    // Wrap across canvas edges so tiling is seamless
    const drawStrand = (ox, oy) => {
      aCtx.beginPath();
      aCtx.moveTo(x + ox, y + oy);
      aCtx.lineTo(x + ox + dx, y + oy + dy);
      aCtx.stroke();

      bCtx.beginPath();
      bCtx.moveTo(x + ox, y + oy);
      bCtx.lineTo(x + ox + dx, y + oy + dy);
      bCtx.stroke();

      rCtx.beginPath();
      rCtx.moveTo(x + ox, y + oy);
      rCtx.lineTo(x + ox + dx, y + oy + dy);
      rCtx.stroke();
    };

    drawStrand(0, 0);
    if (x + dx > size) drawStrand(-size, 0);
    if (x + dx < 0) drawStrand(size, 0);
    if (y + dy > size) drawStrand(0, -size);
    if (y + dy < 0) drawStrand(0, size);
  }

  return {
    map: configureTexture(albedoCanvas, { srgb: true, repeatX: repeat, repeatY: repeat }),
    bumpMap: configureTexture(bumpCanvas, { srgb: false, repeatX: repeat, repeatY: repeat }),
    roughnessMap: configureTexture(roughCanvas, { srgb: false, repeatX: repeat, repeatY: repeat })
  };
}

/**
 * Generates a fine procedural plush-strand density map for the multi-shell velvet fuzz coat.
 * Each pixel encodes random fiber tip height (R) and slight micro-clumping (G).
 */
export function createFurStrandDensityMap(seed = 777) {
  const size = 256;
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;

  // Populate dense fine short-pile hair tips with organic height distribution
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Sparse-ish tall velvet fibers + dense shorter under-pile
      const n1 = rand();
      const n2 = rand();
      const fiberHeight = Math.pow(n1, 0.58) * (0.45 + 0.55 * n2);
      const val = Math.min(255, Math.floor(fiberHeight * 255));
      data[idx] = val;
      data[idx + 1] = Math.floor(rand() * 255);
      data[idx + 2] = Math.floor((0.5 + 0.5 * Math.sin(x * 0.25 + y * 0.15)) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle blur pass on a secondary canvas to soften individual strands into plush tufts
  const softCanvas = document.createElement('canvas');
  softCanvas.width = size;
  softCanvas.height = size;
  const sCtx = softCanvas.getContext('2d');
  sCtx.filter = 'blur(0.65px)';
  sCtx.drawImage(canvas, 0, 0);

  const tex = new THREE.CanvasTexture(softCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft radial feathered cheek blush texture (airbrushed plush look, zero hard oval sticker edges).
 */
export function createBlushTexture(innerRgb = [255, 134, 152], outerRgb = [255, 168, 178]) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  // Plump iconic round plush cheek blush: rich pastel center softly feathered into the velboa fur
  const grad = ctx.createRadialGradient(cx, cy, size * 0.16, cx, cy, size * 0.48);
  grad.addColorStop(0, `rgba(${innerRgb[0]}, ${innerRgb[1]}, ${innerRgb[2]}, 0.96)`);
  grad.addColorStop(0.58, `rgba(${innerRgb[0]}, ${innerRgb[1]}, ${innerRgb[2]}, 0.90)`);
  grad.addColorStop(0.80, `rgba(${outerRgb[0]}, ${outerRgb[1]}, ${outerRgb[2]}, 0.48)`);
  grad.addColorStop(1, `rgba(${outerRgb[0]}, ${outerRgb[1]}, ${outerRgb[2]}, 0)`);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Add subtle plush micro-grain to the blush so it blends into the fur rather than looking airbrushed onto glass
  const rand = mulberry32(404);
  for (let i = 0; i < 900; i++) {
    const a = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * size * 0.44;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    ctx.fillStyle = `rgba(255, 245, 245, ${0.06 * rand()})`;
    ctx.fillRect(px, py, 2, 2);
  }

  return configureTexture(canvas, { srgb: true, wrap: THREE.ClampToEdgeWrapping });
}

/**
 * Woven warm linen gingham picnic blanket texture (butter cream + soft peach-terracotta/sage weave).
 */
export function createGinghamTextureSet() {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const cell = 64;
  // Warm cream linen base
  ctx.fillStyle = '#fbf4e7';
  ctx.fillRect(0, 0, size, size);

  // Soft pastel apricot-peach / strawberry-milk gingham stripes
  for (let x = 0; x < size; x += cell * 2) {
    ctx.fillStyle = 'rgba(235, 152, 134, 0.36)';
    ctx.fillRect(x, 0, cell, size);
  }
  for (let y = 0; y < size; y += cell * 2) {
    ctx.fillStyle = 'rgba(235, 152, 134, 0.36)';
    ctx.fillRect(0, y, size, cell);
  }

  // Delicate cream stitch accent lines inside checks
  ctx.strokeStyle = 'rgba(255, 250, 242, 0.42)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < size; i += cell) {
    ctx.beginPath();
    ctx.moveTo(i + 5, 0);
    ctx.lineTo(i + 5, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i + 5);
    ctx.lineTo(size, i + 5);
    ctx.stroke();
  }

  // Fine woven linen thread grain in albedo & bump
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  const rand = mulberry32(909);

  for (let y = 0; y < size; y += 4) {
    const shade = 115 + Math.floor(rand() * 28);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(0, y, size, 2);
    ctx.fillStyle = `rgba(120, 88, 72, ${0.025 + rand() * 0.025})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 4) {
    const shade = 122 + Math.floor(rand() * 32);
    bCtx.fillStyle = `rgba(${shade},${shade},${shade}, 0.55)`;
    bCtx.fillRect(x, 0, 2, size);
    ctx.fillStyle = `rgba(255, 252, 245, ${0.03 + rand() * 0.025})`;
    ctx.fillRect(x, 0, 1, size);
  }

  return {
    map: configureTexture(albedoCanvas, { srgb: true, repeatX: 3.5, repeatY: 3.5 }),
    bumpMap: configureTexture(bumpCanvas, { srgb: false, repeatX: 3.5, repeatY: 3.5 })
  };
}

/**
 * Woven wicker rattan basket texture set.
 */
export function createWickerTextureSet() {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  ctx.fillStyle = '#8d6239';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 16;
  const cw = size / cols;
  const rh = size / rows;
  const rand = mulberry32(314);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offset = (r % 2) * (cw * 0.5);
      const x = (c * cw + offset) % size;
      const y = r * rh;

      const drawCell = (dx) => {
        const grad = ctx.createLinearGradient(dx, y, dx + cw, y);
        const tint = (rand() - 0.5) * 16;
        grad.addColorStop(0, `rgb(${156 + tint}, ${112 + tint}, ${66 + tint})`);
        grad.addColorStop(0.5, `rgb(${214 + tint}, ${169 + tint}, ${112 + tint})`);
        grad.addColorStop(1, `rgb(${144 + tint}, ${99 + tint}, ${56 + tint})`);

        ctx.fillStyle = grad;
        ctx.fillRect(dx + 1, y + 1.5, cw - 2, rh - 3);

        const bGrad = bCtx.createLinearGradient(dx, y, dx + cw, y);
        bGrad.addColorStop(0, '#555555');
        bGrad.addColorStop(0.5, '#f0f0f0');
        bGrad.addColorStop(1, '#555555');
        bCtx.fillStyle = bGrad;
        bCtx.fillRect(dx + 1, y + 1.5, cw - 2, rh - 3);
      };

      drawCell(x);
      if (x + cw > size) drawCell(x - size);
    }
  }

  return {
    map: configureTexture(albedoCanvas, { srgb: true, repeatX: 3, repeatY: 2 }),
    bumpMap: configureTexture(bumpCanvas, { srgb: false, repeatX: 3, repeatY: 2 })
  };
}

/**
 * Warm walnut wood grain for the diorama collector's pedestal and tray.
 */
export function createWoodTextureSet(base = '#7a5236', grain = '#573620') {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const rand = mulberry32(555);
  for (let i = 0; i < 160; i++) {
    const y = rand() * size;
    const thickness = 1.2 + rand() * 3.5;
    const waveAmp = 2 + rand() * 6;
    const waveFreq = 0.01 + rand() * 0.02;
    const phase = rand() * Math.PI * 2;

    ctx.strokeStyle = grain;
    ctx.globalAlpha = 0.09 + rand() * 0.16;
    ctx.lineWidth = thickness;
    ctx.beginPath();

    bCtx.strokeStyle = rand() > 0.5 ? '#9c9c9c' : '#656565';
    bCtx.globalAlpha = 0.2;
    bCtx.lineWidth = thickness;
    bCtx.beginPath();

    for (let x = 0; x <= size; x += 16) {
      const py = y + Math.sin(x * waveFreq + phase) * waveAmp;
      if (x === 0) {
        ctx.moveTo(x, py);
        bCtx.moveTo(x, py);
      } else {
        ctx.lineTo(x, py);
        bCtx.lineTo(x, py);
      }
    }
    ctx.stroke();
    bCtx.stroke();
  }
  ctx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  return {
    map: configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 1 }),
    bumpMap: configureTexture(bumpCanvas, { srgb: false, repeatX: 2, repeatY: 1 })
  };
}

/**
 * Meadow turf ground texture with natural mossy sunlit clover patches.
 */
export function createMeadowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#7bb05c';
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(2026);
  const colors = ['#6fa451', '#88bc65', '#96c870', '#5e9244', '#a4cf7b'];

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 34;
    const col = colors[Math.floor(rand() * colors.length)];
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(123, 176, 92, 0)');
    ctx.fillStyle = grad;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 2 });
}

/**
 * Strawberry dimpled surface with golden achenes (tiny seeds).
 */
export function createStrawberryTextureSet() {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#f2957b');
  grad.addColorStop(0.18, '#df2c3b');
  grad.addColorStop(0.75, '#c71d2c');
  grad.addColorStop(1, '#9e1320');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#a0a0a0';
  bCtx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 14;
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const offset = (r % 2) * (size / cols) * 0.5;
      const x = ((c + 0.5) * (size / cols) + offset) % size;
      const y = (r + 0.25) * (size / rows);

      // Tiny recessed dimple
      bCtx.fillStyle = '#3c3c3c';
      bCtx.beginPath();
      bCtx.ellipse(x, y, 4.2, 5.4, 0, 0, Math.PI * 2);
      bCtx.fill();

      // Golden achene seed
      ctx.fillStyle = '#f8d57e';
      ctx.beginPath();
      ctx.ellipse(x, y, 2.0, 3.0, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#c88f38';
      ctx.beginPath();
      ctx.ellipse(x + 0.5, y + 0.6, 1.0, 1.4, 0, 0, Math.PI * 2);
      ctx.fill();

      bCtx.fillStyle = '#e8e8e8';
      bCtx.beginPath();
      bCtx.ellipse(x, y, 1.8, 2.6, 0, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    map: configureTexture(albedoCanvas, { srgb: true }),
    bumpMap: configureTexture(bumpCanvas, { srgb: false })
  };
}

/**
 * Speckled stoneware ceramic glaze texture for mugs & cake plate.
 */
export function createCeramicTexture(baseHex = '#f7f1e6', speckleHex = '#a68d74') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(818);
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.4;
    ctx.fillStyle = speckleHex;
    ctx.globalAlpha = 0.22 + rand() * 0.35;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return configureTexture(canvas, { srgb: true });
}

/**
 * Soft knitted stripe texture for Bubu's optional cozy mini scarf.
 */
export function createKnitScarfTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f6ead7';
  ctx.fillRect(0, 0, size, size);

  // Warm caramel & sage accent stripes
  ctx.fillStyle = '#d4865c';
  ctx.fillRect(0, 36, size, 28);
  ctx.fillRect(0, 164, size, 28);

  ctx.fillStyle = '#8fa87e';
  ctx.fillRect(0, 74, size, 12);
  ctx.fillRect(0, 202, size, 12);

  // Fine knitted rib V-stitches
  ctx.strokeStyle = 'rgba(90, 58, 36, 0.14)';
  ctx.lineWidth = 1.4;
  for (let y = 0; y < size; y += 8) {
    for (let x = 0; x < size; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x + 1, y);
      ctx.lineTo(x + 4, y + 6);
      ctx.lineTo(x + 7, y);
      ctx.stroke();
    }
  }

  return configureTexture(canvas, { srgb: true, repeatX: 2, repeatY: 2 });
}

/**
 * Soft radial contact shadow / ambient occlusion decal texture.
 */
export function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size * 0.5;
  const grad = ctx.createRadialGradient(cx, cx, size * 0.06, cx, cx, size * 0.5);
  grad.addColorStop(0, 'rgba(34, 20, 12, 0.58)');
  grad.addColorStop(0.45, 'rgba(38, 24, 15, 0.28)');
  grad.addColorStop(0.78, 'rgba(42, 28, 18, 0.07)');
  grad.addColorStop(1, 'rgba(42, 28, 18, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return configureTexture(canvas, { srgb: true, wrap: THREE.ClampToEdgeWrapping });
}
