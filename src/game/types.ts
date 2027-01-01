export type GameScreen = 'title' | 'playing' | 'paused' | 'gameover' | 'victory';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type TimePreset = 'golden' | 'day' | 'dusk' | 'night' | 'cycle';
export type WeatherMode = 'clear' | 'rain';
export type HeroId = 'maya' | 'kai';
export type CameraMode = 'tps' | 'fps';
export type RadioStationId = 'off' | 'coastline' | 'harbor' | 'midnight';

export type DistrictId =
  | 'downtown'
  | 'suburbs'
  | 'beach'
  | 'docks'
  | 'hills'
  | 'highway'
  | 'ocean';

export type WeaponId =
  | 'fists'
  | 'knife'
  | 'bat'
  | 'pistol'
  | 'smg'
  | 'shotgun'
  | 'rifle'
  | 'sniper'
  | 'grenade'
  | 'rocket';

export type VehicleType =
  | 'sports'
  | 'sedan'
  | 'suv'
  | 'truck'
  | 'motorbike'
  | 'bicycle'
  | 'boat'
  | 'helicopter';

export type PlayerAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'crouch'
  | 'climb'
  | 'swim'
  | 'cover'
  | 'aim'
  | 'shoot'
  | 'reload'
  | 'melee'
  | 'ragdoll'
  | 'enter_vehicle'
  | 'exit_vehicle'
  | 'drive';

export interface HeroSpec {
  id: HeroId;
  name: string;
  title: string;
  accentColor: string;
  jacketColor: string;
  pantsColor: string;
  skinColor: string;
  hairColor: string;
  abilityName: string;
  abilityDesc: string;
  abilityCooldown: number;
  abilityDuration: number;
  outfits: { id: string; name: string; cost: number; jacket: number; pants: number }[];
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  slot: number;
  role: string;
  damage: number;
  range: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number;
  spread: number;
  recoil: number;
  pellets: number;
  automatic: boolean;
  isMelee: boolean;
  isProjectile?: boolean;
  cost: number;
  ammoCost: number;
  ammoPack: number;
  zoomFov?: number;
}

export interface VehicleSpec {
  type: VehicleType;
  name: string;
  category: 'land' | 'sea' | 'air';
  maxSpeed: number; // m/s
  accel: number;
  brake: number;
  turnRate: number;
  driftGrip: number;
  mass: number;
  maxHealth: number;
  width: number;
  length: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
  defaultColor: number;
  upgradeCost: number;
}

export interface Keybinds {
  forward: string;
  backward: string;
  left: string;
  right: string;
  sprint: string;
  jump: string;
  interact: string;
  cover: string;
  camera: string;
  weaponWheel: string;
  reload: string;
  map: string;
  phone: string;
  pause: string;
  switchHero: string;
  ability: string;
  nitro: string;
  radio: string;
  crouch: string;
}

export interface SettingsState {
  quality: GraphicsQuality;
  timePreset: TimePreset;
  weather: WeatherMode;
  masterVolume: number;
  radioVolume: number;
  muted: boolean;
  sensitivity: number;
  invertY: boolean;
  keybinds: Keybinds;
}

export interface MissionDef {
  id: string;
  index: number;
  title: string;
  district: DistrictId;
  kind: 'driving' | 'shootout' | 'chase' | 'stealth' | 'boat' | 'heist_prep' | 'heist_stage' | 'finale';
  briefing: string;
  reward: number;
  targetX: number;
  targetZ: number;
  targetRadius: number;
  enemyCount: number;
  wantedAtStart: number;
  timeLimit?: number;
  stageCount?: number;
  heistStage?: string;
}

export interface ActivityDef {
  id: 'race' | 'taxi' | 'delivery' | 'range' | 'stunts';
  name: string;
  subtitle: string;
  district: DistrictId;
  x: number;
  z: number;
  baseReward: number;
}

export interface PointOfInterest {
  id: string;
  label: string;
  kind: 'safehouse' | 'garage' | 'gunshop' | 'clothes' | 'mission' | 'activity' | 'stunt';
  x: number;
  z: number;
  district: DistrictId;
}

