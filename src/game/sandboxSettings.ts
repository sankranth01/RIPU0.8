export type SprintMode = 'auto' | 'toggle' | 'hold';
export type CrouchMode = 'toggle' | 'hold';
export type CameraPerspective = 'third' | 'first';
export type CrosshairStyle = 'cross' | 'dot' | 'circle' | 'tshape';
export type TuningPresetId = 'classic' | 'snappy' | 'combo';

export interface ControlSettings {
  touchSensitivity: number;
  mouseSensitivity: number;
  invertY: boolean;
  joystickScale: number;
  joystickOpacity: number;
  joystickDeadzone: number;
  buttonScale: number;
  buttonOpacity: number;
  leftHanded: boolean;
  sprintMode: SprintMode;
  crouchMode: CrouchMode;
  showSprintButton: boolean;
  showCrouchButton: boolean;
}

export interface CameraDisplaySettings {
  perspective: CameraPerspective;
  cameraDistance: number;
  fov: number;
  sprintFovKick: boolean;
  viewBobbing: boolean;
  hitShake: boolean;
  pixelRatioCap: number;
  fogEnabled: boolean;
}

export interface CrosshairHudSettings {
  showCrosshair: boolean;
  crosshairStyle: CrosshairStyle;
  crosshairSize: number;
  crosshairThickness: number;
  crosshairColor: string;
  showHitmarker: boolean;
  showFps: boolean;
  showBotHp: boolean;
  showTelemetry: boolean;
}

export interface AudioHapticsSettings {
  muted: boolean;
  masterVolume: number;
  combatSfx: boolean;
  movementSfx: boolean;
  haptics: boolean;
}

export interface PhysicsPvpSettings {
  walkSpeed: number;
  sprintMultiplier: number;
  crouchMultiplier: number;
  jumpVel: number;
  gravity: number;
  airControl: number;
  meleeReach: number;
  meleeDamage: number;
  attackCooldown: number;
  knockbackHorizontal: number;
  knockbackVertical: number;
  botRespawnDelay: number;
}

export interface SandboxSettings {
  controls: ControlSettings;
  camera: CameraDisplaySettings;
  hud: CrosshairHudSettings;
  audio: AudioHapticsSettings;
  physics: PhysicsPvpSettings;
}

export const SETTINGS_STORAGE_KEY = 'skybed_sandbox_settings_v2';

export const CROSSHAIR_COLORS: ReadonlyArray<{ label: string; value: string }> = [
  { label: 'White', value: '#f8fafc' },
  { label: 'Cyan', value: '#22d3ee' },
  { label: 'Amber', value: '#fde047' },
  { label: 'Emerald', value: '#4ade80' },
  { label: 'Rose', value: '#fb7185' },
];

export const DEFAULT_CONTROLS: ControlSettings = {
  touchSensitivity: 1.0,
  mouseSensitivity: 1.0,
  invertY: false,
  joystickScale: 1.0,
  joystickOpacity: 0.9,
  joystickDeadzone: 8,
  buttonScale: 1.0,
  buttonOpacity: 0.9,
  leftHanded: false,
  sprintMode: 'auto',
  crouchMode: 'toggle',
  showSprintButton: true,
  showCrouchButton: true,
};

export const DEFAULT_CAMERA: CameraDisplaySettings = {
  perspective: 'third',
  cameraDistance: 5.4,
  fov: 70,
  sprintFovKick: true,
  viewBobbing: true,
  hitShake: true,
  pixelRatioCap: 0.85,
  fogEnabled: true,
};

export const DEFAULT_HUD: CrosshairHudSettings = {
  showCrosshair: true,
  crosshairStyle: 'cross',
  crosshairSize: 24,
  crosshairThickness: 1.8,
  crosshairColor: '#f8fafc',
  showHitmarker: true,
  showFps: true,
  showBotHp: true,
  showTelemetry: false,
};

export const DEFAULT_AUDIO: AudioHapticsSettings = {
  muted: false,
  masterVolume: 0.75,
  combatSfx: true,
  movementSfx: true,
  haptics: true,
};

export const DEFAULT_PHYSICS: PhysicsPvpSettings = {
  walkSpeed: 7.2,
  sprintMultiplier: 1.3,
  crouchMultiplier: 0.48,
  jumpVel: 9.4,
  gravity: 28,
  airControl: 0.85,
  meleeReach: 4.5,
  meleeDamage: 5,
  attackCooldown: 0.22,
  knockbackHorizontal: 7.5,
  knockbackVertical: 3.8,
  botRespawnDelay: 2.0,
};

