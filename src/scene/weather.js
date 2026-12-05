import * as THREE from 'three';
import { LANDMARKS, createRng } from './layout.js';
import { createSnowflakeTexture } from '../textures/botanicalTextures.js';

/**
 * Shared environment shader helper: smoothly accumulates sparkling white snow on upward-facing surfaces
 * (terrain banks, mossy rocks, yukimi-doro lantern roofs, curved slate cottage/pavilion roofs, bridge rails).
 */
export function applySnowCapShader(material, envUniforms, options = {}) {
  const {
    minY = -10.0,       // prevents snow inside the creek bed (use ~0.12 for terrain)
    threshold = 0.44,   // upward normal cutoff
    strength = 0.94,
    keySuffix = 'snow',
  } = options;

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  material.customProgramCacheKey = () => `${prevKey}_snowcap_${keySuffix}_${minY}_${threshold}`;

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);

    shader.uniforms.uSnowAmount = envUniforms.uSnowAmount;
    shader.uniforms.uSnowColor = envUniforms.uSnowColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSnowWorldPos;
        varying vec3 vSnowWorldNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 swp = vec4(transformed, 1.0);
        vec3 swn = objectNormal;
        #ifdef USE_INSTANCING
          swp = instanceMatrix * swp;
          swn = mat3(instanceMatrix) * swn;
        #endif
        vSnowWorldPos = (modelMatrix * swp).xyz;
        vSnowWorldNormal = normalize(mat3(modelMatrix) * swn);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uSnowAmount;
        uniform vec3 uSnowColor;
        varying vec3 vSnowWorldPos;
        varying vec3 vSnowWorldNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uSnowAmount > 0.005) {
          float sNoise = sin(vSnowWorldPos.x * 1.45 + cos(vSnowWorldPos.z * 1.25)) * 0.14
                       + sin(vSnowWorldPos.x * 4.3 - vSnowWorldPos.z * 3.9) * 0.06;
          float upMask = smoothstep(${threshold.toFixed(2)}, ${(threshold + 0.42).toFixed(2)}, vSnowWorldNormal.y + sNoise);
          float hMask = smoothstep(${minY.toFixed(2)}, ${(minY + 0.24).toFixed(2)}, vSnowWorldPos.y);
          float snowBlend = clamp(upMask * hMask * uSnowAmount * ${strength.toFixed(2)}, 0.0, 0.96);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, snowBlend);
        }`
      );
  };

  return material;
}

// =========================================================================
// GPU RAIN STREAKS (细雨丝) + SWIRLING 3D SNOWFLAKES (雪花纷飞)
// Dual-tier coverage: camera-following dense local volume + full 122m x 104m world curtain!
// Excludes rain/snow inside Walk-in House, Creek Cottage, and Tea Pavilion interiors.
// =========================================================================
const roofExclusionChunk = /* glsl */ `
  uniform vec3 uHouseCenter;
  uniform vec2 uHouseRot;    // (cos(rotY), sin(rotY))
  uniform vec3 uCottageCenter;
  uniform vec2 uCottageRot;
  uniform vec3 uPavCenter;
  uniform vec2 uPavRot;

  float getShelterMask(vec3 p) {
    // 1. Walk-in Woodland House interior box (9.4m x 7.4m, roof peak ~4.3m above padY)
    vec2 hd = p.xz - uHouseCenter.xz;
    float hlx = hd.x * uHouseRot.x - hd.y * uHouseRot.y;
    float hlz = hd.x * uHouseRot.y + hd.y * uHouseRot.x;
    float inHouse = step(abs(hlx), 4.95) * step(abs(hlz), 4.05) * step(p.y, uHouseCenter.y + 4.35);

    // 2. Creek Cottage interior/eaves footprint
    vec2 cd = p.xz - uCottageCenter.xz;
    float clx = cd.x * uCottageRot.x - cd.y * uCottageRot.y;
    float clz = cd.x * uCottageRot.y + cd.y * uCottageRot.x;
    float inCottage = step(abs(clx), 3.95) * step(abs(clz), 2.85) * step(p.y, uCottageCenter.y + 3.85);

    // 3. Tea Pavilion thatched roof shelter
    vec2 pd = p.xz - uPavCenter.xz;
    float plx = pd.x * uPavRot.x - pd.y * uPavRot.y;
    float plz = pd.x * uPavRot.y + pd.y * uPavRot.x;
    float inPav = step(abs(plx), 1.95) * step(abs(plz), 1.75) * step(p.y, uPavCenter.y + 3.05);

    return clamp(1.0 - max(inHouse, max(inCottage, inPav)), 0.0, 1.0);
  }
