import * as THREE from 'three';
import { createRng } from '../scene/layout.js';

function makeRepeatTexture(canvas, rx = 1, ry = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// 1. Authentic Japanese Cherry Bark (樱树皮：深棕木纹 + 标志性横纹皮孔 + 苔藓斑点)
export function createCherryBarkTextures() {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = bumpCanvas.width = w;
  colCanvas.height = bumpCanvas.height = h;
  const ctx = colCanvas.getContext('2d');
  const btx = bumpCanvas.getContext('2d');
  const rng = createRng(511);

  ctx.fillStyle = '#473630';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, w, h);

  // Subtle vertical bark plates & warm umber streaks
  for (let i = 0; i < 240; i++) {
    const x = rng() * w;
    const bw = 4 + rng() * 20;
    const lum = 48 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgba(${lum + 14}, ${lum}, ${lum - 5}, 0.25)`;
    ctx.fillRect(x, 0, bw, h);
    btx.fillStyle = `rgba(${100 + Math.floor(rng() * 60)}, ${100 + Math.floor(rng() * 60)}, ${100 + Math.floor(rng() * 60)}, 0.22)`;
    btx.fillRect(x, 0, bw, h);
  }

  // Deep vertical bark furrows
  for (let i = 0; i < 65; i++) {
    const x = rng() * w;
    ctx.strokeStyle = `rgba(30, 21, 18, ${0.28 + rng() * 0.35})`;
    ctx.lineWidth = 1.2 + rng() * 2.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 18, h * 0.33, x + (rng() - 0.5) * 18, h * 0.66, x, h);
    ctx.stroke();

    btx.strokeStyle = 'rgba(35, 35, 35, 0.55)';
    btx.lineWidth = 2.0 + rng() * 2.5;
    btx.beginPath();
    btx.moveTo(x, 0);
    btx.bezierCurveTo(x + (rng() - 0.5) * 18, h * 0.33, x + (rng() - 0.5) * 18, h * 0.66, x, h);
    btx.stroke();
  }

  // Signature horizontal cherry-bark lenticel bands (樱树横纹皮孔)
  for (let i = 0; i < 210; i++) {
    const y = rng() * h;
    const x = rng() * w;
    const len = 18 + rng() * 68;
    const thick = 1.6 + rng() * 2.6;
    ctx.fillStyle = rng() > 0.35 ? 'rgba(132, 102, 86, 0.44)' : 'rgba(164, 134, 114, 0.34)';
    ctx.fillRect(x, y, len, thick);
    ctx.fillStyle = 'rgba(32, 22, 19, 0.45)';
    ctx.fillRect(x, y + thick, len, 1.3);

    btx.fillStyle = 'rgba(210, 210, 210, 0.55)';
    btx.fillRect(x, y, len, thick);
    btx.fillStyle = 'rgba(50, 50, 50, 0.48)';
    btx.fillRect(x, y + thick, len, 1.5);
  }

  // Delicate moss/lichen speckles
  for (let i = 0; i < 45; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 4 + rng() * 14;
    const mg = ctx.createRadialGradient(x, y, 0, x, y, r);
    mg.addColorStop(0, 'rgba(92, 116, 68, 0.35)');
    mg.addColorStop(1, 'rgba(92, 116, 68, 0.0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: makeRepeatTexture(colCanvas, 2, 4, true),
    bumpMap: makeRepeatTexture(bumpCanvas, 2, 4, false),
  };
}

// 2. Japanese Black Pine Bark (黑松龟甲裂皮)
export function createPineBarkTextures() {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = bumpCanvas.width = w;
  colCanvas.height = bumpCanvas.height = h;
  const ctx = colCanvas.getContext('2d');
  const btx = bumpCanvas.getContext('2d');
  const rng = createRng(522);

  ctx.fillStyle = '#382f2b';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#404040';
  btx.fillRect(0, 0, w, h);

  // Scaly bark plates
  for (let i = 0; i < 260; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const pw = 14 + rng() * 28;
    const ph = 28 + rng() * 58;
    const shade = 52 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgb(${shade + 8}, ${shade}, ${shade - 4})`;
    ctx.strokeStyle = 'rgba(22, 17, 15, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(x, y, pw, ph, 4);
    ctx.fill();
    ctx.stroke();

    const bv = 155 + Math.floor(rng() * 65);
    btx.fillStyle = `rgb(${bv},${bv},${bv})`;
    btx.strokeStyle = '#202020';
    btx.lineWidth = 3;
    btx.beginPath();
    btx.roundRect(x, y, pw, ph, 4);
    btx.fill();
    btx.stroke();
  }

  return {
    map: makeRepeatTexture(colCanvas, 2, 4, true),
    bumpMap: makeRepeatTexture(bumpCanvas, 2, 4, false),
  };
}