export interface VehicleCustomization {
  color: number;
  engineLevel: number; // 0..3
  armorLevel: number;  // 0..3
  nitroLevel: number;  // 0..3
}

export interface SaveData {
  version: number;
  savedAt: string;
  heroId: HeroId;
  cash: number;
  health: number;
  armour: number;
  position: { x: number; y: number; z: number };
  ownedWeapons: WeaponId[];
  weaponAmmo: Record<WeaponId, number>;
  equippedWeapon: WeaponId;
  ownedOutfits: Record<HeroId, string[]>;
  activeOutfit: Record<HeroId, string>;
  vehicleCustoms: Record<VehicleType, VehicleCustomization>;
  completedMissions: string[];
  activeMissionIndex: number;
  bestStuntJump: number;
  stuntsCleared: number[];
  racesWon: number;
  deliveriesDone: number;
  taxiFaresDone: number;
  rangeBest: number;
  heistApproach: 'stealth' | 'loud';
  settings: SettingsState;
}

export interface HudEntityDot {
  x: number;
  z: number;
  kind: 'ped' | 'traffic' | 'police' | 'gang' | 'vehicle' | 'target' | 'poi' | 'heli';
  heading?: number;
  color?: string;
}

export interface HudSnapshot {
  screen: GameScreen;
  heroId: HeroId;
  heroName: string;
  heroAbilityName: string;
  abilityCharge: number; // 0..1
  abilityActive: boolean;
  health: number;
  maxHealth: number;
  armour: number;
  maxArmour: number;
  stamina: number;
  maxStamina: number;
  cash: number;
  wantedStars: number; // 0..5
  wantedHeat: number; // 0..1 progress or cooldown
  isPoliceSearching: boolean;
  districtName: string;
  districtId: DistrictId;
  timeOfDayLabel: string;
  timeHours: number;
  weather: WeatherMode;
  fps: number;
  animState: PlayerAnimState;
  cameraMode: CameraMode;
  equippedWeapon: WeaponId;
  ownedWeapons: WeaponId[];
  ammoInMag: number;
  ammoReserve: number;
  isReloading: boolean;
  isScoped: boolean;
  inVehicle: boolean;
  vehicleName: string;
  vehicleType: VehicleType | null;
  vehicleSpeedKmh: number;
  vehicleHealth: number;
  vehicleNitro: number; // 0..1
  vehicleDrifting: boolean;
  radioStation: RadioStationId;
  interactionPrompt: string | null;
  nearShopKind: 'garage' | 'gunshop' | 'clothes' | 'safehouse' | null;
  activeMissionId: string | null;
  activeMissionTitle: string | null;
  activeMissionObjective: string | null;
  activeMissionTimer: number | null;
  activeActivityName: string | null;
  activeActivityScore: string | null;
  toastText: string | null;
  toastKind: 'info' | 'reward' | 'alert' | 'mission';
  playerX: number;
  playerY: number;
  playerZ: number;
  playerHeading: number;
  gpsTarget: { x: number; z: number; label: string } | null;
  gpsDistance: number | null;
  searchRadius: number;
  minimapDots: HudEntityDot[];
  hitMarkerTimer: number;
  damageFlash: number;
  completedMissions: string[];
  activeMissionIndex: number;
  heistApproach: 'stealth' | 'loud';
  bestStuntJump: number;
  stuntsCleared: number[];
  racesWon: number;
  deliveriesDone: number;
  taxiFaresDone: number;
  rangeBest: number;
  activeOutfit: Record<HeroId, string>;
  ownedOutfits: Record<HeroId, string[]>;
  vehicleCustoms: Record<VehicleType, VehicleCustomization>;
  settings: SettingsState;
  lastRunReason: string | null;
  kills: number;
  distanceTraveled: number;
  weaponAmmo: Record<WeaponId, number>;
  savedNotice: string | null;
  gamepadConnected: boolean;
}

