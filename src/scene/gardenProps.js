import * as THREE from 'three';
import {
  LANDMARKS,
  STEPPING_STONES,
  WATER_Y,
  createRng,
  fbm2D,
  getCreekCenterX,
  getCreekHalfWidth,
  getTerrainHeight,
  smoothstep,
} from './layout.js';
import { createGraniteTextures, createSoftMistTexture } from '../textures/materialTextures.js';
import { applySnowCapShader } from './weather.js';
import { batchStaticMeshes } from './perfUtils.js';

// Sculpt an organic mossy garden boulder with smooth multi-octave displacement and upward-facing moss mask
function createMossyBoulderGeometry(rx, ry, rz, seed) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = fbm2D(v.x * 1.45 + seed, v.z * 1.45 - seed * 0.7, 3);
    const n2 = fbm2D(v.y * 2.1 + seed * 1.3, v.x * 2.1 + v.z * 1.6, 2);
    const disp = 0.76 + n1 * 0.36 + (n2 - 0.5) * 0.14;
    // Slightly flatten bottom so rocks seat firmly into terrain
    const yScale = v.y < 0 ? 0.68 : 1.0;
    pos.setXYZ(i, v.x * rx * disp, v.y * ry * disp * yScale, v.z * rz * disp);
  }
  geo.computeVertexNormals();

  // Paint vertex colors: granite sides + dark damp base + lush velvet emerald moss cap on top faces
  const norm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const cRock = new THREE.Color('#808479');
  const cDarkBase = new THREE.Color('#474c43');
  const cMoss = new THREE.Color('#5a783a');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = norm.getY(i);
    const py = pos.getY(i);
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    const mNoise = fbm2D(px * 1.8 + seed, pz * 1.8 - seed, 2);

    tmp.copy(cRock);
    const baseDark = 1 - smoothstep(-ry * 0.45, ry * 0.1, py);
    tmp.lerp(cDarkBase, baseDark * 0.58);

    const mossMask = smoothstep(0.42, 0.85, ny + (mNoise - 0.5) * 0.32);
    tmp.lerp(cMoss, mossMask * 0.74);

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// Sculpt a detailed Yukimi-doro (雪见灯笼) traditional Japanese stone lantern
function createYukimiLantern(stoneMat, glowMat, darkWoodMat, haloTex, scale = 1.0) {
  const group = new THREE.Group();

  // Three gracefully arched stone legs (脚) seated on a mossy base ring
  const footRing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.10, 6), stoneMat);
  footRing.position.y = 0.04;
  footRing.receiveShadow = true;
  group.add(footRing);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const legPts = [
      new THREE.Vector3(Math.cos(a) * 0.30, 0.02, Math.sin(a) * 0.30),
      new THREE.Vector3(Math.cos(a) * 0.24, 0.24, Math.sin(a) * 0.24),
      new THREE.Vector3(Math.cos(a) * 0.10, 0.44, Math.sin(a) * 0.10),
    ];
    const legCurve = new THREE.CatmullRomCurve3(legPts);
    const leg = new THREE.Mesh(new THREE.TubeGeometry(legCurve, 8, 0.068, 7, false), stoneMat);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
  }

  // Chudai (中台) hexagonal carved tray
  const chudai = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.22, 0.13, 6), stoneMat);
  chudai.position.y = 0.48;
  chudai.castShadow = true;
  chudai.receiveShadow = true;
  group.add(chudai);

  // Hibukuro (火袋) glowing hexagonal firebox + stone corner pillars + delicate lattice mullions
  const fireCore = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.34, 6), glowMat);
  fireCore.position.y = 0.72;
  group.add(fireCore);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.035, 0.38, 6), stoneMat);
    pillar.position.set(Math.cos(a) * 0.23, 0.72, Math.sin(a) * 0.23);
    pillar.castShadow = true;
    group.add(pillar);

    // Subtle wooden lattice cross-bars over firebox openings
    const midA = a + Math.PI / 6;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.016), darkWoodMat);
    bar.position.set(Math.cos(midA) * 0.20, 0.72, Math.sin(midA) * 0.20);
    bar.rotation.y = -midA + Math.PI / 2;
    group.add(bar);
  }

  // Kasa (笠) wide flared concave hexagonal umbrella roof (lathe-sculpted with 6 crisp facets)
  const kasaPts = [
    new THREE.Vector2(0.0, 0.34),
    new THREE.Vector2(0.12, 0.31),
    new THREE.Vector2(0.28, 0.22),
    new THREE.Vector2(0.48, 0.11),
    new THREE.Vector2(0.64, 0.04),
    new THREE.Vector2(0.66, 0.0),
    new THREE.Vector2(0.22, 0.0),
  ];
  const kasaGeo = new THREE.LatheGeometry(kasaPts, 6);
  const kasa = new THREE.Mesh(kasaGeo, stoneMat);
  kasa.position.y = 0.90;
  kasa.castShadow = true;
  kasa.receiveShadow = true;
  group.add(kasa);

  // Hoju (宝珠) lotus-bud finial on top
  const hojuPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.08, 0.04),
    new THREE.Vector2(0.105, 0.10),
    new THREE.Vector2(0.06, 0.18),
    new THREE.Vector2(0.0, 0.24),
  ];
  const hoju = new THREE.Mesh(new THREE.LatheGeometry(hojuPts, 10), stoneMat);
  hoju.position.y = 1.23;
  hoju.castShadow = true;
  group.add(hoju);

  // Warm candlelight PointLight + soft additive atmospheric halo sprite inside firebox
  const light = new THREE.PointLight('#ffaa4a', 0, 8.2, 1.7);
  light.position.set(0, 0.72, 0);
  group.add(light);

  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: '#ffbe66',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 0.72, 0);
  halo.scale.set(1.55, 1.55, 1);
  group.add(halo);

  group.scale.setScalar(scale);
  return { group, light, halo };
}

