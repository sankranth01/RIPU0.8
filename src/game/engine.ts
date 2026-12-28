import * as THREE from 'three';
import {
  ARENA_HALF_SIZE,
  BOT_MAX_HP,
  HITMARKER_DURATION,
  MELEE_COOLDOWN,
  attemptMeleeHit,
  createInitialBot,
  createInitialPlayer,
  resetBot,
  resetPlayer,
  resolvePlayerBotCollision,
  stepBot,
  stepPlayer,
} from './sandboxLogic';

const MAX_PIXEL_RATIO = 0.85;
const CAM_DIST = 5.4;
const CAM_PIVOT_Y = 1.45;
const CAM_MIN_PITCH = -0.35;
const CAM_MAX_PITCH = 1.15;
const TOUCH_LOOK_SENS = 0.006;
const MOUSE_LOOK_SENS = 0.004;

export interface SandboxSnapshot {
  hitMarker: boolean;
  botHp: number;
  botMaxHp: number;
  botAlive: boolean;
}

interface CharacterRig {
  root: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  bodyParts: THREE.Mesh[];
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

/**
 * Single merged vertex-colored 64x64 checker slab + thin side skirt (1 draw call, zero textures).
 */
function buildCheckerGroundGeometry(): THREE.BufferGeometry {
  const size = ARENA_HALF_SIZE * 2;
  const sideSkirt = 4; // 4 outer walls
  const totalQuads = size * size + sideSkirt;
  const verts = new Float32Array(totalQuads * 6 * 3);
  const norms = new Float32Array(totalQuads * 6 * 3);
  const cols = new Float32Array(totalQuads * 6 * 3);

  const cLight = new THREE.Color(0x88b074);
  const cDark = new THREE.Color(0x789e66);
  const cSkirt = new THREE.Color(0x526052);

  let ptr = 0;
  const pushVert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, col: THREE.Color) => {
    verts[ptr] = x;
    verts[ptr + 1] = y;
    verts[ptr + 2] = z;
    norms[ptr] = nx;
    norms[ptr + 1] = ny;
    norms[ptr + 2] = nz;
    cols[ptr] = col.r;
    cols[ptr + 1] = col.g;
    cols[ptr + 2] = col.b;
    ptr += 3;
  };

  for (let gx = -ARENA_HALF_SIZE; gx < ARENA_HALF_SIZE; gx++) {
    for (let gz = -ARENA_HALF_SIZE; gz < ARENA_HALF_SIZE; gz++) {
      const col = (gx + gz) & 1 ? cDark : cLight;
      const x0 = gx;
      const x1 = gx + 1;
      const z0 = gz;
      const z1 = gz + 1;
      pushVert(x0, 0, z0, 0, 1, 0, col);
      pushVert(x0, 0, z1, 0, 1, 0, col);
      pushVert(x1, 0, z1, 0, 1, 0, col);
      pushVert(x0, 0, z0, 0, 1, 0, col);
      pushVert(x1, 0, z1, 0, 1, 0, col);
      pushVert(x1, 0, z0, 0, 1, 0, col);
    }
  }

  const h = ARENA_HALF_SIZE;
  const yBot = -2.0;
  // North (-Z)
  pushVert(-h, 0, -h, 0, 0, -1, cSkirt);
  pushVert(h, 0, -h, 0, 0, -1, cSkirt);
  pushVert(h, yBot, -h, 0, 0, -1, cSkirt);
  pushVert(-h, 0, -h, 0, 0, -1, cSkirt);
  pushVert(h, yBot, -h, 0, 0, -1, cSkirt);
  pushVert(-h, yBot, -h, 0, 0, -1, cSkirt);
  // South (+Z)
  pushVert(h, 0, h, 0, 0, 1, cSkirt);
  pushVert(-h, 0, h, 0, 0, 1, cSkirt);
  pushVert(-h, yBot, h, 0, 0, 1, cSkirt);
  pushVert(h, 0, h, 0, 0, 1, cSkirt);
  pushVert(-h, yBot, h, 0, 0, 1, cSkirt);
  pushVert(h, yBot, h, 0, 0, 1, cSkirt);
  // West (-X)
  pushVert(-h, 0, h, -1, 0, 0, cSkirt);
  pushVert(-h, 0, -h, -1, 0, 0, cSkirt);
  pushVert(-h, yBot, -h, -1, 0, 0, cSkirt);
  pushVert(-h, 0, h, -1, 0, 0, cSkirt);
  pushVert(-h, yBot, -h, -1, 0, 0, cSkirt);
  pushVert(-h, yBot, h, -1, 0, 0, cSkirt);
  // East (+X)
  pushVert(h, 0, -h, 1, 0, 0, cSkirt);
  pushVert(h, 0, h, 1, 0, 0, cSkirt);
  pushVert(h, yBot, h, 1, 0, 0, cSkirt);
  pushVert(h, 0, -h, 1, 0, 0, cSkirt);
  pushVert(h, yBot, h, 1, 0, 0, cSkirt);
  pushVert(h, yBot, -h, 1, 0, 0, cSkirt);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norms, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeBoundingSphere();
  return geo;
}

