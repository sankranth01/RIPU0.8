import * as THREE from 'three';
import { sfx } from './audio';
import {
  ArenaLandmarkAssets,
  BLOCK_SIMPLE_COLORS,
  BotRig,
  ViewModelRig,
  applyArmorColorToBot,
  buildArenaIslandMeshes,
  buildArenaLandmarkAssets,
  buildBedModel,
  buildBotModel,
  buildFirstPersonViewModel,
  buildNpcModel,
  buildSkyDome,
  enableFrustumCulling,
  getPickupInstancedAssets,
} from './models';
import {
  applyShopPurchase,
  applyTeamUpgrade,
  computeBreakTime,
  computeMeleeDamage,
  evaluateMatchOutcome,
  getForgeIntervals,
  getPlaceableBlockType,
  resetInventoryOnDeath,
} from './rules';
import { BillboardKind, MaterialBank, createMaterialBank } from './textures';
import {
  ArmorTier,
  BASE_HALF,
  BlockType,
  BotRole,
  DEFAULT_INVENTORY,
  DEFAULT_UPGRADES,
  DIAMOND_ISLANDS,
  EMERALD_GENERATORS,
  GameHudSnapshot,
  GameMode,
  GamePhase,
  Inventory,
  KillFeedEvent,
  PLAYER_TEAM,
  PickaxeTier,
  ResourceType,
  SHOP_ITEMS,
  SwordTier,
  TEAM_CONFIGS,
  TEAM_ORDER,
  TargetInfo,
  TeamId,
  TeamState,
  UpgradeId,
} from './types';
import {
  BRIDGE_PLACE_INTERVAL,
  CROUCH_HEIGHT_DROP,
  MAX_PLACE_REACH,
  resolveBlockPlacement,
} from './bridging';
import { ArenaLandmark, LandmarkKind, VoxelWorld, generateBedWarsWorld, isBedBlock, rayIntersectsAABB } from './world';

const PLAYER_HALF_W = 0.3;
const PLAYER_HEIGHT = 1.75;
const CROUCH_HEIGHT = PLAYER_HEIGHT - CROUCH_HEIGHT_DROP;
const EYE_HEIGHT = 1.56;
const CROUCH_EYE_HEIGHT = EYE_HEIGHT - CROUCH_HEIGHT_DROP;
const GRAVITY = 28;
const JUMP_VEL = 9.4;
const WALK_SPEED = 7.5;
const SPRINT_SPEED = 9.4;
const SNEAK_SPEED = 3.2;
const VOID_Y = -18;
const BEST_WINS_KEY = 'skybed_wars_best_wins_v1';

interface BotEntity {
  id: string;
  name: string;
  team: TeamId;
  role: BotRole;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  eliminated: boolean;
  respawnTimer: number;
  inv: Inventory;
  kills: number;
  bedsBroken: number;
  onGround: boolean;
  attackCooldown: number;
  bridgeCooldown: number;
  buyCooldown: number;
  hitFlash: number;
  hitFlashActive: boolean;
  lastArmor?: ArmorTier;
  lastSword?: SwordTier;
  swingAnim: number;
  walkPhase: number;
  targetIslandIdx: number;
  rig: BotRig;
  koTimer: number;
  occluded?: boolean;
}

interface PickupEntity {
  id: number;
  type: ResourceType;
  x: number;
  y: number;
  z: number;
  age: number;
}

interface CloudInstanceData {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  speed: number;
}

interface ProjectileEntity {
  kind: 'fireball' | 'pearl' | 'arrow';
  ownerTeam: TeamId;
  ownerId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  mesh: THREE.Mesh;
}

interface ParticleState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface IslandOccluder {
  x: number;
  y: number;
  z: number;
  radius: number;
  topY: number;
}

interface NpcCluster {
  group: THREE.Group;
  sphere: THREE.Sphere;
  occluded: boolean;
}


const OCCLUSION_CHECK_INTERVAL = 2;
const MAX_PIXEL_RATIO = 0.8;
const MOBILE_PIXEL_RATIO = 0.8;
const PARTICLE_POOL_SIZE = 40;
const PARTICLE_BASE_SIZE = 0.18;
const PICKUP_POOL_CAPACITY = 48;
const INITIAL_PLACED_CAPACITY = 2048;
const BED_DEFEND_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
];

// Pre-allocated scratch math helpers (zero GC inside render/physics loop)
const _mat4 = new THREE.Matrix4();
const _projScreenMat = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _vec3 = new THREE.Vector3();
const _dirToTgt = new THREE.Vector3();
const _toOcc = new THREE.Vector3();
const _sphere = new THREE.Sphere();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3(1, 1, 1);
const _color = new THREE.Color();

const BOT_NAMES: Record<TeamId, string[]> = {
  red: ['BlazeK', 'RubyRush', 'EmberFox', 'CrimsonV'],
  blue: ['SkyBuddy', 'FrostyB', 'WaveRider', 'CobaltZ'],
  yellow: ['GoldHex', 'SunStrike', 'BoltY', 'AmberJay'],
  green: ['EmeraldX', 'LeafDash', 'MossPro', 'JadeWing'],
};

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectMobileDevice(): boolean {
  try {
    return Boolean(
      window.matchMedia?.('(pointer: coarse)').matches ||
      /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent),
    );
  } catch {
    return false;
  }
}