// Build a traditional Yotsume-gaki (四目垣) Japanese bamboo fence with nodal rings & palm-fiber twine
function buildBambooFence() {
  const group = new THREE.Group();
  group.name = 'BambooFence';

  const bambooMat = new THREE.MeshStandardMaterial({
    color: '#9c9568',
    roughness: 0.62,
    metalness: 0.04,
  });
  const nodeMat = new THREE.MeshStandardMaterial({ color: '#706a48', roughness: 0.72 });
  const twineMat = new THREE.MeshStandardMaterial({ color: '#241e19', roughness: 0.92 });

  // Fence curves along right garden edge behind tea pavilion
  const fencePts = [
    new THREE.Vector2(9.35, 3.35),
    new THREE.Vector2(10.55, 4.15),
    new THREE.Vector2(11.75, 4.95),
    new THREE.Vector2(12.95, 5.75),
    new THREE.Vector2(14.15, 6.55),
  ];

  const postPositions = [];
  for (let i = 0; i < fencePts.length; i++) {
    const p = fencePts[i];
    const y = getTerrainHeight(p.x, p.y);
    postPositions.push(new THREE.Vector3(p.x, y, p.y));

    const postH = 1.28;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, postH, 8), bambooMat);
    post.position.set(p.x, y + postH * 0.5 - 0.08, p.y);
    post.castShadow = true;
    post.receiveShadow = true;
    group.add(post);

    // Authentic bamboo nodal rings
    for (const ny of [0.22, 0.58, 0.94]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 10), nodeMat);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(p.x, y + ny, p.y);
      group.add(ring);
    }
  }

  // Two tiers of horizontal split-bamboo cross rails + criss-cross black palm twine knots
  for (let i = 0; i < postPositions.length - 1; i++) {
    const a = postPositions[i];
    const b = postPositions[i + 1];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const segLen = a.distanceTo(b) + 0.14;
    const dir = b.clone().sub(a).normalize();

    for (const hOff of [0.38, 0.90]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, segLen, 8), bambooMat);
      rail.position.set(mid.x, mid.y + hOff, mid.z);
      rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      rail.castShadow = true;
      group.add(rail);
    }

    // Center thinner vertical bamboo picket
    const picket = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 1.12, 7), bambooMat);
    picket.position.set(mid.x, mid.y + 0.52, mid.z);
    picket.castShadow = true;
    group.add(picket);

    // Black palm-fiber binding knots at joints
    for (const knotPos of [a, mid, b]) {
      for (const hOff of [0.38, 0.90]) {
        const knot = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.012, 5, 8), twineMat);
        knot.position.set(knotPos.x, knotPos.y + hOff, knotPos.z);
        knot.rotation.set(0.7, Math.atan2(dir.x, dir.z), 0.7);
        group.add(knot);
      }
    }
  }

  return group;
}