export function createDefaultSettings(): SandboxSettings {
  return {
    controls: { ...DEFAULT_CONTROLS },
    camera: { ...DEFAULT_CAMERA },
    hud: { ...DEFAULT_HUD },
    audio: { ...DEFAULT_AUDIO },
    physics: { ...DEFAULT_PHYSICS },
  };
}

export const PHYSICS_PRESETS: Record<TuningPresetId, { label: string; physics: Partial<PhysicsPvpSettings> }> = {
  classic: {
    label: 'Classic Bedwars',
    physics: { ...DEFAULT_PHYSICS },
  },
  snappy: {
    label: 'Snappy Arcade',
    physics: {
      walkSpeed: 8.2,
      sprintMultiplier: 1.35,
      jumpVel: 10.2,
      gravity: 31,
      airControl: 0.95,
      attackCooldown: 0.18,
      knockbackHorizontal: 8.5,
      knockbackVertical: 4.2,
    },
  },
  combo: {
    label: 'Combo Juggle',
    physics: {
      walkSpeed: 7.5,
      sprintMultiplier: 1.32,
      jumpVel: 9.6,
      gravity: 25,
      airControl: 0.92,
      meleeReach: 4.8,
      meleeDamage: 4,
      attackCooldown: 0.16,
      knockbackHorizontal: 9.5,
      knockbackVertical: 6.2,
    },
  },
};

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

function pickBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

