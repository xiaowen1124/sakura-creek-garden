import * as THREE from 'three';
import {
  LANDMARKS,
  WATER_Y,
  createRng,
  getCreekCenterX,
  getCreekHalfWidth,
  getCreekSignedDist,
  getTerrainHeight,
  isClearedForStructure,
  noise2D,
} from './layout.js';
import { createFernFrondTexture, createLilyPadTexture } from '../textures/botanicalTextures.js';
import { applyBotanicalShader } from '../shaders/foliageShader.js';

// Build an organic 3-blade curved grass tuft geometry (gracefully arching tapered blades, NOT flat V-wedges!)
function createGrassTuftGeometry() {
  const verts = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const cBase = new THREE.Color('#3e5529');
  const cMid = new THREE.Color('#6a873d');
  const cTip = new THREE.Color('#a4b85e');
  const tmp = new THREE.Color();

  const blades = [
    { angle: 0.0, lean: 0.14, h: 0.32, w: 0.021, ox: 0.0, oz: 0.0 },
    { angle: 2.15, lean: 0.17, h: 0.27, w: 0.018, ox: 0.024, oz: 0.015 },
    { angle: 4.35, lean: 0.15, h: 0.24, w: 0.017, ox: -0.020, oz: 0.018 },
  ];

  const segs = 4;
  let vOffset = 0;

  for (const b of blades) {
    const ca = Math.cos(b.angle);
    const sa = Math.sin(b.angle);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const halfW = b.w * (1 - t * 0.92);
      const y = b.h * (t - 0.14 * t * t * t);
      const bend = b.lean * t * t;

      // Blade faces outward along (ca, sa), width runs perpendicular (-sa, ca)
      const cx = b.ox + ca * bend;
      const cz = b.oz + sa * bend;

      tmp.copy(cBase).lerp(cMid, Math.min(1, t * 1.4)).lerp(cTip, Math.max(0, (t - 0.45) * 1.8));

      for (const side of [-1, 1]) {
        const px = cx - sa * halfW * side;
        const pz = cz + ca * halfW * side;
        verts.push(px, y, pz);
        normals.push(ca * 0.45, 0.82, sa * 0.45);
        uvs.push(side < 0 ? 0 : 1, t);
        colors.push(tmp.r, tmp.g, tmp.b);
      }
    }

    for (let s = 0; s < segs; s++) {
      const a = vOffset + s * 2;
      const bIdx = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, bIdx, c, bIdx, d, c);
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

// Build a gracefully arching Japanese fern rosette (7 curved pinnate fronds radiating from center)
function createFernRosetteGeometry() {
  const verts = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let vOffset = 0;

  const frondCount = 7;
  const segsY = 5;
  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.18;
    const len = 0.56 + (f % 3) * 0.08;
    const width = 0.28;
    const archH = 0.24 + (f % 2) * 0.06;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    for (let s = 0; s <= segsY; s++) {
      const t = s / segsY; // 0 = base, 1 = tip
      const r = t * len;
      const y = Math.sin(t * Math.PI * 0.85) * archH + 0.02;
      const cx = cy * r;
      const cz = sy * r;

      for (const side of [-1, 1]) {
        const px = cx - sy * (width * 0.5) * side;
        const pz = cz + cy * (width * 0.5) * side;
        verts.push(px, y, pz);
        normals.push(cy * 0.2, 0.96, sy * 0.2);
        uvs.push(side < 0 ? 0 : 1, 1 - t); // texture base is at bottom (v=0) or top
      }
    }
    for (let s = 0; s < segsY; s++) {
      const a = vOffset + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vOffset += (segsY + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Sculpt a multi-layered 3D blooming water lily (睡莲: 3 tiers of curved petals + golden stamen crown)
function createWaterLilyFlowerMesh(isPink = true) {
  const group = new THREE.Group();
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.bezierCurveTo(-0.042, 0.04, -0.045, 0.12, 0, 0.165);
  petalShape.bezierCurveTo(0.045, 0.12, 0.042, 0.04, 0, 0);

  const petalGeo = new THREE.ShapeGeometry(petalShape, 5);
  // Subtle concave curl along each water-lily petal
  const pos = petalGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, -(y * y) * 1.15 - (x * x) * 3.5);
  }
  petalGeo.computeVertexNormals();

  const outerMat = new THREE.MeshStandardMaterial({
    color: isPink ? '#f7cad8' : '#f9f7f2',
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: isPink ? '#ffe9f0' : '#ffffff',
    roughness: 0.38,
    side: THREE.DoubleSide,
  });

  const tiers = [
    { count: 9, tilt: 1.24, scale: 1.0, mat: outerMat, y: 0.01 },
    { count: 8, tilt: 0.88, scale: 0.86, mat: innerMat, y: 0.02 },
    { count: 6, tilt: 0.52, scale: 0.68, mat: innerMat, y: 0.025 },
  ];

  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + tier.tilt * 0.5;
      const pMesh = new THREE.Mesh(petalGeo, tier.mat);
      pMesh.rotation.order = 'YXZ';
      pMesh.rotation.y = a;
      pMesh.rotation.x = tier.tilt;
      pMesh.scale.setScalar(tier.scale);
      pMesh.position.y = tier.y;
      group.add(pMesh);
    }
  }

  // Golden stamen heart
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 10, 8),
    new THREE.MeshStandardMaterial({ color: '#efb83c', roughness: 0.5 })
  );
  core.scale.set(1, 0.72, 1);
  core.position.y = 0.038;
  group.add(core);

  return group;
}

