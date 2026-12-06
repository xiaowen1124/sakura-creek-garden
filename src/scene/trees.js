import * as THREE from 'three';
import { createRng, getTerrainHeight } from './layout.js';
import {
  createAutumnCherryLeafTexture,
  createAutumnMapleSprigTexture,
  createMapleSprigTexture,
  createPineNeedleTexture,
  createSakuraClusterTexture,
  createSakuraPetalTexture,
  createShrubSprigTexture,
  createSummerCherryLeafTexture,
  createWinterPineNeedleTexture,
  createWinterSnowTwigTexture,
} from '../textures/botanicalTextures.js';
import { createCherryBarkTextures, createPineBarkTextures } from '../textures/materialTextures.js';
import { applyBotanicalShader } from '../shaders/foliageShader.js';
import { applySnowCapShader } from './weather.js';

// Build a smoothly tapered organic branch tube along a CatmullRomCurve3 (with optional root-collar fluting)
function createTaperedBranchGeo(curve, segs, radialSegs, rStart, rEnd, fluteAmp = 0) {
  const frames = curve.computeFrenetFrames(segs, false);
  const verts = [];
  const uvs = [];
  const indices = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p);
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);

    // Natural root flare near t=0 and graceful taper toward tip
    const flare = fluteAmp > 0 ? Math.pow(1 - t, 3.0) * fluteAmp : 0;
    const baseR = rStart * (1 - t) + rEnd * t;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const a = u * Math.PI * 2;
      const flute = flare * (0.65 + 0.35 * Math.sin(a * 5 + t * 2.5));
      const r = Math.max(0.008, baseR + flute);
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      verts.push(
        p.x + (ca * n.x + sa * b.x) * r,
        p.y + (ca * n.y + sa * b.y) * r,
        p.z + (ca * n.z + sa * b.z) * r
      );
      uvs.push(u * 1.5, t * (curve.getLength() * 0.75));
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const bIdx = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, bIdx, c, bIdx, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Merge multiple non-indexed/indexed BufferGeometries with position/normal/uv into one fast mesh
function mergeGeometriesSimple(geos) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (const g of geos) {
    totalVerts += g.attributes.position.count;
    totalIndices += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;
  for (const g of geos) {
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    positions.set(pos.array, vOffset * 3);
    normals.set(norm.array, vOffset * 3);
    uvs.set(uv.array, vOffset * 2);

    if (g.index) {
      const idx = g.index.array;
      for (let k = 0; k < idx.length; k++) indices[iOffset + k] = idx[k] + vOffset;
      iOffset += idx.length;
    } else {
      for (let k = 0; k < pos.count; k++) indices[iOffset + k] = k + vOffset;
      iOffset += pos.count;
    }
    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}

/**
 * Create a volumetric 3-plane crossed domed botanical foliage cluster with SPHERICAL OUTWARD NORMALS.
 * Because normals radiate softly outward like a blossom cloud rather than pointing flat along each quad,
 * sunlight wraps smoothly across the whole canopy with zero hard X-shaped card seams!
 */
function createVolumetricFoliageClusterGeo(radius = 0.72, flattenY = 0.85, domeCurve = 0.16) {
  const parts = [];
  const configs = [
    { rotY: 0, rotX: 0.24, rotZ: 0.08, yOff: 0 },
    { rotY: Math.PI / 3, rotX: -0.22, rotZ: -0.14, yOff: 0.04 },
    { rotY: (Math.PI * 2) / 3, rotX: 0.18, rotZ: 0.16, yOff: -0.03 },
    // Subtle tilted crown cap card so looking from above (全庭 / 观鱼) looks equally full & lush!
    { rotY: Math.PI / 6, rotX: 1.08, rotZ: 0.12, yOff: radius * 0.12 },
  ];

  const m = new THREE.Matrix4();
  const euler = new THREE.Euler();

  for (const cfg of configs) {
    const pGeo = new THREE.PlaneGeometry(radius * 2, radius * 2, 2, 2);
    const pPos = pGeo.attributes.position;
    // Gently dome each botanical card so edges curl organically
    for (let i = 0; i < pPos.count; i++) {
      const px = pPos.getX(i);
      const py = pPos.getY(i);
      const r2 = (px * px + py * py) / (radius * radius);
      pPos.setZ(i, -r2 * radius * domeCurve);
    }
    euler.set(cfg.rotX, cfg.rotY, cfg.rotZ);
    m.makeRotationFromEuler(euler);
    pGeo.applyMatrix4(m);
    pGeo.scale(1.0, flattenY, 1.0);
    pGeo.translate(0, cfg.yOff, 0);
    pGeo.computeVertexNormals();
    parts.push(pGeo);
  }

  const merged = mergeGeometriesSimple(parts);

  // Override normals with smooth outward spherical canopy normals (blended gently upward for sky bounce)
  const pos = merged.attributes.position;
  const norm = merged.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i) + radius * 0.35, pos.getZ(i)).normalize();
    norm.setXYZ(i, v.x, v.y, v.z);
  }
  norm.needsUpdate = true;
  return merged;
}

/**
 * Create a sculpted horizontal Cloud-Pruned Japanese Black Pine Pad (云片松枝)
 * Built from overlapping arched radiating pine-needle fans rather than flat circles!
 */
