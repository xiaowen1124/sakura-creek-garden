import * as THREE from 'three';
import { createRng, getCreekCenterX, getCreekHalfWidth, getTerrainHeight } from './layout.js';
import { createKoiTexture } from '../textures/materialTextures.js';

// Sculpt an organic fusiform 3D Japanese Koi body geometry along Z (-0.5 nose to +0.5 tail)
function createKoiBodyGeometry() {
  const lenSegs = 22;
  const radSegs = 14;
  const geo = new THREE.BufferGeometry();
  const verts = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= lenSegs; iz++) {
    const t = iz / lenSegs; // 0 = snout, 1 = tail base
    const z = (t - 0.36) * 0.88; // centered slightly forward

    // Authentic Nishikigoi profile: broad shoulders around t = 0.24, graceful taper to caudal peduncle
    let rx, ry;
    if (t < 0.25) {
      const k = t / 0.25;
      rx = Math.pow(Math.sin(k * Math.PI * 0.5), 0.72) * 0.105;
      ry = Math.pow(Math.sin(k * Math.PI * 0.5), 0.68) * 0.118;
    } else {
      const k = (t - 0.25) / 0.75;
      rx = (1 - Math.pow(k, 1.25)) * 0.105 + 0.014;
      ry = (1 - Math.pow(k, 1.35)) * 0.118 + 0.022;
    }
    const dorsalShift = Math.sin(t * Math.PI) * 0.015;

    for (let ir = 0; ir <= radSegs; ir++) {
      const u = ir / radSegs;
      const a = u * Math.PI * 2;
      const x = Math.sin(a) * rx;
      // Slightly fuller dorsal back, gently flattened ventral belly
      const cy = Math.cos(a);
      const y = (cy > 0 ? cy * ry : cy * ry * 0.78) + dorsalShift;
      verts.push(x, y, z);
      uvs.push(u, t);
    }
  }

  for (let iz = 0; iz < lenSegs; iz++) {
    for (let ir = 0; ir < radSegs; ir++) {
      const a = iz * (radSegs + 1) + ir;
      const b = a + 1;
      const c = a + (radSegs + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createTailFinGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.028);
  shape.quadraticCurveTo(0.12, 0.12, 0.26, 0.14);
  shape.quadraticCurveTo(0.20, 0.04, 0.15, 0.0);
  shape.quadraticCurveTo(0.20, -0.04, 0.26, -0.14);
  shape.quadraticCurveTo(0.12, -0.12, 0, -0.028);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 8);
  // Orient vertically along +Z from tail peduncle
  geo.rotateY(-Math.PI / 2);
  geo.translate(0, 0.0, 0.54);
  return geo;
}

function createPectoralFinGeometry(side = 1) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.06 * side, 0.02, 0.16 * side, -0.02, 0.17 * side, -0.12);
  shape.bezierCurveTo(0.12 * side, -0.17, 0.04 * side, -0.14, 0, -0.08);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateX(Math.PI / 2 + 0.15);
  geo.translate(side * 0.075, -0.032, -0.10);
  return geo;
}

function createDorsalFinGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.08, 0);
  shape.quadraticCurveTo(0.04, 0.11, 0.24, 0.085);
  shape.quadraticCurveTo(0.19, 0.02, 0.22, 0);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 6);
  geo.rotateY(-Math.PI / 2);
  geo.translate(0, 0.105, 0.05);
  return geo;
}

// Apply graceful sinusoidal swimming undulation in the vertex shader
function applyKoiSwimShader(material, swimUniform) {
  material.customProgramCacheKey = () => `koi_swim_${swimUniform.id}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwimPhase = swimUniform.phase;
    shader.uniforms.uSwimAmp = swimUniform.amp;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSwimPhase;
        uniform float uSwimAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // z runs from ~-0.32 (nose) to +0.80 (tail tip)
        float bodyT = clamp((transformed.z + 0.30) / 1.05, 0.0, 1.0);
        float bend = sin(uSwimPhase - bodyT * 4.4) * bodyT * bodyT * uSwimAmp;
        transformed.x += bend;`
      );
  };
}

