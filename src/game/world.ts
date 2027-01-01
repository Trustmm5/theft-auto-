import * as THREE from 'three';
import { STUNT_RAMPS, WORLD_POIS } from './missions';
import type { PhysicsWorld } from './physics';
import { terrainHeightAt } from './rules';
import {
  applyFoliageSSS,
  applyWetRoadShader,
  createOceanSurface,
  createSkyDome,
  createVolumetricConeMaterial,
} from './shaders';
import type { ProceduralTextureSet } from './textures';

export const ROAD_XS = [-118, -62, -6, 50, 106, 162, 210];
export const ROAD_ZS = [-205, -149, -93, -37, 19, 75, 131, 196];

export interface TrafficLightGroup {
  x: number;
  z: number;
  nsGreen: THREE.MeshStandardMaterial;
  nsRed: THREE.MeshStandardMaterial;
  ewGreen: THREE.MeshStandardMaterial;
  ewRed: THREE.MeshStandardMaterial;
}

export interface StuntRampDef {
  x: number;
  z: number;
  rotY: number;
  width: number;
  length: number;
  height: number;
}

export interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  color: THREE.Color;
}

export interface WorldHandles {
  sky: ReturnType<typeof createSkyDome>;
  ocean: ReturnType<typeof createOceanSurface>;
  wetnessUniform: { value: number };
  timeUniform: { value: number };
  sunDirUniform: { value: THREE.Vector3 };
  trafficLights: TrafficLightGroup[];
  streetLampCones: THREE.Mesh[];
  lampBulbMats: THREE.MeshStandardMaterial[];
  neonMats: THREE.MeshStandardMaterial[];
  rainPoints: THREE.Points;
  chunks: { cx: number; cz: number; group: THREE.Group; lodLow?: THREE.Object3D; lodHigh?: THREE.Object3D }[];
  missionBeacon: THREE.Group;
  gpsLine: THREE.Line;
  coverPoints: THREE.Vector3[];
  stuntRamps: StuntRampDef[];
  spawnParticle: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    size: number,
    life: number,
    gravity?: number
  ) => void;
  updateParticles: (dt: number) => void;
  updateChunksAndRain: (camX: number, camY: number, camZ: number, dt: number, isRaining: boolean) => void;
  spawnDecal: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildOpenWorld(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  physics: PhysicsWorld
): WorldHandles {
  const rand = seededRand(202607);
  const timeUniform = { value: 0 };
  const wetnessUniform = { value: 0 };
  const sunDirUniform = { value: new THREE.Vector3(-0.75, 0.22, -0.58).normalize() };

  // 1. Sky Dome & Ocean Surface
  const sky = createSkyDome();
  scene.add(sky.mesh);

  const ocean = createOceanSurface(1800, 1800);
  scene.add(ocean.mesh);

  // 2. Seamless Multi-Biome Terrain Mesh
  const tSize = 780;
  const tSegs = 96;
  const tGeo = new THREE.PlaneGeometry(tSize, tSize, tSegs, tSegs);
  tGeo.rotateX(-Math.PI / 2);
  const posAttr = tGeo.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = terrainHeightAt(x, z);
    posAttr.setY(i, h);
    if (h < 0.2) {
      tmpColor.setHex(0x8e7c5a); // seabed / wet sand
    } else if (x < -122 && z < 88) {
      tmpColor.setHex(0xe6c893); // Sunset Beach golden sand
    } else if (h > 4.5) {
      tmpColor.setHex(h > 14 ? 0x6f7268 : 0x466d3e); // Crest Hills grass -> coastal rock
    } else if (x >= 75 && z >= -45) {
      tmpColor.setHex(0x4d7e42); // Suburbs lawns
    } else {
      tmpColor.setHex(0x6d747e); // Urban pad
    }
    colArr[i * 3] = tmpColor.r;
    colArr[i * 3 + 1] = tmpColor.g;
    colArr[i * 3 + 2] = tmpColor.b;
  }
  tGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  tGeo.computeVertexNormals();

  textures.sandMap.repeat.set(22, 22);
  textures.sandNormal.repeat.set(22, 22);
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
    normalMap: textures.grassNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
  });
  const terrainMesh = new THREE.Mesh(tGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  scene.add(terrainMesh);

  // 3. Road Network with Wet-Road Puddle Mask Shader
  textures.asphaltMap.repeat.set(1, 20);
  textures.asphaltNormal.repeat.set(1, 20);
  textures.asphaltRoughness.repeat.set(1, 20);
  textures.asphaltAO.repeat.set(1, 20);

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    roughnessMap: textures.asphaltRoughness,
    aoMap: textures.asphaltAO,
    roughness: 0.85,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  applyWetRoadShader(roadMat, textures.puddleMaskTex, wetnessUniform, timeUniform);

  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xbec5cd,
    map: textures.sidewalkMap,
    normalMap: textures.sidewalkNormal,
    roughness: 0.88,
    metalness: 0.02,
  });
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0xf4c44e,
    roughness: 0.65,
    emissive: 0x3b2c08,
  });

  const roadGroup = new THREE.Group();
  scene.add(roadGroup);

  const roadWidth = 13.5;
  // North-South Avenues
  for (const rx of ROAD_XS) {
    const zMin = -212;
    const zMax = rx > -60 ? 204 : 196;
    const len = zMax - zMin;
    const rGeo = new THREE.PlaneGeometry(roadWidth, len);
    rGeo.rotateX(-Math.PI / 2);
    rGeo.setAttribute('uv2', rGeo.attributes.uv);
    const mesh = new THREE.Mesh(rGeo, roadMat);
    mesh.position.set(rx, 2.09, (zMin + zMax) * 0.5);
    mesh.receiveShadow = true;
    roadGroup.add(mesh);

    // Center dashed yellow stripe
    const segs = Math.floor(len / 9);
    const dGeo = new THREE.BoxGeometry(0.28, 0.03, 3.8);
    const inst = new THREE.InstancedMesh(dGeo, dashMat, segs);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < segs; i++) {
      const dz = zMin + 4.5 + i * 9;
      if (ROAD_ZS.some((rz) => Math.abs(rz - dz) < 8.5)) {
        dummy.position.set(rx, -50, dz);
      } else {
        dummy.position.set(rx, 2.11, dz);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    roadGroup.add(inst);
  }

  // East-West Streets (clone texture orientation so asphalt streaks stay isotropic)
  const ewRoadMat = roadMat.clone();
  ewRoadMat.map = textures.asphaltMap;
  for (const rz of ROAD_ZS) {
    const xMin = rz > 125 ? -118 : -124;
    const xMax = 216;
    const len = xMax - xMin;
    const rGeo = new THREE.PlaneGeometry(len, roadWidth);
    rGeo.rotateX(-Math.PI / 2);
    rGeo.setAttribute('uv2', rGeo.attributes.uv);
    const mesh = new THREE.Mesh(rGeo, ewRoadMat);
    mesh.position.set((xMin + xMax) * 0.5, 2.08, rz);
    mesh.receiveShadow = true;
    roadGroup.add(mesh);

    const segs = Math.floor(len / 9);
    const dGeo = new THREE.BoxGeometry(3.8, 0.03, 0.28);
    const inst = new THREE.InstancedMesh(dGeo, dashMat, segs);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < segs; i++) {
      const dx = xMin + 4.5 + i * 9;
      // Skip dashes inside intersections so lines look crisp
      if (ROAD_XS.some((rx) => Math.abs(rx - dx) < 8.5)) {
        dummy.position.set(dx, -50, rz);
      } else {
        dummy.position.set(dx, 2.11, rz);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.computeBoundingSphere();
    roadGroup.add(inst);
  }

  // 4. Chunk container helper for streaming & LOD
  const chunkMap = new Map<string, { cx: number; cz: number; group: THREE.Group; lodLow?: THREE.Object3D; lodHigh?: THREE.Object3D }>();
  const getChunk = (x: number, z: number) => {
    const cx = Math.floor(x / 100);
    const cz = Math.floor(z / 100);
    const key = `${cx}_${cz}`;
    let c = chunkMap.get(key);
    if (!c) {
      const g = new THREE.Group();
      scene.add(g);
      c = { cx, cz, group: g };
      chunkMap.set(key, c);
    }
    return c;
  };

  // Shared Architectural Materials
  const glassTowerMat = new THREE.MeshPhysicalMaterial({
    color: 0xc2d8ee,
    map: textures.glassTowerMap,
    emissive: 0xffddb0,
    emissiveMap: textures.glassTowerEmissive,
    emissiveIntensity: 0.42,
    roughness: 0.24,
    metalness: 0.65,
    clearcoat: 0.6,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xd0d5dc,
    map: textures.stuccoMap,
    normalMap: textures.stuccoNormal,
    roughness: 0.85,
    metalness: 0.05,
  });
  const roofDarkMat = new THREE.MeshStandardMaterial({ color: 0x262f3b, roughness: 0.82, metalness: 0.15 });
  const containerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.metalCorrugatedMap,
    normalMap: textures.metalCorrugatedNormal,
    roughness: 0.56,
    metalness: 0.48,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.woodPierMap,
    normalMap: textures.woodPierNormal,
    roughness: 0.82,
    metalness: 0.02,
  });

  const neonMats: THREE.MeshStandardMaterial[] = [];
  const makeNeonMat = (hex: number) => {
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    neonMats.push(m);
    return m;
  };
  const neonCyan = makeNeonMat(0x00e5ff);
  const neonCoral = makeNeonMat(0xff476f);
  const neonAmber = makeNeonMat(0xffa73b);

  const coverPoints: THREE.Vector3[] = [];

  // 5. Downtown Core Skyscrapers (Beveled multi-part towers with rooftop crowns & neon strips)
  const downtownPalette = [0x94a3b8, 0xcbd5e1, 0x7aa2c4, 0xf2c6b4, 0x99b8c7];
  const blockXs = [-90, -34, 22, 78];
  const blockZs = [-177, -121, -65, -9, 47];

  for (let bxIdx = 0; bxIdx < blockXs.length; bxIdx++) {
    for (let bzIdx = 0; bzIdx < blockZs.length; bzIdx++) {
      const bx = blockXs[bxIdx];
      const bz = blockZs[bzIdx];
      // Leave plaza open at (22, -9) for mission 3 & showcase fountain
      if (bx === 22 && bz === -9) {
        const chunk = getChunk(bx, bz).group;
        const plaza = new THREE.Mesh(new THREE.BoxGeometry(38, 0.25, 38), sidewalkMat);
        plaza.position.set(bx, 2.08, bz);
        plaza.receiveShadow = true;
        chunk.add(plaza);
        const basin = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.6, 0.9, 20), concreteMat);
        basin.position.set(bx, 2.5, bz);
        chunk.add(basin);
        const water = new THREE.Mesh(
          new THREE.CylinderGeometry(6.3, 6.3, 0.72, 20),
          new THREE.MeshPhysicalMaterial({ color: 0x0ea5e9, roughness: 0.08, metalness: 0.1, clearcoat: 1 })
        );
        water.position.set(bx, 2.56, bz);
        chunk.add(water);
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 4.6, 12), neonCyan);
        spire.position.set(bx, 4.5, bz);
        chunk.add(spire);
        continue;
      }

      const chunk = getChunk(bx, bz).group;
      const base = new THREE.Mesh(new THREE.BoxGeometry(40, 0.24, 40), sidewalkMat);
      base.position.set(bx, 2.07, bz);
      base.receiveShadow = true;
      chunk.add(base);

      // 1-2 towers per block
      const count = rand() > 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const ox = count === 2 ? (i === 0 ? -9.5 : 9.5) : 0;
        const oz = (rand() - 0.5) * 4;
        const w = count === 2 ? 15 + rand() * 3.5 : 24 + rand() * 8;
        const d = 20 + rand() * 9;
        const isTall = bx > -60 && bz > -140 && bz < 30;
        const h = isTall ? 24 + rand() * 54 : 11 + rand() * 20;
        const wx = bx + ox;
        const wz = bz + oz;
        const baseY = 2.18;

        const bGroup = new THREE.Group();
        bGroup.position.set(wx, baseY, wz);

        const bodyMat =
          h > 22
            ? glassTowerMat
            : new THREE.MeshStandardMaterial({
                color: downtownPalette[Math.floor(rand() * downtownPalette.length)],
                map: textures.stuccoMap,
                normalMap: textures.stuccoNormal,
                roughness: 0.72,
              });

        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
        body.position.y = h * 0.5;
        body.castShadow = true;
        body.receiveShadow = true;
        bGroup.add(body);

        // Add architectural horizontal window bands & trim on low-rise stucco buildings
        if (h <= 22) {
          const bandMat = new THREE.MeshStandardMaterial({
            color: 0x2b4259,
            roughness: 0.16,
            metalness: 0.78,
          });
          const floors = Math.max(2, Math.floor(h / 4.2));
          for (let f = 1; f < floors; f++) {
            const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.95, d + 0.14), bandMat);
            winBand.position.y = f * 3.8 + 1.2;
            bGroup.add(winBand);
          }
          // Ground floor awning stripe
          const awning = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.32, d + 0.9), bzIdx % 2 === 0 ? neonAmber : roofDarkMat);
          awning.position.y = 3.2;
          bGroup.add(awning);
        }

        // Stepped podium / architectural crown
        const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, h > 30 ? 4.8 : 1.6, d * 0.76), roofDarkMat);
        crown.position.y = h + (h > 30 ? 2.4 : 0.8);
        bGroup.add(crown);

        // Neon rooftop sign rim on tall towers
        if (h > 26) {
          const neonMat = i % 2 === 0 ? (bzIdx % 2 === 0 ? neonCyan : neonCoral) : neonAmber;
          const signBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35), neonMat);
          signBand.position.y = h - 1.2;
          bGroup.add(signBand);

          // Antenna mast
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 9, 6), roofDarkMat);
          mast.position.y = h + 9;
          bGroup.add(mast);
          const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), neonCoral);
          beacon.position.y = h + 13.6;
          bGroup.add(beacon);
        }

        chunk.add(bGroup);

        // Physics box + cover corners
        physics.addStaticBox({
          id: `bldg_${bx}_${bz}_${i}`,
          cx: wx,
          cy: baseY + h * 0.5,
          cz: wz,
          hx: w * 0.5,
          hy: h * 0.5,
          hz: d * 0.5,
          kind: 'building',
        });

        coverPoints.push(
          new THREE.Vector3(wx - w * 0.5 - 1.4, baseY, wz),
          new THREE.Vector3(wx + w * 0.5 + 1.4, baseY, wz),
          new THREE.Vector3(wx, baseY, wz + d * 0.5 + 1.4)
        );
      }
    }
  }

  // 6. Palm Suburbs (East district) — coastal stucco houses with pitched roofs
  const housePalette = [0xfef3c7, 0xe0f2fe, 0xfce7f3, 0xdcfce7, 0xf1f5f9, 0xfed7aa];
  const roofPalette = [0x9a3412, 0x334155, 0x7c2d12, 0x475569];
  for (const hx of [134, 186]) {
    for (const hz of [-10, 46, 102, 158]) {
      const chunk = getChunk(hx, hz).group;
      const lotY = terrainHeightAt(hx, hz);
      const col = housePalette[Math.floor(rand() * housePalette.length)];
      const rCol = roofPalette[Math.floor(rand() * roofPalette.length)];
      const houseMat = new THREE.MeshStandardMaterial({ color: col, map: textures.stuccoMap, roughness: 0.78 });
      const roofMat = new THREE.MeshStandardMaterial({ color: rCol, roughness: 0.85 });

      const hw = 14 + rand() * 5;
      const hd = 11 + rand() * 4;
      const hh = 5.4 + rand() * 2.2;
      const hg = new THREE.Group();
      hg.position.set(hx, lotY, hz);

      const walls = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, hd), houseMat);
      walls.position.y = hh * 0.5;
      walls.castShadow = true;
      walls.receiveShadow = true;
      hg.add(walls);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(hw, hd) * 0.74, 3.6, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = hh + 1.8;
      roof.castShadow = true;
      hg.add(roof);

      const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.8, 0.2), woodMat);
      door.position.set(0, 1.4, hd * 0.5 + 0.05);
      hg.add(door);

      chunk.add(hg);
      physics.addStaticBox({
        id: `house_${hx}_${hz}`,
        cx: hx,
        cy: lotY + hh * 0.5,
        cz: hz,
        hx: hw * 0.5,
        hy: hh * 0.5,
        hz: hd * 0.5,
        kind: 'building',
      });
    }
  }

  // 7. Sunset Beach Wooden Pier & Boardwalk Arches (West)
  const pierGroup = new THREE.Group();
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(88, 0.65, 13), woodMat);
  pierDeck.position.set(-186, 2.1, -16);
  pierDeck.receiveShadow = true;
  pierDeck.castShadow = true;
  pierGroup.add(pierDeck);
  for (let px = -148; px >= -226; px -= 13) {
    for (const pz of [-21, -11]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 9.5, 8), roofDarkMat);
      piling.position.set(px, -2.5, pz);
      pierGroup.add(piling);
    }
    // Glowing pier arch lamps
    const archL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 4.8, 8), roofDarkMat);
    archL.position.set(px, 4.5, -21.8);
    const archR = archL.clone();
    archR.position.z = -10.2;
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 12), px % 26 === 0 ? neonCoral : neonAmber);
    cross.position.set(px, 6.8, -16);
    pierGroup.add(archL, archR, cross);
  }
  scene.add(pierGroup);

  // Beach umbrellas & lifeguard towers
  const umbColors = [0xff526c, 0x22d3ee, 0xf59e0b, 0x10b981, 0xf8fafc];
  for (let i = 0; i < 16; i++) {
    const ux = -134 - rand() * 14;
    const uz = -150 + i * 16;
    const uy = terrainHeightAt(ux, uz);
    if (uy < 0.5) continue;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6), concreteMat);
    pole.position.set(ux, uy + 1.4, uz);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: umbColors[i % umbColors.length], roughness: 0.78 })
    );
    canopy.position.set(ux, uy + 2.85, uz);
    canopy.castShadow = true;
    getChunk(ux, uz).group.add(pole, canopy);
  }

  // 8. Harbor Docks (South-West) — Shipping containers (InstancedMesh) & Gantry cranes
  const containerGeo = new THREE.BoxGeometry(2.8, 2.6, 7.6);
  const containerCount = 32;
  const containerInst = new THREE.InstancedMesh(containerGeo, containerMat, containerCount);
  const cDummy = new THREE.Object3D();
  const cCols = [0xdc2626, 0x2563eb, 0xd97706, 0x059669, 0x475569];
  const cColor = new THREE.Color();
  let cIdx = 0;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      for (let tier = 0; tier < 2; tier++) {
        const x = -102 + row * 12;
        const z = 88 + col * 8.6;
        const y = 2.0 + 1.3 + tier * 2.62;
        cDummy.position.set(x, y, z);
        cDummy.rotation.y = 0;
        cDummy.updateMatrix();
        containerInst.setMatrixAt(cIdx, cDummy.matrix);
        cColor.setHex(cCols[(row + col + tier) % cCols.length]);
        containerInst.setColorAt(cIdx, cColor);
        cIdx++;
        if (tier === 0) {
          physics.addStaticBox({
            id: `cont_${row}_${col}`,
            cx: x,
            cy: 4.6,
            cz: z,
            hx: 1.4,
            hy: 2.6,
            hz: 3.8,
            kind: 'prop',
          });
          coverPoints.push(new THREE.Vector3(x + 2.4, 2.0, z));
        }
      }
    }
  }
  containerInst.castShadow = true;
  containerInst.receiveShadow = true;
  containerInst.computeBoundingSphere();
  if (containerInst.instanceColor) containerInst.instanceColor.needsUpdate = true;
  scene.add(containerInst);

  // Two Harbor Cranes (iconic silhouette landmark)
  for (const cx of [-96, -54]) {
    const cg = new THREE.Group();
    cg.position.set(cx, 2.0, 122);
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.48, metalness: 0.55 });
    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 24, 1.1), craneMat);
    leg1.position.set(-3.5, 12, 0);
    const leg2 = leg1.clone();
    leg2.position.x = 3.5;
    const boom = new THREE.Mesh(new THREE.BoxGeometry(28, 1.8, 2.2), craneMat);
    boom.position.set(0, 22, 6);
    const topWarn = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), neonCoral);
    topWarn.position.set(0, 25, 0);
    cg.add(leg1, leg2, boom, topWarn);
    scene.add(cg);
  }

  // Boat launch ramp into harbor channel
  const boatRamp = new THREE.Mesh(new THREE.BoxGeometry(14, 0.5, 22), sidewalkMat);
  boatRamp.position.set(-128, 0.6, 126);
  boatRamp.rotation.x = 0.2;
  boatRamp.receiveShadow = true;
  scene.add(boatRamp);

  // 9. Crest Hills Radio Tower Landmark (North-East ridge)
  const towerX = 178;
  const towerZ = -168;
  const towerBaseY = terrainHeightAt(towerX, towerZ);
  const towerGroup = new THREE.Group();
  towerGroup.position.set(towerX, towerBaseY, towerZ);
  const towerSpire = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 38, 4),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.35, wireframe: true })
  );
  towerSpire.position.y = 19;
  const towerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 10), neonCoral);
  towerBeacon.position.y = 39;
  towerGroup.add(towerSpire, towerBeacon);
  scene.add(towerGroup);

  // 10. Instanced Palm Trees & Coastal Pines with Leaf Subsurface Scattering (SSS)
  const palmPositions: { x: number; y: number; z: number; s: number }[] = [];
  // Coastal avenue boulevard palms
  for (let z = -195; z <= 100; z += 22) {
    palmPositions.push({ x: -127, y: terrainHeightAt(-127, z), z, s: 0.9 + rand() * 0.3 });
    palmPositions.push({ x: -109, y: terrainHeightAt(-109, z), z, s: 0.85 + rand() * 0.32 });
  }
  // Suburbs & Hills scatter
  for (let i = 0; i < 110; i++) {
    const x = 60 + rand() * 200;
    const z = -220 + rand() * 410;
    const y = terrainHeightAt(x, z);
    if (y < 1.2) continue;
    palmPositions.push({ x, y, z, s: 0.8 + rand() * 0.45 });
  }
  // Beach edge palms
  for (let i = 0; i < 24; i++) {
    const x = -132 - rand() * 14;
    const z = -180 + rand() * 250;
    const y = terrainHeightAt(x, z);
    if (y > 0.6) palmPositions.push({ x, y, z, s: 0.85 + rand() * 0.35 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 8.2, 6);
  trunkGeo.translate(0, 4.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5a40, roughness: 0.92 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);

  // Build gracefully arched coastal palm frond curving outward (+Z) and drooping (-Y)
  const singleFrondGeo = new THREE.PlaneGeometry(1.1, 4.4, 2, 7);
  singleFrondGeo.translate(0, 2.2, 0);
  singleFrondGeo.rotateX(Math.PI * 0.5);
  {
    const pos = singleFrondGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      const t = Math.max(0, Math.min(1, vz / 4.4));
      // Taper blade width smoothly to a pointed tip
      const widthScale = Math.sin(Math.pow(t, 0.65) * Math.PI) * 1.15;
      // Arch upward out of the crown then droop gracefully downward
      const archY = Math.sin(t * Math.PI * 0.72) * 0.85 - t * t * 1.65;
      pos.setXYZ(i, vx * widthScale, archY - Math.abs(vx) * 0.18 * (1 - t * 0.4), vz);
    }
    singleFrondGeo.computeVertexNormals();
  }

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x3b8132,
    roughness: 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  applyFoliageSSS(leafMat, sunDirUniform, timeUniform);

  const frondsPerPalm = 7;
  const leafInst = new THREE.InstancedMesh(singleFrondGeo, leafMat, palmPositions.length * frondsPerPalm);

  const pDummy = new THREE.Object3D();
  const fDummy = new THREE.Object3D();
  fDummy.rotation.order = 'YXZ';
  const lCol = new THREE.Color();
  let fIdx = 0;
  palmPositions.forEach((p, i) => {
    const tiltX = (rand() - 0.5) * 0.14;
    const tiltZ = (rand() - 0.5) * 0.14;
    const yaw = rand() * Math.PI * 2;
    pDummy.position.set(p.x, p.y - 0.15, p.z);
    pDummy.rotation.set(tiltX, yaw, tiltZ);
    pDummy.scale.set(p.s, p.s, p.s);
    pDummy.updateMatrix();
    trunkInst.setMatrixAt(i, pDummy.matrix);

    const topX = p.x + Math.sin(tiltZ) * 0.6 * p.s;
    const topY = p.y + 8.05 * p.s;
    const topZ = p.z - Math.sin(tiltX) * 0.6 * p.s;
    for (let k = 0; k < frondsPerPalm; k++) {
      const pitch = k % 2 === 0 ? -0.18 + (rand() - 0.5) * 0.14 : 0.22 + (rand() - 0.5) * 0.16;
      fDummy.position.set(topX, topY, topZ);
      fDummy.rotation.set(pitch, yaw + (k / frondsPerPalm) * Math.PI * 2 + (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.12);
      const fs = p.s * (0.9 + (k % 2) * 0.18);
      fDummy.scale.set(fs, fs, fs);
      fDummy.updateMatrix();
      leafInst.setMatrixAt(fIdx, fDummy.matrix);
      lCol.setHSL(0.27 + (rand() - 0.5) * 0.05, 0.52, 0.30 + rand() * 0.14);
      leafInst.setColorAt(fIdx, lCol);
      fIdx++;
    }
  });
  trunkInst.castShadow = true;
  leafInst.castShadow = true;
  trunkInst.computeBoundingSphere();
  leafInst.computeBoundingSphere();
  if (leafInst.instanceColor) leafInst.instanceColor.needsUpdate = true;
  scene.add(trunkInst, leafInst);

  // 11. Stunt Jump Ramps
  const rampMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.3 });
  for (const r of STUNT_RAMPS) {
    const ry = terrainHeightAt(r.x, r.z);
    const rg = new THREE.Group();
    rg.position.set(r.x, ry, r.z);
    rg.rotation.y = r.rotY;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.4, r.length), rampMat);
    const slope = Math.atan2(r.height, r.length);
    deck.position.set(0, r.height * 0.5, 0);
    deck.rotation.x = -slope;
    deck.castShadow = true;
    deck.receiveShadow = true;
    rg.add(deck);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(r.width, 0.16, 0.5), neonCyan);
    strip.position.set(0, r.height + 0.1, -r.length * 0.48);
    rg.add(strip);
    scene.add(rg);
  }

  // 12. Streetlights with Volumetric Cones & Traffic Lights
  const streetLampCones: THREE.Mesh[] = [];
  const lampBulbMats: THREE.MeshStandardMaterial[] = [];
  const sharedBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffefc1,
    emissive: 0xffcf77,
    emissiveIntensity: 1.5,
  });
  lampBulbMats.push(sharedBulbMat);
  const coneMat = createVolumetricConeMaterial(0xffd089, 0.14);
  const coneGeo = new THREE.ConeGeometry(4.2, 8.8, 12, 1, true);
  coneGeo.translate(0, -4.4, 0);

  for (let i = 0; i < 18; i++) {
    const lx = i < 9 ? -110 : -54;
    const lz = -160 + (i % 9) * 38;
    const ly = terrainHeightAt(lx, lz);
    const lg = new THREE.Group();
    lg.position.set(lx, ly, lz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 8.2, 6), roofDarkMat);
    pole.position.y = 4.1;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.14, 0.14), roofDarkMat);
    arm.position.set(-1.0, 8.1, 0);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), sharedBulbMat);
    bulb.position.set(-1.85, 8.0, 0);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(-1.85, 8.0, 0);
    lg.add(pole, arm, bulb, cone);
    scene.add(lg);
    streetLampCones.push(cone);
  }

  const trafficLights: TrafficLightGroup[] = [];
  for (const ix of [-62, -6, 50]) {
    for (const iz of [-37, 19]) {
      const nsGreen = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.5 });
      const nsRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.1 });
      const ewGreen = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.1 });
      const ewRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });

      const tg = new THREE.Group();
      tg.position.set(ix + 7.4, 2.05, iz + 7.4);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 5.2, 6), roofDarkMat);
      p.position.y = 2.6;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 0.65), roofDarkMat);
      box.position.y = 5.0;
      const gBulbNS = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), nsGreen);
      gBulbNS.position.set(0, 4.65, 0.34);
      const rBulbNS = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), nsRed);
      rBulbNS.position.set(0, 5.3, 0.34);
      const gBulbEW = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), ewGreen);
      gBulbEW.position.set(0.34, 4.65, 0);
      const rBulbEW = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), ewRed);
      rBulbEW.position.set(0.34, 5.3, 0);
      tg.add(p, box, gBulbNS, rBulbNS, gBulbEW, rBulbEW);
      scene.add(tg);
      trafficLights.push({ x: ix, z: iz, nsGreen, nsRed, ewGreen, ewRed });
    }
  }

  // 13. POI Ground Rings (Safehouses, Garages, Gun Shop, Clothes, Activities)
  for (const poi of WORLD_POIS) {
    const py = terrainHeightAt(poi.x, poi.z) + 0.14;
    const color =
      poi.kind === 'safehouse' ? 0x34d399 :
      poi.kind === 'garage' ? 0xf59e0b :
      poi.kind === 'gunshop' ? 0xef4444 :
      poi.kind === 'clothes' ? 0xec4899 : 0x22d3ee;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.7, 2.2, 24),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(poi.x, py, poi.z);
    scene.add(ring);
  }

  // 14. Active Mission Beacon & GPS 3D Guide Line
  const missionBeacon = new THREE.Group();
  const mRing = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.3, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  mRing.rotation.x = -Math.PI / 2;
  mRing.position.y = 0.18;
  const mPillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 2.6, 32, 16, 1, true),
    createVolumetricConeMaterial(0xffc145, 0.24)
  );
  mPillar.position.y = 16;
  missionBeacon.add(mRing, mPillar);
  missionBeacon.visible = false;
  scene.add(missionBeacon);

  const gpsGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const gpsLine = new THREE.Line(
    gpsGeo,
    new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.65 })
  );
  gpsLine.frustumCulled = false;
  gpsLine.visible = false;
  scene.add(gpsLine);

  // 15. Rain Particle System
  const rainCount = 900;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 90;
    rainPos[i * 3 + 1] = Math.random() * 40;
    rainPos[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: 0xcbe8ff, size: 0.22, transparent: true, opacity: 0.55, depthWrite: false })
  );
  rainPoints.visible = false;
  rainPoints.frustumCulled = false;
  scene.add(rainPoints);

  // 16. Zero-GC Pooled Particle Ring Buffer (mud, water splash, smoke, fire, sparks)
  const MAX_PARTICLES = 180;
  const pool: PooledParticle[] = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    x: 0, y: -500, z: 0,
    vx: 0, vy: 0, vz: 0,
    life: 0, maxLife: 1,
    size: 0.3, gravity: 9.8,
    color: new THREE.Color(0xffffff),
  }));
  let poolCursor = 0;
  const pGeo = new THREE.SphereGeometry(0.5, 6, 5);
  const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
  const particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
  particleMesh.frustumCulled = false;
  particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const pScratch = new THREE.Object3D();
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pScratch.position.set(0, -500, 0);
    pScratch.scale.set(0.01, 0.01, 0.01);
    pScratch.updateMatrix();
    particleMesh.setMatrixAt(i, pScratch.matrix);
    particleMesh.setColorAt(i, pool[i].color);
  }
  scene.add(particleMesh);

  const spawnParticle = (
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    colorHex: number, size: number, life: number, gravity = 9.8
  ) => {
    const p = pool[poolCursor];
    poolCursor = (poolCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.maxLife = life;
    p.size = size; p.gravity = gravity;
    p.color.setHex(colorHex);
    particleMesh.setColorAt(poolCursor === 0 ? MAX_PARTICLES - 1 : poolCursor - 1, p.color);
    if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  };

  const updateParticles = (dt: number) => {
    let any = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = pool[i];
      if (!p.active) continue;
      any = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        pScratch.position.set(0, -500, 0);
        pScratch.scale.set(0.001, 0.001, 0.001);
        pScratch.updateMatrix();
        particleMesh.setMatrixAt(i, pScratch.matrix);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.size * (p.life / p.maxLife);
      pScratch.position.set(p.x, p.y, p.z);
      pScratch.scale.set(s, s, s);
      pScratch.updateMatrix();
      particleMesh.setMatrixAt(i, pScratch.matrix);
    }
    if (any) particleMesh.instanceMatrix.needsUpdate = true;
  };

  // Impact decal ring pool
  const MAX_DECALS = 40;
  const decalGeo = new THREE.CircleGeometry(0.18, 8);
  const decalMat = new THREE.MeshBasicMaterial({ color: 0x0b0d12, transparent: true, opacity: 0.72, polygonOffset: true, polygonOffsetFactor: -2 });
  const decalInst = new THREE.InstancedMesh(decalGeo, decalMat, MAX_DECALS);
  decalInst.frustumCulled = false;
  let decalIdx = 0;
  const dQuat = new THREE.Quaternion();
  const dUp = new THREE.Vector3(0, 0, 1);
  const dNorm = new THREE.Vector3();
  const dMat = new THREE.Matrix4();
  const dPos = new THREE.Vector3();
  const dScale = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < MAX_DECALS; i++) {
    dMat.makeTranslation(0, -500, 0);
    decalInst.setMatrixAt(i, dMat);
  }
  scene.add(decalInst);

  const spawnDecal = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    dNorm.set(nx, ny, nz).normalize();
    dQuat.setFromUnitVectors(dUp, dNorm);
    dPos.set(x + dNorm.x * 0.04, y + dNorm.y * 0.04, z + dNorm.z * 0.04);
    dMat.compose(dPos, dQuat, dScale);
    decalInst.setMatrixAt(decalIdx, dMat);
    decalIdx = (decalIdx + 1) % MAX_DECALS;
    decalInst.instanceMatrix.needsUpdate = true;
  };

  const chunks = Array.from(chunkMap.values());
  const updateChunksAndRain = (camX: number, camY: number, camZ: number, dt: number, isRaining: boolean) => {
    // Chunk streaming culling beyond 360m
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const wx = c.cx * 100 + 50;
      const wz = c.cz * 100 + 50;
      const distSq = (wx - camX) * (wx - camX) + (wz - camZ) * (wz - camZ);
      c.group.visible = distSq < 360 * 360;
    }

    rainPoints.visible = isRaining;
    if (isRaining) {
      rainPoints.position.set(camX, camY - 12, camZ);
      const arr = rainPoints.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < rainCount; i++) {
        arr[i * 3 + 1] -= 34 * dt;
        if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 38;
      }
      rainPoints.geometry.attributes.position.needsUpdate = true;
    }
  };

  return {
    sky,
    ocean,
    wetnessUniform,
    timeUniform,
    sunDirUniform,
    trafficLights,
    streetLampCones,
    lampBulbMats,
    neonMats,
    rainPoints,
    chunks,
    missionBeacon,
    gpsLine,
    coverPoints,
    stuntRamps: STUNT_RAMPS,
    spawnParticle,
    updateParticles,
    updateChunksAndRain,
    spawnDecal,
  };
}
