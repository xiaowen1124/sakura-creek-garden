import * as THREE from 'three';
import { LANDMARKS, getTerrainHeight } from '../scene/layout.js';
import { getBridgeDeckY } from '../scene/architecture.js';
import {
  createContactShadowTexture,
  createFurStrandDensityMap,
  createGinghamTextureSet,
} from './plushTextures.js';
import { updateFurShellLighting } from './furShells.js';
import {
  createDetailedStrawberry,
  createYierAndBubu,
} from './characterBuilder.js';
import { CharacterAnimator } from './characterAnimator.js';
import { CuteAudioEngine } from './cuteAudio.js';

// Convert a local position inside a rotated landmark (pavilion or cottage) to exact world coordinates
function localToWorld(landmark, lx, ly, lz) {
  const c = Math.cos(landmark.rotY);
  const s = Math.sin(landmark.rotY);
  return new THREE.Vector3(
    landmark.x + lx * c + lz * s,
    landmark.padY + ly,
    landmark.z - lx * s + lz * c
  );
}

// Create lightweight floating heart & sleepy-Z feedback sprites when petting or hugging
function createHeartAndDreamSprites() {
  const group = new THREE.Group();
  group.name = 'BearEmotionParticles';

  const makeHeartTex = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.translate(64, 68);
    ctx.beginPath();
    ctx.moveTo(0, 26);
    ctx.bezierCurveTo(-48, -6, -46, -46, -18, -46);
    ctx.bezierCurveTo(-4, -46, 0, -32, 0, -24);
    ctx.bezierCurveTo(0, -32, 4, -46, 18, -46);
    ctx.bezierCurveTo(46, -46, 48, -6, 0, 26);
    ctx.closePath();
    const g = ctx.createRadialGradient(-8, -14, 4, 0, 0, 48);
    g.addColorStop(0, '#ffd4e0');
    g.addColorStop(0.55, '#ff85a2');
    g.addColorStop(1, '#e8587a');
    ctx.fillStyle = g;
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const makeZTex = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.font = '700 72px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff5df';
    ctx.shadowColor = 'rgba(70, 55, 80, 0.35)';
    ctx.shadowBlur = 10;
    ctx.fillText('z', 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const heartTex = makeHeartTex();
  const zTex = makeZTex();
  const active = [];

  function spawn(tex, origin, count, isZ = false) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.copy(origin);
      sp.position.x += (Math.random() - 0.5) * 0.45;
      sp.position.y += Math.random() * 0.2;
      sp.position.z += (Math.random() - 0.5) * 0.35;
      const baseScale = isZ ? 0.22 : 0.16 + Math.random() * 0.10;
      sp.scale.setScalar(baseScale);
      sp.renderOrder = 10;
      group.add(sp);
      active.push({
        sprite: sp,
        age: 0,
        maxAge: isZ ? 2.1 : 1.5 + Math.random() * 0.45,
        vx: (Math.random() - 0.5) * 0.25,
        vy: isZ ? 0.35 : 0.55 + Math.random() * 0.3,
        vz: (Math.random() - 0.5) * 0.25,
        baseScale,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function update(dt) {
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        group.remove(p.sprite);
        p.sprite.material.dispose();
        active.splice(i, 1);
        continue;
      }
      const u = p.age / p.maxAge;
      p.sprite.position.x += (p.vx + Math.sin(p.age * 4 + p.phase) * 0.15) * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const pop = Math.sin(Math.min(1, u * 4) * Math.PI * 0.5);
      p.sprite.scale.setScalar(p.baseScale * pop * (1 + u * 0.3));
      p.sprite.material.opacity = (1 - u * u) * 0.92;
    }
  }

  return {
    group,
    emitHearts: (origin, count = 5) => spawn(heartTex, origin, count, false),
    emitDreamZ: (origin) => spawn(zTex, origin, 1, true),
    update,
  };
}

// Cozy woven pastel gingham picnic blanket + strawberry shortcake plate for the Open Lawn spot
function createLawnPicnicSet(shared) {
  const group = new THREE.Group();
  group.name = 'LawnPicnicSet';

  const gingham = createGinghamTextureSet();
  const blanketMat = new THREE.MeshStandardMaterial({
    map: gingham.map,
    bumpMap: gingham.bumpMap,
    bumpScale: 0.014,
    roughness: 0.92,
  });

  // Softly bevelled woven blanket slightly raised above lawn so grass never clips through
  const blanketGeo = new THREE.BoxGeometry(2.55, 0.028, 1.95, 12, 1, 10);
  const pos = blanketGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const edge = Math.max(Math.abs(x) / 1.275, Math.abs(z) / 0.975);
    if (edge > 0.88) {
      pos.setY(i, pos.getY(i) - (edge - 0.88) * 0.08);
    }
  }
  blanketGeo.computeVertexNormals();
  const blanket = new THREE.Mesh(blanketGeo, blanketMat);
  blanket.position.y = 0.015;
  blanket.receiveShadow = true;
  blanket.castShadow = true;
  group.add(blanket);

  // Soft cream woven border trim & subtle tassels along left/right edges
  const tasselMat = new THREE.MeshStandardMaterial({ color: '#f5ead6', roughness: 0.9 });
  for (let i = -5; i <= 5; i++) {
    for (const sx of [-1.30, 1.30]) {
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.08, 5), tasselMat);
      tassel.rotation.z = Math.PI * 0.5;
      tassel.position.set(sx, 0.012, i * 0.165);
      group.add(tassel);
    }
  }

  // Ceramic dessert plate + sculpted Japanese strawberry shortcake in front of 一二 & 布布
  const plateMat = new THREE.MeshStandardMaterial({
    map: shared.ceramicTex,
    roughness: 0.25,
    metalness: 0.04,
  });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.032, 24), plateMat);
  plate.position.set(0.0, 0.045, 0.58);
  plate.castShadow = true;
  plate.receiveShadow = true;
  group.add(plate);

  // Cake slice (sponge + whipped cream + glazed fresh strawberry on top!)
  const cakeGroup = new THREE.Group();
  cakeGroup.position.set(0.0, 0.062, 0.58);
  const creamMat = new THREE.MeshStandardMaterial({ color: '#fff9ef', roughness: 0.52 });
  const spongeMat = new THREE.MeshStandardMaterial({ color: '#f4d38d', roughness: 0.78 });
  const jamMat = new THREE.MeshStandardMaterial({ color: '#d84355', roughness: 0.35 });

  const cakeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.145, 0.11, 20), creamMat);
  cakeBase.position.y = 0.055;
  cakeBase.castShadow = true;
  const spongeBand = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.045, 20), spongeMat);
  spongeBand.position.y = 0.045;
  const jamBand = new THREE.Mesh(new THREE.CylinderGeometry(0.143, 0.143, 0.016, 20), jamMat);
  jamBand.position.y = 0.065;
  cakeGroup.add(cakeBase, spongeBand, jamBand);

  if (shared.strawberryTex) {
    const berry = createDetailedStrawberry(shared.strawberryTex);
    berry.scale.setScalar(0.85);
    berry.position.set(0, 0.145, 0);
    cakeGroup.add(berry);
  }
  group.add(cakeGroup);

  // Two cute glazed ceramic teacups flanking the cake plate
  for (const [mx, mz, col] of [[-0.42, 0.54, '#f8e6e2'], [0.42, 0.52, '#e4ece8']]) {
    const mugMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.32 });
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.11, 16), mugMat);
    mug.position.set(mx, 0.085, mz);
    mug.castShadow = true;
    const tea = new THREE.Mesh(
      new THREE.CircleGeometry(0.058, 14),
      new THREE.MeshStandardMaterial({ color: '#7a9e52', roughness: 0.22 })
    );
    tea.rotation.x = -Math.PI * 0.5;
    tea.position.set(mx, 0.132, mz);
    group.add(mug, tea);
  }

  return group;
}