export function buildKoiSchool() {
  const group = new THREE.Group();
  group.name = 'KoiSchool';

  const bodyGeo = createKoiBodyGeometry();
  const tailGeo = createTailFinGeometry();
  const pecLGeo = createPectoralFinGeometry(-1);
  const pecRGeo = createPectoralFinGeometry(1);
  const dorsalGeo = createDorsalFinGeometry();
  const eyeGeo = new THREE.SphereGeometry(0.015, 8, 8);
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#111111', roughness: 0.1 });

  const configs = [
    { variant: 'kohaku', scale: 0.92, zMin: -5.5, zMax: 5.8, lane: -0.35, speed: 0.72, depth: -0.30 },
    { variant: 'sanke', scale: 0.85, zMin: -7.0, zMax: 4.2, lane: 0.38, speed: 0.65, depth: -0.34 },
    { variant: 'yamabuki', scale: 0.88, zMin: -4.2, zMax: 7.4, lane: 0.08, speed: 0.68, depth: -0.28 },
    { variant: 'tancho', scale: 0.82, zMin: -9.5, zMax: 1.5, lane: -0.25, speed: 0.58, depth: -0.32 },
    { variant: 'showa', scale: 0.78, zMin: -3.2, zMax: 6.5, lane: -0.52, speed: 0.74, depth: -0.36 },
    { variant: 'kohaku', scale: 0.74, zMin: -11.5, zMax: -1.5, lane: 0.28, speed: 0.62, depth: -0.29 },
    { variant: 'sanke', scale: 0.80, zMin: -2.0, zMax: 8.6, lane: 0.44, speed: 0.66, depth: -0.31 },
    { variant: 'kohaku', scale: 0.70, zMin: -8.2, zMax: 3.4, lane: -0.10, speed: 0.70, depth: -0.35 },
  ];

  const rng = createRng(777);
  const fishes = [];

  configs.forEach((cfg, idx) => {
    const fishGroup = new THREE.Group();
    const swimUniform = {
      id: idx,
      phase: { value: rng() * Math.PI * 2 },
      amp: { value: 0.11 },
    };

    const tex = createKoiTexture(cfg.variant, 700 + idx * 17);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.28,
      metalness: 0.08,
    });
    applyKoiSwimShader(bodyMat, swimUniform);

    const finColor = cfg.variant === 'yamabuki' ? '#fce59d' : '#f9f3eb';
    const finMat = new THREE.MeshStandardMaterial({
      color: finColor,
      transparent: true,
      opacity: 0.76,
      roughness: 0.35,
      side: THREE.DoubleSide,
    });
    applyKoiSwimShader(finMat, swimUniform);

    const body = new THREE.Mesh(bodyGeo, bodyMat);
    const tail = new THREE.Mesh(tailGeo, finMat);
    const pecL = new THREE.Mesh(pecLGeo, finMat);
    const pecR = new THREE.Mesh(pecRGeo, finMat);
    const dorsal = new THREE.Mesh(dorsalGeo, finMat);

    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.068, 0.025, -0.23);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.068, 0.025, -0.23);

    fishGroup.add(body, tail, pecL, pecR, dorsal, eyeL, eyeR);
    fishGroup.scale.setScalar(cfg.scale);

    const startZ = cfg.zMin + rng() * (cfg.zMax - cfg.zMin);
    const startX = getCreekCenterX(startZ) + cfg.lane * getCreekHalfWidth(startZ) * 0.65;
    fishGroup.position.set(startX, cfg.depth, startZ);

    group.add(fishGroup);

    fishes.push({
      mesh: fishGroup,
      swimUniform,
      cfg,
      pos: new THREE.Vector2(startX, startZ),
      heading: rng() * Math.PI * 2,
      phaseOffset: rng() * Math.PI * 2,
      orbitT: rng() * Math.PI * 2,
      curSpeed: cfg.speed,
      attractTimer: 0,
      attractTarget: new THREE.Vector2(),
    });
  });

  function attractTo(worldX, worldZ) {
    for (const f of fishes) {
      const dist = Math.hypot(f.pos.x - worldX, f.pos.y - worldZ);
      if (dist < 6.5) {
        f.attractTarget.set(worldX, worldZ);
        f.attractTimer = 4.2;
      }
    }
  }

  function update(dt, elapsed) {
    for (const f of fishes) {
      const { cfg } = f;
      f.orbitT += dt * cfg.speed * 0.19;

      // Default graceful figure-8 loop inside the koi's territory along the curved creek
      const zCenter = (cfg.zMin + cfg.zMax) * 0.5;
      const zSpan = (cfg.zMax - cfg.zMin) * 0.48;
      const desiredZ = zCenter + Math.sin(f.orbitT + f.phaseOffset) * zSpan;
      const creekX = getCreekCenterX(desiredZ);
      const creekHW = getCreekHalfWidth(desiredZ) * 0.62;
      const desiredX = creekX + Math.sin(f.orbitT * 2.0 + f.phaseOffset) * creekHW * 0.72 + cfg.lane * creekHW * 0.35;

      let tx = desiredX;
      let tz = desiredZ;
      let targetSpeed = cfg.speed;

      // Respond gracefully to recent water clicks
      if (f.attractTimer > 0) {
        f.attractTimer -= dt;
        const dAttract = Math.hypot(f.attractTarget.x - f.pos.x, f.attractTarget.y - f.pos.y);
        if (dAttract > 0.55) {
          tx = f.attractTarget.x;
          tz = f.attractTarget.y;
          targetSpeed = cfg.speed * 1.38;
        }
      }

      const dx = tx - f.pos.x;
      const dz = tz - f.pos.y;
      const desiredHeading = Math.atan2(dx, dz);

      // Smooth shortest-angle steering
      let diff = desiredHeading - f.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      f.heading += diff * Math.min(1, dt * 1.8);

      f.curSpeed += (targetSpeed - f.curSpeed) * Math.min(1, dt * 2.5);
      f.pos.x += Math.sin(f.heading) * f.curSpeed * dt;
      f.pos.y += Math.cos(f.heading) * f.curSpeed * dt;

      // Clamp softly inside deep creek channel so fish never beach on banks
      const cxNow = getCreekCenterX(f.pos.y);
      const maxOffset = Math.max(0.5, getCreekHalfWidth(f.pos.y) - 0.65);
      const relX = f.pos.x - cxNow;
      if (Math.abs(relX) > maxOffset) {
        f.pos.x = cxNow + Math.sign(relX) * maxOffset;
      }

      // Keep fish cleanly between riverbed and water surface
      const bedY = getTerrainHeight(f.pos.x, f.pos.y);
      const swimY = Math.max(bedY + 0.16, Math.min(-0.18, cfg.depth + Math.sin(elapsed * 0.9 + f.phaseOffset) * 0.04));

      f.mesh.position.set(f.pos.x, swimY, f.pos.y);
      // Nose points along -Z in local geometry, so rotate by heading + PI
      f.mesh.rotation.y = f.heading + Math.PI;
      f.mesh.rotation.z = -diff * 0.18;

      // Tail undulation cadence scales with speed
      f.swimUniform.phase.value += dt * (4.8 + f.curSpeed * 4.5);
      f.swimUniform.amp.value = 0.095 + f.curSpeed * 0.05;
    }
  }

  return { group, update, attractTo };
}
