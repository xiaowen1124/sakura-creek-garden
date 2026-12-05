import * as THREE from 'three';
import { LANDMARKS, getTerrainHeight } from './layout.js';
import { createContactShadowTexture } from '../characters/plushTextures.js';

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

// Soft procedural fur texture with directional brush strokes
function createPetFurTexture(baseHex, bellyHex, patchHex = null, isTabby = false) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  // Top half dorsal coat, bottom half soft cream belly
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0.0, baseHex);
  g.addColorStop(0.55, baseHex);
  g.addColorStop(0.76, bellyHex);
  g.addColorStop(1.0, bellyHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  if (patchHex) {
    // Cozy warm ginger saddle patches for the kitten
    ctx.fillStyle = patchHex;
    ctx.beginPath();
    ctx.ellipse(size * 0.25, size * 0.26, 62, 44, 0.2, 0, Math.PI * 2);
    ctx.ellipse(size * 0.78, size * 0.34, 54, 42, -0.25, 0, Math.PI * 2);
    ctx.fill();

    if (isTabby) {
      ctx.fillStyle = 'rgba(164, 82, 28, 0.36)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(0, 14 + i * 22, size, 6);
      }
    }
  }

  // Tactile soft fur fiber strokes
  for (let i = 0; i < 2400; i++) {
    const x = (i * 97) % size;
    const y = (i * 173) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 248, 236, 0.14)' : 'rgba(72, 46, 26, 0.10)';
    ctx.fillRect(x, y, 2, 7);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Striped pastel yarn ball texture for the puppy & kitten to bat and chase
function createPlayBallTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cols = ['#e86858', '#f5e6c8', '#5fa4a0', '#f0b84c'];
  const bw = size / 8;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.fillRect(i * bw, 0, bw + 1, size);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2;
  for (let y = 8; y < size; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + 6);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// 1. CUTE SHIBA INU PUPPY (可爱小柴犬)
