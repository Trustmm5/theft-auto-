import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import { SIDE_ACTIVITIES, STORY_MISSIONS, WORLD_POIS } from './missions';
import { buildCharacterRig, buildHeroRig, buildVehicleRig, type CharacterRig, type VehicleRig } from './models';
import { PhysicsWorld } from './physics';
import {
  addWantedHeat,
  angleDiff,
  calculateDamage,
  clamp,
  computeVehicleSpeedTarget,
  computeWeaponSpread,
  damp,
  formatTimeHours,
  getDistrictAt,
  getTrafficLightPhase,
  lerp,
  stepWantedState,
  terrainHeightAt,
  WATER_LEVEL,
  WORLD_HALF_SIZE,
  type WantedState,
} from './rules';
import { loadSaveData, persistSaveData } from './save';
import { createPostPipeline, createVolumetricConeMaterial, type PostPipeline } from './shaders';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import {
  DISTRICT_NAMES,
  HERO_SPECS,
  RADIO_STATIONS,
  VEHICLE_SPECS,
  WEAPON_LIST,
  WEAPONS_BY_ID,
  type CameraMode,
  type GameScreen,
  type GraphicsQuality,
  type HeroId,
  type HudEntityDot,
  type HudSnapshot,
  type Keybinds,
  type PlayerAnimState,
  type RadioStationId,
  type SaveData,
  type TimePreset,
  type VehicleType,
  type WeaponId,
  type WeatherMode,
} from './types';
import { buildOpenWorld, ROAD_XS, ROAD_ZS, type WorldHandles } from './world';

interface VehicleEntity {
  id: string;
  type: VehicleType;
  rig: VehicleRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  vy: number;
  steerAngle: number;
  health: number;
  maxHealth: number;
  nitro: number;
  drifting: boolean;
  isPolice: boolean;
  isTraffic: boolean;
  isPlayerOwned: boolean;
  laneAxis?: 'x' | 'z';
  laneDir?: 1 | -1;
  laneCoord?: number;
  damageTilt: number;
  smokeTimer: number;
  dead: boolean;
}

interface NpcEntity {
  id: string;
  kind: 'ped' | 'police' | 'gang' | 'target';
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  health: number;
  maxHealth: number;
  speed: number;
  patrolTarget: THREE.Vector3;
  state: 'patrol' | 'flee' | 'fight' | 'cover' | 'dead';
  fireCooldown: number;
  telegraphTimer: number;
  hitFlash: number;
  deathTimer: number;
  walkPhase: number;
}

interface ProjectileEntity {
  kind: 'grenade' | 'rocket';
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

interface TracerLine {
  line: THREE.Line;
  life: number;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class NeonCoastEngine {
  private mountEl: HTMLElement;
  private onHud: (snap: HudSnapshot) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private muzzleLight!: THREE.PointLight;
  private post: PostPipeline | null = null;
  private planarRT: THREE.WebGLRenderTarget | null = null;
  private planarCam = new THREE.PerspectiveCamera();
  private textures!: ProceduralTextureSet;
  private world!: WorldHandles;
  private physics = new PhysicsWorld();
  private audio = new SoundEngine();
  private isSoftwareGl = false;

  private frameId = 0;
  private disposed = false;
  private lastTs = 0;
  private hudTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsDisplay = 60;

  // Persistent save & state
  private save: SaveData;
  private screen: GameScreen = 'title';
  private timeHours = 17.6; // Golden hour showcase default
  private hitstopTimer = 0;
  private cameraShake = 0;
  private damageFlash = 0;
  private hitMarkerTimer = 0;
  private worldTime = 0;
  private titleTourAngle = 0;
  private lastRunReason: string | null = null;
  private kills = 0;
  private distanceTraveled = 0;

  // Toast
  private toastText: string | null = null;
  private toastKind: 'info' | 'reward' | 'alert' | 'mission' = 'info';
  private toastTimer = 0;
  private savedNotice: string | null = null;
  private savedNoticeTimer = 0;

  // Player state
  private heroRigs!: Record<HeroId, CharacterRig>;
  private activeRig!: CharacterRig;
  private playerX = -116;
  private playerY = 2.1;
  private playerZ = 18;
  private playerVx = 0;
  private playerVy = 0;
  private playerVz = 0;
  private playerHeading = Math.PI; // Facing -Z (north along coastal avenue)
  private playerGrounded = true;
  private playerHealth = 100;
  private playerArmour = 50;
  private playerStamina = 100;
  private playerWalkPhase = 0;
  private animState: PlayerAnimState = 'idle';
  private inCover = false;
  private isCrouching = false;
  private abilityTimer = 0;
  private abilityCooldownTimer = 0;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private ragdollTimer = 0;
  private vehicleEnterTimer = 0;
  private pendingEnterVehicle: VehicleEntity | null = null;

  // Camera
  private cameraMode: CameraMode = 'tps';
  private camYaw = 0; // Camera at +Z looking north (-Z) down coastal avenue & pier
  private camPitch = 0.2;
  private camPos = new THREE.Vector3(-115, 6.2, 26);
  private camLook = new THREE.Vector3(-116, 3.5, 0);
  private isScoped = false;

  // Weapons
  private ammoInMag: Record<WeaponId, number> = {} as Record<WeaponId, number>;
  private fireCooldown = 0;
  private reloadTimer = 0;
  private muzzleFlashTimer = 0;
  private muzzleSprite!: THREE.Sprite;
  private tracers: TracerLine[] = [];
  private projectiles: ProjectileEntity[] = [];

  // Vehicles & Entities
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private radioStation: RadioStationId = 'coastline';
  private npcs: NpcEntity[] = [];
  private policeHeli: { mesh: THREE.Group; rotor: THREE.Object3D; beam: THREE.Mesh; x: number; y: number; z: number; angle: number } | null = null;
  private wanted: WantedState = { stars: 0, heat: 0, cooldownTimer: 0, isSearching: false, searchRadius: 0 };
  private attackTokenCount = 0;

  // Missions & Activities
  private activeMissionId: string | null = null;
  private activeMissionObjective: string | null = null;
  private activeMissionTimer: number | null = null;
  private activeActivityId: 'race' | 'taxi' | 'delivery' | 'range' | null = null;
  private activityStep = 0;
  private activityTimer = 0;
  private activityScore = 0;
  private activityTarget: { x: number; z: number; label: string } | null = null;
  private customGps: { x: number; z: number; label: string } | null = null;
  private stuntCooldown = 0;
  private airTime = 0;
  private takeoffX = 0;
  private takeoffZ = 0;

  // Input
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseDown = false;
  private rightMouseDown = false;
  private pointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private gamepadConnected = false;

  // Pre-allocated scratch vectors (zero-GC in render loop)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _sunColor = new THREE.Color();
  private readonly _fogColor = new THREE.Color();

  private resizeObserver: ResizeObserver | null = null;
  public overlayOpenRef = { current: false };

  constructor(mountEl: HTMLElement, onHud: (snap: HudSnapshot) => void, autostart = false) {
    this.mountEl = mountEl;
    this.onHud = onHud;
    this.save = loadSaveData();
    this.playerHealth = this.save.health;
    this.playerArmour = this.save.armour;
    this.playerX = this.save.position.x;
    this.playerY = Math.max(terrainHeightAt(this.save.position.x, this.save.position.z) + 0.08, this.save.position.y);
    this.playerZ = this.save.position.z;

    for (const w of WEAPON_LIST) {
      this.ammoInMag[w.id] = w.magSize > 0 ? Math.min(w.magSize, this.save.weaponAmmo[w.id] ?? 0) : 0;
    }

    this.initScene();
    this.physics.init().catch(() => {});
    this.bindEvents();

    if (autostart) {
      this.startGame(false);
    } else {
      document.body.dataset.state = 'title';
      this.emitHud();
    }

    this.lastTs = performance.now();
    this.tick();
  }

  private initScene(): void {
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(320, this.mountEl.clientWidth || window.innerWidth);
    const height = Math.max(240, this.mountEl.clientHeight || window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.dataset.testid = 'game-canvas';
    this.mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x283044);
    scene.fog = new THREE.FogExp2(0x7c5a60, 0.0014);
    this.scene = scene;

    // Mandatory studio/outdoor PMREM environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(64, width / height, 0.25, 1100);
    camera.position.set(-148, 22, 62);
    this.camera = camera;

    // 3-point warm/cool outdoor rig (single shadow caster)
    this.sunLight = new THREE.DirectionalLight(0xffb574, 2.2);
    this.sunLight.position.set(-160, 80, -120);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 72;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 340;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x88b4e6, 0x3b3532, 0.85);
    scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    this.rimLight.position.set(120, 45, 110);
    scene.add(this.rimLight);

    this.muzzleLight = new THREE.PointLight(0xffb347, 0, 12);
    scene.add(this.muzzleLight);

    // Procedural PBR textures & open world
    this.textures = createProceduralTextures(renderer);
    this.world = buildOpenWorld(scene, this.textures, this.physics);

    // Muzzle flash sprite
    this.muzzleSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.textures.sparkTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.muzzleSprite.scale.set(0.95, 0.95, 0.95);
    this.muzzleSprite.visible = false;
    scene.add(this.muzzleSprite);

    // Playable hero rigs
    this.heroRigs = {
      maya: buildHeroRig('maya', this.textures.contactShadowTex),
      kai: buildHeroRig('kai', this.textures.contactShadowTex),
    };
    this.applyOutfitColors('maya');
    this.applyOutfitColors('kai');
    scene.add(this.heroRigs.maya.root, this.heroRigs.kai.root);
    this.activeRig = this.heroRigs[this.save.heroId];
    this.heroRigs.maya.root.visible = this.save.heroId === 'maya';
    this.heroRigs.kai.root.visible = this.save.heroId === 'kai';
    this.syncEquippedWeaponMesh();

    // Spawn vehicles across the world (all 8 archetypes immediately playable!)
    this.spawnInitialVehicles();

    // Spawn pedestrian crowd & ambient traffic
    this.spawnCrowdAndTraffic();

    // Build Police Helicopter (activates at 3+ stars)
    this.initPoliceHelicopter();

    // Post-processing pipeline & planar water mirror on capable GPUs
    if (!this.isSoftwareGl) {
      this.post = createPostPipeline(renderer, scene, camera);
      this.planarRT = new THREE.WebGLRenderTarget(512, 256);
    }

    this.applyTimeAndWeather(0);
    this.applyQualityPreset(this.save.settings.quality);

    if (!this.isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.mountEl);
  }

  private applyOutfitColors(heroId: HeroId): void {
    const spec = HERO_SPECS[heroId];
    const activeId = this.save.activeOutfit[heroId];
    const outfit = spec.outfits.find((o) => o.id === activeId) ?? spec.outfits[0];
    this.heroRigs[heroId].jacketMat.color.setHex(outfit.jacket);
    this.heroRigs[heroId].pantsMat.color.setHex(outfit.pants);
  }

  private spawnInitialVehicles(): void {
    // Player showcase fleet near spawn, beach, docks, downtown, hills
    const spawns: { id: string; type: VehicleType; x: number; z: number; heading: number; owned?: boolean }[] = [
      { id: 'veh_sports_spawn', type: 'sports', x: -112, z: 6, heading: Math.PI, owned: true },
      { id: 'veh_bike_spawn', type: 'motorbike', x: -123, z: 12, heading: Math.PI, owned: true },
      { id: 'veh_bicycle_beach', type: 'bicycle', x: -135, z: -4, heading: 0.4, owned: true },
      { id: 'veh_suv_downtown', type: 'suv', x: -56, z: 10, heading: Math.PI / 2, owned: true },
      { id: 'veh_sedan_mid', type: 'sedan', x: -10, z: -26, heading: 0, owned: true },
      { id: 'veh_truck_docks', type: 'truck', x: -64, z: 86, heading: -Math.PI / 2, owned: true },
      { id: 'veh_boat_harbor', type: 'boat', x: -146, z: 132, heading: -Math.PI / 2, owned: true },
      { id: 'veh_heli_pad', type: 'helicopter', x: -58, z: 108, heading: Math.PI, owned: true },
      { id: 'veh_sports_hills', type: 'sports', x: 138, z: -98, heading: -0.6, owned: true },
    ];

    for (const s of spawns) {
      this.createVehicle(s.id, s.type, s.x, s.z, s.heading, false, false, Boolean(s.owned));
    }
  }