export const HERO_SPECS: Record<HeroId, HeroSpec> = {
  maya: {
    id: 'maya',
    name: 'Maya Vance',
    title: 'Street Racer & Infiltrator',
    accentColor: '#ff526c',
    jacketColor: '#d93855',
    pantsColor: '#1e293b',
    skinColor: '#d7a282',
    hairColor: '#1c1917',
    abilityName: 'Overdrive Focus',
    abilityDesc: 'Slows time for crisp driving lines and precision shots.',
    abilityCooldown: 18,
    abilityDuration: 6,
    outfits: [
      { id: 'maya_default', name: 'Coral Bomber', cost: 0, jacket: 0xd93855, pants: 0x1e293b },
      { id: 'maya_sunset', name: 'Amber Track', cost: 650, jacket: 0xf59e0b, pants: 0x0f172a },
      { id: 'maya_stealth', name: 'Night Operative', cost: 1400, jacket: 0x1f2937, pants: 0x0a0d12 },
      { id: 'maya_coast', name: 'Pacific Linen', cost: 900, jacket: 0x06b6d4, pants: 0xe2e8f0 },
    ],
  },
  kai: {
    id: 'kai',
    name: 'Kai Mercer',
    title: 'Ex-Diver & Enforcer',
    accentColor: '#22d3ee',
    jacketColor: '#0e7490',
    pantsColor: '#27272a',
    skinColor: '#a87556',
    hairColor: '#18181b',
    abilityName: 'Apex Surge',
    abilityDesc: 'Restores armour, boosts stamina, and emits a shockwave.',
    abilityCooldown: 22,
    abilityDuration: 5,
    outfits: [
      { id: 'kai_default', name: 'Teal Tactical', cost: 0, jacket: 0x0e7490, pants: 0x27272a },
      { id: 'kai_harbor', name: 'Dockside Olive', cost: 650, jacket: 0x4d7c0f, pants: 0x1c1917 },
      { id: 'kai_heist', name: 'Slate Tailored', cost: 1600, jacket: 0x334155, pants: 0x0f172a },
      { id: 'kai_cream', name: 'Boardwalk Cream', cost: 950, jacket: 0xe7e5e4, pants: 0x1e293b },
    ],
  },
};