// ============================================================================
function createCutePuppy() {
  const root = new THREE.Group();
  root.name = 'CuteShibaPuppy';

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.30;
  root.add(bodyPivot);

  const furTex = createPetFurTexture('#d9934c', '#faf1e0');
  const caramelMat = new THREE.MeshStandardMaterial({ map: furTex, roughness: 0.88 });
  const solidCaramelMat = new THREE.MeshStandardMaterial({ color: '#d8914a', roughness: 0.88 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#fbf3e4', roughness: 0.90 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#f29aa8', roughness: 0.65 });
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: '#171312', roughness: 0.08, clearcoat: 0.95 });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const collarMat = new THREE.MeshStandardMaterial({ color: '#cc4438', roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#e8bd4c', roughness: 0.25, metalness: 0.85 });

  // Plump rounded puppy torso + snowy cream chest fluff
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.165, 0.30, 12, 18), caramelMat);
  torso.rotation.x = Math.PI * 0.5;
  torso.scale.set(0.96, 1.0, 1.02);
  torso.castShadow = true;
  torso.userData.petTarget = 'dog';
  bodyPivot.add(torso);

  const chestFluff = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 12), creamMat);
  chestFluff.scale.set(0.95, 0.92, 0.85);
  chestFluff.position.set(0, -0.025, 0.175);
  chestFluff.userData.petTarget = 'dog';
  bodyPivot.add(chestFluff);

  // Red collar & shiny little golden bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.020, 8, 18), collarMat);
  collar.position.set(0, 0.075, 0.195);
  collar.rotation.x = 0.85;
  bodyPivot.add(collar);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), goldMat);
  bell.position.set(0, 0.005, 0.285);
  bodyPivot.add(bell);

  // Articulated Adorable Puppy Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.165, 0.225);
  bodyPivot.add(headPivot);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.185, 20, 16), solidCaramelMat);
  skull.scale.set(1.06, 0.96, 0.98);
  skull.castShadow = true;
  skull.userData.petTarget = 'dog';
  headPivot.add(skull);

  // Soft cream Shiba cheek ruff & lower face mask
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 12), creamMat);
    cheek.scale.set(1.05, 0.82, 0.92);
    cheek.position.set(sx * 0.095, -0.048, 0.095);
    headPivot.add(cheek);

    // Iconic pale cream Shiba eyebrow dots (麻吕眉!)
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), creamMat);
    brow.scale.set(1.1, 0.85, 0.55);
    brow.position.set(sx * 0.062, 0.074, 0.155);
    headPivot.add(brow);
  }

  // Soft rounded snout & glossy black button nose + happy tongue!
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 12), creamMat);
  muzzle.scale.set(1.05, 0.80, 1.15);
  muzzle.position.set(0, -0.038, 0.175);
  headPivot.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), eyeMat);
  nose.scale.set(1.22, 0.85, 0.95);
  nose.position.set(0, -0.006, 0.268);
  headPivot.add(nose);

  const tongue = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.032, 6, 8), pinkMat);
  tongue.position.set(0, -0.072, 0.238);
  tongue.rotation.x = 0.45;
  headPivot.add(tongue);

  // Sparkling glossy dark eyes + twin white catchlights
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), eyeMat);
    eye.position.set(sx * 0.078, 0.025, 0.162);
    headPivot.add(eye);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 6, 6), glintMat);
    glint.position.set(sx * 0.074 + 0.006, 0.033, 0.186);
    headPivot.add(glint);
  }

  // Perked Triangular Shiba Ears with soft pink inner ear
  const ears = [];
  for (const sx of [-1, 1]) {
    const earP = new THREE.Group();
    earP.position.set(sx * 0.115, 0.135, 0.005);
    earP.rotation.set(0.18, sx * 0.22, sx * -0.30);

    const outerEar = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.145, 10), solidCaramelMat);
    outerEar.scale.set(1.0, 1.0, 0.65);
    outerEar.position.y = 0.062;
    outerEar.castShadow = true;
    earP.add(outerEar);

    const innerEar = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.095, 8), pinkMat);
    innerEar.scale.set(1.0, 1.0, 0.35);
    innerEar.position.set(0, 0.052, 0.026);
    earP.add(innerEar);

    headPivot.add(earP);
    ears.push(earP);
  }

  // Curled Fluffy Shiba Tail wagging joyfully!
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.085, -0.24);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.14, -0.08),
    new THREE.Vector3(0, 0.24, 0.02),
    new THREE.Vector3(0, 0.18, 0.12),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.048, 8, false), solidCaramelMat);
  tailMesh.castShadow = true;
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), creamMat);
  tailTip.position.set(0, 0.18, 0.12);
  tailPivot.add(tailMesh, tailTip);
  bodyPivot.add(tailPivot);

  // Four Articulated Puppy Legs with snowy cream sock paws touching local y = 0.0
  const makeLeg = (lx, lz) => {
    const legP = new THREE.Group();
    legP.position.set(lx, -0.055, lz);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.14, 6, 10), solidCaramelMat);
    upper.position.y = -0.10;
    upper.castShadow = true;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.050, 10, 8), creamMat);
    paw.scale.set(0.95, 0.72, 1.24);
    paw.position.set(0, -0.215, 0.022);
    paw.castShadow = true;
    legP.add(upper, paw);
    bodyPivot.add(legP);
    return legP;
  };

  const legs = {
    fl: makeLeg(-0.095, 0.145),
    fr: makeLeg(0.095, 0.145),
    bl: makeLeg(-0.095, -0.155),
    br: makeLeg(0.095, -0.155),
  };

  return { root, bodyPivot, headPivot, tailPivot, ears, legs, tongue };
}