export class BedWarsEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: GameHudSnapshot) => void;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private materials: MaterialBank;
  private world: VoxelWorld = new VoxelWorld();

  private islandGroups: THREE.Group[] = [];
  private islandBoxes: THREE.Box3[] = [];
  private islandDisposables: THREE.BufferGeometry[] = [];
  private islandBeaconMesh: THREE.Mesh | null = null;
  private landmarkAssets!: ArenaLandmarkAssets;
  private landmarksByKind: Record<LandmarkKind, ArenaLandmark[]> = {
    pagoda: [],
    shipMast: [],
    pine: [],
    crystal: [],
    ship: [],
  };
  private landmarkIsBb: Record<Exclude<LandmarkKind, 'ship'>, boolean[]> = {
    pagoda: [],
    shipMast: [],
    pine: [],
    crystal: [],
  };
  private shipIsBb: Record<TeamId, boolean> = {
    red: false,
    blue: false,
    yellow: false,
    green: false,
  };
  private landmark3dMeshes: Partial<Record<Exclude<LandmarkKind, 'ship'>, THREE.InstancedMesh>> = {};
  private shipMastSailMesh: THREE.InstancedMesh | null = null;
  private billboardMeshes: Partial<Record<BillboardKind, THREE.InstancedMesh>> = {};
  private shadowDecalMesh: THREE.InstancedMesh | null = null;
  private shadowDecalCapacity = 0;
  private skyDome: THREE.Mesh;
  private placedBlocksMesh!: THREE.InstancedMesh;
  private placedCapacity = INITIAL_PLACED_CAPACITY;
  private occluders: IslandOccluder[] = [];
  private occlusionFrame = 0;
  private bedMeshes: Map<TeamId, THREE.Object3D> = new Map();
  private bedOccluded: Map<TeamId, boolean> = new Map();
  private baseSilhouetted: Record<TeamId, boolean> = {
    red: false,
    blue: false,
    yellow: false,
    green: false,
  };
  private cloudMesh!: THREE.InstancedMesh;
  private cloudMat!: THREE.MeshLambertMaterial;
  private cloudData: CloudInstanceData[] = [];
  private crystalMesh!: THREE.InstancedMesh;
  private crystalPlacements: Array<{ x: number; baseY: number; z: number; scale: number; phase: number; isShrine: boolean; team?: TeamId }> = [];
  private npcGroups: Array<NpcCluster & { team: TeamId }> = [];
  private npcLabels: THREE.Object3D[] = [];
  private renderStatsSnapshot = {
    islandMeshes: 0,
    visibleIslands: 0,
    near3dLandmarks: 0,
    billboardLandmarks: 0,
    culledLandmarks: 0,
    shadowDecals: 0,
    placedBlocks: 0,
    frustumCulledObjects: 0,
  };
  private viewModel: ViewModelRig;
  private lastVmSword: SwordTier | null = null;
  private lastVmPick: PickaxeTier | null = null;
  private selectionBox: THREE.LineSegments;
  private particleMesh: THREE.InstancedMesh;
  private particleMat: THREE.MeshLambertMaterial;
  private particles: ParticleState[] = [];
  private particleCursor = 0;
  private activeParticleCount = 0;
  private projectileGeos: Record<ProjectileEntity['kind'], THREE.BufferGeometry>;
  private projectileMats: Record<ProjectileEntity['kind'], THREE.Material>;
  private pickupMeshes: Record<ResourceType, THREE.InstancedMesh>;
  private pickupCounts: Record<ResourceType, number> = {
    iron: 0,
    gold: 0,
    diamond: 0,
    emerald: 0,
  };
  private projectilePool: Record<ProjectileEntity['kind'], THREE.Mesh[]> = {
    fireball: [],
    pearl: [],
    arrow: [],
  };

  private boxGeo = new THREE.BoxGeometry(1, 1, 1);

  // Game state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'squad';
  private matchTimeSec = 0;
  private victory: boolean | null = null;
  private eliminatedReason = '';
  private bestWins = 0;
  private shopOpen = false;
  private scoreboardOpen = false;

  // Teams & Player
  private teams: Record<TeamId, TeamState>;
  private px = 0;
  private py = 1.01;
  private pz = 35;
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private pYaw = 0;
  private pPitch = -0.06;
  private pOnGround = false;
  private pCoyote = 0;
  private pJumpBuffer = 0;
  private pHp = 20;
  private pMaxHp = 20;
  private pAbsorption = 0;
  private pAlive = true;
  private pEliminated = false;
  private pRespawnTimer = 0;
  private pInv: Inventory = DEFAULT_INVENTORY();
  private pActiveSlot = 1;
  private pKills = 0;
  private pFinalKills = 0;
  private pBedsBroken = 0;
  private pDamageTaken = 0;
  private pAttackCd = 0;
  private pSwingAnim = 0;
  private pWalkDist = 0;
  private pStepTimer = 0;
  private pDamageFlash = 0;
  private pHealTimer = 0;
  private pTrauma = 0;
  private pHitstop = 0;
  private pMiningKey = '';
  private pMiningProgress = 0;
  private pMiningTickCd = 0;
  private pTarget: TargetInfo | null = null;
  private pNearNpc: 'shop' | 'upgrade' | null = null;
  private pHitMarker = 0;
  private pCrouchToggled = false;
  private pEyeOffset = EYE_HEIGHT;
  private pCurHeight = PLAYER_HEIGHT;
  private pMoveWishX = 0;
  private pMoveWishZ = 0;

  // Entities
  private bots: BotEntity[] = [];
  private pickups: PickupEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private nextEntityId = 1;

  // Generator timers
  private forgeTimers: Record<TeamId, { iron: number; gold: number; emerald: number }> = {
    red: { iron: 0, gold: 0, emerald: 0 },
    blue: { iron: 0, gold: 0, emerald: 0 },
    yellow: { iron: 0, gold: 0, emerald: 0 },
    green: { iron: 0, gold: 0, emerald: 0 },
  };
  private diamondTimer = 6;
  private emeraldTimer = 14;

  // Kill feed
  private feed: KillFeedEvent[] = [];
  private activeBanner: KillFeedEvent | null = null;
  private bannerTimer = 0;

  // Input state
  private keys = new Set<string>();
  private mouseLeft = false;
  private mouseRightHeld = false;
  private mouseRightPending = false;
  private bridgePlaceCd = 0;
  private pointerLocked = false;
  private dragLookActive = false;
  private lookPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;
  private lastHoverX: number | null = null;
  private lastHoverY: number | null = null;
  private edgeTurnDir = 0; // -1 left, +1 right when mouse nears viewport edge without pointer lock

  // Loop
  private frameId = 0;
  private tickScheduled = false;
  private disposed = false;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private titleAngle = 0.35;
  private visThrottleFrame = 0;

  private cleanupFns: Array<() => void> = [];

  constructor(container: HTMLElement, onHudUpdate: (snap: GameHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice = detectMobileDevice();

    try {
      const saved = localStorage.getItem(BEST_WINS_KEY);
      if (saved) this.bestWins = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      // ignore storage errors
    }

    this.teams = this.createInitialTeams();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(this.getPixelRatio());
    this.renderer.shadowMap.enabled = false;
    const initW = container.clientWidth || window.innerWidth;
    const initH = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(initW, initH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.tabIndex = 0;
    (this.renderer.domElement as unknown as { __bedwarsEngine?: BedWarsEngine }).__bedwarsEngine = this;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x74b2eb);
    this.scene.fog = new THREE.Fog(0x9ccbf5, 160, 280);

    this.camera = new THREE.PerspectiveCamera(72, initW / initH, 0.1, 290);
    this.scene.add(this.camera);

    // Minimal 2-light rig: HemisphereLight + single DirectionalLight (zero PointLights, zero shadows)
    const hemi = new THREE.HemisphereLight(0xd4ecff, 0x4b6b48, 0.95);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.45);
    sun.position.set(85, 140, 68);
    sun.castShadow = false;
    this.scene.add(sun);

    // Sky dome (centered on camera each frame so it stays inside camera.far=290)
    this.skyDome = buildSkyDome();
    this.scene.add(this.skyDome);

    // Procedural 16x16 NearestFilter MeshLambertMaterial bank
    this.materials = createMaterialBank(this.renderer);

    // Single shared InstancedMesh for all player-placed bridge & defense blocks
    this.placedBlocksMesh = this.createPlacedBlocksMesh(this.placedCapacity);
    this.scene.add(this.placedBlocksMesh);

    // Precompute major solid island occluders (44x44 Center + 4x 26x26 Team Base Islands at 68 dist)
    this.occluders = [{ x: 0, y: 0, z: 0, radius: 20, topY: 8.5 }];
    for (const tid of TEAM_ORDER) {
      const c = TEAM_CONFIGS[tid].islandCenter;
      this.occluders.push({ x: c.x, y: 0, z: c.z, radius: 12.5, topY: 6.5 });
      this.bedOccluded.set(tid, false);
    }

    // Instanced voxel clouds (1 draw call total)
    this.buildClouds();

    // Floating crystals atop Center Emerald & Diamond shrines + NPC landmarks
    this.buildShrineCrystals();

    // Instanced pickup batches (max 4 draw calls total across entire map, frustum culled via tight bounding sphere)
    const pAssets = getPickupInstancedAssets();
    const makePickupBatch = (type: ResourceType) => {
      const m = new THREE.InstancedMesh(pAssets[type].geometry, pAssets[type].material, PICKUP_POOL_CAPACITY);
      m.frustumCulled = true;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);
      m.castShadow = false;
      m.receiveShadow = false;
      m.count = 0;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.pickupMeshes = {
      iron: makePickupBatch('iron'),
      gold: makePickupBatch('gold'),
      diamond: makePickupBatch('diamond'),
      emerald: makePickupBatch('emerald'),
    };

    // Shared projectile geometries & lightweight MeshLambertMaterial/MeshBasicMaterial
    this.projectileGeos = {
      fireball: new THREE.DodecahedronGeometry(0.28, 0),
      pearl: new THREE.OctahedronGeometry(0.2, 1),
      arrow: new THREE.BoxGeometry(0.1, 0.1, 0.65),
    };
    this.projectileMats = {
      fireball: new THREE.MeshLambertMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.95 }),
      pearl: new THREE.MeshLambertMaterial({ color: 0x0f766e, emissive: 0x14b8a6, emissiveIntensity: 0.85 }),
      arrow: new THREE.MeshBasicMaterial({ color: 0xfef3c7 }),
    };

    // Pooled instanced particle ring buffer (<= 60 active, shared boxGeo + MeshLambertMaterial, frustum culled)
    this.particleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(this.boxGeo, this.particleMat, PARTICLE_POOL_SIZE);
    this.particleMesh.frustumCulled = true;
    this.particleMesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);
    this.particleMesh.castShadow = false;
    this.particleMesh.receiveShadow = false;
    this.particleMesh.count = PARTICLE_POOL_SIZE;
    this.particleMesh.visible = false;
    _color.setHex(0xffffff);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
      });
      _mat4.makeTranslation(0, -999, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Selection wireframe outline around targeted voxel
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
    this.selectionBox = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.8 }),
    );
    this.selectionBox.frustumCulled = true;
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    // First-person held item viewmodel attached to camera
    this.viewModel = buildFirstPersonViewModel(PLAYER_TEAM);
    this.viewModel.root.visible = false;
    this.camera.add(this.viewModel.root);

    // Build initial world for live Title screen flyover
    this.setupArena('squad');

    this.bindEvents();
    this.syncBodyState();
    this.emitHud();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  private createInitialTeams(): Record<TeamId, TeamState> {
    const out = {} as Record<TeamId, TeamState>;
    for (const id of TEAM_ORDER) {
      out[id] = {
        id,
        bedAlive: true,
        aliveCount: this.mode === 'squad' ? 4 : 1,
        totalMembers: this.mode === 'squad' ? 4 : 1,
        eliminated: false,
        upgrades: DEFAULT_UPGRADES(),
      };
    }
    return out;
  }

  private buildClouds() {
    this.cloudMat = new THREE.MeshLambertMaterial({
      color: 0xdce8f4,
      transparent: true,
      opacity: 0.86,
    });
    const positions = [
      [-105, 32, -88],
      [96, 34, -76],
      [-92, 36, 94],
      [104, 30, 84],
      [-32, -16, -98],
      [44, -18, 95],
      [108, -15, -18],
      [-110, -16, 22],
      [0, 38, -32],
      [28, 34, 24],
    ];
    this.cloudMesh = new THREE.InstancedMesh(this.boxGeo, this.cloudMat, positions.length * 2);
    this.cloudMesh.frustumCulled = true;
    this.cloudMesh.castShadow = false;
    this.cloudMesh.receiveShadow = false;

    for (let i = 0; i < positions.length; i++) {
      const [px, py, pz] = positions[i];
      const w = 16 + (i % 3) * 5;
      const d = 9 + (i % 2) * 3;
      const speed = 0.6 + (i % 3) * 0.2;
      this.cloudData.push({ x: px, y: py, z: pz, w, h: 2.8, d, speed });
      this.cloudData.push({ x: px + 2.2, y: py + 1.8, z: pz - 0.8, w: w * 0.58, h: 2.0, d: d * 0.6, speed });
    }
    this.updateCloudMatrices();
    this.scene.add(this.cloudMesh);
  }

  private updateCloudMatrices() {
    _quat.identity();
    for (let i = 0; i < this.cloudData.length; i++) {
      const c = this.cloudData[i];
      _vec3.set(c.x, c.y, c.z);
      _scale.set(c.w, c.h, c.d);
      _mat4.compose(_vec3, _quat, _scale);
      this.cloudMesh.setMatrixAt(i, _mat4);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
    this.cloudMesh.computeBoundingSphere();
  }

  private buildShrineCrystals() {
    this.landmarkAssets = buildArenaLandmarkAssets();
    this.crystalPlacements = [];
    const crystalColors: number[] = [];

    // 1. Center Pagoda portal crystal core floating inside obsidian/gold arch
    this.crystalPlacements.push({ x: 0.5, baseY: 7.4, z: 0.5, scale: 1.12, phase: 0, isShrine: false });
    crystalColors.push(0x34d399);

    // 2. 4 Center generator pad floating crystals along cardinal approaches (Emerald E/W, Diamond N/S)
    for (let i = 0; i < EMERALD_GENERATORS.length; i++) {
      const g = EMERALD_GENERATORS[i];
      const isEmerald = Math.abs(g.x) > Math.abs(g.z);
      this.crystalPlacements.push({
        x: g.x + 0.5,
        baseY: 2.65,
        z: g.z + 0.5,
        scale: 0.68,
        phase: 1.1 + i * 0.9,
        isShrine: false,
      });
      crystalColors.push(isEmerald ? 0x34d399 : 0x38bdf8);
    }

    // 3. 4 Diamond Island central beacon crystals
    for (let i = 0; i < DIAMOND_ISLANDS.length; i++) {
      const d = DIAMOND_ISLANDS[i];
      this.crystalPlacements.push({ x: d.x + 0.5, baseY: 4.35, z: d.z + 0.5, scale: 0.85, phase: 2.3 + i * 0.8, isShrine: false });
      crystalColors.push(0x38bdf8);
    }

    // 4. 4 Sky-Ship Mast-Base Forge crystals
    for (let i = 0; i < TEAM_ORDER.length; i++) {
      const tid = TEAM_ORDER[i];
      const cfg = TEAM_CONFIGS[tid];
      const fgx = Math.floor(cfg.forgePos.x);
      const fgz = Math.floor(cfg.forgePos.z);
      this.crystalPlacements.push({ x: fgx + 0.5, baseY: 2.55, z: fgz + 0.5, scale: 0.62, phase: 0.6 + i * 1.3, isShrine: false, team: tid });
      crystalColors.push(0xfacc15);
    }

    // Single InstancedMesh draw call for all 13 floating crystals across the arena
    const count = this.crystalPlacements.length;
    this.crystalMesh = new THREE.InstancedMesh(this.landmarkAssets.crystalGeo, this.landmarkAssets.crystalMat, count);
    this.crystalMesh.frustumCulled = false;
    this.crystalMesh.castShadow = false;
    this.crystalMesh.receiveShadow = false;
    for (let i = 0; i < count; i++) {
      const cp = this.crystalPlacements[i];
      _vec3.set(cp.x, cp.baseY, cp.z);
      _euler.set(0, cp.phase, 0);
      _quat.setFromEuler(_euler);
      _scale.set(cp.scale, cp.scale, cp.scale);
      _mat4.compose(_vec3, _quat, _scale);
      this.crystalMesh.setMatrixAt(i, _mat4);
      _color.setHex(crystalColors[i]);
      this.crystalMesh.setColorAt(i, _color);
    }
    this.crystalMesh.instanceMatrix.needsUpdate = true;
    if (this.crystalMesh.instanceColor) this.crystalMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.crystalMesh);

    for (const tid of TEAM_ORDER) {
      const cfg = TEAM_CONFIGS[tid];
      const shopNpc = buildNpcModel('shop', tid);
      shopNpc.position.set(cfg.shopNpcPos.x, cfg.shopNpcPos.y, cfg.shopNpcPos.z);
      shopNpc.lookAt(cfg.islandCenter.x, cfg.shopNpcPos.y, cfg.islandCenter.z);
      enableFrustumCulling(shopNpc);
      this.scene.add(shopNpc);
      this.npcGroups.push({
        team: tid,
        group: shopNpc,
        sphere: new THREE.Sphere(new THREE.Vector3(cfg.shopNpcPos.x, cfg.shopNpcPos.y + 1.0, cfg.shopNpcPos.z), 1.6),
        occluded: false,
      });
      const shopLbl = shopNpc.getObjectByName('npcLabel');
      if (shopLbl) this.npcLabels.push(shopLbl);

      const upgNpc = buildNpcModel('upgrade', tid);
      upgNpc.position.set(cfg.upgradeNpcPos.x, cfg.upgradeNpcPos.y, cfg.upgradeNpcPos.z);
      upgNpc.lookAt(cfg.islandCenter.x, cfg.upgradeNpcPos.y, cfg.islandCenter.z);
      enableFrustumCulling(upgNpc);
      this.scene.add(upgNpc);
      this.npcGroups.push({
        team: tid,
        group: upgNpc,
        sphere: new THREE.Sphere(new THREE.Vector3(cfg.upgradeNpcPos.x, cfg.upgradeNpcPos.y + 1.0, cfg.upgradeNpcPos.z), 1.6),
        occluded: false,
      });
      const upgLbl = upgNpc.getObjectByName('npcLabel');
      if (upgLbl) this.npcLabels.push(upgLbl);
    }
  }

  private setupArena(mode: GameMode) {
    this.mode = mode;
    generateBedWarsWorld(this.world);
    this.rebuildVoxelMeshes();
    this.rebuildBeds();
    this.clearDynamicEntities();

    this.teams = this.createInitialTeams();
    this.matchTimeSec = 0;
    this.victory = null;
    this.eliminatedReason = '';
    this.feed = [];
    this.activeBanner = null;
    this.bannerTimer = 0;
    this.shopOpen = false;
    this.scoreboardOpen = false;

    // Reset player
    this.pInv = DEFAULT_INVENTORY();
    this.pInv.wool = 16; // give a starter stack so bridging starts immediately!
    this.pInv.iron = 8;
    this.pActiveSlot = 1;
    this.pKills = 0;
    this.pFinalKills = 0;
    this.pBedsBroken = 0;
    this.pDamageTaken = 0;
    this.pEliminated = false;
    this.pRespawnTimer = 0;
    this.pMiningKey = '';
    this.pMiningProgress = 0;
    this.respawnPlayer();

    // Reset forge timers so starter ingots pop fast
    for (const tid of TEAM_ORDER) {
      this.forgeTimers[tid] = { iron: 0.4, gold: 2.5, emerald: 10 };
    }
    this.diamondTimer = 4;
    this.emeraldTimer = 9;

    // Spawn AI bots (4v4v4v4 Squad = 4 players per team; 1v1v1v1 Solo = 1 player per team)
    const squadRoles: BotRole[] = ['defender', 'rusher', 'collector', 'rusher'];
    const squadOffsets = [-2.4, -0.9, 1.1, 2.5];
    for (const tid of TEAM_ORDER) {
      if (tid === PLAYER_TEAM) {
        if (mode === 'squad') {
          // Player is member #1 on Blue; spawn 3 AI teammates!
          this.spawnBot(tid, BOT_NAMES[tid][0], 'defender', -2.2);
          this.spawnBot(tid, BOT_NAMES[tid][1], 'rusher', 1.4);
          this.spawnBot(tid, BOT_NAMES[tid][2], 'collector', 2.6);
        }
      } else {
        if (mode === 'squad') {
          for (let i = 0; i < 4; i++) {
            this.spawnBot(tid, BOT_NAMES[tid][i], squadRoles[i], squadOffsets[i]);
          }
        } else {
          this.spawnBot(tid, BOT_NAMES[tid][0], 'rusher', 0);
        }
      }
    }

    // Spawn 1 starter iron on every base forge so players see glowing ingots immediately!
    for (const tid of TEAM_ORDER) {
      const f = TEAM_CONFIGS[tid].forgePos;
      this.spawnPickup('iron', f.x + 0.5, f.y + 0.35, f.z + 0.5);
    }
  }

  private spawnBot(team: TeamId, name: string, role: BotRole, offsetX: number) {
    const cfg = TEAM_CONFIGS[team];
    const rig = buildBotModel(team, name);
    const sx = cfg.spawnPos.x + (cfg.bridgeDir.x === 0 ? offsetX : 0);
    const sz = cfg.spawnPos.z + (cfg.bridgeDir.z === 0 ? offsetX : 0);
    rig.root.position.set(sx, cfg.spawnPos.y, sz);
    rig.root.rotation.y = cfg.spawnYaw;
    this.scene.add(rig.root);

    const inv = DEFAULT_INVENTORY();
    inv.wool = 16;

    const enemyTeams = TEAM_ORDER.filter((t) => t !== team);
    this.bots.push({
      id: `bot_${this.nextEntityId++}`,
      name,
      team,
      role,
      x: sx,
      y: cfg.spawnPos.y,
      z: sz,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: cfg.spawnYaw,
      hp: 20,
      maxHp: 20,
      alive: true,
      eliminated: false,
      respawnTimer: 0,
      inv,
      kills: 0,
      bedsBroken: 0,
      onGround: true,
      attackCooldown: 0,
      bridgeCooldown: 0,
      buyCooldown: 3 + Math.random() * 4,
      hitFlash: 0,
      hitFlashActive: false,
      swingAnim: 0,
      walkPhase: 0,
      targetIslandIdx: Math.floor(Math.random() * enemyTeams.length),
      rig,
      koTimer: 0,
    });
  }

  private clearDynamicEntities() {
    for (const b of this.bots) {
      this.scene.remove(b.rig.root);
    }
    this.bots = [];
    this.pickups = [];
    for (const t of ['iron', 'gold', 'diamond', 'emerald'] as ResourceType[]) {
      this.pickupCounts[t] = 0;
      this.pickupMeshes[t].count = 0;
      this.pickupMeshes[t].visible = false;
    }
    for (const pr of this.projectiles) {
      pr.mesh.visible = false;
      this.projectilePool[pr.kind].push(pr.mesh);
    }
    this.projectiles = [];
    if (this.activeParticleCount > 0) {
      _mat4.makeTranslation(0, -999, 0);
      for (let i = 0; i < this.particles.length; i++) {
        if (this.particles[i].active) {
          this.particles[i].active = false;
          this.particleMesh.setMatrixAt(i, _mat4);
        }
      }
      this.activeParticleCount = 0;
      this.particleMesh.visible = false;
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private rebuildBeds() {
    for (const tid of TEAM_ORDER) {
      let bed = this.bedMeshes.get(tid);
      if (!bed) {
        const cfg = TEAM_CONFIGS[tid];
        bed = buildBedModel(tid);
        bed.position.set(cfg.bedPos.x + 0.5, cfg.bedPos.y, cfg.bedPos.z + 0.5);
        if (cfg.bedPos.dx === 0 && cfg.bedPos.dz === 1) bed.rotation.y = 0;
        else if (cfg.bedPos.dx === 0 && cfg.bedPos.dz === -1) bed.rotation.y = Math.PI;
        else if (cfg.bedPos.dx === 1 && cfg.bedPos.dz === 0) bed.rotation.y = Math.PI / 2;
        else bed.rotation.y = -Math.PI / 2;
        this.scene.add(bed);
        this.bedMeshes.set(tid, bed);
      }
      bed.visible = true;
    }
  }

  private getPixelRatio(): number {
    const cap = this.isMobileDevice ? MOBILE_PIXEL_RATIO : MAX_PIXEL_RATIO;
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  private createPlacedBlocksMesh(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.boxGeo, this.materials.placedBlockMat, capacity);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1);
    mesh.count = 0;
    mesh.visible = false;
    _color.setHex(0xffffff);
    for (let i = 0; i < capacity; i++) {
      mesh.setColorAt(i, _color);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  private disposeIslands() {
    for (let i = 0; i < this.islandGroups.length; i++) {
      this.scene.remove(this.islandGroups[i]);
    }
    if (this.islandBeaconMesh) {
      this.scene.remove(this.islandBeaconMesh);
      this.islandBeaconMesh = null;
    }
    for (const m of Object.values(this.landmark3dMeshes)) {
      if (m) {
        this.scene.remove(m);
        m.dispose();
      }
    }
    if (this.shipMastSailMesh) {
      this.scene.remove(this.shipMastSailMesh);
      this.shipMastSailMesh.dispose();
      this.shipMastSailMesh = null;
    }
    for (const m of Object.values(this.billboardMeshes)) {
      if (m) {
        this.scene.remove(m);
        m.dispose();
      }
    }
    if (this.shadowDecalMesh) {
      this.scene.remove(this.shadowDecalMesh);
      this.shadowDecalMesh.dispose();
      this.shadowDecalMesh = null;
      this.shadowDecalCapacity = 0;
    }
    for (let i = 0; i < this.islandDisposables.length; i++) {
      this.islandDisposables[i].dispose();
    }
    this.islandGroups = [];
    this.islandBoxes = [];
    this.islandDisposables = [];
    this.landmark3dMeshes = {};
    this.billboardMeshes = {};
    this.landmarksByKind = { pagoda: [], shipMast: [], pine: [], crystal: [], ship: [] };
    this.landmarkIsBb = { pagoda: [], shipMast: [], pine: [], crystal: [] };
    this.shipIsBb = { red: false, blue: false, yellow: false, green: false };
  }

  private ensureIslandsBuilt() {
    if (this.islandGroups.length > 0) return;
    const built = buildArenaIslandMeshes(this.world.islandColliders, this.world.arenaProps, this.materials);
    this.islandGroups = built.groups;
    this.islandDisposables = built.disposables;
    this.islandBoxes = [];
    let meshCount = 0;
    for (let i = 0; i < built.groups.length; i++) {
      const grp = built.groups[i];
      const isl = this.world.islandColliders[i];
      this.scene.add(grp);
      this.islandBoxes.push(
        new THREE.Box3(
          new THREE.Vector3(isl.minX, isl.minY, isl.minZ),
          new THREE.Vector3(isl.maxX, isl.maxY, isl.maxZ),
        ),
      );
      meshCount += grp.children.length;
    }
    if (built.beaconMesh) {
      this.islandBeaconMesh = built.beaconMesh;
      this.scene.add(built.beaconMesh);
      meshCount += 1;
    }

    // Group landmarks by kind for Near-3D (<25u) <-> 2-triangle Billboard (>30u) hysteresis <-> Culled (>130u)
    this.landmarksByKind = { pagoda: [], shipMast: [], pine: [], crystal: [], ship: [] };
    this.landmarkIsBb = { pagoda: [], shipMast: [], pine: [], crystal: [] };
    this.shipIsBb = { red: false, blue: false, yellow: false, green: false };
    for (let i = 0; i < this.world.arenaLandmarks.length; i++) {
      const lm = this.world.arenaLandmarks[i];
      this.landmarksByKind[lm.kind].push(lm);
      if (lm.kind !== 'ship') {
        this.landmarkIsBb[lm.kind].push(false);
      }
    }

    const near3dConfigs: Array<{ kind: Exclude<LandmarkKind, 'ship'>; geo: THREE.BufferGeometry }> = [
      { kind: 'pagoda', geo: this.landmarkAssets.pagoda3dGeo },
      { kind: 'shipMast', geo: this.landmarkAssets.shipMastWood3dGeo },
      { kind: 'pine', geo: this.landmarkAssets.pine3dGeo },
      { kind: 'crystal', geo: this.landmarkAssets.crystal3dGeo },
    ];
    for (let ci = 0; ci < near3dConfigs.length; ci++) {
      const { kind, geo } = near3dConfigs[ci];
      const list = this.landmarksByKind[kind];
      if (list.length === 0) continue;
      const im = new THREE.InstancedMesh(geo, this.materials.tiledVertexMat, list.length);
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      im.count = 0;
      im.visible = false;
      this.scene.add(im);
      this.landmark3dMeshes[kind] = im;

      if (kind === 'shipMast') {
        const sailIm = new THREE.InstancedMesh(
          this.landmarkAssets.shipMastSail3dGeo,
          this.materials.tiledVertexMat,
          list.length,
        );
        sailIm.frustumCulled = false;
        sailIm.castShadow = false;
        sailIm.receiveShadow = false;
        sailIm.count = 0;
        sailIm.visible = false;
        _color.setHex(0xffffff);
        for (let i = 0; i < list.length; i++) sailIm.setColorAt(i, _color);
        if (sailIm.instanceColor) sailIm.instanceColor.needsUpdate = true;
        this.scene.add(sailIm);
        this.shipMastSailMesh = sailIm;
      }
    }

    const bbConfigs: Array<{ kind: BillboardKind; cap: number }> = [
      { kind: 'pagoda', cap: Math.max(1, this.landmarksByKind.pagoda.length) },
      { kind: 'pine', cap: Math.max(1, this.landmarksByKind.pine.length) },
      { kind: 'crystal', cap: Math.max(1, this.landmarksByKind.crystal.length) },
      { kind: 'mast_blue', cap: 1 },
      { kind: 'mast_red', cap: 1 },
      { kind: 'mast_yellow', cap: 1 },
      { kind: 'mast_green', cap: 1 },
      { kind: 'ship_blue', cap: 1 },
      { kind: 'ship_red', cap: 1 },
      { kind: 'ship_yellow', cap: 1 },
      { kind: 'ship_green', cap: 1 },
    ];
    for (let bi = 0; bi < bbConfigs.length; bi++) {
      const { kind, cap } = bbConfigs[bi];
      const im = new THREE.InstancedMesh(this.landmarkAssets.billboardGeo, this.materials.billboardMats[kind], cap);
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      im.count = 0;
      im.visible = false;
      this.scene.add(im);
      this.billboardMeshes[kind] = im;
    }

    // Single InstancedMesh for all fake baked ground shadows (static props, NPCs, bots & player)
    const maxShadows = this.world.staticShadows.length + 24;
    this.shadowDecalCapacity = maxShadows;
    this.shadowDecalMesh = new THREE.InstancedMesh(
      this.landmarkAssets.shadowDecalGeo,
      this.materials.shadowDecalMat,
      maxShadows,
    );
    this.shadowDecalMesh.frustumCulled = false;
    this.shadowDecalMesh.castShadow = false;
    this.shadowDecalMesh.receiveShadow = false;
    this.shadowDecalMesh.count = 0;
    this.shadowDecalMesh.visible = false;
    this.scene.add(this.shadowDecalMesh);

    this.renderStatsSnapshot.islandMeshes = meshCount;
  }

  private rebuildVoxelMeshes() {
    this.ensureIslandsBuilt();
    if (!this.world.dirty) return;
    this.world.dirty = false;

    const placed = this.world.getPlacedBlocks();
    if (placed.length > this.placedCapacity) {
      this.scene.remove(this.placedBlocksMesh);
      this.placedBlocksMesh.dispose();
      this.placedCapacity = Math.max(placed.length + 512, this.placedCapacity * 2);
      this.placedBlocksMesh = this.createPlacedBlocksMesh(this.placedCapacity);
      this.scene.add(this.placedBlocksMesh);
    }

    if (placed.length === 0) {
      this.placedBlocksMesh.count = 0;
      this.placedBlocksMesh.visible = false;
      this.renderStatsSnapshot.placedBlocks = 0;
      return;
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < placed.length; i++) {
      const v = placed[i];
      _mat4.makeTranslation(v.x + 0.5, v.y + 0.5, v.z + 0.5);
      this.placedBlocksMesh.setMatrixAt(i, _mat4);
      _color.setHex(BLOCK_SIMPLE_COLORS[v.type] ?? 0x94a3b8);
      this.placedBlocksMesh.setColorAt(i, _color);
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x + 1 > maxX) maxX = v.x + 1;
      if (v.y + 1 > maxY) maxY = v.y + 1;
      if (v.z + 1 > maxZ) maxZ = v.z + 1;
    }
    this.placedBlocksMesh.count = placed.length;
    this.placedBlocksMesh.visible = true;
    this.placedBlocksMesh.instanceMatrix.needsUpdate = true;
    if (this.placedBlocksMesh.instanceColor) this.placedBlocksMesh.instanceColor.needsUpdate = true;
    if (this.placedBlocksMesh.boundingSphere) {
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      this.placedBlocksMesh.boundingSphere.center.set(cx, cy, cz);
      this.placedBlocksMesh.boundingSphere.radius = Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + 1.0;
    }
    this.renderStatsSnapshot.placedBlocks = placed.length;
  }

  private respawnPlayer() {
    const cfg = TEAM_CONFIGS[PLAYER_TEAM];
    this.px = cfg.spawnPos.x;
    this.py = cfg.spawnPos.y;
    this.pz = cfg.spawnPos.z;
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.pYaw = cfg.spawnYaw;
    this.pPitch = -0.05;
    this.pHp = this.pMaxHp;
    this.pAbsorption = 0;
    this.pAlive = true;
    this.pOnGround = true;
    this.pDamageFlash = 0;
    this.pCrouchToggled = false;
    this.pEyeOffset = EYE_HEIGHT;
    this.pCurHeight = PLAYER_HEIGHT;
    this.mouseRightHeld = false;
    this.bridgePlaceCd = 0;
  }

  private spawnPickup(type: ResourceType, x: number, y: number, z: number) {
    if (this.pickupCounts[type] >= PICKUP_POOL_CAPACITY) return;
    let sameCount = 0;
    for (let i = 0; i < this.pickups.length; i++) {
      const p = this.pickups[i];
      if (p.type === type && Math.abs(p.x - x) < 2.5 && Math.abs(p.z - z) < 2.5 && Math.hypot(p.x - x, p.z - z) < 2.5) {
        sameCount++;
      }
    }
    if (sameCount >= (type === 'iron' ? 8 : type === 'gold' ? 4 : 3)) return;

    this.pickupCounts[type]++;
    this.pickups.push({
      id: this.nextEntityId++,
      type,
      x: x + (Math.random() - 0.5) * 0.4,
      y,
      z: z + (Math.random() - 0.5) * 0.4,
      age: 0,
    });
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count = 10, speed = 4.2) {
    const clampedCount = Math.min(count, 16);
    _color.setHex(colorHex);
    for (let i = 0; i < clampedCount; i++) {
      const idx = this.particleCursor;
      const p = this.particles[idx];
      this.particleCursor = (idx + 1) % this.particles.length;
      if (!p.active) this.activeParticleCount++;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = (Math.random() - 0.5) * speed * 2;
      p.vy = (Math.random() * 0.8 + 0.3) * speed;
      p.vz = (Math.random() - 0.5) * speed * 2;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.scale = 0.7 + Math.random() * 0.7;
      this.particleMesh.setColorAt(idx, _color);
    }
    this.particleMesh.visible = true;
    if (this.particleMesh.boundingSphere) {
      _sphere.set(_vec3.set(x, y, z), 6);
      this.particleMesh.boundingSphere.union(_sphere);
    }
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private pushBanner(text: string, color: string, isBed = false) {
    const ev: KillFeedEvent = {
      id: this.nextEntityId++,
      text,
      color,
      isBed,
      timestamp: performance.now(),
    };
    this.feed = [ev, ...this.feed].slice(0, 4);
    this.activeBanner = ev;
    this.bannerTimer = 2.8;
    this.emitHud();
  }

  private syncBodyState() {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = this.phase;
    }
  }

  // Public API invoked from React UI
  startGame(mode?: GameMode) {
    const chosen = mode ?? this.mode;
    this.setupArena(chosen);
    this.phase = 'playing';
    this.keys.clear();
    this.mouseLeft = false;
    this.mouseRightHeld = false;
    this.mouseRightPending = false;
    this.bridgePlaceCd = 0;
    this.pCrouchToggled = false;
    this.pEyeOffset = EYE_HEIGHT;
    this.pCurHeight = PLAYER_HEIGHT;
    this.viewModel.root.visible = true;
    this.syncBodyState();
    this.renderer.domElement.focus();
    this.visThrottleFrame = 0;
    this.updateVisibility(true);
    this.emitHud();
  }

  togglePointerLock() {
    if (this.phase !== 'playing' || this.shopOpen) return;
    if (this.pointerLocked) {
      this.exitPointerLock();
    } else {
      this.requestPointerLock();
    }
  }

  setMode(mode: GameMode) {
    this.mode = mode;
    this.emitHud();
  }

  togglePause() {
    if (this.phase === 'playing') {
      if (this.shopOpen) {
        this.shopOpen = false;
        this.emitHud();
        return;
      }
      this.phase = 'paused';
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRightHeld = false;
      this.bridgePlaceCd = 0;
      this.exitPointerLock();
      this.syncBodyState();
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.syncBodyState();
      this.renderer.domElement.focus();
      this.emitHud();
    }
  }

  returnToTitle() {
    this.exitPointerLock();
    this.phase = 'title';
    this.shopOpen = false;
    this.scoreboardOpen = false;
    this.viewModel.root.visible = false;
    this.selectionBox.visible = false;
    this.syncBodyState();
    this.emitHud();
  }

  toggleShop(open?: boolean) {
    if (this.phase !== 'playing' || !this.pAlive) return;
    const next = open ?? !this.shopOpen;
    this.shopOpen = next;
    if (next) {
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRightHeld = false;
      this.bridgePlaceCd = 0;
      this.lastHoverX = null;
      this.lastHoverY = null;
      this.exitPointerLock();
    } else {
      this.lastHoverX = null;
      this.lastHoverY = null;
    }
    this.emitHud();
  }

  toggleMute() {
    sfx.muted = !sfx.muted;
    this.emitHud();
  }

  selectSlot(slot: number) {
    this.pActiveSlot = Math.max(1, Math.min(8, slot));
    this.emitHud();
  }

  buyItem(itemId: string): { ok: boolean; reason?: string } {
    if (this.phase !== 'playing') return { ok: false, reason: 'Not playing' };
    const res = applyShopPurchase(this.pInv, itemId);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.pInv = res.inv;
    sfx.playBuy();
    this.emitHud();
    return { ok: true };
  }

  buyUpgrade(upgradeId: UpgradeId): { ok: boolean; reason?: string } {
    if (this.phase !== 'playing') return { ok: false, reason: 'Not playing' };
    const team = this.teams[PLAYER_TEAM];
    const res = applyTeamUpgrade(this.pInv, team.upgrades, upgradeId);
    if (!res.ok) return { ok: false, reason: res.reason };
    this.pInv = res.inv;
    team.upgrades = res.upgrades;
    sfx.playBuy();
    this.pushBanner(`${TEAM_CONFIGS[PLAYER_TEAM].name} upgraded ${upgradeId.toUpperCase()}!`, '#67e8f9');
    this.emitHud();
    return { ok: true };
  }

  setVirtualKey(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
    if (code === 'Space' && down) this.pJumpBuffer = 0.14;
  }

  triggerPrimaryAction() {
    if (this.phase === 'playing' && !this.shopOpen && this.pAlive) {
      this.handlePrimaryAttack();
    }
  }

  triggerSecondaryAction() {
    if (this.phase === 'playing' && !this.shopOpen && this.pAlive) {
      this.mouseRightPending = true;
      this.bridgePlaceCd = 0;
    }
  }

  setPlaceHeld(down: boolean) {
    if (down && this.phase === 'playing' && !this.shopOpen && this.pAlive) {
      if (!this.mouseRightHeld) {
        this.mouseRightPending = true;
        this.bridgePlaceCd = 0;
      }
      this.mouseRightHeld = true;
    } else {
      this.mouseRightHeld = false;
    }
  }

  toggleCrouch() {
    this.pCrouchToggled = !this.pCrouchToggled;
    this.emitHud();
  }

  private isPlayerCrouching(): boolean {
    return (
      this.pCrouchToggled ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyC')
    );
  }

  exitPointerLock() {
    try {
      if (document.pointerLockElement) document.exitPointerLock?.();
    } catch {
      // ignore
    }
  }

  private requestPointerLock() {
    if (this.phase !== 'playing' || this.shopOpen) return;
    try {
      const canvas = this.renderer.domElement;
      if (!canvas.requestPointerLock) return;
      const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          this.pointerLocked = false;
          this.edgeTurnDir = 0;
          this.emitHud();
        });
      }
    } catch {
      this.pointerLocked = false;
    }
  }

  private bindEvents() {
    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      const pr = this.getPixelRatio();
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (this.phase === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.startGame();
        }
        return;
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (this.shopOpen) {
          this.shopOpen = false;
          this.emitHud();
        } else if (this.phase === 'playing' || this.phase === 'paused') {
          this.togglePause();
        }
        return;
      }

      if (e.code === 'KeyP') {
        if (this.phase === 'playing' || this.phase === 'paused') this.togglePause();
        return;
      }

      if (e.code === 'KeyM') {
        this.toggleMute();
        return;
      }

      if (e.code === 'KeyB' && this.phase === 'playing') {
        e.preventDefault();
        this.toggleShop();
        return;
      }

      if (e.code === 'KeyE' && this.phase === 'playing') {
        if (this.shopOpen) {
          this.toggleShop(false);
        } else {
          this.toggleShop(true);
        }
        return;
      }

      if (e.code === 'KeyF' && this.phase === 'playing') {
        this.toggleShop(true);
        return;
      }

      if (e.code === 'Tab' && this.phase === 'playing') {
        e.preventDefault();
        this.scoreboardOpen = true;
        this.emitHud();
        return;
      }

      if (this.phase !== 'playing' || this.shopOpen) return;

      if (e.code.startsWith('Digit')) {
        const num = parseInt(e.code.slice(5), 10);
        if (num >= 1 && num <= 8) {
          this.pActiveSlot = num;
          this.emitHud();
        }
      }

      if (e.code === 'Space' && !this.keys.has('Space')) {
        this.pJumpBuffer = 0.14;
      }

      if (e.code === 'KeyV') {
        if (!this.mouseRightHeld) {
          this.mouseRightPending = true;
          this.bridgePlaceCd = 0;
        }
        this.mouseRightHeld = true;
      }
      if (e.code === 'KeyX') {
        this.mouseLeft = true;
        this.handlePrimaryAttack();
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }

      this.keys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        this.scoreboardOpen = false;
        this.emitHud();
      }
      if (e.code === 'KeyV') {
        this.mouseRightHeld = false;
      }
      if (e.code === 'KeyX') {
        this.mouseLeft = false;
      }
      if (e.code === 'Space' && this.pvy > 4.2) {
        // Variable jump cut
        this.pvy *= 0.55;
      }
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.mouseLeft = false;
      this.mouseRightHeld = false;
      this.bridgePlaceCd = 0;
      this.dragLookActive = false;
      this.lookPointerId = null;
      this.lastHoverX = null;
      this.lastHoverY = null;
      this.edgeTurnDir = 0;
    };

    const canvas = this.renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (this.phase !== 'playing' || this.shopOpen) return;
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        // Multi-touch safe drag-to-aim anywhere on the open screen (never steal touches from buttons/joystick)
        if (this.dragLookActive && this.lookPointerId !== null && this.lookPointerId !== e.pointerId) {
          return;
        }
        this.lookPointerId = e.pointerId;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.dragLookActive = true;
        try {
          canvas.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore if capture unsupported
        }
        return;
      }
      if (e.button === 0) {
        this.mouseLeft = true;
        this.dragLookActive = true;
        this.lookPointerId = e.pointerId;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.handlePrimaryAttack();
      } else if (e.button === 2) {
        this.mouseRightPending = true;
        this.mouseRightHeld = true;
        this.bridgePlaceCd = 0;
      }
    };

    const onDoubleClick = () => {
      if (this.phase === 'playing' && !this.shopOpen && !this.pointerLocked) {
        this.requestPointerLock();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        try {
          if (canvas.hasPointerCapture?.(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
          }
        } catch {
          // ignore release errors
        }
        this.lookPointerId = null;
        this.dragLookActive = false;
      }
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.mouseLeft = false;
      }
      if (e.pointerType === 'mouse' && e.button === 2) {
        this.mouseRightHeld = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.phase !== 'playing' || this.shopOpen) {
        this.lastHoverX = null;
        this.lastHoverY = null;
        this.edgeTurnDir = 0;
        return;
      }

      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        if (this.lookPointerId === e.pointerId) {
          const dx = e.clientX - this.lastDragX;
          const dy = e.clientY - this.lastDragY;
          this.lastDragX = e.clientX;
          this.lastDragY = e.clientY;
          const tSens = 0.0062;
          this.pYaw -= dx * tSens;
          this.pPitch = THREE.MathUtils.clamp(this.pPitch - dy * tSens, -1.45, 1.45);
        }
        return;
      }

      const sens = 0.0034;
      if (this.pointerLocked) {
        if (e.movementX !== 0 || e.movementY !== 0) {
          this.pYaw -= e.movementX * sens;
          this.pPitch = THREE.MathUtils.clamp(this.pPitch - e.movementY * sens, -1.45, 1.45);
        } else if (this.lastHoverX !== null && this.lastHoverY !== null) {
          const dx = e.clientX - this.lastHoverX;
          const dy = e.clientY - this.lastHoverY;
          if (Math.abs(dx) < 300 && Math.abs(dy) < 300) {
            this.pYaw -= dx * sens;
            this.pPitch = THREE.MathUtils.clamp(this.pPitch - dy * sens, -1.45, 1.45);
          }
        }
        this.lastHoverX = e.clientX;
        this.lastHoverY = e.clientY;
        this.edgeTurnDir = 0;
        return;
      }

      // Non-locked desktop mouse: both drag-look and free hover-look work immediately!
      if (this.dragLookActive && this.lookPointerId === e.pointerId) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.pYaw -= dx * sens * 1.25;
        this.pPitch = THREE.MathUtils.clamp(this.pPitch - dy * sens * 1.25, -1.45, 1.45);
      } else if (this.lastHoverX !== null && this.lastHoverY !== null) {
        const dx = e.clientX - this.lastHoverX;
        const dy = e.clientY - this.lastHoverY;
        if (Math.abs(dx) < 320 && Math.abs(dy) < 320) {
          this.pYaw -= dx * sens * 0.95;
          this.pPitch = THREE.MathUtils.clamp(this.pPitch - dy * sens * 0.95, -1.45, 1.45);
        }
      }
      this.lastHoverX = e.clientX;
      this.lastHoverY = e.clientY;

      // Gentle 360-degree edge turn when mouse reaches outer 7% of the screen without pointer lock
      const w = window.innerWidth || 1280;
      if (e.clientX < w * 0.07) this.edgeTurnDir = 1;
      else if (e.clientX > w * 0.93) this.edgeTurnDir = -1;
      else this.edgeTurnDir = 0;
    };

    const onPointerLeave = () => {
      this.edgeTurnDir = 0;
    };

    const onWheel = (e: WheelEvent) => {
      if (this.phase !== 'playing' || this.shopOpen) return;
      const dir = e.deltaY > 0 ? 1 : -1;
      let next = this.pActiveSlot + dir;
      if (next > 8) next = 1;
      if (next < 1) next = 8;
      this.pActiveSlot = next;
      this.emitHud();
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      this.lastHoverX = null;
      this.lastHoverY = null;
      this.edgeTurnDir = 0;
      this.emitHud();
    };

    const onPointerLockError = () => {
      this.pointerLocked = false;
      this.lastHoverX = null;
      this.lastHoverY = null;
      this.edgeTurnDir = 0;
      this.emitHud();
    };

    const onCtxLost = (e: Event) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('dblclick', onDoubleClick);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: true });
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('webglcontextlost', onCtxLost);

    this.cleanupFns.push(() => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('dblclick', onDoubleClick);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onCtxLost);
    });
  }

  private getPlayerLookDir(out: THREE.Vector3): THREE.Vector3 {
    const cp = Math.cos(this.pPitch);
    out.set(-Math.sin(this.pYaw) * cp, Math.sin(this.pPitch), -Math.cos(this.pYaw) * cp).normalize();
    return out;
  }

  private handlePrimaryAttack() {
    if (this.pAttackCd > 0) return;
    this.pSwingAnim = 1.0;
    this.pAttackCd = 0.24;

    const dir = this.getPlayerLookDir(_vec3);
    const eyeX = this.px;
    const eyeY = this.py + EYE_HEIGHT;
    const eyeZ = this.pz;

    // 1. Check enemy bot hit via exact crosshair ray-AABB intersection (reach = 4.6m)
    let bestBot: BotEntity | null = null;
    let bestDist = 4.6;
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === PLAYER_TEAM) continue;
      const hitDist = rayIntersectsAABB(
        eyeX,
        eyeY,
        eyeZ,
        dir.x,
        dir.y,
        dir.z,
        bot.x - 0.5,
        bot.y,
        bot.z - 0.5,
        bot.x + 0.5,
        bot.y + 1.9,
        bot.z + 0.5,
        bestDist,
      );
      if (hitDist !== null && hitDist < bestDist) {
        bestDist = hitDist;
        bestBot = bot;
      }
    }

    if (bestBot) {
      const useKb = this.pActiveSlot === 7 && this.pInv.hasKbStick;
      const isCrit = !this.pOnGround && this.pvy < -0.5;
      const dmg = useKb
        ? 2.2
        : computeMeleeDamage(
            this.pInv.sword,
            this.teams[PLAYER_TEAM].upgrades,
            bestBot.inv.armor,
            this.teams[bestBot.team].upgrades,
            isCrit,
          );

      const kb = useKb ? 13.5 : 6.4;
      const horizLen = Math.max(0.01, Math.hypot(bestBot.x - eyeX, bestBot.z - eyeZ));
      bestBot.vx += ((bestBot.x - eyeX) / horizLen) * kb;
      bestBot.vz += ((bestBot.z - eyeZ) / horizLen) * kb;
      bestBot.vy = Math.max(bestBot.vy, useKb ? 6.2 : 4.2);

      this.damageBot(bestBot, dmg, 'You', PLAYER_TEAM);
      this.pHitstop = 0.035;
      this.pHitMarker = 0.18;
      this.pTrauma = Math.min(1, this.pTrauma + 0.25);
      sfx.playHitEnemy(isCrit || useKb);
      this.spawnParticles(bestBot.x, bestBot.y + 1.0, bestBot.z, TEAM_CONFIGS[bestBot.team].hexInt, 10, 4.5);
      this.emitHud();
      return;
    }

    sfx.playSwing();
  }

  private handleSecondaryUse(isRepeat = false) {
    this.mouseRightPending = false;
    const eyeX = this.px;
    const eyeY = this.py + this.pEyeOffset;
    const eyeZ = this.pz;
    const dir = this.getPlayerLookDir(_vec3);

    // Quick-open shop if looking directly at NPC within 4m (only on fresh tap, never while holding to bridge)
    if (!isRepeat && this.pNearNpc && this.pActiveSlot !== 4 && this.pActiveSlot !== 5 && this.pActiveSlot !== 6) {
      const cfg = TEAM_CONFIGS[PLAYER_TEAM];
      const npcPos = this.pNearNpc === 'shop' ? cfg.shopNpcPos : cfg.upgradeNpcPos;
      const dx = npcPos.x - eyeX;
      const dz = npcPos.z - eyeZ;
      const dist = Math.hypot(dx, dz);
      const dot = (dx * dir.x + dz * dir.z) / Math.max(0.01, dist);
      if (dist < 4.0 && dot > 0.78) {
        this.mouseRightHeld = false;
        this.toggleShop(true);
        return;
      }
    }

    if (!isRepeat) {
      // Slot 4: Fireball
      if (this.pActiveSlot === 4 && this.pInv.fireballs > 0) {
        this.pInv.fireballs--;
        this.spawnProjectile('fireball', PLAYER_TEAM, 'player', eyeX + dir.x * 0.8, eyeY + dir.y * 0.8, eyeZ + dir.z * 0.8, dir.x * 19, dir.y * 19, dir.z * 19);
        sfx.playFireball();
        this.pSwingAnim = 0.8;
        this.emitHud();
        return;
      }

      // Slot 5: Golden Apple / Potion
      if (this.pActiveSlot === 5) {
        if (this.pInv.goldenApples > 0) {
          this.pInv.goldenApples--;
          this.pHp = Math.min(this.pMaxHp, this.pHp + 8);
          this.pAbsorption = Math.min(8, this.pAbsorption + 4);
          sfx.playHeal();
          this.spawnParticles(this.px, this.py + 1.0, this.pz, 0xfacc15, 10, 2.8);
          this.emitHud();
          return;
        }
        if (this.pInv.healthPotions > 0) {
          this.pInv.healthPotions--;
          this.pHp = this.pMaxHp;
          sfx.playHeal();
          this.spawnParticles(this.px, this.py + 1.0, this.pz, 0xf43f5e, 12, 3.0);
          this.emitHud();
          return;
        }
      }

      // Slot 6: Ender Pearl
      if (this.pActiveSlot === 6 && this.pInv.enderPearls > 0) {
        this.pInv.enderPearls--;
        this.spawnProjectile('pearl', PLAYER_TEAM, 'player', eyeX + dir.x * 0.8, eyeY + dir.y * 0.8, eyeZ + dir.z * 0.8, dir.x * 24, dir.y * 24 + 3.2, dir.z * 24);
        sfx.playPearl();
        this.pSwingAnim = 0.8;
        this.emitHud();
        return;
      }

      // Slot 8: Bow
      if (this.pActiveSlot === 8 && this.pInv.hasBow && this.pInv.arrows > 0) {
        this.pInv.arrows--;
        this.spawnProjectile('arrow', PLAYER_TEAM, 'player', eyeX + dir.x * 0.7, eyeY + dir.y * 0.7, eyeZ + dir.z * 0.7, dir.x * 30, dir.y * 30 + 2.5, dir.z * 30);
        sfx.playSwing();
        this.pSwingAnim = 0.7;
        this.emitHud();
        return;
      }
    }

    // Bridge-aware block placement (crouch/void/gap cell targeting or raycast within 4.5 blocks)
    const placeable = getPlaceableBlockType(this.pInv, PLAYER_TEAM);
    if (!placeable) return;

    const target = resolveBlockPlacement({
      px: this.px,
      py: this.py,
      pz: this.pz,
      eyeHeight: this.pEyeOffset,
      yaw: this.pYaw,
      pitch: this.pPitch,
      moveX: this.pMoveWishX,
      moveZ: this.pMoveWishZ,
      crouching: this.isPlayerCrouching(),
      playerHalfW: PLAYER_HALF_W,
      playerHeight: this.pCurHeight,
      world: this.world,
      maxReach: MAX_PLACE_REACH,
    });
    if (!target) return;

    this.world.set(target.x, target.y, target.z, placeable.block, false, PLAYER_TEAM);
    this.pInv[placeable.key]--;
    this.pSwingAnim = 0.7;
    this.bridgePlaceCd = BRIDGE_PLACE_INTERVAL;
    sfx.playPlaceBlock();
    this.spawnParticles(target.x + 0.5, target.y + 0.5, target.z + 0.5, TEAM_CONFIGS[PLAYER_TEAM].hexInt, 5, 2.2);
    this.rebuildVoxelMeshes();
    this.emitHud();
  }

  private spawnProjectile(
    kind: ProjectileEntity['kind'],
    ownerTeam: TeamId,
    ownerId: string,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
  ) {
    let mesh = this.projectilePool[kind].pop();
    if (!mesh) {
      mesh = new THREE.Mesh(this.projectileGeos[kind], this.projectileMats[kind]);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.scene.add(mesh);
    }
    mesh.visible = true;
    mesh.position.set(x, y, z);
    this.projectiles.push({ kind, ownerTeam, ownerId, x, y, z, vx, vy, vz, life: 4.5, mesh });
  }

  private breakBed(team: TeamId, breakerName: string, breakerTeam: TeamId, isPlayer: boolean) {
    const tState = this.teams[team];
    if (!tState.bedAlive) return;
    tState.bedAlive = false;
    this.world.destroyTeamBed(team);
    this.rebuildVoxelMeshes();
    const bedMesh = this.bedMeshes.get(team);
    if (bedMesh) {
      bedMesh.visible = false;
    }
    const cfg = TEAM_CONFIGS[team];
    this.spawnParticles(cfg.bedPos.x + 0.5, cfg.bedPos.y + 0.6, cfg.bedPos.z + 0.5, cfg.hexInt, 28, 7.5);
    sfx.playBedDestroyed();
    this.pTrauma = Math.min(1, this.pTrauma + 0.65);
    if (isPlayer) {
      this.pBedsBroken++;
    }
    this.pushBanner(`${cfg.name.toUpperCase()} BED DESTROYED by ${breakerName}!`, cfg.hex, true);
    this.recomputeTeamCounts();
  }

  private damageBot(bot: BotEntity, amount: number, attackerName: string, attackerTeam: TeamId | null) {
    if (!bot.alive) return;
    bot.hp -= amount;
    bot.hitFlash = 0.12;
    if (bot.hp <= 0) {
      bot.hp = 0;
      bot.alive = false;
      bot.koTimer = 0.35;
      const tState = this.teams[bot.team];
      const isFinal = !tState.bedAlive;
      if (isFinal) {
        bot.eliminated = true;
      } else {
        bot.respawnTimer = 5.0;
        bot.inv = resetInventoryOnDeath(bot.inv);
      }

      if (attackerTeam === PLAYER_TEAM && attackerName === 'You') {
        this.pKills++;
        if (isFinal) this.pFinalKills++;
        sfx.playKill();
      } else if (attackerName !== 'Void') {
        const attacker = this.bots.find((b) => b.name === attackerName);
        if (attacker) attacker.kills++;
      }

      const tag = isFinal ? 'FINAL KILL' : 'KO';
      this.pushBanner(`${bot.name} eliminated by ${attackerName} (${tag})`, TEAM_CONFIGS[bot.team].accentHex);
      this.spawnParticles(bot.x, bot.y + 1.0, bot.z, TEAM_CONFIGS[bot.team].hexInt, 18, 6);
      this.recomputeTeamCounts();
      this.checkMatchEnd();
    }
  }

  private damagePlayer(amount: number, attackerName: string, kbX = 0, kbY = 0, kbZ = 0) {
    if (!this.pAlive) return;
    let rem = amount;
    if (this.pAbsorption > 0) {
      const absorbed = Math.min(this.pAbsorption, rem);
      this.pAbsorption -= absorbed;
      rem -= absorbed;
    }
    this.pHp -= rem;
    this.pDamageTaken += amount;
    this.pDamageFlash = 0.45;
    this.pTrauma = Math.min(1, this.pTrauma + 0.42);
    this.pvx += kbX;
    this.pvy = Math.max(this.pvy, kbY);
    this.pvz += kbZ;
    sfx.playHurt();

    if (this.pHp <= 0) {
      this.pHp = 0;
      this.pAlive = false;
      const myTeam = this.teams[PLAYER_TEAM];
      if (!myTeam.bedAlive) {
        this.pEliminated = true;
        this.eliminatedReason = attackerName === 'Void' ? 'Fell into the void without a bed' : `Eliminated by ${attackerName} (Final Kill)`;
        this.pushBanner(`YOU WERE ELIMINATED by ${attackerName}!`, '#fca5a5', true);
      } else {
        this.pRespawnTimer = 5.0;
        this.pInv = resetInventoryOnDeath(this.pInv);
        this.pushBanner(`Defeated by ${attackerName} — Respawning in 5s`, '#fca5a5');
      }
      this.recomputeTeamCounts();
      this.checkMatchEnd();
      this.emitHud();
    }
  }

  private recomputeTeamCounts() {
    for (const tid of TEAM_ORDER) {
      const ts = this.teams[tid];
      let alive = 0;
      let totalAliveInMatch = 0;
      if (tid === PLAYER_TEAM) {
        if (this.pAlive) alive++;
        if (!this.pEliminated) totalAliveInMatch++;
      }
      for (const b of this.bots) {
        if (b.team === tid) {
          if (b.alive) alive++;
          if (!b.eliminated) totalAliveInMatch++;
        }
      }
      ts.aliveCount = alive;
      ts.eliminated = !ts.bedAlive && totalAliveInMatch === 0;
    }
  }

  private checkMatchEnd() {
    if (this.phase !== 'playing') return;
    const list = TEAM_ORDER.map((id) => this.teams[id]);
    const outcome = evaluateMatchOutcome(list, PLAYER_TEAM, this.pEliminated);
    if (outcome === 'victory') {
      this.victory = true;
      this.phase = 'gameover';
      this.bestWins++;
      try {
        localStorage.setItem(BEST_WINS_KEY, String(this.bestWins));
      } catch {
        // ignore
      }
      this.exitPointerLock();
      sfx.playVictory();
      this.syncBodyState();
      this.emitHud();
    } else if (outcome === 'defeat') {
      this.victory = false;
      this.phase = 'gameover';
      this.exitPointerLock();
      sfx.playDefeat();
      this.syncBodyState();
      this.emitHud();
    }
  }

  private updateGenerators(dt: number) {
    // 4 Team base forges
    for (const tid of TEAM_ORDER) {
      const cfg = TEAM_CONFIGS[tid];
      const iv = getForgeIntervals(this.teams[tid].upgrades.forge);
      const t = this.forgeTimers[tid];
      t.iron -= dt;
      if (t.iron <= 0) {
        t.iron = iv.ironSec;
        this.spawnPickup('iron', cfg.forgePos.x + 0.5, cfg.forgePos.y + 0.35, cfg.forgePos.z + 0.5);
      }
      t.gold -= dt;
      if (t.gold <= 0) {
        t.gold = iv.goldSec;
        this.spawnPickup('gold', cfg.forgePos.x + 0.5, cfg.forgePos.y + 0.38, cfg.forgePos.z + 0.5);
      }
      if (iv.emeraldSec !== null) {
        t.emerald -= dt;
        if (t.emerald <= 0) {
          t.emerald = iv.emeraldSec;
          this.spawnPickup('emerald', cfg.forgePos.x + 0.5, cfg.forgePos.y + 0.42, cfg.forgePos.z + 0.5);
        }
      }
    }

    // 4 Diamond islands
    this.diamondTimer -= dt;
    if (this.diamondTimer <= 0) {
      this.diamondTimer = this.matchTimeSec > 180 ? 12 : 18;
      for (const d of DIAMOND_ISLANDS) {
        this.spawnPickup('diamond', d.x + 1.5, 1.4, d.z + 0.5);
      }
    }

    // Center Emerald generators
    this.emeraldTimer -= dt;
    if (this.emeraldTimer <= 0) {
      this.emeraldTimer = this.matchTimeSec > 180 ? 18 : 26;
      for (const e of EMERALD_GENERATORS) {
        this.spawnPickup('emerald', e.x, e.y + 0.45, e.z);
      }
    }
  }

  private updatePickups(dt: number, nowSec: number) {
    let ironCount = 0;
    let goldCount = 0;
    let diamondCount = 0;
    let emeraldCount = 0;
    let ironMinX = Infinity, ironMinY = Infinity, ironMinZ = Infinity, ironMaxX = -Infinity, ironMaxY = -Infinity, ironMaxZ = -Infinity;
    let goldMinX = Infinity, goldMinY = Infinity, goldMinZ = Infinity, goldMaxX = -Infinity, goldMaxY = -Infinity, goldMaxZ = -Infinity;
    let diaMinX = Infinity, diaMinY = Infinity, diaMinZ = Infinity, diaMaxX = -Infinity, diaMaxY = -Infinity, diaMaxZ = -Infinity;
    let emMinX = Infinity, emMinY = Infinity, emMinZ = Infinity, emMaxX = -Infinity, emMaxY = -Infinity, emMaxZ = -Infinity;
    _scale.set(1, 1, 1);

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.age += dt;

      // Player auto-pickup (early AABB guard before Math.hypot)
      if (
        this.pAlive &&
        Math.abs(this.px - p.x) < 1.8 &&
        Math.abs(this.pz - p.z) < 1.8 &&
        Math.abs(this.py + 0.8 - p.y) < 2.2 &&
        Math.hypot(this.px - p.x, this.pz - p.z) < 1.8
      ) {
        this.pInv[p.type]++;
        sfx.playPickup(p.type);
        this.pickupCounts[p.type] = Math.max(0, this.pickupCounts[p.type] - 1);
        this.pickups.splice(i, 1);
        continue;
      }

      // Bot auto-pickup
      let collected = false;
      for (let bIdx = 0; bIdx < this.bots.length; bIdx++) {
        const bot = this.bots[bIdx];
        if (!bot.alive) continue;
        if (
          Math.abs(bot.x - p.x) < 1.8 &&
          Math.abs(bot.z - p.z) < 1.8 &&
          Math.abs(bot.y + 0.8 - p.y) < 2.2 &&
          Math.hypot(bot.x - p.x, bot.z - p.z) < 1.8
        ) {
          bot.inv[p.type]++;
          collected = true;
          break;
        }
      }
      if (collected || p.age > 90) {
        this.pickupCounts[p.type] = Math.max(0, this.pickupCounts[p.type] - 1);
        this.pickups.splice(i, 1);
        continue;
      }

      // Compose InstancedMesh transform with zero allocations
      const py = p.y + Math.sin(nowSec * 3.2 + p.id) * 0.14;
      _vec3.set(p.x, py, p.z);
      _euler.set(0, nowSec * 1.9 + p.id, 0, 'XYZ');
      _quat.setFromEuler(_euler);
      _mat4.compose(_vec3, _quat, _scale);

      if (p.type === 'iron' && ironCount < PICKUP_POOL_CAPACITY) {
        this.pickupMeshes.iron.setMatrixAt(ironCount++, _mat4);
        if (p.x < ironMinX) ironMinX = p.x; if (p.x > ironMaxX) ironMaxX = p.x;
        if (py < ironMinY) ironMinY = py; if (py > ironMaxY) ironMaxY = py;
        if (p.z < ironMinZ) ironMinZ = p.z; if (p.z > ironMaxZ) ironMaxZ = p.z;
      } else if (p.type === 'gold' && goldCount < PICKUP_POOL_CAPACITY) {
        this.pickupMeshes.gold.setMatrixAt(goldCount++, _mat4);
        if (p.x < goldMinX) goldMinX = p.x; if (p.x > goldMaxX) goldMaxX = p.x;
        if (py < goldMinY) goldMinY = py; if (py > goldMaxY) goldMaxY = py;
        if (p.z < goldMinZ) goldMinZ = p.z; if (p.z > goldMaxZ) goldMaxZ = p.z;
      } else if (p.type === 'diamond' && diamondCount < PICKUP_POOL_CAPACITY) {
        this.pickupMeshes.diamond.setMatrixAt(diamondCount++, _mat4);
        if (p.x < diaMinX) diaMinX = p.x; if (p.x > diaMaxX) diaMaxX = p.x;
        if (py < diaMinY) diaMinY = py; if (py > diaMaxY) diaMaxY = py;
        if (p.z < diaMinZ) diaMinZ = p.z; if (p.z > diaMaxZ) diaMaxZ = p.z;
      } else if (p.type === 'emerald' && emeraldCount < PICKUP_POOL_CAPACITY) {
        this.pickupMeshes.emerald.setMatrixAt(emeraldCount++, _mat4);
        if (p.x < emMinX) emMinX = p.x; if (p.x > emMaxX) emMaxX = p.x;
        if (py < emMinY) emMinY = py; if (py > emMaxY) emMaxY = py;
        if (p.z < emMinZ) emMinZ = p.z; if (p.z > emMaxZ) emMaxZ = p.z;
      }
    }

    const syncBatch = (
      mesh: THREE.InstancedMesh,
      count: number,
      minX: number,
      minY: number,
      minZ: number,
      maxX: number,
      maxY: number,
      maxZ: number,
    ) => {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.boundingSphere) {
          const cx = (minX + maxX) * 0.5;
          const cy = (minY + maxY) * 0.5;
          const cz = (minZ + maxZ) * 0.5;
          mesh.boundingSphere.center.set(cx, cy, cz);
          mesh.boundingSphere.radius = Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + 0.8;
        }
      }
    };
    syncBatch(this.pickupMeshes.iron, ironCount, ironMinX, ironMinY, ironMinZ, ironMaxX, ironMaxY, ironMaxZ);
    syncBatch(this.pickupMeshes.gold, goldCount, goldMinX, goldMinY, goldMinZ, goldMaxX, goldMaxY, goldMaxZ);
    syncBatch(this.pickupMeshes.diamond, diamondCount, diaMinX, diaMinY, diaMinZ, diaMaxX, diaMaxY, diaMaxZ);
    syncBatch(this.pickupMeshes.emerald, emeraldCount, emMinX, emMinY, emMinZ, emMaxX, emMaxY, emMaxZ);
  }

  private moveWithCollision(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    halfW: number,
    height: number,
    preventEdgeDrop: boolean,
  ): { x: number; y: number; z: number; onGround: boolean; hitY: boolean; clampedX: boolean; clampedZ: boolean } {
    let nx = x;
    let ny = y;
    let nz = z;
    let onGround = false;
    let hitY = false;

    // X axis with <= 0.55 auto-step-up for 0.5-block stairs while keeping >= 0.85 walls solid
    let clampedX = false;
    if (Math.abs(dx) > 1e-6) {
      const tryX = x + dx;
      if (!this.world.isBoxColliding(tryX - halfW, ny + 0.02, z - halfW, tryX + halfW, ny + height, z + halfW)) {
        if (!preventEdgeDrop || this.world.hasImmediateSupport(tryX, ny, z, 0.55)) {
          nx = tryX;
        } else {
          clampedX = true;
        }
      } else if (dy <= 0.05) {
        const stepTop = this.world.groundTopAtBox(tryX - halfW, z - halfW, tryX + halfW, z + halfW, ny + 0.55);
        if (
          stepTop !== null &&
          stepTop > ny + 0.02 &&
          stepTop <= ny + 0.55 &&
          !this.world.isBoxColliding(tryX - halfW, stepTop + 0.02, z - halfW, tryX + halfW, stepTop + height, z + halfW)
        ) {
          if (!preventEdgeDrop || this.world.hasImmediateSupport(tryX, stepTop, z, 0.55)) {
            nx = tryX;
            ny = stepTop;
            onGround = true;
          } else {
            clampedX = true;
          }
        } else {
          clampedX = true;
        }
      } else {
        clampedX = true;
      }
    }

    // Z axis (uses updated nx & ny so diagonal movement and stairs cannot slip past a corner or wall)
    let clampedZ = false;
    if (Math.abs(dz) > 1e-6) {
      const tryZ = z + dz;
      if (!this.world.isBoxColliding(nx - halfW, ny + 0.02, tryZ - halfW, nx + halfW, ny + height, tryZ + halfW)) {
        if (!preventEdgeDrop || this.world.hasImmediateSupport(nx, ny, tryZ, 0.55)) {
          nz = tryZ;
        } else {
          clampedZ = true;
        }
      } else if (dy <= 0.05) {
        const stepTop = this.world.groundTopAtBox(nx - halfW, tryZ - halfW, nx + halfW, tryZ + halfW, ny + 0.55);
        if (
          stepTop !== null &&
          stepTop > ny + 0.02 &&
          stepTop <= ny + 0.55 &&
          !this.world.isBoxColliding(nx - halfW, stepTop + 0.02, tryZ - halfW, nx + halfW, stepTop + height, tryZ + halfW)
        ) {
          if (!preventEdgeDrop || this.world.hasImmediateSupport(nx, stepTop, tryZ, 0.55)) {
            nz = tryZ;
            ny = stepTop;
            onGround = true;
          } else {
            clampedZ = true;
          }
        } else {
          clampedZ = true;
        }
      } else {
        clampedZ = true;
      }
    }

    // Sub-stepped Y axis sweep so falling fast never tunnels through thin floors or cabin roofs
    const subSteps = Math.max(1, Math.ceil(Math.abs(dy) / 0.35));
    const stepDy = dy / subSteps;
    for (let s = 0; s < subSteps; s++) {
      const tryY = ny + stepDy;
      if (!this.world.isBoxColliding(nx - halfW, tryY, nz - halfW, nx + halfW, tryY + height, nz + halfW)) {
        ny = tryY;
      } else {
        hitY = true;
        if (dy < 0) {
          onGround = true;
          const top = this.world.groundTopAtBox(nx - halfW, nz - halfW, nx + halfW, nz + halfW, ny + 0.55);
          if (top !== null && Math.abs(top - ny) < 0.9) ny = top;
        }
        break;
      }
    }

    return { x: nx, y: ny, z: nz, onGround, hitY, clampedX, clampedZ };
  }

  private updatePlayer(dt: number) {
    if (!this.pAlive) {
      if (!this.pEliminated) {
        this.pRespawnTimer -= dt;
        if (this.pRespawnTimer <= 0) {
          this.respawnPlayer();
          this.pushBanner('You respawned!', '#93c5fd');
        }
      }
      return;
    }

    // Keyboard camera look (J/L turn, I/K pitch) + smooth edge-turn when mouse sits at left/right edge
    if (this.keys.has('KeyJ') || this.keys.has('KeyQ')) this.pYaw += 2.3 * dt;
    if (this.keys.has('KeyL')) this.pYaw -= 2.3 * dt;
    if (this.keys.has('KeyI')) this.pPitch = THREE.MathUtils.clamp(this.pPitch + 1.8 * dt, -1.45, 1.45);
    if (this.keys.has('KeyK')) this.pPitch = THREE.MathUtils.clamp(this.pPitch - 1.8 * dt, -1.45, 1.45);
    if (!this.pointerLocked && this.edgeTurnDir !== 0 && !this.shopOpen) {
      this.pYaw += this.edgeTurnDir * 2.1 * dt;
    }

    this.pAttackCd = Math.max(0, this.pAttackCd - dt);
    this.pSwingAnim = Math.max(0, this.pSwingAnim - dt * 4.8);
    this.pDamageFlash = Math.max(0, this.pDamageFlash - dt * 1.8);
    this.pHitMarker = Math.max(0, this.pHitMarker - dt);
    this.pJumpBuffer = Math.max(0, this.pJumpBuffer - dt);
    this.pTrauma = Math.max(0, this.pTrauma - dt * 2.2);

    // Heal pool regen at home base (26x26 base island)
    const myCfg = TEAM_CONFIGS[PLAYER_TEAM];
    if (this.teams[PLAYER_TEAM].upgrades.healPool > 0 && Math.hypot(this.px - myCfg.islandCenter.x, this.pz - myCfg.islandCenter.z) < BASE_HALF) {
      this.pHealTimer += dt;
      if (this.pHealTimer >= 1.8 && this.pHp < this.pMaxHp) {
        this.pHealTimer = 0;
        this.pHp = Math.min(this.pMaxHp, this.pHp + 1);
      }
    }

    // Movement input (Shift or KeyC or mobile Crouch toggle activates crouch/sneak)
    const fwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const sneaking = this.isPlayerCrouching();
    const sprinting = (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) && fwd > 0 && !sneaking;

    // Smoothly lower/raise player eye & hitbox height by 0.5 units when crouching
    const targetEye = sneaking ? CROUCH_EYE_HEIGHT : EYE_HEIGHT;
    this.pEyeOffset = THREE.MathUtils.damp(this.pEyeOffset, targetEye, 14, dt);
    let canStand = true;
    if (!sneaking && this.pCurHeight < PLAYER_HEIGHT) {
      canStand = !this.world.isBoxColliding(
        this.px - PLAYER_HALF_W,
        this.py + CROUCH_HEIGHT,
        this.pz - PLAYER_HALF_W,
        this.px + PLAYER_HALF_W,
        this.py + PLAYER_HEIGHT,
        this.pz + PLAYER_HALF_W,
      );
    }
    this.pCurHeight = sneaking || !canStand ? CROUCH_HEIGHT : PLAYER_HEIGHT;

    const speed = sneaking ? SNEAK_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;
    let wishX = 0;
    let wishZ = 0;
    if (fwd !== 0 || strafe !== 0) {
      const sinY = Math.sin(this.pYaw);
      const cosY = Math.cos(this.pYaw);
      wishX = (-sinY * fwd + cosY * strafe);
      wishZ = (-cosY * fwd - sinY * strafe);
      const l = Math.hypot(wishX, wishZ);
      wishX = (wishX / l) * speed;
      wishZ = (wishZ / l) * speed;
    }
    this.pMoveWishX = wishX;
    this.pMoveWishZ = wishZ;

    // Place queued/held bridge blocks BEFORE movement so new blocks register in collision on this exact frame
    this.bridgePlaceCd = Math.max(0, this.bridgePlaceCd - dt);
    if (this.mouseRightPending) {
      this.handleSecondaryUse(false);
    } else if (this.mouseRightHeld && this.bridgePlaceCd <= 0) {
      this.handleSecondaryUse(true);
    }

    const accel = this.pOnGround ? 18 : 6;
    this.pvx = THREE.MathUtils.damp(this.pvx, wishX, accel, dt);
    this.pvz = THREE.MathUtils.damp(this.pvz, wishZ, accel, dt);

    if (this.pOnGround) this.pCoyote = 0.1;
    else this.pCoyote = Math.max(0, this.pCoyote - dt);

    if (this.pJumpBuffer > 0 && this.pCoyote > 0) {
      this.pvy = JUMP_VEL;
      this.pOnGround = false;
      this.pCoyote = 0;
      this.pJumpBuffer = 0;
      sfx.playJump();
    }

    this.pvy -= GRAVITY * dt;

    const res = this.moveWithCollision(
      this.px,
      this.py,
      this.pz,
      this.pvx * dt,
      this.pvy * dt,
      this.pvz * dt,
      PLAYER_HALF_W,
      this.pCurHeight,
      sneaking && this.pOnGround,
    );

    const moved = Math.hypot(res.x - this.px, res.z - this.pz);
    this.px = res.x;
    this.py = res.y;
    this.pz = res.z;
    this.pOnGround = res.onGround;
    if (res.clampedX) this.pvx = 0;
    if (res.clampedZ) this.pvz = 0;
    if (res.hitY) this.pvy = 0;

    if (this.pOnGround && moved > 0.01) {
      this.pWalkDist += moved;
      this.pStepTimer -= dt;
      if (this.pStepTimer <= 0) {
        this.pStepTimer = sprinting ? 0.28 : sneaking ? 0.55 : 0.38;
        sfx.playStep();
      }
    }

    // Check void fall
    if (this.py < VOID_Y) {
      this.damagePlayer(999, 'Void');
      return;
    }

    // Check NPC proximity
    const dShop = Math.hypot(this.px - myCfg.shopNpcPos.x, this.pz - myCfg.shopNpcPos.z);
    const dUpg = Math.hypot(this.px - myCfg.upgradeNpcPos.x, this.pz - myCfg.upgradeNpcPos.z);
    this.pNearNpc = dShop < 3.4 ? 'shop' : dUpg < 3.4 ? 'upgrade' : null;

    // Update target voxel & block mining (hold left mouse)
    this.updatePlayerRaycastAndMining(dt);
  }

  private updatePlayerRaycastAndMining(dt: number) {
    const dir = this.getPlayerLookDir(_vec3);
    const eyeX = this.px;
    const eyeY = this.py + this.pEyeOffset;
    const eyeZ = this.pz;

    // Check enemy crosshair readout via exact ray-AABB intersection
    let foundEnemy: BotEntity | null = null;
    let foundEnemyDist = 7.5;
    for (const bot of this.bots) {
      if (!bot.alive || bot.team === PLAYER_TEAM) continue;
      const d = rayIntersectsAABB(
        eyeX,
        eyeY,
        eyeZ,
        dir.x,
        dir.y,
        dir.z,
        bot.x - 0.48,
        bot.y,
        bot.z - 0.48,
        bot.x + 0.48,
        bot.y + 1.9,
        bot.z + 0.48,
        foundEnemyDist,
      );
      if (d !== null && d < foundEnemyDist) {
        foundEnemyDist = d;
        foundEnemy = bot;
      }
    }

    const hit = this.world.raycast(eyeX, eyeY, eyeZ, dir.x, dir.y, dir.z, 5.5);
    if (hit) {
      this.selectionBox.visible = true;
      this.selectionBox.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
      const bedTeam = isBedBlock(hit.entry.type);
      const key = `${hit.x},${hit.y},${hit.z}`;
      const canBreak = !hit.entry.protected && bedTeam !== PLAYER_TEAM;
      (this.selectionBox.material as THREE.LineBasicMaterial).color.setHex(
        bedTeam && bedTeam !== PLAYER_TEAM ? 0xef4444 : canBreak ? 0xfacc15 : 0x0f172a,
      );

      if (this.mouseLeft && canBreak) {
        if (this.pMiningKey !== key) {
          this.pMiningKey = key;
          this.pMiningProgress = 0;
        }
        const breakDur = computeBreakTime(
          hit.entry.type,
          this.pInv.pickaxe,
          this.pInv.hasShears,
          this.teams[PLAYER_TEAM].upgrades,
        );
        this.pMiningProgress += dt / breakDur;
        this.pMiningTickCd -= dt;
        if (this.pMiningTickCd <= 0) {
          this.pMiningTickCd = 0.22;
          this.pSwingAnim = 0.85;
          sfx.playMineTick();
        }
        if (this.pMiningProgress >= 1) {
          this.pMiningProgress = 0;
          this.pMiningKey = '';
          if (bedTeam) {
            this.breakBed(bedTeam, 'You', PLAYER_TEAM, true);
          } else {
            const removed = this.world.remove(hit.x, hit.y, hit.z);
            if (removed) {
              // Give block back if player breaks placed block
              if (removed.type.startsWith('wool_')) this.pInv.wool++;
              else if (removed.type === 'planks') this.pInv.planks++;
              else if (removed.type === 'endstone') this.pInv.endstone++;
              else if (removed.type === 'obsidian') this.pInv.obsidian++;
              sfx.playBreakBlock();
              this.spawnParticles(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 0xe2e8f0, 8, 3.8);
              this.rebuildVoxelMeshes();
            }
          }
        }
      } else {
        if (this.pMiningKey === key && !this.mouseLeft) {
          this.pMiningProgress = 0;
        }
      }

      if (bedTeam) {
        this.pTarget = {
          kind: 'bed',
          label: bedTeam === PLAYER_TEAM ? 'Your Bed' : `${TEAM_CONFIGS[bedTeam].name} Bed`,
          progress: this.pMiningKey === key ? Math.min(1, this.pMiningProgress) : 0,
          color: TEAM_CONFIGS[bedTeam].hex,
        };
      } else if (foundEnemy) {
        this.pTarget = {
          kind: 'enemy',
          label: `${foundEnemy.name} · ${Math.ceil(foundEnemy.hp)} HP`,
          progress: Math.max(0, foundEnemy.hp / foundEnemy.maxHp),
          color: TEAM_CONFIGS[foundEnemy.team].hex,
        };
      } else if (!hit.entry.protected) {
        this.pTarget = {
          kind: 'block',
          label: hit.entry.type.replace('_', ' '),
          progress: this.pMiningKey === key ? Math.min(1, this.pMiningProgress) : 0,
          color: '#e2e8f0',
        };
      } else {
        this.pTarget = null;
      }
    } else {
      this.selectionBox.visible = false;
      this.pMiningKey = '';
      this.pMiningProgress = 0;
      if (foundEnemy) {
        this.pTarget = {
          kind: 'enemy',
          label: `${foundEnemy.name} · ${Math.ceil(foundEnemy.hp)} HP`,
          progress: Math.max(0, foundEnemy.hp / foundEnemy.maxHp),
          color: TEAM_CONFIGS[foundEnemy.team].hex,
        };
      } else if (this.pNearNpc) {
        this.pTarget = {
          kind: this.pNearNpc,
          label: this.pNearNpc === 'shop' ? 'Item Shop [E / B]' : 'Team Upgrades [F]',
          progress: 0,
          color: this.pNearNpc === 'shop' ? '#fcd34d' : '#67e8f9',
        };
      } else {
        this.pTarget = null;
      }
    }
  }

  private updateBots(dt: number) {
    for (const bot of this.bots) {
      if (bot.eliminated) {
        bot.rig.root.visible = false;
        continue;
      }
      if (!bot.alive) {
        if (bot.koTimer > 0) {
          bot.koTimer -= dt;
          bot.rig.bodyGroup.rotation.x = THREE.MathUtils.lerp(bot.rig.bodyGroup.rotation.x, Math.PI / 2, dt * 10);
          continue;
        }
        bot.rig.root.visible = false;
        if (!this.teams[bot.team].bedAlive) continue;
        bot.respawnTimer -= dt;
        if (bot.respawnTimer <= 0) {
          const cfg = TEAM_CONFIGS[bot.team];
          bot.x = cfg.spawnPos.x;
          bot.y = cfg.spawnPos.y;
          bot.z = cfg.spawnPos.z;
          bot.vx = 0;
          bot.vy = 0;
          bot.vz = 0;
          bot.hp = bot.maxHp;
          bot.alive = true;
          bot.rig.bodyGroup.rotation.x = 0;
          bot.rig.root.visible = true;
          this.recomputeTeamCounts();
        }
        continue;
      }

      bot.rig.root.visible = true;
      bot.attackCooldown = Math.max(0, bot.attackCooldown - dt);
      bot.bridgeCooldown = Math.max(0, bot.bridgeCooldown - dt);
      bot.buyCooldown -= dt;
      bot.swingAnim = Math.max(0, bot.swingAnim - dt * 5);

      // Heal pool regen at home (26x26 base island)
      const home = TEAM_CONFIGS[bot.team];
      if (this.teams[bot.team].upgrades.healPool > 0 && Math.hypot(bot.x - home.islandCenter.x, bot.z - home.islandCenter.z) < BASE_HALF) {
        bot.hp = Math.min(bot.maxHp, bot.hp + dt * 0.6);
      }

      // Auto shopping when standing near home or with enough coins
      if (bot.buyCooldown <= 0) {
        bot.buyCooldown = 3.5;
        this.botAutoBuy(bot);
      }

      // Find nearest enemy (player or rival bot) without temporary array allocations
      let nearestX = 0;
      let nearestZ = 0;
      let nearestDist = 999;
      let nearestIsPlayer = false;
      let nearestBotRef: BotEntity | null = null;
      if (bot.team !== PLAYER_TEAM && this.pAlive) {
        const pdx = Math.abs(this.px - bot.x);
        const pdz = Math.abs(this.pz - bot.z);
        if (pdx < 18 && pdz < 18) {
          const d = Math.hypot(pdx, pdz);
          if (d < 18) {
            nearestX = this.px;
            nearestZ = this.pz;
            nearestDist = d;
            nearestIsPlayer = true;
          }
        }
      }
      for (let oIdx = 0; oIdx < this.bots.length; oIdx++) {
        const other = this.bots[oIdx];
        if (!other.alive || other.team === bot.team) continue;
        const odx = Math.abs(other.x - bot.x);
        const odz = Math.abs(other.z - bot.z);
        if (odx >= 16 || odz >= 16) continue;
        const d = Math.hypot(odx, odz);
        if (d < 16 && d < nearestDist) {
          nearestX = other.x;
          nearestZ = other.z;
          nearestDist = d;
          nearestIsPlayer = false;
          nearestBotRef = other;
        }
      }
      const hasNearestEnemy = nearestDist < 999;

      // Decide navigation goal by bot role
      let goalX = home.islandCenter.x;
      let goalZ = home.islandCenter.z;
      let wantsBridge = false;

      if (bot.role === 'defender') {
        const bedD = Math.hypot(bot.x - home.bedPos.x, bot.z - home.bedPos.z);
        if (hasNearestEnemy && Math.hypot(nearestX - home.bedPos.x, nearestZ - home.bedPos.z) < 16) {
          goalX = nearestX;
          goalZ = nearestZ;
        } else if (bedD > 5.0) {
          goalX = home.bedPos.x + home.bridgeDir.x * 0.5;
          goalZ = home.bedPos.z + home.bridgeDir.z * 0.5;
        } else {
          if (bot.inv.wool >= 4 && bot.bridgeCooldown <= 0) {
            bot.bridgeCooldown = 4.2;
            for (let o = 0; o < BED_DEFEND_OFFSETS.length; o++) {
              const ox = BED_DEFEND_OFFSETS[o][0];
              const oz = BED_DEFEND_OFFSETS[o][1];
              const bx = Math.floor(home.bedPos.x + ox);
              const by = Math.floor(home.bedPos.y);
              const bz = Math.floor(home.bedPos.z + oz);
              if (this.world.canPlaceAt(bx, by, bz)) {
                this.world.set(bx, by, bz, home.woolBlock, false, bot.team);
                bot.inv.wool--;
                this.rebuildVoxelMeshes();
                break;
              }
            }
          }
          goalX = home.forgePos.x + Math.sin(this.matchTimeSec * 0.7) * 2.2;
          goalZ = home.forgePos.z + Math.cos(this.matchTimeSec * 0.7) * 2.2;
        }
      } else if (bot.role === 'collector') {
        if (hasNearestEnemy && nearestDist < 10) {
          goalX = nearestX;
          goalZ = nearestZ;
        } else if (this.matchTimeSec < 45) {
          const dia = DIAMOND_ISLANDS[bot.team === 'yellow' ? 0 : 1];
          goalX = dia.x + 0.5;
          goalZ = dia.z + 0.5;
          wantsBridge = true;
        } else {
          goalX = 0;
          goalZ = 0;
          wantsBridge = true;
        }
      } else {
        // Rusher: zero-allocation rival team pick
        let rivalCount = 0;
        let chosenRival: TeamId | null = null;
        for (let tIdx = 0; tIdx < TEAM_ORDER.length; tIdx++) {
          const tid = TEAM_ORDER[tIdx];
          if (tid !== bot.team && this.teams[tid].bedAlive) rivalCount++;
        }
        if (rivalCount > 0 && Math.hypot(bot.x, bot.z) < 42) {
          let pick = bot.targetIslandIdx % rivalCount;
          for (let tIdx = 0; tIdx < TEAM_ORDER.length; tIdx++) {
            const tid = TEAM_ORDER[tIdx];
            if (tid !== bot.team && this.teams[tid].bedAlive) {
              if (pick === 0) {
                chosenRival = tid;
                break;
              }
              pick--;
            }
          }
        }
        if (chosenRival) {
          const tCfg = TEAM_CONFIGS[chosenRival];
          goalX = tCfg.bedPos.x + 0.5;
          goalZ = tCfg.bedPos.z + 0.5;
          wantsBridge = true;

          const bedDist = Math.hypot(bot.x - goalX, bot.z - goalZ);
          if (bedDist < 3.2 && bot.attackCooldown <= 0) {
            bot.attackCooldown = 1.0;
            bot.swingAnim = 1;
            this.breakBed(chosenRival, bot.name, bot.team, false);
          }
        } else if (hasNearestEnemy && nearestDist < 8.5) {
          goalX = nearestX;
          goalZ = nearestZ;
        } else if (bot.inv.wool >= 6 || Math.hypot(bot.x, bot.z) > 42) {
          goalX = 0;
          goalZ = 0;
          wantsBridge = true;
        } else {
          goalX = home.forgePos.x;
          goalZ = home.forgePos.z;
        }
      }

      // Steer toward goal
      const dx = goalX - bot.x;
      const dz = goalZ - bot.z;
      const dist = Math.hypot(dx, dz);
      const speed = bot.role === 'rusher' ? 5.8 : bot.role === 'collector' ? 5.4 : 4.5;

      if (dist > 0.6) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const targetYaw = Math.atan2(-dirX, -dirZ);
        let diff = targetYaw - bot.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        bot.yaw += diff * Math.min(1, dt * 8);

        // Active bridge-building: place a wool block ahead if void is detected!
        const aheadX = bot.x + dirX * 1.1;
        const aheadZ = bot.z + dirZ * 1.1;
        const aheadGround = this.world.groundTopAt(aheadX, aheadZ, bot.y + 0.6);
        if (aheadGround === null) {
          if (wantsBridge && bot.bridgeCooldown <= 0) {
            const bx = Math.floor(aheadX);
            const bz = Math.floor(aheadZ);
            if (this.world.canPlaceAt(bx, 0, bz)) {
              this.world.set(bx, 0, bz, home.woolBlock, false, bot.team);
              if (bot.inv.wool > 0) bot.inv.wool--;
              bot.bridgeCooldown = 0.42;
              bot.swingAnim = 0.6;
              this.rebuildVoxelMeshes();
            }
          } else {
            // Stop at ledge rather than blindly walking off!
            bot.vx = THREE.MathUtils.damp(bot.vx, 0, 12, dt);
            bot.vz = THREE.MathUtils.damp(bot.vz, 0, 12, dt);
          }
        } else {
          bot.vx = THREE.MathUtils.damp(bot.vx, dirX * speed, 10, dt);
          bot.vz = THREE.MathUtils.damp(bot.vz, dirZ * speed, 10, dt);

          // Hop over 1-block obstacles above step-up height
          if (bot.onGround && this.world.has(Math.floor(aheadX), Math.floor(bot.y + 0.65), Math.floor(aheadZ))) {
            bot.vy = JUMP_VEL * 0.92;
            bot.onGround = false;
          }
        }
      } else {
        bot.vx = THREE.MathUtils.damp(bot.vx, 0, 10, dt);
        bot.vz = THREE.MathUtils.damp(bot.vz, 0, 10, dt);
      }

      // Melee attack if enemy in range
      if (hasNearestEnemy && nearestDist < 2.6 && bot.attackCooldown <= 0) {
        bot.attackCooldown = 0.72;
        bot.swingAnim = 1.0;
        const knockDirX = (nearestX - bot.x) / Math.max(0.01, nearestDist);
        const knockDirZ = (nearestZ - bot.z) / Math.max(0.01, nearestDist);
        if (nearestIsPlayer) {
          const dmg = computeMeleeDamage(
            bot.inv.sword,
            this.teams[bot.team].upgrades,
            this.pInv.armor,
            this.teams[PLAYER_TEAM].upgrades,
          );
          this.damagePlayer(dmg, bot.name, knockDirX * 5.2, 3.6, knockDirZ * 5.2);
        } else if (nearestBotRef) {
          const dmg = computeMeleeDamage(
            bot.inv.sword,
            this.teams[bot.team].upgrades,
            nearestBotRef.inv.armor,
            this.teams[nearestBotRef.team].upgrades,
          );
          nearestBotRef.vx += knockDirX * 5;
          nearestBotRef.vz += knockDirZ * 5;
          nearestBotRef.vy = Math.max(nearestBotRef.vy, 3.5);
          this.damageBot(nearestBotRef, dmg, bot.name, bot.team);
        }
      }

      bot.vy -= GRAVITY * dt;
      const move = this.moveWithCollision(bot.x, bot.y, bot.z, bot.vx * dt, bot.vy * dt, bot.vz * dt, 0.3, 1.72, false);
      const stepDist = Math.hypot(move.x - bot.x, move.z - bot.z);
      bot.x = move.x;
      bot.y = move.y;
      bot.z = move.z;
      bot.onGround = move.onGround;
      if (move.hitY) bot.vy = 0;

      if (bot.y < VOID_Y) {
        this.damageBot(bot, 999, 'Void', null);
        continue;
      }

      // Update bot 3D visual rig
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      bot.walkPhase += stepDist * 3.8;
      const swing = Math.sin(bot.walkPhase) * 0.55;
      bot.rig.leftLeg.rotation.x = swing;
      bot.rig.rightLeg.rotation.x = -swing;
      bot.rig.leftArm.rotation.x = -swing * 0.7;
      bot.rig.rightArm.rotation.x = bot.swingAnim > 0 ? -Math.sin(bot.swingAnim * Math.PI) * 1.45 : swing * 0.7;

      // Hit flash (only mutate materials on active/transition frames)
      if (bot.hitFlash > 0) {
        bot.hitFlash -= dt;
        if (!bot.hitFlashActive) {
          bot.hitFlashActive = true;
          for (let mIdx = 0; mIdx < bot.rig.hitFlashMats.length; mIdx++) {
            bot.rig.hitFlashMats[mIdx].emissive.setHex(0xffffff).multiplyScalar(0.55);
          }
        }
      } else if (bot.hitFlashActive) {
        bot.hitFlashActive = false;
        for (let mIdx = 0; mIdx < bot.rig.hitFlashMats.length; mIdx++) {
          bot.rig.hitFlashMats[mIdx].emissive.setHex(0x000000);
        }
      }

      if (bot.lastArmor !== bot.inv.armor || bot.lastSword !== bot.inv.sword) {
        bot.lastArmor = bot.inv.armor;
        bot.lastSword = bot.inv.sword;
        applyArmorColorToBot(bot.rig, bot.inv.armor, bot.inv.sword);
      }
    }
  }

  private botAutoBuy(bot: BotEntity) {
    // Simple realistic Bed Wars bot buying priority
    const tryList = ['iron_sword', 'iron_armor', 'stone_sword', 'chain_armor', 'wool'];
    for (const id of tryList) {
      const res = applyShopPurchase(bot.inv, id);
      if (res.ok) {
        bot.inv = res.inv;
        return;
      }
    }
    if (bot.inv.diamond >= 4 && this.teams[bot.team].upgrades.sharpness === 0) {
      const u = applyTeamUpgrade(bot.inv, this.teams[bot.team].upgrades, 'sharpness');
      if (u.ok) {
        bot.inv = u.inv;
        this.teams[bot.team].upgrades = u.upgrades;
      }
    } else if (bot.inv.diamond >= 2 && this.teams[bot.team].upgrades.protection < 2) {
      const u = applyTeamUpgrade(bot.inv, this.teams[bot.team].upgrades, 'protection');
      if (u.ok) {
        bot.inv = u.inv;
        this.teams[bot.team].upgrades = u.upgrades;
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.kind === 'arrow' || pr.kind === 'pearl') {
        pr.vy -= 14 * dt;
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      pr.mesh.rotation.y += dt * 4;

      const hitBlock = this.world.has(pr.x, pr.y, pr.z);
      let hitBot: BotEntity | null = null;
      for (const b of this.bots) {
        if (!b.alive || b.team === pr.ownerTeam) continue;
        if (Math.hypot(b.x - pr.x, b.z - pr.z) < 0.85 && pr.y > b.y && pr.y < b.y + 1.9) {
          hitBot = b;
          break;
        }
      }

      if (hitBlock || hitBot || pr.life <= 0) {
        if (pr.kind === 'fireball') {
          this.explodeFireball(pr.x, pr.y, pr.z, pr.ownerTeam);
        } else if (pr.kind === 'pearl' && pr.ownerId === 'player' && this.pAlive) {
          this.px = pr.x;
          this.py = Math.max(pr.y + 0.3, this.world.groundTopAt(pr.x, pr.z, pr.y + 2) ?? pr.y + 0.3);
          this.pz = pr.z;
          this.pvy = 0;
          this.spawnParticles(this.px, this.py + 0.8, this.pz, 0x14b8a6, 16, 4.5);
          sfx.playPearl();
        } else if (pr.kind === 'arrow' && hitBot) {
          this.damageBot(hitBot, 5.5, pr.ownerId === 'player' ? 'You' : 'Archer', pr.ownerTeam);
          sfx.playHitEnemy(false);
        }
        pr.mesh.visible = false;
        this.projectilePool[pr.kind].push(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private explodeFireball(x: number, y: number, z: number, ownerTeam: TeamId) {
    sfx.playExplosion();
    this.spawnParticles(x, y, z, 0xf97316, 26, 8.5);
    this.spawnParticles(x, y, z, 0xfacc15, 14, 6.2);
    this.pTrauma = Math.min(1, this.pTrauma + 0.5);

    // Destroy wool/planks within radius 2.6 (never obsidian or beds or protected terrain!)
    const r = 2;
    let changed = false;
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          const bx = Math.floor(x) + dx;
          const by = Math.floor(y) + dy;
          const bz = Math.floor(z) + dz;
          const entry = this.world.get(bx, by, bz);
          if (!entry || entry.protected || isBedBlock(entry.type)) continue;
          if (entry.type === 'obsidian' || entry.type === 'endstone') continue;
          this.world.remove(bx, by, bz);
          changed = true;
        }
      }
    }
    if (changed) this.rebuildVoxelMeshes();

    // Knockback & splash damage
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const dist = Math.hypot(bot.x - x, bot.y + 0.8 - y, bot.z - z);
      if (dist < 4.5) {
        const power = (1 - dist / 4.5);
        bot.vx += ((bot.x - x) / Math.max(0.2, dist)) * 12 * power;
        bot.vz += ((bot.z - z) / Math.max(0.2, dist)) * 12 * power;
        bot.vy = Math.max(bot.vy, 7.2 * power);
        if (bot.team !== ownerTeam) {
          this.damageBot(bot, 7 * power, 'Fireball', ownerTeam);
        }
      }
    }
  }

  private updateParticles(dt: number) {
    if (this.activeParticleCount === 0) return;
    let anyChange = false;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChange = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.activeParticleCount = Math.max(0, this.activeParticleCount - 1);
        _mat4.makeTranslation(0, -999, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
      const s = PARTICLE_BASE_SIZE * p.scale * (1 - p.life / p.maxLife);
      _vec3.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _mat4.compose(_vec3, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    if (anyChange) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.activeParticleCount > 0 && this.particleMesh.boundingSphere) {
        const cx = (minX + maxX) * 0.5;
        const cy = (minY + maxY) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        this.particleMesh.boundingSphere.center.set(cx, cy, cz);
        this.particleMesh.boundingSphere.radius = Math.hypot(maxX - cx, maxY - cy, maxZ - cz) + 0.5;
      }
    }
    this.particleMesh.visible = this.activeParticleCount > 0;
  }

  private updateViewModel(dt: number) {
    const vm = this.viewModel;
    vm.swordGroup.visible = this.pActiveSlot === 1;
    vm.pickGroup.visible = this.pActiveSlot === 2 && this.pInv.pickaxe !== 'none';
    vm.blockGroup.visible = this.pActiveSlot === 3 && (this.pInv.wool + this.pInv.planks + this.pInv.endstone + this.pInv.obsidian) > 0;
    vm.fireballGroup.visible = this.pActiveSlot === 4 && this.pInv.fireballs > 0;
    vm.appleGroup.visible = this.pActiveSlot === 5 && (this.pInv.goldenApples > 0 || this.pInv.healthPotions > 0);
    vm.pearlGroup.visible = this.pActiveSlot === 6 && this.pInv.enderPearls > 0;
    vm.stickGroup.visible = this.pActiveSlot === 7 && this.pInv.hasKbStick;
    vm.bowGroup.visible = this.pActiveSlot === 8 && this.pInv.hasBow;

    // Color sword blade & pickaxe head only when tier changes
    if (this.lastVmSword !== this.pInv.sword) {
      this.lastVmSword = this.pInv.sword;
      const sMat = vm.swordBlade.material as THREE.MeshLambertMaterial;
      if (this.pInv.sword === 'wood') sMat.color.setHex(0xb47b44);
      else if (this.pInv.sword === 'stone') sMat.color.setHex(0x94a3b8);
      else if (this.pInv.sword === 'iron') sMat.color.setHex(0xf1f5f9);
      else sMat.color.setHex(0x22d3ee);
    }

    if (this.lastVmPick !== this.pInv.pickaxe) {
      this.lastVmPick = this.pInv.pickaxe;
      const pMat = vm.pickHead.material as THREE.MeshLambertMaterial;
      if (this.pInv.pickaxe === 'wood') pMat.color.setHex(0xb47b44);
      else if (this.pInv.pickaxe === 'stone') pMat.color.setHex(0x94a3b8);
      else if (this.pInv.pickaxe === 'iron') pMat.color.setHex(0xf1f5f9);
      else pMat.color.setHex(0x22d3ee);
    }

    // Walk bob & attack swing
    const bobX = Math.sin(this.pWalkDist * 2.2) * 0.025;
    const bobY = Math.abs(Math.cos(this.pWalkDist * 2.2)) * 0.022;
    const swing = Math.sin(this.pSwingAnim * Math.PI);
    vm.root.position.set(0.46 + bobX - swing * 0.14, -0.38 - bobY + swing * 0.06, -0.68 - swing * 0.12);
    vm.root.rotation.set(-swing * 0.72, -swing * 0.28, -swing * 0.35);
    void dt;
  }

  private scheduleNextTick() {
    if (this.disposed || this.tickScheduled) return;
    this.tickScheduled = true;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private isSphereOccluded(targetCenter: THREE.Vector3, targetRadius: number, skipOccluderIdx: number): boolean {
    const camPos = this.camera.position;
    _dirToTgt.subVectors(targetCenter, camPos);
    const dT = _dirToTgt.length();
    if (dT < 14) return false;
    _dirToTgt.divideScalar(dT);

    for (let i = 0; i < this.occluders.length; i++) {
      if (i === skipOccluderIdx) continue;
      const occ = this.occluders[i];
      if (camPos.y > occ.topY + 2.5) continue;

      _toOcc.set(occ.x - camPos.x, occ.y - camPos.y, occ.z - camPos.z);
      const dOSq = _toOcc.lengthSq();
      const minOccD = occ.radius + 1.5;
      if (dOSq <= minOccD * minOccD) continue;

      const proj = _toOcc.dot(_dirToTgt);
      if (proj <= 0 || proj >= dT - targetRadius - occ.radius) continue;

      const perpSq = Math.max(0, dOSq - proj * proj);
      const ratio = dT / proj;
      const occRadiusAtT = occ.radius * ratio;
      const offsetAtT = Math.sqrt(perpSq) * ratio;
      if (offsetAtT + targetRadius < occRadiusAtT) {
        return true;
      }
    }
    return false;
  }

  private updateVisibility(force = false) {
    this.visThrottleFrame++;
    if (!force && this.visThrottleFrame % 3 !== 0) {
      return;
    }

    this.camera.updateMatrixWorld();
    _projScreenMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMat);

    const camPos = this.camera.position;
    const camX = camPos.x;
    const camZ = camPos.z;
    const runOcclusion = this.occlusionFrame % OCCLUSION_CHECK_INTERVAL === 0;
    this.occlusionFrame++;

    let visibleIslands = 0;
    let frustumCulled = 0;

    // Reset team base silhouette tracking (base islands 78..120u render as 2-triangle base silhouettes; >120u culled)
    this.baseSilhouetted.red = false;
    this.baseSilhouetted.blue = false;
    this.baseSilhouetted.yellow = false;
    this.baseSilhouetted.green = false;

    // 1. Merged Island Slab Groups: frustum + distance (>120u cull) + far Sky-Ship silhouette swap (70..78u hysteresis)
    for (let i = 0; i < this.islandGroups.length; i++) {
      const isl = this.world.islandColliders[i];
      const dx = isl.cx - camX;
      const dz = isl.cz - camZ;
      const distSq = dx * dx + dz * dz;
      const radius = isl.kind === 'center' ? 22 : isl.kind === 'base' ? 13 : 5;
      const maxEdgeDist = isl.kind === 'diamond' ? 92 : 120 + radius;

      if (distSq > maxEdgeDist * maxEdgeDist) {
        this.islandGroups[i].visible = false;
        if (isl.team) {
          this.shipIsBb[isl.team] = true;
          this.baseSilhouetted[isl.team] = true;
        }
        frustumCulled++;
        continue;
      }

      if (isl.kind === 'base' && isl.team) {
        const wasBb = this.shipIsBb[isl.team];
        const useBb = wasBb ? distSq > 4900 : distSq > 6084; // hysteresis: >78u -> billboard, <70u -> 3D ship
        this.shipIsBb[isl.team] = useBb;
        this.baseSilhouetted[isl.team] = useBb;
        if (useBb) {
          this.islandGroups[i].visible = false;
          continue;
        }
      }

      const vis = _frustum.intersectsBox(this.islandBoxes[i]);
      this.islandGroups[i].visible = vis;
      if (vis) visibleIslands++;
      else frustumCulled++;
    }

    // 2. Landmark Near-3D (<25u) <-> 2-Triangle Billboard (>30u hysteresis, <=130u) <-> Culled (>130u)
    let near3dCount = 0;
    let billboardCount = 0;
    let culledLandmarkCount = 0;

    // Reset team mast billboard counts before populating
    const mastBbCounts: Record<TeamId, number> = { red: 0, blue: 0, yellow: 0, green: 0 };

    const propKinds: Array<Exclude<LandmarkKind, 'ship'>> = ['pagoda', 'shipMast', 'pine', 'crystal'];
    for (let ki = 0; ki < propKinds.length; ki++) {
      const kind = propKinds[ki];
      const list = this.landmarksByKind[kind];
      const bbState = this.landmarkIsBb[kind];
      const nearMesh = this.landmark3dMeshes[kind];
      const bbMesh = kind === 'shipMast' ? undefined : this.billboardMeshes[kind];
      let nCount = 0;
      let bCount = 0;

      for (let i = 0; i < list.length; i++) {
        const lm = list[i];
        const dx = camX - lm.x;
        const dz = camZ - lm.z;
        const distSq = dx * dx + dz * dz;

        // Match Diamond island cull distance (92u) so crystals never float in the sky after their island culls
        const isDiamondCrystal =
          kind === 'crystal' &&
          Math.abs(lm.x) > 34 &&
          Math.abs(lm.x) < 52 &&
          Math.abs(lm.z) > 34 &&
          Math.abs(lm.z) < 52;
        if (distSq > (isDiamondCrystal ? 8464 : 14400)) {
          culledLandmarkCount++;
          continue;
        }

        // Skip individual sub-landmarks on distant Sky-Ships already rendered as a single ship silhouette
        if (Math.abs(lm.x) > 48 || Math.abs(lm.z) > 48) {
          let tid: TeamId;
          if (lm.x > 48) tid = 'red';
          else if (lm.x < -48) tid = 'blue';
          else if (lm.z < -48) tid = 'yellow';
          else tid = 'green';
          if (this.baseSilhouetted[tid]) {
            culledLandmarkCount++;
            continue;
          }
        }

        const wasBb = bbState[i];
        const useBb = wasBb ? distSq >= 625 : distSq > 900; // hysteresis: >30u -> billboard, <25u -> 3D
        bbState[i] = useBb;

        if (!useBb) {
          if (nearMesh) {
            _sphere.center.set(lm.x, lm.y + lm.bbH * 0.45, lm.z);
            _sphere.radius = Math.max(lm.bbW, lm.bbH) * 0.65;
            if (_frustum.intersectsSphere(_sphere)) {
              _vec3.set(lm.x, lm.y, lm.z);
              _euler.set(0, lm.rotY, 0);
              _quat.setFromEuler(_euler);
              _scale.set(lm.scale, lm.scale, lm.scale);
              _mat4.compose(_vec3, _quat, _scale);
              nearMesh.setMatrixAt(nCount, _mat4);
              if (kind === 'shipMast' && this.shipMastSailMesh) {
                this.shipMastSailMesh.setMatrixAt(nCount, _mat4);
                _color.setHex(lm.colorHex ?? 0x3b82f6);
                this.shipMastSailMesh.setColorAt(nCount, _color);
              }
              nCount++;
              near3dCount++;
            } else {
              frustumCulled++;
            }
          }
        } else {
          const targetBbMesh =
            kind === 'shipMast'
              ? this.billboardMeshes[`mast_${lm.team ?? 'blue'}` as BillboardKind]
              : bbMesh;
          if (targetBbMesh) {
            const drawY = lm.y + 0.03;
            _sphere.center.set(lm.x, drawY + lm.bbH * 0.5, lm.z);
            _sphere.radius = Math.max(lm.bbW, lm.bbH) * 0.6;
            if (_frustum.intersectsSphere(_sphere)) {
              const yaw = Math.atan2(dx, dz);
              _vec3.set(lm.x, drawY, lm.z);
              _euler.set(0, yaw, 0);
              _quat.setFromEuler(_euler);
              _scale.set(lm.bbW, lm.bbH, 1);
              _mat4.compose(_vec3, _quat, _scale);
              if (kind === 'shipMast') {
                const tid = lm.team ?? 'blue';
                const idx = mastBbCounts[tid];
                targetBbMesh.setMatrixAt(idx, _mat4);
                mastBbCounts[tid] = idx + 1;
              } else {
                targetBbMesh.setMatrixAt(bCount, _mat4);
                bCount++;
              }
              billboardCount++;
            } else {
              frustumCulled++;
            }
          }
        }
      }

      if (nearMesh) {
        nearMesh.count = nCount;
        nearMesh.visible = nCount > 0;
        if (nCount > 0) nearMesh.instanceMatrix.needsUpdate = true;
      }
      if (kind === 'shipMast' && this.shipMastSailMesh) {
        this.shipMastSailMesh.count = nCount;
        this.shipMastSailMesh.visible = nCount > 0;
        if (nCount > 0) {
          this.shipMastSailMesh.instanceMatrix.needsUpdate = true;
          if (this.shipMastSailMesh.instanceColor) this.shipMastSailMesh.instanceColor.needsUpdate = true;
        }
      }
      if (bbMesh) {
        bbMesh.count = bCount;
        bbMesh.visible = bCount > 0;
        if (bCount > 0) bbMesh.instanceMatrix.needsUpdate = true;
      }
    }

    for (let ti = 0; ti < TEAM_ORDER.length; ti++) {
      const tid = TEAM_ORDER[ti];
      const mastMesh = this.billboardMeshes[`mast_${tid}` as BillboardKind];
      if (mastMesh) {
        const cnt = mastBbCounts[tid];
        mastMesh.count = cnt;
        mastMesh.visible = cnt > 0;
        if (cnt > 0) mastMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Distant Sky-Ship silhouettes (2-triangle billboard when shipIsBb is active and <=120u; >120u culled)
    const shipBbCounts: Record<TeamId, number> = { red: 0, blue: 0, yellow: 0, green: 0 };
    const shipList = this.landmarksByKind.ship;
    for (let i = 0; i < shipList.length; i++) {
      const lm = shipList[i];
      const tid = lm.team ?? 'blue';
      const dx = camX - lm.x;
      const dz = camZ - lm.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 14400) {
        culledLandmarkCount++;
        continue;
      }
      if (this.shipIsBb[tid]) {
        const drawY = lm.y - lm.bbH * 0.30 + 0.03;
        _sphere.center.set(lm.x, drawY + lm.bbH * 0.5, lm.z);
        _sphere.radius = lm.bbW * 0.6;
        if (_frustum.intersectsSphere(_sphere)) {
          const shipMesh = this.billboardMeshes[`ship_${tid}` as BillboardKind];
          if (shipMesh) {
            const yaw = Math.atan2(dx, dz);
            _vec3.set(lm.x, drawY, lm.z);
            _euler.set(0, yaw, 0);
            _quat.setFromEuler(_euler);
            _scale.set(lm.bbW, lm.bbH, 1);
            _mat4.compose(_vec3, _quat, _scale);
            shipMesh.setMatrixAt(shipBbCounts[tid], _mat4);
            shipBbCounts[tid]++;
            billboardCount++;
          }
        } else {
          frustumCulled++;
        }
      }
    }
    for (let ti = 0; ti < TEAM_ORDER.length; ti++) {
      const tid = TEAM_ORDER[ti];
      const shipMesh = this.billboardMeshes[`ship_${tid}` as BillboardKind];
      if (shipMesh) {
        const cnt = shipBbCounts[tid];
        shipMesh.count = cnt;
        shipMesh.visible = cnt > 0;
        if (cnt > 0) shipMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 3. NPCs (frustum + distance cull + hide when distant base is silhouetted)
    for (let i = 0; i < this.npcGroups.length; i++) {
      const npc = this.npcGroups[i];
      if (
        this.baseSilhouetted[npc.team] ||
        !_frustum.intersectsSphere(npc.sphere) ||
        npc.sphere.center.distanceToSquared(camPos) > 6400
      ) {
        npc.group.visible = false;
        frustumCulled++;
        continue;
      }
      if (runOcclusion) {
        npc.occluded = this.isSphereOccluded(npc.sphere.center, npc.sphere.radius, -1);
      }
      npc.group.visible = !npc.occluded;
    }

    // 4. Team beds (frustum + far-range cull + hide when distant base is silhouetted)
    for (let ti = 0; ti < TEAM_ORDER.length; ti++) {
      const tid = TEAM_ORDER[ti];
      const bed = this.bedMeshes.get(tid);
      if (!bed) continue;
      if (!this.teams[tid].bedAlive || this.baseSilhouetted[tid]) {
        bed.visible = false;
        continue;
      }
      _sphere.set(bed.position, 1.4);
      if (!_frustum.intersectsSphere(_sphere) || _sphere.center.distanceToSquared(camPos) > 6400) {
        bed.visible = false;
        frustumCulled++;
        continue;
      }
      if (runOcclusion) {
        this.bedOccluded.set(tid, this.isSphereOccluded(_sphere.center, 1.2, ti + 1));
      }
      bed.visible = !this.bedOccluded.get(tid);
    }

    // 5. Alive bots (frustum + >120u cull + occlusion + 1-mesh LOD >=10m)
    const isPlaying = this.phase === 'playing';
    for (let i = 0; i < this.bots.length; i++) {
      const bot = this.bots[i];
      if (!bot.alive) {
        bot.rig.root.visible = false;
        continue;
      }
      const bdx = bot.x - camX;
      const bdz = bot.z - camZ;
      const bDistSq = bdx * bdx + bdz * bdz;
      if (bDistSq > 14400) {
        bot.rig.root.visible = false;
        frustumCulled++;
        continue;
      }
      _sphere.center.set(bot.x, bot.y + 1.0, bot.z);
      _sphere.radius = 1.3;
      if (!_frustum.intersectsSphere(_sphere)) {
        bot.rig.root.visible = false;
        frustumCulled++;
        continue;
      }
      if (runOcclusion) {
        bot.occluded = this.isSphereOccluded(_sphere.center, 1.1, -1);
      }
      const vis = !bot.occluded;
      bot.rig.root.visible = vis;
      if (vis) {
        const articulated = bDistSq < 25; // <5m full animated limbs; >=5m complete 1-draw-call trooper LOD
        bot.rig.bodyGroup.visible = articulated;
        bot.rig.lodMesh.visible = !articulated;
        if (articulated) {
          bot.rig.armorOverlay.visible = bot.inv.armor !== 'leather';
        }
        const showOverhead = isPlaying && bot.team !== PLAYER_TEAM && bDistSq < 196;
        bot.rig.nameSprite.visible = showOverhead;
        bot.rig.hpBarGroup.visible = isPlaying && bDistSq < 196 && bot.hp < bot.maxHp;
        if (bot.rig.hpBarGroup.visible) {
          const ratio = Math.max(0.01, bot.hp / bot.maxHp);
          bot.rig.hpBarFill.scale.x = ratio;
          bot.rig.hpBarFill.position.x = -(1 - ratio) * 0.45;
          bot.rig.hpBarGroup.lookAt(camPos);
        }
      }
    }

    // 6. Fake baked ground shadow decals (1 batched InstancedMesh for static props, near bots & player)
    let shCount = 0;
    if (this.shadowDecalMesh) {
      _quat.identity();
      const staticShadows = this.world.staticShadows;
      for (let i = 0; i < staticShadows.length && shCount < this.shadowDecalCapacity; i++) {
        const sh = staticShadows[i];
        const dx = sh.x - camX;
        const dz = sh.z - camZ;
        if (dx * dx + dz * dz > 3025) continue; // < 55u
        _sphere.center.set(sh.x, sh.y, sh.z);
        _sphere.radius = sh.sx * 0.6;
        if (!_frustum.intersectsSphere(_sphere)) continue;
        _vec3.set(sh.x, sh.y, sh.z);
        _scale.set(sh.sx, 1, sh.sz);
        _mat4.compose(_vec3, _quat, _scale);
        this.shadowDecalMesh.setMatrixAt(shCount++, _mat4);
      }

      // Near alive bots contact shadows
      for (let i = 0; i < this.bots.length && shCount < this.shadowDecalCapacity; i++) {
        const bot = this.bots[i];
        if (!bot.alive || !bot.rig.root.visible) continue;
        const dx = bot.x - camX;
        const dz = bot.z - camZ;
        if (dx * dx + dz * dz > 1024) continue;
        const gTop = this.world.groundTopAtBox(bot.x - 0.28, bot.z - 0.28, bot.x + 0.28, bot.z + 0.28, bot.y + 0.5);
        if (gTop !== null && bot.y - gTop < 4.5) {
          const s = Math.max(0.45, 1.35 - Math.max(0, bot.y - gTop) * 0.18);
          _vec3.set(bot.x, gTop + 0.03, bot.z);
          _scale.set(s, 1, s);
          _mat4.compose(_vec3, _quat, _scale);
          this.shadowDecalMesh.setMatrixAt(shCount++, _mat4);
        }
      }

      // Player grounded shadow decal under feet
      if (this.phase === 'playing' && this.pAlive && shCount < this.shadowDecalCapacity) {
        const pgTop = this.world.groundTopAtBox(this.px - PLAYER_HALF_W, this.pz - PLAYER_HALF_W, this.px + PLAYER_HALF_W, this.pz + PLAYER_HALF_W, this.py + 0.5);
        if (pgTop !== null && this.py - pgTop < 5.0) {
          const s = Math.max(0.55, 1.5 - Math.max(0, this.py - pgTop) * 0.16);
          _vec3.set(this.px, pgTop + 0.03, this.pz);
          _scale.set(s, 1, s);
          _mat4.compose(_vec3, _quat, _scale);
          this.shadowDecalMesh.setMatrixAt(shCount++, _mat4);
        }
      }

      this.shadowDecalMesh.count = shCount;
      this.shadowDecalMesh.visible = shCount > 0;
      if (shCount > 0) this.shadowDecalMesh.instanceMatrix.needsUpdate = true;
    }

    this.renderStatsSnapshot.visibleIslands = visibleIslands;
    this.renderStatsSnapshot.near3dLandmarks = near3dCount;
    this.renderStatsSnapshot.billboardLandmarks = billboardCount;
    this.renderStatsSnapshot.culledLandmarks = culledLandmarkCount;
    this.renderStatsSnapshot.shadowDecals = shCount;
    this.renderStatsSnapshot.frustumCulledObjects = frustumCulled;
  }

  private tick = () => {
    this.tickScheduled = false;
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    const nowSec = now / 1000;

    // Gentle instanced cloud drift & spinning shrine crystals
    for (let i = 0; i < this.cloudData.length; i++) {
      const c = this.cloudData[i];
      c.x += dt * c.speed;
      if (c.x > 125) c.x = -125;
    }
    this.updateCloudMatrices();

    const camX = this.camera.position.x;
    const camZ = this.camera.position.z;
    for (let i = 0; i < this.crystalPlacements.length; i++) {
      const cp = this.crystalPlacements[i];
      const dx = cp.x - camX;
      const dz = cp.z - camZ;
      const distSq = dx * dx + dz * dz;
      const isDiaCrystal = Math.abs(cp.x) > 34 && Math.abs(cp.x) < 52 && Math.abs(cp.z) > 34 && Math.abs(cp.z) < 52;
      const hideCrystal = distSq > (isDiaCrystal ? 8464 : 14400) || (cp.team !== undefined && this.baseSilhouetted[cp.team]);
      if (hideCrystal) {
        _vec3.set(cp.x, -999, cp.z);
        _quat.identity();
        _scale.set(0, 0, 0);
      } else {
        _vec3.set(cp.x, cp.baseY + Math.sin(nowSec * 2.1 + cp.phase) * 0.24, cp.z);
        _euler.set(0, nowSec * 1.35 + cp.phase, 0);
        _quat.setFromEuler(_euler);
        _scale.set(cp.scale, cp.scale, cp.scale);
      }
      _mat4.compose(_vec3, _quat, _scale);
      this.crystalMesh.setMatrixAt(i, _mat4);
    }
    this.crystalMesh.instanceMatrix.needsUpdate = true;

    // Distance-cull NPC floating label sprites beyond 14m
    for (let i = 0; i < this.npcLabels.length; i++) {
      const lbl = this.npcLabels[i];
      const p = lbl.parent;
      if (p) {
        const dx = p.position.x - camX;
        const dz = p.position.z - camZ;
        lbl.visible = dx * dx + dz * dz < 196;
      }
    }

    if (this.phase === 'title') {
      // Smooth orbital flyover showing the 44x44 Center island & 4x 26x26 base islands @ 68 distance
      this.titleAngle += dt * 0.1;
      const r = 88;
      const tCamX = Math.sin(this.titleAngle) * r;
      const tCamZ = Math.cos(this.titleAngle) * r;
      this.camera.position.set(tCamX, 34 + Math.sin(this.titleAngle * 1.5) * 4, tCamZ);
      this.camera.lookAt(0, 2, 0);
    } else if (this.phase === 'playing') {
      if (this.pHitstop > 0) {
        this.pHitstop -= dt;
      } else if (!this.shopOpen) {
        this.matchTimeSec += dt;
        this.updateGenerators(dt);
        this.updatePlayer(dt);
        this.updateBots(dt);
        this.updateProjectiles(dt);
        this.updatePickups(dt, nowSec);
      } else {
        // World stays alive behind shop (just keep pickups spinning softly)
        this.updatePickups(dt, nowSec);
      }

      this.updateParticles(dt);
      this.updateViewModel(dt);

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) this.activeBanner = null;
      }

      // First-person camera with decaying trauma shake
      const shake = this.pTrauma * this.pTrauma * 0.08;
      const sx = (Math.random() * 2 - 1) * shake;
      const sy = (Math.random() * 2 - 1) * shake;
      this.camera.position.set(this.px + sx, this.py + this.pEyeOffset + sy, this.pz);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.pYaw + sx * 0.4;
      this.camera.rotation.x = this.pPitch + sy * 0.4;
      this.camera.rotation.z = 0;

      // Dynamic subtle sprint FOV kick
      const isSprintingNow = (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) && this.keys.has('KeyW') && !this.isPlayerCrouching();
      const targetFov = isSprintingNow ? 77 : 72;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
        this.camera.updateProjectionMatrix();
      }

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.1) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
    } else if (this.phase === 'gameover') {
      this.updateParticles(dt);
      this.titleAngle += dt * 0.18;
      this.camera.position.set(Math.sin(this.titleAngle) * 82, 30, Math.cos(this.titleAngle) * 82);
      this.camera.lookAt(0, 2, 0);
    }

    this.skyDome.position.copy(this.camera.position);
    this.updateVisibility();
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  private emitHud() {
    const botSummary = [
      {
        id: 'player',
        name: 'You',
        team: PLAYER_TEAM,
        alive: this.pAlive,
        kills: this.pKills,
        bedsBroken: this.pBedsBroken,
        isPlayer: true,
      },
      ...this.bots.map((b) => ({
        id: b.id,
        name: b.name,
        team: b.team,
        alive: b.alive,
        kills: b.kills,
        bedsBroken: b.bedsBroken,
      })),
    ];

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      matchTimeSec: this.matchTimeSec,
      hp: this.pHp,
      maxHp: this.pMaxHp,
      absorptionHp: this.pAbsorption,
      alive: this.pAlive,
      respawnTimer: this.pRespawnTimer,
      activeSlot: this.pActiveSlot,
      inventory: { ...this.pInv },
      teams: TEAM_ORDER.map((id) => ({ ...this.teams[id], upgrades: { ...this.teams[id].upgrades } })),
      kills: this.pKills,
      finalKills: this.pFinalKills,
      bedsBroken: this.pBedsBroken,
      damageTaken: Math.round(this.pDamageTaken),
      bestWins: this.bestWins,
      victory: this.victory,
      eliminatedReason: this.eliminatedReason,
      shopOpen: this.shopOpen,
      scoreboardOpen: this.scoreboardOpen,
      muted: sfx.muted,
      sneaking: this.isPlayerCrouching(),
      sprinting: (this.keys.has('ControlLeft') || this.keys.has('ControlRight')) && this.keys.has('KeyW') && !this.isPlayerCrouching(),
      pointerLocked: this.pointerLocked,
      target: this.pTarget,
      banner: this.activeBanner,
      recentKills: this.feed,
      playerPos: { x: Math.round(this.px), y: Math.round(this.py), z: Math.round(this.pz) },
      nearNpc: this.pNearNpc,
      botSummary,
      damageFlash: this.pDamageFlash,
      hitMarker: this.pHitMarker > 0,
    });
  }

  getShopCatalog() {
    return SHOP_ITEMS;
  }

  getRenderStats() {
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      pixelRatio: this.renderer.getPixelRatio(),
      ...this.renderStatsSnapshot,
    };
  }

  dispose() {
    this.disposed = true;
    this.tickScheduled = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
    this.exitPointerLock();
    this.disposeIslands();
    this.scene.remove(this.crystalMesh);
    this.crystalMesh.dispose();
    this.landmarkAssets.dispose();
    this.placedBlocksMesh.dispose();
    for (const m of Object.values(this.pickupMeshes)) m.dispose();
    this.cloudMesh.dispose();
    this.cloudMat.dispose();
    this.particleMesh.dispose();
    this.particleMat.dispose();
    for (const g of Object.values(this.projectileGeos)) g.dispose();
    for (const m of Object.values(this.projectileMats)) m.dispose();
    this.materials.dispose();
    this.boxGeo.dispose();
    delete (this.renderer.domElement as unknown as { __bedwarsEngine?: BedWarsEngine }).__bedwarsEngine;
    this.renderer.dispose();
  }
}
