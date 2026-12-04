import * as THREE from 'three';
import { createRng } from '../scene/layout.js';

// Dilate RGB colors outward from opaque pixels into adjacent alpha=0 pixels.
// This eliminates dark/grey mipmap fringing on alpha-cutout leaves & petals!
function dilateAlphaEdges(canvas, passes = 6) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const origAlpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) origAlpha[i] = data[i * 4 + 3];

  const src = new Uint8ClampedArray(data);
  const dst = new Uint8ClampedArray(data);

  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] > 20) {
          dst[idx] = src[idx];
          dst[idx + 1] = src[idx + 1];
          dst[idx + 2] = src[idx + 2];
          dst[idx + 3] = src[idx + 3];
          continue;
        }
        let r = 0, g = 0, b = 0, cnt = 0;
        for (let oy = -1; oy <= 1; oy++) {
          const ny = y + oy;
          if (ny < 0 || ny >= h) continue;
          for (let ox = -1; ox <= 1; ox++) {
            const nx = x + ox;
            if (nx < 0 || nx >= w || (ox === 0 && oy === 0)) continue;
            const nIdx = (ny * w + nx) * 4;
            if (src[nIdx + 3] > 20) {
              r += src[nIdx];
              g += src[nIdx + 1];
              b += src[nIdx + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          dst[idx] = Math.round(r / cnt);
          dst[idx + 1] = Math.round(g / cnt);
          dst[idx + 2] = Math.round(b / cnt);
          dst[idx + 3] = 255; // temporary marker for next dilation ring
        }
      }
    }
    src.set(dst);
  }

  // Restore exact original alpha channel while keeping dilated RGB
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = src[i * 4];
    data[i * 4 + 1] = src[i * 4 + 1];
    data[i * 4 + 2] = src[i * 4 + 2];
    data[i * 4 + 3] = origAlpha[i];
  }
  ctx.putImageData(img, 0, 0);
}

function finalizeBotanicalTexture(canvas, aniso = 8) {
  dilateAlphaEdges(canvas, 7);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Draw a botanically authentic single sakura petal with apical V-notch, gradient & subtle veins
function drawDetailedSakuraPetal(ctx, len, width, palette, tiltScaleY = 1.0) {
  ctx.save();
  ctx.scale(1, tiltScaleY);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  // Left curved margin widening toward tip
  ctx.bezierCurveTo(-width * 0.55, -len * 0.24, -width * 0.64, -len * 0.72, -width * 0.16, -len * 0.99);
  // Signature sakura apical V-notch (花瓣缺口)
  ctx.lineTo(0, -len * 0.855);
  ctx.lineTo(width * 0.16, -len * 0.99);
  // Right curved margin
  ctx.bezierCurveTo(width * 0.64, -len * 0.72, width * 0.55, -len * 0.24, 0, 0);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, 0, -len);
  grad.addColorStop(0.0, palette.base);
  grad.addColorStop(0.24, palette.mid);
  grad.addColorStop(0.75, palette.body);
  grad.addColorStop(1.0, palette.tip);
  ctx.fillStyle = grad;
  ctx.fill();

  // Delicate translucent petal veins
  ctx.strokeStyle = palette.vein;
  ctx.lineWidth = Math.max(0.8, width * 0.025);
  for (let v = -2; v <= 2; v++) {
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.06);
    const spread = v * width * 0.14;
    ctx.quadraticCurveTo(spread * 0.6, -len * 0.48, spread * 1.15, -len * (0.82 - Math.abs(v) * 0.06));
    ctx.stroke();
  }

  // Soft sunlit petal edge highlight
  ctx.strokeStyle = 'rgba(255, 252, 254, 0.34)';
  ctx.lineWidth = Math.max(0.8, width * 0.028);
  ctx.stroke();

  ctx.restore();
}

// Draw a full 5-petal sakura blossom with realistic perspective tilt, calyx & golden stamens
function drawSakuraBlossom(ctx, x, y, radius, rot, tilt, palette, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, tilt);

  // Subtle shadow depth behind flower to separate overlapping blooms in the umbel
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.15);
  shadowGrad.addColorStop(0, 'rgba(135, 62, 84, 0.24)');
  shadowGrad.addColorStop(1, 'rgba(135, 62, 84, 0.0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5 notched petals with slight organic rotation & length jitter
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const pLen = radius * (0.94 + rng() * 0.14);
    const pWid = pLen * (0.74 + rng() * 0.1);
    ctx.save();
    ctx.rotate(a);
    drawDetailedSakuraPetal(ctx, pLen, pWid, palette, 1.0);
    ctx.restore();
  }

  // Deep rosy crimson throat (花心)
  const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 0.32);
  coreGrad.addColorStop(0, 'rgba(198, 72, 106, 0.92)');
  coreGrad.addColorStop(0.55, 'rgba(232, 126, 152, 0.52)');
  coreGrad.addColorStop(1, 'rgba(246, 178, 196, 0.0)');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.32, 0, Math.PI * 2);
  ctx.fill();

  // Fine stamens (雄蕊) & golden-ochre anthers (花药)
  const stamenCount = 14 + Math.floor(rng() * 6);
  for (let s = 0; s < stamenCount; s++) {
    const sa = (s / stamenCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const sl = radius * (0.22 + rng() * 0.2);
    const ex = Math.cos(sa) * sl;
    const ey = Math.sin(sa) * sl;
    ctx.strokeStyle = 'rgba(255, 240, 232, 0.88)';
    ctx.lineWidth = Math.max(0.8, radius * 0.022);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(ex * 0.5 + (rng() - 0.5) * 3, ey * 0.5, ex, ey);
    ctx.stroke();

    ctx.fillStyle = rng() > 0.35 ? '#f1be58' : '#df9842';
    ctx.beginPath();
    ctx.ellipse(ex, ey, radius * 0.036, radius * 0.024, sa, 0, Math.PI * 2);
    ctx.fill();
  }

  // Tiny pale-green pistil dot
  ctx.fillStyle = '#c9d78c';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.045, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// Draw a tender spring bronze-green young sakura leaf (嫩叶) with serrated edges
function drawYoungSakuraLeaf(ctx, x, y, len, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const w = len * 0.36;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-w * 0.9, -len * 0.28, -w * 0.85, -len * 0.72, 0, -len);
  ctx.bezierCurveTo(w * 0.85, -len * 0.72, w * 0.9, -len * 0.28, 0, 0);
  ctx.closePath();

  const g = ctx.createLinearGradient(0, 0, 0, -len);
  g.addColorStop(0, '#72894a');
  g.addColorStop(0.55, '#8fa354');
  g.addColorStop(1, '#b68a63'); // authentic coppery-bronze young cherry leaf tip
  ctx.fillStyle = g;
  ctx.fill();

  // Midrib & feather veins
  ctx.strokeStyle = 'rgba(218, 228, 168, 0.55)';
  ctx.lineWidth = Math.max(1.0, len * 0.022);
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.05);
  ctx.lineTo(0, -len * 0.92);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.6, len * 0.012);
  for (let i = 1; i <= 5; i++) {
    const t = i / 6.2;
    const py = -len * t;
    const vw = w * Math.sin(t * Math.PI) * 0.75;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(-vw, py - len * 0.1);
    ctx.moveTo(0, py);
    ctx.lineTo(vw, py - len * 0.1);
    ctx.stroke();
  }
  ctx.restore();
}

