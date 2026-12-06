import * as THREE from 'three';
import {
  LANDMARKS,
  WATER_Y,
  createRng,
  getCreekCenterX,
  getCreekHalfWidth,
  getCreekSignedDist,
  getCreekTangent,
  getTerrainHeight,
} from './layout.js';
import { getBridgeDeckY } from './architecture.js';
import { createFallingMapleLeafTexture, createSakuraPetalTexture } from '../textures/botanicalTextures.js';

/**
 * Create a genuinely sculpted 3D double-curved organic petal / leaf mesh:
 * - Cupped lengthwise + delicately upturned outer margins + subtle organic twist
 * - Maps seamlessly to either the 512px notched sakura petal or 7-lobed autumn maple leaf!
 */
function createSculptedPetalLeafGeo(size = 0.092) {
  const geo = new THREE.PlaneGeometry(size, size * 1.18, 3, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (size * 0.5);
    const ny = y / (size * 0.59);
    const cup = (nx * nx) * size * 0.22 - (1 - ny * ny) * size * 0.16;
    const twist = nx * ny * size * 0.08;
    pos.setZ(i, cup + twist);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildSakuraPetalSystem(petalSpawnZones) {
  const root = new THREE.Group();
  root.name = 'SakuraPetals';
  const rng = createRng(9527);

  const sakuraPetalTex = createSakuraPetalTexture();
  const autumnLeafTex = createFallingMapleLeafTexture();
  const petalGeo = createSculptedPetalLeafGeo(0.092);

  const petalMat = new THREE.MeshStandardMaterial({
    map: sakuraPetalTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.48,
    metalness: 0.0,
    emissive: new THREE.Color('#f6cdd8'),
    emissiveIntensity: 0.14,
  });

  const seasonPalettes = {
    spring: [
      new THREE.Color('#fff5f8'),
      new THREE.Color('#fddde7'),
      new THREE.Color('#f9c6d6'),
      new THREE.Color('#ffeef4'),
      new THREE.Color('#f4b4c8'),
    ],
    summer: [
      new THREE.Color('#74b24e'),
      new THREE.Color('#8bc45a'),
      new THREE.Color('#5a9840'),
      new THREE.Color('#a4d46c'),
    ],
    autumn: [
      new THREE.Color('#ff5e3a'),
      new THREE.Color('#ff9a38'),
      new THREE.Color('#ffcf4a'),
      new THREE.Color('#e03b2a'),
      new THREE.Color('#f57c2e'),
    ],
    winter: [new THREE.Color('#ffffff')],
  };

  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. 720 AERODYNAMIC FALLING 3D PETALS / AUTUMN MAPLE LEAVES
  // =========================================================================
  const maxFalling = 720;
  const fallingMesh = new THREE.InstancedMesh(petalGeo, petalMat, maxFalling);
  fallingMesh.frustumCulled = false;

  const falling = [];
  const spawnZones = petalSpawnZones && petalSpawnZones.length > 0
    ? petalSpawnZones
    : [{ center: new THREE.Vector3(-4, 5, 1), radius: 4 }];

  function resetFallingPetal(p, randomizeY = false) {
    const zoneIdx = rng() < 0.78 ? Math.floor(rng() * Math.min(3, spawnZones.length)) : Math.floor(rng() * spawnZones.length);
    const zone = spawnZones[zoneIdx];
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * zone.radius * 1.18;

    p.x = zone.center.x + Math.cos(a) * r;
    p.z = zone.center.z + Math.sin(a) * r;
    p.y = randomizeY
      ? 0.4 + rng() * (zone.center.y + 1.8)
      : zone.center.y + (rng() - 0.35) * 2.2;

    p.fallSpeed = 0.28 + rng() * 0.34;
    p.swayFreq = 1.1 + rng() * 1.4;
    p.swayAmp = 0.32 + rng() * 0.52;
    p.phase = rng() * Math.PI * 2;
    p.rx = rng() * Math.PI * 2;
    p.ry = rng() * Math.PI * 2;
    p.rz = rng() * Math.PI * 2;
    p.vrx = (rng() - 0.5) * 2.4;
    p.vry = (rng() - 0.5) * 2.1;
    p.vrz = (rng() - 0.5) * 2.6;
    p.scale = 0.68 + rng() * 0.72;
    p.floorY = Math.max(WATER_Y + 0.04, getTerrainHeight(p.x, p.z) + 0.05);
  }

  for (let i = 0; i < maxFalling; i++) {
    const p = {};
    resetFallingPetal(p, true);
    falling.push(p);
  }
  root.add(fallingMesh);

  // =========================================================================
  // 2. 280 FLOATING WATER PETALS / AUTUMN LEAVES DRIFTING DOWNSTREAM
  // =========================================================================
  const floatCount = 280;
  const floatingMesh = new THREE.InstancedMesh(petalGeo, petalMat, floatCount);
  floatingMesh.frustumCulled = false;

  const floating = [];
  for (let i = 0; i < floatCount; i++) {
    const z = -19 + rng() * 31;
    const lane = (rng() * 2 - 1) * 0.86;
    const cx = getCreekCenterX(z);
    const hw = getCreekHalfWidth(z);
    floating.push({
      x: cx + lane * hw,
      z,
      lane,
      speedMult: 0.55 + (1 - Math.abs(lane)) * 0.72 + rng() * 0.25,
      rotY: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 0.45,
      scale: 0.72 + rng() * 0.68,
      phase: rng() * Math.PI * 2,
    });
  }
  root.add(floatingMesh);

  // =========================================================================
  // 3. 340 RESTING FALLEN PETALS / LEAVES ON BRIDGE PLANKS & MOSS BANKS
  // =========================================================================
  const restCount = 340;
  const restingMesh = new THREE.InstancedMesh(petalGeo, petalMat, restCount);
  const restEntries = [];
  for (let i = 0; i < restCount; i++) {
    let x, y, z;
    if (i < 65) {
      x = (rng() * 2 - 1) * 3.15;
      z = (rng() * 2 - 1) * 0.92;
      y = getBridgeDeckY(x) + 0.055;
    } else {
      const zone = spawnZones[i % Math.min(3, spawnZones.length)];
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * (zone.radius + 1.4);
      x = zone.center.x + Math.cos(a) * r;
      z = zone.center.z + Math.sin(a) * r;
      if (getCreekSignedDist(x, z) < 0.2) {
        x += (x < getCreekCenterX(z) ? -1.4 : 1.4);
      }
      y = getTerrainHeight(x, z) + 0.025;
    }

    restEntries.push({
      x,
      y,
      z,
      rx: -Math.PI * 0.5 + (rng() - 0.5) * 0.25,
      ry: rng() * Math.PI * 2,
      rz: (rng() - 0.5) * 0.25,
      scale: 0.65 + rng() * 0.65,
    });
  }
  root.add(restingMesh);

  let seasonScaleMult = 1.0;
  let seasonFallingFactor = 1.0;
  let seasonFloatingFactor = 1.0;

  function setSeason(seasonId) {
    const pal = seasonPalettes[seasonId] || seasonPalettes.spring;
    const cRng = createRng(9527 + seasonId.charCodeAt(0) * 19);

    if (seasonId === 'spring') {
      petalMat.map = sakuraPetalTex;
      petalMat.emissive.set('#f6cdd8');
      seasonScaleMult = 1.0;
      seasonFallingFactor = 1.0;
      seasonFloatingFactor = 1.0;
      restingMesh.visible = true;
    } else if (seasonId === 'summer') {
      petalMat.map = autumnLeafTex;
      petalMat.emissive.set('#4c7a36');
      seasonScaleMult = 1.08;
      seasonFallingFactor = 0.24;
      seasonFloatingFactor = 0.22;
      restingMesh.visible = false;
    } else if (seasonId === 'autumn') {
      petalMat.map = autumnLeafTex;
      petalMat.emissive.set('#b8441e');
      seasonScaleMult = 1.62;
      seasonFallingFactor = 0.88;
      seasonFloatingFactor = 0.85;
      restingMesh.visible = true;
    } else {
      // Winter: snowflakes from weather.js take center stage; fallen spring petals hidden under snow
      petalMat.map = sakuraPetalTex;
      seasonScaleMult = 1.0;
      seasonFallingFactor = 0.0;
      seasonFloatingFactor = 0.0;
      restingMesh.visible = false;
    }
    petalMat.needsUpdate = true;

    for (let i = 0; i < maxFalling; i++) {
      fallingMesh.setColorAt(i, pal[Math.floor(cRng() * pal.length)]);
    }
    fallingMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < floatCount; i++) {
      floatingMesh.setColorAt(i, pal[Math.floor(cRng() * pal.length)]);
    }
    floatingMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < restCount; i++) {
      const re = restEntries[i];
      dummy.position.set(re.x, re.y, re.z);
      dummy.rotation.set(re.rx, re.ry, re.rz);
      dummy.scale.setScalar(re.scale * seasonScaleMult);
      dummy.updateMatrix();
      restingMesh.setMatrixAt(i, dummy.matrix);
      restingMesh.setColorAt(i, pal[Math.floor(cRng() * pal.length)]);
    }
    restingMesh.instanceMatrix.needsUpdate = true;
    restingMesh.instanceColor.needsUpdate = true;
  }

  setSeason('spring');

  function update(dt, elapsed, windStrength = 1.0, petalDensity = 1.0) {
    const activeFalling = seasonFallingFactor <= 0.01
      ? 0
      : Math.max(20, Math.min(maxFalling, Math.round(maxFalling * 0.55 * petalDensity * seasonFallingFactor)));
    fallingMesh.visible = activeFalling > 0;
    fallingMesh.count = activeFalling;

    if (activeFalling > 0) {
      const gustX = (0.38 + Math.sin(elapsed * 0.45) * 0.22 + Math.cos(elapsed * 1.05) * 0.14) * windStrength;
      const gustZ = (0.14 + Math.cos(elapsed * 0.37) * 0.16) * windStrength;
      const wh = LANDMARKS.walkinHouse;
      const whCos = Math.cos(wh.rotY);
      const whSin = Math.sin(wh.rotY);

      for (let i = 0; i < activeFalling; i++) {
        const p = falling[i];
        const flutter = Math.sin(elapsed * p.swayFreq + p.phase);
        const flutterCos = Math.cos(elapsed * p.swayFreq * 0.85 + p.phase);

        p.x += (gustX + flutter * p.swayAmp * 0.55) * dt;
        p.z += (gustZ + flutterCos * p.swayAmp * 0.42) * dt;
        const lift = Math.max(-0.18, flutter * 0.16 * windStrength);
        p.y -= Math.max(0.08, p.fallSpeed - lift) * dt;

        p.rx += (p.vrx + flutter * 1.1) * dt;
        p.ry += (p.vry + windStrength * 0.45) * dt;
        p.rz += (p.vrz + flutterCos * 1.2) * dt;

        // Only query multi-octave terrain height when petal descends near its cached ground elevation!
        if (p.y < p.floorY + 0.75) {
          p.floorY = Math.max(WATER_Y + 0.04, getTerrainHeight(p.x, p.z) + 0.05);
        }
        // Keep falling petals from drifting indoors through the Walk-in House walls/roof
        const hdx = p.x - wh.x;
        const hdz = p.z - wh.z;
        const hlx = hdx * whCos - hdz * whSin;
        const hlz = hdx * whSin + hdz * whCos;
        const insideHouse = Math.abs(hlx) < 5.0 && Math.abs(hlz) < 4.1 && p.y < wh.padY + 4.5;
        if (insideHouse || p.y <= p.floorY || p.x > 38 || p.x < -46 || p.z > 24 || p.z < -36) {
          resetFallingPetal(p, false);
        }

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.rz);
        dummy.scale.setScalar(p.scale * seasonScaleMult);
        dummy.updateMatrix();
        fallingMesh.setMatrixAt(i, dummy.matrix);
      }
      fallingMesh.instanceMatrix.needsUpdate = true;
    }

    const activeFloating = seasonFloatingFactor <= 0.01
      ? 0
      : Math.max(18, Math.min(floatCount, Math.round(floatCount * 0.65 * petalDensity * seasonFloatingFactor)));
    floatingMesh.visible = activeFloating > 0;
    floatingMesh.count = activeFloating;

    if (activeFloating > 0) {
      const flowBase = 0.24 + windStrength * 0.08;
      for (let i = 0; i < activeFloating; i++) {
        const fp = floating[i];
        const tang = getCreekTangent(fp.z);
        fp.z += tang.z * flowBase * fp.speedMult * dt;

        const cx = getCreekCenterX(fp.z);
        const hw = getCreekHalfWidth(fp.z);
        const targetX = cx + fp.lane * (hw - 0.22) + Math.sin(elapsed * 0.7 + fp.phase) * 0.08;
        fp.x += (targetX - fp.x) * Math.min(1, dt * 1.8);
        fp.rotY += fp.spin * dt;

        if (fp.z > 13.5) {
          fp.z = -18.5 - rng() * 3.0;
          fp.lane = (rng() * 2 - 1) * 0.84;
          fp.x = getCreekCenterX(fp.z) + fp.lane * (getCreekHalfWidth(fp.z) - 0.25);
        }

        const waveY = WATER_Y + 0.014 + Math.sin(elapsed * 1.8 + fp.phase) * 0.005;
        dummy.position.set(fp.x, waveY, fp.z);
        dummy.rotation.set(-Math.PI * 0.5 + Math.sin(elapsed * 1.5 + fp.phase) * 0.06, fp.rotY, Math.cos(elapsed * 1.3 + fp.phase) * 0.05);
        dummy.scale.setScalar(fp.scale * seasonScaleMult);
        dummy.updateMatrix();
        floatingMesh.setMatrixAt(i, dummy.matrix);
      }
      floatingMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return { group: root, petalMat, setSeason, update };
}