  private createVehicle(
    id: string,
    type: VehicleType,
    x: number,
    z: number,
    heading: number,
    isPolice: boolean,
    isTraffic: boolean,
    isPlayerOwned: boolean
  ): VehicleEntity {
    const spec = VEHICLE_SPECS[type];
    const custom = this.save.vehicleCustoms[type];
    const color = isPlayerOwned ? custom.color : isPolice ? 0x111827 : spec.defaultColor;
    const rig = buildVehicleRig(type, color, this.textures.contactShadowTex, isPolice);
    const y = type === 'boat' ? WATER_LEVEL : terrainHeightAt(x, z) + 0.08;
    rig.root.position.set(x, y, z);
    rig.root.rotation.y = heading;
    this.scene.add(rig.root);

    const armorMult = isPlayerOwned ? 1 + custom.armorLevel * 0.25 : 1;
    const v: VehicleEntity = {
      id,
      type,
      rig,
      x,
      y,
      z,
      heading,
      speed: 0,
      vy: 0,
      steerAngle: 0,
      health: spec.maxHealth * armorMult,
      maxHealth: spec.maxHealth * armorMult,
      nitro: 1,
      drifting: false,
      isPolice,
      isTraffic,
      isPlayerOwned,
      damageTilt: 0,
      smokeTimer: 0,
      dead: false,
    };
    this.vehicles.push(v);
    return v;
  }

  private spawnCrowdAndTraffic(): void {
    // 1. Ambient traffic on road splines
    const trafficTypes: VehicleType[] = ['sedan', 'suv', 'sports', 'truck'];
    const trafficColors = [0x3b82f6, 0x64748b, 0x10b981, 0xf59e0b, 0xe2e8f0, 0xdc2626, 0x0ea5e9];
    for (let i = 0; i < 10; i++) {
      const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
      const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
      const laneCoord = axis === 'z' ? ROAD_XS[i % ROAD_XS.length] + (dir > 0 ? -3.2 : 3.2) : ROAD_ZS[i % ROAD_ZS.length] + (dir > 0 ? 3.2 : -3.2);
      const posAlong = -130 + i * 28;
      const x = axis === 'z' ? laneCoord : posAlong;
      const z = axis === 'z' ? posAlong : laneCoord;
      const heading = axis === 'z' ? (dir > 0 ? 0 : Math.PI) : dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      const vType = trafficTypes[i % trafficTypes.length];
      const veh = this.createVehicle(`traf_${i}`, vType, x, z, heading, false, true, false);
      veh.rig.paintMat.color.setHex(trafficColors[i % trafficColors.length]);
      veh.laneAxis = axis;
      veh.laneDir = dir;
      veh.laneCoord = laneCoord;
      veh.speed = 9 + (i % 4) * 2;
    }

    // 2. Pedestrian crowd along sidewalks & boardwalk
    const jackets = [0xf43f5e, 0x0ea5e9, 0xeab308, 0x10b981, 0xf97316, 0x8b5cf6, 0xf8fafc, 0x475569];
    const skins = [0xf1c27d, 0xd7a282, 0xa87556, 0x6f4e37];
    for (let i = 0; i < 18; i++) {
      const px = -126 + (i % 6) * 28 + Math.sin(i * 3.1) * 6;
      const pz = -90 + Math.floor(i / 6) * 56 + Math.cos(i * 2.2) * 8;
      const py = terrainHeightAt(px, pz);
      const rig = buildCharacterRig({
        jacketColor: jackets[i % jackets.length],
        pantsColor: 0x1e293b,
        skinColor: skins[i % skins.length],
        hairColor: 0x1c1917,
        shadowTex: this.textures.contactShadowTex,
      });
      rig.root.position.set(px, py, pz);
      this.scene.add(rig.root);
      this.npcs.push({
        id: `ped_${i}`,
        kind: 'ped',
        rig,
        x: px,
        y: py,
        z: pz,
        vx: 0,
        vz: 0,
        heading: Math.random() * Math.PI * 2,
        health: 50,
        maxHealth: 50,
        speed: 2.2 + (i % 3) * 0.4,
        patrolTarget: new THREE.Vector3(px + (Math.random() - 0.5) * 40, py, pz + (Math.random() - 0.5) * 40),
        state: 'patrol',
        fireCooldown: 0,
        telegraphTimer: 0,
        hitFlash: 0,
        deathTimer: 0,
        walkPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private initPoliceHelicopter(): void {
    const g = new THREE.Group();
    const rig = buildVehicleRig('helicopter', 0x0f172a, this.textures.contactShadowTex, true);
    g.add(rig.root);
    const beamGeo = new THREE.ConeGeometry(10, 44, 16, 1, true);
    beamGeo.translate(0, -22, 0);
    const beam = new THREE.Mesh(beamGeo, createVolumetricConeMaterial(0xe0f2fe, 0.22));
    beam.position.set(0, 1.0, 2.0);
    beam.rotation.x = 0.25;
    g.add(beam);
    g.visible = false;
    this.scene.add(g);
    this.policeHeli = { mesh: g, rotor: rig.mainRotor!, beam, x: 0, y: 46, z: 0, angle: 0 };
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('gamepadconnected', this.handleGamepadConnect);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnect);
    document.addEventListener('visibilitychange', this.handleVisibility);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private handleContextMenu = (e: MouseEvent) => e.preventDefault();

  private handleGamepadConnect = () => {
    this.gamepadConnected = true;
    this.showToast('Controller connected', 'info');
    this.emitHud();
  };

  private handleGamepadDisconnect = () => {
    this.gamepadConnected = false;
    this.emitHud();
  };

  private handleBlur = () => {
    this.keys.clear();
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.pointerDragging = false;
  };

  private handleVisibility = () => {
    if (document.hidden) {
      this.handleBlur();
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    const kb = this.save.settings.keybinds;
    if (this.screen === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        this.startGame(false);
      }
      return;
    }

    if (e.code === kb.weaponWheel || e.code === 'Tab') {
      e.preventDefault();
    }
    if (e.code === kb.jump && this.screen === 'playing') {
      e.preventDefault();
    }

    if (!this.keys.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.keys.add(e.code);

    // Quick number keys 1-0 for weapon slots
    if (this.screen === 'playing' && !this.activeVehicle) {
      const digitMap: Record<string, number> = {
        Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4,
        Digit6: 5, Digit7: 6, Digit8: 7, Digit9: 8, Digit0: 9,
      };
      if (e.code in digitMap) {
        const w = WEAPON_LIST[digitMap[e.code]];
        if (w && this.save.ownedWeapons.includes(w.id)) {
          this.selectWeapon(w.id);
        }
      }
    }

    if (e.code === kb.pause) {
      if (this.overlayOpenRef.current) return;
      if (this.screen === 'playing') this.pauseGame();
      else if (this.screen === 'paused') this.resumeGame();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    this.audio.unlock();
    if (e.button === 0) {
      this.mouseDown = true;
      if (!this.activeVehicle) {
        this.tryFireWeapon();
      }
      this.pointerDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      this.rightMouseDown = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      if (this.save.equippedWeapon === 'sniper' && !this.activeVehicle) {
        this.isScoped = true;
      }
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseDown = false;
      this.pointerDragging = false;
    } else if (e.button === 2) {
      this.rightMouseDown = false;
      this.isScoped = false;
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.screen !== 'playing') return;
    const sens = 0.0032 * this.save.settings.sensitivity;
    const ySign = this.save.settings.invertY ? -1 : 1;

    if (document.pointerLockElement === this.renderer.domElement) {
      this.camYaw -= e.movementX * sens;
      this.camPitch = clamp(this.camPitch + e.movementY * sens * ySign, -0.55, 1.05);
    } else if (this.rightMouseDown || this.pointerDragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camYaw -= dx * sens * 1.15;
      this.camPitch = clamp(this.camPitch + dy * sens * ySign, -0.45, 0.95);
    }
  };

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(320, this.mountEl.clientWidth || window.innerWidth);
    const h = Math.max(240, this.mountEl.clientHeight || window.innerHeight);
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h);
    this.post?.resize(w, h, pr);
  }

  // ==================== PUBLIC API FOR UI ====================

  public startGame(loadExisting = false): void {
    if (!loadExisting && document.activeElement instanceof HTMLElement) {
      this.audio.unlock();
      this.audio.playUiClick();
    }
    if (loadExisting) {
      this.save = loadSaveData();
      this.playerHealth = this.save.health;
      this.playerArmour = this.save.armour;
      this.playerX = this.save.position.x;
      this.playerY = Math.max(terrainHeightAt(this.save.position.x, this.save.position.z) + 0.08, this.save.position.y);
      this.playerZ = this.save.position.z;
    }
    this.screen = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.justPressed.clear();
    this.mouseDown = false;
    this.rightMouseDown = false;
    this.isScoped = false;
    this.lastRunReason = null;
    if (!this.activeMissionId) {
      this.startStoryMission(this.save.activeMissionIndex);
    }
    this.showToast('Welcome to Neon Coast', 'info');
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.screen !== 'playing') return;
    this.screen = 'paused';
    document.body.dataset.state = 'paused';
    document.exitPointerLock?.();
    this.keys.clear();
    this.mouseDown = false;
    this.isScoped = false;
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.screen !== 'paused') return;
    this.audio.unlock();
    this.audio.playUiClick();
    this.screen = 'playing';
    document.body.dataset.state = 'playing';
    this.keys.clear();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.screen = 'title';
    document.body.dataset.state = 'title';
    document.exitPointerLock?.();
    this.keys.clear();
    this.emitHud();
  }

  public restartAfterDefeat(): void {
    this.playerHealth = 100;
    this.playerArmour = 50;
    this.playerStamina = 100;
    this.ragdollTimer = 0;
    this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, isSearching: false, searchRadius: 0 };
    if (this.activeVehicle) this.exitVehicleImmediate();
    this.playerX = -116;
    this.playerZ = 18;
    this.playerY = terrainHeightAt(this.playerX, this.playerZ) + 0.1;
    this.playerVx = 0;
    this.playerVy = 0;
    this.playerVz = 0;
    this.screen = 'playing';
    document.body.dataset.state = 'playing';
    this.emitHud();
  }

  public switchHero(id: HeroId): void {
    if (this.save.heroId === id) return;
    this.save.heroId = id;
    this.heroRigs.maya.root.visible = id === 'maya';
    this.heroRigs.kai.root.visible = id === 'kai';
    this.activeRig = this.heroRigs[id];
    this.syncEquippedWeaponMesh();
    this.audio.playAbility();
    this.showToast(`Switched to ${HERO_SPECS[id].name}`, 'info');
    this.emitHud();
  }

  public selectWeapon(id: WeaponId): void {
    if (!this.save.ownedWeapons.includes(id)) return;
    this.save.equippedWeapon = id;
    this.reloadTimer = 0;
    this.isScoped = false;
    this.syncEquippedWeaponMesh();
    this.audio.playUiClick();
    this.emitHud();
  }

  private syncEquippedWeaponMesh(): void {
    const id = this.save.equippedWeapon;
    for (const h of ['maya', 'kai'] as HeroId[]) {
      const rig = this.heroRigs[h];
      for (const [wid, mesh] of Object.entries(rig.weaponMeshes)) {
        if (mesh) mesh.visible = wid === id && !this.activeVehicle;
      }
    }
  }

  public buyWeaponOrAmmo(id: WeaponId): void {
    const spec = WEAPONS_BY_ID[id];
    if (!this.save.ownedWeapons.includes(id)) {
      if (this.save.cash < spec.cost) {
        this.showToast('Not enough cash', 'alert');
        return;
      }
      this.save.cash -= spec.cost;
      this.save.ownedWeapons.push(id);
      this.save.weaponAmmo[id] = Math.max(this.save.weaponAmmo[id] || 0, spec.magSize * 2);
      this.ammoInMag[id] = spec.magSize;
      this.selectWeapon(id);
      this.audio.playCash();
      this.showToast(`Purchased ${spec.name}`, 'reward');
    } else if (!spec.isMelee) {
      if (this.save.cash < spec.ammoCost) {
        this.showToast('Not enough cash for ammo', 'alert');
        return;
      }
      this.save.cash -= spec.ammoCost;
      this.save.weaponAmmo[id] = (this.save.weaponAmmo[id] || 0) + spec.ammoPack;
      if (this.ammoInMag[id] === 0) {
        const load = Math.min(spec.magSize, this.save.weaponAmmo[id]);
        this.ammoInMag[id] = load;
      }
      this.audio.playCash();
      this.showToast(`+${spec.ammoPack} ${spec.name} ammo`, 'reward');
    }
    this.emitHud();
  }

  public buyArmour(): void {
    const cost = 250;
    if (this.save.cash < cost) {
      this.showToast('Need $250 for armour vest', 'alert');
      return;
    }
    this.save.cash -= cost;
    this.playerArmour = 100;
    this.audio.playCash();
    this.showToast('Armour refilled to 100%', 'reward');
    this.emitHud();
  }

  public buyOrEquipOutfit(heroId: HeroId, outfitId: string): void {
    const spec = HERO_SPECS[heroId];
    const outfit = spec.outfits.find((o) => o.id === outfitId);
    if (!outfit) return;
    if (!this.save.ownedOutfits[heroId].includes(outfitId)) {
      if (this.save.cash < outfit.cost) {
        this.showToast(`Need $${outfit.cost}`, 'alert');
        return;
      }
      this.save.cash -= outfit.cost;
      this.save.ownedOutfits[heroId].push(outfitId);
      this.audio.playCash();
      this.showToast(`Unlocked ${outfit.name}`, 'reward');
    }
    this.save.activeOutfit[heroId] = outfitId;
    this.applyOutfitColors(heroId);
    this.emitHud();
  }

  public customizeVehicle(type: VehicleType, action: 'paint' | 'engine' | 'armor' | 'nitro' | 'repair' | 'summon', colorHex?: number): void {
    const custom = this.save.vehicleCustoms[type];
    const spec = VEHICLE_SPECS[type];
    if (action === 'paint' && colorHex !== undefined) {
      if (this.save.cash < 120) {
        this.showToast('Need $120 for respray', 'alert');
        return;
      }
      this.save.cash -= 120;
      custom.color = colorHex;
      for (const v of this.vehicles) {
        if (v.isPlayerOwned && v.type === type) v.rig.paintMat.color.setHex(colorHex);
      }
      this.audio.playCash();
      this.showToast(`${spec.name} repainted`, 'reward');
    } else if (action === 'engine' || action === 'armor' || action === 'nitro') {
      const key = `${action}Level` as 'engineLevel' | 'armorLevel' | 'nitroLevel';
      if (custom[key] >= 3) {
        this.showToast('Already maxed', 'info');
        return;
      }
      const cost = spec.upgradeCost + custom[key] * 400;
      if (this.save.cash < cost) {
        this.showToast(`Need $${cost}`, 'alert');
        return;
      }
      this.save.cash -= cost;
      custom[key]++;
      this.audio.playCash();
      this.showToast(`${spec.name} ${action} Lv.${custom[key]}`, 'reward');
    } else if (action === 'repair') {
      if (this.save.cash < 150) {
        this.showToast('Need $150 for repair', 'alert');
        return;
      }
      this.save.cash -= 150;
      for (const v of this.vehicles) {
        if (v.isPlayerOwned && v.type === type) {
          v.health = v.maxHealth;
          v.damageTilt = 0;
          if (v.rig.hoodPanel) v.rig.hoodPanel.rotation.x = 0;
          if (v.rig.bumperPanel) v.rig.bumperPanel.position.y = v.rig.bumperPanel.position.y;
        }
      }
      this.audio.playCash();
      this.showToast(`${spec.name} repaired`, 'reward');
    } else if (action === 'summon') {
      // Spawn/deliver chosen vehicle right beside player
      const sx = this.playerX + Math.sin(this.playerHeading + Math.PI / 2) * 5;
      const sz = this.playerZ + Math.cos(this.playerHeading + Math.PI / 2) * 5;
      const existing = this.vehicles.find((v) => v.isPlayerOwned && v.type === type && !v.dead);
      if (existing && existing !== this.activeVehicle) {
        existing.x = sx;
        existing.z = sz;
        existing.y = type === 'boat' ? WATER_LEVEL : terrainHeightAt(sx, sz) + 0.1;
        existing.speed = 0;
        existing.health = existing.maxHealth;
        existing.rig.root.position.set(existing.x, existing.y, existing.z);
        this.showToast(`${spec.name} delivered nearby`, 'info');
      } else {
        this.createVehicle(`summon_${Date.now()}`, type, sx, sz, this.playerHeading, false, false, true);
        this.showToast(`${spec.name} delivered nearby`, 'info');
      }
    }
    this.emitHud();
  }

  public setHeistApproach(approach: 'stealth' | 'loud'): void {
    this.save.heistApproach = approach;
    this.showToast(`Heist plan: ${approach === 'stealth' ? 'Silent Infiltration' : 'Loud Breach'}`, 'info');
    this.emitHud();
  }

  public startStoryMission(index: number): void {
    const m = STORY_MISSIONS[clamp(index, 0, STORY_MISSIONS.length - 1)];
    if (!m) return;
    this.save.activeMissionIndex = m.index;
    this.activeMissionId = m.id;
    this.activeMissionObjective = m.briefing;
    this.activeMissionTimer = m.timeLimit ?? null;
    this.activeActivityId = null;
    this.clearMissionNpcs();

    if (m.wantedAtStart > 0) {
      const heat = m.wantedAtStart === 1 ? 80 : m.wantedAtStart === 2 ? 230 : m.wantedAtStart === 3 ? 430 : 650;
      this.wanted = addWantedHeat({ stars: 0, heat: 0, cooldownTimer: 0, isSearching: false, searchRadius: 0 }, heat);
    }

    // Spawn mission enemies if required
    if (m.enemyCount > 0) {
      const count = m.kind === 'heist_stage' && this.save.heistApproach === 'stealth' ? Math.max(2, m.enemyCount - 2) : m.enemyCount;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const ex = m.targetX + Math.cos(ang) * (m.targetRadius * 0.48);
        const ez = m.targetZ + Math.sin(ang) * (m.targetRadius * 0.48);
        this.spawnEnemyNpc(ex, ez, m.kind === 'stealth' || m.kind === 'heist_stage' ? 'gang' : 'gang');
      }
    }

    this.world.missionBeacon.visible = true;
    this.world.missionBeacon.position.set(m.targetX, terrainHeightAt(m.targetX, m.targetZ), m.targetZ);
    this.showToast(`Mission: ${m.title}`, 'mission');
    this.emitHud();
  }