function createPineCloudPadGeo(radius = 0.85) {
  const parts = [];
  const planes = [
    { rx: -Math.PI * 0.48, ry: 0.0, rz: 0.05, y: 0.08, sc: 1.0 },
    { rx: -Math.PI * 0.42, ry: 1.05, rz: -0.10, y: 0.16, sc: 0.86 },
    { rx: -Math.PI * 0.38, ry: 2.15, rz: 0.12, y: 0.0, sc: 0.92 },
    { rx: -Math.PI * 0.22, ry: 0.55, rz: 0.0, y: 0.04, sc: 0.72 },
    { rx: -Math.PI * 0.22, ry: 2.65, rz: 0.0, y: 0.04, sc: 0.72 },
  ];

  const m = new THREE.Matrix4();
  const e = new THREE.Euler();
  for (const pl of planes) {
    const g = new THREE.PlaneGeometry(radius * 2 * pl.sc, radius * 2 * pl.sc, 2, 2);
    const pos = g.attributes.position;
    // Slight dome arching upward in center like classic Japanese niwaki pine clouds
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const d2 = (px * px + py * py) / (radius * radius);
      pos.setZ(i, (1 - d2 * 0.55) * 0.14);
    }
    e.set(pl.rx, pl.ry, pl.rz);
    m.makeRotationFromEuler(e);
    g.applyMatrix4(m);
    g.translate(0, pl.y, 0);
    g.computeVertexNormals();
    parts.push(g);
  }

  const merged = mergeGeometriesSimple(parts);
  const pos = merged.attributes.position;
  const norm = merged.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i) * 0.65, pos.getY(i) + radius * 0.72, pos.getZ(i) * 0.65).normalize();
    norm.setXYZ(i, v.x, v.y, v.z);
  }
  norm.needsUpdate = true;
  return merged;
}

/**
 * Create a REAL 3D sculpted 5-petal cupped Sakura Blossom geometry (立体五瓣樱花)
 * Placed along hero foreground twigs overhanging the bridge & camera so close-ups look genuinely botanical!
 */
function createHero3DSakuraBlossomGeo() {
  const parts = [];
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const g = new THREE.PlaneGeometry(0.11, 0.135, 2, 3);
    const pos = g.attributes.position;
    // Shift base of petal to origin & sculpt concave cup + subtle tip lift
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + 0.068; // 0 at base -> 0.135 at tip
      const t = y / 0.135;
      const cupZ = Math.sin(t * Math.PI) * 0.018 - (x * x) * 1.4;
      pos.setXYZ(i, x, y, cupZ);
    }
    // Tilt each petal outward ~48 deg to form a realistic cupped blossom
    g.rotateX(-0.82);
    g.rotateZ(a);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometriesSimple(parts);
}