// 3. Japanese Cedar Wood Grain & Planks (杉木、缘侧地板、烧杉板、朱漆木)
export function createWoodTextures(style = 'cedar') {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = bumpCanvas.width = w;
  colCanvas.height = bumpCanvas.height = h;
  const ctx = colCanvas.getContext('2d');
  const btx = bumpCanvas.getContext('2d');
  const rng = createRng(style === 'vermilion' ? 601 : style === 'dark' ? 602 : 603);

  const presets = {
    cedar: { bg: '#9b724b', dark: 'rgba(84, 52, 28, 0.24)', light: 'rgba(205, 162, 114, 0.18)', seam: 'rgba(46, 28, 16, 0.62)' },
    warmDeck: { bg: '#b28558', dark: 'rgba(104, 68, 36, 0.22)', light: 'rgba(225, 186, 138, 0.18)', seam: 'rgba(54, 34, 18, 0.58)' },
    dark: { bg: '#4e3c30', dark: 'rgba(28, 20, 15, 0.34)', light: 'rgba(116, 92, 74, 0.16)', seam: 'rgba(22, 16, 12, 0.7)' },
    vermilion: { bg: '#a3442f', dark: 'rgba(98, 30, 18, 0.24)', light: 'rgba(218, 112, 82, 0.16)', seam: 'rgba(72, 24, 16, 0.32)' },
  };
  const p = presets[style] || presets.cedar;

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#888888';
  btx.fillRect(0, 0, w, h);

  // Flowing horizontal/longitudinal wood grain fibers
  for (let i = 0; i < 340; i++) {
    const y = rng() * h;
    const amp = 1.5 + rng() * 5.5;
    const freq = 0.008 + rng() * 0.014;
    const phase = rng() * Math.PI * 2;
    ctx.strokeStyle = rng() > 0.38 ? p.dark : p.light;
    ctx.lineWidth = 0.8 + rng() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const yy = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();

    btx.strokeStyle = rng() > 0.5 ? 'rgba(165,165,165,0.28)' : 'rgba(95,95,95,0.28)';
    btx.lineWidth = 1.2;
    btx.stroke();
  }

  // Plank seams for deck / siding styles
  if (style === 'warmDeck' || style === 'dark') {
    const planks = style === 'dark' ? 8 : 6;
    const step = h / planks;
    for (let i = 0; i < planks; i++) {
      const sy = Math.round(i * step);
      // Slight per-plank tint variation
      ctx.fillStyle = `rgba(${rng() > 0.5 ? 255 : 0}, ${rng() > 0.5 ? 235 : 0}, ${rng() > 0.5 ? 200 : 0}, ${0.03 + rng() * 0.04})`;
      ctx.fillRect(0, sy, w, step);

      ctx.fillStyle = p.seam;
      ctx.fillRect(0, sy, w, 2.5);
      btx.fillStyle = '#181818';
      btx.fillRect(0, sy, w, 3.2);
    }
  }

  return {
    map: makeRepeatTexture(colCanvas, 1, 1, true),
    bumpMap: makeRepeatTexture(bumpCanvas, 1, 1, false),
  };
}

