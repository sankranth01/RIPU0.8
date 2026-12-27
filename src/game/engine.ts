import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { sfx } from './audio';
import {
  BotRig,
  ViewModelRig,
  applyArmorColorToBot,
  buildBedModel,
  buildBotModel,
  buildFirstPersonViewModel,
  buildNpcModel,
  buildPickupMesh,
  buildSkyDome,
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
import { MaterialBank, createMaterialBank } from './textures';
import {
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
  ResourceType,
  SHOP_ITEMS,
  TEAM_CONFIGS,
  TEAM_ORDER,
  TargetInfo,
  TeamId,
  TeamState,
  UpgradeId,
} from './types';
import { VoxelWorld, generateBedWarsWorld, isBedBlock, rayIntersectsAABB } from './world';

const PLAYER_HALF_W = 0.3;
const PLAYER_HEIGHT = 1.75;
const EYE_HEIGHT = 1.56;
const GRAVITY = 28;
const JUMP_VEL = 9.4;
const WALK_SPEED = 5.6;
const SPRINT_SPEED = 7.8;
const SNEAK_SPEED = 3.0;
const VOID_Y = -12;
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
  swingAnim: number;
  walkPhase: number;
  targetIslandIdx: number;
  rig: BotRig;
  koTimer: number;
}

interface PickupEntity {
  id: number;
  type: ResourceType;
  x: number;
  y: number;
  z: number;
  age: number;
  mesh: THREE.Object3D;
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
  color: THREE.Color;
}

// Pre-allocated scratch math helpers (zero GC inside render loop)
const _mat4 = new THREE.Matrix4();
const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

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

