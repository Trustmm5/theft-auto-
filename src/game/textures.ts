import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltAO: THREE.CanvasTexture;
  sandMap: THREE.CanvasTexture;
  sandNormal: THREE.CanvasTexture;
  grassMap: THREE.CanvasTexture;
  grassNormal: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  sidewalkNormal: THREE.CanvasTexture;
  glassTowerMap: THREE.CanvasTexture;
  glassTowerEmissive: THREE.CanvasTexture;
  stuccoMap: THREE.CanvasTexture;
  stuccoNormal: THREE.CanvasTexture;
  metalCorrugatedMap: THREE.CanvasTexture;
  metalCorrugatedNormal: THREE.CanvasTexture;
  woodPierMap: THREE.CanvasTexture;
  woodPierNormal: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  particleSoftTex: THREE.CanvasTexture;
  sparkTex: THREE.CanvasTexture;
  puddleMaskTex: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function hash(x: number, y: number, seed = 1): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Smooth tileable noise in [0, 1] */
function tileNoise(u: number, v: number, freq: number, seed = 1): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % freq) + freq) % freq;
  const x1 = (x0 + 1) % freq;
  const y0 = ((iy % freq) + freq) % freq;
  const y1 = (y0 + 1) % freq;
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function tileFbm(u: number, v: number, baseFreq: number, seed = 1): number {
  return (
    tileNoise(u, v, baseFreq, seed) * 0.55 +
    tileNoise(u, v, baseFreq * 2, seed + 11) * 0.28 +
    tileNoise(u, v, baseFreq * 4, seed + 23) * 0.17
  );
}