  public startActivity(id: 'race' | 'taxi' | 'delivery' | 'range'): void {
    this.activeActivityId = id;
    this.activityStep = 0;
    this.activityScore = 0;
    if (id === 'race') {
      this.activityTimer = 75;
      this.activityTarget = { x: -118, z: -140, label: 'Checkpoint 1/3' };
      this.showToast('Street Race started! Reach Checkpoint 1', 'mission');
    } else if (id === 'taxi') {
      this.activityTimer = 55;
      this.activityTarget = { x: 50, z: -37, label: 'Passenger Drop-Off' };
      this.showToast('Taxi Fare active: drive to Midtown!', 'mission');
    } else if (id === 'delivery') {
      this.activityTimer = 50;
      this.activityTarget = { x: 132, z: 18, label: 'Suburb Delivery' };
      this.showToast('Express Delivery: reach Palm Suburbs!', 'mission');
    } else if (id === 'range') {
      this.activityTimer = 30;
      this.activityTarget = { x: -140, z: 48, label: 'Target Range' };
      for (let i = 0; i < 4; i++) {
        this.spawnEnemyNpc(-146 + (i - 1.5) * 4, 34 - i * 3, 'target');
      }
      this.showToast('Shooting Range: hit the targets in 30s!', 'mission');
    }
    this.emitHud();
  }

  public setCustomWaypoint(x: number, z: number, label = 'Custom Waypoint'): void {
    this.customGps = { x, z, label };
    this.audio.playUiClick();
    this.showToast(`GPS set to ${label}`, 'info');
    this.emitHud();
  }

  public clearWaypoint(): void {
    this.customGps = null;
    this.emitHud();
  }

  public teleportToSafehouse(idx: number): void {
    const safes = WORLD_POIS.filter((p) => p.kind === 'safehouse');
    const s = safes[idx] ?? safes[0];
    if (!s) return;
    if (this.activeVehicle) this.exitVehicleImmediate();
    this.playerX = s.x;
    this.playerZ = s.z;
    this.playerY = terrainHeightAt(s.x, s.z) + 0.1;
    this.playerHealth = 100;
    this.playerStamina = 100;
    this.wanted = { stars: 0, heat: 0, cooldownTimer: 0, isSearching: false, searchRadius: 0 };
    this.audio.playDoor();
    this.showToast(`Rested at ${s.label} · Wanted cleared`, 'reward');
    this.emitHud();
  }

  public setQualityPreset(quality: GraphicsQuality): void {
    this.save.settings.quality = quality;
    this.applyQualityPreset(quality);
    this.emitHud();
  }

  private applyQualityPreset(q: GraphicsQuality): void {
    const pr = this.isSoftwareGl ? 1 : q === 'high' ? Math.min(window.devicePixelRatio, 2) : q === 'medium' ? Math.min(window.devicePixelRatio, 1.5) : 1;
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'low';
    this.sunLight.castShadow = !this.isSoftwareGl && q !== 'low';
    if (this.post) {
      this.post.bloomPass.enabled = q !== 'low';
      this.post.bloomPass.strength = q === 'high' ? 0.5 : 0.34;
    }
    this.world.ocean.uniforms.uUsePlanar.value = !this.isSoftwareGl && q === 'high' ? 1.0 : 0.0;
  }

  public setTimePreset(preset: TimePreset): void {
    this.save.settings.timePreset = preset;
    if (preset === 'golden') this.timeHours = 17.6;
    else if (preset === 'day') this.timeHours = 12.5;
    else if (preset === 'dusk') this.timeHours = 19.2;
    else if (preset === 'night') this.timeHours = 22.8;
    this.applyTimeAndWeather(0);
    this.emitHud();
  }

  public toggleWeather(): void {
    this.save.settings.weather = this.save.settings.weather === 'clear' ? 'rain' : 'clear';
    this.showToast(this.save.settings.weather === 'rain' ? 'Coastal rain rolling in' : 'Skies clearing', 'info');
    this.emitHud();
  }

  public setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.audio.unlock();
    this.audio.setRadioStation(station);
    const label = RADIO_STATIONS.find((s) => s.id === station)?.name ?? station;
    this.showToast(`Radio: ${label}`, 'info');
    this.emitHud();
  }

  public cycleRadio(): void {
    const order: RadioStationId[] = ['coastline', 'harbor', 'midnight', 'off'];
    const idx = order.indexOf(this.radioStation);
    this.setRadioStation(order[(idx + 1) % order.length]);
  }

  public setVolumes(master: number, radio: number, muted: boolean): void {
    this.save.settings.masterVolume = master;
    this.save.settings.radioVolume = radio;
    this.save.settings.muted = muted;
    this.audio.unlock();
    this.audio.setVolumes(master, radio, muted);
    this.emitHud();
  }

  public setSensitivity(sensitivity: number, invertY: boolean): void {
    this.save.settings.sensitivity = sensitivity;
    this.save.settings.invertY = invertY;
    this.emitHud();
  }

  public rebindKey(action: keyof Keybinds, code: string): void {
    this.save.settings.keybinds[action] = code;
    this.showToast(`Bound ${action} to ${code}`, 'info');
    this.emitHud();
  }

  public saveGameNow(): void {
    this.save.health = this.playerHealth;
    this.save.armour = this.playerArmour;
    this.save.position = { x: this.playerX, y: this.playerY, z: this.playerZ };
    const ok = persistSaveData(this.save);
    this.savedNotice = ok ? 'Game saved' : 'Save failed';
    this.savedNoticeTimer = 2.5;
    this.showToast(ok ? 'Progress saved locally' : 'Could not save', ok ? 'reward' : 'alert');
    this.emitHud();
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'tps' ? 'fps' : 'tps';
    this.audio.playUiClick();
    this.showToast(this.cameraMode === 'fps' ? 'First-person camera' : 'Third-person camera', 'info');
    this.emitHud();
  }