// Recursively generate natural sculpted Yoshino Sakura tree skeleton + collect canopy bloom anchor points
function buildSakuraTreeData(spec, rng) {
  const { x, z, scale = 1.0, leanX = 0.0, leanZ = 0.0, hasRoots = false } = spec;
  const baseY = getTerrainHeight(x, z);
  const branchGeos = [];
  const clusterPoints = [];
  const heroFlowerPoints = [];
  const perchPoints = [];

  // 1. Sculpted Main Trunk curving gracefully with natural lean
  const trunkH = 2.65 * scale;
  const trunkPts = [
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(leanX * 0.15, trunkH * 0.35, leanZ * 0.15),
    new THREE.Vector3(leanX * 0.42, trunkH * 0.72, leanZ * 0.42),
    new THREE.Vector3(leanX * 0.65, trunkH, leanZ * 0.65),
  ];
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPts);
  branchGeos.push(createTaperedBranchGeo(trunkCurve, 12, 10, 0.34 * scale, 0.21 * scale, 0.075 * scale));

  // 2. Terrain-hugging dramatic surface buttress roots (表根)
  if (hasRoots) {
    const rootCount = 7;
    for (let r = 0; r < rootCount; r++) {
      const ra = (r / rootCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const rLen = (1.35 + rng() * 1.25) * scale;
      const rPts = [];
      for (let s = 0; s <= 5; s++) {
        const st = s / 5;
        const wobble = Math.sin(st * Math.PI) * (rng() - 0.5) * 0.22;
        const rx = Math.cos(ra) * rLen * st - Math.sin(ra) * wobble;
        const rz = Math.sin(ra) * rLen * st + Math.cos(ra) * wobble;
        const worldH = getTerrainHeight(x + rx, z + rz) - baseY;
        const ry = (1 - st) * (0.28 * scale * (1 - st)) + worldH + (st < 0.8 ? 0.05 : -0.08);
        rPts.push(new THREE.Vector3(rx, ry, rz));
      }
      const rootCurve = new THREE.CatmullRomCurve3(rPts);
      branchGeos.push(createTaperedBranchGeo(rootCurve, 8, 7, 0.13 * scale, 0.025 * scale, 0));
    }
  }

  // 3. Primary Spreading Boughs (主枝) -> Secondary Limbs (侧枝) -> Fine Twigs (小枝)
  const boughCount = 6 + Math.floor(rng() * 2);
  const topOrigin = trunkPts[3];

  for (let i = 0; i < boughCount; i++) {
    const baseAngle = (i / boughCount) * Math.PI * 2 + (rng() - 0.5) * 0.38;
    // Slight directional bias toward the bridge/creek for hero visual framing
    const dirX = Math.cos(baseAngle) + leanX * 0.32;
    const dirZ = Math.sin(baseAngle) + leanZ * 0.32;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const ux = dirX / dirLen;
    const uz = dirZ / dirLen;

    const startT = 0.68 + rng() * 0.30;
    const startP = trunkCurve.getPointAt(startT);
    const bLen = (2.75 + rng() * 1.45) * scale;
    const bRise = (1.55 + rng() * 1.35) * scale;

    const midP = new THREE.Vector3(
      startP.x + ux * bLen * 0.52 + (rng() - 0.5) * 0.4,
      startP.y + bRise * 0.62,
      startP.z + uz * bLen * 0.52 + (rng() - 0.5) * 0.4
    );
    const endP = new THREE.Vector3(
      startP.x + ux * bLen,
      startP.y + bRise,
      startP.z + uz * bLen
    );

    const bCurve = new THREE.CatmullRomCurve3([startP, midP, endP]);
    branchGeos.push(createTaperedBranchGeo(bCurve, 9, 7, 0.145 * scale, 0.055 * scale));

    // Record true top-of-branch perch point on primary overhanging boughs for songbirds
    const perchP = bCurve.getPointAt(0.56);
    const perchTangent = bCurve.getTangentAt(0.56);
    const perchRadius = (0.145 * (1 - 0.56) + 0.055 * 0.56) * scale;
    perchPoints.push({
      pos: new THREE.Vector3(x + perchP.x, baseY + perchP.y + perchRadius * 0.92, z + perchP.z),
      yaw: Math.atan2(perchTangent.x, perchTangent.z) + Math.PI * 0.5,
      treeX: x,
      treeZ: z,
    });

    // Secondary spreading sub-branches
    const subCount = 3 + Math.floor(rng() * 2);
    for (let j = 0; j < subCount; j++) {
      const st = 0.38 + (j / subCount) * 0.58;
      const sStart = bCurve.getPointAt(Math.min(0.98, st));
      const sAngle = baseAngle + (j % 2 === 0 ? 1 : -1) * (0.42 + rng() * 0.52);
      const sLen = (1.35 + rng() * 1.05) * scale;
      const sRise = (0.45 + rng() * 0.95) * scale;

      const sMid = new THREE.Vector3(
        sStart.x + Math.cos(sAngle) * sLen * 0.55,
        sStart.y + sRise * 0.68,
        sStart.z + Math.sin(sAngle) * sLen * 0.55
      );
      const sEnd = new THREE.Vector3(
        sStart.x + Math.cos(sAngle) * sLen,
        sStart.y + sRise * (0.85 + rng() * 0.25),
        sStart.z + Math.sin(sAngle) * sLen
      );

      const sCurve = new THREE.CatmullRomCurve3([sStart, sMid, sEnd]);
      branchGeos.push(createTaperedBranchGeo(sCurve, 6, 5, 0.062 * scale, 0.018 * scale));

      // Place rich multi-layered blossom clusters along secondary branch & tips
      const clustersPerSub = 4;
      for (let c = 0; c < clustersPerSub; c++) {
        const ct = 0.42 + (c / (clustersPerSub - 1)) * 0.58;
        const cp = sCurve.getPointAt(ct);
        clusterPoints.push({
          pos: new THREE.Vector3(
            x + cp.x + (rng() - 0.5) * 0.55 * scale,
            baseY + cp.y + (rng() - 0.35) * 0.38 * scale,
            z + cp.z + (rng() - 0.5) * 0.55 * scale
          ),
          size: (0.78 + rng() * 0.46) * scale,
          outer: ct > 0.7 ? 1.0 : 0.45,
        });
      }

      // Add delicate overhanging fine twig + 3D cupped hero blossoms on lower hero branches
      if (hasRoots || scale >= 0.95) {
        for (let f = 0; f < 5; f++) {
          const ft = 0.45 + rng() * 0.55;
          const fp = sCurve.getPointAt(ft);
          heroFlowerPoints.push({
            pos: new THREE.Vector3(
              x + fp.x + (rng() - 0.5) * 0.62,
              baseY + fp.y + (rng() - 0.5) * 0.32 - 0.08,
              z + fp.z + (rng() - 0.5) * 0.62
            ),
            scale: 0.9 + rng() * 0.55,
          });
        }
      }
    }

    // Lush terminal blossom umbel at bough tip
    for (let k = 0; k < 3; k++) {
      clusterPoints.push({
        pos: new THREE.Vector3(
          x + endP.x + (rng() - 0.5) * 0.72 * scale,
          baseY + endP.y + (rng() - 0.3) * 0.45 * scale,
          z + endP.z + (rng() - 0.5) * 0.72 * scale
        ),
        size: (0.88 + rng() * 0.45) * scale,
        outer: 1.0,
      });
    }
  }

  // Crown dome fill clusters so canopy reads like a billowing Kyoto cherry blossom cloud from all views
  for (let c = 0; c < 12; c++) {
    const a = (c / 12) * Math.PI * 2 + rng() * 0.3;
    const rad = (0.8 + rng() * 2.1) * scale;
    clusterPoints.push({
      pos: new THREE.Vector3(
        x + topOrigin.x + Math.cos(a) * rad + leanX * 0.55,
        baseY + topOrigin.y + (1.65 + rng() * 1.45) * scale,
        z + topOrigin.z + Math.sin(a) * rad + leanZ * 0.55
      ),
      size: (0.92 + rng() * 0.42) * scale,
      outer: 0.9,
    });
  }

  const mergedTrunk = mergeGeometriesSimple(branchGeos);
  mergedTrunk.translate(x, baseY, z);

  return {
    trunkGeo: mergedTrunk,
    clusterPoints,
    heroFlowerPoints,
    perchPoints,
    canopyCenter: new THREE.Vector3(x + leanX * 0.85, baseY + 4.35 * scale, z + leanZ * 0.85),
    canopyRadius: 3.4 * scale,
  };
}