// Draw an unopened rosy cherry blossom bud (花蕾) with reddish calyx
function drawSakuraBud(ctx, x, y, size, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Pedicel
  ctx.strokeStyle = '#6d4448';
  ctx.lineWidth = Math.max(1.2, size * 0.09);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.9);
  ctx.lineTo(0, 0);
  ctx.stroke();

  // Plump rosy bud
  const bg = ctx.createLinearGradient(0, 0, 0, -size * 1.4);
  bg.addColorStop(0, '#d86688');
  bg.addColorStop(0.55, '#f29cb5');
  bg.addColorStop(1, '#ffe4ec');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-size * 0.55, -size * 0.3, -size * 0.48, -size * 1.15, 0, -size * 1.45);
  ctx.bezierCurveTo(size * 0.48, -size * 1.15, size * 0.55, -size * 0.3, 0, 0);
  ctx.fill();

  // Dark rose-brown calyx cup
  ctx.fillStyle = '#7e3c46';
  ctx.beginPath();
  ctx.moveTo(-size * 0.28, 0);
  ctx.lineTo(0, -size * 0.42);
  ctx.lineTo(size * 0.28, 0);
  ctx.lineTo(0, size * 0.16);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

// 1. Lush 1024x1024 Sakura Blossom Umbel Cluster (染井吉野樱花簇)
export function createSakuraClusterTexture(seed = 101) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  const cx = size * 0.5;
  const cy = size * 0.52;

  const palettes = [
    {
      base: '#e58ca6',
      mid: '#f7c8d6',
      body: '#fdeef3',
      tip: '#ffffff',
      vein: 'rgba(224, 145, 168, 0.32)',
    },
    {
      base: '#df7b9a',
      mid: '#f4b9cb',
      body: '#fce4ec',
      tip: '#fff9fb',
      vein: 'rgba(214, 128, 154, 0.34)',
    },
    {
      base: '#ec9eb5',
      mid: '#fad9e3',
      body: '#fff5f8',
      tip: '#ffffff',
      vein: 'rgba(232, 162, 182, 0.28)',
    },
  ];

  // Delicate dark-brown branching twigs & pedicels behind the flower umbel
  ctx.strokeStyle = '#4e3734';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(cx - 10, size * 0.90);
  ctx.quadraticCurveTo(cx + 12, cy + 95, cx - 8, cy - 25);
  ctx.stroke();

  const twigEnds = [];
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI * 0.88 + (i / 7) * Math.PI * 0.76 + (rng() - 0.5) * 0.18;
    const r = 180 + rng() * 190;
    const ex = cx + Math.cos(a) * r;
    const ey = cy + Math.sin(a) * r * 0.92;
    twigEnds.push({ x: ex, y: ey, a });
    ctx.strokeStyle = '#5c3f3d';
    ctx.lineWidth = 3.2 + rng() * 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + (rng() - 0.5) * 40, cy + 50 + (rng() - 0.5) * 40);
    ctx.quadraticCurveTo(cx + Math.cos(a) * r * 0.45, cy + Math.sin(a) * r * 0.45, ex, ey);
    ctx.stroke();
  }

  // A few subtle tender spring sakura leaves tucked at the back of the cluster
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 165 + rng() * 155;
    drawYoungSakuraLeaf(
      ctx,
      cx + Math.cos(a) * dist,
      cy + Math.sin(a) * dist,
      95 + rng() * 55,
      a + Math.PI * 0.5 + (rng() - 0.5) * 0.6
    );
  }

  // Outer buds peeking organically beyond the blossoms
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const dist = 260 + rng() * 165;
    drawSakuraBud(
      ctx,
      cx + Math.cos(a) * dist,
      cy + Math.sin(a) * dist,
      20 + rng() * 14,
      a + Math.PI * 0.5 + (rng() - 0.5) * 0.45
    );
  }

  // Layer 1: deeper background blossoms arranged in feathery irregular sub-sprays (breaks circular outline!)
  const sprayLobes = [
    { ox: -165, oy: -125 },
    { ox: 170, oy: -115 },
    { ox: -210, oy: 75 },
    { ox: 195, oy: 85 },
    { ox: 0, oy: -215 },
    { ox: 0, oy: 25 },
  ];
  for (let i = 0; i < 24; i++) {
    const lobe = sprayLobes[i % sprayLobes.length];
    const a = rng() * Math.PI * 2;
    const dist = rng() * 135;
    const x = cx + lobe.ox + Math.cos(a) * dist;
    const y = cy + lobe.oy + Math.sin(a) * dist * 0.92;
    const rad = 52 + rng() * 28;
    const tilt = 0.65 + rng() * 0.35;
    drawSakuraBlossom(ctx, x, y, rad, rng() * Math.PI * 2, tilt, palettes[1], rng);
  }

  // Layer 2: mid-crown airy blossoms
  for (let i = 0; i < 22; i++) {
    const lobe = sprayLobes[i % sprayLobes.length];
    const a = rng() * Math.PI * 2;
    const dist = rng() * 115;
    const x = cx + lobe.ox * 0.8 + Math.cos(a) * dist;
    const y = cy + lobe.oy * 0.8 + Math.sin(a) * dist * 0.9;
    const rad = 58 + rng() * 30;
    const tilt = 0.72 + rng() * 0.28;
    const pal = palettes[Math.floor(rng() * palettes.length)];
    drawSakuraBlossom(ctx, x, y, rad, rng() * Math.PI * 2, tilt, pal, rng);
  }

  // Layer 3: hero front sunlit blossoms with crisp notched petals & golden stamens
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    const dist = rng() * 195;
    const x = cx + Math.cos(a) * dist;
    const y = cy + Math.sin(a) * dist * 0.88;
    const rad = 64 + rng() * 26;
    const tilt = 0.82 + rng() * 0.18;
    const pal = rng() > 0.32 ? palettes[0] : palettes[2];
    drawSakuraBlossom(ctx, x, y, rad, rng() * Math.PI * 2, tilt, pal, rng);
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 2. High-detail Individual Falling/Floating Sakura Petal Texture (512x512)
export function createSakuraPetalTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.save();
  ctx.translate(size * 0.5, size * 0.93);
  drawDetailedSakuraPetal(
    ctx,
    size * 0.84,
    size * 0.68,
    {
      base: '#e48ba7',
      mid: '#f9ccd9',
      body: '#fef0f5',
      tip: '#ffffff',
      vein: 'rgba(222, 144, 168, 0.36)',
    },
    1.0
  );
  ctx.restore();

  return finalizeBotanicalTexture(canvas, 4);
}

