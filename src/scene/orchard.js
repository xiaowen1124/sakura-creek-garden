import * as THREE from 'three';
import { createRng, getTerrainHeight } from './layout.js';
import { createCherryBarkTextures } from '../textures/materialTextures.js';
import { applyBotanicalShader } from '../shaders/foliageShader.js';
import { applySnowCapShader } from './weather.js';
import { batchStaticMeshes } from './perfUtils.js';

// Procedural botanical orchard foliage & blossom sprig texture generator
function createOrchardLeafTexture({ leafA, leafB, blossomColor = null, blossomRatio = 0, seed = 101 }) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = createRng(seed);
  ctx.clearRect(0, 0, size, size);

  // Subtle branching twig veins inside sprig cluster
  ctx.strokeStyle = 'rgba(72, 48, 32, 0.65)';
  ctx.lineWidth = 4;
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + rng() * 0.5;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    ctx.lineTo(size * 0.5 + Math.cos(a) * 165, size * 0.5 + Math.sin(a) * 165);
    ctx.stroke();
  }

  // Paint ~130 crisp pointed orchard leaves radiating organically
  const leafCount = blossomRatio > 0.72 ? 55 : 135;
  for (let i = 0; i < leafCount; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.62) * 192;
    const x = size * 0.5 + Math.cos(a) * rad;
    const y = size * 0.5 + Math.sin(a) * rad;
    const lw = 16 + rng() * 14;
    const lh = 34 + rng() * 22;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + (rng() - 0.5) * 1.1);
    ctx.fillStyle = rng() > 0.45 ? leafA : leafB;
    ctx.beginPath();
    ctx.moveTo(0, -lh * 0.5);
    ctx.quadraticCurveTo(lw, 0, 0, lh * 0.5);
    ctx.quadraticCurveTo(-lw, 0, 0, -lh * 0.5);
    ctx.closePath();
    ctx.fill();

    // Central leaf midrib
    ctx.strokeStyle = 'rgba(255, 255, 235, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -lh * 0.42);
    ctx.lineTo(0, lh * 0.42);
    ctx.stroke();
    ctx.restore();
  }

  // Paint delicate 5-petal Spring fruit-tree blossoms (Peach pink / Apple & Citrus white!)
  if (blossomColor && blossomRatio > 0) {
    const bCount = Math.round(95 * blossomRatio);
    for (let i = 0; i < bCount; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.58) * 196;
      const x = size * 0.5 + Math.cos(a) * rad;
      const y = size * 0.5 + Math.sin(a) * rad;
      const pr = 9 + rng() * 8;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rng() * Math.PI * 2);
      ctx.fillStyle = blossomColor;
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(pa) * pr * 0.72, Math.sin(pa) * pr * 0.72, pr * 0.58, pr * 0.42, pa, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#e8c454';
      ctx.beginPath();
      ctx.arc(0, 0, pr * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Volumetric outward-normal orchard foliage puff (matching main garden's lush botanical craft!)
function createOrchardClusterGeo(radius = 0.72) {
  const planes = [
    { rx: 0.22, ry: 0, rz: 0.08 },
    { rx: -0.20, ry: Math.PI / 3, rz: -0.12 },
    { rx: 0.16, ry: (Math.PI * 2) / 3, rz: 0.14 },
    { rx: 1.05, ry: Math.PI / 6, rz: 0.10 },
  ];
  const verts = [];
  const uvs = [];
  const indices = [];
  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  let vOff = 0;

  for (const pl of planes) {
    const g = new THREE.PlaneGeometry(radius * 2, radius * 2, 2, 2);
    e.set(pl.rx, pl.ry, pl.rz);
    m.makeRotationFromEuler(e);
    g.applyMatrix4(m);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      verts.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    const idx = g.index.array;
    for (let k = 0; k < idx.length; k++) indices.push(idx[k] + vOff);
    vOff += pos.count;
    g.dispose();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  // Smooth outward spherical canopy normals for painterly sun-wrapping
  const normals = new Float32Array(verts.length);
  for (let i = 0; i < verts.length; i += 3) {
    v.set(verts[i], verts[i + 1] + radius * 0.35, verts[i + 2]).normalize();
    normals[i] = v.x;
    normals[i + 1] = v.y;
    normals[i + 2] = v.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geo;
}

// Build sculpted natural orchard tree trunk & spreading boughs + return canopy/fruit attachment anchors
function buildOrchardTreeSkeleton(spec, barkMat, rng) {
  const { x, z, scale = 1.0 } = spec;
  const baseY = getTerrainHeight(x, z);
  const treeGroup = new THREE.Group();
  treeGroup.position.set(x, baseY, z);

  const trunkH = 1.85 * scale;
  const leanX = (rng() - 0.5) * 0.35;
  const leanZ = (rng() - 0.5) * 0.35;

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(leanX * 0.4, trunkH * 0.5, leanZ * 0.4),
    new THREE.Vector3(leanX, trunkH, leanZ),
  ]);
  const trunkMesh = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 8, 0.19 * scale, 8, false), barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  treeGroup.add(trunkMesh);

  const canopyCenters = [];
  const fruitAnchors = [];
  const boughCount = 5;

  for (let b = 0; b < boughCount; b++) {
    const a = (b / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.42;
    const bLen = (1.55 + rng() * 0.72) * scale;
    const bRise = (1.15 + rng() * 0.65) * scale;
    const startP = trunkCurve.getPointAt(0.75 + rng() * 0.22);
    const midP = new THREE.Vector3(
      startP.x + Math.cos(a) * bLen * 0.52,
      startP.y + bRise * 0.62,
      startP.z + Math.sin(a) * bLen * 0.52
    );
    const endP = new THREE.Vector3(
      startP.x + Math.cos(a) * bLen,
      startP.y + bRise,
      startP.z + Math.sin(a) * bLen
    );

    const bCurve = new THREE.CatmullRomCurve3([startP, midP, endP]);
    const bMesh = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 7, 0.082 * scale, 6, false), barkMat);
    bMesh.castShadow = true;
    treeGroup.add(bMesh);

    // Record canopy puff centers around bough mid & tip
    for (const t of [0.58, 0.96]) {
      const cp = bCurve.getPointAt(t);
      canopyCenters.push({
        pos: new THREE.Vector3(x + cp.x, baseY + cp.y + 0.12 * scale, z + cp.z),
        size: (0.85 + rng() * 0.38) * scale,
      });
    }

    // Record hanging fruit positions nestled cleanly among outer bough undersides
    for (let f = 0; f < 4; f++) {
      const ft = 0.45 + rng() * 0.55;
      const fp = bCurve.getPointAt(ft);
      const fa = a + (rng() - 0.5) * 1.4;
      const fr = (0.28 + rng() * 0.52) * scale;
      fruitAnchors.push(
        new THREE.Vector3(
          x + fp.x + Math.cos(fa) * fr,
          baseY + fp.y + (rng() - 0.42) * 0.48 * scale,
          z + fp.z + Math.sin(fa) * fr
        )
      );
    }
  }

  // Crown dome fill
  canopyCenters.push({
    pos: new THREE.Vector3(x + leanX, baseY + trunkH + 1.45 * scale, z + leanZ),
    size: 1.05 * scale,
  });

  return { treeGroup, canopyCenters, fruitAnchors };
}