// 4. Ibushi-Gawara Smoked Slate Roof Tile Texture (燻瓦青灰瓦面)
export function createRoofTileTextures() {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = bumpCanvas.width = w;
  colCanvas.height = bumpCanvas.height = h;
  const ctx = colCanvas.getContext('2d');
  const btx = bumpCanvas.getContext('2d');
  const rng = createRng(633);

  ctx.fillStyle = '#475554';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, w, h);

  const cols = 12;
  const rows = 10;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const y = r * ch;
      const jitter = Math.floor((rng() - 0.5) * 14);
      const grad = ctx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0.0, `rgb(${55 + jitter}, ${66 + jitter}, ${66 + jitter})`);
      grad.addColorStop(0.28, `rgb(${79 + jitter}, ${92 + jitter}, ${91 + jitter})`);
      grad.addColorStop(0.65, `rgb(${64 + jitter}, ${76 + jitter}, ${75 + jitter})`);
      grad.addColorStop(1.0, `rgb(${44 + jitter}, ${54 + jitter}, ${54 + jitter})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cw, ch);

      // Horizontal tile overlap lip shadow
      const lip = ctx.createLinearGradient(0, y + ch - 8, 0, y + ch);
      lip.addColorStop(0, 'rgba(18, 24, 24, 0)');
      lip.addColorStop(1, 'rgba(18, 24, 24, 0.52)');
      ctx.fillStyle = lip;
      ctx.fillRect(x, y + ch - 8, cw, 8);

      // Matching bump trough & curved ridge
      const bg = btx.createLinearGradient(x, y, x + cw, y);
      bg.addColorStop(0.0, '#363636');
      bg.addColorStop(0.22, '#dcdcdc');
      bg.addColorStop(0.5, '#868686');
      bg.addColorStop(0.85, '#b8b8b8');
      bg.addColorStop(1.0, '#2e2e2e');
      btx.fillStyle = bg;
      btx.fillRect(x, y, cw, ch);
      btx.fillStyle = '#202020';
      btx.fillRect(x, y + ch - 3, cw, 3);
    }
  }

  // Subtle moss & mineral weathering specks
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = rng() > 0.65 ? 'rgba(92, 110, 74, 0.14)' : 'rgba(180, 194, 192, 0.08)';
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, 1.5 + rng() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: makeRepeatTexture(colCanvas, 2, 1.5, true),
    bumpMap: makeRepeatTexture(bumpCanvas, 2, 1.5, false),
  };
}

// 5. Shoji Washi Screen Texture (和纸障子窗)
export function createShojiTexture(cols = 4, rows = 6) {
  const w = 512, h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createRng(644);

  // Warm fibrous mulberry washi paper base
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.55, 20, w * 0.5, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#fff5de');
  bg.addColorStop(0.65, '#f4e4c4');
  bg.addColorStop(1, '#e0cca6');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Delicate translucent paper fibers
  for (let i = 0; i < 420; i++) {
    ctx.strokeStyle = `rgba(210, 185, 145, ${0.08 + rng() * 0.12})`;
    ctx.lineWidth = 0.8 + rng() * 1.1;
    const x = rng() * w;
    const y = rng() * h;
    const a = rng() * Math.PI * 2;
    const l = 8 + rng() * 26;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }

  // Dark cedar kumiko grid muntins
  ctx.fillStyle = '#3d2c21';
  const border = 14;
  ctx.fillRect(0, 0, w, border);
  ctx.fillRect(0, h - border, w, border);
  ctx.fillRect(0, 0, border, h);
  ctx.fillRect(w - border, 0, border, h);

  for (let c = 1; c < cols; c++) {
    const x = Math.round((c / cols) * w) - 4;
    ctx.fillRect(x, 0, 8, h);
  }
  for (let r = 1; r < rows; r++) {
    const y = Math.round((r / rows) * h) - 4;
    ctx.fillRect(0, y, w, 8);
  }

  return makeRepeatTexture(canvas, 1, 1, true);
}

// 6. Weathered Mossy Granite Stone Texture (风化花岗岩 + 细苔)
export function createGraniteTextures() {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = bumpCanvas.width = w;
  colCanvas.height = bumpCanvas.height = h;
  const ctx = colCanvas.getContext('2d');
  const btx = bumpCanvas.getContext('2d');
  const rng = createRng(655);

  ctx.fillStyle = '#7e8177';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, w, h);

  // Soft mineral mottling
  for (let i = 0; i < 240; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 12 + rng() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = 95 + Math.floor(rng() * 58);
    g.addColorStop(0, `rgba(${v}, ${v + 3}, ${v - 4}, 0.25)`);
    g.addColorStop(1, `rgba(${v}, ${v + 3}, ${v - 4}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    const bv = 80 + Math.floor(rng() * 110);
    const bg = btx.createRadialGradient(x, y, 0, x, y, r);
    bg.addColorStop(0, `rgba(${bv},${bv},${bv},0.35)`);
    bg.addColorStop(1, `rgba(${bv},${bv},${bv},0)`);
    btx.fillStyle = bg;
    btx.beginPath();
    btx.arc(x, y, r, 0, Math.PI * 2);
    btx.fill();
  }

  // Fine quartz & biotite speckles
  for (let i = 0; i < 4200; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const sz = 1 + rng() * 2.2;
    const dark = rng() > 0.45;
    ctx.fillStyle = dark ? 'rgba(42, 44, 40, 0.35)' : 'rgba(218, 220, 210, 0.30)';
    ctx.fillRect(x, y, sz, sz);
    btx.fillStyle = dark ? 'rgba(45,45,45,0.45)' : 'rgba(215,215,215,0.45)';
    btx.fillRect(x, y, sz, sz);
  }

  return {
    map: makeRepeatTexture(colCanvas, 2, 2, true),
    bumpMap: makeRepeatTexture(bumpCanvas, 2, 2, false),
  };
}