// Build a sculpted Japanese Black Pine (云片黑松) with sinuous trunk & tiered horizontal needle clouds
function buildBlackPineData(spec, rng) {
  const { x, z, scale = 1.0, leanX = 0, leanZ = 0 } = spec;
  const baseY = getTerrainHeight(x, z);
  const branchGeos = [];
  const padPoints = [];

  // Sinuous sculpted niwaki pine trunk
  const h = 3.85 * scale;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.35, 0),
    new THREE.Vector3(leanX * 0.35 + 0.18 * scale, h * 0.32, leanZ * 0.25 - 0.12 * scale),
    new THREE.Vector3(leanX * 0.72 - 0.15 * scale, h * 0.68, leanZ * 0.58 + 0.14 * scale),
    new THREE.Vector3(leanX * 0.95, h, leanZ * 0.85),
  ]);
  branchGeos.push(createTaperedBranchGeo(trunkCurve, 12, 9, 0.28 * scale, 0.10 * scale, 0.05 * scale));

  // Tiered horizontal sweeping pine limbs bearing layered needle cloud pads (云片)
  const tiers = [
    { t: 0.42, count: 2, len: 2.15, rise: 0.12 },
    { t: 0.64, count: 3, len: 1.95, rise: 0.24 },
    { t: 0.84, count: 3, len: 1.55, rise: 0.35 },
    { t: 0.98, count: 2, len: 0.95, rise: 0.42 },
  ];

  let angleCursor = rng() * Math.PI * 2;
  for (const tier of tiers) {
    const origin = trunkCurve.getPointAt(tier.t);
    for (let i = 0; i < tier.count; i++) {
      angleCursor += (Math.PI * 2) / tier.count + 0.45 + (rng() - 0.5) * 0.35;
      const bLen = tier.len * (0.82 + rng() * 0.32) * scale;
      const dx = Math.cos(angleCursor);
      const dz = Math.sin(angleCursor);

      const bMid = new THREE.Vector3(
        origin.x + dx * bLen * 0.55,
        origin.y + tier.rise * 0.35 * scale - 0.08 * scale,
        origin.z + dz * bLen * 0.55
      );
      const bEnd = new THREE.Vector3(
        origin.x + dx * bLen,
        origin.y + tier.rise * scale,
        origin.z + dz * bLen
      );
      const bCurve = new THREE.CatmullRomCurve3([origin, bMid, bEnd]);
      branchGeos.push(createTaperedBranchGeo(bCurve, 7, 6, 0.095 * scale * (1.2 - tier.t * 0.4), 0.03 * scale));

      // Place 3 overlapping horizontal needle cloud pads along outer half of each pine limb
      for (let p = 0; p < 3; p++) {
        const pt = bCurve.getPointAt(0.62 + p * 0.19);
        padPoints.push({
          pos: new THREE.Vector3(
            x + pt.x + (rng() - 0.5) * 0.42 * scale,
            baseY + pt.y + (0.06 + rng() * 0.16) * scale,
            z + pt.z + (rng() - 0.5) * 0.42 * scale
          ),
          sx: (0.85 + rng() * 0.45) * scale,
          sy: (0.58 + rng() * 0.24) * scale,
          sz: (0.85 + rng() * 0.45) * scale,
          rotY: rng() * Math.PI * 2,
          shade: 0.78 + tier.t * 0.28 + rng() * 0.12,
        });
      }
    }
  }

  // Crown apex needle pad
  const topP = trunkCurve.getPointAt(1.0);
  for (let k = 0; k < 3; k++) {
    padPoints.push({
      pos: new THREE.Vector3(
        x + topP.x + (rng() - 0.5) * 0.55 * scale,
        baseY + topP.y + (0.28 + k * 0.12) * scale,
        z + topP.z + (rng() - 0.5) * 0.55 * scale
      ),
      sx: (0.92 + rng() * 0.32) * scale,
      sy: 0.65 * scale,
      sz: (0.92 + rng() * 0.32) * scale,
      rotY: rng() * Math.PI * 2,
      shade: 1.06,
    });
  }

  const mergedTrunk = mergeGeometriesSimple(branchGeos);
  mergedTrunk.translate(x, baseY, z);
  return { trunkGeo: mergedTrunk, padPoints };
}

// Build a graceful Japanese Maple / Broadleaf Garden Tree (青枫与庭木)
function buildMapleTreeData(spec, rng) {
  const { x, z, scale = 1.0, height = 3.2 } = spec;
  const baseY = getTerrainHeight(x, z);
  const branchGeos = [];
  const leafPoints = [];

  const h = height * scale;
  const leanX = (rng() - 0.5) * 0.7 * scale;
  const leanZ = (rng() - 0.5) * 0.7 * scale;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.3, 0),
    new THREE.Vector3(leanX * 0.4, h * 0.45, leanZ * 0.4),
    new THREE.Vector3(leanX, h, leanZ),
  ]);
  branchGeos.push(createTaperedBranchGeo(trunkCurve, 8, 7, 0.16 * scale, 0.06 * scale));

  const limbCount = 5;
  for (let i = 0; i < limbCount; i++) {
    const a = (i / limbCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const orig = trunkCurve.getPointAt(0.58 + rng() * 0.38);
    const len = (1.35 + rng() * 0.95) * scale;
    const rise = (0.75 + rng() * 0.85) * scale;
    const end = new THREE.Vector3(orig.x + Math.cos(a) * len, orig.y + rise, orig.z + Math.sin(a) * len);
    const mid = orig.clone().lerp(end, 0.5);
    mid.y += 0.25 * scale;
    const bCurve = new THREE.CatmullRomCurve3([orig, mid, end]);
    branchGeos.push(createTaperedBranchGeo(bCurve, 5, 5, 0.065 * scale, 0.018 * scale));

    for (let c = 0; c < 4; c++) {
      const cp = bCurve.getPointAt(0.45 + (c / 3) * 0.55);
      leafPoints.push({
        pos: new THREE.Vector3(
          x + cp.x + (rng() - 0.5) * 0.52 * scale,
          baseY + cp.y + (rng() - 0.35) * 0.35 * scale,
          z + cp.z + (rng() - 0.5) * 0.52 * scale
        ),
        size: (0.72 + rng() * 0.42) * scale,
        shade: 0.82 + rng() * 0.28,
      });
    }
  }

  const topP = trunkCurve.getPointAt(1.0);
  for (let c = 0; c < 4; c++) {
    leafPoints.push({
      pos: new THREE.Vector3(
        x + topP.x + (rng() - 0.5) * 0.85 * scale,
        baseY + topP.y + (0.65 + rng() * 0.65) * scale,
        z + topP.z + (rng() - 0.5) * 0.85 * scale
      ),
      size: (0.85 + rng() * 0.35) * scale,
      shade: 1.05,
    });
  }

  const mergedTrunk = mergeGeometriesSimple(branchGeos);
  mergedTrunk.translate(x, baseY, z);
  return { trunkGeo: mergedTrunk, leafPoints };
}