// ============================================================================
// 2. CUTE GINGER-WHITE KITTEN (可爱橘白小猫)
// ============================================================================
function createCuteKitten() {
  const root = new THREE.Group();
  root.name = 'CuteGingerKitten';

  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.25;
  root.add(bodyPivot);

  const furTex = createPetFurTexture('#fcf8f0', '#ffffff', '#e6984a', true);
  const coatMat = new THREE.MeshStandardMaterial({ map: furTex, roughness: 0.88 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#fdfaf4', roughness: 0.90 });
  const gingerMat = new THREE.MeshStandardMaterial({ color: '#e59648', roughness: 0.88 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#f4a2b0', roughness: 0.62 });
  const eyeAmberMat = new THREE.MeshPhysicalMaterial({ color: '#3b7e48', roughness: 0.10, clearcoat: 0.95 });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#141110' });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const collarMat = new THREE.MeshStandardMaterial({ color: '#58a89a', roughness: 0.52 });
  const silverMat = new THREE.MeshStandardMaterial({ color: '#e4e8ec', roughness: 0.22, metalness: 0.88 });
  const whiskerMat = new THREE.MeshStandardMaterial({ color: '#ebe4d6', roughness: 0.6 });

  // Lithe rounded kitty body
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.25, 10, 16), coatMat);
  torso.rotation.x = Math.PI * 0.5;
  torso.scale.set(0.94, 1.0, 1.02);
  torso.castShadow = true;
  torso.userData.petTarget = 'cat';
  bodyPivot.add(torso);

  // Pastel-mint kitty collar + tiny silver bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.015, 8, 16), collarMat);
  collar.position.set(0, 0.055, 0.155);
  collar.rotation.x = 0.82;
  bodyPivot.add(collar);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), silverMat);
  bell.position.set(0, -0.005, 0.228);
  bodyPivot.add(bell);

  // Articulated Adorable Round Kitty Head
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.145, 0.185);
  bodyPivot.add(headPivot);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.152, 20, 16), whiteMat);
  skull.scale.set(1.12, 0.94, 0.96);
  skull.castShadow = true;
  skull.userData.petTarget = 'cat';
  headPivot.add(skull);

  // Cute asymmetrical marmalade-ginger forehead bangs patch
  const gingerCap = new THREE.Mesh(new THREE.SphereGeometry(0.154, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), gingerMat);
  gingerCap.scale.set(1.11, 0.94, 0.96);
  gingerCap.rotation.set(-0.22, 0, 0.18);
  headPivot.add(gingerCap);

  // Tiny coral-pink triangle nose & cute plump whisker pads
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.018, 3), pinkMat);
  nose.rotation.set(Math.PI * 0.5, 0, Math.PI);
  nose.position.set(0, -0.022, 0.148);
  headPivot.add(nose);

  for (const sx of [-1, 1]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), whiteMat);
    pad.position.set(sx * 0.024, -0.040, 0.138);
    headPivot.add(pad);

    // Large sparkling jade-emerald eyes with dark pupil & bright catchlight
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), eyeAmberMat);
    iris.position.set(sx * 0.064, 0.012, 0.128);
    headPivot.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), pupilMat);
    pupil.scale.set(0.75, 1.0, 0.65);
    pupil.position.set(sx * 0.065, 0.012, 0.146);
    headPivot.add(pupil);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 6, 6), glintMat);
    glint.position.set(sx * 0.059 + 0.006, 0.022, 0.158);
    headPivot.add(glint);

    // Three delicate curved whiskers on each cheek
    for (let w = -1; w <= 1; w++) {
      const whisk = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0012, 0.10, 4), whiskerMat);
      whisk.position.set(sx * 0.105, -0.032 + w * 0.014, 0.118);
      whisk.rotation.set(0, sx * -0.25, Math.PI * 0.5 + sx * w * 0.16);
      headPivot.add(whisk);
    }
  }

  // Dainty Triangular Ginger Kitty Ears with soft pink lining
  const ears = [];
  for (const sx of [-1, 1]) {
    const earP = new THREE.Group();
    earP.position.set(sx * 0.105, 0.112, 0.0);
    earP.rotation.set(0.12, sx * 0.18, sx * -0.34);

    const outer = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.128, 10), gingerMat);
    outer.scale.set(1.0, 1.0, 0.55);
    outer.position.y = 0.056;
    outer.castShadow = true;
    earP.add(outer);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.085, 8), pinkMat);
    inner.scale.set(1.0, 1.0, 0.30);
    inner.position.set(0, 0.048, 0.020);
    earP.add(inner);

    headPivot.add(earP);
    ears.push(earP);
  }

  // Graceful S-curved Fluffy Ginger Tail swishing expressively!
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.055, -0.195);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.12, -0.14),
    new THREE.Vector3(0, 0.28, -0.18),
    new THREE.Vector3(0, 0.34, -0.10),
  ]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 14, 0.030, 8, false), gingerMat);
  tailMesh.castShadow = true;
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.030, 8, 8), whiteMat);
  tailTip.position.set(0, 0.34, -0.10);
  tailPivot.add(tailMesh, tailTip);
  bodyPivot.add(tailPivot);

  // Four Dainty White-Socked Kitty Paws touching local y = 0.0
  const makeLeg = (lx, lz) => {
    const legP = new THREE.Group();
    legP.position.set(lx, -0.045, lz);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 6, 10), whiteMat);
    upper.position.y = -0.088;
    upper.castShadow = true;
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), whiteMat);
    paw.scale.set(0.95, 0.72, 1.20);
    paw.position.set(0, -0.185, 0.016);
    paw.castShadow = true;
    legP.add(upper, paw);
    bodyPivot.add(legP);
    return legP;
  };

  const legs = {
    fl: makeLeg(-0.072, 0.125),
    fr: makeLeg(0.072, 0.125),
    bl: makeLeg(-0.072, -0.130),
    br: makeLeg(0.072, -0.130),
  };

  return { root, bodyPivot, headPivot, tailPivot, ears, legs };
}

