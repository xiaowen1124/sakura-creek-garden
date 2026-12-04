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

// Compute the 5 curated spots for 一二 & 布布 across the garden
export function getBearSpots() {
  const lawnY = getTerrainHeight(LANDMARKS.bearLawn.x, LANDMARKS.bearLawn.z);
  const creekY = getTerrainHeight(LANDMARKS.bearCreek.x, LANDMARKS.bearCreek.z);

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
  };
}

export function buildGardenCharacters() {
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

  const cuteAudio = new CuteAudioEngine();

  const animator = new CharacterAnimator(yier, bubu, {
    onEmitHearts: (localOrigin, count) => {
      // Convert local origin (relative to pairGroup if passed as local, or world if from triggerPet)
      const worldOrigin = localOrigin.clone();
      if (worldOrigin.lengthSq() < 4.5) {
        pairGroup.localToWorld(worldOrigin);
      }
      emotions.emitHearts(worldOrigin, count);
    },
    onEmitDreamZ: (localOrigin) => {
      const worldOrigin = localOrigin.clone();
      pairGroup.localToWorld(worldOrigin);
      emotions.emitDreamZ(worldOrigin);
    },
  });

  const spots = getBearSpots();
  let currentSpotId = 'lawn';
  let visible = true;

  function applySpot(spotId, applyDefaultPose = true) {
    const sp = spots[spotId];
    if (!sp) return null;
    currentSpotId = spotId;

    spotAnchor.position.copy(sp.pos);
    spotAnchor.rotation.y = sp.rotY;
    pairGroup.scale.setScalar(sp.scale);

    // Raise pair slightly above woven picnic blanket thickness on lawn
    pairGroup.position.y = sp.showPicnic ? 0.028 : 0.0;
    picnicSet.visible = sp.showPicnic;

    if (applyDefaultPose) {
      animator.setMode(sp.defaultPose);
    }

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
    if (visible) {
      animator.states.yier.squishSpring.impulse(2.4);
      animator.states.bubu.squishSpring.impulse(2.1);
    }
  }

  function setPose(poseId) {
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

  function update(dt) {
    if (!visible) return;
    animator.update(dt);
    emotions.update(dt);
    yierShadow.position.x = yier.root.position.x;
    yierShadow.position.z = yier.root.position.z;
    bubuShadow.position.x = bubu.root.position.x;
    bubuShadow.position.z = bubu.root.position.z;
  }

  return {
    group: root,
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