// Build synchronized 3-blossom 3D Meadow Wildflower clump geometries (stems+leaves+pollen core & 5-petal corollas)
// Both share identical uv.y = y / maxH so applyBotanicalShader({ isGrass: true }) sways stems & petals in lockstep!
function createMeadowWildflowerGeometries() {
  const sVerts = [];
  const sNorms = [];
  const sUvs = [];
  const sCols = [];
  const sIdx = [];
  let sOff = 0;

  const pVerts = [];
  const pNorms = [];
  const pUvs = [];
  const pCols = [];
  const pIdx = [];
  let pOff = 0;

  const blossoms = [
    { h: 0.24, lx: 0.018, lz: 0.014, r: 0.064, yaw: 0.2 },
    { h: 0.19, lx: -0.052, lz: 0.032, r: 0.054, yaw: 1.45 },
    { h: 0.158, lx: 0.044, lz: -0.046, r: 0.048, yaw: 2.65 },
  ];

  const maxH = 0.25;
  const cStemBot = new THREE.Color('#3e6828');
  const cStemTop = new THREE.Color('#6ea042');
  const cPollen = new THREE.Color('#f7c634');
  const cPollenTop = new THREE.Color('#ffe46b');
  const tmpC = new THREE.Color();

  // 1. Radiating basal little green leaves near the base of the clump
  for (let lf = 0; lf < 4; lf++) {
    const a = (lf / 4) * Math.PI * 2 + 0.45;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const len = 0.068;
    const w = 0.016;
    const base = sOff;
    sVerts.push(
      0, 0.008, 0,
      ca * len * 0.52 - sa * w, 0.030, sa * len * 0.52 + ca * w,
      ca * len * 0.52 + sa * w, 0.030, sa * len * 0.52 - ca * w,
      ca * len, 0.018, sa * len
    );
    for (let k = 0; k < 4; k++) {
      sNorms.push(ca * 0.2, 0.96, sa * 0.2);
      const t = k === 0 ? 0.04 : k === 3 ? 0.10 : 0.14;
      sUvs.push(0.5, t);
      tmpC.copy(cStemBot).lerp(cStemTop, k === 0 ? 0.1 : 0.72);
      sCols.push(tmpC.r, tmpC.g, tmpC.b);
    }
    sIdx.push(base, base + 1, base + 3, base, base + 3, base + 2);
    sOff += 4;
  }

  // 2. Three arched stems + golden pollen domes + 5-petal cupped blossoms
  for (const bl of blossoms) {
    // Slender crossed-ribbon stem (2 perpendicular ribbons)
    const segs = 3;
    const stemW = 0.0046;
    for (let plane = 0; plane < 2; plane++) {
      const ang = bl.yaw + plane * Math.PI * 0.5;
      const sx = Math.cos(ang);
      const sz = Math.sin(ang);
      const base = sOff;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const cx = bl.lx * t * t;
        const cz = bl.lz * t * t;
        const cy = bl.h * t;
        const uvy = Math.min(1.0, cy / maxH);
        const hw = stemW * (1.0 - t * 0.35);
        tmpC.copy(cStemBot).lerp(cStemTop, t);
        for (const side of [-1, 1]) {
          sVerts.push(cx + sx * hw * side, cy, cz + sz * hw * side);
          sNorms.push(-sz, 0.45, sx);
          sUvs.push(side < 0 ? 0 : 1, uvy);
          sCols.push(tmpC.r, tmpC.g, tmpC.b);
        }
      }
      for (let i = 0; i < segs; i++) {
        const a = base + i * 2;
        sIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      sOff += (segs + 1) * 2;
    }

    // Blossom head center & slight outward tilt along stem lean
    const hx = bl.lx;
    const hy = bl.h;
    const hz = bl.lz;
    const headUvY = Math.min(1.0, hy / maxH);
    const tiltX = bl.lz * 2.4;
    const tiltZ = -bl.lx * 2.4;

    // Sunny golden pollen center (6-sided mini dome in stemGeo so it stays bright yellow!)
    const coreR = bl.r * 0.27;
    const coreH = bl.r * 0.16;
    const coreApex = sOff;
    sVerts.push(hx, hy + coreH + 0.004, hz);
    sNorms.push(0, 1, 0);
    sUvs.push(0.5, headUvY);
    sCols.push(cPollenTop.r, cPollenTop.g, cPollenTop.b);
    sOff++;

    const ringStart = sOff;
    const coreSides = 6;
    for (let k = 0; k < coreSides; k++) {
      const a = (k / coreSides) * Math.PI * 2;
      const rx = Math.cos(a) * coreR;
      const rz = Math.sin(a) * coreR;
      const ry = -rx * tiltZ + rz * tiltX;
      sVerts.push(hx + rx, hy + 0.003 + ry, hz + rz);
      sNorms.push(Math.cos(a) * 0.45, 0.89, Math.sin(a) * 0.45);
      sUvs.push(0.5, headUvY);
      sCols.push(cPollen.r, cPollen.g, cPollen.b);
      sOff++;
    }
    for (let k = 0; k < coreSides; k++) {
      sIdx.push(coreApex, ringStart + k, ringStart + ((k + 1) % coreSides));
    }

    // Five sculpted cupped petals radiating around pollen core (in petalGeo for per-instance flower colors!)
    const petalCount = 5;
    for (let p = 0; p < petalCount; p++) {
      const pa = bl.yaw + (p / petalCount) * Math.PI * 2;
      const ca = Math.cos(pa);
      const sa = Math.sin(pa);
      const rIn = bl.r * 0.18;
      const rMid = bl.r * 0.64;
      const rOut = bl.r;
      const halfW = bl.r * 0.34;
      const cupLift = bl.r * 0.26;
      const base = pOff;

      const addPetalVert = (rad, lat, lift, shade) => {
        const lx = ca * rad - sa * lat;
        const lz = sa * rad + ca * lat;
        const ly = lift - lx * tiltZ + lz * tiltX;
        pVerts.push(hx + lx, hy + ly, hz + lz);
        pNorms.push(ca * 0.22, 0.96, sa * 0.22);
        pUvs.push(0.5, headUvY);
        pCols.push(shade, shade, shade);
      };

      addPetalVert(rIn, 0, 0.0, 0.88);
      addPetalVert(rMid, -halfW, cupLift * 0.72, 0.97);
      addPetalVert(rMid, halfW, cupLift * 0.72, 0.97);
      addPetalVert(rOut, 0, cupLift, 1.0);

      pIdx.push(base, base + 1, base + 3, base, base + 3, base + 2);
      pOff += 4;
    }
  }

  const stemGeo = new THREE.BufferGeometry();
  stemGeo.setAttribute('position', new THREE.Float32BufferAttribute(sVerts, 3));
  stemGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNorms, 3));
  stemGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUvs, 2));
  stemGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCols, 3));
  stemGeo.setIndex(sIdx);

  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.Float32BufferAttribute(pVerts, 3));
  petalGeo.setAttribute('normal', new THREE.Float32BufferAttribute(pNorms, 3));
  petalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pUvs, 2));
  petalGeo.setAttribute('color', new THREE.Float32BufferAttribute(pCols, 3));
  petalGeo.setIndex(pIdx);

  return { stemGeo, petalGeo };
}