// Hand-painted Sakura Diamond Kite + fluttering ribbon tail + live catenary string + wooden spool!
function createKiteAssembly() {
  const group = new THREE.Group();
  group.name = 'SakuraKiteAssembly';

  // Painted Japanese washi diamond kite texture
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fdf5e4';
  ctx.fillRect(0, 0, size, size);

  // Coral-vermilion perimeter frame & sun emblem
  ctx.strokeStyle = '#d95344';
  ctx.lineWidth = 34;
  ctx.strokeRect(22, 22, size - 44, size - 44);

  const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 175);
  g.addColorStop(0, '#f5c24c');
  g.addColorStop(0.55, '#f7a0ae');
  g.addColorStop(1, 'rgba(253, 245, 228, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(256, 256, 175, 0, Math.PI * 2);
  ctx.fill();

  // Five-petal blush sakura motif centered on kite face
  ctx.fillStyle = '#fff8fa';
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2 - Math.PI * 0.5;
    ctx.beginPath();
    ctx.ellipse(256 + Math.cos(a) * 68, 256 + Math.sin(a) * 68, 52, 34, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e5a432';
  ctx.beginPath();
  ctx.arc(256, 256, 26, 0, Math.PI * 2);
  ctx.fill();

  const kiteTex = new THREE.CanvasTexture(c);
  kiteTex.colorSpace = THREE.SRGBColorSpace;

  const kiteGroup = new THREE.Group();
  // Gently bowed diamond sail (rotated 45° square stretched vertically!)
  const sailGeo = new THREE.PlaneGeometry(0.92, 0.92, 4, 4);
  const sp = sailGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    sp.setZ(i, -(x * x + y * y) * 0.22);
  }
  sailGeo.rotateZ(Math.PI * 0.25);
  sailGeo.scale(0.86, 1.18, 1.0);
  sailGeo.computeVertexNormals();

  const sailMat = new THREE.MeshStandardMaterial({
    map: kiteTex,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.castShadow = true;
  kiteGroup.add(sail);

  // Crossed slender bamboo kite spars
  const sparMat = new THREE.MeshStandardMaterial({ color: '#8c6e46', roughness: 0.7 });
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.48, 6), sparMat);
  const crossSpar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.08, 6), sparMat);
  crossSpar.rotation.z = Math.PI * 0.5;
  crossSpar.position.y = 0.14;
  kiteGroup.add(spine, crossSpar);

  // Flowing pastel ribbon tail + 7 fluttering bow knots attached to kite bottom tip
  const tailSegments = [];
  const bowColors = ['#f28ba0', '#f5cb5c', '#69b8ae', '#f5e4c8', '#e86852', '#a8d582', '#f49cb2'];
  const bowGeo = new THREE.BoxGeometry(0.16, 0.055, 0.012);
  for (let i = 0; i < 7; i++) {
    const bow = new THREE.Mesh(
      bowGeo,
      new THREE.MeshStandardMaterial({ color: bowColors[i], roughness: 0.65, side: THREE.DoubleSide })
    );
    kiteGroup.add(bow);
    tailSegments.push(bow);
  }
  const tailLineGeo = new THREE.BufferGeometry();
  const tailLinePos = new Float32Array(8 * 3);
  tailLineGeo.setAttribute('position', new THREE.BufferAttribute(tailLinePos, 3));
  const tailLine = new THREE.Line(tailLineGeo, new THREE.LineBasicMaterial({ color: '#f5ead6' }));
  kiteGroup.add(tailLine);

  group.add(kiteGroup);

  // Dynamic curved catenary kite string (18 vertices updated live between Yier's paw spool & soaring kite!)
  const strSegs = 18;
  const strPos = new Float32Array((strSegs + 1) * 3);
  const strGeo = new THREE.BufferGeometry();
  strGeo.setAttribute('position', new THREE.BufferAttribute(strPos, 3));
  const strLine = new THREE.Line(
    strGeo,
    new THREE.LineBasicMaterial({ color: '#f7f0e2', transparent: true, opacity: 0.85 })
  );
  group.add(strLine);

  // Cute wooden kite spool held in Yier's raised left paw
  const spool = new THREE.Group();
  const spoolCore = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 10), new THREE.MeshStandardMaterial({ color: '#f5efe2', roughness: 0.8 }));
  const spoolFlangeA = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.016, 12), sparMat);
  spoolFlangeA.position.y = 0.058;
  const spoolFlangeB = spoolFlangeA.clone();
  spoolFlangeB.position.y = -0.058;
  spool.add(spoolCore, spoolFlangeA, spoolFlangeB);
  spool.rotation.z = Math.PI * 0.5;
  group.add(spool);

  const tmpKiteWorld = new THREE.Vector3();
  const tmpHandWorld = new THREE.Vector3();

  function update(elapsed, handWorldPos, kiteBaseWorld, windStrength = 1.0) {
    const wBoost = 0.7 + Math.min(1.5, windStrength) * 0.45;
    // Graceful soaring figure-8 drift high in the breeze!
    tmpKiteWorld.set(
      kiteBaseWorld.x + Math.sin(elapsed * 0.95) * 0.85 * wBoost,
      kiteBaseWorld.y + Math.sin(elapsed * 1.65) * 0.36 + 0.15 * wBoost,
      kiteBaseWorld.z + Math.cos(elapsed * 0.72) * 0.55
    );
    kiteGroup.position.copy(tmpKiteWorld);
    kiteGroup.rotation.set(
      -0.38 + Math.sin(elapsed * 1.4) * 0.10,
      -0.55 + Math.cos(elapsed * 0.95) * 0.22,
      Math.sin(elapsed * 1.15) * 0.24
    );

    // Animate fluttering ribbon tail trailing organically behind the kite
    tailLinePos[0] = 0;
    tailLinePos[1] = -0.74;
    tailLinePos[2] = 0;
    for (let i = 0; i < tailSegments.length; i++) {
      const k = (i + 1) / tailSegments.length;
      const tx = Math.sin(elapsed * 5.2 - i * 0.75) * 0.26 * k * wBoost;
      const ty = -0.74 - k * 1.65;
      const tz = -k * 0.45 + Math.cos(elapsed * 4.4 - i * 0.6) * 0.14 * k;
      tailSegments[i].position.set(tx, ty, tz);
      tailSegments[i].rotation.set(0.2, Math.sin(elapsed * 4.0 - i) * 0.4, Math.sin(elapsed * 5.2 - i * 0.75) * 0.45);
      tailLinePos[(i + 1) * 3] = tx;
      tailLinePos[(i + 1) * 3 + 1] = ty;
      tailLinePos[(i + 1) * 3 + 2] = tz;
    }
    tailLineGeo.attributes.position.needsUpdate = true;

    // Position wooden spool cleanly at Yier's raised hand & update smooth sagging catenary string!
    tmpHandWorld.copy(handWorldPos);
    spool.position.copy(tmpHandWorld);
    for (let i = 0; i <= strSegs; i++) {
      const t = i / strSegs;
      const sag = Math.sin(t * Math.PI) * 0.34;
      const x = THREE.MathUtils.lerp(tmpHandWorld.x, tmpKiteWorld.x, t);
      const y = THREE.MathUtils.lerp(tmpHandWorld.y, tmpKiteWorld.y, t) - sag;
      const z = THREE.MathUtils.lerp(tmpHandWorld.z, tmpKiteWorld.z, t);
      strPos[i * 3] = x;
      strPos[i * 3 + 1] = y;
      strPos[i * 3 + 2] = z;
    }
    strGeo.attributes.position.needsUpdate = true;
  }

  return { group, update };
}

