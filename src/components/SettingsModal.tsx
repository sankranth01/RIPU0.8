import React, { useState } from 'react';
import { Crosshair, Gamepad2, Move, Video, Volume2, X } from 'lucide-react';
import {
  CROSSHAIR_COLORS,
  DEFAULT_AUDIO,
  DEFAULT_CAMERA,
  DEFAULT_CONTROLS,
  DEFAULT_HUD,
  SandboxSettings,
  createDefaultSettings,
} from '../game/sandboxSettings';

type SettingsTab = 'controls' | 'camera' | 'crosshair' | 'audio';

interface SettingsModalProps {
  settings: SandboxSettings;
  onChange: (next: SandboxSettings) => void;
  onClose: () => void;
  onEnterEditHud: () => void;
}

const TABS: ReadonlyArray<{ id: SettingsTab; label: string; Icon: React.FC<{ className?: string }> }> = [
  { id: 'controls', label: 'Controls', Icon: Gamepad2 },
  { id: 'camera', label: 'Camera', Icon: Video },
  { id: 'crosshair', label: 'Crosshair', Icon: Crosshair },
  { id: 'audio', label: 'Audio', Icon: Volume2 },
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
  onEnterEditHud,
}) => {
  const [tab, setTab] = useState<SettingsTab>('controls');

  const updateControls = (patch: Partial<SandboxSettings['controls']>) =>
    onChange({ ...settings, controls: { ...settings.controls, ...patch } });
  const updateCamera = (patch: Partial<SandboxSettings['camera']>) =>
    onChange({ ...settings, camera: { ...settings.camera, ...patch } });
  const updateHud = (patch: Partial<SandboxSettings['hud']>) =>
    onChange({ ...settings, hud: { ...settings.hud, ...patch } });
  const updateAudio = (patch: Partial<SandboxSettings['audio']>) =>
    onChange({ ...settings, audio: { ...settings.audio, ...patch } });

  const handleResetTab = () => {
    if (tab === 'controls') onChange({ ...settings, controls: { ...DEFAULT_CONTROLS } });
    else if (tab === 'camera') onChange({ ...settings, camera: { ...DEFAULT_CAMERA } });
    else if (tab === 'crosshair') onChange({ ...settings, hud: { ...DEFAULT_HUD } });
    else onChange({ ...settings, audio: { ...DEFAULT_AUDIO } });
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
      <div className="w-full max-w-[660px] max-h-[90vh] flex flex-col rounded-2xl bg-slate-900/95 border border-white/15 text-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-2.5 border-b border-white/10 shrink-0">
          <h2 className="font-display text-lg font-bold text-white tracking-tight">Settings</h2>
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

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {tab === 'controls' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <div className="space-y-3">
                <SliderRow
                  label="Touch Look Sensitivity"
                  valueText={`${settings.controls.touchSensitivity.toFixed(1)}×`}
                  value={settings.controls.touchSensitivity}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  testId="setting-touch-sens"
                  onChange={(v) => updateControls({ touchSensitivity: v })}
                />
                <SliderRow
                  label="Mouse Sensitivity"
                  valueText={`${settings.controls.mouseSensitivity.toFixed(1)}×`}
                  value={settings.controls.mouseSensitivity}
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  testId="setting-mouse-sens"
                  onChange={(v) => updateControls({ mouseSensitivity: v })}
                />
                <SliderRow
                  label="Joystick Size"
                  valueText={`${Math.round(settings.controls.joystickScale * 100)}%`}
                  value={settings.controls.joystickScale}
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  testId="setting-joy-scale"
                  onChange={(v) => updateControls({ joystickScale: v })}
                />
                <SliderRow
                  label="Joystick Opacity"
                  valueText={`${Math.round(settings.controls.joystickOpacity * 100)}%`}
                  value={settings.controls.joystickOpacity}
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  testId="setting-joy-opacity"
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
                  label="HUD UI Scale"
                  valueText={`${Math.round(settings.controls.buttonScale * 100)}%`}
                  value={settings.controls.buttonScale}
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  testId="setting-ui-scale"
                  onChange={(v) => updateControls({ buttonScale: v })}
                />
                <SliderRow
                  label="HUD UI Opacity"
                  valueText={`${Math.round(settings.controls.buttonOpacity * 100)}%`}
                  value={settings.controls.buttonOpacity}
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  testId="setting-ui-opacity"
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
                  label="Show Bot HP & AI State"
                  checked={settings.hud.showBotHp}
                  onToggle={() => updateHud({ showBotHp: !settings.hud.showBotHp })}
                />
                <ToggleRow
                  label="Show Speed & Coordinates"
                  checked={settings.hud.showTelemetry}
                  testId="setting-show-telemetry"
                  onToggle={() => updateHud({ showTelemetry: !settings.hud.showTelemetry })}
                />
                <ToggleRow
                  label="Hitbox Debug Wireframes"
                  checked={settings.hud.showHitboxes}
                  testId="setting-show-hitboxes"
                  onToggle={() => updateHud({ showHitboxes: !settings.hud.showHitboxes })}
                />
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="max-w-[440px] space-y-3">
              <ToggleRow
                label="Mute All Audio"
                checked={settings.audio.muted}
                testId="setting-mute-audio"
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 bg-slate-950/60 border-t border-white/10 shrink-0">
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
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="settings-edit-hud-btn"
              onClick={onEnterEditHud}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Move className="w-3.5 h-3.5 shrink-0" />
              <span>Edit HUD</span>
            </button>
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
    </div>
  );
};
