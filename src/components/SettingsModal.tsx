import React, { useState } from 'react';
import { Crosshair, Gamepad2, Sliders, Video, Volume2, X } from 'lucide-react';
import {
  CROSSHAIR_COLORS,
  DEFAULT_AUDIO,
  DEFAULT_CAMERA,
  DEFAULT_CONTROLS,
  DEFAULT_HUD,
  DEFAULT_PHYSICS,
  PHYSICS_PRESETS,
  SandboxSettings,
  TuningPresetId,
  createDefaultSettings,
} from '../game/sandboxSettings';

type SettingsTab = 'controls' | 'camera' | 'crosshair' | 'audio' | 'physics';

interface SettingsModalProps {
  settings: SandboxSettings;
  onChange: (next: SandboxSettings) => void;
  onClose: () => void;
}

const TABS: ReadonlyArray<{ id: SettingsTab; label: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'controls', label: 'Controls', Icon: Gamepad2 },
  { id: 'camera', label: 'Camera', Icon: Video },
  { id: 'crosshair', label: 'Crosshair', Icon: Crosshair },
  { id: 'audio', label: 'Audio', Icon: Volume2 },
  { id: 'physics', label: 'Physics & PvP', Icon: Sliders },
];

interface SliderRowProps {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  testId?: string;
  onChange: (v: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueText,
  value,
  min,
  max,
  step,
  testId,
  onChange,
}) => (
  <label className="block py-1">
    <div className="flex items-center justify-between gap-3 mb-1.5">
      <span className="text-sm font-medium text-slate-200">{label}</span>
      <span className="font-mono-num text-xs font-semibold text-amber-300">{valueText}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      data-testid={testId}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-2 accent-amber-400 cursor-pointer"
    />
  </label>
);

interface ToggleRowProps {
  label: string;
  checked: boolean;
  testId?: string;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, testId, onToggle }) => (
  <div className="flex items-center justify-between gap-3 py-1.5">
    <span className="text-sm font-medium text-slate-200">{label}</span>
    <button
      type="button"
      data-testid={testId}
      onClick={onToggle}
      className={`min-h-[38px] min-w-[74px] px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
        checked
          ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
          : 'bg-slate-950/60 border-white/15 text-slate-300 hover:text-white'
      }`}
    >
      {checked ? 'ON' : 'OFF'}
    </button>
  </div>
);

