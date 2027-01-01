import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * 1. Procedural HDRI Sunset / Day / Night Sky Dome Shader
 * Supports Rayleigh/Mie scattering, sun disc, stars, and drifting fBM clouds.
 */
export function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uDayFactor: { value: number };
    uSunsetFactor: { value: number };
    uRainFactor: { value: number };
  };
} {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(-0.75, 0.22, -0.58).normalize() },
    uTime: { value: 0 },
    uDayFactor: { value: 0.6 },
    uSunsetFactor: { value: 0.85 },
    uRainFactor: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uDayFactor;
      uniform float uSunsetFactor;
      uniform float uRainFactor;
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
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = max(dir.y, -0.05);
        float horizon = pow(1.0 - max(dir.y, 0.0), 3.6);

        // Day sky
        vec3 dayZenith = vec3(0.14, 0.42, 0.78);
        vec3 dayHorizon = vec3(0.68, 0.84, 0.96);
        // Golden hour / sunset sky
        vec3 sunZenith = vec3(0.12, 0.16, 0.36);
        vec3 sunHorizon = vec3(0.98, 0.48, 0.24);
        // Night sky
        vec3 nightZenith = vec3(0.015, 0.025, 0.06);
        vec3 nightHorizon = vec3(0.06, 0.09, 0.18);

        vec3 zenith = mix(nightZenith, dayZenith, uDayFactor);
        vec3 horiz = mix(nightHorizon, dayHorizon, uDayFactor);
        zenith = mix(zenith, sunZenith, uSunsetFactor * 0.85);
        horiz = mix(horiz, sunHorizon, uSunsetFactor * 0.9);

        // Overcast storm shift during rain
        vec3 stormCol = vec3(0.14, 0.18, 0.24);
        zenith = mix(zenith, stormCol * 0.7, uRainFactor * 0.68);
        horiz = mix(horiz, stormCol * 1.15, uRainFactor * 0.65);

        vec3 sky = mix(zenith, horiz, clamp(horizon, 0.0, 1.0));

        // Mie sun glow + sharp disk
        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunCos, 10.0) * 0.55 + pow(sunCos, 64.0) * 0.85;
        float sunDisk = smoothstep(0.9985, 0.9994, sunCos);
        vec3 sunTint = mix(vec3(1.0, 0.88, 0.68), vec3(1.0, 0.52, 0.24), uSunsetFactor);
        sky += sunTint * (sunGlow + sunDisk * 2.2) * (1.0 - uRainFactor * 0.75) * max(uDayFactor + uSunsetFactor, 0.0);

        // Clouds
        if (dir.y > 0.01) {
          vec2 cuv = dir.xz / (dir.y + 0.18) * 1.6 + vec2(uTime * 0.008, uTime * 0.004);
          float c = fbm(cuv);
          float cloudMask = smoothstep(0.46 - uRainFactor * 0.18, 0.78, c) * smoothstep(0.01, 0.16, dir.y);
          vec3 cloudLight = mix(vec3(0.18, 0.22, 0.3), vec3(1.0, 0.92, 0.86), max(uDayFactor, 0.1));
          cloudLight = mix(cloudLight, vec3(1.0, 0.62, 0.38), uSunsetFactor * 0.75);
          cloudLight = mix(cloudLight, vec3(0.24, 0.28, 0.34), uRainFactor * 0.72);
          sky = mix(sky, cloudLight, cloudMask * (0.58 + uRainFactor * 0.32));
        }

        // Stars at night
        float nightAlpha = clamp(1.0 - uDayFactor * 2.0 - uSunsetFactor * 1.2, 0.0, 1.0) * (1.0 - uRainFactor);
        if (nightAlpha > 0.01 && dir.y > 0.04) {
          vec2 suv = floor(dir.xz / (dir.y + 0.1) * 180.0);
          float s = hash(suv);
          if (s > 0.996) {
            sky += vec3(0.9, 0.95, 1.0) * nightAlpha * smoothstep(0.04, 0.2, dir.y) * 0.85;
          }
        }

        // Below horizon water-tint bounce
        if (y < 0.0) {
          sky = mix(horiz * 0.55, vec3(0.04, 0.08, 0.15), clamp(-y * 12.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const geo = new THREE.SphereGeometry(900, 32, 20);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/**
 * 2. Planar Water Reflection & Multi-Octave Ocean Shader
 * On capable GPUs, renders a planar mirror RenderTarget; on software WebGL/Low, uses crisp analytical Fresnel sky reflection.
 */
export function createOceanSurface(width = 1600, depth = 1600): {
  mesh: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uReflectionTex: { value: THREE.Texture | null };
    uUsePlanar: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
  };
} {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.75, 0.22, -0.58).normalize() },
    uSunColor: { value: new THREE.Color(0xff9f59) },
    uSkyColor: { value: new THREE.Color(0xff844c) },
    uDeepColor: { value: new THREE.Color(0x071b2d) },
    uShallowColor: { value: new THREE.Color(0x0f5a6b) },
    uReflectionTex: { value: null as THREE.Texture | null },
    uUsePlanar: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0x524658) },
    uFogDensity: { value: 0.0014 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec4 vScreenPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w1 = sin(wp.x * 0.08 + uTime * 1.4) * 0.14;
        float w2 = cos(wp.z * 0.11 - uTime * 1.1) * 0.12;
        float w3 = sin((wp.x + wp.z) * 0.05 + uTime * 0.85) * 0.16;
        wp.y += w1 + w2 + w3;
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vScreenPos = projectionMatrix * mv;
        gl_Position = vScreenPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform sampler2D uReflectionTex;
      uniform float uUsePlanar;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying vec4 vScreenPos;

      void main() {
        vec2 p = vWorldPos.xz;
        float nx = cos(p.x * 0.16 + uTime * 1.5) * 0.14 + sin(p.y * 0.24 - uTime * 1.9) * 0.09 + cos((p.x - p.y) * 0.31 + uTime * 2.1) * 0.05;
        float nz = sin(p.y * 0.18 - uTime * 1.2) * 0.14 + cos(p.x * 0.21 + uTime * 1.7) * 0.09 + sin((p.x + p.y) * 0.27 - uTime * 2.0) * 0.05;
        vec3 N = normalize(vec3(nx, 1.0, nz));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);

        // Shoreline proximity tint
        float coastDist = smoothstep(-210.0, -135.0, vWorldPos.x);
        vec3 waterBase = mix(uDeepColor, uShallowColor, coastDist * 0.72);

        // Reflection (planar mirror texture blended when active)
        vec3 refl = mix(uDeepColor * 1.6, uSkyColor, 0.72);
        if (uUsePlanar > 0.5) {
          vec2 uv = (vScreenPos.xy / vScreenPos.w) * 0.5 + 0.5;
          uv.y = 1.0 - uv.y;
          uv += N.xz * 0.035;
          uv = clamp(uv, vec2(0.002), vec2(0.998));
          vec3 planar = texture2D(uReflectionTex, uv).rgb;
          refl = mix(refl, planar, 0.72);
        }

        // Specular sun path
        vec3 H = normalize(normalize(uSunDir) + V);
        float spec = pow(max(dot(N, H), 0.0), 140.0) * 2.1 + pow(max(dot(N, H), 0.0), 22.0) * 0.28;

        // Shoreline animated foam band
        float foamWave = sin(vWorldPos.x * 0.45 + uTime * 2.3 + sin(vWorldPos.z * 0.12) * 3.0) * 0.5 + 0.5;
        float foam = smoothstep(-156.0, -136.0, vWorldPos.x) * foamWave * 0.42;

        vec3 col = mix(waterBase, refl, clamp(fresnel * 0.88 + 0.08, 0.0, 0.95));
        col += uSunColor * spec;
        col += vec3(0.88, 0.95, 1.0) * foam;

        // Exponential distance fog matching horizon
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.92);
      }
    `,
  });

  const geo = new THREE.PlaneGeometry(width, depth, 64, 64);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0;
  mesh.receiveShadow = false;
  return { mesh, uniforms };
}

/**
 * 3. Leaf Subsurface Scattering (SSS) + wind sway material extension
 */
export function applyFoliageSSS(
  material: THREE.MeshStandardMaterial,
  sunDirUniform: { value: THREE.Vector3 },
  timeUniform: { value: number }
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uSunDir = sunDirUniform;
    shader.vertexShader =
      'uniform float uTime;\nvarying vec3 vLeafWorldPos;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      float sway = sin(uTime * 1.45 + transformed.x * 1.2 + transformed.z * 0.9) * 0.14 * max(transformed.y, 0.0);
      transformed.x += sway;
      vec4 lwp = modelMatrix * vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        lwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
      #endif
      vLeafWorldPos = lwp.xyz;
      `
    );
    shader.fragmentShader =
      'uniform vec3 uSunDir;\nvarying vec3 vLeafWorldPos;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
      vec3 vDir = normalize(cameraPosition - vLeafWorldPos);
      float sss = pow(clamp(dot(-vDir, normalize(uSunDir)), 0.0, 1.0), 3.0);
      gl_FragColor.rgb += vec3(0.45, 0.58, 0.14) * sss * 0.55;
      #include <dithering_fragment>
      `
    );
  };
  material.customProgramCacheKey = () => 'foliage-sss-v1';
}

/**
 * 4. Wet-Road Puddle Mask & Rain Ripple shader extension
 */
export function applyWetRoadShader(
  material: THREE.MeshStandardMaterial,
  puddleMaskTex: THREE.Texture,
  wetnessUniform: { value: number },
  timeUniform: { value: number }
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWetness = wetnessUniform;
    shader.uniforms.uTime = timeUniform;
    shader.uniforms.uPuddleMask = { value: puddleMaskTex };
    shader.vertexShader = 'varying vec2 vRoadWorldUv;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      /* glsl */ `
      #include <worldpos_vertex>
      vRoadWorldUv = (modelMatrix * vec4(transformed, 1.0)).xz * 0.045;
      `
    );
    shader.fragmentShader =
      'uniform float uWetness;\nuniform float uTime;\nuniform sampler2D uPuddleMask;\nvarying vec2 vRoadWorldUv;\n' +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      #include <roughnessmap_fragment>
      float pm = texture2D(uPuddleMask, vRoadWorldUv).r;
      float puddleActive = smoothstep(0.25, 0.85, pm) * uWetness;
      roughnessFactor = mix(roughnessFactor, 0.06, puddleActive * 0.92);
      roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.45, uWetness * 0.5);
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      float pmC = texture2D(uPuddleMask, vRoadWorldUv).r;
      float pDark = smoothstep(0.25, 0.85, pmC) * uWetness;
      diffuseColor.rgb *= (1.0 - uWetness * 0.28 - pDark * 0.22);
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
      float pmR = texture2D(uPuddleMask, vRoadWorldUv).r;
      if (uWetness > 0.2 && pmR > 0.4) {
        float rip = sin(length(fract(vRoadWorldUv * 6.0) - 0.5) * 40.0 - uTime * 9.0);
        float ring = smoothstep(0.75, 0.98, rip) * (uWetness * pmR * 0.08);
        gl_FragColor.rgb += vec3(0.75, 0.88, 1.0) * ring;
      }
      #include <dithering_fragment>
      `
    );
  };
  material.customProgramCacheKey = () => 'wet-road-puddle-v1';
}

