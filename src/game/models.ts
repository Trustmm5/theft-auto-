import * as THREE from 'three';
import type { HeroId, VehicleType, WeaponId } from './types';
import { HERO_SPECS, VEHICLE_SPECS } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  muzzlePoint: THREE.Object3D;
  contactShadow: THREE.Mesh;
  jacketMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  weaponMeshes: Partial<Record<WeaponId, THREE.Group>>;
  hitFlashMeshes: THREE.Mesh[];
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  paintMat: THREE.MeshPhysicalMaterial;
  wheels: THREE.Object3D[];
  frontPivots: THREE.Object3D[];
  headlightMeshes: THREE.Mesh[];
  brakeMeshes: THREE.Mesh[];
  lightBarRed?: THREE.Mesh;
  lightBarBlue?: THREE.Mesh;
  mainRotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  nitroFlames: THREE.Mesh[];
  hoodPanel?: THREE.Mesh;
  bumperPanel?: THREE.Mesh;
  contactShadow: THREE.Mesh;
}

const _sharedShadowGeo = new THREE.CircleGeometry(1, 20);
_sharedShadowGeo.rotateX(-Math.PI / 2);

/** Builds a composite multi-part rigged humanoid character (12+ parts) */
export function buildCharacterRig(
  opts: {
    jacketColor: number;
    pantsColor: number;
    skinColor: number;
    hairColor: number;
    shadowTex: THREE.Texture;
    isPolice?: boolean;
    isGang?: boolean;
    withWeapons?: boolean;
    heroId?: HeroId;
  }
): CharacterRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: opts.jacketColor,
    roughness: 0.72,
    metalness: 0.08,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: opts.pantsColor,
    roughness: 0.85,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: opts.skinColor,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: opts.hairColor,
    roughness: 0.9,
    metalness: 0.0,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x1e242e,
    roughness: 0.55,
    metalness: 0.12,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: opts.isPolice ? 0xeab308 : opts.isGang ? 0xff4d6d : 0xd1d5db,
    roughness: 0.35,
    metalness: 0.72,
  });

  // Torso (primary silhouette)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.58, 0.26), jacketMat);
  torso.position.y = 1.15;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Chest collar/belt accent
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.28), shoeMat);
  belt.position.y = 0.88;
  bodyPivot.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.04), trimMat);
  buckle.position.set(0, 0.88, 0.15);
  bodyPivot.add(buckle);

  // Shoulder trim / vest plate
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.29), opts.isPolice ? new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5, metalness: 0.3 }) : jacketMat);
  chestPlate.position.y = 1.24;
  bodyPivot.add(chestPlate);

  // Jacket collar rim & rear hero pack detail for 3rd-person view readability
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.28), trimMat);
  collar.position.set(0, 1.44, 0);
  bodyPivot.add(collar);
  if (opts.heroId === 'maya' || opts.heroId === 'kai') {
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.34, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.6, metalness: 0.25 })
    );
    pack.position.set(0, 1.18, -0.18);
    bodyPivot.add(pack);
    const packStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.04, 0.03),
      new THREE.MeshStandardMaterial({
        color: opts.heroId === 'maya' ? 0xff526c : 0x22d3ee,
        emissive: opts.heroId === 'maya' ? 0xff526c : 0x22d3ee,
        emissiveIntensity: 0.9,
      })
    );
    packStripe.position.set(0, 1.28, -0.26);
    bodyPivot.add(packStripe);
  }

  // Head group
  const head = new THREE.Group();
  head.position.y = 1.5;
  bodyPivot.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), skinMat);
  skull.position.y = 0.14;
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.28), hairMat);
  hair.position.set(0, 0.26, -0.01);
  head.add(hair);

  if (opts.isPolice) {
    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.14), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 }));
    capBrim.position.set(0, 0.25, 0.14);
    head.add(capBrim);
  } else if (opts.isGang) {
    const bandana = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.07, 0.29), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.85 }));
    bandana.position.set(0, 0.21, 0);
    head.add(bandana);
  } else if (opts.heroId === 'maya' || opts.heroId === 'kai') {
    // Sleek sunglasses visor
    const shades = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.06, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x0b101a, roughness: 0.15, metalness: 0.9 })
    );
    shades.position.set(0, 0.16, 0.13);
    head.add(shades);
  }

  // Arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.31, 1.38, 0);
  bodyPivot.add(leftArm);
  const laUpper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), jacketMat);
  laUpper.position.y = -0.17;
  laUpper.castShadow = true;
  leftArm.add(laUpper);
  const laFore = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.12), skinMat);
  laFore.position.y = -0.44;
  leftArm.add(laFore);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.31, 1.38, 0);
  bodyPivot.add(rightArm);
  const raUpper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), jacketMat);
  raUpper.position.y = -0.17;
  raUpper.castShadow = true;
  rightArm.add(raUpper);
  const raFore = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.12), skinMat);
  raFore.position.y = -0.44;
  rightArm.add(raFore);

  // Weapon mount on right hand
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.56, 0.08);
  rightArm.add(weaponMount);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.04, 0.55);
  weaponMount.add(muzzlePoint);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.85, 0);
  bodyPivot.add(leftLeg);
  const llThigh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.18), pantsMat);
  llThigh.position.y = -0.36;
  llThigh.castShadow = true;
  leftLeg.add(llThigh);
  const lShoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.28), shoeMat);
  lShoe.position.set(0, -0.78, 0.04);
  leftLeg.add(lShoe);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.85, 0);
  bodyPivot.add(rightLeg);
  const rlThigh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.18), pantsMat);
  rlThigh.position.y = -0.36;
  rlThigh.castShadow = true;
  rightLeg.add(rlThigh);
  const rShoe = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.28), shoeMat);
  rShoe.position.set(0, -0.78, 0.04);
  rightLeg.add(rShoe);

  // Contact shadow disc
  const contactShadow = new THREE.Mesh(
    _sharedShadowGeo,
    new THREE.MeshBasicMaterial({
      map: opts.shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  contactShadow.scale.set(0.55, 1, 0.55);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  const weaponMeshes: Partial<Record<WeaponId, THREE.Group>> = {};
  if (opts.withWeapons) {
    const gunIds: WeaponId[] = ['knife', 'bat', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade', 'rocket'];
    for (const id of gunIds) {
      const wg = buildWeaponModel(id);
      wg.visible = id === 'pistol';
      weaponMount.add(wg);
      weaponMeshes[id] = wg;
    }
  }

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    muzzlePoint,
    contactShadow,
    jacketMat,
    pantsMat,
    weaponMeshes,
    hitFlashMeshes: [torso, skull],
  };
}

export function buildHeroRig(heroId: HeroId, shadowTex: THREE.Texture): CharacterRig {
  const spec = HERO_SPECS[heroId];
  return buildCharacterRig({
    jacketColor: parseInt(spec.jacketColor.slice(1), 16),
    pantsColor: parseInt(spec.pantsColor.slice(1), 16),
    skinColor: parseInt(spec.skinColor.slice(1), 16),
    hairColor: parseInt(spec.hairColor.slice(1), 16),
    shadowTex,
    withWeapons: true,
    heroId,
  });
}

function buildWeaponModel(id: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.45 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75, metalness: 0.05 });

  if (id === 'knife') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, 0.28), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.2 }));
    blade.position.z = 0.2;
    g.add(blade);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.12), dark);
    g.add(grip);
  } else if (id === 'bat') {
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.018, 0.78, 8), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.3 }));
    bat.rotation.x = Math.PI / 2;
    bat.position.z = 0.3;
    g.add(bat);
  } else if (id === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.24), steel);
    slide.position.set(0, 0.04, 0.12);
    g.add(slide);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.06), dark);
    grip.position.set(0, -0.02, 0.04);
    g.add(grip);
  } else if (id === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.36), dark);
    body.position.set(0, 0.04, 0.16);
    g.add(body);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.05), steel);
    mag.position.set(0, -0.08, 0.2);
    g.add(mag);
  } else if (id === 'shotgun') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 8), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.3);
    g.add(barrel);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.3), wood);
    stock.position.set(0, 0.03, 0.05);
    g.add(stock);
  } else if (id === 'rifle') {
    const rec = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.48), dark);
    rec.position.set(0, 0.04, 0.2);
    g.add(rec);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.35, 8), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.56);
    g.add(barrel);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.06), steel);
    mag.position.set(0, -0.06, 0.24);
    g.add(mag);
  } else if (id === 'sniper') {
    const rec = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.56), dark);
    rec.position.set(0, 0.04, 0.22);
    g.add(rec);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.62, 8), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.06, 0.68);
    g.add(barrel);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.28, 8), steel);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.13, 0.28);
    g.add(scope);
  } else if (id === 'grenade') {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.7 }));
    orb.position.set(0, 0.02, 0.08);
    g.add(orb);
  } else if (id === 'rocket') {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.92, 10), new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.65, metalness: 0.35 }));
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.08, 0.28);
    g.add(tube);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }));
    tip.rotation.x = Math.PI / 2;
    tip.position.set(0, 0.08, 0.8);
    g.add(tip);
  }
  return g;
}