// 3. Authentic Japanese Black Pine (黑松) Radiating Needle Fan Texture (1024x1024)
// ZERO flat circles! Every needle is individually stroked radiating from woody shoots.
export function createPineNeedleTexture(seed = 202) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  const cx = size * 0.5;
  const cy = size * 0.55;

  // Inner woody dark-brown pine branchlets
  const rosetteCenters = [
    { x: cx, y: cy, r: 175 },
    { x: cx - 195, y: cy + 35, r: 155 },
    { x: cx + 195, y: cy + 25, r: 155 },
    { x: cx - 125, y: cy - 130, r: 150 },
    { x: cx + 135, y: cy - 125, r: 152 },
    { x: cx, y: cy - 210, r: 140 },
    { x: cx - 255, y: cy - 80, r: 130 },
    { x: cx + 255, y: cy - 75, r: 130 },
    { x: cx - 95, y: cy + 160, r: 135 },
    { x: cx + 105, y: cy + 155, r: 135 },
  ];

  // Draw woody stems connecting rosettes
  ctx.strokeStyle = '#3b2c22';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.92);
  ctx.quadraticCurveTo(cx - 12, cy + 80, cx, cy - 140);
  ctx.stroke();

  for (const rc of rosetteCenters) {
    ctx.strokeStyle = '#483529';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 40);
    ctx.lineTo(rc.x, rc.y);
    ctx.stroke();
  }

  // Draw dense layered needle rosettes (dark inner shadow needles -> rich pine needles -> sunlit jade tips)
  const drawRosette = (rx, ry, maxR, layer) => {
    const count = layer === 0 ? 110 : layer === 1 ? 95 : 65;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.14;
      const len = maxR * (0.58 + rng() * 0.48);
      const curve = (rng() - 0.5) * 28;
      const sx = rx + Math.cos(angle) * 6;
      const sy = ry + Math.sin(angle) * 6;
      const ex = rx + Math.cos(angle) * len;
      const ey = ry + Math.sin(angle) * len;
      const mx = (sx + ex) * 0.5 - Math.sin(angle) * curve;
      const my = (sy + ey) * 0.5 + Math.cos(angle) * curve;

      const g = ctx.createLinearGradient(sx, sy, ex, ey);
      if (layer === 0) {
        g.addColorStop(0, '#1d3121');
        g.addColorStop(0.65, '#2b472d');
        g.addColorStop(1, '#3b5d36');
      } else if (layer === 1) {
        g.addColorStop(0, '#263e27');
        g.addColorStop(0.6, '#3c6138');
        g.addColorStop(1, '#587e45');
      } else {
        g.addColorStop(0, '#365833');
        g.addColorStop(0.55, '#537b43');
        g.addColorStop(1, '#7ea35a');
      }

      ctx.strokeStyle = g;
      ctx.lineWidth = layer === 0 ? 4.4 : layer === 1 ? 3.5 : 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();
    }

    // Authentic tiny pale-brown Japanese pine terminal bud (松芯) at rosette heart
    if (layer === 2) {
      ctx.fillStyle = '#8b7252';
      ctx.beginPath();
      ctx.ellipse(rx, ry, 7, 10, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b99c74';
      ctx.beginPath();
      ctx.arc(rx, ry - 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  for (let layer = 0; layer < 3; layer++) {
    for (const rc of rosetteCenters) {
      drawRosette(
        rc.x + (rng() - 0.5) * 14,
        rc.y + (rng() - 0.5) * 14,
        rc.r * (layer === 0 ? 1.05 : layer === 1 ? 0.96 : 0.82),
        layer
      );
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// Draw a finely articulated 7-lobed Japanese Maple Leaf (青枫掌状叶)
function drawJapaneseMapleLeaf(ctx, x, y, radius, angle, tone, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // 7 palmate lobe angles & relative lengths
  const lobes = [
    { a: -2.05, l: 0.44, w: 0.14 },
    { a: -1.32, l: 0.72, w: 0.18 },
    { a: -0.62, l: 0.92, w: 0.20 },
    { a: 0.0, l: 1.06, w: 0.22 },
    { a: 0.62, l: 0.92, w: 0.20 },
    { a: 1.32, l: 0.72, w: 0.18 },
    { a: 2.05, l: 0.44, w: 0.14 },
  ];

  // Draw each slender serrated palmate lobe
  for (const lb of lobes) {
    ctx.save();
    ctx.rotate(lb.a);
    const L = radius * lb.l;
    const W = radius * lb.w;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-W * 0.85, -L * 0.28, -W * 1.05, -L * 0.58, -W * 0.35, -L * 0.82);
    ctx.lineTo(0, -L);
    ctx.lineTo(W * 0.35, -L * 0.82);
    ctx.bezierCurveTo(W * 1.05, -L * 0.58, W * 0.85, -L * 0.28, 0, 0);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, 0, 0, -L);
    g.addColorStop(0.0, tone.base);
    g.addColorStop(0.65, tone.mid);
    g.addColorStop(1.0, tone.tip);
    ctx.fillStyle = g;
    ctx.fill();

    // Central vein of each lobe
    ctx.strokeStyle = tone.vein;
    ctx.lineWidth = Math.max(1.0, radius * 0.015);
    ctx.beginPath();
    ctx.moveTo(0, -L * 0.06);
    ctx.lineTo(0, -L * 0.88);
    ctx.stroke();

    ctx.restore();
  }

  // Slender petiole stem
  ctx.strokeStyle = '#6f5c42';
  ctx.lineWidth = Math.max(1.6, radius * 0.024);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo((rng() - 0.5) * 14, radius * 0.24, (rng() - 0.5) * 8, radius * 0.46);
  ctx.stroke();

  ctx.restore();
}

// 4. Japanese Spring Maple Sprig Texture (青枫枝叶 1024x1024)
export function createMapleSprigTexture(seed = 303) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  const cx = size * 0.5;
  const cy = size * 0.52;

  const tones = [
    { base: '#34582e', mid: '#56813e', tip: '#8cb353', vein: 'rgba(182, 214, 128, 0.45)' },
    { base: '#3d6334', mid: '#689448', tip: '#a6c660', vein: 'rgba(205, 228, 146, 0.48)' },
    { base: '#2c4c28', mid: '#476e35', tip: '#769b49', vein: 'rgba(164, 198, 118, 0.42)' },
    { base: '#4a6b36', mid: '#789c4c', tip: '#b7a961', vein: 'rgba(216, 220, 148, 0.46)' },
  ];

  // Delicate dark branching twigs
  ctx.strokeStyle = '#4e3c30';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.90);
  ctx.quadraticCurveTo(cx - 24, cy + 75, cx + 10, cy - 160);
  ctx.stroke();

  const branches = [
    [cx - 8, cy + 120, cx - 220, cy - 10],
    [cx + 4, cy + 80, cx + 230, cy + 10],
    [cx - 10, cy - 10, cx - 190, cy - 210],
    [cx + 6, cy - 30, cx + 205, cy - 200],
  ];
  ctx.lineWidth = 3.6;
  for (const [x0, y0, x1, y1] of branches) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 - 22, x1, y1);
    ctx.stroke();
  }

  // Layer 18 overlapping palmate maple leaves from back to front
  const placements = [
    { x: cx - 220, y: cy + 50, r: 122, a: -1.1 },
    { x: cx + 225, y: cy + 55, r: 120, a: 1.15 },
    { x: cx - 245, y: cy - 90, r: 126, a: -0.78 },
    { x: cx + 245, y: cy - 85, r: 125, a: 0.82 },
    { x: cx - 155, y: cy - 225, r: 120, a: -0.42 },
    { x: cx + 165, y: cy - 220, r: 118, a: 0.48 },
    { x: cx, y: cy - 275, r: 122, a: 0.05 },
    { x: cx - 105, y: cy + 175, r: 112, a: -1.45 },
    { x: cx + 110, y: cy + 170, r: 112, a: 1.4 },
    { x: cx - 135, y: cy + 25, r: 132, a: -0.68 },
    { x: cx + 140, y: cy + 20, r: 132, a: 0.65 },
    { x: cx - 120, y: cy - 115, r: 136, a: -0.35 },
    { x: cx + 120, y: cy - 110, r: 134, a: 0.36 },
    { x: cx, y: cy - 145, r: 138, a: -0.08 },
    { x: cx - 35, y: cy + 75, r: 128, a: -0.25 },
    { x: cx + 52, y: cy + 70, r: 126, a: 0.28 },
    { x: cx, y: cy - 15, r: 142, a: 0.08 },
  ];

  placements.forEach((p, idx) => {
    const tone = idx < 9 ? tones[2] : tones[idx % tones.length];
    drawJapaneseMapleLeaf(
      ctx,
      p.x + (rng() - 0.5) * 20,
      p.y + (rng() - 0.5) * 20,
      p.r * (0.92 + rng() * 0.16),
      p.a + (rng() - 0.5) * 0.35,
      tone,
      rng
    );
  });

  return finalizeBotanicalTexture(canvas, 8);
}