/**
 * 5. Volumetric Light Cone Material (headlights, streetlamps, heli searchlight, god rays)
 */
export function createVolumetricConeMaterial(colorHex: number, opacity = 0.22): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalView = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float fresnel = abs(dot(vNormalView, normalize(vViewPos)));
        float edgeFade = pow(fresnel, 1.6);
        float alongFade = smoothstep(0.0, 0.95, vUv.y);
        float alpha = edgeFade * alongFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * 6. Film Colour Grade + Radial Motion Blur + Subtle Film Grain Post-Processing Shader
 */
export const FilmGradeMotionShader = {
  uniforms: {
    tDiffuse: { value: null },
    uMotionBlur: { value: 0.0 },
    uTime: { value: 0.0 },
    uSunsetMix: { value: 0.7 },
    uDamageFlash: { value: 0.0 },
    uFocusActive: { value: 0.0 },
    uVignette: { value: 0.28 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uMotionBlur;
    uniform float uTime;
    uniform float uSunsetMix;
    uniform float uDamageFlash;
    uniform float uFocusActive;
    uniform float uVignette;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vec2(0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (uMotionBlur > 0.002) {
        vec3 acc = col;
        float stepAmt = uMotionBlur * dist * 0.032;
        acc += texture2D(tDiffuse, vUv - dir * stepAmt).rgb;
        acc += texture2D(tDiffuse, vUv - dir * stepAmt * 2.0).rgb;
        acc += texture2D(tDiffuse, vUv - dir * stepAmt * 3.0).rgb;
        col = acc * 0.25;
      }

      // Film colour grade: warm highlights, cool coastal shadows
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.92, 0.98, 1.06);
      vec3 hiTint = mix(vec3(1.03, 1.01, 0.98), vec3(1.08, 0.98, 0.90), uSunsetMix);
      col *= mix(shadowTint, hiTint, smoothstep(0.18, 0.82, luma));

      // Gentle S-curve contrast
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);

      // Overdrive focus cyan tint
      if (uFocusActive > 0.01) {
        col = mix(col, col * vec3(0.86, 1.04, 1.12), uFocusActive * 0.65);
      }

      // Vignette
      float vig = smoothstep(0.85, 0.28, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);

      // Damage hit flash around border
      if (uDamageFlash > 0.01) {
        float redEdge = smoothstep(0.22, 0.78, dist) * uDamageFlash;
        col = mix(col, vec3(0.85, 0.12, 0.18), redEdge * 0.65);
      }

      // Subtle film grain
      float grain = (rand(vUv + fract(uTime)) - 0.5) * 0.018;
      col += grain;

      gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
    }
  `,
};

export interface PostPipeline {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  gradePass: ShaderPass;
  resize: (w: number, h: number, pr: number) => void;
  dispose: () => void;
}

export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): PostPipeline {
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, size.x / 2), Math.max(1, size.y / 2)),
    0.42, // strength
    0.55, // radius
    0.88  // threshold
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(FilmGradeMotionShader);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    gradePass,
    resize: (w: number, h: number, pr: number) => {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloomPass.resolution.set(Math.max(1, w / 2), Math.max(1, h / 2));
    },
    dispose: () => {
      composer.dispose();
    },
  };
}
