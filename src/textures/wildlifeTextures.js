import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTex(canvas, { srgb = true, repeat = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-detail translucent Dragonfly wing texture with authentic costal margin,
 * nodus notch, dark pterostigma cell near tip, amber basal wash, and veined reticulation.
 */
export function createDragonflyWingTexture(baseWash = 'rgba(232, 184, 110, 0.42)', stigmaHex = '#3b2016') {
  const w = 512;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Wing silhouette path (root at left x=10, tip at right x=502, leading edge near top)
  const drawOutline = () => {
    ctx.beginPath();
    ctx.moveTo(12, 118);
    ctx.bezierCurveTo(95, 70, 200, 62, 245, 76); // leading edge to nodus
    ctx.bezierCurveTo(325, 62, 465, 58, 500, 108); // nodus to rounded tip
    ctx.bezierCurveTo(506, 148, 452, 188, 368, 198); // trailing curve
    ctx.bezierCurveTo(255, 212, 130, 202, 55, 168);
    ctx.quadraticCurveTo(22, 152, 12, 118);
    ctx.closePath();
  };

  ctx.save();
  drawOutline();
  ctx.clip();

  // Translucent iridescent membrane wash
  const memGrad = ctx.createLinearGradient(0, 60, w, 200);
  memGrad.addColorStop(0.0, baseWash);
  memGrad.addColorStop(0.22, 'rgba(232, 246, 255, 0.24)');
  memGrad.addColorStop(0.55, 'rgba(246, 252, 255, 0.18)');
  memGrad.addColorStop(0.82, 'rgba(218, 240, 252, 0.26)');
  memGrad.addColorStop(1.0, 'rgba(205, 224, 238, 0.30)');
  ctx.fillStyle = memGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle pearlescent sheen streak along upper cell band
  const sheen = ctx.createLinearGradient(80, 70, 420, 175);
  sheen.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  sheen.addColorStop(0.45, 'rgba(200, 245, 255, 0.28)');
  sheen.addColorStop(0.65, 'rgba(255, 236, 248, 0.22)');
  sheen.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Longitudinal main veins
  ctx.strokeStyle = 'rgba(46, 36, 30, 0.62)';
  const veinYs = [82, 102, 122, 144, 168];
  for (let i = 0; i < veinYs.length; i++) {
    ctx.lineWidth = i === 0 ? 3.2 : 1.7;
    ctx.beginPath();
    ctx.moveTo(12, 122 + (i - 1.5) * 6);
    ctx.bezierCurveTo(
      145,
      veinYs[i] - 6,
      315,
      veinYs[i] + (i > 2 ? 12 : -4),
      496 - i * 28,
      veinYs[i] + i * 8
    );
    ctx.stroke();
  }

  // Fine cross-vein polygonal lattice cells
  ctx.strokeStyle = 'rgba(54, 42, 34, 0.34)';
  ctx.lineWidth = 1.05;
  for (let x = 36; x < 486; x += 18) {
    const jitter = ((x * 19) % 11) - 5;
    ctx.beginPath();
    ctx.moveTo(x, 68);
    ctx.lineTo(x + jitter * 0.6, 126);
    ctx.lineTo(x - jitter * 0.8, 198);
    ctx.stroke();
  }

  // Secondary oblique cross-bracing
  ctx.strokeStyle = 'rgba(60, 48, 38, 0.22)';
  for (let x = 52; x < 470; x += 26) {
    ctx.beginPath();
    ctx.moveTo(x, 82);
    ctx.lineTo(x + 22, 186);
    ctx.stroke();
  }

  // Authentic dark pigmented pterostigma cell near leading wingtip
  ctx.fillStyle = stigmaHex;
  ctx.beginPath();
  ctx.roundRect(392, 70, 56, 15, 4);
  ctx.fill();

  // Nodus dark joint dot halfway along leading costa
  ctx.fillStyle = 'rgba(42, 28, 22, 0.82)';
  ctx.beginPath();
  ctx.arc(244, 77, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Crisp leading costal vein border
  ctx.strokeStyle = 'rgba(38, 28, 22, 0.85)';
  ctx.lineWidth = 3.2;
  drawOutline();
  ctx.stroke();

  return finalizeTex(canvas);
}

/**
 * Segmented glossy chitin texture for Dragonfly abdomen & thorax.
 */
export function createDragonflyBodyTexture(species = 'akiakane') {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const palettes = {
    akiakane: { base: '#c43a24', bright: '#e04f2f', dark: '#3e1810', stripe: '#2a120d' },
    ginyanma: { base: '#1e8a9c', bright: '#3ec6d4', dark: '#1a242c', stripe: '#121a20' },
    shiokara: { base: '#6ea2c4', bright: '#9dc6de', dark: '#23303d', stripe: '#1a222b' },
  };
  const pal = palettes[species] || palettes.akiakane;

  // Base longitudinal gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, pal.bright);
  grad.addColorStop(0.65, pal.base);
  grad.addColorStop(1.0, pal.dark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle dorsal metallic sheen & pale ventral underside
  const sideGrad = ctx.createLinearGradient(0, 0, w, 0);
  sideGrad.addColorStop(0.0, 'rgba(255,255,255,0.16)');
  sideGrad.addColorStop(0.25, 'rgba(0,0,0,0.0)');
  sideGrad.addColorStop(0.5, 'rgba(20,16,14,0.34)');
  sideGrad.addColorStop(0.75, 'rgba(0,0,0,0.0)');
  sideGrad.addColorStop(1.0, 'rgba(255,255,255,0.16)');
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, w, h);

  // Crisp 9 abdominal chitin segment rings
  for (let i = 1; i <= 9; i++) {
    const y = (i / 10) * h;
    ctx.fillStyle = pal.stripe;
    ctx.fillRect(0, y - 3.5, w, 5.5);
    ctx.fillStyle = 'rgba(255, 240, 220, 0.22)';
    ctx.fillRect(0, y + 2, w, 2.5);
  }

  return finalizeTex(canvas);
}

/**
 * Detailed Japanese Butterfly wing texture (forewing + hindwing with scalloped margins & tails).
 * Root edge sits at left (u = 0) so rotating around Y flaps naturally from the thorax!
 */
export function createButterflyWingTexture(species = 'ageha') {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const isSwallowtail = species === 'ageha' || species === 'kuroageha';

  // Forewing + Hindwing organic butterfly wing profile
  const traceWingPath = () => {
    ctx.beginPath();
    // Root upper join
    ctx.moveTo(14, 212);
    // Forewing sweeping leading edge
    ctx.bezierCurveTo(105, 86, 295, 28, 456, 62);
    // Rounded apex
    ctx.bezierCurveTo(498, 72, 496, 134, 462, 186);
    // Scalloped forewing outer margin dipping inward to waist
    ctx.bezierCurveTo(426, 236, 362, 266, 310, 276);
    // Hindwing outer lobe
    ctx.bezierCurveTo(372, 296, 404, 344, 368, 396);
    if (isSwallowtail) {
      // Iconic graceful swallowtail streamer tail
      ctx.bezierCurveTo(346, 424, 354, 476, 326, 492);
      ctx.bezierCurveTo(306, 500, 296, 464, 294, 434);
    } else {
      ctx.bezierCurveTo(344, 428, 304, 444, 264, 434);
    }
    // Inner hindwing margin curving smoothly back to body
    ctx.bezierCurveTo(222, 456, 132, 436, 78, 378);
    ctx.bezierCurveTo(36, 336, 16, 272, 14, 212);
    ctx.closePath();
  };

  ctx.save();
  traceWingPath();
  ctx.clip();

  if (species === 'ageha') {
    // Japanese Yellow Swallowtail (扬羽蝶 Papilio xuthus)
    const g = ctx.createRadialGradient(130, 240, 20, 240, 260, 380);
    g.addColorStop(0.0, '#fff7cc');
    g.addColorStop(0.55, '#f6df8c');
    g.addColorStop(1.0, '#e3be58');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Rich dark marginal border band
    ctx.strokeStyle = '#1b1815';
    ctx.lineWidth = 58;
    traceWingPath();
    ctx.stroke();

    // Characteristic radial tiger veins fanning from root
    ctx.strokeStyle = '#1d1916';
    const rays = [
      [14, 214, 465, 86, 11],
      [14, 218, 466, 134, 9],
      [14, 224, 434, 194, 8],
      [14, 232, 374, 254, 8],
      [14, 246, 372, 336, 8],
      [14, 256, 322, 412, 8],
      [14, 264, 228, 434, 7],
      [14, 268, 128, 400, 6],
    ];
    for (const [x0, y0, x1, y1, lw] of rays) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) * 0.48, (y0 + y1) * 0.46, x1, y1);
      ctx.stroke();
    }

    // Dark tiger crossbars in upper forewing cell
    ctx.fillStyle = '#1c1815';
    for (const [bx, by, bw, bh, rot] of [
      [140, 146, 26, 62, -0.35],
      [212, 122, 24, 68, -0.28],
      [288, 102, 22, 62, -0.22],
    ]) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(rot);
      ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
      ctx.restore();
    }

    // Cream marginal crescent lunules inside black border
    ctx.fillStyle = '#fff1b3';
    for (const [lx, ly, r] of [
      [448, 108, 12],
      [426, 160, 13],
      [392, 208, 12],
      [346, 248, 11],
      [350, 336, 12],
      [330, 386, 12],
      [252, 412, 11],
    ]) {
      ctx.beginPath();
      ctx.arc(lx, ly, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Iridescent sapphire-blue dusting along hindwing band + crimson anal eyespot!
    for (const [bx, by] of [[304, 344], [282, 382], [234, 392], [186, 388]]) {
      const bg = ctx.createRadialGradient(bx, by, 2, bx, by, 22);
      bg.addColorStop(0.0, 'rgba(72, 164, 232, 0.85)');
      bg.addColorStop(1.0, 'rgba(72, 164, 232, 0.0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx, by, 22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#d94c2c';
    ctx.beginPath();
    ctx.arc(138, 384, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1a1514';
    ctx.beginPath();
    ctx.arc(141, 386, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (species === 'kuroageha') {
    // Iridescent Peacock Blue-Black Swallowtail (琉璃凤蝶 Papilio bianor)
    const g = ctx.createLinearGradient(0, 60, 460, 440);
    g.addColorStop(0.0, '#131b24');
    g.addColorStop(0.5, '#192935');
    g.addColorStop(1.0, '#10151d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Shimmering iridescent peacock turquoise-emerald sweep across midwing
    const irid = ctx.createRadialGradient(255, 255, 18, 250, 265, 215);
    irid.addColorStop(0.0, 'rgba(42, 212, 198, 0.88)');
    irid.addColorStop(0.45, 'rgba(34, 152, 214, 0.62)');
    irid.addColorStop(0.78, 'rgba(28, 92, 168, 0.25)');
    irid.addColorStop(1.0, 'rgba(18, 26, 38, 0.0)');
    ctx.fillStyle = irid;
    ctx.fillRect(0, 0, w, h);

    // Dark velvety veins cutting cleanly across the iridescence
    ctx.strokeStyle = '#0d1117';
    ctx.lineWidth = 7;
    for (const [x1, y1] of [[460, 92], [450, 152], [406, 214], [358, 326], [312, 412], [218, 424]]) {
      ctx.beginPath();
      ctx.moveTo(18, 232);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // Jewel-like azure & magenta-violet hindwing crescents
    for (const [lx, ly, col] of [
      [346, 336, '#36d6e8'],
      [322, 384, '#44b8f2'],
      [256, 404, '#6e94f5'],
      [194, 396, '#c868a8'],
      [142, 378, '#dc5272'],
    ]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 16, 10, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Delicate Japanese Cabbage White (纹白蝶 Pieris rapae)
    const g = ctx.createRadialGradient(110, 240, 20, 250, 250, 360);
    g.addColorStop(0.0, '#fffdf4');
    g.addColorStop(0.7, '#faf6e8');
    g.addColorStop(1.0, '#ebe4cf');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Soft smoky-charcoal forewing apex smudge
    const apex = ctx.createRadialGradient(458, 86, 8, 442, 100, 118);
    apex.addColorStop(0.0, 'rgba(38, 38, 42, 0.88)');
    apex.addColorStop(0.65, 'rgba(58, 58, 62, 0.42)');
    apex.addColorStop(1.0, 'rgba(58, 58, 62, 0.0)');
    ctx.fillStyle = apex;
    ctx.fillRect(280, 0, 232, 230);

    // Classic delicate twin dark dots on forewing & faint creamy veins
    ctx.strokeStyle = 'rgba(182, 174, 152, 0.42)';
    ctx.lineWidth = 2.4;
    for (const [x1, y1] of [[440, 110], [412, 185], [338, 252], [326, 354], [218, 412]]) {
      ctx.beginPath();
      ctx.moveTo(16, 232);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(42, 40, 44, 0.82)';
    ctx.beginPath();
    ctx.arc(312, 156, 18, 0, Math.PI * 2);
    ctx.arc(286, 224, 15, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return finalizeTex(canvas);
}

/**
 * Striped fuzzy golden-amber & charcoal texture for Honeybee / Bumblebee abdomen.
 */
export function createBeeBodyTexture() {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e5a428';
  ctx.fillRect(0, 0, w, h);

  // Dark velvety bands along abdomen V-axis
  const bands = [
    [0.0, 0.14],
    [0.27, 0.42],
    [0.56, 0.72],
    [0.84, 1.0],
  ];
  ctx.fillStyle = '#1f1712';
  for (const [v0, v1] of bands) {
    ctx.fillRect(0, v0 * h, w, (v1 - v0) * h);
  }

  // Fine fuzzy hair strokes
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % w;
    const y = (i * 139) % h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 226, 130, 0.28)' : 'rgba(24, 16, 10, 0.25)';
    ctx.fillRect(x, y, 2, 7);
  }

  return finalizeTex(canvas);
}

/**
 * Glossy Seven-Spot Ladybug (七星瓢虫) carapace texture.
 */
export function createLadybugTexture() {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Rich glossy vermilion-scarlet elytra
  const grad = ctx.createRadialGradient(128, 128, 15, 128, 128, 135);
  grad.addColorStop(0.0, '#e62e1e');
  grad.addColorStop(0.75, '#c41d12');
  grad.addColorStop(1.0, '#85110a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Center wing-case suture seam
  ctx.strokeStyle = '#1a1110';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(128, 20);
  ctx.lineTo(128, 250);
  ctx.stroke();

  // Seven iconic symmetrical black spots (1 center scutellum + 3 pairs)
  ctx.fillStyle = '#141111';
  const spots = [
    [128, 56, 15],
    [76, 98, 17],
    [180, 98, 17],
    [62, 162, 15],
    [194, 162, 15],
    [94, 198, 14],
    [162, 198, 14],
  ];
  for (const [sx, sy, r] of spots) {
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeTex(canvas);
}

/**
 * Naturalistic Songbird Body Plumage Texture:
 * u wraps around body (0 & 1 = dorsal back, 0.25 & 0.75 = flanks, 0.5 = ventral belly)
 * v runs from neck/breast (0) to rump/tail base (1).
 */
export function createBirdPlumageTexture(species = 'mejiro') {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const drawFeatherStrokes = (colorA, colorB, count, yMin, yMax, uMin = 0, uMax = 1) => {
    for (let i = 0; i < count; i++) {
      const fx = ((i * 197 + 31) % 1000) / 1000;
      const fy = ((i * 353 + 17) % 1000) / 1000;
      const x = (uMin + fx * (uMax - uMin)) * w;
      const y = (yMin + fy * (yMax - yMin)) * h;
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.beginPath();
      ctx.ellipse(x, y, 5.5, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  if (species === 'kingfisher') {
    // Japanese Kingfisher (翠鸟 Alcedo atthis): cobalt-turquoise back + rich chestnut-orange chest
    // Base warm burnt-orange ventral breast/belly
    const bellyG = ctx.createLinearGradient(0, 0, 0, h);
    bellyG.addColorStop(0.0, '#d96e2c');
    bellyG.addColorStop(0.6, '#c8581f');
    bellyG.addColorStop(1.0, '#e39652');
    ctx.fillStyle = bellyG;
    ctx.fillRect(0, 0, w, h);

    // Creamy-white throat patch at top ventral center (u ≈ 0.5, v ≈ 0..0.22)
    const throat = ctx.createRadialGradient(w * 0.5, h * 0.08, 12, w * 0.5, h * 0.12, 95);
    throat.addColorStop(0.0, '#fbf6eb');
    throat.addColorStop(0.65, '#f0e2c8');
    throat.addColorStop(1.0, 'rgba(217, 110, 44, 0.0)');
    ctx.fillStyle = throat;
    ctx.fillRect(w * 0.25, 0, w * 0.5, h * 0.34);

    // Iridescent cobalt-cerulean dorsal back mantle (u ∈ [0, 0.26] & [0.74, 1.0])
    for (const [x0, x1] of [[0, w * 0.27], [w * 0.73, w]]) {
      const backG = ctx.createLinearGradient(x0, 0, x1, 0);
      if (x0 === 0) {
        backG.addColorStop(0.0, '#12a4b8');
        backG.addColorStop(0.55, '#0f6a8e');
        backG.addColorStop(1.0, 'rgba(15, 106, 142, 0.0)');
      } else {
        backG.addColorStop(0.0, 'rgba(15, 106, 142, 0.0)');
        backG.addColorStop(0.45, '#0f6a8e');
        backG.addColorStop(1.0, '#12a4b8');
      }
      ctx.fillStyle = backG;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }

    // Electric-turquoise dorsal center stripe
    ctx.fillStyle = '#24d2df';
    ctx.fillRect(0, h * 0.18, w * 0.075, h * 0.78);
    ctx.fillRect(w * 0.925, h * 0.18, w * 0.075, h * 0.78);

    drawFeatherStrokes('rgba(56, 224, 232, 0.26)', 'rgba(10, 62, 96, 0.25)', 360, 0, 1, 0, 0.24);
    drawFeatherStrokes('rgba(56, 224, 232, 0.26)', 'rgba(10, 62, 96, 0.25)', 360, 0, 1, 0.76, 1);
    drawFeatherStrokes('rgba(248, 166, 94, 0.20)', 'rgba(152, 54, 16, 0.18)', 380, 0.15, 0.95, 0.28, 0.72);
  } else if (species === 'sparrow') {
    // Japanese Tree Sparrow (树麻雀 Passer montanus)
    ctx.fillStyle = '#d8cebe';
    ctx.fillRect(0, 0, w, h);

    // Warm chestnut-brown streaked dorsal back
    for (const [x0, x1] of [[0, w * 0.30], [w * 0.70, w]]) {
      const backG = ctx.createLinearGradient(x0, 0, x1, 0);
      if (x0 === 0) {
        backG.addColorStop(0.0, '#8d5b3a');
        backG.addColorStop(0.65, '#a87d56');
        backG.addColorStop(1.0, 'rgba(168, 125, 86, 0.0)');
      } else {
        backG.addColorStop(0.0, 'rgba(168, 125, 86, 0.0)');
        backG.addColorStop(0.35, '#a87d56');
        backG.addColorStop(1.0, '#8d5b3a');
      }
      ctx.fillStyle = backG;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }

    // Charcoal-espresso dorsal feather streaks
    drawFeatherStrokes('rgba(46, 30, 20, 0.52)', 'rgba(196, 152, 108, 0.34)', 320, 0.05, 0.95, 0, 0.26);
    drawFeatherStrokes('rgba(46, 30, 20, 0.52)', 'rgba(196, 152, 108, 0.34)', 320, 0.05, 0.95, 0.74, 1);

    // Small black throat bib at front breast (u ≈ 0.5, v ≈ 0..0.16)
    const bib = ctx.createRadialGradient(w * 0.5, h * 0.06, 8, w * 0.5, h * 0.08, 56);
    bib.addColorStop(0.0, '#221b17');
    bib.addColorStop(0.7, '#2d241e');
    bib.addColorStop(1.0, 'rgba(45, 36, 30, 0.0)');
    ctx.fillStyle = bib;
    ctx.fillRect(w * 0.36, 0, w * 0.28, h * 0.22);

    drawFeatherStrokes('rgba(244, 238, 228, 0.26)', 'rgba(168, 154, 134, 0.22)', 320, 0.14, 0.95, 0.28, 0.72);
  } else {
    // Japanese White-eye (绣眼鸟 / 梅次郎 Zosterops japonicus): olive-jade back, sunny lemon throat, pearl belly
    ctx.fillStyle = '#ecebe0';
    ctx.fillRect(0, 0, w, h);

    // Sunny lemon-yellow throat & chin (u ≈ 0.5, v ≈ 0..0.28)
    const throat = ctx.createRadialGradient(w * 0.5, h * 0.08, 14, w * 0.5, h * 0.14, 118);
    throat.addColorStop(0.0, '#ebe054');
    throat.addColorStop(0.65, '#dcd04a');
    throat.addColorStop(1.0, 'rgba(220, 208, 74, 0.0)');
    ctx.fillStyle = throat;
    ctx.fillRect(w * 0.24, 0, w * 0.52, h * 0.36);

    // Fresh moss-olive dorsal plumage
    for (const [x0, x1] of [[0, w * 0.32], [w * 0.68, w]]) {
      const backG = ctx.createLinearGradient(x0, 0, x1, 0);
      if (x0 === 0) {
        backG.addColorStop(0.0, '#6b8e36');
        backG.addColorStop(0.62, '#84a348');
        backG.addColorStop(1.0, 'rgba(132, 163, 72, 0.0)');
      } else {
        backG.addColorStop(0.0, 'rgba(132, 163, 72, 0.0)');
        backG.addColorStop(0.38, '#84a348');
        backG.addColorStop(1.0, '#6b8e36');
      }
      ctx.fillStyle = backG;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }

    drawFeatherStrokes('rgba(168, 196, 86, 0.30)', 'rgba(68, 98, 34, 0.26)', 340, 0.0, 1.0, 0, 0.28);
    drawFeatherStrokes('rgba(168, 196, 86, 0.30)', 'rgba(68, 98, 34, 0.26)', 340, 0.0, 1.0, 0.72, 1);
    drawFeatherStrokes('rgba(255, 255, 248, 0.28)', 'rgba(196, 192, 178, 0.20)', 280, 0.24, 0.95, 0.32, 0.68);
  }

  return finalizeTex(canvas);
}

/**
 * Layered Flight Feather Wing Texture for Songbirds (primaries, secondaries, coverts & rachis shafts).
 */
export function createBirdWingFeatherTexture(species = 'mejiro') {
  const w = 512;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const pal =
    species === 'kingfisher'
      ? { covert: '#136e8f', primary: '#133754', edge: '#32c8dc', bar: '#22a2bd' }
      : species === 'sparrow'
        ? { covert: '#8c5a37', primary: '#442c1d', edge: '#d4b386', bar: '#f2e6d0' }
        : { covert: '#719139', primary: '#3d4f28', edge: '#a8c264', bar: '#d6e388' };

  // Draw 11 fanned overlapping flight feathers from shoulder (left) to primaries (right)
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const x = 34 + t * 412;
    const len = 148 + Math.sin(t * Math.PI * 0.82) * 86;
    const fW = 36 - t * 9;

    ctx.save();
    ctx.translate(x, 32 + t * 14);
    ctx.rotate(-0.14 - t * 0.36);

    const fg = ctx.createLinearGradient(0, 0, 0, len);
    fg.addColorStop(0.0, pal.covert);
    fg.addColorStop(0.55, pal.primary);
    fg.addColorStop(1.0, '#1e201e');
    ctx.fillStyle = fg;

    ctx.beginPath();
    ctx.moveTo(-fW * 0.5, 0);
    ctx.quadraticCurveTo(-fW * 0.58, len * 0.72, 0, len);
    ctx.quadraticCurveTo(fW * 0.58, len * 0.72, fW * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    // Pale feather margin & central shaft rachis
    ctx.strokeStyle = pal.edge;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 238, 0.35)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, len - 8);
    ctx.stroke();

    ctx.restore();
  }

  // Upper wing covert shoulder cap + distinct wing bar
  ctx.fillStyle = pal.covert;
  ctx.beginPath();
  ctx.moveTo(14, 24);
  ctx.quadraticCurveTo(220, 8, 438, 52);
  ctx.quadraticCurveTo(260, 114, 14, 94);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = pal.bar;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(30, 86);
  ctx.quadraticCurveTo(185, 96, 338, 66);
  ctx.stroke();

  return finalizeTex(canvas);
}

/**
 * Wet Glistening Amphibian Skin Texture for Japanese Tree Frog (雨蛙) & Pond Frog (殿样蛙 / 黑斑池蛙).
 * u wraps around torso (0/1 = dorsal spine, 0.5 = belly), v runs from snout (0) to rump (1).
 */
export function createFrogSkinTexture(species = 'amagaeru') {
  const w = 512;
  const h = 512;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Smooth creamy-ivory belly base
  ctx.fillStyle = '#e7ebd4';
  ctx.fillRect(0, 0, w, h);

  if (species === 'tonosama') {
    // Pond Frog (黑斑蛙 / 殿样蛙): vibrant olive-emerald back, pale dorsal midline stripe, dark leopard spots
    for (const [x0, x1] of [[0, w * 0.36], [w * 0.64, w]]) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      if (x0 === 0) {
        g.addColorStop(0.0, '#4f8532');
        g.addColorStop(0.68, '#66943c');
        g.addColorStop(1.0, 'rgba(102, 148, 60, 0.0)');
      } else {
        g.addColorStop(0.0, 'rgba(102, 148, 60, 0.0)');
        g.addColorStop(0.32, '#66943c');
        g.addColorStop(1.0, '#4f8532');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }

    // Crisp chartreuse-lime dorsal midline stripe along u=0 / u=1
    ctx.fillStyle = '#b8e06c';
    ctx.fillRect(0, h * 0.08, w * 0.032, h * 0.86);
    ctx.fillRect(w * 0.968, h * 0.08, w * 0.032, h * 0.86);

    // Subtle golden-bronze dorsolateral ridge lines
    ctx.fillStyle = 'rgba(188, 174, 96, 0.72)';
    ctx.fillRect(w * 0.15, h * 0.18, 10, h * 0.74);
    ctx.fillRect(w * 0.85 - 10, h * 0.18, 10, h * 0.74);

    // Authentic irregular dark-bronze leopard blotches on flanks & back
    const spots = [
      [0.09, 0.28, 22, 16],
      [0.11, 0.50, 26, 18],
      [0.08, 0.72, 22, 16],
      [0.24, 0.36, 20, 14],
      [0.26, 0.62, 24, 15],
      [0.22, 0.80, 18, 13],
    ];
    for (const [su, sv, rx, ry] of spots) {
      for (const uu of [su, 1 - su]) {
        ctx.fillStyle = 'rgba(182, 214, 114, 0.45)';
        ctx.beginPath();
        ctx.ellipse(uu * w, sv * h, rx + 5, ry + 5, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#243118';
        ctx.beginPath();
        ctx.ellipse(uu * w, sv * h, rx, ry, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Japanese Tree Frog (日本雨蛙 Dryophytes japonicus): luminous jade-lime emerald + dark eye mask stripe
    for (const [x0, x1] of [[0, w * 0.37], [w * 0.63, w]]) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      if (x0 === 0) {
        g.addColorStop(0.0, '#4ca835');
        g.addColorStop(0.70, '#6bc445');
        g.addColorStop(1.0, 'rgba(107, 196, 69, 0.0)');
      } else {
        g.addColorStop(0.0, 'rgba(107, 196, 69, 0.0)');
        g.addColorStop(0.30, '#6bc445');
        g.addColorStop(1.0, '#4ca835');
      }
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, x1 - x0, h);
    }

    // Authentic dark olive-bronze temporal cheek stripe running from snout through eye to shoulder
    ctx.fillStyle = 'rgba(48, 56, 32, 0.74)';
    ctx.beginPath();
    ctx.roundRect(w * 0.21, h * 0.04, 24, h * 0.42, 10);
    ctx.roundRect(w * 0.79 - 24, h * 0.04, 24, h * 0.42, 10);
    ctx.fill();

    // Faint organic jade skin mottling
    for (let i = 0; i < 240; i++) {
      const side = i % 2 === 0 ? ((i * 37) % 160) : w - ((i * 37) % 160);
      const y = (i * 89) % h;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(155, 224, 102, 0.22)' : 'rgba(38, 92, 28, 0.16)';
      ctx.beginPath();
      ctx.arc(side, y, 3 + (i % 5), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeTex(canvas);
}