// 5. Azalea / Garden Shrub Leafy Sprig Texture (杜鹃花叶丛 512x512)
export function createShrubSprigTexture(withFlowers = true, seed = 404) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  const cx = size * 0.5;
  const cy = size * 0.54;

  // Woody shrub twigs
  ctx.strokeStyle = '#3c3127';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI * 0.88 + (i / 5) * Math.PI * 0.76;
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.88);
    ctx.quadraticCurveTo(cx + Math.cos(a) * 65, cy + 40, cx + Math.cos(a) * 165, cy + Math.sin(a) * 155);
    ctx.stroke();
  }

  // Dense pointed elliptical broadleaf foliage (NO flat circles!)
  const drawPointedLeaf = (x, y, len, angle, shade) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const w = len * 0.42;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-w, -len * 0.25, -w * 0.9, -len * 0.72, 0, -len);
    ctx.bezierCurveTo(w * 0.9, -len * 0.72, w, -len * 0.25, 0, 0);
    ctx.closePath();

    const g = ctx.createLinearGradient(0, 0, 0, -len);
    if (shade === 0) {
      g.addColorStop(0, '#1e3521');
      g.addColorStop(1, '#31532f');
    } else if (shade === 1) {
      g.addColorStop(0, '#2a4829');
      g.addColorStop(1, '#48703b');
    } else {
      g.addColorStop(0, '#3a5d32');
      g.addColorStop(1, '#688f49');
    }
    ctx.fillStyle = g;
    ctx.fill();

    // Central leaf midrib
    ctx.strokeStyle = 'rgba(176, 206, 134, 0.36)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.08);
    ctx.lineTo(0, -len * 0.88);
    ctx.stroke();
    ctx.restore();
  };

  for (let layer = 0; layer < 3; layer++) {
    const cnt = layer === 0 ? 34 : layer === 1 ? 30 : 22;
    for (let i = 0; i < cnt; i++) {
      const a = rng() * Math.PI * 2;
      const dist = (layer === 0 ? 60 : layer === 1 ? 30 : 12) + rng() * (145 - layer * 20);
      const lx = cx + Math.cos(a) * dist;
      const ly = cy + Math.sin(a) * dist * 0.88;
      const len = 52 + rng() * 34;
      const la = Math.atan2(ly - (cy + 90), lx - cx) + Math.PI * 0.5 + (rng() - 0.5) * 0.9;
      drawPointedLeaf(lx, ly, len, la, layer);
    }
  }

  // Delicate pink-rose azalea flowers nestled in the shrub
  if (withFlowers) {
    const azaleaPal = {
      base: '#cf4c79',
      mid: '#ec82a6',
      body: '#f9bbd0',
      tip: '#ffeef4',
      vein: 'rgba(195, 68, 112, 0.35)',
    };
    for (let f = 0; f < 9; f++) {
      const a = rng() * Math.PI * 2;
      const dist = 25 + rng() * 135;
      drawSakuraBlossom(
        ctx,
        cx + Math.cos(a) * dist,
        cy + Math.sin(a) * dist * 0.85,
        24 + rng() * 11,
        rng() * Math.PI * 2,
        0.78 + rng() * 0.22,
        azaleaPal,
        rng
      );
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 6. Feathered Japanese Fern Frond Texture (蕨叶 512x512)
export function createFernFrondTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const cx = size * 0.5;
  // Central rachis stem
  ctx.strokeStyle = '#3c5a2c';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.96);
  ctx.quadraticCurveTo(cx + 6, size * 0.5, cx, size * 0.05);
  ctx.stroke();

  // 18 pairs of serrated tapering pinnate leaflets (羽片)
  const pairs = 19;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = size * (0.88 - t * 0.80);
    const envelope = Math.max(0.09, Math.sin(Math.pow(t, 0.75) * Math.PI * 0.88 + 0.16));
    const pinnaLen = size * 0.36 * envelope;

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx, y);
      ctx.rotate(side * (1.28 - t * 0.38));

      const g = ctx.createLinearGradient(0, 0, 0, -pinnaLen);
      g.addColorStop(0, '#325228');
      g.addColorStop(0.6, '#4f7a38');
      g.addColorStop(1, '#79a44b');

      // Sub-lobes along each pinna
      const subCount = Math.max(3, Math.round(pinnaLen / 20));
      for (let s = 0; s < subCount; s++) {
        const st = s / subCount;
        const sy = -pinnaLen * st;
        const sw = Math.max(4.0, (1 - st * 0.75) * 14);
        const sh = Math.max(2.5, (pinnaLen / subCount) * 1.15);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(-sw * 0.35, sy - sh * 0.4, sw * 0.55, sh * 0.58, -0.35, 0, Math.PI * 2);
        ctx.ellipse(sw * 0.35, sy - sh * 0.4, sw * 0.55, sh * 0.58, 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pinna vein
      ctx.strokeStyle = 'rgba(176, 208, 126, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -pinnaLen * 0.92);
      ctx.stroke();

      ctx.restore();
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 7. Detailed Notched Water-Lily Pad Texture (荷叶/睡莲叶 512x512)
export function createLilyPadTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.44;

  // Classic V-notched lily pad silhouette with gentle organic scalloped margin
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  const steps = 64;
  const notchHalf = 0.24;
  for (let i = 0; i <= steps; i++) {
    const a = notchHalf + (i / steps) * (Math.PI * 2 - notchHalf * 2);
    const rr = r * (0.97 + Math.sin(a * 7) * 0.02 + Math.cos(a * 11) * 0.015);
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();

  const grad = ctx.createRadialGradient(cx, cy, r * 0.04, cx, cy, r);
  grad.addColorStop(0.0, '#8ca854');
  grad.addColorStop(0.28, '#557d3b');
  grad.addColorStop(0.84, '#385c2d');
  grad.addColorStop(0.96, '#5c4b32'); // subtle authentic bronze-maroon rim
  grad.addColorStop(1.0, '#443525');
  ctx.fillStyle = grad;
  ctx.fill();

  // Radial botanical veins branching gently near the rim
  ctx.strokeStyle = 'rgba(166, 198, 114, 0.42)';
  ctx.lineWidth = 2.0;
  for (let i = 0; i < 16; i++) {
    const a = notchHalf + 0.12 + (i / 15) * (Math.PI * 2 - notchHalf * 2 - 0.24);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    const midX = cx + Math.cos(a) * r * 0.62;
    const midY = cy + Math.sin(a) * r * 0.62;
    ctx.lineTo(midX, midY);
    ctx.lineTo(cx + Math.cos(a - 0.09) * r * 0.92, cy + Math.sin(a - 0.09) * r * 0.92);
    ctx.moveTo(midX, midY);
    ctx.lineTo(cx + Math.cos(a + 0.09) * r * 0.92, cy + Math.sin(a + 0.09) * r * 0.92);
    ctx.stroke();
  }

  // Glossy tiny dewdrops on pad surface
  const drops = [
    [cx - 48, cy - 62, 7],
    [cx + 56, cy + 40, 5],
    [cx - 88, cy + 36, 6],
  ];
  for (const [dx, dy, dr] of drops) {
    const dg = ctx.createRadialGradient(dx - dr * 0.3, dy - dr * 0.3, 0, dx, dy, dr);
    dg.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    dg.addColorStop(0.6, 'rgba(210, 236, 224, 0.35)');
    dg.addColorStop(1, 'rgba(30, 52, 28, 0.2)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return finalizeBotanicalTexture(canvas, 8);
}

// =========================================================================
// SEASONAL BOTANICAL TEXTURES (夏 · 秋 · 冬)
// =========================================================================

// Helper: draw a detailed serrated cherry leaf (樱叶) for Summer Hazakura & Autumn Cherry
function drawCherryLeaf(ctx, x, y, len, angle, tone) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const w = len * 0.42;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-w * 0.95, -len * 0.25, -w * 0.92, -len * 0.72, 0, -len);
  ctx.bezierCurveTo(w * 0.92, -len * 0.72, w * 0.95, -len * 0.25, 0, 0);
  ctx.closePath();

  const g = ctx.createLinearGradient(0, 0, 0, -len);
  g.addColorStop(0.0, tone.base);
  g.addColorStop(0.55, tone.mid);
  g.addColorStop(1.0, tone.tip);
  ctx.fillStyle = g;
  ctx.fill();

  // Midrib & lateral feather veins
  ctx.strokeStyle = tone.vein;
  ctx.lineWidth = Math.max(1.0, len * 0.018);
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.04);
  ctx.lineTo(0, -len * 0.92);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.7, len * 0.011);
  for (let i = 1; i <= 5; i++) {
    const t = i / 6.2;
    const py = -len * t;
    const vw = w * Math.sin(t * Math.PI) * 0.78;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(-vw, py - len * 0.09);
    ctx.moveTo(0, py);
    ctx.lineTo(vw, py - len * 0.09);
    ctx.stroke();
  }
  ctx.restore();
}

