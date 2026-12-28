import * as THREE from 'three';
import { sfx } from './audio';
import {
  ArenaWorld,
  BOT_SPAWN,
  BotAIState,
  PLAYER_SPAWN,
  PHYSICS,
  createBotRuntime,
  createFighter,
  createPlacementTarget,
  createRayHit,
  getFighterHeight,
  rayIntersectsFighterAABB,
  resetFighter,
  resolveFighterCollision,
  resolvePlacementTarget,
  stepBotAI,
  stepFighter,
  tryMeleeRayAttack,
  tryRaycastBreakBlock,
  tryRaycastPlaceBlock,
} from './sandboxLogic';
import { SandboxSettings, createDefaultSettings, sanitizeSettings } from './sandboxSettings';

const CAM_MIN_PITCH = -0.35;
const CAM_MAX_PITCH = 1.15;
const FP_MIN_PITCH = -1.42;
const FP_MAX_PITCH = 1.42;
const BASE_TOUCH_SENS = 0.006;
const BASE_MOUSE_SENS = 0.004;
const MAX_PLACED_INSTANCES = 512;

export interface SandboxSnapshot {
  hitMarker: boolean;
  playerHp: number;
  playerMaxHp: number;
  playerAlive: boolean;
  playerBlocks: number;
  playerDeaths: number;
  botHp: number;
  botMaxHp: number;
  botAlive: boolean;
  botState: BotAIState;
  botBlocks: number;
  botDeaths: number;
  sprinting: boolean;
  crouching: boolean;
  speed: number;
  posX: number;
  posZ: number;
}

interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  colorMeshes: THREE.Mesh[];
  bladeMesh?: THREE.Mesh;
}

interface RigGeos {
  head: THREE.BoxGeometry;
  visor: THREE.BoxGeometry;
  torso: THREE.BoxGeometry;
  arm: THREE.BoxGeometry;
  leg: THREE.BoxGeometry;
  swordHilt: THREE.BoxGeometry;
  swordBlade: THREE.BoxGeometry;
}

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

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function buildStaticArenaGeometry(world: ArenaWorld): THREE.BufferGeometry {
  const blocks = world.getStaticList();
  const faceCount = blocks.length * 6;
  const verts = new Float32Array(faceCount * 6 * 3);
  const norms = new Float32Array(faceCount * 6 * 3);
  const cols = new Float32Array(faceCount * 6 * 3);

  const cLight = new THREE.Color(0x88b074);
  const cDark = new THREE.Color(0x789e66);
  const cSide = new THREE.Color(0x695443);
  const cBottom = new THREE.Color(0x4b3f36);

  let ptr = 0;
  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    col: THREE.Color,
  ) => {
    const pushV = (vx: number, vy: number, vz: number) => {
      verts[ptr] = vx;
      verts[ptr + 1] = vy;
      verts[ptr + 2] = vz;
      norms[ptr] = nx;
      norms[ptr + 1] = ny;
      norms[ptr + 2] = nz;
      cols[ptr] = col.r;
      cols[ptr + 1] = col.g;
      cols[ptr + 2] = col.b;
      ptr += 3;
    };
    pushV(ax, ay, az);
    pushV(bx, by, bz);
    pushV(cx, cy, cz);
    pushV(ax, ay, az);
    pushV(cx, cy, cz);
    pushV(dx, dy, dz);
  };

  for (const b of blocks) {
    const x0 = b.x;
    const x1 = b.x + 1;
    const y0 = b.y;
    const y1 = b.y + 1;
    const z0 = b.z;
    const z1 = b.z + 1;
    const topCol = (b.x + b.z) & 1 ? cDark : cLight;

    // Top (+Y)
    pushQuad(x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, 0, 1, 0, topCol);
    // Bottom (-Y)
    pushQuad(x0, y0, z1, x0, y0, z0, x1, y0, z0, x1, y0, z1, 0, -1, 0, cBottom);
    // Front (+Z)
    pushQuad(x0, y1, z1, x0, y0, z1, x1, y0, z1, x1, y1, z1, 0, 0, 1, cSide);
    // Back (-Z)
    pushQuad(x1, y1, z0, x1, y0, z0, x0, y0, z0, x0, y1, z0, 0, 0, -1, cSide);
    // Left (-X)
    pushQuad(x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, -1, 0, 0, cSide);
    // Right (+X)
    pushQuad(x1, y1, z1, x1, y0, z1, x1, y0, z0, x1, y1, z0, 1, 0, 0, cSide);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeBoundingSphere();
  return geo;
}

function buildArticulatedRig(
  bodyMat: THREE.Material,
  visorMat: THREE.Material,
  geos: RigGeos,
  swordMat?: THREE.Material,
  hiltMat?: THREE.Material,
): CharacterRig {
  const root = new THREE.Group();

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.68, 0);

  const torso = new THREE.Mesh(geos.torso, bodyMat);
  torso.position.set(0, 0.34, 0);
  bodyPivot.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.68, 0);
  const head = new THREE.Mesh(geos.head, bodyMat);
  head.position.set(0, 0.23, 0);
  const visor = new THREE.Mesh(geos.visor, visorMat);
  visor.position.set(0, 0.24, -0.22);
  headPivot.add(head, visor);
  bodyPivot.add(headPivot);

  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.36, 0.6, 0);
  const leftArm = new THREE.Mesh(geos.arm, bodyMat);
  leftArm.position.set(0, -0.28, 0);
  leftShoulder.add(leftArm);
  bodyPivot.add(leftShoulder);

  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.36, 0.6, 0);
  const rightArm = new THREE.Mesh(geos.arm, bodyMat);
  rightArm.position.set(0, -0.28, 0);
  rightShoulder.add(rightArm);

  let bladeMesh: THREE.Mesh | undefined;
  if (swordMat && hiltMat) {
    const swordGroup = new THREE.Group();
    swordGroup.position.set(0, -0.54, -0.14);
    swordGroup.rotation.x = Math.PI * 0.42;
    const hilt = new THREE.Mesh(geos.swordHilt, hiltMat);
    const blade = new THREE.Mesh(geos.swordBlade, swordMat);
    blade.position.set(0, 0.3, 0);
    swordGroup.add(hilt, blade);
    rightShoulder.add(swordGroup);
    bladeMesh = blade;
  }

  bodyPivot.add(rightShoulder);

  const leftHip = new THREE.Group();
  leftHip.position.set(-0.13, 0.68, 0);
  const leftLeg = new THREE.Mesh(geos.leg, bodyMat);
  leftLeg.position.set(0, -0.34, 0);
  leftHip.add(leftLeg);

  const rightHip = new THREE.Group();
  rightHip.position.set(0.13, 0.68, 0);
  const rightLeg = new THREE.Mesh(geos.leg, bodyMat);
  rightLeg.position.set(0, -0.34, 0);
  rightHip.add(rightLeg);

  root.add(bodyPivot, leftHip, rightHip);

  return {
    root,
    bodyPivot,
    headPivot,
    leftShoulder,
    rightShoulder,
    leftHip,
    rightHip,
    colorMeshes: [torso, head, leftArm, rightArm, leftLeg, rightLeg],
    bladeMesh,
  };
}