export const WEAPON_LIST: WeaponSpec[] = [
  { id: 'fists', name: 'Fists', slot: 0, role: 'Close melee', damage: 22, range: 2.3, fireRate: 2.4, magSize: 0, reloadTime: 0, spread: 0, recoil: 0, pellets: 1, automatic: false, isMelee: true, cost: 0, ammoCost: 0, ammoPack: 0 },
  { id: 'knife', name: 'Combat Knife', slot: 1, role: 'Stealth slash', damage: 44, range: 2.6, fireRate: 2.8, magSize: 0, reloadTime: 0, spread: 0, recoil: 0, pellets: 1, automatic: false, isMelee: true, cost: 180, ammoCost: 0, ammoPack: 0 },
  { id: 'bat', name: 'Alloy Bat', slot: 2, role: 'Heavy knockback', damage: 52, range: 3.0, fireRate: 1.4, magSize: 0, reloadTime: 0, spread: 0, recoil: 0, pellets: 1, automatic: false, isMelee: true, cost: 260, ammoCost: 0, ammoPack: 0 },
  { id: 'pistol', name: 'K9 Pistol', slot: 3, role: 'Accurate sidearm', damage: 28, range: 75, fireRate: 4.5, magSize: 15, reloadTime: 1.15, spread: 0.015, recoil: 0.025, pellets: 1, automatic: false, isMelee: false, cost: 0, ammoCost: 60, ammoPack: 30 },
  { id: 'smg', name: 'Pulse SMG', slot: 4, role: 'Rapid close fire', damage: 19, range: 60, fireRate: 11, magSize: 32, reloadTime: 1.45, spread: 0.042, recoil: 0.018, pellets: 1, automatic: true, isMelee: false, cost: 850, ammoCost: 90, ammoPack: 64 },
  { id: 'shotgun', name: 'Breaker 12G', slot: 5, role: 'Devastating spread', damage: 16, range: 28, fireRate: 1.25, magSize: 8, reloadTime: 1.8, spread: 0.09, recoil: 0.08, pellets: 7, automatic: false, isMelee: false, cost: 1200, ammoCost: 110, ammoPack: 24 },
  { id: 'rifle', name: 'Vektor AR', slot: 6, role: 'Balanced mid-range', damage: 30, range: 110, fireRate: 8.2, magSize: 30, reloadTime: 1.75, spread: 0.024, recoil: 0.032, pellets: 1, automatic: true, isMelee: false, cost: 1850, ammoCost: 140, ammoPack: 60 },
  { id: 'sniper', name: 'Longbow .50', slot: 7, role: 'Scoped precision', damage: 110, range: 260, fireRate: 0.85, magSize: 5, reloadTime: 2.3, spread: 0.002, recoil: 0.095, pellets: 1, automatic: false, isMelee: false, cost: 2600, ammoCost: 180, ammoPack: 15, zoomFov: 20 },
  { id: 'grenade', name: 'Frag Grenade', slot: 8, role: 'Arcing blast', damage: 130, range: 36, fireRate: 1.1, magSize: 1, reloadTime: 0.8, spread: 0.01, recoil: 0.01, pellets: 1, automatic: false, isMelee: false, isProjectile: true, cost: 400, ammoCost: 220, ammoPack: 4 },
  { id: 'rocket', name: 'Titan Launcher', slot: 9, role: 'Anti-vehicle rocket', damage: 190, range: 160, fireRate: 0.5, magSize: 1, reloadTime: 2.4, spread: 0.008, recoil: 0.14, pellets: 1, automatic: false, isMelee: false, isProjectile: true, cost: 4200, ammoCost: 480, ammoPack: 3 },
];

export const WEAPONS_BY_ID: Record<WeaponId, WeaponSpec> = WEAPON_LIST.reduce(
  (acc, w) => ({ ...acc, [w.id]: w }),
  {} as Record<WeaponId, WeaponSpec>
);

export const VEHICLE_SPECS: Record<VehicleType, VehicleSpec> = {
  sports: { type: 'sports', name: 'Vipera GT', category: 'land', maxSpeed: 46, accel: 26, brake: 34, turnRate: 2.35, driftGrip: 0.72, mass: 1280, maxHealth: 100, width: 2.05, length: 4.55, height: 1.26, wheelBase: 2.65, wheelRadius: 0.36, defaultColor: 0xe63946, upgradeCost: 750 },
  sedan: { type: 'sedan', name: 'Solstice S4', category: 'land', maxSpeed: 33, accel: 17, brake: 26, turnRate: 2.05, driftGrip: 0.82, mass: 1520, maxHealth: 115, width: 1.92, length: 4.65, height: 1.44, wheelBase: 2.7, wheelRadius: 0.34, defaultColor: 0x3b82f6, upgradeCost: 500 },
  suv: { type: 'suv', name: 'Canyon XT', category: 'land', maxSpeed: 30, accel: 15, brake: 24, turnRate: 1.85, driftGrip: 0.86, mass: 2250, maxHealth: 155, width: 2.18, length: 4.95, height: 1.86, wheelBase: 2.95, wheelRadius: 0.44, defaultColor: 0x1e293b, upgradeCost: 650 },
  truck: { type: 'truck', name: 'Hauler 800', category: 'land', maxSpeed: 24, accel: 10.5, brake: 20, turnRate: 1.45, driftGrip: 0.9, mass: 4200, maxHealth: 220, width: 2.48, length: 6.4, height: 2.6, wheelBase: 4.1, wheelRadius: 0.52, defaultColor: 0xd97706, upgradeCost: 800 },
  motorbike: { type: 'motorbike', name: 'Razor R2', category: 'land', maxSpeed: 42, accel: 28, brake: 30, turnRate: 2.85, driftGrip: 0.78, mass: 240, maxHealth: 70, width: 0.85, length: 2.15, height: 1.15, wheelBase: 1.45, wheelRadius: 0.32, defaultColor: 0x06b6d4, upgradeCost: 550 },
  bicycle: { type: 'bicycle', name: 'Strider BMX', category: 'land', maxSpeed: 15, accel: 12, brake: 18, turnRate: 3.1, driftGrip: 0.92, mass: 22, maxHealth: 50, width: 0.62, length: 1.75, height: 1.05, wheelBase: 1.12, wheelRadius: 0.32, defaultColor: 0x22c55e, upgradeCost: 200 },
  boat: { type: 'boat', name: 'Marlin 26', category: 'sea', maxSpeed: 29, accel: 16, brake: 14, turnRate: 1.75, driftGrip: 0.65, mass: 1900, maxHealth: 160, width: 2.6, length: 6.8, height: 1.8, wheelBase: 4.0, wheelRadius: 0.2, defaultColor: 0xf8fafc, upgradeCost: 900 },
  helicopter: { type: 'helicopter', name: 'Kestrel H9', category: 'air', maxSpeed: 44, accel: 20, brake: 16, turnRate: 1.9, driftGrip: 0.9, mass: 2600, maxHealth: 185, width: 2.8, length: 8.6, height: 3.1, wheelBase: 3.2, wheelRadius: 0.2, defaultColor: 0x334155, upgradeCost: 1400 },
};