/** Converts grayscale height buffer into tangent-space normal map CanvasTexture */
function heightToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number,
  maxAniso: number
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const dz = 1.0;
      const inv = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function finalizeColorTex(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function finalizeDataTex(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextureSet {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const S = 256;
  const all: THREE.Texture[] = [];

  // 1. Asphalt (albedo + normal + roughness + AO + puddle mask)
  const [ac, actx] = makeCanvas(S);
  const [rc, rctx] = makeCanvas(S);
  const [aoc, aoctx] = makeCanvas(S);
  const [pc, pctx] = makeCanvas(S);
  const aImg = actx.createImageData(S, S);
  const rImg = rctx.createImageData(S, S);
  const aoImg = aoctx.createImageData(S, S);
  const pImg = pctx.createImageData(S, S);
  const aHeights = new Float32Array(S * S);

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const grain = tileFbm(u, v, 16, 3);
      const speckle = hash(x, y, 17) * 0.14;
      const puddleNoise = tileFbm(u, v, 4, 31);
      const puddle = Math.max(0, Math.min(1, (puddleNoise - 0.56) * 5.0));
      const h = grain * 0.7 + speckle;
      aHeights[y * S + x] = h;
      const base = 40 + h * 34;
      const idx = (y * S + x) * 4;
      aImg.data[idx] = Math.round(base);
      aImg.data[idx + 1] = Math.round(base + 2);
      aImg.data[idx + 2] = Math.round(base + 5);
      aImg.data[idx + 3] = 255;

      const rough = Math.round((0.72 + grain * 0.24) * 255);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      const ao = Math.round((0.72 + grain * 0.28) * 255);
      aoImg.data[idx] = aoImg.data[idx + 1] = aoImg.data[idx + 2] = ao;
      aoImg.data[idx + 3] = 255;

      const pm = Math.round(puddle * 255);
      pImg.data[idx] = pImg.data[idx + 1] = pImg.data[idx + 2] = pm;
      pImg.data[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  // Subtle road seam cracks
  actx.strokeStyle = 'rgba(18, 22, 28, 0.55)';
  actx.lineWidth = 1.5;
  actx.beginPath();
  actx.moveTo(0, 128);
  actx.lineTo(S, 128);
  actx.stroke();

  rctx.putImageData(rImg, 0, 0);
  aoctx.putImageData(aoImg, 0, 0);
  pctx.putImageData(pImg, 0, 0);

  const asphaltMap = finalizeColorTex(ac, maxAniso);
  const asphaltNormal = heightToNormalTexture(aHeights, S, 2.2, maxAniso);
  const asphaltRoughness = finalizeDataTex(rc, maxAniso);
  const asphaltAO = finalizeDataTex(aoc, maxAniso);
  const puddleMaskTex = finalizeDataTex(pc, maxAniso);
  all.push(asphaltMap, asphaltNormal, asphaltRoughness, asphaltAO, puddleMaskTex);

  // 2. Coastal Sand
  const [sc, sctx] = makeCanvas(S);
  const sImg = sctx.createImageData(S, S);
  const sHeights = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const ripple = Math.sin(v * Math.PI * 16 + tileFbm(u, v, 4, 7) * 2.5) * 0.5 + 0.5;
      const grain = tileFbm(u, v, 16, 13);
      const h = ripple * 0.5 + grain * 0.5;
      sHeights[y * S + x] = h;
      const idx = (y * S + x) * 4;
      sImg.data[idx] = Math.round(212 + h * 26);
      sImg.data[idx + 1] = Math.round(182 + h * 24);
      sImg.data[idx + 2] = Math.round(132 + h * 22);
      sImg.data[idx + 3] = 255;
    }
  }
  sctx.putImageData(sImg, 0, 0);
  const sandMap = finalizeColorTex(sc, maxAniso);
  const sandNormal = heightToNormalTexture(sHeights, S, 2.6, maxAniso);
  all.push(sandMap, sandNormal);

  // 3. Coastal Grass
  const [gc, gctx] = makeCanvas(S);
  const gImg = gctx.createImageData(S, S);
  const gHeights = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const f = tileFbm(u, v, 8, 41);
      const blade = hash(x, y, 5) * 0.25;
      const h = f * 0.75 + blade;
      gHeights[y * S + x] = h;
      const idx = (y * S + x) * 4;
      gImg.data[idx] = Math.round(52 + h * 46);
      gImg.data[idx + 1] = Math.round(96 + h * 54);
      gImg.data[idx + 2] = Math.round(44 + h * 26);
      gImg.data[idx + 3] = 255;
    }
  }
  gctx.putImageData(gImg, 0, 0);
  const grassMap = finalizeColorTex(gc, maxAniso);
  const grassNormal = heightToNormalTexture(gHeights, S, 2.8, maxAniso);
  all.push(grassMap, grassNormal);

  // 4. Concrete Sidewalk tiles
  const [swc, swctx] = makeCanvas(S);
  const swHeights = new Float32Array(S * S);
  swctx.fillStyle = '#9aa1a8';
  swctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const seamX = x % 64 < 3;
      const seamY = y % 64 < 3;
      const noise = tileFbm(x / S, y / S, 12, 9);
      const v = seamX || seamY ? 0.2 : 0.65 + noise * 0.35;
      swHeights[y * S + x] = v;
      if (seamX || seamY) {
        swctx.fillStyle = 'rgba(55, 62, 70, 0.8)';
        swctx.fillRect(x, y, 1, 1);
      } else if (noise > 0.62) {
        swctx.fillStyle = `rgba(255,255,255,${(noise - 0.62) * 0.25})`;
        swctx.fillRect(x, y, 1, 1);
      }
    }
  }
  const sidewalkMap = finalizeColorTex(swc, maxAniso);
  const sidewalkNormal = heightToNormalTexture(swHeights, S, 3.0, maxAniso);
  all.push(sidewalkMap, sidewalkNormal);

  // 5. Glass Skyscraper Facade (albedo + emissive windows)
  const [gtc, gtctx] = makeCanvas(S);
  const [gec, gectx] = makeCanvas(S);
  gtctx.fillStyle = '#1c2a3a';
  gtctx.fillRect(0, 0, S, S);
  gectx.fillStyle = '#000000';
  gectx.fillRect(0, 0, S, S);
  const cols = 8;
  const rows = 12;
  const cw = S / cols;
  const ch = S / rows;
  for (let r = 0; r < rows; r++) {
    // Mullion spandrel band
    gtctx.fillStyle = '#2c3d50';
    gtctx.fillRect(0, r * ch, S, 5);
    for (let c = 0; c < cols; c++) {
      const litSeed = hash(c, r, 77);
      const grad = gtctx.createLinearGradient(c * cw, r * ch, c * cw, (r + 1) * ch);
      grad.addColorStop(0, '#416582');
      grad.addColorStop(0.55, '#253c52');
      grad.addColorStop(1, '#182838');
      gtctx.fillStyle = grad;
      gtctx.fillRect(c * cw + 3, r * ch + 5, cw - 6, ch - 7);
      if (litSeed > 0.48) {
        const warm = litSeed > 0.78 ? '#ffcf87' : litSeed > 0.62 ? '#9eeeff' : '#ffe6ba';
        gectx.fillStyle = warm;
        gectx.globalAlpha = 0.45 + (litSeed - 0.48) * 0.9;
        gectx.fillRect(c * cw + 4, r * ch + 6, cw - 8, ch - 9);
      }
    }
  }
  gectx.globalAlpha = 1;
  const glassTowerMap = finalizeColorTex(gtc, maxAniso);
  const glassTowerEmissive = finalizeColorTex(gec, maxAniso);
  all.push(glassTowerMap, glassTowerEmissive);

  // 6. Stucco wall (Suburbs / Art Deco)
  const [stc, stctx] = makeCanvas(S);
  const stImg = stctx.createImageData(S, S);
  const stH = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = tileFbm(x / S, y / S, 16, 22);
      stH[y * S + x] = n;
      const v = Math.round(218 + n * 34);
      const idx = (y * S + x) * 4;
      stImg.data[idx] = v;
      stImg.data[idx + 1] = v;
      stImg.data[idx + 2] = Math.min(255, v + 3);
      stImg.data[idx + 3] = 255;
    }
  }
  stctx.putImageData(stImg, 0, 0);
  const stuccoMap = finalizeColorTex(stc, maxAniso);
  const stuccoNormal = heightToNormalTexture(stH, S, 2.0, maxAniso);
  all.push(stuccoMap, stuccoNormal);

  // 7. Corrugated shipping container / dock metal
  const [mc, mctx] = makeCanvas(S);
  const mH = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const rib = Math.sin((x / S) * Math.PI * 24) * 0.5 + 0.5;
      const grime = tileFbm(x / S, y / S, 8, 91);
      mH[y * S + x] = rib * 0.75 + grime * 0.25;
      const base = Math.round(165 + rib * 55 - grime * 28);
      mctx.fillStyle = `rgb(${base},${base},${base + 4})`;
      mctx.fillRect(x, y, 1, 1);
    }
  }
  const metalCorrugatedMap = finalizeColorTex(mc, maxAniso);
  const metalCorrugatedNormal = heightToNormalTexture(mH, S, 3.6, maxAniso);
  all.push(metalCorrugatedMap, metalCorrugatedNormal);

  // 8. Wood pier planks
  const [wc, wctx] = makeCanvas(S);
  const wH = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const plankGap = y % 32 < 2;
    for (let x = 0; x < S; x++) {
      const grain = tileFbm(x / S * 0.5, y / S * 3.0, 8, 55);
      const h = plankGap ? 0.05 : 0.5 + grain * 0.45;
      wH[y * S + x] = h;
      const r = plankGap ? 48 : Math.round(126 + grain * 42);
      const g = plankGap ? 36 : Math.round(92 + grain * 30);
      const b = plankGap ? 24 : Math.round(62 + grain * 20);
      wctx.fillStyle = `rgb(${r},${g},${b})`;
      wctx.fillRect(x, y, 1, 1);
    }
  }
  const woodPierMap = finalizeColorTex(wc, maxAniso);
  const woodPierNormal = heightToNormalTexture(wH, S, 3.4, maxAniso);
  all.push(woodPierMap, woodPierNormal);

  // 9. Soft radial contact shadow
  const [csc, csctx] = makeCanvas(128);
  const csGrad = csctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0,0,0,0.68)');
  csGrad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  csGrad.addColorStop(1, 'rgba(0,0,0,0)');
  csctx.fillStyle = csGrad;
  csctx.fillRect(0, 0, 128, 128);
  const contactShadowTex = new THREE.CanvasTexture(csc);
  all.push(contactShadowTex);

  // 10. Soft smoke/water/mud particle
  const [ptc, ptctx] = makeCanvas(64);
  const pGrad = ptctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255,255,255,1)');
  pGrad.addColorStop(0.45, 'rgba(255,255,255,0.65)');
  pGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ptctx.fillStyle = pGrad;
  ptctx.fillRect(0, 0, 64, 64);
  const particleSoftTex = new THREE.CanvasTexture(ptc);
  all.push(particleSoftTex);

  // 11. Spark / muzzle flash sprite
  const [spc, spctx] = makeCanvas(64);
  const spGrad = spctx.createRadialGradient(32, 32, 1, 32, 32, 28);
  spGrad.addColorStop(0, 'rgba(255,255,235,1)');
  spGrad.addColorStop(0.3, 'rgba(255,190,85,0.85)');
  spGrad.addColorStop(1, 'rgba(255,100,20,0)');
  spctx.fillStyle = spGrad;
  spctx.fillRect(0, 0, 64, 64);
  const sparkTex = new THREE.CanvasTexture(spc);
  all.push(sparkTex);

  return {
    asphaltMap,
    asphaltNormal,
    asphaltRoughness,
    asphaltAO,
    sandMap,
    sandNormal,
    grassMap,
    grassNormal,
    sidewalkMap,
    sidewalkNormal,
    glassTowerMap,
    glassTowerEmissive,
    stuccoMap,
    stuccoNormal,
    metalCorrugatedMap,
    metalCorrugatedNormal,
    woodPierMap,
    woodPierNormal,
    contactShadowTex,
    particleSoftTex,
    sparkTex,
    puddleMaskTex,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