// 7. Riverbed Smooth Cobblestone Texture (鹅卵石溪底)
export function createRiverbedCobbleTextures() {
  const w = 512, h = 512;
  const colCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colCanvas.width = bumpCanvas.width = w;
  colCanvas.height = bumpCanvas.height = h;
  const ctx = colCanvas.getContext('2d');
  const btx = bumpCanvas.getContext('2d');
  const rng = createRng(677);

  ctx.fillStyle = '#3f453b';
  ctx.fillRect(0, 0, w, h);
  btx.fillStyle = '#2a2a2a';
  btx.fillRect(0, 0, w, h);

  const stoneColors = [
    [102, 108, 96],
    [122, 114, 98],
    [84, 96, 88],
    [138, 126, 106],
    [76, 84, 78],
    [112, 104, 88],
  ];

  for (let i = 0; i < 360; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rx = 10 + rng() * 24;
    const ry = rx * (0.58 + rng() * 0.35);
    const rot = rng() * Math.PI;
    const sc = stoneColors[Math.floor(rng() * stoneColors.length)];

    // Wrap across canvas edges for seamless tiling
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const px = x + ox;
        const py = y + oy;
        if (px < -rx * 2 || px > w + rx * 2 || py < -ry * 2 || py > h + ry * 2) continue;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        const cg = ctx.createRadialGradient(-rx * 0.25, -ry * 0.25, 1, 0, 0, rx);
        cg.addColorStop(0, `rgb(${sc[0] + 24}, ${sc[1] + 24}, ${sc[2] + 22})`);
        cg.addColorStop(0.75, `rgb(${sc[0]}, ${sc[1]}, ${sc[2]})`);
        cg.addColorStop(1, `rgb(${sc[0] - 28}, ${sc[1] - 28}, ${sc[2] - 24})`);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        btx.save();
        btx.translate(px, py);
        btx.rotate(rot);
        const bg = btx.createRadialGradient(0, 0, 1, 0, 0, rx);
        bg.addColorStop(0, '#e8e8e8');
        bg.addColorStop(0.8, '#909090');
        bg.addColorStop(1, '#262626');
        btx.fillStyle = bg;
        btx.beginPath();
        btx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        btx.fill();
        btx.restore();
      }
    }
  }

  return {
    map: makeRepeatTexture(colCanvas, 4, 14, true),
    bumpMap: makeRepeatTexture(bumpCanvas, 4, 14, false),
  };
}

// 8. Koi Fish Painted Pattern Texture (锦鲤红白/大正三色/黄金/丹顶)
export function createKoiTexture(variant = 'kohaku', seed = 700) {
  const w = 256, h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  // Base body pearl scale tone
  const baseColor = variant === 'yamabuki' ? '#f1c24b' : variant === 'showa' ? '#25262a' : '#f7f3eb';
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle scale shimmer lattice
  ctx.strokeStyle = variant === 'showa' ? 'rgba(255,255,255,0.08)' : 'rgba(180, 165, 142, 0.16)';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 12) {
    for (let x = 0; x < w; x += 14) {
      ctx.beginPath();
      ctx.arc(x + (y % 24 === 0 ? 0 : 7), y, 6, 0, Math.PI);
      ctx.stroke();
    }
  }

  // Vibrant vermilion-orange hi (绯斑) markings along the dorsal band (u near 0.5 or wrapped)
  if (variant === 'kohaku' || variant === 'sanke' || variant === 'showa') {
    const patches = variant === 'showa' ? 5 : 4;
    for (let i = 0; i < patches; i++) {
      const px = w * (0.15 + rng() * 0.7);
      const py = h * (0.14 + (i / patches) * 0.68);
      const rx = 28 + rng() * 44;
      const ry = 20 + rng() * 30;
      ctx.fillStyle = variant === 'showa' ? '#df3f26' : '#e84924';
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, (rng() - 0.5) * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (variant === 'tancho') {
    // Classic crisp crimson crown spot on forehead
    ctx.fillStyle = '#d9281e';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.16, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  if (variant === 'sanke') {
    // Crisp black sumi ink accents
    ctx.fillStyle = '#222428';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(w * (0.2 + rng() * 0.6), h * (0.28 + rng() * 0.55), 8 + rng() * 14, 6 + rng() * 12, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (variant === 'showa') {
    // Crisp white shiroji bands
    ctx.fillStyle = '#f5f2eb';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(w * (0.2 + rng() * 0.6), h * (0.22 + i * 0.28), 32, 20, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (variant === 'yamabuki') {
    // Golden sheen dorsal ridge
    const gg = ctx.createLinearGradient(0, 0, w, 0);
    gg.addColorStop(0, 'rgba(255, 240, 175, 0.25)');
    gg.addColorStop(0.5, 'rgba(218, 146, 30, 0.35)');
    gg.addColorStop(1, 'rgba(255, 240, 175, 0.25)');
    ctx.fillStyle = gg;
    ctx.fillRect(0, 0, w, h);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 9. Soft Organic Mist / Steam Sprite Texture (256x256)
export function createSoftMistTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(711);

  for (let i = 0; i < 16; i++) {
    const x = size * (0.32 + rng() * 0.36);
    const y = size * (0.34 + rng() * 0.32);
    const r = size * (0.22 + rng() * 0.22);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.06)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
