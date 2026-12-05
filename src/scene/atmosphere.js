import * as THREE from 'three';
import { WATER_Y, createRng, getCreekCenterX, getTerrainHeight } from './layout.js';
import { createSoftMistTexture } from '../textures/materialTextures.js';

const skyVertexShader = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const skyFragmentShader = /* glsl */ `
  precision highp float;

  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunDiscColor;
  uniform float uSunDiscOpacity;
  uniform vec3 uMoonDir;
  uniform float uMoonOpacity;
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.04 + vec2(3.1, 1.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    // Smooth atmospheric vertical sky gradient
    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
    col = mix(col, uZenithColor, smoothstep(0.22, 0.85, h));

    // Soft painterly drifting spring clouds
    if (dir.y > 0.02) {
      vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.15 + vec2(uTime * 0.008, -uTime * 0.004);
      float c1 = fbm(cloudUv * 1.3);
      float c2 = fbm(cloudUv * 2.4 + vec2(4.2, -2.8));
      float cloud = smoothstep(0.46, 0.82, c1 * 0.68 + c2 * 0.32) * smoothstep(0.02, 0.22, dir.y) * (1.0 - smoothstep(0.65, 0.98, dir.y));
      vec3 cloudCol = mix(uHorizonColor * 1.12, uSunDiscColor, 0.28);
      col = mix(col, cloudCol, cloud * 0.34);
    }

    // Soft veiled Morning / Sunset Sun Disc & Mie Halo
    if (uSunDiscOpacity > 0.01) {
      vec3 sDir = normalize(uSunDir);
      float sCos = max(dot(dir, sDir), 0.0);
      float halo = pow(sCos, 10.0) * 0.32 + pow(sCos, 80.0) * 0.55;
      float disc = smoothstep(0.9968, 0.9990, sCos) * 1.45;
      col += uSunDiscColor * (halo + disc) * uSunDiscOpacity;
    }

    // Luminous Spring Moon (朧月) with dreamy misty lunar halo
    if (uMoonOpacity > 0.01) {
      vec3 mDir = normalize(uMoonDir);
      float mCos = max(dot(dir, mDir), 0.0);
      float lunarHalo = pow(mCos, 18.0) * 0.26 + pow(mCos, 140.0) * 0.65;
      float disc = smoothstep(0.9982, 0.9993, mCos);
      // Subtle lunar maria texture on moon face
      float maria = fbm(dir.xy * 42.0) * 0.16;
      vec3 moonTint = vec3(0.92, 0.95, 1.0) * (1.0 - maria);
      col += (vec3(0.62, 0.76, 0.96) * lunarHalo + moonTint * disc * 1.85) * uMoonOpacity;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const fireflyVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aPhase;
  attribute float aSize;
  varying float vPulse;

  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.65 + aPhase) * 0.45 + cos(uTime * 1.3 + aPhase * 1.7) * 0.18;
    p.y += sin(uTime * 0.92 + aPhase * 2.1) * 0.28;
    p.z += cos(uTime * 0.58 + aPhase * 1.4) * 0.45;

    vPulse = 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 2.1 + aPhase * 3.7), 2.2);

    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * uPixelRatio * (18.0 / max(1.0, -mvPos.z));
  }
`;

const fireflyFragmentShader = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying float vPulse;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.4);
    vec3 col = mix(vec3(0.75, 0.98, 0.42), vec3(1.0, 0.96, 0.72), glow);
    gl_FragColor = vec4(col * (1.45 + glow * 1.1), glow * vPulse * uOpacity);
  }
`;

const starVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aPhase;
  attribute float aSize;
  varying float vTwinkle;

  void main() {
    vTwinkle = 0.45 + 0.55 * sin(uTime * 1.8 + aPhase);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const starFragmentShader = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = pow(1.0 - d * 2.0, 2.2) * vTwinkle * uOpacity;
    gl_FragColor = vec4(vec3(0.92, 0.96, 1.0) * 1.3, a);
  }
`;

