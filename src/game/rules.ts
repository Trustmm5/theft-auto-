import type {
  DistrictId,
  SaveData,
  VehicleSpec,
  WeaponSpec,
} from './types';
import { DEFAULT_KEYBINDS, VEHICLE_SPECS, WEAPON_LIST } from './types';

export const WORLD_HALF_SIZE = 380;
export const WATER_LEVEL = 0.0;

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function angleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Deterministic pseudo-noise for terrain and procedural scatter */
export function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += valueNoise2D(x * freq, z * freq) * amp;
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Seamless multi-biome height function for Neon Coast.
 * West side (x < -145): Pacific Ocean & Sunset Beach.
 * South-West (x < -40, z > 110): Harbor Docks basin.
 * Center (x in -130..85, z in -130..90): Flat Downtown terrace (y = 2.0).
 * East (x > 85, z > -40): Suburbs terrace (y = 2.4).
 * North-East (x > 55, z < -80): Crest Hills rolling ridge.
 */
export function terrainHeightAt(x: number, z: number): number {
  // Base city terrace
  let h = 2.0;

  // Coastline curve (runs along west side)
  const coastX = -152 + Math.sin(z * 0.011) * 16 + Math.cos(z * 0.023) * 7;

  // Ocean basin slope to the west
  if (x < coastX + 34) {
    const t = smoothstep(coastX + 34, coastX - 28, x);
    h = lerp(2.0, -7.5, t);
  }

  // Harbor inlet notch in the south-west
  const inHarborChannel =
    smoothstep(-25, -75, x) * smoothstep(95, 138, z) * smoothstep(260, 210, z);
  if (inHarborChannel > 0) {
    const quayBlend = smoothstep(-28, -90, x) * smoothstep(105, 135, z);
    h = lerp(h, -4.5, quayBlend * 0.95);
  }

  // Southern bay open water
  if (z > 245) {
    const st = smoothstep(245, 310, z);
    h = lerp(h, -7.0, st);
  }

  // Crest Hills rolling terrain (north-east & north)
  const hillMask =
    smoothstep(42, 135, x) * smoothstep(-35, -135, z) +
    smoothstep(-10, -145, z) * smoothstep(-100, 40, x) * 0.45;
  const clampedHill = clamp(hillMask, 0, 1);
  if (clampedHill > 0.001) {
    const ridge = fbm2D(x * 0.014 + 3.1, z * 0.014 - 1.7, 4);
    const hillHeight = 3.5 + ridge * 24.0;
    h = lerp(h, hillHeight, clampedHill);
  }

  // Slight outer edge drop-off north/east to rolling cliffs
  const edgeEast = smoothstep(265, 355, x);
  if (edgeEast > 0) {
    h += edgeEast * (4 + fbm2D(x * 0.02, z * 0.02, 2) * 14);
  }

  // Subtle flat plateau guarantee inside Downtown core
  const distDowntown = Math.hypot(x - -20, z - -10);
  if (distDowntown < 92) {
    h = lerp(2.0, h, smoothstep(75, 92, distDowntown));
  }

  // Flat concrete dock apron (x: -135..-42, z: 75..125)
  if (x > -142 && x < -35 && z > 72 && z < 126) {
    h = 2.0;
  }

  return h;
}

export function getDistrictAt(x: number, z: number): DistrictId {
  const coastX = -152 + Math.sin(z * 0.011) * 16 + Math.cos(z * 0.023) * 7;
  if (x < coastX - 2 || z > 268) return 'ocean';

  // Coastal highway loop band check
  const onWestHwy = Math.abs(x - -118) < 12 && z > -210 && z < 210;
  const onSouthHwy = Math.abs(z - 196) < 12 && x > -125 && x < 215;
  const onNorthHwy = Math.abs(z - -205) < 12 && x > -125 && x < 215;
  const onEastHwy = Math.abs(x - 210) < 12 && z > -215 && z < 208;
  if (onWestHwy || onSouthHwy || onNorthHwy || onEastHwy) return 'highway';

  if (x < coastX + 34 && z < 90) return 'beach';
  if (x < 10 && z >= 85) return 'docks';
  if (x > 65 && z < -45) return 'hills';
  if (x >= 75 && z >= -45) return 'suburbs';
  return 'downtown';
}