// 8. Summer Hazakura (叶樱 — Lush Deep-Jade Cherry Leaf Cluster 1024x1024)
export function createSummerCherryLeafTexture(seed = 801) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.52;

  const tones = [
    { base: '#244723', mid: '#3b6d31', tip: '#649844', vein: 'rgba(155, 202, 118, 0.42)' },
    { base: '#2c5429', mid: '#487d39', tip: '#7cb04f', vein: 'rgba(176, 218, 134, 0.45)' },
    { base: '#1d3a1d', mid: '#2f5928', tip: '#50803a', vein: 'rgba(134, 180, 102, 0.38)' },
  ];

  // Woody twigs
  ctx.strokeStyle = '#47362e';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.90);
  ctx.quadraticCurveTo(cx + 16, cy + 75, cx - 10, cy - 110);
  ctx.stroke();

  const sprayLobes = [
    { ox: -165, oy: -115 },
    { ox: 170, oy: -105 },
    { ox: -195, oy: 70 },
    { ox: 185, oy: 75 },
    { ox: 0, oy: -200 },
    { ox: 0, oy: 35 },
  ];

  for (let layer = 0; layer < 3; layer++) {
    const count = layer === 0 ? 32 : layer === 1 ? 28 : 20;
    for (let i = 0; i < count; i++) {
      const lobe = sprayLobes[i % sprayLobes.length];
      const a = rng() * Math.PI * 2;
      const dist = rng() * (145 - layer * 18);
      const lx = cx + lobe.ox * (1 - layer * 0.14) + Math.cos(a) * dist;
      const ly = cy + lobe.oy * (1 - layer * 0.14) + Math.sin(a) * dist * 0.9;
      const len = 105 + rng() * 58;
      const la = Math.atan2(ly - (cy + 130), lx - cx) + Math.PI * 0.5 + (rng() - 0.5) * 1.1;
      const tone = layer === 0 ? tones[2] : tones[Math.floor(rng() * tones.length)];
      drawCherryLeaf(ctx, lx, ly, len, la, tone);
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 9. Autumn Cherry Foliage (秋樱红黄叶 1024x1024)
export function createAutumnCherryLeafTexture(seed = 802) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.52;

  const tones = [
    { base: '#9d381e', mid: '#d15a24', tip: '#ee9a36', vein: 'rgba(255, 212, 132, 0.44)' },
    { base: '#b85a1c', mid: '#e2882c', tip: '#f5be4e', vein: 'rgba(255, 232, 162, 0.45)' },
    { base: '#7c241b', mid: '#b23322', tip: '#dc632a', vein: 'rgba(246, 178, 118, 0.42)' },
    { base: '#8e6224', mid: '#c69334', tip: '#e9c255', vein: 'rgba(255, 236, 172, 0.44)' },
  ];

  ctx.strokeStyle = '#4a352c';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.90);
  ctx.quadraticCurveTo(cx - 12, cy + 75, cx + 10, cy - 115);
  ctx.stroke();

  const sprayLobes = [
    { ox: -165, oy: -115 },
    { ox: 170, oy: -105 },
    { ox: -195, oy: 75 },
    { ox: 185, oy: 75 },
    { ox: 0, oy: -200 },
    { ox: 0, oy: 35 },
  ];

  for (let layer = 0; layer < 3; layer++) {
    const count = layer === 0 ? 28 : layer === 1 ? 26 : 18;
    for (let i = 0; i < count; i++) {
      const lobe = sprayLobes[i % sprayLobes.length];
      const a = rng() * Math.PI * 2;
      const dist = rng() * (145 - layer * 18);
      const lx = cx + lobe.ox * (1 - layer * 0.14) + Math.cos(a) * dist;
      const ly = cy + lobe.oy * (1 - layer * 0.14) + Math.sin(a) * dist * 0.9;
      const len = 102 + rng() * 54;
      const la = Math.atan2(ly - (cy + 130), lx - cx) + Math.PI * 0.5 + (rng() - 0.5) * 1.15;
      const tone = layer === 0 ? tones[2] : tones[Math.floor(rng() * tones.length)];
      drawCherryLeaf(ctx, lx, ly, len, la, tone);
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 10. Kyoto Autumn Red Maple Sprig (丹枫红叶 1024x1024)
export function createAutumnMapleSprigTexture(seed = 803) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.52;

  const tones = [
    { base: '#7d1514', mid: '#c4271c', tip: '#ea5d26', vein: 'rgba(255, 198, 128, 0.45)' },
    { base: '#9e2116', mid: '#dc3d1e', tip: '#f38a2e', vein: 'rgba(255, 214, 140, 0.46)' },
    { base: '#6a1214', mid: '#a71d1a', tip: '#d44422', vein: 'rgba(244, 168, 114, 0.40)' },
    { base: '#b54c18', mid: '#e27d24', tip: '#f6ba42', vein: 'rgba(255, 232, 158, 0.48)' },
  ];

  ctx.strokeStyle = '#48352a';
  ctx.lineCap = 'round';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.90);
  ctx.quadraticCurveTo(cx - 24, cy + 75, cx + 10, cy - 160);
  ctx.stroke();

  const placements = [
    { x: cx - 220, y: cy + 50, r: 122, a: -1.1 },
    { x: cx + 225, y: cy + 55, r: 120, a: 1.15 },
    { x: cx - 245, y: cy - 90, r: 126, a: -0.78 },
    { x: cx + 245, y: cy - 85, r: 125, a: 0.82 },
    { x: cx - 155, y: cy - 225, r: 120, a: -0.42 },
    { x: cx + 165, y: cy - 220, r: 118, a: 0.48 },
    { x: cx, y: cy - 275, r: 122, a: 0.05 },
    { x: cx - 105, y: cy + 175, r: 112, a: -1.45 },
    { x: cx + 110, y: cy + 170, r: 112, a: 1.4 },
    { x: cx - 135, y: cy + 25, r: 132, a: -0.68 },
    { x: cx + 140, y: cy + 20, r: 132, a: 0.65 },
    { x: cx - 120, y: cy - 115, r: 136, a: -0.35 },
    { x: cx + 120, y: cy - 110, r: 134, a: 0.36 },
    { x: cx, y: cy - 145, r: 138, a: -0.08 },
    { x: cx - 35, y: cy + 75, r: 128, a: -0.25 },
    { x: cx + 52, y: cy + 70, r: 126, a: 0.28 },
    { x: cx, y: cy - 15, r: 142, a: 0.08 },
  ];

  placements.forEach((p, idx) => {
    const tone = idx < 7 ? tones[2] : tones[idx % tones.length];
    drawJapaneseMapleLeaf(
      ctx,
      p.x + (rng() - 0.5) * 20,
      p.y + (rng() - 0.5) * 20,
      p.r * (0.92 + rng() * 0.16),
      p.a + (rng() - 0.5) * 0.35,
      tone,
      rng
    );
  });

  return finalizeBotanicalTexture(canvas, 8);
}

// 11. Single Detailed Autumn Crimson-Gold Falling Maple Leaf Texture (512x512)
export function createFallingMapleLeafTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(804);

  drawJapaneseMapleLeaf(
    ctx,
    size * 0.5,
    size * 0.62,
    size * 0.42,
    0,
    { base: '#9e1c16', mid: '#dc441e', tip: '#f49a34', vein: 'rgba(255, 224, 152, 0.55)' },
    rng
  );

  return finalizeBotanicalTexture(canvas, 4);
}