export function buildAtmosphere(pixelRatio = 1) {
  const group = new THREE.Group();
  group.name = 'Atmosphere';
  const rng = createRng(5505);

  // 1. Procedural Sky Dome with Clouds, Sun Halo & Spring Moon
  const skyUniforms = {
    uZenithColor: { value: new THREE.Color('#7da5ad') },
    uMidColor: { value: new THREE.Color('#bfd0c7') },
    uHorizonColor: { value: new THREE.Color('#e5e2cf') },
    uSunDir: { value: new THREE.Vector3(18, 22, 13).normalize() },
    uSunDiscColor: { value: new THREE.Color('#fff7e0') },
    uSunDiscOpacity: { value: 0.65 },
    uMoonDir: { value: new THREE.Vector3(-2.6, 5.1, -24.0).normalize() },
    uMoonOpacity: { value: 0.0 },
    uTime: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(235, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: skyVertexShader,
    fragmentShader: skyFragmentShader,
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // 2. Twinkling Spring Starfield Dome
  const starCount = 340;
  const starPos = new Float32Array(starCount * 3);
  const starPhase = new Float32Array(starCount);
  const starSize = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.18 + rng() * 0.82); // upper sky hemisphere above mountains
    const r = 215;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    starPhase[i] = rng() * Math.PI * 2;
    starSize[i] = 1.6 + rng() * 2.6;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
  const starUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };
  const starMat = new THREE.ShaderMaterial({
    vertexShader: starVertexShader,
    fragmentShader: starFragmentShader,
    uniforms: starUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  group.add(new THREE.Points(starGeo, starMat));

  // 3. Drifting Poetic Creek & Upstream Valley Mist Layers (山溪薄雾)
  const mistTex = createSoftMistTexture();
  const mistBaseMat = new THREE.SpriteMaterial({
    map: mistTex,
    color: '#e8eee3',
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  const mistSprites = [];
  for (let i = 0; i < 24; i++) {
    let x, z;
    if (i < 18) {
      z = -12 - rng() * 22;
      x = getCreekCenterX(z) + (rng() - 0.5) * 14;
    } else if (i < 21) {
      // Distant west valley mist over orchard & behind new house
      x = -34 + rng() * 18;
      z = -24 - rng() * 14;
    } else {
      // Distant east hillside mist behind vegetable garden
      x = 20 + rng() * 18;
      z = -14 - rng() * 16;
    }
    const y = Math.max(WATER_Y + 0.85, getTerrainHeight(x, z) + 0.85) + rng() * 1.6;
    const sp = new THREE.Sprite(mistBaseMat.clone());
    const sx = 6.5 + rng() * 8.5;
    const sy = 2.6 + rng() * 2.4;
    sp.position.set(x, y, z);
    sp.scale.set(sx, sy, 1);
    group.add(sp);
    mistSprites.push({
      sprite: sp,
      baseX: x,
      baseY: y,
      speed: 0.12 + rng() * 0.16,
      phase: rng() * Math.PI * 2,
      weight: 0.55 + rng() * 0.45,
    });
  }

  // 4. Magical Nighttime Fireflies (春夜萤火) drifting above creek, banks, vegetable garden & house lawns
  const fireflyCount = 140;
  const ffPos = new Float32Array(fireflyCount * 3);
  const ffPhase = new Float32Array(fireflyCount);
  const ffSize = new Float32Array(fireflyCount);

  for (let i = 0; i < fireflyCount; i++) {
    let x, z;
    if (i < 92) {
      z = -14 + rng() * 22;
      x = getCreekCenterX(z) + (rng() - 0.5) * 13.5;
    } else if (i < 118) {
      // West meadow around playground, pet lawn & new house yard
      x = -36 + rng() * 22;
      z = -16 + rng() * 26;
    } else {
      // East meadow & vegetable garden borders
      x = 14 + rng() * 20;
      z = -10 + rng() * 20;
    }
    const gY = Math.max(WATER_Y, getTerrainHeight(x, z));
    ffPos[i * 3] = x;
    ffPos[i * 3 + 1] = gY + 0.35 + rng() * 2.25;
    ffPos[i * 3 + 2] = z;
    ffPhase[i] = rng() * Math.PI * 2;
    ffSize[i] = 5.5 + rng() * 5.5;
  }

  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  ffGeo.setAttribute('aPhase', new THREE.BufferAttribute(ffPhase, 1));
  ffGeo.setAttribute('aSize', new THREE.BufferAttribute(ffSize, 1));

  const fireflyUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };
  const ffMat = new THREE.ShaderMaterial({
    vertexShader: fireflyVertexShader,
    fragmentShader: fireflyFragmentShader,
    uniforms: fireflyUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  group.add(new THREE.Points(ffGeo, ffMat));

  function update(elapsed, mistColor, mistOpacity) {
    skyUniforms.uTime.value = elapsed;
    starUniforms.uTime.value = elapsed;
    fireflyUniforms.uTime.value = elapsed;

    for (const m of mistSprites) {
      m.sprite.position.x = m.baseX + Math.sin(elapsed * m.speed + m.phase) * 2.2;
      m.sprite.position.y = m.baseY + Math.cos(elapsed * m.speed * 0.7 + m.phase) * 0.25;
      m.sprite.material.color.copy(mistColor);
      m.sprite.material.opacity = mistOpacity * m.weight;
    }
  }

  return {
    group,
    skyUniforms,
    starUniforms,
    fireflyUniforms,
    update,
  };
}