// Compute all 9 curated spots & animated scenes for 一二 & 布布 across the expanded garden!
export function getBearSpots() {
  const lawnY = getTerrainHeight(LANDMARKS.bearLawn.x, LANDMARKS.bearLawn.z);
  const creekY = getTerrainHeight(LANDMARKS.bearCreek.x, LANDMARKS.bearCreek.z);
  const kiteX = 14.8;
  const kiteZ = 9.6;
  const kiteY = getTerrainHeight(kiteX, kiteZ);
  const runX = -10.5;
  const runZ = 11.4;
  const runY = getTerrainHeight(runX, runZ);

  // Tea Pavilion bench cushions: flush on top of the two indigo zabuton cushions
  const pavSeatWorld = localToWorld(LANDMARKS.pavilion, 0.0, 0.870, -0.76);
  // Cottage front engawa wooden veranda deck: local y=0.618 deck top, right of center entry steps
  const cotVerandaWorld = localToWorld(LANDMARKS.cottage, 1.95, 0.620, 2.42);

  return {
    lawn: {
      id: 'lawn',
      label: '草坪',
      desc: '空旷草坪 · 野餐贴贴',
      pos: new THREE.Vector3(LANDMARKS.bearLawn.x, lawnY + 0.032, LANDMARKS.bearLawn.z),
      rotY: -0.52,
      scale: 0.68,
      defaultPose: 'sit',
      showPicnic: true,
      camPos: [3.25, 2.45, 8.65],
      camTarget: [5.95, 1.52, 4.92],
    },
    bridge: {
      id: 'bridge',
      label: '桥上',
      desc: '朱漆溪桥 · 桥头招手',
      pos: new THREE.Vector3(0.0, getBridgeDeckY(0) + 0.044, 0.0),
      rotY: Math.PI * 0.5,
      scale: 0.54,
      defaultPose: 'wave',
      showPicnic: false,
      camPos: [2.78, 2.42, 0.16],
      camTarget: [0.0, 2.04, 0.0],
    },
    creek: {
      id: 'creek',
      label: '溪边',
      desc: '清溪水畔 · 坐观锦鲤',
      pos: new THREE.Vector3(LANDMARKS.bearCreek.x, creekY + 0.02, LANDMARKS.bearCreek.z),
      rotY: -1.32,
      scale: 0.60,
      defaultPose: 'sit',
      showPicnic: false,
      camPos: [-1.25, 2.38, 5.45],
      camTarget: [2.45, 0.96, 1.85],
    },
    pavilion: {
      id: 'pavilion',
      label: '茶亭饮茶',
      desc: '茶亭坐席 · 悠闲饮茶',
      pos: pavSeatWorld,
      rotY: LANDMARKS.pavilion.rotY,
      scale: 0.56,
      defaultPose: 'snack',
      showPicnic: false,
      camPos: [4.35, 2.68, 3.45],
      camTarget: [7.65, 2.20, -0.02],
    },
    cottage: {
      id: 'cottage',
      label: '溪居廊下',
      desc: '溪居缘侧 · 廊下贴贴',
      pos: cotVerandaWorld,
      rotY: LANDMARKS.cottage.rotY,
      scale: 0.54,
      defaultPose: 'hug',
      showPicnic: false,
      camPos: [3.25, 2.65, -5.85],
      camTarget: [4.25, 2.38, -9.2],
    },
    kite: {
      id: 'kite',
      label: '放风筝',
      desc: '晴空草坡 · 一起放风筝',
      pos: new THREE.Vector3(kiteX, kiteY + 0.02, kiteZ),
      rotY: -0.58,
      scale: 0.66,
      defaultPose: 'kite',
      showPicnic: false,
      showKite: true,
      kiteSkyCenter: new THREE.Vector3(kiteX + 2.8, kiteY + 3.35, kiteZ - 2.4),
      camPos: [9.8, 3.25, 15.8],
      camTarget: [15.6, 2.85, 8.8],
    },
    run: {
      id: 'run',
      label: '草丛奔跑',
      desc: '向阳草地 · 撒欢追逐',
      pos: new THREE.Vector3(runX, runY, runZ),
      rotY: 0,
      scale: 0.62,
      defaultPose: 'run',
      showPicnic: false,
      worldDynamic: true,
      runCenter: new THREE.Vector2(runX, runZ),
      camPos: [-6.6, 3.65, 17.8],
      camTarget: [runX, runY + 0.65, runZ],
    },
    swing: {
      id: 'swing',
      label: '荡秋千',
      desc: '林间乐园 · 一起荡秋千',
      pos: new THREE.Vector3(0, 0, 0),
      rotY: 0,
      scale: 0.48,
      defaultPose: 'swing',
      showPicnic: false,
      worldDynamic: true,
      camPos: [-23.4, 4.35, 12.2],
      camTarget: [-27.0, 3.45, 7.0],
    },
    seesaw: {
      id: 'seesaw',
      label: '跷跷板',
      desc: '林间乐园 · 一起跷跷板',
      pos: new THREE.Vector3(0, 0, 0),
      rotY: 0,
      scale: 0.50,
      defaultPose: 'seesaw',
      showPicnic: false,
      worldDynamic: true,
      camPos: [-22.2, 4.05, 10.6],
      camTarget: [-23.1, 3.05, 5.95],
    },
  };
}