`;

const rainVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  uniform vec3 uFocusPos;
  ${roofExclusionChunk}
  attribute vec3 aAnchor;
  attribute vec3 aDims; // x = speed, y = length, z = tier (0 = dense local camera tile, 1 = wide full-world curtain)
  attribute float aPhase;

  varying vec2 vUv;
  varying float vFade;

  void main() {
    vUv = uv;
    float isWide = aDims.z;
    float fallH = mix(22.0, 28.0, isWide);
    float yTop = mix(max(16.5, uFocusPos.y + 13.5), 26.5, isWide);
    float speed = aDims.x;

    // Continuously loop raindrop height across full elevation (creek bed up to hillside orchard!)
    float rawY = aAnchor.y - uTime * speed;
    float y = yTop - mod(yTop - rawY, fallH);

    // Subtle wind-driven horizontal slant
    float windTilt = (0.16 + uWindStrength * 0.18);
    float driftX = (yTop - y) * windTilt * 0.25;
    float driftZ = sin(aPhase + uTime * 0.5) * 0.08;

    float x;
    float z;
    if (isWide < 0.5) {
      // Local tier: world-locked modulo wrap around active camera/target focus (44m x 44m lush coverage anywhere!)
      float span = 44.0;
      float halfSpan = span * 0.5;
      x = uFocusPos.x + mod(aAnchor.x + driftX - uFocusPos.x + halfSpan, span) - halfSpan;
      z = uFocusPos.z + mod(aAnchor.z + driftZ - uFocusPos.z + halfSpan, span) - halfSpan;
    } else {
      // Wide tier: full-world 124m x 106m curtain covering vegetable garden, playground, house, orchard & overview!
      float spanX = 124.0;
      float spanZ = 106.0;
      x = mod(aAnchor.x + driftX + 3.0 + spanX * 0.5, spanX) - spanX * 0.5 - 3.0;
      z = mod(aAnchor.z + driftZ + 3.0 + spanZ * 0.5, spanZ) - spanZ * 0.5 - 3.0;
    }

    vec3 center = vec3(x, y, z);
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 streakDir = normalize(vec3(windTilt, 1.0, 0.06));

    float halfW = mix(0.0115, 0.0145, isWide);
    float halfL = aDims.y * 0.5;
    vec3 worldPos = center + camRight * (position.x * halfW) + streakDir * (position.y * halfL);

    float verticalFade = smoothstep(-0.6, 1.2, y) * smoothstep(yTop, yTop - 3.4, y);
    float shelter = getShelterMask(center);
    vFade = verticalFade * shelter * mix(1.0, 0.78, isWide);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const rainFragmentShader = /* glsl */ `
  precision highp float;
  uniform vec3 uRainColor;
  uniform float uRainOpacity;
  varying vec2 vUv;
  varying float vFade;

  void main() {
    if (uRainOpacity < 0.005 || vFade < 0.005) discard;
    float edgeX = 1.0 - abs(vUv.x * 2.0 - 1.0);
    float edgeY = sin(vUv.y * 3.14159);
    float a = edgeX * edgeY * vFade * uRainOpacity * 0.52;
    if (a < 0.005) discard;
    gl_FragColor = vec4(uRainColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const snowVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  uniform float uPixelRatio;
  uniform vec3 uFocusPos;
  ${roofExclusionChunk}
  attribute vec4 aSeed; // x = speed, y = phase, z = size, w = tier (0 = dense local tile, 1 = wide world)

  varying float vFade;

  void main() {
    float isWide = aSeed.w;
    float fallH = mix(20.0, 26.5, isWide);
    float yTop = mix(max(15.5, uFocusPos.y + 12.0), 25.5, isWide);
    float speed = aSeed.x;
    float phase = aSeed.y;

    float y = yTop - mod(yTop - (position.y - uTime * speed), fallH);
    float swirlX = sin(uTime * 0.85 + phase) * 0.55 + uTime * (0.28 + uWindStrength * 0.42);
    float swirlZ = cos(uTime * 0.72 + phase * 1.3) * 0.48 + uTime * 0.12;

    float x;
    float z;
    if (isWide < 0.5) {
      float span = 46.0;
      float halfSpan = span * 0.5;
      x = uFocusPos.x + mod(position.x + swirlX - uFocusPos.x + halfSpan, span) - halfSpan;
      z = uFocusPos.z + mod(position.z + swirlZ - uFocusPos.z + halfSpan, span) - halfSpan;
    } else {
      float spanX = 124.0;
      float spanZ = 106.0;
      x = mod(position.x + swirlX + 3.0 + spanX * 0.5, spanX) - spanX * 0.5 - 3.0;
      z = mod(position.z + swirlZ + 3.0 + spanZ * 0.5, spanZ) - spanZ * 0.5 - 3.0;
    }

    vec3 worldPos = vec3(x, y, z);
    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float verticalFade = smoothstep(-0.4, 0.9, y) * smoothstep(yTop, yTop - 3.2, y);
    vFade = verticalFade * getShelterMask(worldPos);
    float ptSize = aSeed.z * uPixelRatio * (16.5 / max(1.5, -mvPos.z));
    gl_PointSize = clamp(ptSize, 1.8 * uPixelRatio, 20.0 * uPixelRatio);
  }
`;

const snowFragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec3 uSnowTint;
  uniform float uSnowOpacity;
  varying float vFade;

  void main() {
    if (uSnowOpacity < 0.005 || vFade < 0.005) discard;
    vec4 tex = texture2D(uMap, gl_PointCoord);
    float a = tex.a * vFade * uSnowOpacity * 0.92;
    if (a < 0.01) discard;
    gl_FragColor = vec4(tex.rgb * uSnowTint, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function buildWeatherSystem(pixelRatio = 1) {
  const group = new THREE.Group();
  group.name = 'WeatherEffects';
  const rng = createRng(7331);

  const wh = LANDMARKS.walkinHouse;
  const cot = LANDMARKS.cottage;
  const pav = LANDMARKS.pavilion;

  const sharedShelterUniforms = {
    uHouseCenter: { value: new THREE.Vector3(wh.x, wh.padY, wh.z) },
    uHouseRot: { value: new THREE.Vector2(Math.cos(wh.rotY), Math.sin(wh.rotY)) },
    uCottageCenter: { value: new THREE.Vector3(cot.x, cot.padY, cot.z) },
    uCottageRot: { value: new THREE.Vector2(Math.cos(cot.rotY), Math.sin(cot.rotY)) },
    uPavCenter: { value: new THREE.Vector3(pav.x, pav.padY, pav.z) },
    uPavRot: { value: new THREE.Vector2(Math.cos(pav.rotY), Math.sin(pav.rotY)) },
    uFocusPos: { value: new THREE.Vector3(0, 2.0, 0) },
  };

  // 1. 5,200 GPU-Animated Slanted Rain Streaks (2,200 dense focus-tile + 3,000 full-world curtain!)
  const localRainCount = 2200;
  const wideRainCount = 3000;
  const rainCount = localRainCount + wideRainCount;
  const baseQuad = new THREE.PlaneGeometry(2, 2);
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.index = baseQuad.index;
  rainGeo.attributes.position = baseQuad.attributes.position;
  rainGeo.attributes.uv = baseQuad.attributes.uv;

  const anchors = new Float32Array(rainCount * 3);
  const dims = new Float32Array(rainCount * 3);
  const phases = new Float32Array(rainCount);

  for (let i = 0; i < rainCount; i++) {
    const isWide = i >= localRainCount;
    if (!isWide) {
      anchors[i * 3] = (rng() - 0.5) * 44;
      anchors[i * 3 + 1] = rng() * 22.0 - 2.0;
      anchors[i * 3 + 2] = (rng() - 0.5) * 44;
      dims[i * 3] = 11.8 + rng() * 5.6;
      dims[i * 3 + 1] = 0.46 + rng() * 0.48;
      dims[i * 3 + 2] = 0.0;
    } else {
      anchors[i * 3] = (rng() - 0.5) * 124 - 3.0;
      anchors[i * 3 + 1] = rng() * 28.0 - 1.5;
      anchors[i * 3 + 2] = (rng() - 0.5) * 106 - 3.0;
      dims[i * 3] = 12.2 + rng() * 5.8;
      dims[i * 3 + 1] = 0.56 + rng() * 0.55;
      dims[i * 3 + 2] = 1.0;
    }
    phases[i] = rng() * Math.PI * 2;
  }

  rainGeo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchors, 3));
  rainGeo.setAttribute('aDims', new THREE.InstancedBufferAttribute(dims, 3));
  rainGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  rainGeo.instanceCount = rainCount;

  const rainUniforms = {
    ...sharedShelterUniforms,
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uRainColor: { value: new THREE.Color('#dde9ee') },
    uRainOpacity: { value: 0.0 },
  };

  const rainMat = new THREE.ShaderMaterial({
    vertexShader: rainVertexShader,
    fragmentShader: rainFragmentShader,
    uniforms: rainUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const rainMesh = new THREE.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 6;
  group.add(rainMesh);

  // 2. 4,200 Swirling Multi-Size Snowflakes (1,800 dense focus-tile + 2,400 full-world curtain!)
  const localSnowCount = 1800;
  const wideSnowCount = 2400;
  const snowCount = localSnowCount + wideSnowCount;
  const snowPos = new Float32Array(snowCount * 3);
  const snowSeeds = new Float32Array(snowCount * 4);
  for (let i = 0; i < snowCount; i++) {
    const isWide = i >= localSnowCount;
    if (!isWide) {
      snowPos[i * 3] = (rng() - 0.5) * 46;
      snowPos[i * 3 + 1] = rng() * 20.0 - 1.5;
      snowPos[i * 3 + 2] = (rng() - 0.5) * 46;
      snowSeeds[i * 4] = 0.75 + rng() * 0.85;
      snowSeeds[i * 4 + 1] = rng() * Math.PI * 2;
      snowSeeds[i * 4 + 2] = 4.2 + rng() * 7.8;
      snowSeeds[i * 4 + 3] = 0.0;
    } else {
      snowPos[i * 3] = (rng() - 0.5) * 124 - 3.0;
      snowPos[i * 3 + 1] = rng() * 26.5 - 1.0;
      snowPos[i * 3 + 2] = (rng() - 0.5) * 106 - 3.0;
      snowSeeds[i * 4] = 0.78 + rng() * 0.90;
      snowSeeds[i * 4 + 1] = rng() * Math.PI * 2;
      snowSeeds[i * 4 + 2] = 5.4 + rng() * 8.6;
      snowSeeds[i * 4 + 3] = 1.0;
    }
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 4));

  const snowTex = createSnowflakeTexture();
  const snowUniforms = {
    ...sharedShelterUniforms,
    uMap: { value: snowTex },
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uPixelRatio: { value: pixelRatio },
    uSnowTint: { value: new THREE.Color('#f7fbff') },
    uSnowOpacity: { value: 0.0 },
  };

  const snowMat = new THREE.ShaderMaterial({
    vertexShader: snowVertexShader,
    fragmentShader: snowFragmentShader,
    uniforms: snowUniforms,
    transparent: true,
    depthWrite: false,
  });

  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.frustumCulled = false;
  snowPoints.renderOrder = 6;
  group.add(snowPoints);

  function update(elapsed, windStrength, rainOpacity, snowOpacity, tintColor, cameraPos = null, targetPos = null) {
    if (cameraPos && targetPos) {
      // Blend toward camera & target so foreground & focal scene always get dense rain/snow at any landmark!
      const fx = THREE.MathUtils.lerp(cameraPos.x, targetPos.x, 0.45);
      const fy = THREE.MathUtils.clamp(Math.max(cameraPos.y, targetPos.y), 1.0, 12.0);
      const fz = THREE.MathUtils.lerp(cameraPos.z, targetPos.z, 0.45);
      sharedShelterUniforms.uFocusPos.value.set(fx, fy, fz);
    }

    rainUniforms.uTime.value = elapsed;
    rainUniforms.uWindStrength.value = windStrength;
    rainUniforms.uRainOpacity.value = rainOpacity;
    rainUniforms.uRainColor.value.copy(tintColor);
    rainMesh.visible = rainOpacity > 0.005;

    snowUniforms.uTime.value = elapsed;
    snowUniforms.uWindStrength.value = windStrength;
    snowUniforms.uSnowOpacity.value = snowOpacity;
    snowUniforms.uSnowTint.value.copy(tintColor);
    snowPoints.visible = snowOpacity > 0.005;
  }

  return { group, update };
}
