import * as THREE from 'three';
import {
  WATER_Y,
  createRng,
  getCreekCenterX,
  getCreekHalfWidth,
  getCreekSignedDist,
  getCreekTangent,
  getTerrainHeight,
} from './layout.js';
import { getBridgeDeckY } from './architecture.js';
import { createSakuraPetalTexture } from '../textures/botanicalTextures.js';

/**
 * Create a genuinely sculpted 3D double-curved sakura petal mesh:
 * - Cupped lengthwise + delicately upturned outer margins + subtle organic twist
 * - Mapped cleanly to the 512px notched sakura petal texture (樱瓣缺口 + 渐变花脉)
 */
function createSculptedSakuraPetalGeo(size = 0.085) {
  const geo = new THREE.PlaneGeometry(size, size * 1.18, 3, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (size * 0.5); // -1..1
    const ny = y / (size * 0.59); // -1..1
    // Natural boat-cup curve + delicate twist so catching sunlight looks unmistakably real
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

  const petalTex = createSakuraPetalTexture();
  const petalGeo = createSculptedSakuraPetalGeo(0.092);

  const petalMat = new THREE.MeshStandardMaterial({
    map: petalTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.48,
    metalness: 0.0,
    emissive: new THREE.Color('#f6cdd8'),
    emissiveIntensity: 0.14,
  });

  const palette = [
    new THREE.Color('#fff5f8'),
    new THREE.Color('#fddde7'),
    new THREE.Color('#f9c6d6'),
    new THREE.Color('#ffeef4'),
    new THREE.Color('#f4b4c8'),
  ];

  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. 720 AERODYNAMIC FALLING & FLUTTERING 3D SAKURA PETALS (飘落樱瓣)
  // =========================================================================
  const maxFalling = 720;
  const fallingMesh = new THREE.InstancedMesh(petalGeo, petalMat, maxFalling);
  fallingMesh.frustumCulled = false;

  const falling = [];
  const spawnZones = petalSpawnZones && petalSpawnZones.length > 0
    ? petalSpawnZones
    : [{ center: new THREE.Vector3(-4, 5, 1), radius: 4 }];

  function resetFallingPetal(p, randomizeY = false) {
    // Weighted toward the 3 foreground/midground hero sakura trees
    const zoneIdx = rng() < 0.78 ? Math.floor(rng() * Math.min(3, spawnZones.length)) : Math.floor(rng() * spawnZones.length);
    const zone = spawnZones[zoneIdx];
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * zone.radius * 1.15;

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
  }

  for (let i = 0; i < maxFalling; i++) {
    const p = {};
    resetFallingPetal(p, true);
    falling.push(p);
    fallingMesh.setColorAt(i, palette[Math.floor(rng() * palette.length)]);
  }
  fallingMesh.instanceColor.needsUpdate = true;
  root.add(fallingMesh);

  // =========================================================================
  // 2. 280 FLOATING WATER PETALS DRIFTING DOWNSTREAM (落花逐流水)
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
    floatingMesh.setColorAt(i, palette[Math.floor(rng() * palette.length)]);
  }
  floatingMesh.instanceColor.needsUpdate = true;
  root.add(floatingMesh);

  // =========================================================================
  // 3. 340 RESTING FALLEN PETALS ON BRIDGE PLANKS, STONES & MOSS BANKS (落英)
  // =========================================================================
  const restCount = 340;
  const restingMesh = new THREE.InstancedMesh(petalGeo, petalMat, restCount);
  for (let i = 0; i < restCount; i++) {
    let x, y, z;
    if (i < 65) {
      // Gently scattered along the arched red bridge planks & edges
      x = (rng() * 2 - 1) * 3.15;
      z = (rng() * 2 - 1) * 0.92;
      y = getBridgeDeckY(x) + 0.055;
    } else {
      // Scattered organically under the foreground & cottage sakura canopies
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

    dummy.position.set(x, y, z);
    dummy.rotation.set(-Math.PI * 0.5 + (rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    const sc = 0.65 + rng() * 0.65;
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    restingMesh.setMatrixAt(i, dummy.matrix);
    restingMesh.setColorAt(i, palette[Math.floor(rng() * palette.length)]);
  }
  restingMesh.instanceMatrix.needsUpdate = true;
  restingMesh.instanceColor.needsUpdate = true;
  root.add(restingMesh);

  // Frame update: drives fluttering aerodynamic flight & downstream creek drift
  function update(dt, elapsed, windStrength = 1.0, petalDensity = 1.0) {
    const activeFalling = Math.max(40, Math.min(maxFalling, Math.round(maxFalling * 0.55 * petalDensity)));
    fallingMesh.count = activeFalling;

    const gustX = (0.38 + Math.sin(elapsed * 0.45) * 0.22 + Math.cos(elapsed * 1.05) * 0.14) * windStrength;
    const gustZ = (0.14 + Math.cos(elapsed * 0.37) * 0.16) * windStrength;

    for (let i = 0; i < activeFalling; i++) {
      const p = falling[i];
      const flutter = Math.sin(elapsed * p.swayFreq + p.phase);
      const flutterCos = Math.cos(elapsed * p.swayFreq * 0.85 + p.phase);

      // Horizontal fluttering glide + spring breeze carry
      p.x += (gustX + flutter * p.swayAmp * 0.55) * dt;
      p.z += (gustZ + flutterCos * p.swayAmp * 0.42) * dt;
      // Gently slowed vertical descent on flutter peaks (authentic falling leaf lift!)
      const lift = Math.max(-0.18, flutter * 0.16 * windStrength);
      p.y -= Math.max(0.08, p.fallSpeed - lift) * dt;

      p.rx += (p.vrx + flutter * 1.1) * dt;
      p.ry += (p.vry + windStrength * 0.45) * dt;
      p.rz += (p.vrz + flutterCos * 1.2) * dt;

      // Reset cleanly when reaching water or mossy terrain
      const floorY = Math.max(WATER_Y + 0.04, getTerrainHeight(p.x, p.z) + 0.05);
      if (p.y <= floorY || p.x > 16 || p.x < -16 || p.z > 15 || p.z < -22) {
        resetFallingPetal(p, false);
      }

      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      fallingMesh.setMatrixAt(i, dummy.matrix);
    }
    fallingMesh.instanceMatrix.needsUpdate = true;

    // Update downstream floating water petals
    const activeFloating = Math.max(45, Math.min(floatCount, Math.round(floatCount * 0.65 * petalDensity)));
    floatingMesh.count = activeFloating;
    const flowBase = 0.24 + windStrength * 0.08;

    for (let i = 0; i < activeFloating; i++) {
      const fp = floating[i];
      const tang = getCreekTangent(fp.z);
      fp.z += tang.z * flowBase * fp.speedMult * dt;

      const cx = getCreekCenterX(fp.z);
      const hw = getCreekHalfWidth(fp.z);
      // Gently steer petal along curved stream lane with tiny natural eddy wobble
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
      dummy.scale.setScalar(fp.scale);
      dummy.updateMatrix();
      floatingMesh.setMatrixAt(i, dummy.matrix);
    }
    floatingMesh.instanceMatrix.needsUpdate = true;
  }

  return { group: root, petalMat, update };
}