export function buildGardenCharacters({ playground = null } = {}) {
  const root = new THREE.Group();
  root.name = 'YierBubuGardenModule';

  const furDensityMap = createFurStrandDensityMap(777);
  const { yier, bubu, shared } = createYierAndBubu(furDensityMap);

  // Anchor group moves smoothly between spots; picnic set sits under them ONLY on the open lawn!
  const spotAnchor = new THREE.Group();
  spotAnchor.name = 'YierBubuSpotAnchor';
  root.add(spotAnchor);

  const picnicSet = createLawnPicnicSet(shared);
  spotAnchor.add(picnicSet);

  const pairGroup = new THREE.Group();
  pairGroup.name = 'YierBubuPair';
  pairGroup.add(yier.root, bubu.root);
  spotAnchor.add(pairGroup);

  // Collect fur-shell groups so wavy creek reflection can skip transparent micro-fuzz while still reflecting solid bears!
  const furShellGroups = [];
  pairGroup.traverse((obj) => {
    if (obj.name === 'PlushFuzzShells') furShellGroups.push(obj);
  });

  // Soft contact shadows under Yier & Bubu so they always feel grounded on grass, wood, or cushions
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.85);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const yierShadow = new THREE.Mesh(shadowGeo, shadowMat);
  const bubuShadow = new THREE.Mesh(shadowGeo, shadowMat);
  yierShadow.position.y = 0.012;
  bubuShadow.position.y = 0.012;
  pairGroup.add(yierShadow, bubuShadow);

  const emotions = createHeartAndDreamSprites();
  root.add(emotions.group);

  // World-space Sakura Kite Assembly (shown during 'kite' scene!)
  const kiteAssembly = createKiteAssembly();
  kiteAssembly.group.visible = false;
  root.add(kiteAssembly.group);

  const cuteAudio = new CuteAudioEngine();

  const animator = new CharacterAnimator(yier, bubu, {
    onEmitHearts: (localOrigin, count) => {
      const worldOrigin = localOrigin.clone();
      if (worldOrigin.lengthSq() < 4.5 && !spots[currentSpotId]?.worldDynamic) {
        pairGroup.localToWorld(worldOrigin);
      }
      emotions.emitHearts(worldOrigin, count);
    },
    onEmitDreamZ: (localOrigin) => {
      const worldOrigin = localOrigin.clone();
      if (!spots[currentSpotId]?.worldDynamic) {
        pairGroup.localToWorld(worldOrigin);
      }
      emotions.emitDreamZ(worldOrigin);
    },
  });

  const spots = getBearSpots();
  let currentSpotId = 'lawn';
  let visible = true;

  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpHand = new THREE.Vector3();
  const tmpUprightQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  function syncPlaygroundRides() {
    if (!playground) return;
    playground.setBearsSwinging(visible && currentSpotId === 'swing');
    playground.setBearsSeesawing(visible && currentSpotId === 'seesaw');
  }

  function applySpot(spotId, applyDefaultPose = true) {
    const sp = spots[spotId];
    if (!sp) return null;
    currentSpotId = spotId;

    if (sp.worldDynamic) {
      // Dynamic world-space scenes (meadow chase run, playground swings, seesaw)
      spotAnchor.position.set(0, 0, 0);
      spotAnchor.rotation.set(0, 0, 0);
      pairGroup.position.set(0, 0, 0);
      pairGroup.scale.setScalar(1.0);
      yier.root.scale.setScalar(yier.baseScale * sp.scale);
      bubu.root.scale.setScalar(bubu.baseScale * sp.scale);
    } else {
      spotAnchor.position.copy(sp.pos);
      spotAnchor.rotation.set(0, sp.rotY, 0);
      pairGroup.scale.setScalar(sp.scale);
      pairGroup.position.y = sp.showPicnic ? 0.028 : 0.0;
      yier.root.scale.setScalar(yier.baseScale);
      bubu.root.scale.setScalar(bubu.baseScale);
      yier.root.rotation.set(0, 0.22, 0);
      bubu.root.rotation.set(0, -0.22, 0);
      yier.root.position.set(-0.62, 0, 0.06);
      bubu.root.position.set(0.62, 0, 0.02);
    }

    picnicSet.visible = Boolean(sp.showPicnic);
    kiteAssembly.group.visible = Boolean(sp.showKite);

    // Shadows sit under paws on ground spots, hidden high in air on swings/seesaw
    const showShadows = spotId !== 'swing' && spotId !== 'seesaw';
    yierShadow.visible = showShadows;
    bubuShadow.visible = showShadows;

    if (applyDefaultPose) {
      animator.setMode(sp.defaultPose);
    }
    syncPlaygroundRides();

    // Playful bounce when arriving at a new garden spot
    animator.states.yier.squishSpring.impulse(2.6);
    animator.states.bubu.squishSpring.impulse(2.2);
    animator.states.yier.earSpring.impulse(3.5);
    animator.states.bubu.earSpring.impulse(3.2);
    return sp;
  }

  applySpot('lawn', true);

  function setVisible(isVisible) {
    visible = Boolean(isVisible);
    root.visible = visible;
    syncPlaygroundRides();
    if (visible) {
      animator.states.yier.squishSpring.impulse(2.4);
      animator.states.bubu.squishSpring.impulse(2.1);
    }
  }

  function setPose(poseId) {
    // Allow switching back to non-ride poses smoothly when currently on a ride
    if (currentSpotId === 'swing' || currentSpotId === 'seesaw') {
      if (poseId !== 'swing' && poseId !== 'seesaw') {
        applySpot('lawn', false);
      }
    }
    animator.setMode(poseId);
  }

  function setAccessories(on) {
    animator.setAccessories(on);
  }

  function setPointer(ndcX, ndcY) {
    animator.setPointer(ndcX, ndcY);
  }

  function checkHit(raycaster) {
    if (!visible) return null;
    const hits = raycaster.intersectObjects([yier.root, bubu.root], true);
    for (const h of hits) {
      if (h.object.userData?.hitTarget) {
        return h.object.userData.hitTarget;
      }
    }
    return null;
  }

  function pet(charId, soundEnabled = false) {
    animator.triggerPet(charId);
    if (soundEnabled) {
      cuteAudio.playPetSound(charId);
    }
  }

  function updateLighting(sunDir, sunColor, hemiSky, fogColor, fogDensity) {
    if (!visible) return;
    updateFurShellLighting(pairGroup, sunDir, sunColor, hemiSky, fogColor, fogDensity);
  }

  let runTime = 0;

  function update(dt, elapsed = 0, windStrength = 1.0) {
    if (!visible) return;

    const sp = spots[currentSpotId];
    const sceneCtx = playground
      ? { swingAngles: playground.swingAngles, seesawAngle: playground.seesawAngle }
      : null;

    animator.update(dt, sceneCtx);
    emotions.update(dt);

    if (currentSpotId === 'kite' && sp.showKite) {
      // Compute Yier's raised left paw world position so the kite string attaches cleanly to her spool!
      yier.leftArmPivot.updateWorldMatrix(true, false);
      tmpHand.set(-0.04, -0.28, 0.08);
      yier.leftArmPivot.localToWorld(tmpHand);
      kiteAssembly.update(elapsed, tmpHand, sp.kiteSkyCenter, windStrength);
    } else if (currentSpotId === 'run' && sp.runCenter) {
      // Joyful figure-8 meadow chase across the open sunlit grass!
      runTime += dt * 0.68;
      const cx = sp.runCenter.x;
      const cz = sp.runCenter.y;
      const rx = 3.15;
      const rz = 1.95;

      const placeRunner = (char, shadow, tOff) => {
        const a = runTime + tOff;
        const x = cx + Math.sin(a) * rx;
        const z = cz + Math.sin(a * 2.0) * rz * 0.72;
        const dx = Math.cos(a) * rx;
        const dz = Math.cos(a * 2.0) * rz * 1.44;
        const gy = getTerrainHeight(x, z);
        char.root.position.set(x, gy + 0.02, z);
        char.root.rotation.set(0, Math.atan2(dx, dz), 0);
        shadow.position.set(x, gy + 0.022, z);
      };
      placeRunner(bubu, bubuShadow, 0.0);
      placeRunner(yier, yierShadow, -0.52); // Yier chasing right behind Bubu!
      return;
    } else if (currentSpotId === 'swing' && playground?.swingSeatAnchors?.length === 2) {
      // Lock Yier & Bubu millimeter-flush onto the live swinging wooden seats!
      const [anchL, anchR] = playground.swingSeatAnchors;
      anchL.getWorldPosition(tmpPos);
      anchL.getWorldQuaternion(tmpQuat);
      yier.root.position.copy(tmpPos);
      yier.root.quaternion.copy(tmpQuat);

      anchR.getWorldPosition(tmpPos);
      anchR.getWorldQuaternion(tmpQuat);
      bubu.root.position.copy(tmpPos);
      bubu.root.quaternion.copy(tmpQuat);
      return;
    } else if (currentSpotId === 'seesaw' && playground?.seesawSeatAnchors?.length === 2) {
      // Lock Yier & Bubu flush onto the live tilting seesaw seats facing each other!
      const [anchL, anchR] = playground.seesawSeatAnchors;
      const lockSeesawRider = (char, anchor) => {
        anchor.getWorldPosition(tmpPos);
        anchor.getWorldQuaternion(tmpQuat);
        // Extract horizontal yaw so rider stays balanced upright while tilting subtly with the plank!
        tmpEuler.setFromQuaternion(tmpQuat, 'YXZ');
        tmpUprightQuat.setFromEuler(new THREE.Euler(0, tmpEuler.y, 0, 'YXZ'));
        tmpQuat.slerp(tmpUprightQuat, 0.58);
        char.root.position.copy(tmpPos);
        char.root.quaternion.copy(tmpQuat);
      };
      lockSeesawRider(yier, anchL);
      lockSeesawRider(bubu, anchR);
      return;
    }

    yierShadow.position.set(yier.root.position.x, 0.012, yier.root.position.z);
    bubuShadow.position.set(bubu.root.position.x, 0.012, bubu.root.position.z);
  }

  return {
    group: root,
    furShellGroups,
    spots,
    get currentSpotId() { return currentSpotId; },
    get visible() { return visible; },
    get mode() { return animator.mode; },
    setVisible,
    applySpot,
    setPose,
    setAccessories,
    setPointer,
    checkHit,
    pet,
    updateLighting,
    update,
  };
}