// ============================================================================
// MAIN PLAYFUL LAWN PETS MODULE
// ============================================================================
export function buildLawnPets() {
  const pl = LANDMARKS.petLawn;
  const root = new THREE.Group();
  root.name = 'PlayfulLawnPets';

  const puppy = createCutePuppy();
  puppy.root.scale.setScalar(1.18);
  const kitten = createCuteKitten();
  kitten.root.scale.setScalar(1.12);

  // Colorful striped play yarn ball rolling across the grass between them!
  const ballRadius = 0.135;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(ballRadius, 18, 14),
    new THREE.MeshStandardMaterial({ map: createPlayBallTexture(), roughness: 0.76 })
  );
  ball.castShadow = true;
  ball.receiveShadow = true;

  // Soft contact shadows beneath puppy, kitten & ball
  const shTex = createContactShadowTexture();
  const shMat = new THREE.MeshBasicMaterial({ map: shTex, transparent: true, opacity: 0.36, depthWrite: false });
  const makeShadow = (sx, sz) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI * 0.5), shMat);
    return m;
  };
  const dogShadow = makeShadow(0.92, 0.92);
  const catShadow = makeShadow(0.76, 0.76);
  const ballShadow = makeShadow(0.36, 0.36);

  // Floating joy heart sprites when user clicks to pet the puppy or kitten
  const makeHeartTex = () => {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.translate(48, 52);
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.bezierCurveTo(-36, -4, -34, -34, -14, -34);
    ctx.bezierCurveTo(-2, -34, 0, -24, 0, -18);
    ctx.bezierCurveTo(0, -24, 2, -34, 14, -34);
    ctx.bezierCurveTo(34, -34, 36, -4, 0, 20);
    ctx.closePath();
    ctx.fillStyle = '#ff7d9b';
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const heartTex = makeHeartTex();
  const hearts = [];

  root.add(puppy.root, kitten.root, ball, dogShadow, catShadow, ballShadow);

  const dogPos = new THREE.Vector2(pl.x - 0.9, pl.z + 0.4);
  const catPos = new THREE.Vector2(pl.x + 1.0, pl.z - 0.3);
  const ballPos = new THREE.Vector2(pl.x, pl.z + 0.1);
  let dogYaw = 1.2;
  let catYaw = -1.8;
  let dogJoy = 0;
  let catJoy = 0;

  function emitHearts(origin) {
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: heartTex, transparent: true, opacity: 0.95, depthWrite: false })
      );
      sp.position.copy(origin);
      sp.position.x += (Math.random() - 0.5) * 0.4;
      sp.position.y += 0.65 + Math.random() * 0.2;
      sp.position.z += (Math.random() - 0.5) * 0.4;
      sp.scale.setScalar(0.18 + Math.random() * 0.08);
      root.add(sp);
      hearts.push({ sp, age: 0, maxAge: 1.35 + Math.random() * 0.3, vy: 0.55 + Math.random() * 0.25 });
    }
  }

  function checkHit(raycaster) {
    const hits = raycaster.intersectObjects([puppy.root, kitten.root], true);
    for (const h of hits) {
      if (h.object.userData?.petTarget) return h.object.userData.petTarget;
    }
    return null;
  }

  function pet(petId) {
    if (petId === 'dog') {
      dogJoy = 1.6;
      emitHearts(puppy.root.position);
    } else if (petId === 'cat') {
      catJoy = 1.6;
      emitHearts(kitten.root.position);
    }
  }

  function animateQuadrupedGait(petObj, speed, elapsed, phaseOff, pounce = 0, playBow = 0) {
    const stride = Math.min(1, speed / 1.45);
    const cycle = elapsed * 10.5 + phaseOff;
    const swing = Math.sin(cycle) * 0.62 * stride;
    petObj.legs.fl.rotation.x = swing - pounce * 0.55 - playBow * 0.52;
    petObj.legs.fr.rotation.x = -swing - pounce * 0.55 - playBow * 0.52;
    petObj.legs.bl.rotation.x = -swing + pounce * 0.52;
    petObj.legs.br.rotation.x = swing + pounce * 0.52;

    // Playful bounce & body pitch
    const gallopHop = Math.abs(Math.sin(cycle)) * 0.085 * stride;
    petObj.bodyPivot.position.y = (petObj === puppy ? 0.30 : 0.25) + gallopHop + pounce * 0.32 - playBow * 0.05;
    petObj.bodyPivot.rotation.x = playBow * 0.36 - pounce * 0.28 + Math.cos(cycle) * 0.06 * stride;
  }

  function update(dt, elapsed) {
    if (dogJoy > 0) dogJoy = Math.max(0, dogJoy - dt);
    if (catJoy > 0) catJoy = Math.max(0, catJoy - dt);

    // Joyful 15-second looping lawn play choreography!
    const period = 15.0;
    const phase = (elapsed % period) / period; // 0..1

    // Smooth figure-8 playful trajectories across the open sunlit meadow
    let dogTx, dogTz, catTx, catTz, ballTx, ballTz;
    let dogBow = 0;
    let catPounce = 0;
    let dogHopJoy = dogJoy > 0 ? Math.abs(Math.sin(elapsed * 11)) * 0.25 : 0;
    let catHopJoy = catJoy > 0 ? Math.abs(Math.sin(elapsed * 12)) * 0.28 : 0;

    if (phase < 0.38) {
      // Phase 1: Puppy bounds joyfully after rolling ball while Kitten crouches & circles to ambush!
      const u = phase / 0.38;
      const a = u * Math.PI * 1.45;
      ballTx = pl.x + Math.cos(a) * 1.65;
      ballTz = pl.z + Math.sin(a * 1.2) * 1.25;
      dogTx = pl.x + Math.cos(a - 0.52) * 1.75;
      dogTz = pl.z + Math.sin((a - 0.52) * 1.2) * 1.32;
      catTx = pl.x + Math.cos(a + 1.55) * 1.45;
      catTz = pl.z + Math.sin(a + 1.55) * 1.10;
    } else if (phase < 0.66) {
      // Phase 2: Kitten leaps in a high joyful pounce onto the ball & bats it across the grass!
      const u = (phase - 0.38) / 0.28;
      catPounce = u < 0.45 ? Math.sin((u / 0.45) * Math.PI) : 0;
      const bShift = THREE.MathUtils.smoothstep(u, 0.32, 0.92);
      ballTx = THREE.MathUtils.lerp(pl.x - 0.3, pl.x + 1.45, bShift);
      ballTz = THREE.MathUtils.lerp(pl.z + 0.9, pl.z - 0.85, bShift);
      catTx = THREE.MathUtils.lerp(pl.x - 1.15, pl.x + 0.85, Math.min(1, u * 1.25));
      catTz = THREE.MathUtils.lerp(pl.z + 0.45, pl.z - 0.55, Math.min(1, u * 1.25));
      // Puppy circles playfully and does an adorable play-bow inviting chase!
      dogTx = pl.x - 1.15 + Math.sin(u * Math.PI) * 0.65;
      dogTz = pl.z - 0.65 + Math.cos(u * Math.PI) * 0.55;
      dogBow = u > 0.45 && u < 0.88 ? Math.sin(((u - 0.45) / 0.43) * Math.PI) : 0;
    } else {
      // Phase 3: Mutual joyful circular romp around the sunny lawn!
      const u = (phase - 0.66) / 0.34;
      const a = u * Math.PI * 2.0;
      dogTx = pl.x + Math.sin(a) * 1.95;
      dogTz = pl.z + Math.sin(a * 2.0) * 1.15;
      catTx = pl.x + Math.sin(a - 0.72) * 1.85;
      catTz = pl.z + Math.sin((a - 0.72) * 2.0) * 1.10;
      ballTx = pl.x + Math.cos(a * 1.5) * 0.95;
      ballTz = pl.z + Math.sin(a * 1.5) * 0.85;
    }

    // Smooth steering & realistic rolling ball physics
    const prevDogX = dogPos.x, prevDogZ = dogPos.y;
    const prevCatX = catPos.x, prevCatZ = catPos.y;
    const prevBallX = ballPos.x, prevBallZ = ballPos.y;

    const kMove = 1 - Math.exp(-dt * 3.8);
    dogPos.x = THREE.MathUtils.lerp(dogPos.x, dogTx, kMove);
    dogPos.y = THREE.MathUtils.lerp(dogPos.y, dogTz, kMove);
    catPos.x = THREE.MathUtils.lerp(catPos.x, catTx, kMove * 1.15);
    catPos.y = THREE.MathUtils.lerp(catPos.y, catTz, kMove * 1.15);
    ballPos.x = THREE.MathUtils.lerp(ballPos.x, ballTx, kMove * 1.35);
    ballPos.y = THREE.MathUtils.lerp(ballPos.y, ballTz, kMove * 1.35);

    const dogVx = (dogPos.x - prevDogX) / Math.max(0.001, dt);
    const dogVz = (dogPos.y - prevDogZ) / Math.max(0.001, dt);
    const dogSpeed = Math.hypot(dogVx, dogVz);
    if (dogSpeed > 0.08) {
      dogYaw = lerpAngle(dogYaw, Math.atan2(dogVx, dogVz), Math.min(1, dt * 8));
    } else {
      dogYaw = lerpAngle(dogYaw, Math.atan2(catPos.x - dogPos.x, catPos.y - dogPos.y), Math.min(1, dt * 5));
    }

    const catVx = (catPos.x - prevCatX) / Math.max(0.001, dt);
    const catVz = (catPos.y - prevCatZ) / Math.max(0.001, dt);
    const catSpeed = Math.hypot(catVx, catVz);
    if (catSpeed > 0.08) {
      catYaw = lerpAngle(catYaw, Math.atan2(catVx, catVz), Math.min(1, dt * 9));
    } else {
      catYaw = lerpAngle(catYaw, Math.atan2(ballPos.x - catPos.x, ballPos.y - catPos.y), Math.min(1, dt * 6));
    }

    // Ground every paw flush on exact terrain elevation
    const dogGroundY = getTerrainHeight(dogPos.x, dogPos.y);
    const catGroundY = getTerrainHeight(catPos.x, catPos.y);
    const ballGroundY = getTerrainHeight(ballPos.x, ballPos.y);

    puppy.root.position.set(dogPos.x, dogGroundY + dogHopJoy, dogPos.y);
    puppy.root.rotation.y = dogYaw;
    animateQuadrupedGait(puppy, dogSpeed, elapsed, 0, 0, dogBow);

    // Expressive puppy tail wag, ear perk & happy tongue pant
    const wagFreq = dogJoy > 0 ? 18.0 : 11.5;
    puppy.tailPivot.rotation.z = Math.sin(elapsed * wagFreq) * 0.42;
    puppy.headPivot.rotation.z = Math.sin(elapsed * 2.4) * 0.12;
    puppy.headPivot.rotation.x = -dogBow * 0.25 + Math.sin(elapsed * 3.1) * 0.06;
    puppy.tongue.scale.y = 0.85 + Math.sin(elapsed * 9.5) * 0.18;
    puppy.ears[0].rotation.z = 0.30 + Math.sin(elapsed * 4.5) * 0.06;
    puppy.ears[1].rotation.z = -0.30 - Math.sin(elapsed * 4.5 + 0.8) * 0.06;

    kitten.root.position.set(catPos.x, catGroundY + catHopJoy, catPos.y);
    kitten.root.rotation.y = catYaw;
    animateQuadrupedGait(kitten, catSpeed, elapsed, 2.2, catPounce, 0);

    // Expressive kitty tail swish & inquisitive head tilt
    kitten.tailPivot.rotation.z = Math.sin(elapsed * 4.2) * 0.38;
    kitten.tailPivot.rotation.x = Math.cos(elapsed * 2.8) * 0.14;
    kitten.headPivot.rotation.z = Math.cos(elapsed * 2.9) * 0.14;
    kitten.headPivot.rotation.x = catPounce * 0.22;

    // Roll the striped ball realistically along its ground velocity!
    const bDx = ballPos.x - prevBallX;
    const bDz = ballPos.y - prevBallZ;
    ball.position.set(ballPos.x, ballGroundY + ballRadius + Math.abs(Math.sin(elapsed * 4.5)) * 0.03, ballPos.y);
    ball.rotation.x += bDz / ballRadius;
    ball.rotation.z -= bDx / ballRadius;

    dogShadow.position.set(dogPos.x, dogGroundY + 0.018, dogPos.y);
    catShadow.position.set(catPos.x, catGroundY + 0.018, catPos.y);
    ballShadow.position.set(ballPos.x, ballGroundY + 0.016, ballPos.y);

    // Update joy hearts
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      h.age += dt;
      if (h.age >= h.maxAge) {
        root.remove(h.sp);
        h.sp.material.dispose();
        hearts.splice(i, 1);
        continue;
      }
      const u = h.age / h.maxAge;
      h.sp.position.y += h.vy * dt;
      h.sp.material.opacity = (1 - u * u) * 0.95;
    }
  }

  return { group: root, update, checkHit, pet };
}