function buildBlockyCharacter(
  material: THREE.Material,
  sharedGeos: {
    head: THREE.BoxGeometry;
    torso: THREE.BoxGeometry;
    limb: THREE.BoxGeometry;
  },
): CharacterRig {
  const root = new THREE.Group();
  const torso = new THREE.Mesh(sharedGeos.torso, material);
  torso.position.set(0, 1.0, 0);

  const head = new THREE.Mesh(sharedGeos.head, material);
  head.position.set(0, 1.58, 0);

  const leftArm = new THREE.Mesh(sharedGeos.limb, material);
  leftArm.position.set(-0.34, 1.0, 0);

  const rightArm = new THREE.Mesh(sharedGeos.limb, material);
  rightArm.position.set(0.34, 1.0, 0);

  const leftLeg = new THREE.Mesh(sharedGeos.limb, material);
  leftLeg.position.set(-0.14, 0.34, 0);

  const rightLeg = new THREE.Mesh(sharedGeos.limb, material);
  rightLeg.position.set(0.14, 0.34, 0);

  root.add(torso, head, leftArm, rightArm, leftLeg, rightLeg);
  return {
    root,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    bodyParts: [torso, head, leftArm, rightArm, leftLeg, rightLeg],
  };
}

export class BedWarsEngine {
  private container: HTMLElement;
  private onStateChange: (snap: SandboxSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private groundGeo: THREE.BufferGeometry;
  private groundMat: THREE.MeshLambertMaterial;
  private blueMat: THREE.MeshLambertMaterial;
  private redMat: THREE.MeshLambertMaterial;
  private whiteFlashMat: THREE.MeshLambertMaterial;
  private hpBgGeo: THREE.PlaneGeometry;
  private hpBgMat: THREE.MeshBasicMaterial;
  private hpFillGeo: THREE.PlaneGeometry;
  private hpFillMat: THREE.MeshBasicMaterial;
  private charGeos: {
    head: THREE.BoxGeometry;
    torso: THREE.BoxGeometry;
    limb: THREE.BoxGeometry;
  };

  private playerRig: CharacterRig;
  private botRig: CharacterRig;
  private botHpGroup: THREE.Group;
  private botHpFill: THREE.Mesh;

  private player = createInitialPlayer();
  private bot = createInitialBot();
  private botFlashActive = false;

  private camPitch = 0.28;
  private swingTimer = 0;
  private attackCooldown = 0;
  private hitMarkerTimer = 0;
  private walkPhase = 0;

  // Input state
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private virtualJump = false;
  private dragLookActive = false;
  private lookPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;

  // Snapshot dedupe (zero per-frame React updates)
  private lastEmittedHitMarker = false;
  private lastEmittedBotHp = BOT_MAX_HP;
  private lastEmittedBotAlive = true;

  // Single rAF loop & FPS counter
  private frameId = 0;
  private tickScheduled = false;
  private disposed = false;
  private lastTime = 0;
  private fpsFrames = 0;
  private fpsLastSample = 0;
  private currentFps = 0;

  private cleanupFns: Array<() => void> = [];

  constructor(container: HTMLElement, onStateChange: (snap: SandboxSnapshot) => void) {
    this.container = container;
    this.onStateChange = onStateChange;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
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
    this.scene.fog = new THREE.Fog(0x88b8e6, 36, 95);

    this.camera = new THREE.PerspectiveCamera(68, initW / initH, 0.1, 140);

    const hemi = new THREE.HemisphereLight(0xdceeff, 0x4f684c, 1.0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4dd, 1.25);
    sun.position.set(24, 42, 18);
    sun.castShadow = false;
    this.scene.add(sun);

    // One flat vertex-colored 64x64 checker ground (1 draw call, zero textures)
    this.groundGeo = buildCheckerGroundGeometry();
    this.groundMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const groundMesh = new THREE.Mesh(this.groundGeo, this.groundMat);
    groundMesh.castShadow = false;
    groundMesh.receiveShadow = false;
    this.scene.add(groundMesh);

    // Shared flat-color materials (1 per color)
    this.blueMat = new THREE.MeshLambertMaterial({ color: 0x2f7cf6 });
    this.redMat = new THREE.MeshLambertMaterial({ color: 0xe5484d });
    this.whiteFlashMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.hpBgMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    this.hpFillMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

    this.charGeos = {
      head: new THREE.BoxGeometry(0.46, 0.46, 0.46),
      torso: new THREE.BoxGeometry(0.48, 0.64, 0.28),
      limb: new THREE.BoxGeometry(0.2, 0.66, 0.22),
    };

    this.playerRig = buildBlockyCharacter(this.blueMat, this.charGeos);
    this.scene.add(this.playerRig.root);

    this.botRig = buildBlockyCharacter(this.redMat, this.charGeos);
    this.scene.add(this.botRig.root);

    // Lightweight 3D HP indicator bar above bot head (zero DOM updates, zero textures)
    this.hpBgGeo = new THREE.PlaneGeometry(1.1, 0.14);
    this.hpFillGeo = new THREE.PlaneGeometry(1.02, 0.08);
    this.botHpGroup = new THREE.Group();
    this.botHpGroup.position.set(0, 2.15, 0);
    const hpBg = new THREE.Mesh(this.hpBgGeo, this.hpBgMat);
    this.botHpFill = new THREE.Mesh(this.hpFillGeo, this.hpFillMat);
    this.botHpFill.position.z = 0.01;
    this.botHpGroup.add(hpBg, this.botHpFill);
    this.botRig.root.add(this.botHpGroup);

    this.syncVisuals();
    this.bindEvents();
    this.emitSnapshot(true);

    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  setJoystickMove(x: number, y: number): void {
    this.joyX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
    this.joyY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  }

  setVirtualJump(down: boolean): void {
    this.virtualJump = down;
  }

  triggerAttack(): void {
    if (this.attackCooldown > 0) return;
    this.attackCooldown = MELEE_COOLDOWN;
    this.swingTimer = 0.18;
    const res = attemptMeleeHit(this.player, this.bot);
    if (res.hit) {
      this.hitMarkerTimer = HITMARKER_DURATION;
      this.emitSnapshot();
    }
  }

  resetArena(): void {
    resetPlayer(this.player);
    resetBot(this.bot, false);
    this.camPitch = 0.28;
    this.swingTimer = 0;
    this.attackCooldown = 0;
    this.hitMarkerTimer = 0;
    this.walkPhase = 0;
    this.setBotFlash(false);
    this.syncVisuals();
    this.emitSnapshot(true);
  }

  getFps(): number {
    return this.currentFps;
  }

  getSandboxState() {
    return {
      player: { ...this.player },
      bot: { ...this.bot },
      camPitch: this.camPitch,
      hitMarker: this.hitMarkerTimer > 0,
      drawCalls: this.renderer.info.render.calls,
      texturesLoaded: this.renderer.info.memory.textures,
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
    this.blueMat.dispose();
    this.redMat.dispose();
    this.whiteFlashMat.dispose();
    this.hpBgGeo.dispose();
    this.hpBgMat.dispose();
    this.hpFillGeo.dispose();
    this.hpFillMat.dispose();
    this.charGeos.head.dispose();
    this.charGeos.torso.dispose();
    this.charGeos.limb.dispose();
    this.renderer.dispose();
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
      this.renderer.setSize(w, h);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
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
      this.keys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const clearAllInputs = () => {
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.virtualJump = false;
      this.dragLookActive = false;
      this.lookPointerId = null;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.target !== canvas) return;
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
      if (!this.dragLookActive || this.lookPointerId !== e.pointerId) return;
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      const sens = e.pointerType === 'mouse' ? MOUSE_LOOK_SENS : TOUCH_LOOK_SENS;
      this.player.yaw -= dx * sens;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, CAM_MIN_PITCH, CAM_MAX_PITCH);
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
    for (const part of this.botRig.bodyParts) {
      part.material = mat;
    }
  }

  private syncVisuals(): void {
    const p = this.player;
    this.playerRig.root.position.set(p.x, p.y, p.z);
    this.playerRig.root.rotation.y = p.yaw;

    // Minimal deterministic limb swing that settles cleanly to 0 when stationary
    const moving = Math.hypot(p.vx, p.vz) > 0.01 && p.onGround;
    if (moving) {
      const s = Math.sin(this.walkPhase) * 0.55;
      this.playerRig.leftLeg.rotation.x = s;
      this.playerRig.rightLeg.rotation.x = -s;
      this.playerRig.leftArm.rotation.x = -s * 0.8;
    } else {
      this.playerRig.leftLeg.rotation.x = 0;
      this.playerRig.rightLeg.rotation.x = 0;
      this.playerRig.leftArm.rotation.x = 0;
    }

    if (this.swingTimer > 0) {
      const t = this.swingTimer / 0.18;
      this.playerRig.rightArm.rotation.x = -Math.sin(t * Math.PI) * 1.4;
    } else {
      this.playerRig.rightArm.rotation.x = moving ? Math.sin(this.walkPhase) * 0.44 : 0;
    }

    // Third-person orbit camera behind & above player
    const sinY = Math.sin(p.yaw);
    const cosY = Math.cos(p.yaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    const pivotY = p.y + CAM_PIVOT_Y;
    const camX = p.x + sinY * cosP * CAM_DIST;
    const camZ = p.z + cosY * cosP * CAM_DIST;
    const camY = Math.max(0.45, pivotY + sinP * CAM_DIST);
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(p.x - sinY * 1.5, pivotY, p.z - cosY * 1.5);

    // Bot visual + 3D billboarded HP bar
    const b = this.bot;
    this.botRig.root.visible = b.alive;
    if (b.alive) {
      this.botRig.root.position.set(b.x, b.y, b.z);
      this.botRig.root.lookAt(p.x, b.y, p.z);
      this.setBotFlash(b.hitFlashTimer > 0);

      const ratio = Math.max(0.001, b.hp / b.maxHp);
      this.botHpFill.scale.x = ratio;
      this.botHpFill.position.x = -(1 - ratio) * 0.51;
      this.hpFillMat.color.setHex(ratio > 0.5 ? 0x22c55e : ratio > 0.25 ? 0xf59e0b : 0xef4444);
      this.botHpGroup.lookAt(this.camera.position);
    }
  }

  private emitSnapshot(force = false): void {
    const hitMarker = this.hitMarkerTimer > 0;
    const botHp = this.bot.hp;
    const botAlive = this.bot.alive;
    if (
      force ||
      hitMarker !== this.lastEmittedHitMarker ||
      botHp !== this.lastEmittedBotHp ||
      botAlive !== this.lastEmittedBotAlive
    ) {
      this.lastEmittedHitMarker = hitMarker;
      this.lastEmittedBotHp = botHp;
      this.lastEmittedBotAlive = botAlive;
      this.onStateChange({
        hitMarker,
        botHp,
        botMaxHp: this.bot.maxHp,
        botAlive,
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

    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.swingTimer > 0) this.swingTimer = Math.max(0, this.swingTimer - dt);
    if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);

    const kbRight = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const kbFwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const inputRight = Math.max(-1, Math.min(1, kbRight + this.joyX));
    const inputFwd = Math.max(-1, Math.min(1, kbFwd + this.joyY));
    const jumpPressed = this.virtualJump || this.keys.has('Space');

    stepPlayer(this.player, inputRight, inputFwd, jumpPressed, dt);
    resolvePlayerBotCollision(this.player, this.bot);

    if (Math.hypot(this.player.vx, this.player.vz) > 0.01 && this.player.onGround) {
      this.walkPhase += dt * 11;
    } else {
      this.walkPhase = 0;
    }

    const botRespawned = stepBot(this.bot, dt);
    this.syncVisuals();

    if (botRespawned || this.hitMarkerTimer === 0) {
      this.emitSnapshot();
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };
}