export function isOnRoad(x: number, z: number): boolean {
  // Downtown grid roads (spacing 56m, width 14m)
  const inGrid = x >= -130 && x <= 220 && z >= -215 && z <= 210;
  if (!inGrid) return false;
  const roadXs = [-118, -62, -6, 50, 106, 162, 210];
  const roadZs = [-205, -149, -93, -37, 19, 75, 131, 196];
  for (const rx of roadXs) {
    if (Math.abs(x - rx) < 7.0) return true;
  }
  for (const rz of roadZs) {
    if (Math.abs(z - rz) < 7.0) return true;
  }
  return false;
}

export interface WantedState {
  stars: number;
  heat: number; // 0..1000
  cooldownTimer: number; // seconds without LOS
  isSearching: boolean;
  searchRadius: number;
}

export function computeWantedStars(heat: number): number {
  if (heat >= 850) return 5;
  if (heat >= 620) return 4;
  if (heat >= 400) return 3;
  if (heat >= 210) return 2;
  if (heat >= 60) return 1;
  return 0;
}

export function getSearchRadiusForStars(stars: number): number {
  if (stars <= 0) return 0;
  return 45 + stars * 24;
}

export function stepWantedState(
  state: WantedState,
  dt: number,
  hasLineOfSight: boolean
): WantedState {
  if (state.stars <= 0 && state.heat <= 0) {
    return { stars: 0, heat: 0, cooldownTimer: 0, isSearching: false, searchRadius: 0 };
  }
  let { heat, cooldownTimer } = state;
  if (hasLineOfSight) {
    cooldownTimer = 0;
  } else {
    cooldownTimer += dt;
    // After 3 seconds out of sight, stars cool down
    if (cooldownTimer > 3.0) {
      const decayRate = 32 + (6 - state.stars) * 6;
      heat = Math.max(0, heat - decayRate * dt);
    }
  }
  const stars = computeWantedStars(heat);
  return {
    stars,
    heat,
    cooldownTimer,
    isSearching: stars > 0 && !hasLineOfSight,
    searchRadius: getSearchRadiusForStars(stars),
  };
}

export function addWantedHeat(state: WantedState, amount: number): WantedState {
  const heat = clamp(state.heat + amount, 0, 1000);
  const stars = computeWantedStars(heat);
  return {
    stars,
    heat,
    cooldownTimer: 0,
    isSearching: false,
    searchRadius: getSearchRadiusForStars(stars),
  };
}

export function calculateDamage(
  rawDamage: number,
  health: number,
  armour: number
): { health: number; armour: number; absorbed: number; killed: boolean } {
  if (rawDamage <= 0) {
    return { health, armour, absorbed: 0, killed: health <= 0 };
  }
  const armourShare = rawDamage * 0.65;
  const absorbed = Math.min(armour, armourShare);
  const newArmour = Math.max(0, armour - absorbed);
  const remaining = rawDamage - absorbed;
  const newHealth = Math.max(0, health - remaining);
  return {
    health: newHealth,
    armour: newArmour,
    absorbed,
    killed: newHealth <= 0,
  };
}

export function computeWeaponSpread(weapon: WeaponSpec, isMoving: boolean, isAiming: boolean): number {
  let s = weapon.spread;
  if (isMoving) s *= 1.45;
  if (isAiming) s *= 0.45;
  return s;
}

export function computeVehicleSpeedTarget(
  spec: VehicleSpec,
  engineLevel: number,
  nitroActive: boolean
): number {
  const engineBonus = 1 + engineLevel * 0.1;
  const nitroBonus = nitroActive ? 1.38 : 1.0;
  return spec.maxSpeed * engineBonus * nitroBonus;
}

export function getTrafficLightPhase(timeSec: number, cycleDuration = 16): 'ns_green' | 'ns_yellow' | 'ew_green' | 'ew_yellow' {
  const t = ((timeSec % cycleDuration) + cycleDuration) % cycleDuration;
  const half = cycleDuration / 2;
  if (t < half - 1.8) return 'ns_green';
  if (t < half) return 'ns_yellow';
  if (t < cycleDuration - 1.8) return 'ew_green';
  return 'ew_yellow';
}