  public triggerAbility(): void {
    if (this.abilityCooldownTimer > 0 || this.abilityTimer > 0) return;
    const spec = HERO_SPECS[this.save.heroId];
    this.abilityTimer = spec.abilityDuration;
    this.abilityCooldownTimer = spec.abilityCooldown;
    this.audio.playAbility();
    if (this.save.heroId === 'kai') {
      this.playerArmour = Math.min(100, this.playerArmour + 55);
      this.playerStamina = 100;
      // Shockwave knockback on nearby enemies
      for (const n of this.npcs) {
        if (n.state === 'dead') continue;
        const d = Math.hypot(n.x - this.playerX, n.z - this.playerZ);
        if (d < 11) {
          this.damageNpc(n, 35, (n.x - this.playerX) / Math.max(0.5, d), (n.z - this.playerZ) / Math.max(0.5, d));
        }
      }
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        this.world.spawnParticle(this.playerX, this.playerY + 1, this.playerZ, Math.cos(a) * 14, 3, Math.sin(a) * 14, 0x22d3ee, 0.55, 0.45, 2);
      }
      this.cameraShake = Math.max(this.cameraShake, 0.5);
    }
    this.showToast(`${spec.abilityName} active`, 'info');
    this.emitHud();
  }

  private showToast(text: string, kind: 'info' | 'reward' | 'alert' | 'mission' = 'info'): void {
    this.toastText = text;
    this.toastKind = kind;
    this.toastTimer = 3.2;
  }

  private clearMissionNpcs(): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].kind === 'gang' || this.npcs[i].kind === 'target') {
        this.scene.remove(this.npcs[i].rig.root);
        this.npcs.splice(i, 1);
      }
    }
  }

  private spawnEnemyNpc(x: number, z: number, kind: 'gang' | 'police' | 'target'): void {
    const py = terrainHeightAt(x, z);
    const rig = buildCharacterRig({
      jacketColor: kind === 'police' ? 0x1e3a8a : kind === 'target' ? 0xf59e0b : 0x991b1b,
      pantsColor: 0x0f172a,
      skinColor: kind === 'target' ? 0xfef3c7 : 0xc69070,
      hairColor: 0x111827,
      shadowTex: this.textures.contactShadowTex,
      isPolice: kind === 'police',
      isGang: kind === 'gang',
      withWeapons: kind !== 'target',
    });
    rig.root.position.set(x, py, z);
    this.scene.add(rig.root);
    this.npcs.push({
      id: `${kind}_${Date.now()}_${Math.random()}`,
      kind,
      rig,
      x,
      y: py,
      z,
      vx: 0,
      vz: 0,
      heading: 0,
      health: kind === 'target' ? 20 : kind === 'police' ? 70 : 65,
      maxHealth: kind === 'target' ? 20 : kind === 'police' ? 70 : 65,
      speed: kind === 'target' ? 0 : kind === 'police' ? 5.2 : 4.2,
      patrolTarget: new THREE.Vector3(x, py, z),
      state: kind === 'target' ? 'patrol' : 'fight',
      fireCooldown: 0.9 + Math.random() * 0.8,
      telegraphTimer: 0,
      hitFlash: 0,
      deathTimer: 0,
      walkPhase: 0,
    });
  }

  // ==================== MAIN SIMULATION LOOP ====================

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTs) / 1000;
    this.lastTs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.6) {
      this.fpsDisplay = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    this.worldTime += dt;
    this.world.timeUniform.value = this.worldTime;

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastText = null;
    }
    if (this.savedNoticeTimer > 0) {
      this.savedNoticeTimer -= dt;
      if (this.savedNoticeTimer <= 0) this.savedNotice = null;
    }
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer -= dt;
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 2.5);

    this.applyTimeAndWeather(dt);

    if (this.screen === 'title') {
      // Unobstructed golden-hour waterfront camera tour over Sunset Beach & Pier looking toward skyline
      this.titleTourAngle += dt * 0.1;
      const cx = -196 + Math.sin(this.titleTourAngle) * 26;
      const cz = 54 + Math.cos(this.titleTourAngle * 0.8) * 32;
      this.camera.position.set(cx, 20 + Math.sin(this.titleTourAngle * 0.9) * 3.5, cz);
      this.camera.lookAt(-76, 16, -24);
      this.updateTraffic(dt);
      this.updateTrafficLights();
      this.world.updateParticles(dt);
      this.world.updateChunksAndRain(this.camera.position.x, this.camera.position.y, this.camera.position.z, dt, this.save.settings.weather === 'rain');
      this.activeRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.activeRig.root.rotation.y = this.playerHeading;
    } else if (this.screen === 'playing') {
      this.pollGamepad(dt);

      const timeScale = this.abilityTimer > 0 && this.save.heroId === 'maya' ? 0.45 : 1.0;
      if (this.abilityTimer > 0) this.abilityTimer = Math.max(0, this.abilityTimer - dt);
      if (this.abilityCooldownTimer > 0) this.abilityCooldownTimer = Math.max(0, this.abilityCooldownTimer - dt);

      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        const simDt = dt * timeScale;
        this.physics.step(simDt);
        this.updateGlobalHotkeys();
        if (this.activeVehicle) {
          this.updateVehicleControl(simDt);
        } else {
          this.updatePlayerOnFoot(simDt);
        }
        this.updateWeaponsAndProjectiles(simDt);
        this.updateTraffic(simDt);
        this.updateTrafficLights();
        this.updateNpcs(simDt);
        this.updatePoliceSystem(simDt);
        this.updateMissionsAndActivities(simDt);
        this.world.updateParticles(simDt);
      }

      this.updateCamera(dt);
      this.world.updateChunksAndRain(this.camera.position.x, this.camera.position.y, this.camera.position.z, dt, this.save.settings.weather === 'rain');

      const vCat = this.activeVehicle ? VEHICLE_SPECS[this.activeVehicle.type].category : 'land';
      const vSpdRatio = this.activeVehicle ? Math.min(1, Math.abs(this.activeVehicle.speed) / VEHICLE_SPECS[this.activeVehicle.type].maxSpeed) : 0;
      this.audio.updateLoops(
        dt,
        Boolean(this.activeVehicle),
        vCat,
        vSpdRatio,
        Boolean(this.activeVehicle && this.keys.has(this.save.settings.keybinds.nitro)),
        this.wanted.stars,
        this.save.settings.weather === 'rain',
        false
      );
    } else {
      this.audio.updateLoops(dt, false, 'land', 0, false, 0, false, true);
    }

    this.justPressed.clear();
    this.renderFrame();

    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private renderFrame(): void {
    // Planar water reflection pass (High quality on real GPUs)
    if (this.planarRT && !this.isSoftwareGl && this.save.settings.quality === 'high') {
      const oceanMesh = this.world.ocean.mesh;
      oceanMesh.visible = false;
      this.planarCam.copy(this.camera);
      this.planarCam.position.y = -this.camera.position.y;
      this.planarCam.lookAt(
        this.camLook.x,
        -this.camLook.y,
        this.camLook.z
      );
      this.renderer.setRenderTarget(this.planarRT);
      this.renderer.render(this.scene, this.planarCam);
      this.renderer.setRenderTarget(null);
      oceanMesh.visible = true;
      this.world.ocean.uniforms.uReflectionTex.value = this.planarRT.texture;
    }

    if (this.post && !this.isSoftwareGl && this.save.settings.quality !== 'low') {
      const speedBlur = this.activeVehicle ? Math.max(0, (Math.abs(this.activeVehicle.speed) - 22) / 30) : 0;
      this.post.gradePass.uniforms.uMotionBlur.value = clamp(speedBlur, 0, 1);
      this.post.gradePass.uniforms.uTime.value = this.worldTime;
      this.post.gradePass.uniforms.uDamageFlash.value = this.damageFlash;
      this.post.gradePass.uniforms.uFocusActive.value = this.abilityTimer > 0 ? 1 : 0;
      this.post.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private applyTimeAndWeather(dt: number): void {
    if (this.save.settings.timePreset === 'cycle' && this.screen === 'playing') {
      this.timeHours = (this.timeHours + dt * 0.08) % 24;
    }
    const h = this.timeHours;
    const isDay = h >= 7 && h <= 17;
    const isGolden = (h > 16 && h < 19.2) || (h > 5.4 && h < 7.8);
    const isNight = h >= 19.5 || h < 5.3;

    const sunAngle = ((h - 6) / 12) * Math.PI;
    const sunElev = Math.sin(sunAngle);
    const sx = -Math.cos(sunAngle) * 180;
    const sy = Math.max(22, sunElev * 160);
    const sz = -105;

    this.sunLight.position.set(this.playerX + sx, sy, this.playerZ + sz);
    this.sunLight.target.position.set(this.playerX, 0, this.playerZ);
    this.sunLight.target.updateMatrixWorld();

    this.world.sunDirUniform.value.set(sx, sy, sz).normalize();
    this.world.sky.uniforms.uSunDir.value.copy(this.world.sunDirUniform.value);
    this.world.sky.uniforms.uTime.value = this.worldTime;

    const dayFactor = isDay ? 1 : isNight ? 0.02 : 0.4;
    const sunsetFactor = isGolden ? 0.92 : isDay ? 0.08 : 0.1;
    const isRain = this.save.settings.weather === 'rain';
    this.world.wetnessUniform.value = damp(this.world.wetnessUniform.value, isRain ? 1.0 : 0.08, 1.5, dt || 0.016);

    this.world.sky.uniforms.uDayFactor.value = dayFactor;
    this.world.sky.uniforms.uSunsetFactor.value = sunsetFactor;
    this.world.sky.uniforms.uRainFactor.value = this.world.wetnessUniform.value * 0.8;

    // Color & intensity tuning
    if (isNight) {
      this._sunColor.setHex(0x6b8cff);
      this._fogColor.setHex(0x111a2e);
      this.sunLight.intensity = 0.65;
      this.hemiLight.intensity = 0.45;
    } else if (isGolden) {
      this._sunColor.setHex(0xffab66);
      this._fogColor.setHex(isRain ? 0x3b4454 : 0x7c5c64);
      this.sunLight.intensity = isRain ? 1.1 : 2.15;
      this.hemiLight.intensity = 0.82;
    } else {
      this._sunColor.setHex(0xfff5e0);
      this._fogColor.setHex(isRain ? 0x4b5868 : 0x8bb6d9);
      this.sunLight.intensity = isRain ? 1.25 : 2.3;
      this.hemiLight.intensity = 0.95;
    }

    this.sunLight.color.copy(this._sunColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this._fogColor);
      this.scene.fog.density = isRain ? 0.0028 : 0.00145;
    }
    this.world.ocean.uniforms.uTime.value = this.worldTime;
    this.world.ocean.uniforms.uSunDir.value.copy(this.world.sunDirUniform.value);
    this.world.ocean.uniforms.uSunColor.value.copy(this._sunColor);
    this.world.ocean.uniforms.uSkyColor.value.copy(this._fogColor);
    this.world.ocean.uniforms.uFogColor.value.copy(this._fogColor);
    this.world.ocean.uniforms.uFogDensity.value = isRain ? 0.0028 : 0.00145;

    // Streetlamps & volumetric cones illuminate at dusk/night/rain
    const lightsOn = isNight || isGolden || isRain;
    for (const c of this.world.streetLampCones) {
      c.visible = lightsOn;
    }
    for (const m of this.world.neonMats) {
      m.emissiveIntensity = isNight ? 2.4 : isGolden ? 1.85 : 0.9;
    }
  }

  private pollGamepad(dt: number): void {
    const pads = navigator.getGamepads?.();
    if (!pads) return;
    const pad = pads.find((p) => p && p.connected);
    if (!pad) return;
    this.gamepadConnected = true;
    const dead = 0.16;
    const lx = Math.abs(pad.axes[0]) > dead ? pad.axes[0] : 0;
    const ly = Math.abs(pad.axes[1]) > dead ? pad.axes[1] : 0;
    const rx = Math.abs(pad.axes[2]) > dead ? pad.axes[2] : 0;
    const ry = Math.abs(pad.axes[3]) > dead ? pad.axes[3] : 0;
    this.camYaw -= rx * 2.4 * dt;
    this.camPitch = clamp(this.camPitch + ry * 1.4 * dt, -0.45, 0.95);
    const kb = this.save.settings.keybinds;
    this.keys.delete(kb.forward);
    this.keys.delete(kb.backward);
    this.keys.delete(kb.left);
    this.keys.delete(kb.right);
    if (ly < -0.3) this.keys.add(kb.forward);
    else if (ly > 0.3) this.keys.add(kb.backward);
    if (lx < -0.3) this.keys.add(kb.left);
    else if (lx > 0.3) this.keys.add(kb.right);
    if (pad.buttons[0]?.pressed) this.justPressed.add(kb.jump);
    if (pad.buttons[2]?.pressed) this.justPressed.add(kb.interact);
    if (pad.buttons[7]?.pressed && !this.activeVehicle) this.tryFireWeapon();
  }

  private updateGlobalHotkeys(): void {
    const kb = this.save.settings.keybinds;
    if (this.justPressed.has(kb.camera)) this.toggleCameraMode();
    if (this.justPressed.has(kb.switchHero)) this.switchHero(this.save.heroId === 'maya' ? 'kai' : 'maya');
    if (this.justPressed.has(kb.ability)) this.triggerAbility();
    if (this.justPressed.has(kb.radio) && this.activeVehicle) this.cycleRadio();
    if (this.justPressed.has(kb.interact)) {
      if (this.activeVehicle) {
        this.exitVehicleImmediate();
      } else {
        const nearest = this.findNearestVehicle(6.2);
        if (nearest) {
          this.pendingEnterVehicle = nearest;
          this.vehicleEnterTimer = 0.32;
          this.animState = 'enter_vehicle';
          this.audio.playDoor();
        }
      }
    }
  }

  private findNearestVehicle(maxDist: number): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (v.dead) continue;
      const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private enterVehicle(v: VehicleEntity): void {
    this.activeVehicle = v;
    v.isTraffic = false;
    this.activeRig.root.visible = false;
    this.isScoped = false;
    this.inCover = false;
    this.animState = 'drive';
    if (v.isPolice) {
      this.wanted = addWantedHeat(this.wanted, 210);
      this.showToast('Stolen patrol vehicle! Wanted level up', 'alert');
    } else {
      this.showToast(`Driving ${VEHICLE_SPECS[v.type].name}`, 'info');
    }
    this.audio.setRadioStation(this.radioStation);
    this.emitHud();
  }

  private exitVehicleImmediate(): void {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    this.activeVehicle = null;
    const sideAngle = v.heading - Math.PI / 2;
    this.playerX = v.x + Math.sin(sideAngle) * (VEHICLE_SPECS[v.type].width * 0.9 + 1.1);
    this.playerZ = v.z + Math.cos(sideAngle) * (VEHICLE_SPECS[v.type].width * 0.9 + 1.1);
    this.playerY = Math.max(terrainHeightAt(this.playerX, this.playerZ) + 0.08, WATER_LEVEL + 0.1);
    this.activeRig.root.visible = true;
    this.syncEquippedWeaponMesh();
    this.animState = 'exit_vehicle';
    this.audio.playDoor();
    this.emitHud();
  }

  private updatePlayerOnFoot(dt: number): void {
    if (this.pendingEnterVehicle) {
      this.vehicleEnterTimer -= dt;
      const v = this.pendingEnterVehicle;
      this.playerX = damp(this.playerX, v.x, 9, dt);
      this.playerZ = damp(this.playerZ, v.z, 9, dt);
      this.activeRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.animateCharacter(this.activeRig, dt, 4);
      if (this.vehicleEnterTimer <= 0) {
        this.pendingEnterVehicle = null;
        this.enterVehicle(v);
      }
      return;
    }

    if (this.ragdollTimer > 0) {
      this.ragdollTimer -= dt;
      this.animState = 'ragdoll';
      this.activeRig.bodyPivot.rotation.x = lerp(this.activeRig.bodyPivot.rotation.x, -Math.PI / 2.2, dt * 8);
      return;
    } else {
      this.activeRig.bodyPivot.rotation.x = damp(this.activeRig.bodyPivot.rotation.x, 0, 10, dt);
    }

    const kb = this.save.settings.keybinds;
    let mx = 0;
    let mz = 0;
    if (this.keys.has(kb.forward) || this.keys.has('ArrowUp')) mz += 1;
    if (this.keys.has(kb.backward) || this.keys.has('ArrowDown')) mz -= 1;
    if (this.keys.has(kb.left) || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has(kb.right) || this.keys.has('ArrowRight')) mx += 1;

    if (this.justPressed.has(kb.crouch)) this.isCrouching = !this.isCrouching;
    if (this.justPressed.has(kb.cover)) {
      const check = this.physics.resolveHorizontal(this.playerX, this.playerY, this.playerZ, 1.4, 1.6);
      this.inCover = check.hit ? !this.inCover : false;
      if (this.inCover) this.showToast('In cover', 'info');
    }

    const isMoving = mx !== 0 || mz !== 0;
    const wantSprint = (this.keys.has(kb.sprint) || this.keys.has('ShiftRight')) && isMoving && this.playerStamina > 4 && !this.isCrouching;
    if (wantSprint) this.playerStamina = Math.max(0, this.playerStamina - 22 * dt);
    else this.playerStamina = Math.min(100, this.playerStamina + 16 * dt);

    const groundY = terrainHeightAt(this.playerX, this.playerZ);
    const inWater = groundY < WATER_LEVEL - 0.65 && this.playerY <= WATER_LEVEL + 0.35;

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let dirX = fwdX * mz + rightX * mx;
    let dirZ = fwdZ * mz + rightZ * mx;
    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen > 0.001) {
      dirX /= dirLen;
      dirZ /= dirLen;
    }

    const moveSpeed = inWater ? 4.4 : this.isCrouching || this.inCover ? 3.5 : wantSprint ? 10.6 : isMoving ? 6.4 : 0;
    this.playerVx = damp(this.playerVx, dirX * moveSpeed, 14, dt);
    this.playerVz = damp(this.playerVz, dirZ * moveSpeed, 14, dt);

    // Coyote time & jump buffer
    if (this.playerGrounded) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.justPressed.has(kb.jump)) this.jumpBufferTimer = 0.12;
    else this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.jumpBufferTimer > 0 && (this.coyoteTimer > 0 || inWater)) {
      this.playerVy = inWater ? 5.2 : 9.4;
      this.playerGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.inCover = false;
      this.isCrouching = false;
    }

    if (inWater) {
      this.playerVy = damp(this.playerVy, 0, 5, dt);
      this.playerY = damp(this.playerY, WATER_LEVEL - 0.55, 5, dt);
    } else {
      this.playerVy -= 24.5 * dt;
      this.playerY += this.playerVy * dt;
    }

    const nextX = clamp(this.playerX + this.playerVx * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
    const nextZ = clamp(this.playerZ + this.playerVz * dt, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
    const col = this.physics.resolveHorizontal(nextX, this.playerY, nextZ, 0.52, 1.75);
    const prevX = this.playerX;
    const prevZ = this.playerZ;
    this.playerX = col.x;
    this.playerZ = col.z;
    this.distanceTraveled += Math.hypot(this.playerX - prevX, this.playerZ - prevZ);

    const floorNow = Math.max(terrainHeightAt(this.playerX, this.playerZ), inWater ? WATER_LEVEL - 0.55 : -20);
    if (this.playerY <= floorNow) {
      this.playerY = floorNow;
      this.playerVy = 0;
      this.playerGrounded = true;
    } else {
      this.playerGrounded = false;
    }

    const horizSpeed = Math.hypot(this.playerVx, this.playerVz);
    if (this.rightMouseDown || this.cameraMode === 'fps') {
      this.playerHeading = this.camYaw + Math.PI;
    } else if (horizSpeed > 0.35) {
      const targetH = Math.atan2(this.playerVx, this.playerVz);
      this.playerHeading += angleDiff(this.playerHeading, targetH) * Math.min(1, dt * 11);
    }

    // State machine
    if (this.reloadTimer > 0) this.animState = 'reload';
    else if (inWater) this.animState = 'swim';
    else if (!this.playerGrounded) this.animState = 'jump';
    else if (this.inCover) this.animState = 'cover';
    else if (this.isCrouching) this.animState = 'crouch';
    else if (this.rightMouseDown) this.animState = 'aim';
    else if (wantSprint) this.animState = 'sprint';
    else if (horizSpeed > 3.6) this.animState = 'run';
    else if (horizSpeed > 0.4) this.animState = 'walk';
    else this.animState = 'idle';

    this.activeRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.activeRig.root.rotation.y = this.playerHeading;
    this.animateCharacter(this.activeRig, dt, horizSpeed);

    // Rain splash / wet footstep particles
    if (horizSpeed > 3 && this.save.settings.weather === 'rain' && Math.random() < 0.25) {
      this.world.spawnParticle(this.playerX, this.playerY + 0.1, this.playerZ, (Math.random() - 0.5) * 2, 1.8, (Math.random() - 0.5) * 2, 0xcbe8ff, 0.18, 0.32, 9);
    }
  }

  private animateCharacter(rig: CharacterRig, dt: number, speed: number): void {
    rig.bodyPivot.position.y = this.isCrouching || this.inCover ? -0.36 : 0;
    if (speed > 0.3 && this.playerGrounded) {
      const freq = this.animState === 'sprint' ? 14 : 9;
      rig.root.userData.phase = (rig.root.userData.phase || 0) + dt * freq;
      const swing = Math.sin(rig.root.userData.phase) * Math.min(0.85, speed * 0.11);
      rig.leftLeg.rotation.x = swing;
      rig.rightLeg.rotation.x = -swing;
      rig.leftArm.rotation.x = -swing * 0.7;
      rig.rightArm.rotation.x = this.rightMouseDown ? -Math.PI / 2 : swing * 0.65;
      rig.bodyPivot.position.y += Math.abs(Math.cos(rig.root.userData.phase)) * 0.06;
    } else if (this.animState === 'swim') {
      rig.root.userData.phase = (rig.root.userData.phase || 0) + dt * 7;
      const s = Math.sin(rig.root.userData.phase) * 0.7;
      rig.leftArm.rotation.x = -Math.PI / 2 + s;
      rig.rightArm.rotation.x = -Math.PI / 2 - s;
      rig.leftLeg.rotation.x = -s * 0.5;
      rig.rightLeg.rotation.x = s * 0.5;
    } else {
      rig.leftLeg.rotation.x = damp(rig.leftLeg.rotation.x, 0, 10, dt);
      rig.rightLeg.rotation.x = damp(rig.rightLeg.rotation.x, 0, 10, dt);
      rig.leftArm.rotation.x = damp(rig.leftArm.rotation.x, 0, 10, dt);
      rig.rightArm.rotation.x = damp(rig.rightArm.rotation.x, this.rightMouseDown ? -Math.PI / 2 : 0, 10, dt);
    }
  }

  private updateVehicleControl(dt: number): void {
    const v = this.activeVehicle!;
    const spec = VEHICLE_SPECS[v.type];
    const custom = this.save.vehicleCustoms[v.type];
    const kb = this.save.settings.keybinds;

    const throttle = (this.keys.has(kb.forward) || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has(kb.backward) || this.keys.has('ArrowDown') ? 1 : 0);
    const steer = (this.keys.has(kb.left) || this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has(kb.right) || this.keys.has('ArrowRight') ? 1 : 0);
    const handbrake = this.keys.has(kb.jump);
    const wantNitro = this.keys.has(kb.nitro) && v.nitro > 0.05 && throttle > 0 && spec.category !== 'air';

    if (wantNitro) {
      v.nitro = Math.max(0, v.nitro - (0.34 - custom.nitroLevel * 0.04) * dt);
    } else {
      v.nitro = Math.min(1, v.nitro + 0.1 * dt);
    }
    for (const f of v.rig.nitroFlames) {
      f.visible = wantNitro;
      if (wantNitro) f.scale.set(1, 0.8 + Math.random() * 0.5, 1);
    }

    const maxSpd = computeVehicleSpeedTarget(spec, custom.engineLevel, wantNitro);
    const accel = spec.accel * (1 + custom.engineLevel * 0.12) * (wantNitro ? 1.55 : 1);

    if (throttle > 0) v.speed += accel * dt;
    else if (throttle < 0) v.speed -= (v.speed > 1 ? spec.brake : accel * 0.65) * dt;
    else v.speed = damp(v.speed, 0, spec.category === 'sea' ? 1.4 : 2.1, dt);

    if (handbrake && spec.category === 'land') {
      v.speed = damp(v.speed, 0, 3.8, dt);
      v.drifting = Math.abs(v.speed) > 9 && Math.abs(steer) > 0;
    } else {
      v.drifting = false;
    }
    v.speed = clamp(v.speed, -maxSpd * 0.42, maxSpd);

    v.steerAngle = damp(v.steerAngle, steer * 0.46, 10, dt);
    for (const fp of v.rig.frontPivots) fp.rotation.y = v.steerAngle;

    const turnMult = spec.category === 'air' ? 1 : Math.min(1, Math.abs(v.speed) / 6.5) * (v.speed >= -0.1 ? 1 : -1);
    v.heading += steer * spec.turnRate * (v.drifting ? 1.45 : 1) * turnMult * dt;

    if (spec.category === 'air') {
      // Helicopter flight physics
      const lift = (this.keys.has(kb.jump) ? 1 : 0) - (this.keys.has(kb.crouch) ? 1 : 0);
      v.vy = damp(v.vy, lift * 12, 4, dt);
      const minY = terrainHeightAt(v.x, v.z) + 0.1;
      v.y = clamp(v.y + v.vy * dt, minY, 130);
      if (v.rig.mainRotor) v.rig.mainRotor.rotation.y += dt * 28;
      if (v.rig.tailRotor) v.rig.tailRotor.rotation.x += dt * 36;
      v.rig.bodyGroup.rotation.x = damp(v.rig.bodyGroup.rotation.x, throttle * 0.18, 5, dt);
      v.rig.bodyGroup.rotation.z = damp(v.rig.bodyGroup.rotation.z, steer * 0.22, 5, dt);
    }

    const dx = Math.sin(v.heading) * v.speed * dt;
    const dz = Math.cos(v.heading) * v.speed * dt;
    const nx = clamp(v.x + dx, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);
    const nz = clamp(v.z + dz, -WORLD_HALF_SIZE, WORLD_HALF_SIZE);

    if (spec.category === 'land') {
      const col = this.physics.resolveHorizontal(nx, v.y, nz, spec.width * 0.62, spec.height);
      if (col.hit && Math.abs(v.speed) > 7) {
        const impact = Math.abs(v.speed) / 38;
        this.audio.playCrash(impact);
        this.cameraShake = Math.max(this.cameraShake, impact * 0.65);
        v.health = Math.max(0, v.health - impact * 18);
        v.damageTilt = Math.min(0.28, v.damageTilt + impact * 0.08);
        if (v.rig.hoodPanel) v.rig.hoodPanel.rotation.x = -v.damageTilt;
        v.speed *= -0.32;
        for (let i = 0; i < 6; i++) {
          this.world.spawnParticle(col.x, v.y + 0.8, col.z, (Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 6, 0xffaa33, 0.22, 0.4, 12);
        }
      }
      v.x = col.x;
      v.z = col.z;

      const groundY = terrainHeightAt(v.x, v.z);
      // Stunt ramp detection
      if (this.stuntCooldown > 0) this.stuntCooldown -= dt;
      for (const r of this.world.stuntRamps) {
        if (Math.abs(v.x - r.x) < r.width * 0.7 && Math.abs(v.z - r.z) < r.length * 0.6 && Math.abs(v.speed) > 15 && v.vy < 4 && this.stuntCooldown <= 0) {
          v.vy = 11 + Math.abs(v.speed) * 0.22;
          this.takeoffX = v.x;
          this.takeoffZ = v.z;
          this.stuntCooldown = 2.0;
          this.showToast('AIRBORNE! Stunt jump!', 'reward');
        }
      }

      if (v.y > groundY + 0.25 || v.vy > 0) {
        this.airTime += dt;
        v.vy -= 21 * dt;
        v.y += v.vy * dt;
        if (v.y <= groundY + 0.08) {
          v.y = groundY + 0.08;
          if (this.airTime > 0.75) {
            const dist = Math.round(Math.hypot(v.x - this.takeoffX, v.z - this.takeoffZ));
            if (dist > 12) {
              const bonus = Math.min(1200, dist * 12);
              this.save.cash += bonus;
              this.save.bestStuntJump = Math.max(this.save.bestStuntJump, dist);
              this.audio.playCash();
              this.showToast(`Stunt Jump ${dist}m · +$${bonus}`, 'reward');
            }
          }
          this.airTime = 0;
          v.vy = 0;
        }
      } else {
        v.y = groundY + 0.08;
      }

      // Spin wheels + subtle suspension pitch/roll
      for (const w of v.rig.wheels) w.rotation.x += (v.speed / spec.wheelRadius) * dt;
      v.rig.bodyGroup.rotation.z = damp(v.rig.bodyGroup.rotation.z, -steer * Math.min(1, Math.abs(v.speed) / 24) * 0.09, 8, dt);
      v.rig.bodyGroup.rotation.x = damp(v.rig.bodyGroup.rotation.x, -throttle * 0.035, 7, dt);

      // Mud / water spray / tire drift smoke particles
      if ((v.drifting || (this.save.settings.weather === 'rain' && Math.abs(v.speed) > 10)) && Math.random() < 0.6) {
        const isWet = this.save.settings.weather === 'rain';
        const isSand = this.xIsBeach(v.x);
        const colHex = isWet ? 0xdbeafe : isSand ? 0xd6be8a : 0xe2e8f0;
        this.world.spawnParticle(v.x, v.y + 0.25, v.z, (Math.random() - 0.5) * 3, 1.4, (Math.random() - 0.5) * 3, colHex, 0.45, 0.45, 4);
      }
    } else if (spec.category === 'sea') {
      const gh = terrainHeightAt(nx, nz);
      if (gh < WATER_LEVEL - 0.3) {
        v.x = nx;
        v.z = nz;
      } else {
        v.speed *= 0.5;
      }
      v.y = WATER_LEVEL + Math.sin(this.worldTime * 2.2) * 0.14;
      v.rig.bodyGroup.rotation.x = damp(v.rig.bodyGroup.rotation.x, -Math.min(1, Math.abs(v.speed) / 20) * 0.08, 4, dt);
      if (Math.abs(v.speed) > 4 && Math.random() < 0.5) {
        this.world.spawnParticle(v.x - Math.sin(v.heading) * 3.2, WATER_LEVEL + 0.2, v.z - Math.cos(v.heading) * 3.2, (Math.random() - 0.5) * 3, 1.8, (Math.random() - 0.5) * 3, 0xe0f2fe, 0.65, 0.5, 5);
      }
    } else {
      v.x = nx;
      v.z = nz;
    }

    // Smoke / Fire when heavily damaged
    if (v.health < v.maxHealth * 0.45) {
      v.smokeTimer += dt;
      if (v.smokeTimer > 0.08) {
        v.smokeTimer = 0;
        const isFire = v.health < v.maxHealth * 0.2;
        this.world.spawnParticle(
          v.x + Math.sin(v.heading) * 1.4,
          v.y + 1.2,
          v.z + Math.cos(v.heading) * 1.4,
          (Math.random() - 0.5) * 1.5,
          3.2,
          (Math.random() - 0.5) * 1.5,
          isFire ? 0xff6b2b : 0x3f4752,
          isFire ? 0.6 : 0.85,
          0.7,
          -1.5
        );
      }
    }

    v.rig.root.position.set(v.x, v.y, v.z);
    v.rig.root.rotation.y = v.heading;
    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerHeading = v.heading;
    this.distanceTraveled += Math.abs(v.speed) * dt;

    // Gentle camera auto-align behind moving vehicle when not dragging mouse
    if (!this.rightMouseDown && !this.pointerDragging && Math.abs(v.speed) > 1.5) {
      const targetYaw = v.heading + Math.PI;
      this.camYaw += angleDiff(this.camYaw, targetYaw) * Math.min(1, dt * 3.8);
    }

    // Vehicle ran over hostile NPC
    if (Math.abs(v.speed) > 6 && spec.category === 'land') {
      for (const n of this.npcs) {
        if (n.state === 'dead') continue;
        if (Math.hypot(n.x - v.x, n.z - v.z) < spec.width * 0.85) {
          this.damageNpc(n, 90, Math.sin(v.heading), Math.cos(v.heading));
        }
      }
    }
  }

  private xIsBeach(x: number): boolean {
    return x < -126;
  }

  private tryFireWeapon(): void {
    if (this.activeVehicle || this.reloadTimer > 0 || this.fireCooldown > 0) return;
    const wid = this.save.equippedWeapon;
    const spec = WEAPONS_BY_ID[wid];

    if (!spec.isMelee && this.ammoInMag[wid] <= 0) {
      this.startReload();
      return;
    }

    this.fireCooldown = 1 / spec.fireRate;
    this.audio.playWeapon(wid);
    this.animState = spec.isMelee ? 'melee' : 'shoot';

    if (spec.isMelee) {
      // Melee cone hit check
      const fx = Math.sin(this.playerHeading);
      const fz = Math.cos(this.playerHeading);
      for (const n of this.npcs) {
        if (n.state === 'dead') continue;
        const dx = n.x - this.playerX;
        const dz = n.z - this.playerZ;
        const d = Math.hypot(dx, dz);
        if (d <= spec.range + 0.6) {
          const dot = (dx * fx + dz * fz) / Math.max(0.01, d);
          if (dot > 0.25) {
            this.damageNpc(n, spec.damage, fx, fz);
            this.hitstopTimer = 0.04;
            this.cameraShake = Math.max(this.cameraShake, 0.22);
          }
        }
      }
      return;
    }

    // Deduct ammo
    this.ammoInMag[wid] = Math.max(0, this.ammoInMag[wid] - 1);
    this.save.weaponAmmo[wid] = Math.max(0, (this.save.weaponAmmo[wid] || 0) - 1);

    // Muzzle flash
    this.muzzleFlashTimer = 0.06;
    const muzzleWorld = this._v1;
    this.activeRig.muzzlePoint.getWorldPosition(muzzleWorld);
    this.muzzleLight.position.copy(muzzleWorld);
    this.muzzleLight.intensity = 6;
    this.muzzleSprite.position.copy(muzzleWorld);
    this.muzzleSprite.visible = true;

    this.cameraShake = Math.max(this.cameraShake, spec.recoil * 2.2);
    this.camPitch = clamp(this.camPitch - spec.recoil * 0.25, -0.5, 0.95);

    // Aim ray from camera forward
    const aimDir = this._v2.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    if (spec.isProjectile) {
      const mesh = new THREE.Mesh(
        wid === 'grenade' ? new THREE.SphereGeometry(0.16, 8, 8) : new THREE.CylinderGeometry(0.08, 0.08, 0.45, 8),
        new THREE.MeshStandardMaterial({ color: wid === 'grenade' ? 0x3f6212 : 0xef4444, emissive: wid === 'rocket' ? 0xff6b2b : 0x000000 })
      );
      if (wid === 'rocket') mesh.rotation.x = Math.PI / 2;
      mesh.position.copy(muzzleWorld);
      this.scene.add(mesh);
      const speed = wid === 'rocket' ? 42 : 21;
      this.projectiles.push({
        kind: wid as 'grenade' | 'rocket',
        mesh,
        x: muzzleWorld.x,
        y: muzzleWorld.y,
        z: muzzleWorld.z,
        vx: aimDir.x * speed,
        vy: aimDir.y * speed + (wid === 'grenade' ? 6.5 : 0),
        vz: aimDir.z * speed,
        life: wid === 'grenade' ? 1.8 : 3.5,
      });
      if (this.ammoInMag[wid] <= 0) this.startReload();
      return;
    }

    const spread = computeWeaponSpread(spec, Math.hypot(this.playerVx, this.playerVz) > 0.5, this.rightMouseDown);
    const ox = this.camera.position.x;
    const oy = this.camera.position.y;
    const oz = this.camera.position.z;

    for (let p = 0; p < spec.pellets; p++) {
      const dx = aimDir.x + (Math.random() - 0.5) * spread;
      const dy = aimDir.y + (Math.random() - 0.5) * spread;
      const dz = aimDir.z + (Math.random() - 0.5) * spread;
      const len = Math.hypot(dx, dy, dz);
      const ndx = dx / len;
      const ndy = dy / len;
      const ndz = dz / len;

      let bestDist = this.physics.raycastBoxes(ox, oy, oz, ndx, ndy, ndz, spec.range);
      let hitNpc: NpcEntity | null = null;

      for (const n of this.npcs) {
        if (n.state === 'dead') continue;
        const tx = n.x - ox;
        const ty = n.y + 1.1 - oy;
        const tz = n.z - oz;
        const proj = tx * ndx + ty * ndy + tz * ndz;
        if (proj < 0 || proj > bestDist) continue;
        const px = ox + ndx * proj - n.x;
        const py = oy + ndy * proj - (n.y + 1.1);
        const pz = oz + ndz * proj - n.z;
        const dSq = px * px + py * py + pz * pz;
        if (dSq < 0.72 * 0.72) {
          bestDist = proj;
          hitNpc = n;
        }
      }

      const endX = ox + ndx * bestDist;
      const endY = oy + ndy * bestDist;
      const endZ = oz + ndz * bestDist;
      this.spawnTracer(muzzleWorld.x, muzzleWorld.y, muzzleWorld.z, endX, endY, endZ);

      if (hitNpc) {
        this.damageNpc(hitNpc, spec.damage, ndx, ndz);
      } else if (bestDist < spec.range) {
        this.world.spawnDecal(endX, endY, endZ, -ndx, -ndy, -ndz);
        this.world.spawnParticle(endX, endY, endZ, -ndx * 3, 2, -ndz * 3, 0xffd166, 0.14, 0.22, 10);
      }
    }

    // Firing near pedestrians triggers flee + slight wanted heat
    if (Math.random() < 0.35) {
      this.scareNearbyPeds(this.playerX, this.playerZ, 28);
    }
    if (this.ammoInMag[wid] <= 0 && (this.save.weaponAmmo[wid] || 0) > 0) {
      this.startReload();
    }
  }

  private startReload(): void {
    const wid = this.save.equippedWeapon;
    const spec = WEAPONS_BY_ID[wid];
    if (spec.isMelee || this.reloadTimer > 0) return;
    if ((this.save.weaponAmmo[wid] || 0) <= 0) {
      this.showToast('Out of ammo! Visit Ironworks Armory or Phone Shop', 'alert');
      return;
    }
    this.reloadTimer = spec.reloadTime;
    this.audio.playUiClick();
  }

  private spawnTracer(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(x0, y0, z0),
      new THREE.Vector3(x1, y1, z1),
    ]);
    const mat = new THREE.LineBasicMaterial({ color: 0xffdf7e, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.07 });
  }

  private updateWeaponsAndProjectiles(dt: number): void {
    const kb = this.save.settings.keybinds;
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        this.muzzleSprite.visible = false;
      }
    }
    if (this.justPressed.has(kb.reload)) this.startReload();
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const wid = this.save.equippedWeapon;
        const spec = WEAPONS_BY_ID[wid];
        this.ammoInMag[wid] = Math.min(spec.magSize, this.save.weaponAmmo[wid] || 0);
        this.emitHud();
      }
    }
    if (this.mouseDown && WEAPONS_BY_ID[this.save.equippedWeapon].automatic && !this.activeVehicle) {
      this.tryFireWeapon();
    }

    // Tracers fade
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      this.tracers[i].life -= dt;
      if (this.tracers[i].life <= 0) {
        this.scene.remove(this.tracers[i].line);
        this.tracers[i].line.geometry.dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Projectiles (Grenades & Rockets)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.kind === 'grenade') p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'rocket') {
        this.world.spawnParticle(p.x, p.y, p.z, 0, 0.5, 0, 0xcbd5e1, 0.35, 0.35, -1);
      }
      const floor = terrainHeightAt(p.x, p.z);
      const hitFloor = p.y <= floor + 0.15;
      const explode = p.life <= 0 || (p.kind === 'rocket' && hitFloor);
      if (p.kind === 'grenade' && hitFloor) {
        p.y = floor + 0.15;
        p.vy *= -0.4;
        p.vx *= 0.65;
        p.vz *= 0.65;
      }
      p.mesh.position.set(p.x, p.y, p.z);
      if (explode) {
        this.triggerExplosion(p.x, p.y, p.z, p.kind === 'rocket' ? 12 : 9.5, p.kind === 'rocket' ? 190 : 135);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private triggerExplosion(x: number, y: number, z: number, radius: number, damage: number): void {
    this.audio.playExplosion();
    this.cameraShake = Math.max(this.cameraShake, 0.9);
    this.hitstopTimer = 0.055;
    for (let i = 0; i < 24; i++) {
      this.world.spawnParticle(
        x, y + 0.6, z,
        (Math.random() - 0.5) * 16,
        4 + Math.random() * 12,
        (Math.random() - 0.5) * 16,
        i % 2 === 0 ? 0xff7b29 : 0xffe066,
        0.95 + Math.random() * 0.8,
        0.75 + Math.random() * 0.4,
        8
      );
    }
    for (const n of this.npcs) {
      if (n.state === 'dead') continue;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < radius) {
        this.damageNpc(n, damage * (1 - d / radius), (n.x - x) / Math.max(0.5, d), (n.z - z) / Math.max(0.5, d));
      }
    }
    this.wanted = addWantedHeat(this.wanted, 120);
  }

  private damageNpc(n: NpcEntity, amount: number, kx: number, kz: number): void {
    n.health -= amount;
    n.hitFlash = 0.1;
    this.hitMarkerTimer = 0.18;
    n.x += kx * 0.4;
    n.z += kz * 0.4;
    this.world.spawnParticle(n.x, n.y + 1.2, n.z, kx * 4, 2.5, kz * 4, n.kind === 'target' ? 0xf59e0b : 0xff3b5c, 0.25, 0.35, 10);

    if (n.kind === 'ped') {
      n.state = 'flee';
      this.wanted = addWantedHeat(this.wanted, 55);
    }
    if (n.health <= 0 && n.state !== 'dead') {
      n.state = 'dead';
      n.deathTimer = 3.0;
      this.kills++;
      if (n.kind === 'target') {
        this.activityScore++;
        this.audio.playCash();
      } else if (n.kind === 'gang') {
        this.save.cash += 120;
        this.audio.playCash();
        this.showToast('Enemy down · +$120', 'reward');
      } else if (n.kind === 'police') {
        this.wanted = addWantedHeat(this.wanted, 180);
      }
    }
  }

  private scareNearbyPeds(x: number, z: number, radius: number): void {
    for (const n of this.npcs) {
      if (n.kind === 'ped' && n.state === 'patrol' && Math.hypot(n.x - x, n.z - z) < radius) {
        n.state = 'flee';
      }
    }
  }

  private updateTrafficLights(): void {
    const phase = getTrafficLightPhase(this.worldTime);
    const nsG = phase === 'ns_green' ? 1.8 : 0.1;
    const nsR = phase === 'ew_green' || phase === 'ew_yellow' ? 1.8 : 0.1;
    const ewG = phase === 'ew_green' ? 1.8 : 0.1;
    const ewR = phase === 'ns_green' || phase === 'ns_yellow' ? 1.8 : 0.1;
    for (const tl of this.world.trafficLights) {
      tl.nsGreen.emissiveIntensity = nsG;
      tl.nsRed.emissiveIntensity = nsR;
      tl.ewGreen.emissiveIntensity = ewG;
      tl.ewRed.emissiveIntensity = ewR;
    }
  }

  private updateTraffic(dt: number): void {
    const phase = getTrafficLightPhase(this.worldTime);
    for (const v of this.vehicles) {
      if (!v.isTraffic || v === this.activeVehicle || v.dead) continue;
      const spec = VEHICLE_SPECS[v.type];
      let targetSpd = 11.5;

      // Traffic light stopping at downtown intersections
      for (const tl of this.world.trafficLights) {
        const dx = tl.x - v.x;
        const dz = tl.z - v.z;
        if (Math.hypot(dx, dz) < 16) {
          if (v.laneAxis === 'z' && phase.startsWith('ew')) targetSpd = 0;
          if (v.laneAxis === 'x' && phase.startsWith('ns')) targetSpd = 0;
        }
      }
      // Simple forward collision avoidance against player
      const dPlayer = Math.hypot(this.playerX - v.x, this.playerZ - v.z);
      if (dPlayer < 10) targetSpd = 0;

      v.speed = damp(v.speed, targetSpd, 4, dt);
      v.x += Math.sin(v.heading) * v.speed * dt;
      v.z += Math.cos(v.heading) * v.speed * dt;
      if (v.z > 195) v.z = -195;
      if (v.z < -195) v.z = 195;
      if (v.x > 205) v.x = -112;
      if (v.x < -112) v.x = 205;
      v.y = terrainHeightAt(v.x, v.z) + 0.08;
      v.rig.root.position.set(v.x, v.y, v.z);
      for (const w of v.rig.wheels) w.rotation.x += (v.speed / spec.wheelRadius) * dt;
    }
  }

  private updateNpcs(dt: number): void {
    this.attackTokenCount = 0;
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.hitFlash > 0) {
        n.hitFlash -= dt;
        const isFlashing = n.hitFlash > 0;
        for (const m of n.rig.hitFlashMeshes) {
          (m.material as THREE.MeshStandardMaterial).emissive?.setHex(isFlashing ? 0xffffff : 0x000000);
          (m.material as THREE.MeshStandardMaterial).emissiveIntensity = isFlashing ? 0.85 : 0;
        }
      }

      if (n.state === 'dead') {
        n.deathTimer -= dt;
        n.rig.bodyPivot.rotation.x = lerp(n.rig.bodyPivot.rotation.x, Math.PI / 2, dt * 8);
        if (n.deathTimer <= 0 && n.kind !== 'ped') {
          this.scene.remove(n.rig.root);
          this.npcs.splice(i, 1);
        }
        continue;
      }

      if (n.kind === 'target') {
        n.rig.root.rotation.y += dt * 1.4;
        continue;
      }

      const dxP = this.playerX - n.x;
      const dzP = this.playerZ - n.z;
      const dP = Math.hypot(dxP, dzP);

      if (n.kind === 'ped') {
        if (n.state === 'flee') {
          const fleeX = n.x - (dxP / Math.max(0.5, dP)) * 6.5 * dt;
          const fleeZ = n.z - (dzP / Math.max(0.5, dP)) * 6.5 * dt;
          const col = this.physics.resolveHorizontal(fleeX, n.y, fleeZ, 0.45, 1.7);
          n.x = col.x;
          n.z = col.z;
          n.heading = Math.atan2(-dxP, -dzP);
          if (dP > 55) n.state = 'patrol';
        } else {
          const tx = n.patrolTarget.x - n.x;
          const tz = n.patrolTarget.z - n.z;
          const td = Math.hypot(tx, tz);
          if (td < 2) {
            n.patrolTarget.set(n.x + (Math.random() - 0.5) * 34, n.y, n.z + (Math.random() - 0.5) * 34);
          } else {
            const col = this.physics.resolveHorizontal(n.x + (tx / td) * n.speed * dt, n.y, n.z + (tz / td) * n.speed * dt, 0.45, 1.7);
            n.x = col.x;
            n.z = col.z;
            n.heading = Math.atan2(tx, tz);
          }
        }
        n.walkPhase += dt * (n.state === 'flee' ? 12 : 6);
        const s = Math.sin(n.walkPhase) * 0.5;
        n.rig.leftLeg.rotation.x = s;
        n.rig.rightLeg.rotation.x = -s;
      } else {
        // Combat AI (gang & police) with cover distance & attack token pool
        n.heading = Math.atan2(dxP, dzP);
        if (dP > 14) {
          const col = this.physics.resolveHorizontal(n.x + (dxP / dP) * n.speed * dt, n.y, n.z + (dzP / dP) * n.speed * dt, 0.5, 1.75);
          n.x = col.x;
          n.z = col.z;
          n.walkPhase += dt * 9;
          const s = Math.sin(n.walkPhase) * 0.55;
          n.rig.leftLeg.rotation.x = s;
          n.rig.rightLeg.rotation.x = -s;
        }
        n.fireCooldown -= dt;
        if (dP < 42 && n.fireCooldown <= 0 && this.attackTokenCount < 3) {
          this.attackTokenCount++;
          n.fireCooldown = 1.6 + Math.random() * 1.1;
          const los = this.physics.hasLineOfSight(n.x, n.y + 1.4, n.z, this.playerX, this.playerY + 1.2, this.playerZ);
          if (los) {
            this.spawnTracer(n.x, n.y + 1.35, n.z, this.playerX, this.playerY + 1.15, this.playerZ);
            if (Math.random() < (this.inCover ? 0.25 : 0.6)) {
              const dmg = n.kind === 'police' ? 7 : 9;
              this.applyPlayerDamage(dmg);
            }
          }
        }
      }

      n.y = terrainHeightAt(n.x, n.z);
      n.rig.root.position.set(n.x, n.y, n.z);
      n.rig.root.rotation.y = n.heading;
    }
  }

  private applyPlayerDamage(amount: number): void {
    const res = calculateDamage(amount, this.playerHealth, this.playerArmour);
    this.playerHealth = res.health;
    this.playerArmour = res.armour;
    this.damageFlash = 0.85;
    this.cameraShake = Math.max(this.cameraShake, 0.28);
    if (res.killed) {
      this.screen = 'gameover';
      this.lastRunReason = 'Downed in Neon Coast';
      document.body.dataset.state = 'gameover';
      document.exitPointerLock?.();
      this.emitHud();
    }
  }

  private updatePoliceSystem(dt: number): void {
    // Check if any police unit has LOS to player
    let hasLos = false;
    let policeCount = 0;
    for (const n of this.npcs) {
      if (n.kind === 'police' && n.state !== 'dead') {
        policeCount++;
        if (Math.hypot(n.x - this.playerX, n.z - this.playerZ) < 62) {
          hasLos = true;
        }
      }
    }
    this.wanted = stepWantedState(this.wanted, dt, hasLos && this.wanted.stars > 0);

    // Spawn pursuing officers based on star level
    const desired = Math.min(5, this.wanted.stars);
    if (policeCount < desired && Math.random() < dt * 0.6) {
      const a = Math.random() * Math.PI * 2;
      this.spawnEnemyNpc(this.playerX + Math.cos(a) * 42, this.playerZ + Math.sin(a) * 42, 'police');
    }

    // Flash police vehicle lightbars
    const flashRed = Math.floor(this.worldTime * 8) % 2 === 0;
    for (const v of this.vehicles) {
      if (v.isPolice && v.rig.lightBarRed && v.rig.lightBarBlue) {
        (v.rig.lightBarRed.material as THREE.MeshStandardMaterial).emissiveIntensity = flashRed ? 2.5 : 0.2;
        (v.rig.lightBarBlue.material as THREE.MeshStandardMaterial).emissiveIntensity = flashRed ? 0.2 : 2.5;
      }
    }

    // Police Helicopter orbits at 3+ stars
    if (this.policeHeli) {
      const active = this.wanted.stars >= 3;
      this.policeHeli.mesh.visible = active;
      if (active) {
        this.policeHeli.angle += dt * 0.55;
        this.policeHeli.x = this.playerX + Math.cos(this.policeHeli.angle) * 26;
        this.policeHeli.z = this.playerZ + Math.sin(this.policeHeli.angle) * 26;
        this.policeHeli.y = 38;
        this.policeHeli.mesh.position.set(this.policeHeli.x, this.policeHeli.y, this.policeHeli.z);
        this.policeHeli.mesh.lookAt(this.playerX, this.playerY, this.playerZ);
        this.policeHeli.rotor.rotation.y += dt * 30;
      }
    }
  }

  private updateMissionsAndActivities(dt: number): void {
    // Active side activity logic
    if (this.activeActivityId && this.activityTarget) {
      this.activityTimer -= dt;
      if (this.activityTimer <= 0) {
        if (this.activeActivityId === 'range' && this.activityScore > 0) {
          const payout = this.activityScore * 160;
          this.save.cash += payout;
          this.save.rangeBest = Math.max(this.save.rangeBest, this.activityScore);
          this.audio.playMissionComplete();
          this.showToast(`Range Complete: ${this.activityScore} hits · +$${payout}`, 'reward');
        } else {
          this.showToast('Activity time expired', 'alert');
        }
        this.activeActivityId = null;
        this.activityTarget = null;
        this.emitHud();
        return;
      }
      const d = Math.hypot(this.playerX - this.activityTarget.x, this.playerZ - this.activityTarget.z);
      if (this.activeActivityId !== 'range' && d < 12) {
        if (this.activeActivityId === 'race') {
          this.activityStep++;
          if (this.activityStep === 1) {
            this.activityTarget = { x: 162, z: -120, label: 'Checkpoint 2/3' };
            this.showToast('Checkpoint 1 cleared! Head east', 'mission');
          } else if (this.activityStep === 2) {
            this.activityTarget = { x: 50, z: 120, label: 'Finish Line' };
            this.showToast('Final lap! Race south to finish', 'mission');
          } else {
            this.save.cash += 950;
            this.save.racesWon++;
            this.audio.playMissionComplete();
            this.showToast('Street Race Won! +$950', 'reward');
            this.activeActivityId = null;
            this.activityTarget = null;
          }
        } else {
          const reward = this.activeActivityId === 'taxi' ? 500 : 700;
          this.save.cash += reward;
          if (this.activeActivityId === 'taxi') this.save.taxiFaresDone++;
          else this.save.deliveriesDone++;
          this.audio.playMissionComplete();
          this.showToast(`Activity complete! +$${reward}`, 'reward');
          this.activeActivityId = null;
          this.activityTarget = null;
        }
        this.emitHud();
      }
      this.world.missionBeacon.visible = Boolean(this.activityTarget);
      if (this.activityTarget) {
        this.world.missionBeacon.position.set(this.activityTarget.x, terrainHeightAt(this.activityTarget.x, this.activityTarget.z), this.activityTarget.z);
      }
      return;
    }

    // Active story mission progression
    const m = STORY_MISSIONS.find((x) => x.id === this.activeMissionId);
    if (!m) {
      this.world.missionBeacon.visible = false;
      this.world.gpsLine.visible = false;
      return;
    }

    if (this.activeMissionTimer !== null) {
      this.activeMissionTimer -= dt;
      if (this.activeMissionTimer <= 0) {
        this.showToast('Mission timer ran out — retry from Phone', 'alert');
        this.activeMissionTimer = m.timeLimit ?? 60;
      }
    }

    const aliveEnemies = this.npcs.filter((n) => n.kind === 'gang' && n.state !== 'dead').length;
    const dTarget = Math.hypot(this.playerX - m.targetX, this.playerZ - m.targetZ);

    const needsClear = m.kind === 'shootout';
    const done = needsClear ? aliveEnemies === 0 : dTarget < m.targetRadius && (m.enemyCount === 0 || aliveEnemies === 0 || m.kind !== 'heist_stage');

    if (done) {
      this.save.cash += m.reward;
      if (!this.save.completedMissions.includes(m.id)) {
        this.save.completedMissions.push(m.id);
      }
      this.audio.playMissionComplete();
      this.showToast(`Mission Passed: ${m.title} · +$${m.reward}`, 'reward');
      if (m.index < STORY_MISSIONS.length - 1) {
        this.startStoryMission(m.index + 1);
      } else {
        this.screen = 'victory';
        this.lastRunReason = 'Neon Coast Heist Completed';
        document.body.dataset.state = 'gameover';
        this.activeMissionId = null;
      }
      persistSaveData(this.save);
      this.emitHud();
    }

    // Update 3D GPS line
    const target = this.getActiveGpsTarget();
    if (target) {
      const posArr = this.world.gpsLine.geometry.attributes.position.array as Float32Array;
      posArr[0] = this.playerX;
      posArr[1] = this.playerY + 0.6;
      posArr[2] = this.playerZ;
      posArr[3] = target.x;
      posArr[4] = terrainHeightAt(target.x, target.z) + 1.2;
      posArr[5] = target.z;
      this.world.gpsLine.geometry.attributes.position.needsUpdate = true;
      this.world.gpsLine.visible = true;
    } else {
      this.world.gpsLine.visible = false;
    }
  }

  private updateCamera(dt: number): void {
    const targetFov = this.isScoped ? 20 : this.activeVehicle ? 64 + Math.min(14, Math.abs(this.activeVehicle.speed) * 0.28) : 64;
    this.camera.fov = damp(this.camera.fov, targetFov, 10, dt);
    this.camera.updateProjectionMatrix();

    const shakeAmt = this.cameraShake * this.cameraShake * 0.55;
    const sx = (Math.random() - 0.5) * shakeAmt;
    const sy = (Math.random() - 0.5) * shakeAmt;

    if (this.cameraMode === 'fps' && !this.activeVehicle) {
      this.camera.position.set(this.playerX + sx, this.playerY + 1.62 + sy, this.playerZ);
      this._v1.set(
        this.playerX - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 10,
        this.playerY + 1.62 - Math.sin(this.camPitch) * 10,
        this.playerZ - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 10
      );
      this.camera.lookAt(this._v1);
      return;
    }

    const pivotY = this.activeVehicle ? this.playerY + (this.activeVehicle.type === 'helicopter' ? 3.2 : 2.1) : this.playerY + 1.55;
    const desiredDist = this.activeVehicle ? (this.activeVehicle.type === 'truck' || this.activeVehicle.type === 'helicopter' ? 12.5 : 8.8) : this.rightMouseDown ? 3.1 : 5.4;
    const shoulderOffset = this.activeVehicle ? 0 : 0.72;

    const dirX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const dirY = Math.sin(this.camPitch);
    const dirZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);

    const anchorX = this.playerX + Math.cos(this.camYaw) * shoulderOffset;
    const anchorZ = this.playerZ - Math.sin(this.camYaw) * shoulderOffset;

    // Spring-arm raycast pull-in to avoid clipping walls
    const hitDist = this.physics.raycastBoxes(anchorX, pivotY, anchorZ, dirX, dirY, dirZ, desiredDist);
    const safeDist = Math.max(1.5, hitDist - 0.4);

    const goalX = anchorX + dirX * safeDist;
    const goalY = Math.max(terrainHeightAt(anchorX + dirX * safeDist, anchorZ + dirZ * safeDist) + 1.1, pivotY + dirY * safeDist);
    const goalZ = anchorZ + dirZ * safeDist;

    this.camPos.x = damp(this.camPos.x, goalX, 11, dt);
    this.camPos.y = damp(this.camPos.y, goalY, 11, dt);
    this.camPos.z = damp(this.camPos.z, goalZ, 11, dt);

    this.camLook.x = damp(this.camLook.x, anchorX - dirX * 4, 14, dt);
    this.camLook.y = damp(this.camLook.y, pivotY - dirY * 1.2, 14, dt);
    this.camLook.z = damp(this.camLook.z, anchorZ - dirZ * 4, 14, dt);

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private getActiveGpsTarget(): { x: number; z: number; label: string } | null {
    if (this.customGps) return this.customGps;
    if (this.activityTarget) return this.activityTarget;
    const m = STORY_MISSIONS.find((x) => x.id === this.activeMissionId);
    if (m) return { x: m.targetX, z: m.targetZ, label: m.title };
    return null;
  }

  private emitHud(): void {
    const hero = HERO_SPECS[this.save.heroId];
    const distId = getDistrictAt(this.playerX, this.playerZ);
    const gps = this.getActiveGpsTarget();
    const wid = this.save.equippedWeapon;

    let prompt: string | null = null;
    let nearShopKind: HudSnapshot['nearShopKind'] = null;
    if (!this.activeVehicle) {
      const nv = this.findNearestVehicle(6.2);
      if (nv) prompt = `Enter ${VEHICLE_SPECS[nv.type].name}`;
    }
    for (const poi of WORLD_POIS) {
      if (Math.hypot(poi.x - this.playerX, poi.z - this.playerZ) < 6.5) {
        if (poi.kind === 'garage' || poi.kind === 'gunshop' || poi.kind === 'clothes' || poi.kind === 'safehouse') {
          nearShopKind = poi.kind;
          if (!prompt) prompt = `${poi.label} (Open Phone)`;
        }
      }
    }

    const dots: HudEntityDot[] = [];
    for (const n of this.npcs) {
      if (n.state === 'dead') continue;
      if (Math.hypot(n.x - this.playerX, n.z - this.playerZ) > 130) continue;
      dots.push({ x: n.x, z: n.z, kind: n.kind === 'target' ? 'target' : n.kind });
    }
    for (const v of this.vehicles) {
      if (v === this.activeVehicle || v.dead) continue;
      if (Math.hypot(v.x - this.playerX, v.z - this.playerZ) > 140) continue;
      dots.push({ x: v.x, z: v.z, kind: v.isPolice ? 'police' : v.isTraffic ? 'traffic' : 'vehicle' });
    }
    if (this.policeHeli?.mesh.visible) {
      dots.push({ x: this.policeHeli.x, z: this.policeHeli.z, kind: 'heli' });
    }
    if (gps) {
      dots.push({ x: gps.x, z: gps.z, kind: 'target' });
    }

    const m = STORY_MISSIONS.find((x) => x.id === this.activeMissionId);
    const act = SIDE_ACTIVITIES.find((x) => x.id === this.activeActivityId);

    this.onHud({
      screen: this.screen,
      heroId: this.save.heroId,
      heroName: hero.name,
      heroAbilityName: hero.abilityName,
      abilityCharge: this.abilityCooldownTimer <= 0 ? 1 : 1 - this.abilityCooldownTimer / hero.abilityCooldown,
      abilityActive: this.abilityTimer > 0,
      health: Math.round(this.playerHealth),
      maxHealth: 100,
      armour: Math.round(this.playerArmour),
      maxArmour: 100,
      stamina: Math.round(this.playerStamina),
      maxStamina: 100,
      cash: Math.round(this.save.cash),
      wantedStars: this.wanted.stars,
      wantedHeat: this.wanted.heat / 1000,
      isPoliceSearching: this.wanted.isSearching,
      districtName: DISTRICT_NAMES[distId],
      districtId: distId,
      timeOfDayLabel: formatTimeHours(this.timeHours),
      timeHours: this.timeHours,
      weather: this.save.settings.weather,
      fps: this.fpsDisplay,
      animState: this.animState,
      cameraMode: this.cameraMode,
      equippedWeapon: wid,
      ownedWeapons: [...this.save.ownedWeapons],
      ammoInMag: this.ammoInMag[wid] ?? 0,
      ammoReserve: this.save.weaponAmmo[wid] ?? 0,
      isReloading: this.reloadTimer > 0,
      isScoped: this.isScoped,
      inVehicle: Boolean(this.activeVehicle),
      vehicleName: this.activeVehicle ? VEHICLE_SPECS[this.activeVehicle.type].name : '',
      vehicleType: this.activeVehicle ? this.activeVehicle.type : null,
      vehicleSpeedKmh: this.activeVehicle ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6) : 0,
      vehicleHealth: this.activeVehicle ? Math.round((this.activeVehicle.health / this.activeVehicle.maxHealth) * 100) : 100,
      vehicleNitro: this.activeVehicle ? this.activeVehicle.nitro : 0,
      vehicleDrifting: Boolean(this.activeVehicle?.drifting),
      radioStation: this.radioStation,
      interactionPrompt: prompt,
      nearShopKind,
      activeMissionId: m?.id ?? null,
      activeMissionTitle: m?.title ?? null,
      activeMissionObjective: this.activeMissionObjective,
      activeMissionTimer: this.activeMissionTimer !== null ? Math.ceil(this.activeMissionTimer) : null,
      activeActivityName: act?.name ?? null,
      activeActivityScore: act ? (act.id === 'range' ? `${this.activityScore} hits · ${Math.ceil(this.activityTimer)}s` : `${Math.ceil(this.activityTimer)}s`) : null,
      toastText: this.toastText,
      toastKind: this.toastKind,
      playerX: this.playerX,
      playerY: this.playerY,
      playerZ: this.playerZ,
      playerHeading: this.playerHeading,
      gpsTarget: gps,
      gpsDistance: gps ? Math.round(Math.hypot(gps.x - this.playerX, gps.z - this.playerZ)) : null,
      searchRadius: this.wanted.searchRadius,
      minimapDots: dots,
      hitMarkerTimer: this.hitMarkerTimer,
      damageFlash: this.damageFlash,
      completedMissions: [...this.save.completedMissions],
      activeMissionIndex: this.save.activeMissionIndex,
      heistApproach: this.save.heistApproach,
      bestStuntJump: this.save.bestStuntJump,
      stuntsCleared: [...this.save.stuntsCleared],
      racesWon: this.save.racesWon,
      deliveriesDone: this.save.deliveriesDone,
      taxiFaresDone: this.save.taxiFaresDone,
      rangeBest: this.save.rangeBest,
      activeOutfit: { ...this.save.activeOutfit },
      ownedOutfits: { maya: [...this.save.ownedOutfits.maya], kai: [...this.save.ownedOutfits.kai] },
      vehicleCustoms: { ...this.save.vehicleCustoms },
      settings: { ...this.save.settings, keybinds: { ...this.save.settings.keybinds } },
      lastRunReason: this.lastRunReason,
      kills: this.kills,
      distanceTraveled: Math.round(this.distanceTraveled),
      weaponAmmo: { ...this.save.weaponAmmo },
      savedNotice: this.savedNotice,
      gamepadConnected: this.gamepadConnected,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnect);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnect);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.resizeObserver?.disconnect();
    this.post?.dispose();
    this.planarRT?.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.physics.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}