// Build an animated Shishi-odoshi (鹿威し) Japanese bamboo water rocker beside the creek
function buildShishiOdoshi(boulderMat) {
  const loc = LANDMARKS.shishiOdoshi;
  const y = getTerrainHeight(loc.x, loc.z);
  const group = new THREE.Group();
  group.name = 'ShishiOdoshi';
  group.position.set(loc.x, y, loc.z);
  group.rotation.y = 0.75;

  const bambooGreen = new THREE.MeshStandardMaterial({ color: '#6b7e48', roughness: 0.46 });
  const bambooAged = new THREE.MeshStandardMaterial({ color: '#9c925e', roughness: 0.54 });

  // Vertical bamboo water feed post & angled spout
  const feedPost = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.92, 10), bambooGreen);
  feedPost.position.set(0.32, 0.42, 0);
  feedPost.castShadow = true;
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.42, 8), bambooGreen);
  spout.position.set(0.14, 0.74, 0);
  spout.rotation.z = 1.25;
  spout.castShadow = true;
  group.add(feedPost, spout);

  // Forked pivot support stakes
  for (const sz of [-0.11, 0.11]) {
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.56, 8), bambooAged);
    stake.position.set(-0.12, 0.25, sz);
    stake.castShadow = true;
    group.add(stake);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6), bambooAged);
  axle.rotation.x = Math.PI * 0.5;
  axle.position.set(-0.12, 0.46, 0);
  group.add(axle);

  // Pivoting bamboo rocker tube
  const rockerPivot = new THREE.Group();
  rockerPivot.position.set(-0.12, 0.46, 0);
  const rockerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.040, 0.78, 10), bambooAged);
  rockerTube.rotation.z = Math.PI * 0.5;
  rockerTube.position.x = 0.05;
  rockerTube.castShadow = true;
  rockerPivot.add(rockerTube);
  group.add(rockerPivot);

  // Strike stone beneath the back end of the rocker
  const strikeStone = new THREE.Mesh(createMossyBoulderGeometry(0.16, 0.11, 0.15, 31), boulderMat);
  strikeStone.position.set(-0.42, 0.06, 0);
  group.add(strikeStone);

  // Glistening slender water trickle from spout
  const streamMat = new THREE.MeshStandardMaterial({
    color: '#d9eeec',
    transparent: true,
    opacity: 0.62,
    roughness: 0.08,
    metalness: 0.15,
  });
  const waterStream = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.36, 6), streamMat);
  waterStream.position.set(-0.04, 0.52, 0);
  group.add(waterStream);

  // World position where the bamboo tips water toward the creek for ripple triggering
  const spillWorld = new THREE.Vector3(loc.x - 0.55, WATER_Y, loc.z + 0.15);

  let prevCycle = 0;
  function update(elapsed, onTip) {
    const period = 7.6;
    const cycle = Math.floor(elapsed / period);
    const phase = (elapsed % period) / period;

    // Slowly tilts down as water fills, tips forward cleanly, then swings back and strikes the stone
    let angle;
    if (phase < 0.74) {
      angle = -0.32 + (phase / 0.74) * 0.24;
    } else if (phase < 0.84) {
      const k = (phase - 0.74) / 0.10;
      angle = -0.08 + Math.sin(k * Math.PI * 0.5) * 0.62;
    } else if (phase < 0.94) {
      const k = (phase - 0.84) / 0.10;
      angle = 0.54 - k * 0.86;
    } else {
      const k = (phase - 0.94) / 0.06;
      angle = -0.32 + Math.sin(k * Math.PI) * 0.06;
    }
    rockerPivot.rotation.z = angle;

    // Gentle shimmer in water trickle
    waterStream.scale.x = 0.85 + Math.sin(elapsed * 18) * 0.15;
    waterStream.scale.z = 0.85 + Math.cos(elapsed * 15) * 0.15;

    if (cycle !== prevCycle && phase > 0.82) {
      prevCycle = cycle;
      if (onTip) onTip(spillWorld.x, spillWorld.z);
    }
  }

  return { group, update };
}