// 12. Winter Snow-Crowned Cherry Twigs & Frost Blossoms (冬枝积雪 1024x1024)
export function createWinterSnowTwigTexture(seed = 805) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.55;

  // Fine dark winter branching twigs (水墨寒枝)
  ctx.lineCap = 'round';
  const twigs = [];
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI * 0.92 + (i / 13) * Math.PI * 0.84 + (rng() - 0.5) * 0.14;
    const len = 210 + rng() * 210;
    const sx = cx + (rng() - 0.5) * 55;
    const sy = cy + 120 + (rng() - 0.5) * 40;
    const ex = sx + Math.cos(a) * len;
    const ey = sy + Math.sin(a) * len * 0.92;
    const mx = (sx + ex) * 0.5 + (rng() - 0.5) * 45;
    const my = (sy + ey) * 0.5 - 24;

    ctx.strokeStyle = '#382f2d';
    ctx.lineWidth = 4.2 + rng() * 3.0;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();

    // Fine fork sub-twigs
    const fa = a + (rng() > 0.5 ? 1 : -1) * (0.35 + rng() * 0.35);
    const fx = mx + Math.cos(fa) * (len * 0.45);
    const fy = my + Math.sin(fa) * (len * 0.45);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    ctx.lineTo(fx, fy);
    ctx.stroke();

    twigs.push({ x: mx, y: my }, { x: ex, y: ey }, { x: fx, y: fy });
  }

  // Soft pillowy snow clumps clinging along the tops of the winter twigs
  for (const pt of twigs) {
    const puffCount = 3 + Math.floor(rng() * 3);
    for (let k = 0; k < puffCount; k++) {
      const px = pt.x + (rng() - 0.5) * 68;
      const py = pt.y - 6 + (rng() - 0.5) * 40;
      const rx = 28 + rng() * 34;
      const ry = 18 + rng() * 22;

      const sg = ctx.createRadialGradient(px - rx * 0.15, py - ry * 0.25, rx * 0.1, px, py, rx);
      sg.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
      sg.addColorStop(0.62, 'rgba(236, 244, 252, 0.94)');
      sg.addColorStop(0.88, 'rgba(202, 218, 236, 0.82)');
      sg.addColorStop(1.0, 'rgba(186, 206, 228, 0.0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, (rng() - 0.5) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 13. Winter Snow-Capped Black Pine Needle Rosettes (雪松针团 1024x1024)
export function createWinterPineNeedleTexture(seed = 806) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.55;

  const rosetteCenters = [
    { x: cx, y: cy, r: 175 },
    { x: cx - 195, y: cy + 35, r: 155 },
    { x: cx + 195, y: cy + 25, r: 155 },
    { x: cx - 125, y: cy - 130, r: 150 },
    { x: cx + 135, y: cy - 125, r: 152 },
    { x: cx, y: cy - 210, r: 140 },
    { x: cx - 255, y: cy - 80, r: 130 },
    { x: cx + 255, y: cy - 75, r: 130 },
    { x: cx - 95, y: cy + 160, r: 135 },
    { x: cx + 105, y: cy + 155, r: 135 },
  ];

  // Deep cool-winter pine needles
  for (let layer = 0; layer < 2; layer++) {
    for (const rc of rosetteCenters) {
      const count = layer === 0 ? 100 : 80;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.14;
        const len = rc.r * (0.58 + rng() * 0.45);
        const sx = rc.x + Math.cos(angle) * 6;
        const sy = rc.y + Math.sin(angle) * 6;
        const ex = rc.x + Math.cos(angle) * len;
        const ey = rc.y + Math.sin(angle) * len;

        const g = ctx.createLinearGradient(sx, sy, ex, ey);
        g.addColorStop(0, layer === 0 ? '#182b20' : '#24412e');
        g.addColorStop(0.7, layer === 0 ? '#264230' : '#3d6346');
        g.addColorStop(1, layer === 0 ? '#3a5c44' : '#73937d');

        ctx.strokeStyle = g;
        ctx.lineWidth = layer === 0 ? 4.4 : 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
  }

  // Fresh pillows of soft white snow resting atop the pine needle rosettes
  for (const rc of rosetteCenters) {
    for (let k = 0; k < 4; k++) {
      const px = rc.x + (rng() - 0.5) * 90;
      const py = rc.y - 12 + (rng() - 0.5) * 75;
      const rx = 44 + rng() * 44;
      const ry = 32 + rng() * 30;
      const sg = ctx.createRadialGradient(px - 8, py - 8, 4, px, py, rx);
      sg.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
      sg.addColorStop(0.65, 'rgba(234, 243, 252, 0.88)');
      sg.addColorStop(1.0, 'rgba(205, 222, 240, 0.0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(px, py, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeBotanicalTexture(canvas, 8);
}

// 14. Soft Fluffy Summer/Autumn/Winter Snowflake & Pollen Sprite (128x128)
export function createSnowflakeTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Soft radiant crystal bokeh core + subtle 6-branch snow star
  const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.46);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.38, 'rgba(242, 248, 255, 0.86)');
  g.addColorStop(0.72, 'rgba(218, 234, 252, 0.28)');
  g.addColorStop(1.0, 'rgba(218, 234, 252, 0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.46, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const ex = cx + Math.cos(a) * size * 0.34;
    const ey = cy + Math.sin(a) * size * 0.34;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