function SegmentedRow<T extends string>({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onSelect: (v: T) => void;
}) {
  return (
    <div className="py-1.5">
      <div className="text-sm font-medium text-slate-200 mb-2">{label}</div>
      <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-slate-950/70 border border-white/10">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onSelect(opt.value)}
            className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              value === opt.value
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onChange, onClose }) => {
  const [tab, setTab] = useState<SettingsTab>('controls');

  const updateControls = (patch: Partial<SandboxSettings['controls']>) =>
    onChange({ ...settings, controls: { ...settings.controls, ...patch } });
  const updateCamera = (patch: Partial<SandboxSettings['camera']>) =>
    onChange({ ...settings, camera: { ...settings.camera, ...patch } });
  const updateHud = (patch: Partial<SandboxSettings['hud']>) =>
    onChange({ ...settings, hud: { ...settings.hud, ...patch } });
  const updateAudio = (patch: Partial<SandboxSettings['audio']>) =>
    onChange({ ...settings, audio: { ...settings.audio, ...patch } });
  const updatePhysics = (patch: Partial<SandboxSettings['physics']>) =>
    onChange({ ...settings, physics: { ...settings.physics, ...patch } });

  const handleResetTab = () => {
    if (tab === 'controls') onChange({ ...settings, controls: { ...DEFAULT_CONTROLS } });
    else if (tab === 'camera') onChange({ ...settings, camera: { ...DEFAULT_CAMERA } });
    else if (tab === 'crosshair') onChange({ ...settings, hud: { ...DEFAULT_HUD } });
    else if (tab === 'audio') onChange({ ...settings, audio: { ...DEFAULT_AUDIO } });
    else onChange({ ...settings, physics: { ...DEFAULT_PHYSICS } });
  };

  const applyPreset = (id: TuningPresetId) => {
    updatePhysics(PHYSICS_PRESETS[id].physics);
  };

  return (
    <div
      data-testid="settings-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 pointer-events-auto"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-[680px] max-h-[90vh] flex flex-col rounded-2xl bg-slate-900/95 border border-white/15 text-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-2.5 border-b border-white/10 shrink-0">
          <h2 className="font-display text-lg font-bold text-white tracking-tight">Settings &amp; Sandbox Tuning</h2>
          <button
            type="button"
            aria-label="Close Settings"
            data-testid="settings-close-btn"
            onClick={onClose}
            className="w-10 h-10 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Settings Categories"
          className="flex items-center gap-1.5 px-5 py-2 bg-slate-950/50 border-b border-white/10 overflow-x-auto shrink-0"
        >
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`settings-tab-${id}`}
              onClick={() => setTab(id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'bg-white/5 text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {tab === 'controls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <div className="space-y-3">
                <SliderRow
                  label="Touch Look Sensitivity"
                  valueText={`${settings.controls.touchSensitivity.toFixed(1)}×`}
                  value={settings.controls.touchSensitivity}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  testId="setting-touch-sens"
                  onChange={(v) => updateControls({ touchSensitivity: v })}
                />
                <SliderRow
                  label="Mouse Sensitivity"
                  valueText={`${settings.controls.mouseSensitivity.toFixed(1)}×`}
                  value={settings.controls.mouseSensitivity}
                  min={0.3}
                  max={2.5}
                  step={0.1}
                  onChange={(v) => updateControls({ mouseSensitivity: v })}
                />
                <SliderRow
                  label="Joystick Size"
                  valueText={`${Math.round(settings.controls.joystickScale * 100)}%`}
                  value={settings.controls.joystickScale}
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  testId="setting-joy-scale"
                  onChange={(v) => updateControls({ joystickScale: v })}
                />
                <SliderRow
                  label="Joystick Opacity"
                  valueText={`${Math.round(settings.controls.joystickOpacity * 100)}%`}
                  value={settings.controls.joystickOpacity}
                  min={0.35}
                  max={1.0}
                  step={0.05}
                  onChange={(v) => updateControls({ joystickOpacity: v })}
                />
                <SliderRow
                  label="Joystick Deadzone"
                  valueText={`${Math.round(settings.controls.joystickDeadzone)}px`}
                  value={settings.controls.joystickDeadzone}
                  min={2}
                  max={20}
                  step={1}
                  onChange={(v) => updateControls({ joystickDeadzone: v })}
                />
              </div>

              <div className="space-y-3">
                <SliderRow
                  label="Action Buttons Size"
                  valueText={`${Math.round(settings.controls.buttonScale * 100)}%`}
                  value={settings.controls.buttonScale}
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  onChange={(v) => updateControls({ buttonScale: v })}
                />
                <SliderRow
                  label="Action Buttons Opacity"
                  valueText={`${Math.round(settings.controls.buttonOpacity * 100)}%`}
                  value={settings.controls.buttonOpacity}
                  min={0.35}
                  max={1.0}
                  step={0.05}
                  onChange={(v) => updateControls({ buttonOpacity: v })}
                />
                <SegmentedRow
                  label="Sprint Input Mode"
                  value={settings.controls.sprintMode}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'toggle', label: 'Toggle' },
                    { value: 'hold', label: 'Hold' },
                  ]}
                  onSelect={(v) => updateControls({ sprintMode: v })}
                />
                <SegmentedRow
                  label="Crouch Input Mode"
                  value={settings.controls.crouchMode}
                  options={[
                    { value: 'toggle', label: 'Toggle' },
                    { value: 'hold', label: 'Hold' },
                  ]}
                  onSelect={(v) => updateControls({ crouchMode: v })}
                />
                <ToggleRow
                  label="Invert Y-Axis"
                  checked={settings.controls.invertY}
                  onToggle={() => updateControls({ invertY: !settings.controls.invertY })}
                />
                <ToggleRow
                  label="Left-Handed Touch Layout"
                  checked={settings.controls.leftHanded}
                  testId="setting-left-handed"
                  onToggle={() => updateControls({ leftHanded: !settings.controls.leftHanded })}
                />
                <ToggleRow
                  label="Show Sprint Button"
                  checked={settings.controls.showSprintButton}
                  onToggle={() => updateControls({ showSprintButton: !settings.controls.showSprintButton })}
                />
                <ToggleRow
                  label="Show Crouch Button"
                  checked={settings.controls.showCrouchButton}
                  onToggle={() => updateControls({ showCrouchButton: !settings.controls.showCrouchButton })}
                />
              </div>
            </div>
          )}

          {tab === 'camera' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <div className="space-y-3">
                <SegmentedRow
                  label="Camera Perspective"
                  value={settings.camera.perspective}
                  options={[
                    { value: 'third', label: 'Third Person' },
                    { value: 'first', label: 'First Person' },
                  ]}
                  onSelect={(v) => updateCamera({ perspective: v })}
                />
                <SliderRow
                  label="Field of View (FOV)"
                  valueText={`${Math.round(settings.camera.fov)}°`}
                  value={settings.camera.fov}
                  min={60}
                  max={105}
                  step={1}
                  testId="setting-fov"
                  onChange={(v) => updateCamera({ fov: v })}
                />
                <SliderRow
                  label="Third-Person Distance"
                  valueText={`${settings.camera.cameraDistance.toFixed(1)}m`}
                  value={settings.camera.cameraDistance}
                  min={3.2}
                  max={8.5}
                  step={0.2}
                  onChange={(v) => updateCamera({ cameraDistance: v })}
                />
              </div>

              <div className="space-y-2">
                <SegmentedRow
                  label="Render Resolution Cap"
                  value={String(settings.camera.pixelRatioCap)}
                  options={[
                    { value: '0.65', label: 'Performance (0.65×)' },
                    { value: '0.85', label: 'Balanced (0.85×)' },
                    { value: '1', label: 'Sharp (1.0×)' },
                  ]}
                  onSelect={(v) => updateCamera({ pixelRatioCap: parseFloat(v) })}
                />
                <ToggleRow
                  label="Dynamic Sprint FOV Boost"
                  checked={settings.camera.sprintFovKick}
                  onToggle={() => updateCamera({ sprintFovKick: !settings.camera.sprintFovKick })}
                />
                <ToggleRow
                  label="View Bobbing"
                  checked={settings.camera.viewBobbing}
                  onToggle={() => updateCamera({ viewBobbing: !settings.camera.viewBobbing })}
                />
                <ToggleRow
                  label="Hit Camera Shake"
                  checked={settings.camera.hitShake}
                  onToggle={() => updateCamera({ hitShake: !settings.camera.hitShake })}
                />
                <ToggleRow
                  label="Distance Fog"
                  checked={settings.camera.fogEnabled}
                  onToggle={() => updateCamera({ fogEnabled: !settings.camera.fogEnabled })}
                />
              </div>
            </div>
          )}

          {tab === 'crosshair' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <div className="space-y-3">
                <SegmentedRow
                  label="Crosshair Style"
                  value={settings.hud.crosshairStyle}
                  options={[
                    { value: 'cross', label: 'Cross' },
                    { value: 'dot', label: 'Dot' },
                    { value: 'circle', label: 'Circle' },
                    { value: 'tshape', label: 'T-Shape' },
                  ]}
                  onSelect={(v) => updateHud({ crosshairStyle: v })}
                />
                <SliderRow
                  label="Crosshair Size"
                  valueText={`${Math.round(settings.hud.crosshairSize)}px`}
                  value={settings.hud.crosshairSize}
                  min={14}
                  max={34}
                  step={1}
                  onChange={(v) => updateHud({ crosshairSize: v })}
                />
                <SliderRow
                  label="Line Thickness"
                  valueText={`${settings.hud.crosshairThickness.toFixed(1)}px`}
                  value={settings.hud.crosshairThickness}
                  min={1.0}
                  max={3.5}
                  step={0.1}
                  onChange={(v) => updateHud({ crosshairThickness: v })}
                />
                <div className="py-1">
                  <div className="text-sm font-medium text-slate-200 mb-2">Crosshair Color</div>
                  <div className="flex flex-wrap gap-2">
                    {CROSSHAIR_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => updateHud({ crosshairColor: c.value })}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                          settings.hud.crosshairColor === c.value
                            ? 'bg-white/15 border-amber-300 text-white'
                            : 'bg-slate-950/60 border-white/15 text-slate-300 hover:text-white'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-sm border border-black/40" style={{ backgroundColor: c.value }} />
                        <span>{c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <ToggleRow
                  label="Show Crosshair"
                  checked={settings.hud.showCrosshair}
                  testId="setting-show-crosshair"
                  onToggle={() => updateHud({ showCrosshair: !settings.hud.showCrosshair })}
                />
                <ToggleRow
                  label="Show Hitmarker Flash"
                  checked={settings.hud.showHitmarker}
                  onToggle={() => updateHud({ showHitmarker: !settings.hud.showHitmarker })}
                />
                <ToggleRow
                  label="Show FPS Counter"
                  checked={settings.hud.showFps}
                  testId="setting-show-fps"
                  onToggle={() => updateHud({ showFps: !settings.hud.showFps })}
                />
                <ToggleRow
                  label="Show Bot HP Readout"
                  checked={settings.hud.showBotHp}
                  onToggle={() => updateHud({ showBotHp: !settings.hud.showBotHp })}
                />
                <ToggleRow
                  label="Show Speed & Coordinates"
                  checked={settings.hud.showTelemetry}
                  testId="setting-show-telemetry"
                  onToggle={() => updateHud({ showTelemetry: !settings.hud.showTelemetry })}
                />
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="max-w-[440px] space-y-3">
              <ToggleRow
                label="Mute All Audio"
                checked={settings.audio.muted}
                onToggle={() => updateAudio({ muted: !settings.audio.muted })}
              />
              <SliderRow
                label="Master Volume"
                valueText={`${Math.round(settings.audio.masterVolume * 100)}%`}
                value={settings.audio.masterVolume}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => updateAudio({ masterVolume: v })}
              />
              <ToggleRow
                label="Melee Swing & Hit SFX"
                checked={settings.audio.combatSfx}
                onToggle={() => updateAudio({ combatSfx: !settings.audio.combatSfx })}
              />
              <ToggleRow
                label="Footstep, Jump & Land SFX"
                checked={settings.audio.movementSfx}
                onToggle={() => updateAudio({ movementSfx: !settings.audio.movementSfx })}
              />
              <ToggleRow
                label="Touch Haptic Vibration"
                checked={settings.audio.haptics}
                onToggle={() => updateAudio({ haptics: !settings.audio.haptics })}
              />
            </div>
          )}

          {tab === 'physics' && (
            <div className="space-y-4">
              <div>
                <div className="text-xs font-semibold text-slate-400 mb-2">Quick Tuning Presets</div>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(PHYSICS_PRESETS) as TuningPresetId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      data-testid={`preset-${pid}`}
                      onClick={() => applyPreset(pid)}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-950/70 hover:bg-amber-400 hover:text-slate-950 border border-white/15 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {PHYSICS_PRESETS[pid].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 pt-2 border-t border-white/10">
                <SliderRow
                  label="Walk Speed"
                  valueText={`${settings.physics.walkSpeed.toFixed(1)} u/s`}
                  value={settings.physics.walkSpeed}
                  min={4.5}
                  max={11.0}
                  step={0.1}
                  testId="setting-walk-speed"
                  onChange={(v) => updatePhysics({ walkSpeed: v })}
                />
                <SliderRow
                  label="Sprint Multiplier"
                  valueText={`${settings.physics.sprintMultiplier.toFixed(2)}×`}
                  value={settings.physics.sprintMultiplier}
                  min={1.1}
                  max={1.6}
                  step={0.05}
                  onChange={(v) => updatePhysics({ sprintMultiplier: v })}
                />
                <SliderRow
                  label="Crouch Speed Factor"
                  valueText={`${Math.round(settings.physics.crouchMultiplier * 100)}%`}
                  value={settings.physics.crouchMultiplier}
                  min={0.35}
                  max={0.75}
                  step={0.05}
                  onChange={(v) => updatePhysics({ crouchMultiplier: v })}
                />
                <SliderRow
                  label="Jump Velocity"
                  valueText={`${settings.physics.jumpVel.toFixed(1)} u/s`}
                  value={settings.physics.jumpVel}
                  min={6.5}
                  max={13.5}
                  step={0.2}
                  onChange={(v) => updatePhysics({ jumpVel: v })}
                />
                <SliderRow
                  label="Gravity"
                  valueText={`${settings.physics.gravity.toFixed(0)} u/s²`}
                  value={settings.physics.gravity}
                  min={16}
                  max={40}
                  step={1}
                  onChange={(v) => updatePhysics({ gravity: v })}
                />
                <SliderRow
                  label="Air Control"
                  valueText={`${Math.round(settings.physics.airControl * 100)}%`}
                  value={settings.physics.airControl}
                  min={0.25}
                  max={1.0}
                  step={0.05}
                  onChange={(v) => updatePhysics({ airControl: v })}
                />
                <SliderRow
                  label="Melee Reach"
                  valueText={`${settings.physics.meleeReach.toFixed(1)} blk`}
                  value={settings.physics.meleeReach}
                  min={2.5}
                  max={6.5}
                  step={0.1}
                  onChange={(v) => updatePhysics({ meleeReach: v })}
                />
                <SliderRow
                  label="Melee Damage"
                  valueText={`${settings.physics.meleeDamage} HP`}
                  value={settings.physics.meleeDamage}
                  min={1}
                  max={10}
                  step={1}
                  onChange={(v) => updatePhysics({ meleeDamage: v })}
                />
                <SliderRow
                  label="Attack Cooldown"
                  valueText={`${Math.round(settings.physics.attackCooldown * 1000)} ms`}
                  value={settings.physics.attackCooldown}
                  min={0.12}
                  max={0.5}
                  step={0.02}
                  onChange={(v) => updatePhysics({ attackCooldown: v })}
                />
                <SliderRow
                  label="Knockback Horizontal"
                  valueText={`${settings.physics.knockbackHorizontal.toFixed(1)} u/s`}
                  value={settings.physics.knockbackHorizontal}
                  min={2.0}
                  max={14.0}
                  step={0.5}
                  onChange={(v) => updatePhysics({ knockbackHorizontal: v })}
                />
                <SliderRow
                  label="Knockback Vertical Pop"
                  valueText={`${settings.physics.knockbackVertical.toFixed(1)} u/s`}
                  value={settings.physics.knockbackVertical}
                  min={0.0}
                  max={8.0}
                  step={0.2}
                  onChange={(v) => updatePhysics({ knockbackVertical: v })}
                />
                <SliderRow
                  label="Bot Respawn Delay"
                  valueText={`${settings.physics.botRespawnDelay.toFixed(1)} s`}
                  value={settings.physics.botRespawnDelay}
                  min={0.5}
                  max={5.0}
                  step={0.5}
                  onChange={(v) => updatePhysics({ botRespawnDelay: v })}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 bg-slate-950/60 border-t border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetTab}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 whitespace-nowrap cursor-pointer"
            >
              Reset Tab
            </button>
            <button
              type="button"
              data-testid="settings-reset-all-btn"
              onClick={() => onChange(createDefaultSettings())}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 whitespace-nowrap cursor-pointer"
            >
              Reset All
            </button>
          </div>
          <button
            type="button"
            data-testid="settings-done-btn"
            onClick={onClose}
            className="min-h-[38px] px-5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