export function buildGardenProps(envUniforms) {
  const root = new THREE.Group();
  root.name = 'GardenProps';

  const graniteTex = createGraniteTextures();
  const haloTex = createSoftMistTexture();
  const lanternStoneMat = new THREE.MeshStandardMaterial({
    map: graniteTex.map,
    bumpMap: graniteTex.bumpMap,
    bumpScale: 0.045,
    color: '#d8dbd0',
    roughness: 0.86,
  });
  const boulderMat = new THREE.MeshStandardMaterial({
    map: graniteTex.map,
    bumpMap: graniteTex.bumpMap,
    bumpScale: 0.055,
    vertexColors: true,
    roughness: 0.86,
  });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: '#f5e4bf',
    emissive: new THREE.Color('#ffaa48'),
    emissiveIntensity: 0.12,
    roughness: 0.7,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#3b2c22', roughness: 0.85 });

  // Authentic snow caps on Yukimi-doro ("snow-viewing") lantern roofs & mossy creek boulders!
  if (envUniforms) {
    applySnowCapShader(lanternStoneMat, envUniforms, { minY: 0.2, threshold: 0.42, strength: 0.96, keySuffix: 'lantern' });
    applySnowCapShader(boulderMat, envUniforms, { minY: 0.12, threshold: 0.44, strength: 0.95, keySuffix: 'boulder' });
  }

  // 1. Two sculpted Yukimi-doro stone lanterns flanking the bridge approaches
  const lanternLights = [];
  const lanternHalos = [];
  const lanternPerches = [];
  const lanternSpecs = [
    { pos: LANDMARKS.lanternLeft, rot: 0.45, scale: 1.12 },
    { pos: LANDMARKS.lanternRight, rot: -0.35, scale: 1.06 },
  ];
  for (const ls of lanternSpecs) {
    const lantern = createYukimiLantern(lanternStoneMat, lanternGlowMat, darkWoodMat, haloTex, ls.scale);
    const ly = getTerrainHeight(ls.pos.x, ls.pos.z);
    lantern.group.position.set(ls.pos.x, ly - 0.04, ls.pos.z);
    lantern.group.rotation.y = ls.rot;
    root.add(lantern.group);
    lanternLights.push(lantern.light);
    lanternHalos.push(lantern.halo);
    // Exact kasa umbrella rim perch (r=0.38, y=1.08 in local lantern space)
    const rimAngle = ls.rot + 0.7;
    lanternPerches.push(
      new THREE.Vector3(
        ls.pos.x + Math.cos(rimAngle) * 0.36 * ls.scale,
        ly - 0.04 + 1.07 * ls.scale,
        ls.pos.z + Math.sin(rimAngle) * 0.36 * ls.scale
      )
    );
  }

  // 2. Natural flat stepping stones (飞石)
  const stepMat = new THREE.MeshStandardMaterial({
    map: graniteTex.map,
    bumpMap: graniteTex.bumpMap,
    bumpScale: 0.035,
    color: '#b4b8ae',
    roughness: 0.85,
  });
  if (envUniforms) {
    applySnowCapShader(stepMat, envUniforms, { minY: 0.2, threshold: 0.65, strength: 0.72, keySuffix: 'steps' });
  }

  const rng = createRng(612);
  for (let i = 0; i < STEPPING_STONES.length; i++) {
    const s = STEPPING_STONES[i];
    const shape = new THREE.Shape();
    const pts = 14;
    for (let k = 0; k < pts; k++) {
      const a = (k / pts) * Math.PI * 2;
      const jitter = 0.88 + Math.sin(a * 3 + i * 2.1) * 0.08 + Math.cos(a * 5 - i) * 0.05;
      const px = Math.cos(a) * s.rx * jitter;
      const py = Math.sin(a) * s.rz * jitter;
      if (k === 0) shape.moveTo(px, py);
      else shape.lineTo(px, py);
    }
    shape.closePath();

    const slabGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    slabGeo.rotateX(Math.PI * 0.5);

    const slab = new THREE.Mesh(slabGeo, stepMat);
    const sy = getTerrainHeight(s.x, s.z);
    slab.position.set(s.x, sy + 0.06, s.z);
    slab.rotation.y = s.rot;
    slab.castShadow = true;
    slab.receiveShadow = true;
    root.add(slab);
  }

  // 3. Curated Sculpted Mossy Granite Boulders lining creek banks & framing the upstream gorge
  const boulderSpecs = [
    // Flanking boulders organically anchoring bridge stone abutments
    { x: -3.55, z: 1.25, rx: 0.62, ry: 0.44, rz: 0.56 },
    { x: -3.65, z: -1.25, rx: 0.68, ry: 0.48, rz: 0.58 },
    { x: 3.55, z: 1.28, rx: 0.66, ry: 0.46, rz: 0.58 },
    { x: 3.65, z: -1.28, rx: 0.62, ry: 0.44, rz: 0.54 },
    // Foreground right & left bank framing boulders
    { x: 2.85, z: 3.65, rx: 0.92, ry: 0.58, rz: 0.78 },
    { x: 3.55, z: 4.35, rx: 0.58, ry: 0.40, rz: 0.52 },
    { x: -3.25, z: 4.2, rx: 0.82, ry: 0.52, rz: 0.74 },
    { x: -2.45, z: 5.1, rx: 0.48, ry: 0.32, rz: 0.45 },
    // Upstream bridge approach & koi pool bank boulders
    { x: -3.15, z: -2.95, rx: 1.05, ry: 0.66, rz: 0.85 },
    { x: -3.85, z: -3.65, rx: 0.62, ry: 0.44, rz: 0.58 },
    { x: 2.15, z: -3.65, rx: 0.72, ry: 0.46, rz: 0.62 },
    { x: 0.55, z: -6.25, rx: 0.92, ry: 0.56, rz: 0.76 },
    { x: -0.25, z: -7.15, rx: 0.54, ry: 0.36, rz: 0.48 },
    { x: -5.25, z: -7.25, rx: 1.12, ry: 0.68, rz: 0.88 },
    { x: -6.15, z: -11.5, rx: 1.25, ry: 0.78, rz: 0.96 },
    { x: -1.65, z: -11.8, rx: 0.85, ry: 0.52, rz: 0.72 },
    // Upstream misty bend rock gorge (hides creek origin organically!)
    { x: -7.4, z: -19.5, rx: 1.85, ry: 1.15, rz: 1.45 },
    { x: -3.1, z: -21.2, rx: 1.65, ry: 1.05, rz: 1.35 },
    { x: -5.4, z: -24.5, rx: 2.25, ry: 1.45, rz: 1.75 },
    { x: -8.2, z: -23.5, rx: 1.95, ry: 1.25, rz: 1.60 },
    // Accent garden stones near pavilion & trees
    { x: 5.55, z: -1.85, rx: 0.58, ry: 0.36, rz: 0.50 },
    { x: -4.45, z: 1.15, rx: 0.54, ry: 0.34, rz: 0.46 },
    { x: 9.2, z: -2.2, rx: 0.76, ry: 0.48, rz: 0.66 },
  ];

  // Also add natural shoreline river rocks along both banks
  for (let i = 0; i < 24; i++) {
    const z = -18 + rng() * 27;
    if (Math.abs(z) < 1.55) continue; // keep clear of bridge abutments
    const side = rng() > 0.5 ? 1 : -1;
    const cx = getCreekCenterX(z);
    const hw = getCreekHalfWidth(z);
    const x = cx + side * (hw + 0.05 + rng() * 0.55);
    const s = 0.28 + rng() * 0.38;
    boulderSpecs.push({ x, z, rx: s * 1.25, ry: s * 0.75, rz: s * 1.05 });
  }

  const boulderPerches = [];
  boulderSpecs.forEach((b, idx) => {
    const geo = createMossyBoulderGeometry(b.rx, b.ry, b.rz, 10 + idx * 7.3);
    const mesh = new THREE.Mesh(geo, boulderMat);
    const by = getTerrainHeight(b.x, b.z);
    const meshY = by + b.ry * 0.22;
    const rotY = rng() * Math.PI * 2;
    mesh.position.set(b.x, meshY, b.z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);

    // Sample exact displaced vertex apex near boulder crown so frogs/birds/dragonflies sit millimeter-flush
    const posAttr = geo.attributes.position;
    let bestY = -Infinity;
    let bestLocalX = 0;
    let bestLocalZ = 0;
    for (let vi = 0; vi < posAttr.count; vi++) {
      const vx = posAttr.getX(vi);
      const vy = posAttr.getY(vi);
      const vz = posAttr.getZ(vi);
      if (Math.hypot(vx, vz) <= Math.min(b.rx, b.rz) * 0.36 && vy > bestY) {
        bestY = vy;
        bestLocalX = vx;
        bestLocalZ = vz;
      }
    }
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    boulderPerches.push({
      x: b.x + bestLocalX * c + bestLocalZ * s,
      y: meshY + (bestY > -Infinity ? bestY : b.ry * 0.85),
      z: b.z - bestLocalX * s + bestLocalZ * c,
      rx: b.rx,
      rz: b.rz,
      curatedIdx: idx,
    });
  });

  // 4. Yotsume-gaki bamboo fence along right garden boundary
  root.add(buildBambooFence());

  // 5. Animated Shishi-odoshi bamboo water fountain
  const shishi = buildShishiOdoshi(boulderMat);
  shishi.group.userData.noMerge = true;
  root.add(shishi.group);

  // Batch static boulders, stepping stones, bamboo fence & stone lantern pieces into minimal draw calls!
  batchStaticMeshes(root);

  return {
    group: root,
    lanternLights,
    lanternHalos,
    lanternGlowMat,
    boulderPerches,
    lanternPerches,
    update(elapsed, onWaterTip) {
      shishi.update(elapsed, onWaterTip);
      // Subtle organic candlelight breathing on lanterns when lit
      for (let i = 0; i < lanternLights.length; i++) {
        const l = lanternLights[i];
        const h = lanternHalos[i];
        if (l.userData.baseIntensity > 0.01) {
          const flicker = 1.0 + Math.sin(elapsed * 5.2 + i * 2.1) * 0.05 + Math.sin(elapsed * 11.7 + i) * 0.03;
          l.intensity = l.userData.baseIntensity * flicker;
          if (h) h.material.opacity = Math.min(0.62, (l.userData.baseIntensity / 4.2) * 0.52 * flicker);
        } else if (h) {
          h.material.opacity = 0;
        }
      }
    },
  };
}
