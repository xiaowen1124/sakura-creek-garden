import * as THREE from 'three';
import { createRng } from './layout.js';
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
// =========================================================================
const rainVertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;
  attribute vec3 aAnchor;
  attribute vec2 aDims; // x = speed, y = length
  attribute float aPhase;

  varying vec2 vUv;
  varying float vFade;

  void main() {
    vUv = uv;
    float fallH = 18.0;
    float speed = aDims.x;
    float yTop = 14.5;

    // Continuously loop raindrop height inside garden volume
    float rawY = aAnchor.y - uTime * speed;
    float y = yTop - mod(yTop - rawY, fallH);

    // Subtle wind-driven horizontal slant
    float windTilt = (0.16 + uWindStrength * 0.18);
    float x = aAnchor.x + (yTop - y) * windTilt * 0.25;
    float z = aAnchor.z + sin(aPhase + uTime * 0.5) * 0.08;

    vec3 center = vec3(x, y, z);
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 streakDir = normalize(vec3(windTilt, 1.0, 0.06));

    float halfW = 0.011;
    float halfL = aDims.y * 0.5;
    vec3 worldPos = center + camRight * (position.x * halfW) + streakDir * (position.y * halfL);

    vFade = smoothstep(-0.3, 1.4, y) * smoothstep(14.5, 11.2, y);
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
    if (uRainOpacity < 0.005) discard;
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
  attribute vec3 aSeed; // x = speed, y = phase, z = size

  varying float vFade;

  void main() {
    float fallH = 16.5;
    float yTop = 13.5;
    float speed = aSeed.x;
    float phase = aSeed.y;

    float y = yTop - mod(yTop - (position.y - uTime * speed), fallH);
    float swirlX = sin(uTime * 0.85 + phase) * 0.55 + uTime * (0.28 + uWindStrength * 0.42);
    float swirlZ = cos(uTime * 0.72 + phase * 1.3) * 0.48 + uTime * 0.12;

    float spanX = 34.0;
    float spanZ = 34.0;
    float x = mod(position.x + swirlX + spanX * 0.5, spanX) - spanX * 0.5;
    float z = mod(position.z + swirlZ + spanZ * 0.5 - 2.0, spanZ) - spanZ * 0.5 - 2.0;

    vec4 mvPos = modelViewMatrix * vec4(x, y, z, 1.0);
    gl_Position = projectionMatrix * mvPos;

    vFade = smoothstep(-0.2, 0.9, y) * smoothstep(13.5, 10.5, y);
    gl_PointSize = aSeed.z * uPixelRatio * (16.0 / max(1.5, -mvPos.z));
  }
`;

const snowFragmentShader = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform vec3 uSnowTint;
  uniform float uSnowOpacity;
  varying float vFade;

  void main() {
    if (uSnowOpacity < 0.005) discard;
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

  // 1. 1,650 GPU-Animated Slanted Rain Streaks (细雨丝)
  const rainCount = 1650;
  const baseQuad = new THREE.PlaneGeometry(2, 2);
  const rainGeo = new THREE.InstancedBufferGeometry();
  rainGeo.index = baseQuad.index;
  rainGeo.attributes.position = baseQuad.attributes.position;
  rainGeo.attributes.uv = baseQuad.attributes.uv;

  const anchors = new Float32Array(rainCount * 3);
  const dims = new Float32Array(rainCount * 2);
  const phases = new Float32Array(rainCount);

  for (let i = 0; i < rainCount; i++) {
    anchors[i * 3] = (rng() - 0.5) * 32;
    anchors[i * 3 + 1] = rng() * 18.0 - 2.0;
    anchors[i * 3 + 2] = -18 + rng() * 32;
    dims[i * 2] = 11.5 + rng() * 5.5;  // fast raindrop speed
    dims[i * 2 + 1] = 0.45 + rng() * 0.48; // delicate rain streak length
    phases[i] = rng() * Math.PI * 2;
  }

  rainGeo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchors, 3));
  rainGeo.setAttribute('aDims', new THREE.InstancedBufferAttribute(dims, 2));
  rainGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  rainGeo.instanceCount = rainCount;

  const rainUniforms = {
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

  // 2. 1,350 Swirling Multi-Size Snowflakes (飘雪)
  const snowCount = 1350;
  const snowPos = new Float32Array(snowCount * 3);
  const snowSeeds = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rng() - 0.5) * 34;
    snowPos[i * 3 + 1] = rng() * 16.5 - 2.0;
    snowPos[i * 3 + 2] = (rng() - 0.5) * 34 - 2.0;
    snowSeeds[i * 3] = 0.72 + rng() * 0.85; // slow buoyant fall speed
    snowSeeds[i * 3 + 1] = rng() * Math.PI * 2;
    snowSeeds[i * 3 + 2] = 4.2 + rng() * 7.8; // varied crystal size
  }

  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 3));

  const snowTex = createSnowflakeTexture();
  const snowUniforms = {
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

  function update(elapsed, windStrength, rainOpacity, snowOpacity, tintColor) {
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