export class BedWarsEngine {
  private container: HTMLElement;
  private onStateChange: (snap: SandboxSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private settings: SandboxSettings = createDefaultSettings();

  private world = new ArenaWorld();
  private lastWorldVersion = -1;

  private groundGeo: THREE.BufferGeometry;
  private groundMat: THREE.MeshLambertMaterial;
  private placedGeo: THREE.BoxGeometry;
  private placedMat: THREE.MeshLambertMaterial;
  private placedMesh: THREE.InstancedMesh;

  private blueMat: THREE.MeshLambertMaterial;
  private redMat: THREE.MeshLambertMaterial;
  private whiteFlashMat: THREE.MeshLambertMaterial;
  private visorMat: THREE.MeshLambertMaterial;
  private swordMat: THREE.MeshLambertMaterial;
  private botSwordMat: THREE.MeshLambertMaterial;
  private hiltMat: THREE.MeshLambertMaterial;
  private hpBgGeo: THREE.PlaneGeometry;
  private hpBgMat: THREE.MeshBasicMaterial;
  private hpFillGeo: THREE.PlaneGeometry;
  private hpFillMat: THREE.MeshBasicMaterial;
  private rigGeos: RigGeos;

  private playerRig: CharacterRig;
  private fpArmGroup: THREE.Group;
  private botRig: CharacterRig;
  private botHpGroup: THREE.Group;
  private botHpFill: THREE.Mesh;
  private hitboxEdgeGeo: THREE.EdgesGeometry;
  private playerHitboxMat: THREE.LineBasicMaterial;
  private botHitboxMat: THREE.LineBasicMaterial;
  private playerHitboxLine: THREE.LineSegments;
  private botHitboxLine: THREE.LineSegments;
  private ghostMat: THREE.MeshBasicMaterial;
  private ghostMesh: THREE.Mesh;
  private placementRayGeo: THREE.BufferGeometry;
  private placementRayPositions: Float32Array;
  private placementRayMat: THREE.LineBasicMaterial;
  private placementRayLine: THREE.LineSegments;

  private player = createFighter('player', PLAYER_SPAWN);
  private bot = createFighter('bot', BOT_SPAWN);
  private botRt = createBotRuntime(1337);
  private botFlashActive = false;

  // Reusable zero-allocation scratch objects
  private _tmpMatrix = new THREE.Matrix4();
  private _rayOrigin = new THREE.Vector3();
  private _rayDir = new THREE.Vector3();
  private _camDir = new THREE.Vector3();
  private _camTarget = new THREE.Vector3();
  private _rayHit = createRayHit();
  private _camRayHit = createRayHit();
  private _placeTarget = createPlacementTarget();

  // Camera & animation state
  private camPitch = 0.28;
  private currentCamDist = 5.4;
  private currentFov = 70;
  private eyeOffsetY = 1.56;
  private swingTimer = 0;
  private swingDuration = 0.22;
  private botSwingTimer = 0;
  private hitMarkerTimer = 0;

  private animTime = 0;
  private walkPhase = 0;
  private botWalkPhase = 0;
  private prevStepSin = 0;
  private moveBlend = 0;
  private botMoveBlend = 0;
  private sprintBlend = 0;
  private crouchBlend = 0;
  private airBlend = 0;
  private landSquash = 0;
  private botFlinch = 0;

  // Input state
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private currentMoveForward = 0;
  private virtualJump = false;
  private sprintToggled = false;
  private virtualSprintHeld = false;
  private crouchToggled = false;
  private virtualCrouchHeld = false;
  private placeHeld = false;
  private placeRepeatTimer = 0;
  private lastInputWasTouch = false;
  private dragLookActive = false;
  private lookPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;
  private modalOpen = false;

  // Snapshot dedupe
  private lastEmittedKey = '';
  private telemetryAccum = 0;

  // Single rAF loop & FPS counter
  private frameId = 0;
  private tickScheduled = false;
  private disposed = false;
  private lastTime = 0;
  private fpsFrames = 0;
  private fpsLastSample = 0;
  private currentFps = 0;

  private cleanupFns: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    onStateChange: (snap: SandboxSnapshot) => void,
    initialSettings?: SandboxSettings,
  ) {
    this.container = container;
    this.onStateChange = onStateChange;
    this.isSoftwareGl = detectSoftwareGl();
    if (initialSettings) {
      this.settings = sanitizeSettings(initialSettings);
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.camera.pixelRatioCap));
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
    this.scene.background = new THREE.Color(0x88b8e6);
    this.scene.fog = this.settings.camera.fogEnabled ? new THREE.Fog(0x88b8e6, 36, 95) : null;

    this.currentFov = this.settings.camera.fov;
    this.currentCamDist = this.settings.camera.cameraDistance;
    this.camera = new THREE.PerspectiveCamera(this.currentFov, initW / initH, 0.1, 140);
    this.scene.add(this.camera);

    const hemi = new THREE.HemisphereLight(0xdceeff, 0x4f684c, 1.0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4dd, 1.25);
    sun.position.set(24, 42, 18);
    sun.castShadow = false;
    this.scene.add(sun);