export function sanitizeSettings(raw: unknown): SandboxSettings {
  const base = createDefaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const src = raw as Partial<Record<keyof SandboxSettings, Record<string, unknown>>>;

  if (src.controls && typeof src.controls === 'object') {
    const c = src.controls;
    base.controls = {
      touchSensitivity: clampNum(c.touchSensitivity, 0.3, 2.5, DEFAULT_CONTROLS.touchSensitivity),
      mouseSensitivity: clampNum(c.mouseSensitivity, 0.3, 2.5, DEFAULT_CONTROLS.mouseSensitivity),
      invertY: pickBool(c.invertY, DEFAULT_CONTROLS.invertY),
      joystickScale: clampNum(c.joystickScale, 0.75, 1.35, DEFAULT_CONTROLS.joystickScale),
      joystickOpacity: clampNum(c.joystickOpacity, 0.35, 1.0, DEFAULT_CONTROLS.joystickOpacity),
      joystickDeadzone: clampNum(c.joystickDeadzone, 2, 20, DEFAULT_CONTROLS.joystickDeadzone),
      buttonScale: clampNum(c.buttonScale, 0.75, 1.35, DEFAULT_CONTROLS.buttonScale),
      buttonOpacity: clampNum(c.buttonOpacity, 0.35, 1.0, DEFAULT_CONTROLS.buttonOpacity),
      leftHanded: pickBool(c.leftHanded, DEFAULT_CONTROLS.leftHanded),
      sprintMode:
        c.sprintMode === 'auto' || c.sprintMode === 'toggle' || c.sprintMode === 'hold'
          ? c.sprintMode
          : DEFAULT_CONTROLS.sprintMode,
      crouchMode: c.crouchMode === 'toggle' || c.crouchMode === 'hold' ? c.crouchMode : DEFAULT_CONTROLS.crouchMode,
      showSprintButton: pickBool(c.showSprintButton, DEFAULT_CONTROLS.showSprintButton),
      showCrouchButton: pickBool(c.showCrouchButton, DEFAULT_CONTROLS.showCrouchButton),
    };
  }

  if (src.camera && typeof src.camera === 'object') {
    const cam = src.camera;
    base.camera = {
      perspective: cam.perspective === 'first' || cam.perspective === 'third' ? cam.perspective : DEFAULT_CAMERA.perspective,
      cameraDistance: clampNum(cam.cameraDistance, 3.2, 8.5, DEFAULT_CAMERA.cameraDistance),
      fov: clampNum(cam.fov, 60, 105, DEFAULT_CAMERA.fov),
      sprintFovKick: pickBool(cam.sprintFovKick, DEFAULT_CAMERA.sprintFovKick),
      viewBobbing: pickBool(cam.viewBobbing, DEFAULT_CAMERA.viewBobbing),
      hitShake: pickBool(cam.hitShake, DEFAULT_CAMERA.hitShake),
      pixelRatioCap: clampNum(cam.pixelRatioCap, 0.55, 1.25, DEFAULT_CAMERA.pixelRatioCap),
      fogEnabled: pickBool(cam.fogEnabled, DEFAULT_CAMERA.fogEnabled),
    };
  }

  if (src.hud && typeof src.hud === 'object') {
    const h = src.hud;
    const validColor =
      typeof h.crosshairColor === 'string' && CROSSHAIR_COLORS.some((item) => item.value === h.crosshairColor)
        ? h.crosshairColor
        : DEFAULT_HUD.crosshairColor;
    base.hud = {
      showCrosshair: pickBool(h.showCrosshair, DEFAULT_HUD.showCrosshair),
      crosshairStyle:
        h.crosshairStyle === 'cross' ||
        h.crosshairStyle === 'dot' ||
        h.crosshairStyle === 'circle' ||
        h.crosshairStyle === 'tshape'
          ? h.crosshairStyle
          : DEFAULT_HUD.crosshairStyle,
      crosshairSize: clampNum(h.crosshairSize, 14, 34, DEFAULT_HUD.crosshairSize),
      crosshairThickness: clampNum(h.crosshairThickness, 1.0, 3.5, DEFAULT_HUD.crosshairThickness),
      crosshairColor: validColor,
      showHitmarker: pickBool(h.showHitmarker, DEFAULT_HUD.showHitmarker),
      showFps: pickBool(h.showFps, DEFAULT_HUD.showFps),
      showBotHp: pickBool(h.showBotHp, DEFAULT_HUD.showBotHp),
      showTelemetry: pickBool(h.showTelemetry, DEFAULT_HUD.showTelemetry),
    };
  }

  if (src.audio && typeof src.audio === 'object') {
    const a = src.audio;
    base.audio = {
      muted: pickBool(a.muted, DEFAULT_AUDIO.muted),
      masterVolume: clampNum(a.masterVolume, 0, 1, DEFAULT_AUDIO.masterVolume),
      combatSfx: pickBool(a.combatSfx, DEFAULT_AUDIO.combatSfx),
      movementSfx: pickBool(a.movementSfx, DEFAULT_AUDIO.movementSfx),
      haptics: pickBool(a.haptics, DEFAULT_AUDIO.haptics),
    };
  }

  if (src.physics && typeof src.physics === 'object') {
    const p = src.physics;
    base.physics = {
      walkSpeed: clampNum(p.walkSpeed, 4.5, 11.0, DEFAULT_PHYSICS.walkSpeed),
      sprintMultiplier: clampNum(p.sprintMultiplier, 1.1, 1.6, DEFAULT_PHYSICS.sprintMultiplier),
      crouchMultiplier: clampNum(p.crouchMultiplier, 0.35, 0.75, DEFAULT_PHYSICS.crouchMultiplier),
      jumpVel: clampNum(p.jumpVel, 6.5, 13.5, DEFAULT_PHYSICS.jumpVel),
      gravity: clampNum(p.gravity, 16, 40, DEFAULT_PHYSICS.gravity),
      airControl: clampNum(p.airControl, 0.25, 1.0, DEFAULT_PHYSICS.airControl),
      meleeReach: clampNum(p.meleeReach, 2.5, 6.5, DEFAULT_PHYSICS.meleeReach),
      meleeDamage: clampNum(p.meleeDamage, 1, 10, DEFAULT_PHYSICS.meleeDamage),
      attackCooldown: clampNum(p.attackCooldown, 0.12, 0.5, DEFAULT_PHYSICS.attackCooldown),
      knockbackHorizontal: clampNum(p.knockbackHorizontal, 2.0, 14.0, DEFAULT_PHYSICS.knockbackHorizontal),
      knockbackVertical: clampNum(p.knockbackVertical, 0.0, 8.0, DEFAULT_PHYSICS.knockbackVertical),
      botRespawnDelay: clampNum(p.botRespawnDelay, 0.5, 5.0, DEFAULT_PHYSICS.botRespawnDelay),
    };
  }

  return base;
}

export function loadSandboxSettings(): SandboxSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultSettings();
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return createDefaultSettings();
  }
}

export function saveSandboxSettings(settings: SandboxSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}