export const DISTRICT_NAMES: Record<DistrictId, string> = {
  downtown: 'Downtown Core',
  suburbs: 'Palm Suburbs',
  beach: 'Sunset Beach',
  docks: 'Harbor Docks',
  hills: 'Crest Hills',
  highway: 'Coastal Highway',
  ocean: 'Pacific Bay',
};

export const DEFAULT_KEYBINDS: Keybinds = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  jump: 'Space',
  interact: 'KeyF',
  cover: 'KeyC',
  camera: 'KeyV',
  weaponWheel: 'Tab',
  reload: 'KeyR',
  map: 'KeyM',
  phone: 'KeyP',
  pause: 'Escape',
  switchHero: 'KeyQ',
  ability: 'KeyE',
  nitro: 'KeyX',
  radio: 'KeyG',
  crouch: 'ControlLeft',
};

export const RADIO_STATIONS: { id: RadioStationId; name: string; genre: string }[] = [
  { id: 'coastline', name: 'Coastline FM', genre: 'Sunset Synthwave' },
  { id: 'harbor', name: 'Harbor Bass', genre: 'Lo-Fi Beats' },
  { id: 'midnight', name: 'Midnight Pulse', genre: 'Electro Drive' },
  { id: 'off', name: 'Radio Off', genre: 'Silence' },
];

export const PAINT_SWATCHES = [
  { name: 'Crimson', hex: 0xe63946 },
  { name: 'Sunset Amber', hex: 0xf59e0b },
  { name: 'Electric Cyan', hex: 0x06b6d4 },
  { name: 'Cobalt', hex: 0x2563eb },
  { name: 'Emerald', hex: 0x10b981 },
  { name: 'Obsidian', hex: 0x18181b },
  { name: 'Pearl White', hex: 0xf1f5f9 },
  { name: 'Graphite', hex: 0x475569 },
];

export function detectIsMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function formatKeyCode(code: string, isMac = detectIsMac()): string {
  if (!code) return '?';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'Space':
      return 'Space';
    case 'Escape':
      return 'Esc';
    case 'Tab':
      return 'Tab';
    case 'ControlLeft':
    case 'ControlRight':
      return isMac ? 'Ctrl' : 'Ctrl';
    case 'AltLeft':
    case 'AltRight':
      return isMac ? 'Option' : 'Alt';
    case 'MetaLeft':
    case 'MetaRight':
      return isMac ? 'Cmd' : 'Win';
    case 'Enter':
      return 'Enter';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      return code;
  }
}