export function buildGroundFlora(foliageUniforms) {
  const root = new THREE.Group();
  root.name = 'GroundFlora';
  const rng = createRng(3030);

  // =========================================================================
  // 1. LUSH INSTANCED CURVED GRASS TUFTS (3,800 organic tufts with wind waves!)
  // =========================================================================
  const grassGeo = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.82,
  });
  applyBotanicalShader(grassMat, foliageUniforms, {
    swayAmp: 0.075,
    flutterAmp: 0.022,
    swayFreq: 1.85,
    sssMult: 0.75,
    isGrass: true,
    alphaBoost: 0.0,
    keySuffix: 'grass_blades',
  });

  const grassPositions = [];
  const maxAttempts = 20000;
  const targetCount = 4600;

  for (let i = 0; i < maxAttempts && grassPositions.length < targetCount; i++) {
    const x = -42 + rng() * 80;
    const z = -28 + rng() * 48;
    const creekDist = getCreekSignedDist(x, z);
    if (creekDist < 0.25) continue;
    if (isClearedForStructure(x, z, 0.35)) continue;

    // Higher natural density along scenic creek banks, around trees & sunlit meadows
    const nearBankBonus = creekDist < 2.6 ? 0.88 : Math.abs(x) < 18 ? 0.48 : 0.28;
    if (rng() > nearBankBonus) continue;

    const y = getTerrainHeight(x, z);
    if (y < WATER_Y + 0.12) continue;

    grassPositions.push({
      x,
      y,
      z,
      scale: 0.74 + rng() * 0.98 + (creekDist < 1.8 ? 0.25 : 0),
      rotY: rng() * Math.PI * 2,
      tint: 0.84 + rng() * 0.30,
    });
  }

  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassPositions.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  grassPositions.forEach((gp, idx) => {
    dummy.position.set(gp.x, gp.y - 0.02, gp.z);
    dummy.rotation.set((rng() - 0.5) * 0.14, gp.rotY, (rng() - 0.5) * 0.14);
    dummy.scale.set(gp.scale, gp.scale * (0.85 + rng() * 0.35), gp.scale);
    dummy.updateMatrix();
    grassInst.setMatrixAt(idx, dummy.matrix);
    col.setRGB(gp.tint * (0.94 + rng() * 0.1), gp.tint, gp.tint * (0.86 + rng() * 0.1));
    grassInst.setColorAt(idx, col);
  });
  grassInst.instanceMatrix.needsUpdate = true;
  grassInst.instanceColor.needsUpdate = true;
  grassInst.receiveShadow = true;
  root.add(grassInst);

  // =========================================================================
  // 1B. DELICATE 3D MEADOW WILDFLOWERS (草坪小花朵 — Daisies, Buttercups, Sakura Clover & Forget-Me-Nots!)
  // =========================================================================
  const { stemGeo: flowerStemGeo, petalGeo: flowerPetalGeo } = createMeadowWildflowerGeometries();
  const flowerStemMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  const flowerPetalMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.44,
    emissive: new THREE.Color('#fff8eb'),
    emissiveIntensity: 0.16,
  });

  const flowerWindOpts = {
    swayAmp: 0.068,
    flutterAmp: 0.022,
    swayFreq: 1.92,
    sssMult: 0.95,
    isGrass: true,
    alphaBoost: 0.0,
  };
  applyBotanicalShader(flowerStemMat, foliageUniforms, { ...flowerWindOpts, keySuffix: 'wildflower_stems' });
  applyBotanicalShader(flowerPetalMat, foliageUniforms, { ...flowerWindOpts, keySuffix: 'wildflower_petals' });

  const flowerPalette = [
    new THREE.Color('#fffdf5'), // White daisy
    new THREE.Color('#fffdf5'),
    new THREE.Color('#fff7e2'), // Warm cream daisy
    new THREE.Color('#ffe262'), // Sunny buttercup
    new THREE.Color('#ffd84d'),
    new THREE.Color('#ffbfd4'), // Soft sakura clover pink
    new THREE.Color('#f9a8c4'),
    new THREE.Color('#b6d2ff'), // Forget-me-not sky blue
    new THREE.Color('#d6c0f8'), // Pale meadow lavender
  ];

  const flowerSpots = [];

  // Curated meadow drifts framing signature lawns (picnic meadow, kite hill, running lawn, pet lawn & relocated sakura yard!)
  const focalMeadows = [
    { cx: LANDMARKS.bearLawn.x, cz: LANDMARKS.bearLawn.z, rMin: 1.85, rMax: 5.4, count: 85 },
    { cx: 14.8, cz: 9.6, rMin: 0.9, rMax: 5.2, count: 72 },          // Kite-flying sunlit meadow
    { cx: -10.5, cz: 11.4, rMin: 0.5, rMax: 5.8, count: 95 },        // Southwest running meadow
    { cx: LANDMARKS.petLawn.x, cz: LANDMARKS.petLawn.z, rMin: 2.65, rMax: 5.8, count: 75 }, // Puppy & kitten lawn border
    { cx: -34.4, cz: -10.8, rMin: 1.1, rMax: 5.6, count: 78 },       // Relocated sakura open yard by new house
    { cx: -5.4, cz: 5.2, rMin: 0.8, rMax: 4.5, count: 55 },          // Foreground left creek bank meadow
  ];

  for (const fm of focalMeadows) {
    let placed = 0;
    for (let tries = 0; tries < fm.count * 6 && placed < fm.count; tries++) {
      const a = rng() * Math.PI * 2;
      const r = fm.rMin + Math.sqrt(rng()) * (fm.rMax - fm.rMin);
      const x = fm.cx + Math.cos(a) * r;
      const z = fm.cz + Math.sin(a) * r;
      if (getCreekSignedDist(x, z) < 0.55) continue;
      if (isClearedForStructure(x, z, 0.35)) continue;
      const y = getTerrainHeight(x, z);
      if (y < WATER_Y + 0.16) continue;
      flowerSpots.push({
        x,
        y,
        z,
        scale: 0.82 + rng() * 0.62,
        rotY: rng() * Math.PI * 2,
        colorIdx: Math.floor(rng() * flowerPalette.length),
      });
      placed++;
    }
  }

  // Organic wide-world meadow flower patches scattered naturally across all lawns
  const wideFlowerTarget = flowerSpots.length + 920;
  for (let i = 0; i < 12000 && flowerSpots.length < wideFlowerTarget; i++) {
    const x = -40 + rng() * 76;
    const z = -25 + rng() * 44;
    const creekDist = getCreekSignedDist(x, z);
    if (creekDist < 0.6) continue;
    if (isClearedForStructure(x, z, 0.38)) continue;

    // Smooth noise patchiness so blossoms form authentic loose meadow drifts instead of uniform static
    const patch = noise2D(x * 0.24 + 7.3, z * 0.24 - 4.1);
    if (patch < 0.44 || rng() > (patch - 0.36) * 1.45) continue;

    const y = getTerrainHeight(x, z);
    if (y < WATER_Y + 0.16) continue;

    // Slightly harmonize petal hue within each meadow patch!
    const patchColorSeed = Math.floor(noise2D(x * 0.18 - 2.1, z * 0.18 + 5.7) * flowerPalette.length);
    const colorIdx = rng() < 0.55
      ? patchColorSeed % flowerPalette.length
      : Math.floor(rng() * flowerPalette.length);

    flowerSpots.push({
      x,
      y,
      z,
      scale: 0.76 + rng() * 0.66,
      rotY: rng() * Math.PI * 2,
      colorIdx,
    });
  }

  const flowerStemInst = new THREE.InstancedMesh(flowerStemGeo, flowerStemMat, flowerSpots.length);
  const flowerPetalInst = new THREE.InstancedMesh(flowerPetalGeo, flowerPetalMat, flowerSpots.length);
  flowerSpots.forEach((fl, idx) => {
    dummy.position.set(fl.x, fl.y - 0.015, fl.z);
    dummy.rotation.set((rng() - 0.5) * 0.12, fl.rotY, (rng() - 0.5) * 0.12);
    dummy.scale.set(fl.scale, fl.scale * (0.90 + rng() * 0.28), fl.scale);
    dummy.updateMatrix();
    flowerStemInst.setMatrixAt(idx, dummy.matrix);
    flowerPetalInst.setMatrixAt(idx, dummy.matrix);

    const baseCol = flowerPalette[fl.colorIdx];
    const bright = 0.98 + rng() * 0.14;
    col.copy(baseCol).multiplyScalar(bright);
    flowerPetalInst.setColorAt(idx, col);
  });
  flowerStemInst.instanceMatrix.needsUpdate = true;
  flowerPetalInst.instanceMatrix.needsUpdate = true;
  flowerPetalInst.instanceColor.needsUpdate = true;
  flowerStemInst.receiveShadow = true;
  flowerPetalInst.receiveShadow = true;
  root.add(flowerStemInst, flowerPetalInst);

  // =========================================================================
  // 2. FEATHERED JAPANESE FERN ROSETTES (蕨草丛 near damp stones & creek banks)
  // =========================================================================
  const fernTex = createFernFrondTexture();
  const fernGeo = createFernRosetteGeometry();
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernTex,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.76,
  });
  applyBotanicalShader(fernMat, foliageUniforms, {
    swayAmp: 0.042,
    flutterAmp: 0.016,
    swayFreq: 1.45,
    sssMult: 0.92,
    isGrass: true,
    alphaBoost: 0.15,
    keySuffix: 'fern_frond',
  });

  const fernSpots = [];
  for (let i = 0; i < 650 && fernSpots.length < 78; i++) {
    const z = -15 + rng() * 23;
    const side = rng() > 0.5 ? 1 : -1;
    const cx = getCreekCenterX(z);
    const hw = getCreekHalfWidth(z);
    const x = cx + side * (hw + 0.35 + rng() * 2.8);
    if (isClearedForStructure(x, z, 0.35)) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_Y + 0.15) continue;
    fernSpots.push({ x, y, z, scale: 0.72 + rng() * 0.65 });
  }

  const fernInst = new THREE.InstancedMesh(fernGeo, fernMat, fernSpots.length);
  fernSpots.forEach((fp, idx) => {
    dummy.position.set(fp.x, fp.y - 0.02, fp.z);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.setScalar(fp.scale);
    dummy.updateMatrix();
    fernInst.setMatrixAt(idx, dummy.matrix);
    const s = 0.85 + rng() * 0.28;
    col.setRGB(s * 0.92, s, s * 0.90);
    fernInst.setColorAt(idx, col);
  });
  fernInst.instanceMatrix.needsUpdate = true;
  fernInst.instanceColor.needsUpdate = true;
  fernInst.castShadow = true;
  fernInst.receiveShadow = true;
  root.add(fernInst);

  // =========================================================================
  // 3. FLOATING NOTCHED LILY PADS & SCULPTED 3D BLOOMING WATER LILIES (睡莲)
  // =========================================================================
  const lilyPadTex = createLilyPadTexture();
  const padGeo = new THREE.PlaneGeometry(0.58, 0.58);
  padGeo.rotateX(-Math.PI * 0.5);
  const padMat = new THREE.MeshStandardMaterial({
    map: lilyPadTex,
    alphaTest: 0.35,
    roughness: 0.42,
    metalness: 0.04,
  });

  // Curated natural eddy clusters upstream & downstream of the bridge (visible in 溪桥, 观鱼, 樱下!)
  const padClusters = [
    { z: -2.4, side: -0.45, count: 6 },
    { z: -4.2, side: 0.38, count: 6 },
    { z: -6.8, side: -0.32, count: 5 },
    { z: -9.8, side: 0.35, count: 4 },
    { z: 3.1, side: 0.42, count: 6 },
    { z: 5.4, side: -0.36, count: 5 },
    { z: 7.8, side: 0.25, count: 4 },
  ];

  const lilyPadEntries = [];
  const floatingItems = [];
  const lilyPadAnchors = [];
  for (let clIdx = 0; clIdx < padClusters.length; clIdx++) {
    const cl = padClusters[clIdx];
    for (let k = 0; k < cl.count; k++) {
      const z = cl.z + (rng() - 0.5) * 1.85;
      const cx = getCreekCenterX(z);
      const hw = getCreekHalfWidth(z);
      const x = cx + cl.side * hw * 0.65 + (rng() - 0.5) * 0.95;
      // Ensure lily pad stays cleanly inside water channel
      if (Math.abs(x - cx) > hw - 0.45) continue;

      const pad = new THREE.Mesh(padGeo, padMat);
      const sc = 0.68 + rng() * 0.62;
      pad.scale.setScalar(sc);
      pad.rotation.y = rng() * Math.PI * 2;
      pad.position.set(x, WATER_Y + 0.015, z);
      pad.receiveShadow = true;
      root.add(pad);

      let flower = null;
      let flowerBaseScale = 1.0;
      if (k === 0 || (k === 2 && rng() > 0.45)) {
        flower = createWaterLilyFlowerMesh(rng() > 0.32);
        flowerBaseScale = 0.82 + rng() * 0.35;
        flower.scale.setScalar(flowerBaseScale);
        flower.position.set(x + (rng() - 0.5) * 0.08, WATER_Y + 0.022, z + (rng() - 0.5) * 0.08);
        flower.rotation.y = rng() * Math.PI * 2;
        root.add(flower);
      }

      const phase = rng() * Math.PI * 2;
      lilyPadEntries.push({ pad, baseScale: sc, flower, flowerBaseScale });
      floatingItems.push({
        pad,
        flower,
        baseX: x,
        baseZ: z,
        phase,
      });
      lilyPadAnchors.push({
        pad,
        flower,
        x,
        z,
        radius: 0.27 * sc,
        phase,
        clusterIdx: clIdx,
      });
    }
  }

  const autumnFlowerTint = new THREE.Color('#f2dfc4');
  const springFlowerTint = new THREE.Color('#ffffff');

  function applySeasonState(grassTint, fernTint, lilyScale, bloomVisible, snowAmount) {
    grassMat.color.copy(grassTint);
    fernMat.color.copy(fernTint);
    flowerStemMat.color.copy(grassTint);

    // In winter snow, grass & ferns sit slightly shorter beneath snowpack; meadow wildflowers tuck cleanly under snow!
    const winterDuck = 1.0 - snowAmount * 0.32;
    grassInst.scale.y = winterDuck;
    fernInst.scale.y = 1.0 - snowAmount * 0.38;

    const showWildflowers = snowAmount < 0.32;
    flowerStemInst.visible = showWildflowers;
    flowerPetalInst.visible = showWildflowers;
    if (showWildflowers) {
      const seasonH = (bloomVisible ? 1.0 : 0.72) * Math.max(0.05, 1.0 - snowAmount * 2.5);
      flowerStemInst.scale.y = seasonH;
      flowerPetalInst.scale.y = seasonH;
      flowerPetalMat.color.copy(bloomVisible ? springFlowerTint : autumnFlowerTint);
    }

    const showPads = lilyScale > 0.08;
    for (const item of lilyPadEntries) {
      item.pad.visible = showPads;
      if (showPads) item.pad.scale.setScalar(item.baseScale * lilyScale);
      if (item.flower) {
        item.flower.visible = showPads && bloomVisible;
        if (item.flower.visible) {
          item.flower.scale.setScalar(item.flowerBaseScale * (0.85 + lilyScale * 0.15));
        }
      }
    }
  }

  function update(elapsed) {
    for (const item of floatingItems) {
      const bob = Math.sin(elapsed * 1.45 + item.phase) * 0.008;
      const tiltX = Math.sin(elapsed * 1.15 + item.phase) * 0.04;
      const tiltZ = Math.cos(elapsed * 1.3 + item.phase) * 0.04;
      item.pad.position.y = WATER_Y + 0.015 + bob;
      item.pad.rotation.x = tiltX;
      item.pad.rotation.z = tiltZ;
      if (item.flower) {
        item.flower.position.y = WATER_Y + 0.022 + bob;
        item.flower.rotation.x = tiltX * 0.8;
        item.flower.rotation.z = tiltZ * 0.8;
      }
    }
  }

  return { group: root, grassInst, flowerStemInst, flowerPetalInst, update, applySeasonState, lilyPadAnchors };
}