export function buildTreesAndShrubs(foliageUniforms, envUniforms) {
  const root = new THREE.Group();
  root.name = 'GardenTreesAndShrubs';
  const rng = createRng(2026);

  // Botanical high-res Spring textures (Summer / Autumn / Winter textures generated lazily & cached)
  const sakuraTex = createSakuraClusterTexture(101);
  const sakuraPetalTex = createSakuraPetalTexture();
  const pineNeedleTex = createPineNeedleTexture(202);
  const mapleTex = createMapleSprigTexture(303);
  const azaleaFlowerTex = createShrubSprigTexture(true, 404);
  const shrubGreenTex = createShrubSprigTexture(false, 405);

  const seasonalTexCache = {};
  function getSeasonalTex(key, factory) {
    if (!seasonalTexCache[key]) seasonalTexCache[key] = factory();
    return seasonalTexCache[key];
  }

  // Bark PBR textures (+ snow caps clinging along upper branch ridges in Winter!)
  const cherryBarkTex = createCherryBarkTextures();
  const pineBarkTex = createPineBarkTextures();

  const cherryBarkMat = new THREE.MeshStandardMaterial({
    map: cherryBarkTex.map,
    bumpMap: cherryBarkTex.bumpMap,
    bumpScale: 0.045,
    roughness: 0.90,
  });

  const pineBarkMat = new THREE.MeshStandardMaterial({
    map: pineBarkTex.map,
    bumpMap: pineBarkTex.bumpMap,
    bumpScale: 0.055,
    roughness: 0.92,
  });

  if (envUniforms) {
    applySnowCapShader(cherryBarkMat, envUniforms, { minY: 0.5, threshold: 0.58, strength: 0.88, keySuffix: 'cherryBark' });
    applySnowCapShader(pineBarkMat, envUniforms, { minY: 0.5, threshold: 0.58, strength: 0.88, keySuffix: 'pineBark' });
  }

  // Materials with GPU wind sway + backlit Subsurface Scattering (SSS)
  const sakuraMat = new THREE.MeshStandardMaterial({
    map: sakuraTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.66,
    metalness: 0.0,
  });
  applyBotanicalShader(sakuraMat, foliageUniforms, {
    swayAmp: 0.095,
    flutterAmp: 0.038,
    swayFreq: 1.15,
    sssMult: 1.35,
    alphaBoost: 0.16,
    keySuffix: 'sakura_canopy',
  });

  const heroBlossomMat = new THREE.MeshStandardMaterial({
    map: sakuraPetalTex,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0.0,
  });
  applyBotanicalShader(heroBlossomMat, foliageUniforms, {
    swayAmp: 0.11,
    flutterAmp: 0.048,
    swayFreq: 1.35,
    sssMult: 1.45,
    alphaBoost: 0.12,
    keySuffix: 'hero_blossom',
  });

  const pineNeedleMat = new THREE.MeshStandardMaterial({
    map: pineNeedleTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  applyBotanicalShader(pineNeedleMat, foliageUniforms, {
    swayAmp: 0.055,
    flutterAmp: 0.018,
    swayFreq: 0.85,
    sssMult: 0.72,
    alphaBoost: 0.18,
    keySuffix: 'pine_needle',
  });

  const mapleMat = new THREE.MeshStandardMaterial({
    map: mapleTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.68,
  });
  applyBotanicalShader(mapleMat, foliageUniforms, {
    swayAmp: 0.085,
    flutterAmp: 0.036,
    swayFreq: 1.25,
    sssMult: 1.15,
    alphaBoost: 0.15,
    keySuffix: 'maple_sprig',
  });

  const azaleaMat = new THREE.MeshStandardMaterial({
    map: azaleaFlowerTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.75,
  });
  applyBotanicalShader(azaleaMat, foliageUniforms, {
    swayAmp: 0.032,
    flutterAmp: 0.014,
    swayFreq: 1.4,
    sssMult: 0.85,
    alphaBoost: 0.15,
    keySuffix: 'azalea_shrub',
  });

  const shrubGreenMat = new THREE.MeshStandardMaterial({
    map: shrubGreenTex,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  applyBotanicalShader(shrubGreenMat, foliageUniforms, {
    swayAmp: 0.028,
    flutterAmp: 0.012,
    swayFreq: 1.35,
    sssMult: 0.75,
    alphaBoost: 0.15,
    keySuffix: 'green_shrub',
  });

  // =========================================================================
  // 1. HERO SAKURA TREES (Carefully positioned so ZERO branches clip buildings!)
  // =========================================================================
  const sakuraSpecs = [
    // Iconic foreground-left grand sakura arching over the red arched bridge
    { x: -5.65, z: 2.05, scale: 1.18, leanX: 1.15, leanZ: -0.35, hasRoots: true },
    // Relocated flowering sakura gracing the open sunlit lawn beside the new Walk-in House (clear of house walls & orchard!)
    { x: -34.4, z: -10.8, scale: 1.02, leanX: -0.68, leanZ: 0.42, hasRoots: true },
    // Far-right sakura rising behind the tea pavilion & bamboo fence (clear of pavilion roof!)
    { x: 13.5, z: 2.35, scale: 1.04, leanX: -0.22, leanZ: -0.10, hasRoots: false },
    // Upstream left-bank sakura reflecting into the upstream creek bend
    { x: -9.3, z: -12.8, scale: 1.02, leanX: 0.85, leanZ: 0.25, hasRoots: false },
    // Distant background sakura accents tucked into the misty hills
    { x: -13.8, z: -22.5, scale: 0.95, leanX: 0.4, leanZ: 0.3, hasRoots: false },
    { x: 11.2, z: -18.5, scale: 0.92, leanX: -0.5, leanZ: 0.2, hasRoots: false },
  ];

  const sakuraTrunks = [];
  const allSakuraClusters = [];
  const allHeroFlowers = [];
  const petalSpawnZones = [];
  const branchPerches = [];

  for (const sp of sakuraSpecs) {
    const data = buildSakuraTreeData(sp, rng);
    sakuraTrunks.push(data.trunkGeo);
    allSakuraClusters.push(...data.clusterPoints);
    allHeroFlowers.push(...data.heroFlowerPoints);
    branchPerches.push(...data.perchPoints);
    petalSpawnZones.push({ center: data.canopyCenter, radius: data.canopyRadius });
  }

  const sakuraBarkMesh = new THREE.Mesh(mergeGeometriesSimple(sakuraTrunks), cherryBarkMat);
  sakuraBarkMesh.castShadow = true;
  sakuraBarkMesh.receiveShadow = true;
  root.add(sakuraBarkMesh);

  // Volumetric outward-normal Sakura blossom cloud InstancedMesh
  const sakuraClusterGeo = createVolumetricFoliageClusterGeo(0.78, 0.84, 0.16);
  const sakuraInst = new THREE.InstancedMesh(sakuraClusterGeo, sakuraMat, allSakuraClusters.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const sakuraPalette = [
    new THREE.Color('#fff4f7'),
    new THREE.Color('#fcdce6'),
    new THREE.Color('#f7c6d6'),
    new THREE.Color('#ffeef2'),
    new THREE.Color('#eab4c6'),
  ];

  allSakuraClusters.forEach((pt, idx) => {
    dummy.position.copy(pt.pos);
    dummy.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI * 2, (rng() - 0.5) * 0.45);
    const s = pt.size;
    dummy.scale.set(s * (0.9 + rng() * 0.22), s * (0.82 + rng() * 0.24), s * (0.9 + rng() * 0.22));
    dummy.updateMatrix();
    sakuraInst.setMatrixAt(idx, dummy.matrix);

    // Subtle interior ambient-occlusion tinting (inner clusters slightly deeper rose, outer tips luminous snow-blush)
    const baseC = sakuraPalette[Math.floor(rng() * sakuraPalette.length)];
    col.copy(baseC).multiplyScalar(0.84 + pt.outer * 0.18);
    sakuraInst.setColorAt(idx, col);
  });
  sakuraInst.instanceMatrix.needsUpdate = true;
  sakuraInst.instanceColor.needsUpdate = true;
  sakuraInst.castShadow = true;
  sakuraInst.receiveShadow = true;
  root.add(sakuraInst);

  // Hero 3D Sculpted 5-Petal Blossoms nestled along overhanging hero boughs (Spring only)
  let heroInst = null;
  if (allHeroFlowers.length > 0) {
    const heroFlowerGeo = createHero3DSakuraBlossomGeo();
    heroInst = new THREE.InstancedMesh(heroFlowerGeo, heroBlossomMat, allHeroFlowers.length);
    allHeroFlowers.forEach((hf, idx) => {
      dummy.position.copy(hf.pos);
      dummy.rotation.set(
        (rng() - 0.5) * 1.4,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 1.4
      );
      dummy.scale.setScalar(hf.scale);
      dummy.updateMatrix();
      heroInst.setMatrixAt(idx, dummy.matrix);
      col.setRGB(1.0, 0.92 + rng() * 0.08, 0.94 + rng() * 0.06);
      heroInst.setColorAt(idx, col);
    });
    heroInst.instanceMatrix.needsUpdate = true;
    heroInst.instanceColor.needsUpdate = true;
    root.add(heroInst);
  }

  // =========================================================================
  // 2. JAPANESE BLACK PINES (云片黑松 — Crisp Radiating Pine Needle Pads!)
  // =========================================================================
  const pineSpecs = [
    // Right of cottage & behind tea pavilion (x = 8.4 clears cottage right wall x = 6.2 cleanly!)
    { x: 8.45, z: -7.65, scale: 1.12, leanX: -0.85, leanZ: 0.45 },
    // Foreground-left framing pine (replaces reference site's flat green circles!)
    { x: -8.65, z: 6.35, scale: 0.96, leanX: 1.05, leanZ: -0.55 },
    // Mid-left creekside pine
    { x: -9.85, z: -3.6, scale: 1.02, leanX: 0.65, leanZ: 0.2 },
    // Upstream right hillside pine behind cottage
    { x: 9.8, z: -14.8, scale: 1.15, leanX: -0.45, leanZ: 0.25 },
    // Upstream misty gorge pines hiding creek origin
    { x: -5.2, z: -26.5, scale: 1.25, leanX: 0.35, leanZ: 0.4 },
    { x: -11.5, z: -20.5, scale: 1.18, leanX: 0.5, leanZ: 0.2 },
  ];

  const pineTrunks = [];
  const allPinePads = [];
  for (const sp of pineSpecs) {
    const data = buildBlackPineData(sp, rng);
    pineTrunks.push(data.trunkGeo);
    allPinePads.push(...data.padPoints);
  }

  const pineBarkMesh = new THREE.Mesh(mergeGeometriesSimple(pineTrunks), pineBarkMat);
  pineBarkMesh.castShadow = true;
  pineBarkMesh.receiveShadow = true;
  root.add(pineBarkMesh);

  const pinePadGeo = createPineCloudPadGeo(0.92);
  const pineInst = new THREE.InstancedMesh(pinePadGeo, pineNeedleMat, allPinePads.length);
  allPinePads.forEach((pad, idx) => {
    dummy.position.copy(pad.pos);
    dummy.rotation.set((rng() - 0.5) * 0.16, pad.rotY, (rng() - 0.5) * 0.16);
    dummy.scale.set(pad.sx, pad.sy, pad.sz);
    dummy.updateMatrix();
    pineInst.setMatrixAt(idx, dummy.matrix);
    col.setRGB(pad.shade * 0.94, pad.shade, pad.shade * 0.92);
    pineInst.setColorAt(idx, col);
  });
  pineInst.instanceMatrix.needsUpdate = true;
  pineInst.instanceColor.needsUpdate = true;
  pineInst.castShadow = true;
  pineInst.receiveShadow = true;
  root.add(pineInst);

  // =========================================================================
  // 3. JAPANESE MAPLES (青枫) & MISTY BACKGROUND FOREST GROVE
  // =========================================================================
  const mapleSpecs = [
    // Curated garden maples framing the creek & background
    { x: -9.8, z: -8.6, scale: 0.98, height: 3.3 },
    { x: -12.6, z: -15.4, scale: 1.10, height: 3.6 },
    { x: 12.4, z: -9.8, scale: 1.05, height: 3.4 },
    { x: 11.4, z: 7.4, scale: 0.92, height: 3.1 },
    { x: -12.2, z: 1.5, scale: 0.95, height: 3.2 },
    // Misty valley background forest ring enclosing upstream bend & distant banks
    { x: -15.5, z: -10.5, scale: 1.15, height: 4.1 },
    { x: -18.2, z: -16.5, scale: 1.25, height: 4.5 },
    { x: -14.8, z: -26.5, scale: 1.30, height: 4.6 },
    { x: -9.5, z: -28.5, scale: 1.25, height: 4.4 },
    { x: -2.2, z: -29.0, scale: 1.32, height: 4.8 },
    { x: 4.5, z: -27.5, scale: 1.28, height: 4.6 },
    { x: 10.5, z: -25.5, scale: 1.22, height: 4.4 },
    { x: 16.5, z: -21.0, scale: 1.25, height: 4.5 },
    { x: 17.8, z: -13.5, scale: 1.18, height: 4.2 },
    { x: 17.5, z: -4.5, scale: 1.15, height: 4.0 },
    { x: 16.8, z: 4.5, scale: 1.10, height: 3.8 },
    // Lush maple grove enriching the hillside behind the tea pavilion
    { x: 13.2, z: -4.6, scale: 1.02, height: 3.4 },
    { x: 14.8, z: -7.8, scale: 1.08, height: 3.7 },
    { x: 15.2, z: -1.4, scale: 0.96, height: 3.3 },
    { x: -16.5, z: -2.5, scale: 1.18, height: 4.2 },
    { x: -16.2, z: 5.5, scale: 1.12, height: 3.9 },
    { x: -7.5, z: -23.5, scale: 1.15, height: 4.1 },
    { x: -1.5, z: -23.2, scale: 1.12, height: 3.9 },
    { x: 6.2, z: -22.2, scale: 1.16, height: 4.2 },
  ];

  const mapleTrunks = [];
  const allMapleClusters = [];
  for (const sp of mapleSpecs) {
    const data = buildMapleTreeData(sp, rng);
    mapleTrunks.push(data.trunkGeo);
    allMapleClusters.push(...data.leafPoints);
  }

  const mapleBarkMesh = new THREE.Mesh(mergeGeometriesSimple(mapleTrunks), cherryBarkMat);
  mapleBarkMesh.castShadow = true;
  mapleBarkMesh.receiveShadow = true;
  root.add(mapleBarkMesh);

  const mapleClusterGeo = createVolumetricFoliageClusterGeo(0.76, 0.86, 0.14);
  const mapleInst = new THREE.InstancedMesh(mapleClusterGeo, mapleMat, allMapleClusters.length);
  allMapleClusters.forEach((pt, idx) => {
    dummy.position.copy(pt.pos);
    dummy.rotation.set((rng() - 0.5) * 0.4, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    const s = pt.size;
    dummy.scale.set(s, s * (0.85 + rng() * 0.25), s);
    dummy.updateMatrix();
    mapleInst.setMatrixAt(idx, dummy.matrix);
    col.setHSL(0.24 + (rng() - 0.5) * 0.04, 0.22 + rng() * 0.14, 0.52 * pt.shade);
    // Keep brightness clean so texture greens show through authentically
    col.setRGB(pt.shade * (0.90 + rng() * 0.16), pt.shade * (0.94 + rng() * 0.12), pt.shade * (0.84 + rng() * 0.14));
    mapleInst.setColorAt(idx, col);
  });
  mapleInst.instanceMatrix.needsUpdate = true;
  mapleInst.instanceColor.needsUpdate = true;
  mapleInst.castShadow = true;
  mapleInst.receiveShadow = true;
  root.add(mapleInst);

  // =========================================================================
  // 4. AZALEA & GARDEN SHRUBS (杜鹃花丛 — Crisp Pointed Leaf + Blossom Sprigs!)
  // =========================================================================
  const shrubSpecs = [
    // Flowering azalea shrubs near rocks, lanterns, bridge & sakura bases
    { x: -4.25, z: 2.55, r: 0.72, bloom: true },
    { x: -4.65, z: -1.65, r: 0.78, bloom: true },
    { x: -6.95, z: 0.25, r: 0.85, bloom: false },
    { x: -7.25, z: 3.85, r: 0.82, bloom: false },
    { x: 4.75, z: -2.55, r: 0.76, bloom: true },
    { x: 5.55, z: -0.95, r: 0.68, bloom: true },
    { x: 5.25, z: -5.85, r: 0.82, bloom: true },
    { x: 4.85, z: 2.85, r: 0.74, bloom: false },
    { x: 9.45, z: 2.15, r: 0.88, bloom: false },
    { x: 8.65, z: 3.45, r: 0.72, bloom: true },
    { x: 2.95, z: 4.55, r: 0.66, bloom: false },
    { x: -2.85, z: -4.65, r: 0.74, bloom: true },
    { x: -6.45, z: -7.85, r: 0.85, bloom: true },
    { x: -0.45, z: -8.65, r: 0.68, bloom: true },
    { x: 6.45, z: -8.95, r: 0.86, bloom: false },
    { x: 10.65, z: -3.25, r: 0.92, bloom: false },
    { x: -35.2, z: -9.8, r: 0.78, bloom: true },
  ];

  const shrubGeo = createVolumetricFoliageClusterGeo(0.55, 0.72, 0.14);
  const bloomClusters = [];
  const greenClusters = [];

  for (const sh of shrubSpecs) {
    const sy = getTerrainHeight(sh.x, sh.z);
    const subCount = 5;
    for (let k = 0; k < subCount; k++) {
      const a = (k / subCount) * Math.PI * 2 + rng() * 0.5;
      const d = k === 0 ? 0 : sh.r * (0.35 + rng() * 0.35);
      const item = {
        pos: new THREE.Vector3(sh.x + Math.cos(a) * d, sy + sh.r * (k === 0 ? 0.42 : 0.30), sh.z + Math.sin(a) * d),
        scale: sh.r * (k === 0 ? 1.05 : 0.76 + rng() * 0.25),
      };
      if (sh.bloom) bloomClusters.push(item);
      else greenClusters.push(item);
    }
  }

  const buildShrubInst = (list, mat) => {
    const inst = new THREE.InstancedMesh(shrubGeo, mat, list.length);
    list.forEach((it, idx) => {
      dummy.position.copy(it.pos);
      dummy.rotation.set((rng() - 0.5) * 0.28, rng() * Math.PI * 2, (rng() - 0.5) * 0.28);
      dummy.scale.set(it.scale, it.scale * 0.85, it.scale);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      const shade = 0.86 + rng() * 0.24;
      col.setRGB(shade, shade, shade);
      inst.setColorAt(idx, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = true;
    return inst;
  };

  root.add(buildShrubInst(bloomClusters, azaleaMat));
  root.add(buildShrubInst(greenClusters, shrubGreenMat));

  // Repaint per-instance canopy colors cleanly per season so textures never clash with stale tints
  const seasonCanopyPalettes = {
    spring: ['#fff4f7', '#fcdce6', '#f7c6d6', '#ffeef2', '#eab4c6'],
    summer: ['#e8f7de', '#d4edc2', '#f2fce8', '#c6e5b4', '#def2d0'],
    autumn: ['#fff0dc', '#ffd8b0', '#ffe4be', '#f6c89e', '#ffe9c8'],
    winter: ['#ffffff', '#f2f7fd', '#eaf2fa', '#fafdff', '#eef5fc'],
  };

  function setSeason(seasonId) {
    const cRng = createRng(2026 + seasonId.charCodeAt(0) * 31);
    const palHex = seasonCanopyPalettes[seasonId] || seasonCanopyPalettes.spring;
    const pal = palHex.map((h) => new THREE.Color(h));

    if (seasonId === 'spring') {
      sakuraMat.map = sakuraTex;
      mapleMat.map = mapleTex;
      pineNeedleMat.map = pineNeedleTex;
      azaleaMat.map = azaleaFlowerTex;
      shrubGreenMat.map = shrubGreenTex;
    } else if (seasonId === 'summer') {
      sakuraMat.map = getSeasonalTex('summerCherry', () => createSummerCherryLeafTexture(801));
      mapleMat.map = mapleTex;
      pineNeedleMat.map = pineNeedleTex;
      azaleaMat.map = shrubGreenTex;
      shrubGreenMat.map = shrubGreenTex;
    } else if (seasonId === 'autumn') {
      sakuraMat.map = getSeasonalTex('autumnCherry', () => createAutumnCherryLeafTexture(802));
      mapleMat.map = getSeasonalTex('autumnMaple', () => createAutumnMapleSprigTexture(803));
      pineNeedleMat.map = pineNeedleTex;
      azaleaMat.map = shrubGreenTex;
      shrubGreenMat.map = shrubGreenTex;
    } else {
      const winterTwig = getSeasonalTex('winterTwig', () => createWinterSnowTwigTexture(805));
      const winterPine = getSeasonalTex('winterPine', () => createWinterPineNeedleTexture(806));
      sakuraMat.map = winterTwig;
      mapleMat.map = winterTwig;
      pineNeedleMat.map = winterPine;
      azaleaMat.map = winterPine;
      shrubGreenMat.map = winterPine;
    }

    sakuraMat.needsUpdate = true;
    mapleMat.needsUpdate = true;
    pineNeedleMat.needsUpdate = true;
    azaleaMat.needsUpdate = true;
    shrubGreenMat.needsUpdate = true;

    if (heroInst) heroInst.visible = seasonId === 'spring';

    allSakuraClusters.forEach((pt, idx) => {
      const baseC = pal[Math.floor(cRng() * pal.length)];
      col.copy(baseC).multiplyScalar(0.84 + pt.outer * 0.18);
      sakuraInst.setColorAt(idx, col);
    });
    sakuraInst.instanceColor.needsUpdate = true;

    allMapleClusters.forEach((pt, idx) => {
      if (seasonId === 'autumn') {
        col.setRGB(pt.shade * (0.96 + cRng() * 0.10), pt.shade * (0.90 + cRng() * 0.14), pt.shade * (0.82 + cRng() * 0.12));
      } else if (seasonId === 'winter') {
        col.setRGB(pt.shade * 0.95, pt.shade * 0.98, pt.shade * 1.02);
      } else {
        col.setRGB(pt.shade * (0.90 + cRng() * 0.16), pt.shade * (0.94 + cRng() * 0.12), pt.shade * (0.84 + cRng() * 0.14));
      }
      mapleInst.setColorAt(idx, col);
    });
    mapleInst.instanceColor.needsUpdate = true;
  }

  function applySeasonalTints(sakuraTint, mapleTint, pineTint, shrubTint) {
    sakuraMat.color.copy(sakuraTint);
    mapleMat.color.copy(mapleTint);
    pineNeedleMat.color.copy(pineTint);
    azaleaMat.color.copy(shrubTint);
    shrubGreenMat.color.copy(shrubTint);
  }

  const bloomShrubs = shrubSpecs
    .filter((sh) => sh.bloom)
    .map((sh) => ({
      x: sh.x,
      y: getTerrainHeight(sh.x, sh.z) + sh.r * 0.65,
      z: sh.z,
      r: sh.r,
    }));

  return { group: root, petalSpawnZones, branchPerches, bloomShrubs, setSeason, applySeasonalTints };
}
