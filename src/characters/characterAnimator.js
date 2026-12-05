import * as THREE from 'three';

class PlushSpring {
  constructor(stiffness = 195, damping = 13.5) {
    this.value = 0;
    this.velocity = 0;
    this.target = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  impulse(amount) {
    this.velocity += amount;
  }

  update(dt) {
    const force = (this.target - this.value) * this.stiffness;
    this.velocity += force * dt;
    this.velocity *= Math.exp(-this.damping * dt);
    this.value += this.velocity * dt;
    return this.value;
  }
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

/**
 * Manages expressive living animations across BOTH seated AND standing-up / strolling poses!
 * Modes: 'sit' (贴贴) | 'stand' (站立) | 'hug' (抱抱) | 'wave' (招手) | 'snack' (奶茶) | 'nap' (打盹)
 */
export class CharacterAnimator {
  constructor(yier, bubu, { onEmitHearts, onEmitDreamZ } = {}) {
    this.yier = yier;
    this.bubu = bubu;
    this.onEmitHearts = onEmitHearts;
    this.onEmitDreamZ = onEmitDreamZ;

    this.mode = 'sit';
    this.accessoriesVisible = true;
    this.accScale = 1.0;

    this.time = 0;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;

    this.pointer = new THREE.Vector2(0, 0);
    this.smoothPointer = new THREE.Vector2(0, 0);

    this.states = {
      yier: this._createCharState(1.4),
      bubu: this._createCharState(2.7)
    };

    this._hugHeartTimer = 0;
    this._napZTimer = 0;
    this._glancePhase = 0;
    this._tmpNeckPos = new THREE.Vector3();
  }

  _createCharState(initialBlinkDelay) {
    return {
      squishSpring: new PlushSpring(220, 12.5),
      nodSpring: new PlushSpring(160, 11.5),
      earSpring: new PlushSpring(260, 11.0),
      patJoyTimer: 0,
      blinkTimer: initialBlinkDelay,
      blinkProgress: 0,
      isBlinking: false,
      doubleBlinkPending: false,
      propScale: 0,
      pinwheelScale: 0
    };
  }

  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;

    // Cheerful spring bounce whenever standing up, sitting down, or changing pose!
    const bounceDir = mode === 'stand' || mode === 'wave' ? 2.4 : -1.5;
    this.states.yier.squishSpring.impulse(bounceDir);
    this.states.bubu.squishSpring.impulse(bounceDir * 0.9);

    if (mode === 'hug' && this.onEmitHearts) {
      this.onEmitHearts(new THREE.Vector3(0, 1.56, 0.2), 5);
    }
  }

  setAccessories(visible) {
    this.accessoriesVisible = visible;
    this.states.yier.earSpring.impulse(3.2);
    this.states.bubu.earSpring.impulse(2.8);
  }

  setPointer(ndcX, ndcY) {
    this.pointer.set(
      THREE.MathUtils.clamp(ndcX, -1, 1),
      THREE.MathUtils.clamp(ndcY, -1, 1)
    );
  }

  triggerPet(charId) {
    const st = this.states[charId];
    const otherId = charId === 'yier' ? 'bubu' : 'yier';
    const otherSt = this.states[otherId];
    if (!st) return;

    st.squishSpring.impulse(-5.2);
    st.nodSpring.impulse(3.4);
    st.earSpring.impulse(7.2);
    st.patJoyTimer = 2.4;

    otherSt.earSpring.impulse(3.2);
    otherSt.nodSpring.impulse(1.1);
    otherSt.patJoyTimer = Math.max(otherSt.patJoyTimer, 0.9);

    if (this.onEmitHearts) {
      const char = charId === 'yier' ? this.yier : this.bubu;
      const worldPos = new THREE.Vector3();
      char.headPivot.getWorldPosition(worldPos);
      worldPos.y += 0.48;
      this.onEmitHearts(worldPos, 6);
    }
  }

  _setExpression(char, { eyes = 'normal', mouth = 'smile', blushBoost = 0 }) {
    const showNormalEyes = eyes === 'normal';
    char.leftEye.eyeRoot.visible = showNormalEyes;
    char.rightEye.eyeRoot.visible = showNormalEyes;
    char.happyEyesGroup.visible = eyes === 'happy';
    char.sleepyEyesGroup.visible = eyes === 'sleepy';

    char.mouths.smile.visible = mouth === 'smile';
    char.mouths.laugh.visible = mouth === 'laugh';
    char.mouths.munch.visible = mouth === 'munch';

    const targetBlush = Math.min(0.98, char.baseBlushOpacity + blushBoost);
    char.blushMat.opacity = THREE.MathUtils.lerp(char.blushMat.opacity, targetBlush, 0.14);
  }

  _updateBlink(char, st, dt) {
    if (st.isBlinking) {
      st.blinkProgress += dt * 11.5;
      if (st.blinkProgress >= Math.PI) {
        st.isBlinking = false;
        st.blinkProgress = 0;
        if (st.doubleBlinkPending) {
          st.doubleBlinkPending = false;
          st.blinkTimer = 0.14;
        } else {
          st.blinkTimer = 2.4 + Math.random() * 3.4;
          st.doubleBlinkPending = Math.random() < 0.24;
        }
      }
    } else {
      st.blinkTimer -= dt;
      if (st.blinkTimer <= 0) {
        st.isBlinking = true;
        st.blinkProgress = 0;
      }
    }

    const closeAmt = st.isBlinking ? Math.sin(st.blinkProgress) : 0;
    const lidRot = THREE.MathUtils.lerp(-1.65, 0.08, closeAmt);
    char.leftEye.lidPivot.rotation.x = lidRot;
    char.rightEye.lidPivot.rotation.x = lidRot;
  }

  update(rawDt, sceneCtx = null) {
    const dt = Math.min(rawDt, 0.05);
    const motionScale = this.reducedMotion ? 0.18 : 1.0;
    this.time += dt * motionScale;
    const t = this.time;

    this.smoothPointer.x = damp(this.smoothPointer.x, this.pointer.x, 5.0, dt);
    this.smoothPointer.y = damp(this.smoothPointer.y, this.pointer.y, 5.0, dt);

    this._glancePhase = Math.sin(t * 0.42);
    const mutualGlance = (this.mode === 'sit' || this.mode === 'stand') && this._glancePhase > 0.68
      ? THREE.MathUtils.smoothstep(this._glancePhase, 0.68, 0.92)
      : 0;

    const targetAcc = this.accessoriesVisible ? 1.0 : 0.0;
    this.accScale = damp(this.accScale, targetAcc, 10.0, dt);
    [this.yier, this.bubu].forEach((ch) => {
      const s = Math.max(0.001, this.accScale);
      ch.accessoriesGroup.visible = this.accScale > 0.02;
      ch.accessoriesGroup.scale.setScalar(s);
      if (ch.headAccessory) {
        ch.headAccessory.visible = this.accScale > 0.02;
        ch.headAccessory.scale.setScalar(s);
      }
    });

    if ((this.mode === 'hug' || this.mode === 'swing' || this.mode === 'seesaw') && this.onEmitHearts) {
      this._hugHeartTimer += dt;
      if (this._hugHeartTimer > (this.mode === 'hug' ? 1.35 : 2.35)) {
        this._hugHeartTimer = 0;
        const origin = new THREE.Vector3();
        this.yier.headPivot.getWorldPosition(origin);
        origin.y += 0.45;
        this.onEmitHearts(origin, 1);
      }
    } else {
      this._hugHeartTimer = 0.7;
    }

    if (this.mode === 'nap' && this.onEmitDreamZ) {
      this._napZTimer += dt;
      if (this._napZTimer > 1.75) {
        this._napZTimer = 0;
        const side = Math.random() > 0.5 ? -0.35 : 0.35;
        this.onEmitDreamZ(new THREE.Vector3(side, 1.56, 0.15));
      }
    } else {
      this._napZTimer = 1.0;
    }

    this._updateCharacter(this.yier, this.states.yier, true, t, dt, mutualGlance, sceneCtx);
    this._updateCharacter(this.bubu, this.states.bubu, false, t, dt, mutualGlance, sceneCtx);
  }

  _updateCharacter(char, st, isYier, t, dt, mutualGlance, sceneCtx = null) {
    const phase = isYier ? 0 : 1.15;
    if (st.patJoyTimer > 0) st.patJoyTimer = Math.max(0, st.patJoyTimer - dt);

    const squish = st.squishSpring.update(dt);
    const nod = st.nodSpring.update(dt);
    const earBounce = st.earSpring.update(dt);

    const breathSpeed = this.mode === 'nap' ? 1.25 : 2.1;
    const breathAmp = this.mode === 'nap' ? 0.022 : 0.014;
    const breath = Math.sin(t * breathSpeed + phase) * breathAmp;

    let targetX = isYier ? -0.62 : 0.62;
    let targetZ = isYier ? 0.06 : 0.02;
    let targetRotY = isYier ? 0.22 : -0.22;

    let bodyTiltZ = Math.sin(t * 1.15 + phase) * 0.028;
    let bodyTiltX = 0.02;
    // Standing places short stubby soles cleanly at y=0.0; sitting lowers torso by -0.085 so hips rest snugly on blanket!
    let baseStandY = -0.085;
    let hopY = 0.0;

    let headYaw = this.smoothPointer.x * 0.24;
    let headPitch = -this.smoothPointer.y * 0.13 + Math.sin(t * 1.3 + phase) * 0.022;
    let headRoll = Math.sin(t * 1.1 + phase) * 0.04;

    // Right-hand rule on -Y arms: leftArm z<0 outward (-X), rightArm z>0 outward (+X)
    let lArm = [-0.24, 0.12, -0.48];
    let rArm = [-0.24, -0.12, 0.48];

    // Articulated vertical-by-default legs [rotX, rotY, rotZ]:
    // Seated default: rotX = -1.48 extends stubby legs forward & slightly splayed on the blanket!
    let lLeg = [-1.48, -0.26, -0.12];
    let rLeg = [-1.48, 0.26, 0.12];

    let eyeState = 'normal';
    let mouthState = isYier ? 'laugh' : 'smile';
    let blushBoost = 0;
    let showBoba = false;
    let showPinwheel = false;

    if (this.mode === 'sit') {
      if (mutualGlance > 0.01) {
        const towardPartner = isYier ? 0.32 : -0.32;
        headYaw = THREE.MathUtils.lerp(headYaw, towardPartner, mutualGlance);
        headRoll += (isYier ? -0.08 : 0.08) * mutualGlance;
        blushBoost = 0.09 * mutualGlance;
        if (!isYier && mutualGlance > 0.45) mouthState = 'laugh';
      }
      // Cute subtle seated foot bounce
      lLeg[0] = -1.48 + Math.sin(t * 1.9 + phase) * 0.06;
      rLeg[0] = -1.48 + Math.cos(t * 1.9 + phase) * 0.06;
    } else if (this.mode === 'stand') {
      // STANDING UP & HAPPY STROLLING POSE! Feet grounded cleanly at y = 0.0!
      baseStandY = 0.0;
      targetX = isYier ? -0.62 : 0.62;
      targetZ = isYier ? 0.12 : 0.04;
      targetRotY = isYier ? 0.18 : -0.18;

      const walkFreq = 4.6;
      const walkPhase = t * walkFreq + (isYier ? 0 : 0.65);
      const stride = Math.sin(walkPhase);
      const stepBounce = Math.abs(Math.sin(walkPhase));

      hopY = Math.pow(stepBounce, 1.35) * 0.055;
      bodyTiltZ = stride * 0.062;
      bodyTiltX = 0.05;

      // Alternating stubby legs stepping cleanly downward & showing cute little soles!
      lLeg = [stride * 0.50, -0.06, -0.04];
      rLeg = [-stride * 0.50, 0.06, 0.04];

      // Cheerful outward-angled little nub arms swinging joyfully like Images 1 & 5!
      lArm = [-stride * 0.46 - 0.10, 0.10, -0.68 - stepBounce * 0.14];
      rArm = [stride * 0.46 - 0.10, -0.10, 0.68 + stepBounce * 0.14];

      headRoll = -stride * 0.06;
      headPitch = -0.02 + stepBounce * 0.035;

      if (mutualGlance > 0.01) {
        const towardPartner = isYier ? 0.30 : -0.30;
        headYaw = THREE.MathUtils.lerp(headYaw, towardPartner, mutualGlance);
        blushBoost = 0.08 * mutualGlance;
      }

      eyeState = 'normal';
      mouthState = isYier ? 'laugh' : (stepBounce > 0.72 ? 'laugh' : 'smile');
      blushBoost = Math.max(blushBoost, 0.05);
    } else if (this.mode === 'hug') {
      // Cozy seated tangential cheek-to-cheek snuggle!
      targetX = isYier ? -0.54 : 0.54;
      targetZ = isYier ? 0.14 : -0.02;
      targetRotY = isYier ? 0.34 : -0.36;

      bodyTiltZ = isYier ? -0.10 : 0.07;
      bodyTiltX = 0.03;

      headYaw = isYier ? 0.22 : -0.24;
      headRoll = isYier ? -0.13 + Math.sin(t * 1.6) * 0.02 : 0.10 - Math.sin(t * 1.6) * 0.02;
      headPitch = 0.03;

      if (isYier) {
        rArm = [-0.84, -0.22, 0.44];
        lArm = [-0.52, 0.24, -0.18];
      } else {
        lArm = [-0.72, 0.22, -0.66];
        rArm = [-0.45, -0.20, 0.18];
      }

      eyeState = 'happy';
      mouthState = 'smile';
      blushBoost = 0.12;
    } else if (this.mode === 'wave') {
      // Standing Up & Waving Happily! Yier clutches her spinning rainbow pinwheel while hopping!
      baseStandY = 0.0;
      showPinwheel = isYier;
      targetX = isYier ? -0.64 : 0.64;
      targetRotY = isYier ? 0.14 : -0.14;

      const bounceWave = Math.abs(Math.sin(t * 4.4 + phase * 0.45));
      const swingDir = Math.sin(t * 4.4 + phase * 0.45);
      hopY = Math.pow(bounceWave, 1.4) * 0.10;
      bodyTiltZ = swingDir * 0.062;

      headPitch = -0.05 + bounceWave * 0.045;
      headRoll = swingDir * 0.09;

      lLeg = [-bounceWave * 0.34 + 0.06, -0.12, -0.10 - bounceWave * 0.10];
      rLeg = [-bounceWave * 0.34 + 0.06, 0.12, 0.10 + bounceWave * 0.10];

      const waveSwing = Math.sin(t * 8.5 + phase) * 0.26;
      if (isYier) {
        lArm = [-0.36, 0.14, -1.72 - waveSwing * 0.32];
        rArm = [-0.48, -0.2, 0.68 + waveSwing * 0.2];
      } else {
        rArm = [-0.28, -0.12, 2.28 + waveSwing];
        lArm = [-0.52, 0.2, -0.58 - waveSwing * 0.2];
      }

      eyeState = isYier ? 'normal' : 'happy';
      mouthState = 'laugh';
      blushBoost = 0.10;
    } else if (this.mode === 'snack') {
      // Cozy Seated Bubble Pearl Milk Tea Time!
      showBoba = true;
      targetX = isYier ? -0.64 : 0.64;
      targetRotY = isYier ? 0.18 : -0.18;

      const sip = Math.sin(t * 2.8 + phase);
      if (isYier) {
        rArm = [-1.14 + sip * 0.06, -0.24, -0.12];
        lArm = [-0.52, 0.22, -0.22];
        headPitch = 0.03 + sip * 0.025;
        headRoll = -0.05 + Math.sin(t * 2.0) * 0.035;
        bodyTiltZ = Math.sin(t * 2.0) * 0.03;

        eyeState = sip > 0.7 ? 'happy' : 'normal';
        mouthState = sip > 0.15 ? 'laugh' : 'munch';
        blushBoost = 0.10;
      } else {
        lArm = [-1.14 + sip * 0.06, 0.24, 0.12];
        rArm = [-0.48, -0.20, 0.22];
        headYaw = -0.16 + Math.sin(t * 1.5) * 0.05;
        headRoll = 0.05;
        headPitch = 0.04 + sip * 0.025;

        eyeState = sip > 0.7 ? 'happy' : 'normal';
        mouthState = sip > 0.25 ? 'munch' : 'smile';
        blushBoost = 0.08;
      }
    } else if (this.mode === 'nap') {
      targetX = isYier ? -0.55 : 0.55;
      targetZ = isYier ? 0.08 : 0.0;
      targetRotY = isYier ? 0.16 : -0.16;

      bodyTiltZ = isYier ? -0.08 : 0.07;
      bodyTiltX = 0.06 + breath * 1.1;

      headYaw = isYier ? 0.08 : -0.08;
      headPitch = 0.14 + breath * 1.2;
      headRoll = isYier ? -0.14 : 0.13;

      lArm = [-0.46, 0.22, -0.14];
      rArm = [-0.46, -0.22, 0.14];

      eyeState = 'sleepy';
      mouthState = 'smile';
      blushBoost = 0.06;
    } else if (this.mode === 'kite') {
      // Flying a Kite Together on the Breezy Meadow!
      baseStandY = 0.0;
      targetX = isYier ? -0.55 : 0.72;
      targetZ = isYier ? 0.12 : -0.10;
      targetRotY = isYier ? 0.16 : -0.26;

      const tug = Math.sin(t * 2.6 + phase) * 0.18;
      const joyHop = Math.abs(Math.sin(t * 4.2 + phase));
      hopY = isYier ? Math.pow(joyHop, 1.8) * 0.055 : Math.pow(joyHop, 1.35) * 0.12;
      bodyTiltZ = Math.sin(t * 2.4 + phase) * 0.065;
      bodyTiltX = -0.10;

      headPitch = -0.22 + Math.sin(t * 1.9 + phase) * 0.04; // Leaning & gazing UP joyfully at the soaring kite!
      headYaw = (isYier ? 0.14 : -0.16) + Math.sin(t * 1.4) * 0.12;
      headRoll = Math.sin(t * 2.2 + phase) * 0.065;

      if (isYier) {
        // Yier raises left paw holding wooden kite spool & steadies string with right paw
        lArm = [-1.52 + tug, 0.12, -0.36];
        rArm = [-0.98 + tug * 0.7, -0.28, 0.24];
        lLeg = [Math.sin(t * 3.8) * 0.24, -0.06, -0.04];
        rLeg = [-Math.sin(t * 3.8) * 0.24, 0.06, 0.04];
      } else {
        // Bubu bounces & cheers watching the kite soar high!
        lArm = [-0.42, 0.14, -1.78 - Math.sin(t * 7.5) * 0.22];
        rArm = [-0.42, -0.14, 1.78 + Math.sin(t * 7.5) * 0.22];
        lLeg = [-joyHop * 0.34, -0.10, -0.08];
        rLeg = [-joyHop * 0.34, 0.10, 0.08];
      }

      eyeState = isYier ? (tug > 0.10 ? 'happy' : 'normal') : 'happy';
      mouthState = 'laugh';
      blushBoost = 0.11;
    } else if (this.mode === 'run') {
      // Joyful Energetic Meadow Grass Sprint & Chase! (Root position/yaw driven externally along figure-8)
      baseStandY = 0.0;
      const runPhase = t * 9.4 + (isYier ? 0 : 1.1);
      const stride = Math.sin(runPhase);
      const bounce = Math.abs(Math.sin(runPhase));

      hopY = Math.pow(bounce, 1.15) * 0.16;
      bodyTiltX = 0.17;
      bodyTiltZ = stride * 0.13;

      headPitch = -0.08 + bounce * 0.05;
      headRoll = -stride * 0.11;
      headYaw = Math.sin(t * 2.2 + phase) * 0.14;

      // Wide happy airplane-run arms & brisk churning stubby legs!
      lArm = [-stride * 0.78 - 0.14, 0.12, -1.16 - bounce * 0.18];
      rArm = [stride * 0.78 - 0.14, -0.12, 1.16 + bounce * 0.18];
      lLeg = [stride * 0.88, -0.06, -0.06];
      rLeg = [-stride * 0.88, 0.06, 0.06];

      eyeState = bounce > 0.65 ? 'happy' : 'normal';
      mouthState = 'laugh';
      blushBoost = 0.13;
    } else if (this.mode === 'swing') {
      // Swinging Together Side-by-Side on the Playground Wooden Swings!
      baseStandY = -0.06;
      const ang = sceneCtx?.swingAngles ? sceneCtx.swingAngles[isYier ? 0 : 1] : Math.sin(t * 2.35 + phase) * 0.5;
      // Forward upswing (-ang > 0) kicks legs straight forward and leans happily back!
      const forwardPump = THREE.MathUtils.clamp(-ang / 0.54, -1, 1);

      bodyTiltX = -forwardPump * 0.16;
      bodyTiltZ = Math.sin(t * 2.35 + phase) * 0.05;
      headPitch = -0.12 - Math.max(0, forwardPump) * 0.14;
      headYaw = isYier ? 0.12 : -0.12;
      headRoll = (isYier ? -0.06 : 0.06) + Math.sin(t * 2.35 + phase) * 0.06;

      // Both stubby paws reach outward to grip the twin swing chains!
      lArm = [-0.68, 0.10, -0.88];
      rArm = [-0.68, -0.10, 0.88];

      // Authentic swing-pumping leg extension on upswing & tuck on backswing!
      const legKick = -1.24 - forwardPump * 0.42;
      lLeg = [legKick, -0.18, -0.08];
      rLeg = [legKick, 0.18, 0.08];

      eyeState = Math.abs(forwardPump) > 0.55 ? 'happy' : 'normal';
      mouthState = 'laugh';
      blushBoost = 0.12;
    } else if (this.mode === 'seesaw') {
      // Riding the Wooden Seesaw Face-to-Face!
      baseStandY = -0.05;
      const sAng = sceneCtx?.seesawAngle ?? Math.sin(t * 1.95) * 0.25;
      // Yier sits at left (-X): rises high when seesawAngle < 0; Bubu rises high when seesawAngle > 0
      const lift = isYier ? -sAng / 0.25 : sAng / 0.25;
      const highJoy = Math.max(0, lift);

      bodyTiltX = 0.12 - highJoy * 0.10;
      bodyTiltZ = Math.sin(t * 3.8 + phase) * 0.05;
      headPitch = -highJoy * 0.12 + 0.04;
      headYaw = 0;
      headRoll = Math.sin(t * 2.4 + phase) * 0.08;

      // Both paws reach forward to clutch the curved steel seesaw handle!
      lArm = [-1.08, 0.18, -0.20];
      rArm = [-1.08, -0.18, 0.20];

      // Stubby legs straddle plank and kick excitedly when lifted high!
      const kick = Math.sin(t * 8.5 + phase) * 0.22 * highJoy;
      lLeg = [-1.08 - highJoy * 0.28 + kick, -0.46, -0.22];
      rLeg = [-1.08 - highJoy * 0.28 - kick, 0.46, 0.22];

      eyeState = highJoy > 0.45 ? 'happy' : 'normal';
      mouthState = 'laugh';
      blushBoost = 0.11;
    }

    if (st.patJoyTimer > 0) {
      eyeState = 'happy';
      if (this.mode !== 'nap') {
        mouthState = 'laugh';
      }
      blushBoost = Math.max(blushBoost, 0.14 * Math.min(1, st.patJoyTimer));
    }

    this._setExpression(char, { eyes: eyeState, mouth: mouthState, blushBoost });
    if (eyeState === 'normal') {
      this._updateBlink(char, st, dt);
    }

    const externalRoot = this.mode === 'run' || this.mode === 'swing' || this.mode === 'seesaw';
    if (!externalRoot) {
      char.root.position.x = damp(char.root.position.x, targetX, 5.5, dt);
      char.root.position.z = damp(char.root.position.z, targetZ, 5.5, dt);
      char.root.position.y = damp(char.root.position.y, 0.0, 8.0, dt);
      char.root.rotation.x = damp(char.root.rotation.x, 0.0, 8.0, dt);
      char.root.rotation.z = damp(char.root.rotation.z, 0.0, 8.0, dt);
      char.root.rotation.y = damp(char.root.rotation.y, targetRotY, 5.5, dt);
    }

    const squashY = 1.0 + squish * 0.095 + breath * 0.72 + (hopY > 0.01 ? hopY * 0.38 : 0);
    const squashXZ = 1.0 / Math.sqrt(Math.max(0.75, squashY));
    char.bouncePivot.scale.set(squashXZ, squashY, squashXZ);
    char.bouncePivot.position.y = damp(char.bouncePivot.position.y, baseStandY + hopY, 10.5, dt);

    char.bodyGroup.rotation.z = damp(char.bodyGroup.rotation.z, bodyTiltZ, 6.5, dt);
    char.bodyGroup.rotation.x = damp(char.bodyGroup.rotation.x, bodyTiltX, 6.5, dt);
    char.bodyGroup.scale.set(1.0 + breath * 0.85, 1.0 + breath * 0.45, 1.0 + breath * 1.05);

    // Exact anatomical neck-joint tracking: locks headPivot onto the moving top of bodyGroup so Yier's scarf NEVER gaps!
    const neckPivot = char.neckPivot || char.headPivot;
    const neckLocalY = 0.665 * char.bodyGroup.scale.y;
    const neckLocalZ = 0.01 * char.bodyGroup.scale.z;
    this._tmpNeckPos.set(0, neckLocalY, neckLocalZ).applyEuler(char.bodyGroup.rotation);

    const targetNeckPitch = char.bodyGroup.rotation.x * 0.48 + headPitch + nod * 0.08;
    const targetNeckRoll = char.bodyGroup.rotation.z * 0.48 + headRoll;
    const smoothYaw = damp(neckPivot.rotation.y, headYaw, 6.5, dt);
    const smoothPitch = damp(neckPivot.rotation.x, targetNeckPitch, 7.0, dt);
    const smoothRoll = damp(neckPivot.rotation.z, targetNeckRoll, 6.5, dt);

    // Keep chin seated snugly right into the collar seam whenever looking up, nodding, or tilting!
    const relPitch = smoothPitch - char.bodyGroup.rotation.x;
    const relRoll = smoothRoll - char.bodyGroup.rotation.z;
    const chinTuckY = -Math.abs(relPitch) * 0.082 - Math.abs(relRoll) * 0.045;
    const chinTuckZ = Math.max(0, -relPitch) * 0.065;

    neckPivot.position.set(
      this._tmpNeckPos.x,
      this._tmpNeckPos.y + breath * 0.16 + squish * 0.025 + chinTuckY,
      this._tmpNeckPos.z + chinTuckZ
    );
    neckPivot.rotation.set(smoothPitch, smoothYaw, smoothRoll);

    const napEarDroop = this.mode === 'nap' ? 0.12 : 0;
    const earWiggle = Math.sin(t * 2.8 + phase) * 0.022 + earBounce * 0.075 - hopY * 0.50;
    char.leftEarPivot.rotation.z = damp(char.leftEarPivot.rotation.z, 0.46 + napEarDroop + earWiggle, 10.0, dt);
    char.rightEarPivot.rotation.z = damp(char.rightEarPivot.rotation.z, -0.46 - napEarDroop - earWiggle, 10.0, dt);

    if (char.headAccessory) {
      char.headAccessory.rotation.z = Math.sin(t * 3.4) * 0.08 + earBounce * 0.12;
      char.headAccessory.rotation.x = Math.cos(t * 2.6) * 0.05;
    }

    char.leftArmPivot.rotation.x = damp(char.leftArmPivot.rotation.x, lArm[0], 8.5, dt);
    char.leftArmPivot.rotation.y = damp(char.leftArmPivot.rotation.y, lArm[1], 8.5, dt);
    char.leftArmPivot.rotation.z = damp(char.leftArmPivot.rotation.z, lArm[2], 8.5, dt);

    char.rightArmPivot.rotation.x = damp(char.rightArmPivot.rotation.x, rArm[0], 8.5, dt);
    char.rightArmPivot.rotation.y = damp(char.rightArmPivot.rotation.y, rArm[1], 8.5, dt);
    char.rightArmPivot.rotation.z = damp(char.rightArmPivot.rotation.z, rArm[2], 8.5, dt);

    // Smooth 3-axis leg transitions between seated forward legs & upright stepping standing legs!
    char.leftLegPivot.rotation.x = damp(char.leftLegPivot.rotation.x, lLeg[0], 9.0, dt);
    char.leftLegPivot.rotation.y = damp(char.leftLegPivot.rotation.y, lLeg[1], 9.0, dt);
    char.leftLegPivot.rotation.z = damp(char.leftLegPivot.rotation.z, lLeg[2], 9.0, dt);

    char.rightLegPivot.rotation.x = damp(char.rightLegPivot.rotation.x, rLeg[0], 9.0, dt);
    char.rightLegPivot.rotation.y = damp(char.rightLegPivot.rotation.y, rLeg[1], 9.0, dt);
    char.rightLegPivot.rotation.z = damp(char.rightLegPivot.rotation.z, rLeg[2], 9.0, dt);

    const excited = this.mode === 'wave' || this.mode === 'stand' || this.mode === 'run' || this.mode === 'kite' || this.mode === 'swing' || this.mode === 'seesaw' || st.patJoyTimer > 0;
    const wagSpeed = excited ? 11.5 : 3.2;
    const wagAmp = this.mode === 'nap' ? 0.02 : excited ? 0.26 : 0.07;
    char.tailMesh.rotation.y = Math.sin(t * wagSpeed + phase) * wagAmp;

    if (char.heldProp) {
      st.propScale = damp(st.propScale, showBoba ? 1.14 : 0.0, 9.0, dt);
      char.heldProp.visible = st.propScale > 0.02;
      char.heldProp.scale.setScalar(Math.max(0.001, st.propScale));
    }

    if (char.heldPinwheel) {
      st.pinwheelScale = damp(st.pinwheelScale, showPinwheel ? 1.0 : 0.0, 9.0, dt);
      char.heldPinwheel.visible = st.pinwheelScale > 0.02;
      char.heldPinwheel.scale.setScalar(Math.max(0.001, st.pinwheelScale));
      if (char.heldPinwheel.userData.rotor && showPinwheel) {
        char.heldPinwheel.userData.rotor.rotation.z -= dt * 5.8;
      }
    }
  }
}