/** Builds a detailed multi-part vehicle rig for all 8 archetypes */
export function buildVehicleRig(
  type: VehicleType,
  colorHex: number,
  shadowTex: THREE.Texture,
  isPolice = false
): VehicleRig {
  const spec = VEHICLE_SPECS[type];
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: isPolice ? 0x111827 : colorHex,
    roughness: type === 'truck' ? 0.42 : 0.2,
    metalness: type === 'bicycle' ? 0.75 : 0.68,
    clearcoat: type === 'sports' || type === 'sedan' ? 1.0 : 0.45,
    clearcoatRoughness: 0.08,
  });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3, metalness: 0.2 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x102032,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.78,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.9, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.92 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65, metalness: 0.4 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff8e1, emissive: 0xfff4c2, emissiveIntensity: 1.8 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 0.7 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending });

  const wheels: THREE.Object3D[] = [];
  const frontPivots: THREE.Object3D[] = [];
  const headlightMeshes: THREE.Mesh[] = [];
  const brakeMeshes: THREE.Mesh[] = [];
  const nitroFlames: THREE.Mesh[] = [];
  let hoodPanel: THREE.Mesh | undefined;
  let bumperPanel: THREE.Mesh | undefined;
  let lightBarRed: THREE.Mesh | undefined;
  let lightBarBlue: THREE.Mesh | undefined;
  let mainRotor: THREE.Object3D | undefined;
  let tailRotor: THREE.Object3D | undefined;

  const makeWheel = (radius: number, width: number, x: number, y: number, z: number, isFront: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width + 0.03, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    spin.add(tire, rim);
    pivot.add(spin);
    root.add(pivot);
    wheels.push(spin);
    if (isFront) frontPivots.push(pivot);
  };

  if (type === 'sports' || type === 'sedan' || type === 'suv' || type === 'truck') {
    const W = spec.width;
    const L = spec.length;
    const r = spec.wheelRadius;
    const chassisY = r + (type === 'truck' ? 0.42 : type === 'suv' ? 0.3 : 0.16);
    const lowerH = type === 'sports' ? 0.48 : type === 'truck' ? 0.72 : 0.56;

    // Lower hull
    const lower = new THREE.Mesh(new THREE.BoxGeometry(W, lowerH, L), paintMat);
    lower.position.y = chassisY + lowerH * 0.5;
    lower.castShadow = true;
    lower.receiveShadow = true;
    bodyGroup.add(lower);

    // Police white doors contrast
    if (isPolice) {
      const doorBand = new THREE.Mesh(new THREE.BoxGeometry(W + 0.03, lowerH * 0.9, L * 0.42), whiteMat);
      doorBand.position.set(0, chassisY + lowerH * 0.5, 0.1);
      bodyGroup.add(doorBand);
    }

    // Cabin / Greenhouse
    const cabW = W * 0.86;
    const cabH = type === 'sports' ? 0.46 : type === 'suv' ? 0.76 : type === 'truck' ? 1.05 : 0.56;
    const cabL = type === 'sports' ? L * 0.44 : type === 'suv' ? L * 0.64 : type === 'truck' ? L * 0.34 : L * 0.52;
    const cabZ = type === 'truck' ? L * 0.24 : -0.18;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, cabL), isPolice ? whiteMat : paintMat);
    cab.position.set(0, chassisY + lowerH + cabH * 0.48, cabZ);
    cab.castShadow = true;
    bodyGroup.add(cab);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.04, cabH * 0.72, cabL * 0.84), glassMat);
    glass.position.set(0, chassisY + lowerH + cabH * 0.52, cabZ);
    bodyGroup.add(glass);

    if (type === 'truck') {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.62, L * 0.56), trimMat);
      bed.position.set(0, chassisY + lowerH + 0.3, -L * 0.18);
      bed.castShadow = true;
      bodyGroup.add(bed);
    }

    if (type === 'sports') {
      // Rear aerodynamic wing
      const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.96, 0.08, 0.34), trimMat);
      wing.position.set(0, chassisY + lowerH + 0.34, -L * 0.46);
      bodyGroup.add(wing);
      const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.14), trimMat);
      strutL.position.set(-W * 0.32, chassisY + lowerH + 0.18, -L * 0.44);
      const strutR = strutL.clone();
      strutR.position.x = W * 0.32;
      bodyGroup.add(strutL, strutR);
    }

    // Deformable hood & bumper panels
    hoodPanel = new THREE.Mesh(new THREE.BoxGeometry(W * 0.88, 0.08, L * 0.24), paintMat);
    hoodPanel.position.set(0, chassisY + lowerH + 0.03, L * 0.34);
    bodyGroup.add(hoodPanel);

    bumperPanel = new THREE.Mesh(new THREE.BoxGeometry(W * 1.02, 0.2, 0.22), trimMat);
    bumperPanel.position.set(0, chassisY + 0.12, L * 0.5 + 0.04);
    bodyGroup.add(bumperPanel);

    // Police lightbar
    if (isPolice) {
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(W * 0.56, 0.09, 0.22), trimMat);
      barBase.position.set(0, chassisY + lowerH + cabH + 0.04, cabZ + 0.1);
      bodyGroup.add(barBase);
      lightBarRed = new THREE.Mesh(new THREE.BoxGeometry(W * 0.24, 0.11, 0.18), new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 2.2 }));
      lightBarRed.position.set(-W * 0.14, chassisY + lowerH + cabH + 0.06, cabZ + 0.1);
      lightBarBlue = new THREE.Mesh(new THREE.BoxGeometry(W * 0.24, 0.11, 0.18), new THREE.MeshStandardMaterial({ color: 0x2288ff, emissive: 0x1166ff, emissiveIntensity: 2.2 }));
      lightBarBlue.position.set(W * 0.14, chassisY + lowerH + cabH + 0.06, cabZ + 0.1);
      bodyGroup.add(lightBarRed, lightBarBlue);
    }

    // Headlights & Taillights
    for (const s of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.08), headMat);
      hl.position.set(s * (W * 0.34), chassisY + lowerH * 0.62, L * 0.5 + 0.02);
      bodyGroup.add(hl);
      headlightMeshes.push(hl);

      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), brakeMat);
      bl.position.set(s * (W * 0.34), chassisY + lowerH * 0.62, -L * 0.5 - 0.02);
      bodyGroup.add(bl);
      brakeMeshes.push(bl);

      // Nitro exhaust flames
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.9, 8), flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(s * (W * 0.22), chassisY + 0.16, -L * 0.5 - 0.45);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }

    // Wheels
    const wx = W * 0.5 - 0.08;
    const wz = spec.wheelBase * 0.5;
    makeWheel(r, 0.3, -wx, r, wz, true);
    makeWheel(r, 0.3, wx, r, wz, true);
    makeWheel(r, 0.34, -wx, r, -wz, false);
    makeWheel(r, 0.34, wx, r, -wz, false);
  } else if (type === 'motorbike' || type === 'bicycle') {
    const r = spec.wheelRadius;
    const isBike = type === 'bicycle';
    const frame = new THREE.Mesh(new THREE.BoxGeometry(isBike ? 0.1 : 0.34, isBike ? 0.16 : 0.44, isBike ? 1.05 : 1.35), paintMat);
    frame.position.set(0, r + 0.36, 0);
    frame.castShadow = true;
    bodyGroup.add(frame);

    const seat = new THREE.Mesh(new THREE.BoxGeometry(isBike ? 0.16 : 0.28, 0.12, isBike ? 0.28 : 0.64), trimMat);
    seat.position.set(0, r + (isBike ? 0.64 : 0.58), -0.18);
    bodyGroup.add(seat);

    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.08), rimMat);
    fork.position.set(0, r + 0.38, spec.wheelBase * 0.45);
    fork.rotation.x = -0.35;
    bodyGroup.add(fork);

    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.05, 0.05), rimMat);
    bar.position.set(0, r + 0.72, spec.wheelBase * 0.32);
    bodyGroup.add(bar);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), headMat);
    hl.position.set(0, r + 0.56, spec.wheelBase * 0.55);
    bodyGroup.add(hl);
    headlightMeshes.push(hl);

    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), brakeMat);
    bl.position.set(0, r + 0.52, -spec.wheelBase * 0.55);
    bodyGroup.add(bl);
    brakeMeshes.push(bl);

    if (!isBike) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.65, 8), flameMat);
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(0.14, r + 0.18, -spec.wheelBase * 0.68);
      flame.visible = false;
      bodyGroup.add(flame);
      nitroFlames.push(flame);
    }

    makeWheel(r, isBike ? 0.08 : 0.2, 0, r, spec.wheelBase * 0.5, true);
    makeWheel(r, isBike ? 0.08 : 0.22, 0, r, -spec.wheelBase * 0.5, false);
  } else if (type === 'boat') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.9, 6.2), paintMat);
    hull.position.set(0, 0.42, -0.2);
    hull.castShadow = true;
    bodyGroup.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.4, 4), paintMat);
    bow.rotation.y = Math.PI / 4;
    bow.rotation.x = Math.PI / 2;
    bow.position.set(0, 0.44, 3.8);
    bodyGroup.add(bow);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.56, 0.16, 5.8), new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.3 }));
    stripe.position.set(0, 0.68, -0.1);
    bodyGroup.add(stripe);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.2, 4.6), new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.7 }));
    deck.position.set(0, 0.85, -0.4);
    bodyGroup.add(deck);
    const wind = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.58, 0.16), glassMat);
    wind.position.set(0, 1.25, 1.1);
    wind.rotation.x = -0.38;
    bodyGroup.add(wind);
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.85, 0.65), trimMat);
    motor.position.set(0, 0.62, -3.5);
    bodyGroup.add(motor);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.2, 8), new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.65 }));
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(0, 0.25, -4.2);
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);
  } else if (type === 'helicopter') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.45, 4.4), isPolice ? new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.6 }) : paintMat);
    body.position.set(0, 1.45, 0.2);
    body.castShadow = true;
    bodyGroup.add(body);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.05, 1.65), glassMat);
    canopy.position.set(0, 1.5, 2.0);
    bodyGroup.add(canopy);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 4.6), isPolice ? whiteMat : paintMat);
    boom.position.set(0, 1.6, -3.8);
    bodyGroup.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.9), paintMat);
    fin.position.set(0, 2.1, -5.8);
    bodyGroup.add(fin);
    // Landing skids
    for (const s of [-1, 1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 8), trimMat);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(s * 1.15, 0.14, 0.2);
      bodyGroup.add(skid);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.14), trimMat);
      strut.position.set(s * 1.05, 0.48, 1.1);
      const strutB = strut.clone();
      strutB.position.z = -0.8;
      bodyGroup.add(strut, strutB);
    }
    // Main rotor
    mainRotor = new THREE.Group();
    mainRotor.position.set(0, 2.45, 0.1);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.35, 8), trimMat);
    mainRotor.add(hub);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.06, 0.34), trimMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 8.6), trimMat);
    mainRotor.add(b1, b2);
    bodyGroup.add(mainRotor);
    // Tail rotor
    tailRotor = new THREE.Group();
    tailRotor.position.set(0.28, 2.25, -5.9);
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.5, 0.16), trimMat);
    tailRotor.add(tb);
    bodyGroup.add(tailRotor);
  }

  const contactShadow = new THREE.Mesh(
    _sharedShadowGeo,
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  contactShadow.scale.set(spec.width * 0.75, 1, spec.length * 0.65);
  contactShadow.position.y = 0.04;
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    paintMat,
    wheels,
    frontPivots,
    headlightMeshes,
    brakeMeshes,
    lightBarRed,
    lightBarBlue,
    mainRotor,
    tailRotor,
    nitroFlames,
    hoodPanel,
    bumperPanel,
    contactShadow,
  };
}