    this.groundGeo = buildStaticArenaGeometry(this.world);
    this.groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const groundMesh = new THREE.Mesh(this.groundGeo, this.groundMat);
    groundMesh.castShadow = false;
    groundMesh.receiveShadow = false;
    this.scene.add(groundMesh);

    this.placedGeo = new THREE.BoxGeometry(1, 1, 1);
    this.placedMat = new THREE.MeshLambertMaterial({ color: 0xdfb97a });
    this.placedMesh = new THREE.InstancedMesh(this.placedGeo, this.placedMat, MAX_PLACED_INSTANCES);
    this.placedMesh.count = 0;
    this.placedMesh.frustumCulled = false;
    this.placedMesh.castShadow = false;
    this.placedMesh.receiveShadow = false;
    this.scene.add(this.placedMesh);

    this.blueMat = new THREE.MeshLambertMaterial({ color: 0x2f7cf6 });
    this.redMat = new THREE.MeshLambertMaterial({ color: 0xe5484d });
    this.whiteFlashMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.visorMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    this.swordMat = new THREE.MeshLambertMaterial({ color: 0x38bdf8 });
    this.botSwordMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
    this.hiltMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    this.hpBgMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    this.hpFillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

    this.rigGeos = {
      head: new THREE.BoxGeometry(0.46, 0.46, 0.46),
      visor: new THREE.BoxGeometry(0.32, 0.1, 0.05),
      torso: new THREE.BoxGeometry(0.48, 0.68, 0.26),
      arm: new THREE.BoxGeometry(0.2, 0.64, 0.2),
      leg: new THREE.BoxGeometry(0.21, 0.68, 0.22),
      swordHilt: new THREE.BoxGeometry(0.08, 0.18, 0.08),
      swordBlade: new THREE.BoxGeometry(0.09, 0.52, 0.04),
    };

    this.playerRig = buildArticulatedRig(this.blueMat, this.visorMat, this.rigGeos, this.swordMat, this.hiltMat);
    this.scene.add(this.playerRig.root);

    this.fpArmGroup = new THREE.Group();
    const fpArm = new THREE.Mesh(this.rigGeos.arm, this.blueMat);
    fpArm.rotation.set(-0.9, 0.15, 0.12);
    const fpBlade = new THREE.Mesh(this.rigGeos.swordBlade, this.swordMat);
    fpBlade.position.set(-0.04, 0.34, -0.26);
    fpBlade.rotation.set(-0.45, 0.1, 0.15);
    this.fpArmGroup.add(fpArm, fpBlade);
    this.fpArmGroup.scale.setScalar(0.82);
    this.fpArmGroup.position.set(0.42, -0.45, -0.62);
    this.fpArmGroup.visible = this.settings.camera.perspective === 'first';
    this.camera.add(this.fpArmGroup);

    this.botRig = buildArticulatedRig(this.redMat, this.visorMat, this.rigGeos, this.botSwordMat, this.hiltMat);
    this.scene.add(this.botRig.root);

    this.hpBgGeo = new THREE.PlaneGeometry(1.1, 0.14);
    this.hpFillGeo = new THREE.PlaneGeometry(1.02, 0.08);
    this.botHpGroup = new THREE.Group();
    this.botHpGroup.position.set(0, 2.25, 0);
    const hpBg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
    this.botHpFill = new THREE.Mesh(this.hpFillGeo, this.hpFillMat);
    this.botHpFill.position.z = 0.01;
    this.botHpGroup.add(hpBg, this.botHpFill);
    this.botRig.root.add(this.botHpGroup);

    const hbUnitBox = new THREE.BoxGeometry(PHYSICS.fighterHalfW * 2, 1, PHYSICS.fighterHalfW * 2);
    this.hitboxEdgeGeo = new THREE.EdgesGeometry(hbUnitBox);
    hbUnitBox.dispose();
    this.playerHitboxMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
    this.botHitboxMat = new THREE.LineBasicMaterial({ color: 0xfacc15 });
    this.playerHitboxLine = new THREE.LineSegments(this.hitboxEdgeGeo, this.playerHitboxMat);
    this.botHitboxLine = new THREE.LineSegments(this.hitboxEdgeGeo, this.botHitboxMat);
    this.playerHitboxLine.visible = false;
    this.botHitboxLine.visible = false;
    this.playerRig.root.add(this.playerHitboxLine);
    this.botRig.root.add(this.botHitboxLine);