export class BedWarsEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: GameHudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bloomFailed = false;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private materials: MaterialBank;
  private world: VoxelWorld = new VoxelWorld();

  private voxelMeshes: Map<BlockType, THREE.InstancedMesh> = new Map();
  private bedMeshes: Map<TeamId, THREE.Group> = new Map();
  private cloudGroups: THREE.Group[] = [];
  private shrineCrystals: THREE.Object3D[] = [];
  private viewModel: ViewModelRig;
  private selectionBox: THREE.LineSegments;
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleState[] = [];
  private particleCursor = 0;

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
  private mouseRightPending = false;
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
  private disposed = false;
  private lastTime = 0;
  private hudEmitAccum = 0;
  private titleAngle = 0.35;

  private cleanupFns: Array<() => void> = [];

  constructor(container: HTMLElement, onHudUpdate: (snap: GameHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareGl();

    try {
      const saved = localStorage.getItem(BEST_WINS_KEY);
      if (saved) this.bestWins = Math.max(0, parseInt(saved, 10) || 0);
    } catch {
      // ignore storage errors
    }

    this.teams = this.createInitialTeams();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const initW = container.clientWidth || window.innerWidth;
    const initH = Math.max(1, container.clientHeight || window.innerHeight);
    this.renderer.setSize(initW, initH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.tabIndex = 0;
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x74b2eb);
    this.scene.fog = new THREE.Fog(0x9ccbf5, 92, 285);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.36;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(72, initW / initH, 0.1, 680);
    this.scene.add(this.camera);

    // Emissive selective bloom postprocessing pipeline (ACES tone-mapped)
    try {
      const composer = new EffectComposer(this.renderer);
      composer.setSize(initW, initH);
      composer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(initW * 0.5)), Math.max(1, Math.floor(initH * 0.5))),
        0.26, // strength: crisp glowing halo without washout
        0.34, // radius: tight selective falloff around emissive cores
        1.18, // threshold: strictly HDR emissive beacons/crystals/visors/cores
      );
      const outputPass = new OutputPass();
      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      this.composer = composer;
      this.bloomPass = bloomPass;
    } catch {
      this.composer = null;
      this.bloomPass = null;
    }

    // Lighting rig: warm sunlit key casting soft shadows + cool sky/ground hemisphere fill + crisp rim
    const hemi = new THREE.HemisphereLight(0xbde0ff, 0x3b583a, 0.56);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffecc7, 1.55);
    sun.position.set(52, 82, 46);
    sun.castShadow = true;
    const shSize = this.isSoftwareGl ? 1024 : 2048;
    sun.shadow.mapSize.width = shSize;
    sun.shadow.mapSize.height = shSize;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 210;
    sun.shadow.camera.left = -74;
    sun.shadow.camera.right = 74;
    sun.shadow.camera.top = 74;
    sun.shadow.camera.bottom = -74;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 3.5;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7cc4ff, 0.4);
    rim.position.set(-48, 28, -50);
    this.scene.add(rim);

    // Sky dome
    this.scene.add(buildSkyDome());

    // Procedural material library
    this.materials = createMaterialBank(this.renderer);

    // Voxel clouds floating gracefully around arena
    this.buildClouds();

    // Floating crystals atop Center Emerald & Diamond shrines
    this.buildShrineCrystals();

    // Pooled instanced particle ring buffer (160 cubes)
    const pGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const pMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, 160);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.count = 160;
    for (let i = 0; i < 160; i++) {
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
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeTranslation(0, -999, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // Selection wireframe outline around targeted voxel
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
    this.selectionBox = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.8 }),
    );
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
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xdce8f4,
      roughness: 0.98,
      metalness: 0.0,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    });
    const puffGeo = new THREE.BoxGeometry(1, 1, 1);
    const positions = [
      [-60, 26, -55],
      [48, 28, -42],
      [-45, 31, 48],
      [58, 25, 38],
      [-15, -15, -62],
      [25, -18, 52],
      [68, -14, -8],
      [-70, -16, 12],
      [0, 34, -18],
      [18, 30, 14],
    ];
    for (let i = 0; i < positions.length; i++) {
      const g = new THREE.Group();
      const [px, py, pz] = positions[i];
      const w = 10 + (i % 3) * 4;
      const d = 6 + (i % 2) * 3;
      const main = new THREE.Mesh(puffGeo, cloudMat);
      main.scale.set(w, 2.2, d);
      g.add(main);
      const top = new THREE.Mesh(puffGeo, cloudMat);
      top.scale.set(w * 0.58, 1.8, d * 0.6);
      top.position.set(1.5, 1.4, -0.5);
      g.add(top);
      g.position.set(px, py, pz);
      this.scene.add(g);
      this.cloudGroups.push(g);
    }
  }

  private buildShrineCrystals() {
    // Center emerald floating crystal
    const emMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 2.1,
      roughness: 0.12,
      metalness: 0.35,
      flatShading: true,
    });
    const emGroup = new THREE.Group();
    const emCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.92, 0), emMat);
    emCrystal.scale.y = 1.5;
    const emHalo = new THREE.Mesh(
      new THREE.TorusGeometry(1.55, 0.08, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0x34d399 }),
    );
    emHalo.rotation.x = Math.PI * 0.42;
    const emHalo2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.95, 0.05, 6, 16),
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7 }),
    );
    emHalo2.rotation.x = -Math.PI * 0.35;
    emHalo2.rotation.y = Math.PI * 0.25;
    emGroup.add(emCrystal, emHalo, emHalo2);
    emGroup.position.set(0.5, 11.4, 0.5);
    this.scene.add(emGroup);
    this.shrineCrystals.push(emGroup);

    // 4 Diamond island floating beacon crystals with glowing orbital rings
    const diaMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 2.0,
      roughness: 0.12,
      metalness: 0.4,
      flatShading: true,
    });
    for (const d of DIAMOND_ISLANDS) {
      const dg = new THREE.Group();
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), diaMat);
      c.scale.y = 1.4;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.05, 5, 12),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
      );
      ring.rotation.x = Math.PI * 0.4;
      dg.add(c, ring);
      dg.position.set(d.x + 0.5, 5.7, d.z + 0.5);
      this.scene.add(dg);
      this.shrineCrystals.push(dg);
    }

    // Add Shop & Upgrade NPC stalls on all 4 team bases (static scenic world landmarks)
    for (const tid of TEAM_ORDER) {
      const cfg = TEAM_CONFIGS[tid];
      const shopNpc = buildNpcModel('shop', tid, this.materials.contactShadowTex);
      shopNpc.position.set(cfg.shopNpcPos.x, cfg.shopNpcPos.y, cfg.shopNpcPos.z);
      // Face toward island center
      shopNpc.lookAt(cfg.islandCenter.x, cfg.shopNpcPos.y, cfg.islandCenter.z);
      this.scene.add(shopNpc);

      const upgNpc = buildNpcModel('upgrade', tid, this.materials.contactShadowTex);
      upgNpc.position.set(cfg.upgradeNpcPos.x, cfg.upgradeNpcPos.y, cfg.upgradeNpcPos.z);
      upgNpc.lookAt(cfg.islandCenter.x, cfg.upgradeNpcPos.y, cfg.islandCenter.z);
      this.scene.add(upgNpc);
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
    const rig = buildBotModel(team, name, this.materials.contactShadowTex);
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
    for (const p of this.pickups) {
      this.scene.remove(p.mesh);
    }
    this.pickups = [];
    for (const pr of this.projectiles) {
      this.scene.remove(pr.mesh);
    }
    this.projectiles = [];
  }

  private rebuildBeds() {
    for (const g of this.bedMeshes.values()) {
      this.scene.remove(g);
    }
    this.bedMeshes.clear();

    for (const tid of TEAM_ORDER) {
      const cfg = TEAM_CONFIGS[tid];
      const bed = buildBedModel(tid);
      bed.position.set(cfg.bedPos.x + 0.5, cfg.bedPos.y, cfg.bedPos.z + 0.5);
      // Align bed orientation along (dx, dz) toward spawn
      if (cfg.bedPos.dx === 0 && cfg.bedPos.dz === 1) bed.rotation.y = 0;
      else if (cfg.bedPos.dx === 0 && cfg.bedPos.dz === -1) bed.rotation.y = Math.PI;
      else if (cfg.bedPos.dx === 1 && cfg.bedPos.dz === 0) bed.rotation.y = Math.PI / 2;
      else bed.rotation.y = -Math.PI / 2;
      this.scene.add(bed);
      this.bedMeshes.set(tid, bed);
    }
  }

  private rebuildVoxelMeshes() {
    if (!this.world.dirty) return;
    this.world.dirty = false;

    const visible = this.world.getVisibleBlocks();
    const groups = new Map<BlockType, Array<{ x: number; y: number; z: number }>>();
    for (const v of visible) {
      let arr = groups.get(v.type);
      if (!arr) {
        arr = [];
        groups.set(v.type, arr);
      }
      arr.push(v);
    }

    // Remove meshes for types that are now empty or resize if needed
    for (const [type, mesh] of this.voxelMeshes.entries()) {
      const list = groups.get(type);
      if (!list || list.length === 0) {
        mesh.count = 0;
        mesh.visible = false;
      }
    }

    for (const [type, list] of groups.entries()) {
      let mesh = this.voxelMeshes.get(type);
      if (!mesh || mesh.instanceMatrix.count < list.length) {
        if (mesh) {
          this.scene.remove(mesh);
          mesh.dispose();
        }
        const capacity = Math.max(list.length + 64, 128);
        mesh = new THREE.InstancedMesh(this.boxGeo, this.materials.blocks[type], capacity);
        mesh.receiveShadow = true;
        mesh.castShadow = type !== 'forge_plate' && type !== 'lantern';
        this.scene.add(mesh);
        this.voxelMeshes.set(type, mesh);
      }
      mesh.visible = true;
      mesh.count = list.length;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        _mat4.makeTranslation(b.x + 0.5, b.y + 0.5, b.z + 0.5);
        mesh.setMatrixAt(i, _mat4);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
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
  }

  private spawnPickup(type: ResourceType, x: number, y: number, z: number) {
    // Limit loose pickups to keep arena clean & fast
    const sameCount = this.pickups.filter((p) => p.type === type && Math.hypot(p.x - x, p.z - z) < 2.5).length;
    if (sameCount >= (type === 'iron' ? 8 : type === 'gold' ? 4 : 3)) return;

    const mesh = buildPickupMesh(type);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.pickups.push({
      id: this.nextEntityId++,
      type,
      x: x + (Math.random() - 0.5) * 0.4,
      y,
      z: z + (Math.random() - 0.5) * 0.4,
      age: 0,
      mesh,
    });
  }

  private spawnParticles(x: number, y: number, z: number, colorHex: number, count = 10, speed = 4.2) {
    const col = new THREE.Color(colorHex);
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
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
      p.color.copy(col);
      this.particleMesh.setColorAt(this.particleCursor === 0 ? this.particles.length - 1 : this.particleCursor - 1, col);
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
    this.mouseRightPending = false;
    this.viewModel.root.visible = true;
    this.syncBodyState();
    this.renderer.domElement.focus();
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
    }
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
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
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
        this.mouseRightPending = true;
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
        // Multi-touch safe drag-to-aim anywhere on the open screen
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
      }
    };

    const onDoubleClick = () => {
      if (this.phase === 'playing' && !this.shopOpen && !this.pointerLocked) {
        this.requestPointerLock();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerId === this.lookPointerId) {
        this.lookPointerId = null;
        this.dragLookActive = false;
      }
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.mouseLeft = false;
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

  private handleSecondaryUse() {
    this.mouseRightPending = false;
    const eyeX = this.px;
    const eyeY = this.py + EYE_HEIGHT;
    const eyeZ = this.pz;
    const dir = this.getPlayerLookDir(_vec3);

    // Quick-open shop if looking directly at NPC within 4m
    if (this.pNearNpc && this.pActiveSlot !== 4 && this.pActiveSlot !== 5 && this.pActiveSlot !== 6) {
      const cfg = TEAM_CONFIGS[PLAYER_TEAM];
      const npcPos = this.pNearNpc === 'shop' ? cfg.shopNpcPos : cfg.upgradeNpcPos;
      const dx = npcPos.x - eyeX;
      const dz = npcPos.z - eyeZ;
      const dist = Math.hypot(dx, dz);
      const dot = (dx * dir.x + dz * dir.z) / Math.max(0.01, dist);
      if (dist < 4.0 && dot > 0.78) {
        this.toggleShop(true);
        return;
      }
    }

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

    // Otherwise try placing a block (works from Slot 3 or convenient auto-block placement!)
    const hit = this.world.raycast(eyeX, eyeY, eyeZ, dir.x, dir.y, dir.z, 5.5);
    if (hit) {
      const placeable = getPlaceableBlockType(this.pInv, PLAYER_TEAM);
      if (!placeable) return;
      const tx = hit.x + hit.nx;
      const ty = hit.y + hit.ny;
      const tz = hit.z + hit.nz;
      if (!this.world.canPlaceAt(tx, ty, tz)) return;

      // Prevent placing inside player's own bounding box
      const overlapPlayer =
        this.px + PLAYER_HALF_W > tx &&
        this.px - PLAYER_HALF_W < tx + 1 &&
        this.py + PLAYER_HEIGHT > ty &&
        this.py < ty + 1 &&
        this.pz + PLAYER_HALF_W > tz &&
        this.pz - PLAYER_HALF_W < tz + 1;
      if (overlapPlayer) return;

      this.world.set(tx, ty, tz, placeable.block, false, PLAYER_TEAM);
      this.pInv[placeable.key]--;
      this.pSwingAnim = 0.7;
      sfx.playPlaceBlock();
      this.spawnParticles(tx + 0.5, ty + 0.5, tz + 0.5, TEAM_CONFIGS[PLAYER_TEAM].hexInt, 5, 2.2);
      this.rebuildVoxelMeshes();
      this.emitHud();
    }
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
    let geo: THREE.BufferGeometry;
    let mat: THREE.Material;
    if (kind === 'fireball') {
      geo = new THREE.DodecahedronGeometry(0.28, 0);
      mat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 1.0, roughness: 0.25 });
    } else if (kind === 'pearl') {
      geo = new THREE.OctahedronGeometry(0.2, 1);
      mat = new THREE.MeshStandardMaterial({ color: 0x0f766e, emissive: 0x14b8a6, emissiveIntensity: 0.85, roughness: 0.15 });
    } else {
      geo = new THREE.BoxGeometry(0.1, 0.1, 0.65);
      mat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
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
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.age += dt;
      p.mesh.position.set(p.x, p.y + Math.sin(nowSec * 3.2 + p.id) * 0.14, p.z);
      p.mesh.rotation.y = nowSec * 1.9 + p.id;

      // Player auto-pickup
      if (this.pAlive && Math.hypot(this.px - p.x, this.pz - p.z) < 1.8 && Math.abs(this.py + 0.8 - p.y) < 2.2) {
        this.pInv[p.type]++;
        sfx.playPickup(p.type);
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
        continue;
      }

      // Bot auto-pickup
      let collected = false;
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (Math.hypot(bot.x - p.x, bot.z - p.z) < 1.8 && Math.abs(bot.y + 0.8 - p.y) < 2.2) {
          bot.inv[p.type]++;
          collected = true;
          break;
        }
      }
      if (collected || p.age > 90) {
        this.scene.remove(p.mesh);
        this.pickups.splice(i, 1);
      }
    }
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
  ): { x: number; y: number; z: number; onGround: boolean; hitY: boolean } {
    let nx = x;
    let ny = y;
    let nz = z;
    let onGround = false;
    let hitY = false;

    // X axis
    const tryX = x + dx;
    if (!this.world.isBoxColliding(tryX - halfW, y + 0.02, z - halfW, tryX + halfW, y + height, z + halfW)) {
      if (!preventEdgeDrop || this.world.groundTopAt(tryX, z, y + 0.5) !== null) {
        nx = tryX;
      }
    }

    // Z axis
    const tryZ = z + dz;
    if (!this.world.isBoxColliding(nx - halfW, y + 0.02, tryZ - halfW, nx + halfW, y + height, tryZ + halfW)) {
      if (!preventEdgeDrop || this.world.groundTopAt(nx, tryZ, y + 0.5) !== null) {
        nz = tryZ;
      }
    }

    // Y axis
    const tryY = y + dy;
    if (!this.world.isBoxColliding(nx - halfW, tryY, nz - halfW, nx + halfW, tryY + height, nz + halfW)) {
      ny = tryY;
    } else {
      hitY = true;
      if (dy < 0) {
        onGround = true;
        // Snap cleanly to top surface
        const top = this.world.groundTopAt(nx, nz, y + 0.4);
        if (top !== null && Math.abs(top - y) < 0.9) ny = top;
      }
    }

    return { x: nx, y: ny, z: nz, onGround, hitY };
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

    // Heal pool regen at home base
    const myCfg = TEAM_CONFIGS[PLAYER_TEAM];
    if (this.teams[PLAYER_TEAM].upgrades.healPool > 0 && Math.hypot(this.px - myCfg.islandCenter.x, this.pz - myCfg.islandCenter.z) < 8) {
      this.pHealTimer += dt;
      if (this.pHealTimer >= 1.8 && this.pHp < this.pMaxHp) {
        this.pHealTimer = 0;
        this.pHp = Math.min(this.pMaxHp, this.pHp + 1);
      }
    }

    // Movement input
    const fwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const sneaking = this.keys.has('KeyC');
    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && fwd > 0 && !sneaking;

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
      PLAYER_HEIGHT,
      sneaking && this.pOnGround,
    );

    const moved = Math.hypot(res.x - this.px, res.z - this.pz);
    this.px = res.x;
    this.py = res.y;
    this.pz = res.z;
    this.pOnGround = res.onGround;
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

    // Handle right-click queued action
    if (this.mouseRightPending) {
      this.handleSecondaryUse();
    }

    // Update target voxel & block mining (hold left mouse)
    this.updatePlayerRaycastAndMining(dt);
  }

  private updatePlayerRaycastAndMining(dt: number) {
    const dir = this.getPlayerLookDir(_vec3);
    const eyeX = this.px;
    const eyeY = this.py + EYE_HEIGHT;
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

      // Heal pool regen at home
      const home = TEAM_CONFIGS[bot.team];
      if (this.teams[bot.team].upgrades.healPool > 0 && Math.hypot(bot.x - home.islandCenter.x, bot.z - home.islandCenter.z) < 8) {
        bot.hp = Math.min(bot.maxHp, bot.hp + dt * 0.6);
      }

      // Auto shopping when standing near home or with enough coins
      if (bot.buyCooldown <= 0) {
        bot.buyCooldown = 3.5;
        this.botAutoBuy(bot);
      }

      // Find nearest enemy (player or rival bot)
      let nearestEnemy: { x: number; y: number; z: number; dist: number; isPlayer: boolean; ref?: BotEntity } | null = null;
      if (bot.team !== PLAYER_TEAM && this.pAlive) {
        const d = Math.hypot(this.px - bot.x, this.pz - bot.z);
        if (d < 14) {
          nearestEnemy = { x: this.px, y: this.py, z: this.pz, dist: d, isPlayer: true };
        }
      }
      for (const other of this.bots) {
        if (!other.alive || other.team === bot.team) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < 13 && (!nearestEnemy || d < nearestEnemy.dist)) {
          nearestEnemy = { x: other.x, y: other.y, z: other.z, dist: d, isPlayer: false, ref: other };
        }
      }

      // Decide navigation goal by bot role (3 genuinely distinct AI policies!)
      let goalX = home.islandCenter.x;
      let goalZ = home.islandCenter.z;
      let wantsBridge = false;

      if (bot.role === 'defender') {
        // Patrol near own bed and intercept invaders
        const bedD = Math.hypot(bot.x - home.bedPos.x, bot.z - home.bedPos.z);
        if (nearestEnemy && Math.hypot(nearestEnemy.x - home.bedPos.x, nearestEnemy.z - home.bedPos.z) < 11) {
          goalX = nearestEnemy.x;
          goalZ = nearestEnemy.z;
        } else if (bedD > 3.8) {
          goalX = home.bedPos.x + home.bridgeDir.x * 0.5;
          goalZ = home.bedPos.z + home.bridgeDir.z * 0.5;
        } else {
          // Place starter wool defense around own bed when holding wool!
          if (bot.inv.wool >= 4 && bot.bridgeCooldown <= 0) {
            bot.bridgeCooldown = 4.2;
            const offsets = [
              [0, 1],
              [0, -1],
              [1, 0],
              [-1, 0],
            ];
            for (const [ox, oz] of offsets) {
              const bx = Math.floor(home.bedPos.x + ox);
              const bz = Math.floor(home.bedPos.z + oz);
              if (this.world.canPlaceAt(bx, 1, bz)) {
                this.world.set(bx, 1, bz, home.woolBlock, false, bot.team);
                bot.inv.wool--;
                this.rebuildVoxelMeshes();
                break;
              }
            }
          }
          // Hang around forge to collect iron
          goalX = home.forgePos.x + Math.sin(this.matchTimeSec * 0.7) * 1.4;
          goalZ = home.forgePos.z + Math.cos(this.matchTimeSec * 0.7) * 1.4;
        }
      } else if (bot.role === 'collector') {
        // Head to nearest Diamond island or Center Emerald island, then fight
        if (nearestEnemy && nearestEnemy.dist < 8.5) {
          goalX = nearestEnemy.x;
          goalZ = nearestEnemy.z;
        } else if (this.matchTimeSec < 35) {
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
        // Rusher: bridge to Center, then to rival team bed & smash it!
        const rivalTeams = TEAM_ORDER.filter((t) => t !== bot.team && this.teams[t].bedAlive);
        if (rivalTeams.length > 0 && Math.hypot(bot.x, bot.z) < 12) {
          const targetTeam = rivalTeams[bot.targetIslandIdx % rivalTeams.length];
          const tCfg = TEAM_CONFIGS[targetTeam];
          goalX = tCfg.bedPos.x + 0.5;
          goalZ = tCfg.bedPos.z + 0.5;
          wantsBridge = true;

          // Smash enemy bed when adjacent!
          const bedDist = Math.hypot(bot.x - goalX, bot.z - goalZ);
          if (bedDist < 3.0 && bot.attackCooldown <= 0) {
            bot.attackCooldown = 1.0;
            bot.swingAnim = 1;
            this.breakBed(targetTeam, bot.name, bot.team, false);
          }
        } else if (nearestEnemy && nearestEnemy.dist < 7) {
          goalX = nearestEnemy.x;
          goalZ = nearestEnemy.z;
        } else if (bot.inv.wool >= 6 || Math.hypot(bot.x, bot.z) > 15) {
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
      const speed = bot.role === 'rusher' ? 4.4 : bot.role === 'collector' ? 4.2 : 3.6;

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

          // Hop over 1-block walls in path
          if (bot.onGround && this.world.has(Math.floor(aheadX), Math.floor(bot.y + 0.2), Math.floor(aheadZ))) {
            bot.vy = JUMP_VEL * 0.92;
            bot.onGround = false;
          }
        }
      } else {
        bot.vx = THREE.MathUtils.damp(bot.vx, 0, 10, dt);
        bot.vz = THREE.MathUtils.damp(bot.vz, 0, 10, dt);
      }

      // Melee attack if enemy in range
      if (nearestEnemy && nearestEnemy.dist < 2.6 && bot.attackCooldown <= 0) {
        bot.attackCooldown = 0.72;
        bot.swingAnim = 1.0;
        const knockDirX = (nearestEnemy.x - bot.x) / Math.max(0.01, nearestEnemy.dist);
        const knockDirZ = (nearestEnemy.z - bot.z) / Math.max(0.01, nearestEnemy.dist);
        if (nearestEnemy.isPlayer) {
          const dmg = computeMeleeDamage(
            bot.inv.sword,
            this.teams[bot.team].upgrades,
            this.pInv.armor,
            this.teams[PLAYER_TEAM].upgrades,
          );
          this.damagePlayer(dmg, bot.name, knockDirX * 5.2, 3.6, knockDirZ * 5.2);
        } else if (nearestEnemy.ref) {
          const dmg = computeMeleeDamage(
            bot.inv.sword,
            this.teams[bot.team].upgrades,
            nearestEnemy.ref.inv.armor,
            this.teams[nearestEnemy.ref.team].upgrades,
          );
          nearestEnemy.ref.vx += knockDirX * 5;
          nearestEnemy.ref.vz += knockDirZ * 5;
          nearestEnemy.ref.vy = Math.max(nearestEnemy.ref.vy, 3.5);
          this.damageBot(nearestEnemy.ref, dmg, bot.name, bot.team);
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

      // Hit flash
      if (bot.hitFlash > 0) {
        bot.hitFlash -= dt;
        bot.rig.hitFlashMats.forEach((m) => m.emissive.setHex(0xffffff).multiplyScalar(0.55));
      } else {
        bot.rig.hitFlashMats.forEach((m) => m.emissive.setHex(0x000000));
      }

      // Health bar billboard
      const ratio = Math.max(0.01, bot.hp / bot.maxHp);
      bot.rig.hpBarFill.scale.x = ratio;
      bot.rig.hpBarFill.position.x = -(1 - ratio) * 0.45;
      bot.rig.hpBarGroup.lookAt(this.camera.position);

      applyArmorColorToBot(bot.rig, bot.inv.armor, bot.inv.sword);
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
        this.scene.remove(pr.mesh);
        pr.mesh.geometry.dispose();
        (pr.mesh.material as THREE.Material).dispose();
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
    let anyChange = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChange = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _mat4.makeTranslation(0, -999, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.scale * (1 - p.life / p.maxLife);
      _vec3.set(p.x, p.y, p.z);
      _scale.set(s, s, s);
      _mat4.compose(_vec3, _quat, _scale);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    if (anyChange) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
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

    // Color sword blade by tier
    const sMat = vm.swordBlade.material as THREE.MeshStandardMaterial;
    if (this.pInv.sword === 'wood') sMat.color.setHex(0xb47b44);
    else if (this.pInv.sword === 'stone') sMat.color.setHex(0x94a3b8);
    else if (this.pInv.sword === 'iron') sMat.color.setHex(0xf1f5f9);
    else sMat.color.setHex(0x22d3ee);

    // Color pickaxe head by tier
    const pMat = vm.pickHead.material as THREE.MeshStandardMaterial;
    if (this.pInv.pickaxe === 'wood') pMat.color.setHex(0xb47b44);
    else if (this.pInv.pickaxe === 'stone') pMat.color.setHex(0x94a3b8);
    else if (this.pInv.pickaxe === 'iron') pMat.color.setHex(0xf1f5f9);
    else pMat.color.setHex(0x22d3ee);

    // Walk bob & attack swing
    const bobX = Math.sin(this.pWalkDist * 2.2) * 0.025;
    const bobY = Math.abs(Math.cos(this.pWalkDist * 2.2)) * 0.022;
    const swing = Math.sin(this.pSwingAnim * Math.PI);
    vm.root.position.set(0.46 + bobX - swing * 0.14, -0.38 - bobY + swing * 0.06, -0.68 - swing * 0.12);
    vm.root.rotation.set(-swing * 0.72, -swing * 0.28, -swing * 0.35);
    void dt;
  }

  private scheduleNextTick() {
    if (this.disposed) return;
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

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    const nowSec = now / 1000;

    // Gentle cloud drift & spinning shrine crystals always run (living world!)
    for (let i = 0; i < this.cloudGroups.length; i++) {
      const c = this.cloudGroups[i];
      c.position.x += dt * (0.45 + (i % 3) * 0.15);
      if (c.position.x > 85) c.position.x = -85;
    }
    for (let i = 0; i < this.shrineCrystals.length; i++) {
      const cr = this.shrineCrystals[i];
      cr.rotation.y = nowSec * 1.4 + i;
      const baseY = i === 0 ? 11.4 : 5.7;
      cr.position.y = baseY + Math.sin(nowSec * 2.1 + i) * 0.28;
    }

    if (this.phase === 'title') {
      // Smooth orbital camera flyover around the expanded Center Emerald Citadel & 4 team fortresses
      this.titleAngle += dt * 0.12;
      const r = 64;
      const camX = Math.sin(this.titleAngle) * r;
      const camZ = Math.cos(this.titleAngle) * r;
      this.camera.position.set(camX, 30 + Math.sin(this.titleAngle * 1.5) * 3.5, camZ);
      this.camera.lookAt(0, 3.5, 0);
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
      const eyeOffset = this.keys.has('KeyC') ? 1.32 : EYE_HEIGHT;
      this.camera.position.set(this.px + sx, this.py + eyeOffset + sy, this.pz);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = this.pYaw + sx * 0.4;
      this.camera.rotation.x = this.pPitch + sy * 0.4;
      this.camera.rotation.z = 0;

      // Dynamic subtle sprint FOV kick
      const targetFov = this.keys.has('ShiftLeft') && this.keys.has('KeyW') ? 77 : 72;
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
      this.titleAngle += dt * 0.2;
      this.camera.position.set(Math.sin(this.titleAngle) * 48, 24, Math.cos(this.titleAngle) * 48);
      this.camera.lookAt(0, 3, 0);
    }

    if (this.composer && !this.bloomFailed) {
      try {
        this.composer.render();
      } catch {
        this.bloomFailed = true;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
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
      sneaking: this.keys.has('KeyC'),
      sprinting: this.keys.has('ShiftLeft') && this.keys.has('KeyW'),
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

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
    this.exitPointerLock();
    this.bloomPass?.dispose?.();
    this.composer?.dispose?.();
    this.materials.dispose();
    this.boxGeo.dispose();
    this.renderer.dispose();
  }
}