export function formatTimeHours(hours: number): string {
  const wrapped = ((hours % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.floor((wrapped - h) * 60);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${suffix}`;
}

export function createDefaultSave(): SaveData {
  const weaponAmmo = {} as Record<WeaponSpec['id'], number>;
  for (const w of WEAPON_LIST) {
    weaponAmmo[w.id] = w.id === 'pistol' ? 90 : w.id === 'grenade' ? 2 : 0;
  }
  const vehicleCustoms = {} as SaveData['vehicleCustoms'];
  for (const key of Object.keys(VEHICLE_SPECS) as (keyof typeof VEHICLE_SPECS)[]) {
    vehicleCustoms[key] = {
      color: VEHICLE_SPECS[key].defaultColor,
      engineLevel: 0,
      armorLevel: 0,
      nitroLevel: 0,
    };
  }
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    heroId: 'maya',
    cash: 1200,
    health: 100,
    armour: 50,
    position: { x: -116, y: 2.1, z: 18 },
    ownedWeapons: ['fists', 'pistol', 'grenade'],
    weaponAmmo,
    equippedWeapon: 'pistol',
    ownedOutfits: {
      maya: ['maya_default'],
      kai: ['kai_default'],
    },
    activeOutfit: {
      maya: 'maya_default',
      kai: 'kai_default',
    },
    vehicleCustoms,
    completedMissions: [],
    activeMissionIndex: 0,
    bestStuntJump: 0,
    stuntsCleared: [],
    racesWon: 0,
    deliveriesDone: 0,
    taxiFaresDone: 0,
    rangeBest: 0,
    heistApproach: 'stealth',
    settings: {
      quality: 'medium',
      timePreset: 'golden',
      weather: 'clear',
      masterVolume: 0.7,
      radioVolume: 0.45,
      muted: false,
      sensitivity: 1.0,
      invertY: false,
      keybinds: { ...DEFAULT_KEYBINDS },
    },
  };
}

export function sanitizeSaveData(raw: unknown): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<SaveData>;
  return {
    ...def,
    ...r,
    heroId: r.heroId === 'kai' ? 'kai' : 'maya',
    cash: typeof r.cash === 'number' && Number.isFinite(r.cash) ? Math.max(0, Math.round(r.cash)) : def.cash,
    health: typeof r.health === 'number' && Number.isFinite(r.health) ? clamp(r.health, 1, 100) : def.health,
    armour: typeof r.armour === 'number' && Number.isFinite(r.armour) ? clamp(r.armour, 0, 100) : def.armour,
    position: r.position && typeof r.position.x === 'number' ? r.position : def.position,
    ownedWeapons: Array.isArray(r.ownedWeapons) && r.ownedWeapons.length > 0 ? r.ownedWeapons : def.ownedWeapons,
    weaponAmmo: { ...def.weaponAmmo, ...(r.weaponAmmo ?? {}) },
    ownedOutfits: {
      maya: Array.isArray(r.ownedOutfits?.maya) ? r.ownedOutfits.maya : def.ownedOutfits.maya,
      kai: Array.isArray(r.ownedOutfits?.kai) ? r.ownedOutfits.kai : def.ownedOutfits.kai,
    },
    activeOutfit: {
      maya: r.activeOutfit?.maya ?? def.activeOutfit.maya,
      kai: r.activeOutfit?.kai ?? def.activeOutfit.kai,
    },
    vehicleCustoms: { ...def.vehicleCustoms, ...(r.vehicleCustoms ?? {}) },
    completedMissions: Array.isArray(r.completedMissions) ? r.completedMissions : [],
    activeMissionIndex: typeof r.activeMissionIndex === 'number' ? clamp(r.activeMissionIndex, 0, 9) : 0,
    stuntsCleared: Array.isArray(r.stuntsCleared) ? r.stuntsCleared : [],
    heistApproach: r.heistApproach === 'loud' ? 'loud' : 'stealth',
    settings: {
      ...def.settings,
      ...(r.settings ?? {}),
      keybinds: { ...DEFAULT_KEYBINDS, ...(r.settings?.keybinds ?? {}) },
    },
  };
}