    this.ghostMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.ghostMesh = new THREE.Mesh(this.placedGeo, this.ghostMat);
    this.ghostMesh.scale.setScalar(1.004);
    this.ghostMesh.renderOrder = 2;
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);

    this.placementRayPositions = new Float32Array(6);
    this.placementRayGeo = new THREE.BufferGeometry();
    this.placementRayGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.placementRayPositions, 3),
    );
    this.placementRayMat = new THREE.LineBasicMaterial({ color: 0x22d3ee });
    this.placementRayLine = new THREE.LineSegments(this.placementRayGeo, this.placementRayMat);
    this.placementRayLine.frustumCulled = false;
    this.placementRayLine.visible = false;
    this.scene.add(this.placementRayLine);

    this.applySettings(this.settings);
    this.syncPlacedBlocksMesh();
    this.syncVisuals(0);
    this.bindEvents();
    this.emitSnapshot(true);

    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  applySettings(next: SandboxSettings): void {
    const prevPerspective = this.settings.camera.perspective;
    this.settings = sanitizeSettings(next);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.camera.pixelRatioCap));
    this.scene.fog = this.settings.camera.fogEnabled ? new THREE.Fog(0x88b8e6, 36, 95) : null;

    if (prevPerspective !== this.settings.camera.perspective) {
      this.camPitch = this.settings.camera.perspective === 'first' ? 0 : 0.28;
    }

    sfx.muted = this.settings.audio.muted;
    sfx.masterVolume = this.settings.audio.masterVolume;

    this.emitSnapshot(true);
  }

  setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.currentMoveForward = 0;
      this.virtualJump = false;
      this.virtualSprintHeld = false;
      this.virtualCrouchHeld = false;
      this.placeHeld = false;
      this.placeRepeatTimer = 0;
      this.dragLookActive = false;
      this.lookPointerId = null;
    }
  }

  setJoystickMove(x: number, y: number): void {
    this.joyX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    this.joyY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
    if (Math.abs(this.joyX) > 0.01 || Math.abs(this.joyY) > 0.01) {
      this.lastInputWasTouch = true;
    }
  }

  setVirtualJump(down: boolean): void {
    this.virtualJump = down;
    if (down) this.lastInputWasTouch = true;
  }

  setVirtualSprint(down: boolean): void {
    if (down) this.lastInputWasTouch = true;
    if (this.settings.controls.sprintMode === 'toggle') {
      if (down) {
        this.sprintToggled = !this.sprintToggled;
        this.emitSnapshot(true);
      }
    } else {
      this.virtualSprintHeld = down;
    }
  }

  setVirtualCrouch(down: boolean): void {
    if (down) this.lastInputWasTouch = true;
    if (this.settings.controls.crouchMode === 'toggle') {
      if (down) {
        this.crouchToggled = !this.crouchToggled;
        this.emitSnapshot(true);
      }
    } else {
      this.virtualCrouchHeld = down;
    }
  }

  setVirtualPlace(down: boolean): void {
    if (down) {
      this.lastInputWasTouch = true;
      if (!this.placeHeld) {
        this.placeHeld = true;
        this.placeRepeatTimer = PHYSICS.placeRepeatInterval;
        this.triggerPlaceBlock();
      }
    } else {
      this.placeHeld = false;
      this.placeRepeatTimer = 0;
    }
  }

  private computeEyeCrosshairRay(outOrigin: THREE.Vector3, outDir: THREE.Vector3): void {
    this.camera.updateMatrixWorld();
    const isFirst = this.settings.camera.perspective === 'first';
    if (isFirst) {
      outOrigin.copy(this.camera.position);
      this.camera.getWorldDirection(outDir);
      return;
    }

    outOrigin.set(this.player.x, this.player.y + this.eyeOffsetY, this.player.z);
    const camPos = this.camera.position;
    this.camera.getWorldDirection(this._camDir);

    const minT = Math.max(
      0,
      Math.hypot(outOrigin.x - camPos.x, outOrigin.y - camPos.y, outOrigin.z - camPos.z) - 0.25,
    );
    const sx = camPos.x + this._camDir.x * minT;
    const sy = camPos.y + this._camDir.y * minT;
    const sz = camPos.z + this._camDir.z * minT;

    const maxCrossDist = 12;
    const blkHit = this.world.raycastVoxel(
      sx,
      sy,
      sz,
      this._camDir.x,
      this._camDir.y,
      this._camDir.z,
      maxCrossDist,
      this._camRayHit,
    );
    const blkDist = blkHit ? this._camRayHit.dist : Infinity;
    const botDist = rayIntersectsFighterAABB(
      sx,
      sy,
      sz,
      this._camDir.x,
      this._camDir.y,
      this._camDir.z,
      this.bot,
      maxCrossDist,
    );
    const entDist = botDist >= 0 ? botDist : Infinity;
    const hitDist = Math.min(blkDist, entDist);
    const targetDist = Number.isFinite(hitDist) ? hitDist : maxCrossDist;

    this._camTarget.set(
      sx + this._camDir.x * targetDist,
      sy + this._camDir.y * targetDist,
      sz + this._camDir.z * targetDist,
    );
    outDir.subVectors(this._camTarget, outOrigin);
    if (outDir.lengthSq() < 1e-6 || outDir.dot(this._camDir) <= 0.05) {
      outDir.copy(this._camDir);
    } else {
      outDir.normalize();
    }
  }

  triggerAttack(): void {
    if (this.modalOpen || !this.player.alive || this.player.attackCooldown > 0) return;
    this.swingDuration = 0.24;
    this.swingTimer = this.swingDuration;

    if (this.settings.audio.combatSfx) sfx.playSwing();

    this.computeEyeCrosshairRay(this._rayOrigin, this._rayDir);
    const res = tryMeleeRayAttack(
      this.world,
      this.player,
      this.bot,
      this._rayOrigin.x,
      this._rayOrigin.y,
      this._rayOrigin.z,
      this._rayDir.x,
      this._rayDir.y,
      this._rayDir.z,
      this.lastInputWasTouch,
      this._rayHit,
    );
    if (res.hit) {
      this.hitMarkerTimer = PHYSICS.hitmarkerDuration;
      this.botFlinch = 1.0;
      if (this.settings.audio.combatSfx) {
        sfx.playHitEnemy(res.killed);
      }
      if (this.settings.audio.haptics && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(res.killed ? 32 : 16);
        } catch {
          // ignore unsupported vibration errors
        }
      }
      this.emitSnapshot(true);
    } else {
      const broken = tryRaycastBreakBlock(
        this.world,
        this.player,
        this._rayOrigin.x,
        this._rayOrigin.y,
        this._rayOrigin.z,
        this._rayDir.x,
        this._rayDir.y,
        this._rayDir.z,
        this._rayHit,
      );
      if (broken) {
        this.syncPlacedBlocksMesh();
        this.emitSnapshot(true);
      }
    }
  }

  triggerPlaceBlock(): void {
    if (this.modalOpen || !this.player.alive || this.player.blocks <= 0) return;
    this.computeEyeCrosshairRay(this._rayOrigin, this._rayDir);

    const placed = tryRaycastPlaceBlock(
      this.world,
      this.player,
      this.bot,
      this._rayOrigin.x,
      this._rayOrigin.y,
      this._rayOrigin.z,
      this._rayDir.x,
      this._rayDir.y,
      this._rayDir.z,
      this._rayHit,
      this.currentMoveForward,
      this._placeTarget,
    );
    if (placed) {
      this.swingTimer = 0.16;
      this.swingDuration = 0.16;
      this.syncPlacedBlocksMesh();
      this.emitSnapshot(true);
    }
  }

  triggerBreakBlock(): void {
    if (this.modalOpen || !this.player.alive) return;
    this.computeEyeCrosshairRay(this._rayOrigin, this._rayDir);

    const broken = tryRaycastBreakBlock(
      this.world,
      this.player,
      this._rayOrigin.x,
      this._rayOrigin.y,
      this._rayOrigin.z,
      this._rayDir.x,
      this._rayDir.y,
      this._rayDir.z,
      this._rayHit,
    );
    if (broken) {
      this.swingTimer = 0.16;
      this.swingDuration = 0.16;
      this.syncPlacedBlocksMesh();
      this.emitSnapshot(true);
    }
  }

  resetArena(): void {
    this.world.buildDefaultArena();
    resetFighter(this.player, false);
    resetFighter(this.bot, false);
    this.botRt = createBotRuntime(1337);
    this.camPitch = this.settings.camera.perspective === 'first' ? 0 : 0.28;
    this.swingTimer = 0;
    this.botSwingTimer = 0;
    this.hitMarkerTimer = 0;
    this.walkPhase = 0;
    this.botWalkPhase = 0;
    this.moveBlend = 0;
    this.botMoveBlend = 0;
    this.sprintBlend = 0;
    this.crouchBlend = 0;
    this.airBlend = 0;
    this.landSquash = 0;
    this.botFlinch = 0;
    this.crouchToggled = false;
    this.sprintToggled = false;
    this.setBotFlash(false);
    this.syncPlacedBlocksMesh();
    this.syncVisuals(0);
    this.emitSnapshot(true);
  }

  getFps(): number {
    return this.currentFps;
  }

  getSandboxState() {
    return {
      player: { ...this.player },
      bot: { ...this.bot },
      botState: this.botRt.state,
      botClutchCount: this.botRt.clutchCount,
      placedBlocksCount: this.world.getPlacedCount(),
      camPitch: this.camPitch,
      fov: this.currentFov,
      hitMarker: this.hitMarkerTimer > 0,
      drawCalls: this.renderer.info.render.calls,
      texturesLoaded: this.renderer.info.memory.textures,
      moveBlend: this.moveBlend,
      swingTimer: this.swingTimer,
      botFlinch: this.botFlinch,
      lastInputWasTouch: this.lastInputWasTouch,
      placementTarget: {
        valid: this._placeTarget.valid,
        px: this._placeTarget.px,
        py: this._placeTarget.py,
        pz: this._placeTarget.pz,
        snappedBridge: this._placeTarget.snappedBridge,
      },
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.isSoftwareGl) window.clearTimeout(this.frameId);
    else cancelAnimationFrame(this.frameId);
    for (const fn of this.cleanupFns) fn();
    this.cleanupFns = [];

    this.groundGeo.dispose();
    this.groundMat.dispose();
    this.placedGeo.dispose();
    this.placedMat.dispose();
    this.blueMat.dispose();
    this.redMat.dispose();
    this.whiteFlashMat.dispose();
    this.visorMat.dispose();
    this.swordMat.dispose();
    this.botSwordMat.dispose();
    this.hiltMat.dispose();
    this.hpBgGeo.dispose();
    this.hpBgMat.dispose();
    this.hpFillGeo.dispose();
    this.hpFillMat.dispose();
    this.rigGeos.head.dispose();
    this.rigGeos.visor.dispose();
    this.rigGeos.torso.dispose();
    this.rigGeos.arm.dispose();
    this.rigGeos.leg.dispose();
    this.rigGeos.swordHilt.dispose();
    this.rigGeos.swordBlade.dispose();
    this.hitboxEdgeGeo.dispose();
    this.playerHitboxMat.dispose();
    this.botHitboxMat.dispose();
    this.ghostMat.dispose();
    this.placementRayGeo.dispose();
    this.placementRayMat.dispose();
    this.renderer.dispose();
  }

  private syncPlacedBlocksMesh(): void {
    if (this.lastWorldVersion === this.world.version) return;
    this.lastWorldVersion = this.world.version;
    let idx = 0;
    for (const b of this.world.getPlacedList()) {
      if (idx >= MAX_PLACED_INSTANCES) break;
      this._tmpMatrix.makeTranslation(b.x + 0.5, b.y + 0.5, b.z + 0.5);
      this.placedMesh.setMatrixAt(idx, this._tmpMatrix);
      idx++;
    }
    this.placedMesh.count = idx;
    this.placedMesh.instanceMatrix.needsUpdate = true;
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.settings.camera.pixelRatioCap));
      this.renderer.setSize(w, h);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (this.modalOpen) return;
      this.lastInputWasTouch = false;
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (e.code === 'KeyR' && !e.repeat) {
        this.resetArena();
        return;
      }
      if ((e.code === 'KeyF' || e.code === 'KeyJ') && !e.repeat) {
        this.triggerAttack();
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) {
        this.triggerPlaceBlock();
        return;
      }
      if ((e.code === 'KeyQ' || e.code === 'KeyB') && !e.repeat) {
        this.triggerBreakBlock();
        return;
      }
      if ((e.code === 'KeyC' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
        if (this.settings.controls.crouchMode === 'toggle') {
          this.crouchToggled = !this.crouchToggled;
        }
      }
      if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && !e.repeat) {
        if (this.settings.controls.sprintMode === 'toggle') {
          this.sprintToggled = !this.sprintToggled;
        }
      }
      this.keys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const clearAllInputs = () => {
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.currentMoveForward = 0;
      this.virtualJump = false;
      this.virtualSprintHeld = false;
      this.virtualCrouchHeld = false;
      this.placeHeld = false;
      this.placeRepeatTimer = 0;
      this.dragLookActive = false;
      this.lookPointerId = null;
    };

    const onWindowPointerDownCapture = (e: PointerEvent) => {
      this.lastInputWasTouch = e.pointerType !== 'mouse';
    };

    const onPointerDown = (e: PointerEvent) => {
      if (this.modalOpen || e.target !== canvas) return;
      this.lastInputWasTouch = e.pointerType !== 'mouse';
      if (e.pointerType === 'mouse' && e.button === 2) {
        this.triggerPlaceBlock();
        return;
      }
      if (this.dragLookActive && this.lookPointerId !== null && this.lookPointerId !== e.pointerId) return;
      this.dragLookActive = true;
      this.lookPointerId = e.pointerId;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      try {
        canvas.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore synthetic capture errors
      }
      if (e.pointerType === 'mouse' && e.button === 0) {
        this.triggerAttack();
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (this.modalOpen || !this.dragLookActive || this.lookPointerId !== e.pointerId) return;
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;

      const isMouse = e.pointerType === 'mouse';
      const sens = isMouse
        ? BASE_MOUSE_SENS * this.settings.controls.mouseSensitivity
        : BASE_TOUCH_SENS * this.settings.controls.touchSensitivity;
      const ySign = this.settings.controls.invertY ? -1 : 1;
      const isFirst = this.settings.camera.perspective === 'first';

      this.player.yaw -= dx * sens;
      const pitchDelta = isFirst ? -dy * sens * ySign : dy * sens * ySign;
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + pitchDelta,
        isFirst ? FP_MIN_PITCH : CAM_MIN_PITCH,
        isFirst ? FP_MAX_PITCH : CAM_MAX_PITCH,
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      if (this.lookPointerId !== e.pointerId) return;
      try {
        if (canvas.hasPointerCapture?.(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release errors
      }
      this.dragLookActive = false;
      this.lookPointerId = null;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onCtxLost = (e: Event) => e.preventDefault();

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAllInputs);
    window.addEventListener('pointerdown', onWindowPointerDownCapture, { capture: true });
    document.addEventListener('visibilitychange', clearAllInputs);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('webglcontextlost', onCtxLost);

    this.cleanupFns.push(() => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllInputs);
      window.removeEventListener('pointerdown', onWindowPointerDownCapture, { capture: true });
      document.removeEventListener('visibilitychange', clearAllInputs);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('webglcontextlost', onCtxLost);
    });
  }

  private setBotFlash(on: boolean): void {
    if (this.botFlashActive === on) return;
    this.botFlashActive = on;
    const mat = on ? this.whiteFlashMat : this.redMat;
    for (const part of this.botRig.colorMeshes) {
      part.material = mat;
    }
  }

  private syncVisuals(dt: number): void {
    const p = this.player;
    const b = this.bot;
    const horizSpeed = Math.hypot(p.vx, p.vz);
    const moving = p.alive && horizSpeed > 0.2;
    const botHorizSpeed = Math.hypot(b.vx, b.vz);
    const botMoving = b.alive && botHorizSpeed > 0.2;

    if (dt > 0) {
      this.animTime += dt;
      this.moveBlend = damp(this.moveBlend, moving ? 1 : 0, 14, dt);
      this.botMoveBlend = damp(this.botMoveBlend, botMoving ? 1 : 0, 14, dt);
      this.sprintBlend = damp(this.sprintBlend, p.sprinting ? 1 : 0, 12, dt);
      this.crouchBlend = damp(this.crouchBlend, p.crouching ? 1 : 0, 16, dt);
      this.airBlend = damp(this.airBlend, p.onGround ? 0 : 1, 14, dt);
      this.landSquash = damp(this.landSquash, 0, 14, dt);
      this.botFlinch = damp(this.botFlinch, 0, 14, dt);

      if (moving && p.onGround) {
        const strideRate = p.sprinting ? 14.5 : p.crouching ? 7.5 : 10.8;
        this.walkPhase += dt * strideRate;
        const curSin = Math.sin(this.walkPhase);
        if (this.settings.audio.movementSfx && ((this.prevStepSin <= 0 && curSin > 0) || (this.prevStepSin >= 0 && curSin < 0))) {
          sfx.playStep();
        }
        this.prevStepSin = curSin;
      } else {
        this.prevStepSin = 0;
      }

      if (botMoving && b.onGround) {
        this.botWalkPhase += dt * (b.sprinting ? 14.5 : 10.8);
      }
    }

    const isFirstPerson = this.settings.camera.perspective === 'first';
    this.playerRig.root.visible = p.alive && !isFirstPerson;
    this.fpArmGroup.visible = p.alive && isFirstPerson;

    // Articulated Player Rig
    const strideAmt = this.moveBlend * (1 - this.airBlend * 0.65) * (0.62 + this.sprintBlend * 0.24 - this.crouchBlend * 0.2);
    const swingSin = Math.sin(this.walkPhase);
    const strideBounce = Math.abs(Math.cos(this.walkPhase)) * 0.065 * this.moveBlend * (1 - this.airBlend);
    const idleBreath = Math.sin(this.animTime * 2.6) * 0.015 * (1 - this.moveBlend);
    const crouchDrop = this.crouchBlend * 0.26;
    const squashDrop = this.landSquash * 0.14;

    this.playerRig.root.position.set(p.x, p.y, p.z);
    this.playerRig.root.rotation.y = p.yaw;
    this.playerRig.bodyPivot.position.y = 0.68 - crouchDrop - squashDrop + strideBounce + idleBreath;
    const runLean = -0.1 * this.moveBlend - 0.12 * this.sprintBlend - 0.22 * this.crouchBlend;

    let swingPitch = 0;
    let swingRoll = 0;
    let torsoTwist = 0;
    if (this.swingTimer > 0) {
      const progress = 1 - this.swingTimer / Math.max(0.05, this.swingDuration);
      if (progress < 0.25) {
        const w = progress / 0.25;
        swingPitch = 0.55 * w;
        swingRoll = -0.25 * w;
        torsoTwist = -0.18 * w;
      } else {
        const s = (progress - 0.25) / 0.75;
        const curve = Math.sin(s * Math.PI);
        swingPitch = -1.65 * curve;
        swingRoll = 0.45 * curve;
        torsoTwist = 0.34 * curve;
      }
    }

    this.playerRig.bodyPivot.rotation.set(runLean, torsoTwist, 0);
    this.playerRig.headPivot.rotation.set(-runLean * 0.55, -torsoTwist * 0.4, 0);
    const airLegFront = this.airBlend * 0.35;
    const airLegBack = -this.airBlend * 0.25;
    this.playerRig.leftHip.position.y = 0.68 - crouchDrop * 0.5 - squashDrop * 0.5;
    this.playerRig.rightHip.position.y = 0.68 - crouchDrop * 0.5 - squashDrop * 0.5;
    this.playerRig.leftHip.rotation.x = swingSin * strideAmt + airLegFront + this.crouchBlend * 0.24;
    this.playerRig.rightHip.rotation.x = -swingSin * strideAmt + airLegBack + this.crouchBlend * 0.24;

    const idleArmSway = Math.sin(this.animTime * 2.1) * 0.04 * (1 - this.moveBlend);
    this.playerRig.leftShoulder.rotation.set(
      -swingSin * strideAmt * 0.9 + this.airBlend * 0.42 + idleArmSway,
      0,
      0.06 + this.airBlend * 0.22,
    );
    this.playerRig.rightShoulder.rotation.set(
      swingSin * strideAmt * 0.9 + this.airBlend * 0.42 - idleArmSway + swingPitch,
      0,
      -0.06 - this.airBlend * 0.22 + swingRoll,
    );

    const fpBaseX = Math.min(0.42, Math.max(0.24, this.camera.aspect * 0.32));
    const fpBobX = this.settings.camera.viewBobbing ? Math.sin(this.walkPhase) * 0.03 * this.moveBlend : 0;
    const fpBobY = this.settings.camera.viewBobbing ? Math.abs(Math.cos(this.walkPhase)) * 0.025 * this.moveBlend : 0;
    this.fpArmGroup.position.set(
      fpBaseX + fpBobX + swingRoll * 0.22,
      -0.45 - fpBobY + swingPitch * 0.04,
      -0.62 - Math.abs(swingPitch) * 0.06,
    );
    this.fpArmGroup.rotation.set(swingPitch * 0.55, torsoTwist * 0.5, swingRoll * 0.7);

    // Camera FOV & Placement
    const targetFov =
      this.settings.camera.fov + (this.settings.camera.sprintFovKick ? this.sprintBlend * 7 : 0);
    if (dt > 0 && Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov = damp(this.currentFov, targetFov, 11, dt);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    } else if (dt === 0) {
      this.currentFov = targetFov;
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    const targetEyeY = 1.56 - crouchDrop * 1.4 - squashDrop * 0.45;
    this.eyeOffsetY = dt > 0 ? damp(this.eyeOffsetY, targetEyeY, 16, dt) : targetEyeY;
    const viewBobY = this.settings.camera.viewBobbing
      ? Math.abs(Math.cos(this.walkPhase)) * 0.045 * this.moveBlend * (1 - this.airBlend)
      : 0;

    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);

    if (isFirstPerson) {
      this.camera.position.set(p.x, p.y + this.eyeOffsetY + viewBobY, p.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.y = p.yaw;
      this.camera.rotation.x = this.camPitch;
      this.camera.rotation.z = 0;
    } else {
      this.currentCamDist = dt > 0
        ? damp(this.currentCamDist, this.settings.camera.cameraDistance, 12, dt)
        : this.settings.camera.cameraDistance;
      const cosP = Math.cos(this.camPitch);
      const sinP = Math.sin(this.camPitch);
      const pivotY = p.y + this.eyeOffsetY - 0.12 + viewBobY * 0.5;
      const camX = p.x + sinY * cosP * this.currentCamDist;
      const camZ = p.z + cosY * cosP * this.currentCamDist;
      const camY = Math.max(0.45, pivotY + sinP * this.currentCamDist);
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(p.x - sinY * 1.5, pivotY, p.z - cosY * 1.5);
    }

    // Articulated Bot Rig + Stride + Swing + Flinch + 3D HP Bar
    this.botRig.root.visible = b.alive;
    if (b.alive) {
      this.botRig.root.position.set(b.x, b.y, b.z);
      this.botRig.root.rotation.y = b.yaw;
      this.setBotFlash(b.hitFlashTimer > 0);

      const botSwingSin = Math.sin(this.botWalkPhase);
      const botStride = this.botMoveBlend * (b.onGround ? 0.65 : 0.25);
      const botBounce = Math.abs(Math.cos(this.botWalkPhase)) * 0.055 * this.botMoveBlend * (b.onGround ? 1 : 0);
      const botIdle = Math.sin(this.animTime * 2.2 + 1.1) * 0.015 * (1 - this.botMoveBlend);
      const flinchTilt = this.botFlinch * 0.42;

      let botSlash = 0;
      if (this.botSwingTimer > 0) {
        const s = 1 - this.botSwingTimer / 0.22;
        botSlash = -1.55 * Math.sin(s * Math.PI);
      }

      this.botRig.bodyPivot.position.y = 0.68 + botIdle + botBounce - this.botFlinch * 0.08;
      this.botRig.bodyPivot.rotation.set(flinchTilt - 0.08 * this.botMoveBlend, 0, this.botFlinch * 0.12);
      this.botRig.leftShoulder.rotation.set(-botSwingSin * botStride - this.botFlinch * 0.75, 0, 0.08 + this.botFlinch * 0.45);
      this.botRig.rightShoulder.rotation.set(botSwingSin * botStride - this.botFlinch * 0.75 + botSlash, 0, -0.08 - this.botFlinch * 0.45);
      this.botRig.leftHip.rotation.x = botSwingSin * botStride - this.botFlinch * 0.25;
      this.botRig.rightHip.rotation.x = -botSwingSin * botStride + this.botFlinch * 0.2;

      const ratio = Math.max(0.001, b.hp / b.maxHp);
      this.botHpFill.scale.x = ratio;
      this.botHpFill.position.x = -(1 - ratio) * 0.51;
      this.hpFillMat.color.setHex(ratio > 0.5 ? 0x22c55e : ratio > 0.25 ? 0xf59e0b : 0xef4444);
      this.botHpGroup.lookAt(this.camera.position);
    }

    const showHb = this.settings.hud.showHitboxes;
    this.playerHitboxLine.visible = showHb && p.alive && !isFirstPerson;
    if (this.playerHitboxLine.visible) {
      const ph = getFighterHeight(p);
      this.playerHitboxLine.scale.set(1, ph, 1);
      this.playerHitboxLine.position.y = ph * 0.5;
    }
    this.botHitboxLine.visible = showHb && b.alive;
    if (this.botHitboxLine.visible) {
      const bh = getFighterHeight(b);
      this.botHitboxLine.scale.set(1, bh, 1);
      this.botHitboxLine.position.y = bh * 0.5;
    }

    // Unified placement preview & debug placement ray
    if (p.alive) {
      this.computeEyeCrosshairRay(this._rayOrigin, this._rayDir);
      resolvePlacementTarget(
        this.world,
        p,
        b,
        this._rayOrigin.x,
        this._rayOrigin.y,
        this._rayOrigin.z,
        this._rayDir.x,
        this._rayDir.y,
        this._rayDir.z,
        this.currentMoveForward,
        this._rayHit,
        this._placeTarget,
      );
    } else {
      this._placeTarget.valid = false;
    }

    this.ghostMesh.visible = p.alive && !this.modalOpen && this._placeTarget.valid;
    if (this.ghostMesh.visible) {
      this.ghostMesh.position.set(
        this._placeTarget.px + 0.5,
        this._placeTarget.py + 0.5,
        this._placeTarget.pz + 0.5,
      );
    }

    this.placementRayLine.visible = showHb && p.alive;
    if (this.placementRayLine.visible) {
      this.placementRayPositions[0] = this._rayOrigin.x;
      this.placementRayPositions[1] = this._rayOrigin.y;
      this.placementRayPositions[2] = this._rayOrigin.z;
      this.placementRayPositions[3] = this._placeTarget.rayEndX;
      this.placementRayPositions[4] = this._placeTarget.rayEndY;
      this.placementRayPositions[5] = this._placeTarget.rayEndZ;
      const posAttr = this.placementRayGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
    }
  }

  private emitSnapshot(force = false): void {
    const hitMarker = this.hitMarkerTimer > 0;
    const key = `${hitMarker}|${this.player.hp}|${this.player.alive}|${this.player.blocks}|${this.player.deaths}|${this.bot.hp}|${this.bot.alive}|${this.botRt.state}|${this.bot.blocks}|${this.bot.deaths}|${this.player.sprinting}|${this.player.crouching}`;

    if (force || key !== this.lastEmittedKey) {
      this.lastEmittedKey = key;
      const speed = Math.round(Math.hypot(this.player.vx, this.player.vz) * 10) / 10;
      this.onStateChange({
        hitMarker,
        playerHp: this.player.hp,
        playerMaxHp: this.player.maxHp,
        playerAlive: this.player.alive,
        playerBlocks: this.player.blocks,
        playerDeaths: this.player.deaths,
        botHp: this.bot.hp,
        botMaxHp: this.bot.maxHp,
        botAlive: this.bot.alive,
        botState: this.botRt.state,
        botBlocks: this.bot.blocks,
        botDeaths: this.bot.deaths,
        sprinting: this.player.sprinting,
        crouching: this.player.crouching,
        speed,
        posX: Math.round(this.player.x * 10) / 10,
        posZ: Math.round(this.player.z * 10) / 10,
      });
    }
  }

  private scheduleNextTick(): void {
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
          this.frameId = window.setTimeout(this.tick, 16);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    this.tickScheduled = false;
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.fpsFrames += 1;
    if (this.fpsLastSample === 0) {
      this.fpsLastSample = now;
    } else if (now - this.fpsLastSample >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLastSample));
      this.fpsFrames = 0;
      this.fpsLastSample = now;
    }

    if (this.modalOpen) {
      this.syncVisuals(0);
      this.renderer.render(this.scene, this.camera);
      this.scheduleNextTick();
      return;
    }

    if (this.swingTimer > 0) this.swingTimer = Math.max(0, this.swingTimer - dt);
    if (this.botSwingTimer > 0) this.botSwingTimer = Math.max(0, this.botSwingTimer - dt);
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);

    const kbRight =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbFwd =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const inputRight = Math.max(-1, Math.min(1, kbRight + this.joyX));
    const inputFwd = Math.max(-1, Math.min(1, kbFwd + this.joyY));
    this.currentMoveForward = inputFwd;
    const jumpPressed = this.virtualJump || this.keys.has('Space');

    const crouchPressed =
      this.settings.controls.crouchMode === 'toggle'
        ? this.crouchToggled
        : this.virtualCrouchHeld || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyC');

    const sprintPressed =
      this.settings.controls.sprintMode === 'auto'
        ? true
        : this.settings.controls.sprintMode === 'toggle'
          ? this.sprintToggled
          : this.virtualSprintHeld || this.keys.has('ControlLeft') || this.keys.has('ControlRight');

    const playerStepRes = stepFighter(
      this.world,
      this.player,
      {
        right: inputRight,
        forward: inputFwd,
        jump: jumpPressed,
        sprint: sprintPressed,
        crouch: crouchPressed,
      },
      dt,
    );

    if (this.player.justJumped && this.settings.audio.movementSfx) {
      sfx.playJump();
    }
    if (this.player.justLanded) {
      this.landSquash = 1.0;
      if (this.settings.audio.movementSfx) sfx.playLand();
    }

    const aiRes = stepBotAI(this.world, this.bot, this.player, this.botRt, dt);
    if (aiRes.swung) {
      this.botSwingTimer = 0.22;
      if (this.settings.audio.combatSfx) sfx.playSwing();
    }
    if (aiRes.hitPlayer && this.settings.audio.combatSfx) {
      sfx.playHitEnemy(aiRes.killedPlayer);
    }

    const botStepRes = stepFighter(this.world, this.bot, aiRes.input, dt);
    resolveFighterCollision(this.player, this.bot);

    if (this.placeHeld && this.player.alive && !this.modalOpen) {
      this.placeRepeatTimer -= dt;
      if (this.placeRepeatTimer <= 0) {
        this.placeRepeatTimer += PHYSICS.placeRepeatInterval;
        this.triggerPlaceBlock();
      }
    }

    this.syncPlacedBlocksMesh();
    this.syncVisuals(dt);

    if (this.settings.hud.showTelemetry) {
      this.telemetryAccum += dt;
      if (this.telemetryAccum >= 0.15) {
        this.telemetryAccum = 0;
        this.emitSnapshot(true);
      }
    }
    if (
      playerStepRes.died ||
      playerStepRes.respawned ||
      botStepRes.died ||
      botStepRes.respawned ||
      aiRes.hitPlayer ||
      aiRes.placedBlock ||
      this.hitMarkerTimer === 0
    ) {
      this.emitSnapshot();
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };
}