export function buildSeasonalOrchard(foliageUniforms, envUniforms) {
  const root = new THREE.Group();
  root.name = 'SeasonalFruitOrchard';
  const rng = createRng(6721);

  const barkTex = createCherryBarkTextures();
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.map,
    bumpMap: barkTex.bumpMap,
    bumpScale: 0.04,
    color: '#6b5344',
    roughness: 0.90,
  });
  if (envUniforms) {
    applySnowCapShader(barkMat, envUniforms, { minY: 0.5, threshold: 0.52, strength: 0.90, keySuffix: 'orchardBark' });
  }

  // 14 Diverse Fruit Trees arranged in natural sunlit rows behind the Enterable House (-25.8, -12.6)!
  const orchardSpecs = [
    // Front orchard row immediately visible through the house's rear kitchen & bedroom windows!
    { type: 'peach', x: -30.5, z: -19.2, scale: 0.98 },
    { type: 'apple', x: -26.2, z: -19.6, scale: 1.06 },
    { type: 'persimmon', x: -21.8, z: -19.4, scale: 1.00 },
    { type: 'citrus', x: -34.2, z: -17.4, scale: 0.86 },
    { type: 'citrus', x: -17.6, z: -20.5, scale: 0.88 },
    // Second hillside row
    { type: 'apple', x: -33.2, z: -23.4, scale: 1.10 },
    { type: 'peach', x: -28.6, z: -24.2, scale: 1.04 },
    { type: 'apple', x: -24.0, z: -24.0, scale: 1.08 },
    { type: 'persimmon', x: -19.8, z: -24.4, scale: 1.05 },
    { type: 'citrus', x: -36.5, z: -21.8, scale: 0.84 },
    // Third rear hillside orchard crest
    { type: 'peach', x: -31.8, z: -28.2, scale: 1.08 },
    { type: 'persimmon', x: -26.8, z: -28.6, scale: 1.12 },
    { type: 'apple', x: -22.2, z: -28.4, scale: 1.06 },
    { type: 'peach', x: -17.2, z: -26.5, scale: 0.98 },
  ];

  // Collect foliage clusters & fruit anchors grouped by fruit species
  const byType = {
    peach: { clusters: [], fruits: [] },
    apple: { clusters: [], fruits: [] },
    persimmon: { clusters: [], fruits: [] },
    citrus: { clusters: [], fruits: [] },
  };

  for (const spec of orchardSpecs) {
    const data = buildOrchardTreeSkeleton(spec, barkMat, rng);
    root.add(data.treeGroup);
    byType[spec.type].clusters.push(...data.canopyCenters);
    byType[spec.type].fruits.push(...data.fruitAnchors);
  }

  // Seasonal texture cache per species
  const texDefs = {
    peach: {
      spring: () => createOrchardLeafTexture({ leafA: '#78aa4e', leafB: '#90bf62', blossomColor: '#f9a8c4', blossomRatio: 0.95, seed: 201 }),
      summer: () => createOrchardLeafTexture({ leafA: '#467d34', leafB: '#629c46', seed: 202 }),
      autumn: () => createOrchardLeafTexture({ leafA: '#c98838', leafB: '#d9a44c', seed: 203 }),
    },
    apple: {
      spring: () => createOrchardLeafTexture({ leafA: '#6c9c46', leafB: '#85b35a', blossomColor: '#fff6f8', blossomRatio: 0.92, seed: 211 }),
      summer: () => createOrchardLeafTexture({ leafA: '#3e7430', leafB: '#568c40', seed: 212 }),
      autumn: () => createOrchardLeafTexture({ leafA: '#b88c34', leafB: '#7a8a38', seed: 213 }),
    },
    persimmon: {
      spring: () => createOrchardLeafTexture({ leafA: '#6ea444', leafB: '#8ec05a', seed: 221 }),
      summer: () => createOrchardLeafTexture({ leafA: '#3c6e2c', leafB: '#52863b', seed: 222 }),
      autumn: () => createOrchardLeafTexture({ leafA: '#c84b26', leafB: '#df782e', seed: 223 }),
    },
    citrus: {
      spring: () => createOrchardLeafTexture({ leafA: '#2f682e', leafB: '#44823c', blossomColor: '#fffdf5', blossomRatio: 0.42, seed: 231 }),
      summer: () => createOrchardLeafTexture({ leafA: '#2a5f2a', leafB: '#3e7838', seed: 232 }),
      autumn: () => createOrchardLeafTexture({ leafA: '#2b612a', leafB: '#3f7636', seed: 233 }),
      winter: () => createOrchardLeafTexture({ leafA: '#2c5b2e', leafB: '#3b6c3c', seed: 234 }),
    },
  };

  const texCache = {};
  const getTex = (type, season) => {
    const key = `${type}_${season}`;
    if (!texCache[key] && texDefs[type][season]) {
      texCache[key] = texDefs[type][season]();
    }
    return texCache[key];
  };

  const clusterGeo = createOrchardClusterGeo(0.76);
  const fruitGeo = new THREE.SphereGeometry(0.082, 10, 8);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  const speciesMeshes = {};
  for (const type of ['peach', 'apple', 'persimmon', 'citrus']) {
    // Canopy InstancedMesh with wind sway & backlit SSS
    const mat = new THREE.MeshStandardMaterial({
      map: getTex(type, 'spring'),
      alphaTest: 0.34,
      side: THREE.DoubleSide,
      roughness: 0.68,
    });
    applyBotanicalShader(mat, foliageUniforms, {
      swayAmp: 0.075,
      flutterAmp: 0.032,
      swayFreq: 1.15,
      sssMult: 1.15,
      alphaBoost: 0.16,
      keySuffix: `orchard_${type}`,
    });
    if (type === 'citrus' && envUniforms) {
      applySnowCapShader(mat, envUniforms, { minY: 0.5, threshold: 0.45, strength: 0.82, keySuffix: 'orchardCitrusSnow' });
    }

    const clusters = byType[type].clusters;
    const canopyInst = new THREE.InstancedMesh(clusterGeo, mat, clusters.length);
    clusters.forEach((pt, idx) => {
      dummy.position.copy(pt.pos);
      dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
      dummy.scale.set(pt.size, pt.size * 0.88, pt.size);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(idx, dummy.matrix);
      const s = 0.88 + rng() * 0.20;
      col.setRGB(s, s, s);
      canopyInst.setColorAt(idx, col);
    });
    canopyInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceColor.needsUpdate = true;
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;
    root.add(canopyInst);

    // 3D Sculpted Fruits InstancedMesh (fast StandardMaterial — glossy without full clearcoat physical shader!)
    const fruitMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: type === 'peach' ? 0.56 : 0.22,
      metalness: 0.05,
    });
    const fruits = byType[type].fruits;
    const fruitInst = new THREE.InstancedMesh(fruitGeo, fruitMat, fruits.length);
    fruits.forEach((fp, idx) => {
      dummy.position.copy(fp);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sx = type === 'persimmon' ? 1.18 : 1.0;
      const sy = type === 'persimmon' ? 0.82 : 1.02;
      const sc = 0.85 + rng() * 0.35;
      dummy.scale.set(sx * sc, sy * sc, sx * sc);
      dummy.updateMatrix();
      fruitInst.setMatrixAt(idx, dummy.matrix);
    });
    fruitInst.instanceMatrix.needsUpdate = true;
    fruitInst.castShadow = false;
    root.add(fruitInst);

    speciesMeshes[type] = { mat, canopyInst, fruitMat, fruitInst, fruits };
  }

  // Charming Orchard Props: Wooden A-frame Picking Ladder & Two Harvest Baskets under the hero Apple tree!
  const woodMat = new THREE.MeshStandardMaterial({ color: '#8f6b47', roughness: 0.85 });
  const basketMat = new THREE.MeshStandardMaterial({ color: '#bd965e', roughness: 0.88 });
  if (envUniforms) {
    applySnowCapShader(woodMat, envUniforms, { minY: 0.3, threshold: 0.5, strength: 0.85, keySuffix: 'orchardLadder' });
  }
  const ladder = new THREE.Group();
  const ladX = -25.1;
  const ladZ = -18.7;
  ladder.position.set(ladX, getTerrainHeight(ladX, ladZ), ladZ);
  ladder.rotation.y = 0.35;
  for (const side of [-1, 1]) {
    for (const sx of [-0.24, 0.24]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 2.05, 0.065), woodMat);
      rail.position.set(sx, 0.98, side * 0.36);
      rail.rotation.x = -side * 0.34;
      rail.castShadow = true;
      ladder.add(rail);
    }
    for (let r = 0; r < 5; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.04, 0.07), woodMat);
      step.position.set(0, 0.28 + r * 0.36, side * (0.64 - r * 0.12));
      ladder.add(step);
    }
  }
  root.add(ladder);

  // Two wicker fruit baskets beneath the apple & persimmon trees (filled in Summer/Autumn!)
  const harvestFruitGroup = new THREE.Group();
  for (const [bx, bz, fHex] of [[-24.4, -18.6, '#d93226'], [-22.4, -18.6, '#f07822']]) {
    const by = getTerrainHeight(bx, bz);
    const bMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.19, 0.26, 14), basketMat);
    bMesh.position.set(bx, by + 0.13, bz);
    bMesh.castShadow = true;
    root.add(bMesh);

    const fMat = new THREE.MeshStandardMaterial({ color: fHex, roughness: 0.24, metalness: 0.05 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const fr = new THREE.Mesh(fruitGeo, fMat);
      fr.position.set(bx + Math.cos(a) * 0.11, by + 0.26 + (k % 2) * 0.04, bz + Math.sin(a) * 0.11);
      fr.scale.setScalar(0.85);
      harvestFruitGroup.add(fr);
    }
  }
  harvestFruitGroup.userData.noMerge = true;
  batchStaticMeshes(harvestFruitGroup, { disableShadow: true });
  root.add(harvestFruitGroup);

  // Merge all 14 orchard tree trunks/boughs + ladder + baskets into just ~3 draw calls!
  batchStaticMeshes(root);

  // =========================================================================
  // AUTHENTIC FOUR-SEASON ORCHARD STATE TRANSITIONS (春花 / 夏荫 / 秋果 / 冬雪挂橘柿)
  // =========================================================================
  function setSeason(seasonId) {
    const updateFruitState = (type, visible, hex, scaleFactor = 1.0, sparseWinter = false) => {
      const entry = speciesMeshes[type];
      entry.fruitInst.visible = visible;
      if (!visible) return;
      entry.fruitMat.color.set(hex);
      entry.fruits.forEach((fp, idx) => {
        const keep = !sparseWinter || idx % 3 === 0;
        dummy.position.copy(fp);
        dummy.rotation.set(0, idx * 1.1, 0);
        const sx = type === 'persimmon' ? 1.18 : 1.0;
        const sy = type === 'persimmon' ? 0.82 : 1.02;
        const sc = keep ? (0.85 + (idx % 4) * 0.08) * scaleFactor : 0.0001;
        dummy.scale.set(sx * sc, sy * sc, sx * sc);
        dummy.updateMatrix();
        entry.fruitInst.setMatrixAt(idx, dummy.matrix);
      });
      entry.fruitInst.instanceMatrix.needsUpdate = true;
    };

    if (seasonId === 'spring') {
      for (const t of ['peach', 'apple', 'persimmon', 'citrus']) {
        speciesMeshes[t].canopyInst.visible = true;
        speciesMeshes[t].mat.map = getTex(t, 'spring');
        speciesMeshes[t].mat.needsUpdate = true;
        updateFruitState(t, false, '#ffffff');
      }
      harvestFruitGroup.visible = false;
    } else if (seasonId === 'summer') {
      for (const t of ['peach', 'apple', 'persimmon', 'citrus']) {
        speciesMeshes[t].canopyInst.visible = true;
        speciesMeshes[t].mat.map = getTex(t, 'summer');
        speciesMeshes[t].mat.needsUpdate = true;
      }
      // Summer: ripening rosy peaches + young green apples, persimmons & mandarins!
      updateFruitState('peach', true, '#f29086', 1.05);
      updateFruitState('apple', true, '#7fb84a', 0.78);
      updateFruitState('persimmon', true, '#7ca83e', 0.75);
      updateFruitState('citrus', true, '#649e3c', 0.72);
      harvestFruitGroup.visible = true;
    } else if (seasonId === 'autumn') {
      for (const t of ['peach', 'apple', 'persimmon', 'citrus']) {
        speciesMeshes[t].canopyInst.visible = true;
        speciesMeshes[t].mat.map = getTex(t, 'autumn');
        speciesMeshes[t].mat.needsUpdate = true;
      }
      // Autumn Harvest: vibrant ruby apples, glowing orange persimmons, golden mandarins & late rosy peaches!
      updateFruitState('peach', true, '#ef7b72', 0.95);
      updateFruitState('apple', true, '#d92b24', 1.15);
      updateFruitState('persimmon', true, '#f26a1b', 1.18);
      updateFruitState('citrus', true, '#f59c1e', 1.08);
      harvestFruitGroup.visible = true;
    } else {
      // Winter Snow: strictly ZERO fruit on all orchard trees — deciduous peach/apple/persimmon
      // show pure snow-dusted bare branches while evergreen citrus keeps snow-capped pine-green leaves!
      for (const t of ['peach', 'apple', 'persimmon']) {
        speciesMeshes[t].canopyInst.visible = false;
      }
      speciesMeshes.citrus.canopyInst.visible = true;
      speciesMeshes.citrus.mat.map = getTex('citrus', 'winter');
      speciesMeshes.citrus.mat.needsUpdate = true;

      for (const t of ['peach', 'apple', 'persimmon', 'citrus']) {
        updateFruitState(t, false, '#ffffff');
      }
      harvestFruitGroup.visible = false;
    }
  }

  setSeason('spring');
  return { group: root, setSeason };
}
