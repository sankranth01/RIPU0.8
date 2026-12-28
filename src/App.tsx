import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Settings } from 'lucide-react';
import { SettingsModal } from './components/SettingsModal';
import { VirtualJoystick } from './components/VirtualJoystick';
import { BedWarsEngine, SandboxSnapshot } from './game/engine';
import { PHYSICS } from './game/sandboxLogic';
import {
  SandboxSettings,
  loadSandboxSettings,
  saveSandboxSettings,
} from './game/sandboxSettings';

const INITIAL_SNAPSHOT: SandboxSnapshot = {
  hitMarker: false,
  playerHp: PHYSICS.maxHp,
  playerMaxHp: PHYSICS.maxHp,
  playerAlive: true,
  playerBlocks: PHYSICS.spawnBlocks,
  playerDeaths: 0,
  botHp: PHYSICS.maxHp,
  botMaxHp: PHYSICS.maxHp,
  botAlive: true,
  botState: 'ENGAGE',
  botBlocks: PHYSICS.spawnBlocks,
  botDeaths: 0,
  sprinting: false,
  crouching: false,
  speed: 0,
  posX: 0,
  posZ: 7,
};

interface DynamicCrosshairProps {
  settings: SandboxSettings['hud'];
  hitMarker: boolean;
}

const DynamicCrosshair: React.FC<DynamicCrosshairProps> = ({ settings, hitMarker }) => {
  const showLines = settings.showCrosshair;
  const showHit = settings.showHitmarker && hitMarker;
  if (!showLines && !showHit) return null;

  const size = settings.crosshairSize;
  const half = size / 2;
  const gap = Math.max(2.2, size * 0.14);
  const arm = Math.max(3, size * 0.28);
  const stroke = settings.crosshairThickness;
  const outline = stroke + 1.6;
  const color = settings.crosshairColor;

  return (
    <div
      data-testid="sandbox-crosshair"
      className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {showLines && settings.crosshairStyle === 'cross' && (
          <>
            <line x1={half} y1={half - gap - arm} x2={half} y2={half - gap} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half} y1={half + gap} x2={half} y2={half + gap + arm} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half - gap - arm} y1={half} x2={half - gap} y2={half} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half + gap} y1={half} x2={half + gap + arm} y2={half} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half} y1={half - gap - arm} x2={half} y2={half - gap} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
            <line x1={half} y1={half + gap} x2={half} y2={half + gap + arm} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
            <line x1={half - gap - arm} y1={half} x2={half - gap} y2={half} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
            <line x1={half + gap} y1={half} x2={half + gap + arm} y2={half} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
          </>
        )}

        {showLines && settings.crosshairStyle === 'tshape' && (
          <>
            <line x1={half} y1={half + gap} x2={half} y2={half + gap + arm} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half - gap - arm} y1={half} x2={half - gap} y2={half} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half + gap} y1={half} x2={half + gap + arm} y2={half} stroke="#0f172a" strokeWidth={outline} strokeLinecap="round" />
            <line x1={half} y1={half + gap} x2={half} y2={half + gap + arm} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
            <line x1={half - gap - arm} y1={half} x2={half - gap} y2={half} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
            <line x1={half + gap} y1={half} x2={half + gap + arm} y2={half} stroke={color} strokeWidth={stroke} strokeLinecap="round" />
          </>
        )}

        {showLines && settings.crosshairStyle === 'dot' && (
          <>
            <circle cx={half} cy={half} r={Math.max(2, stroke * 1.15) + 1} fill="#0f172a" />
            <circle cx={half} cy={half} r={Math.max(2, stroke * 1.15)} fill={color} />
          </>
        )}

        {showLines && settings.crosshairStyle === 'circle' && (
          <>
            <circle cx={half} cy={half} r={Math.max(4, size * 0.28)} fill="none" stroke="#0f172a" strokeWidth={outline} />
            <circle cx={half} cy={half} r={Math.max(4, size * 0.28)} fill="none" stroke={color} strokeWidth={stroke} />
            <circle cx={half} cy={half} r={Math.max(1.2, stroke * 0.65)} fill={color} />
          </>
        )}

        {showHit && (
          <>
            <line x1={half - gap - 3} y1={half - gap - 3} x2={half - gap * 0.65} y2={half - gap * 0.65} stroke="#fde047" strokeWidth={2.4} strokeLinecap="round" />
            <line x1={half + gap + 3} y1={half - gap - 3} x2={half + gap * 0.65} y2={half - gap * 0.65} stroke="#fde047" strokeWidth={2.4} strokeLinecap="round" />
            <line x1={half - gap - 3} y1={half + gap + 3} x2={half - gap * 0.65} y2={half + gap * 0.65} stroke="#fde047" strokeWidth={2.4} strokeLinecap="round" />
            <line x1={half + gap + 3} y1={half + gap + 3} x2={half + gap * 0.65} y2={half + gap * 0.65} stroke="#fde047" strokeWidth={2.4} strokeLinecap="round" />
          </>
        )}
      </svg>
    </div>
  );
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BedWarsEngine | null>(null);
  const jumpPointerRef = useRef<number | null>(null);
  const sprintPointerRef = useRef<number | null>(null);
  const crouchPointerRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<SandboxSettings>(() => loadSandboxSettings());
  const initialSettingsRef = useRef<SandboxSettings>(settings);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [snap, setSnap] = useState<SandboxSnapshot>(INITIAL_SNAPSHOT);
  const [fps, setFps] = useState(0);
  const [jumpActive, setJumpActive] = useState(false);
  const [attackActive, setAttackActive] = useState(false);
  const [placeActive, setPlaceActive] = useState(false);
  const [breakActive, setBreakActive] = useState(false);
  const [sprintPressed, setSprintPressed] = useState(false);
  const [crouchPressed, setCrouchPressed] = useState(false);

  const clearTouchButtons = useCallback(() => {
    jumpPointerRef.current = null;
    sprintPointerRef.current = null;
    crouchPointerRef.current = null;
    setJumpActive(false);
    setAttackActive(false);
    setPlaceActive(false);
    setBreakActive(false);
    setSprintPressed(false);
    setCrouchPressed(false);
    engineRef.current?.setVirtualJump(false);
    engineRef.current?.setVirtualSprint(false);
    engineRef.current?.setVirtualCrouch(false);
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new BedWarsEngine(
      el,
      (next) => {
        setSnap(next);
      },
      initialSettingsRef.current,
    );
    engineRef.current = engine;

    const fpsTimer = window.setInterval(() => {
      const val = engine.getFps();
      if (val > 0) setFps(val);
    }, 1000);

    const onBlur = () => {
      clearTouchButtons();
    };
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('blur', onBlur);
      window.clearInterval(fpsTimer);
      engine.dispose();
      engineRef.current = null;
    };
  }, [clearTouchButtons]);

  useEffect(() => {
    saveSandboxSettings(settings);
    engineRef.current?.applySettings(settings);
  }, [settings]);

  useEffect(() => {
    engineRef.current?.setModalOpen(settingsOpen);
    if (settingsOpen) {
      clearTouchButtons();
    }
  }, [settingsOpen, clearTouchButtons]);

  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickMove(x, y);
  }, []);

  const handleReset = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    engineRef.current?.resetArena();
  };

  const handleOpenSettings = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setSettingsOpen(true);
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    jumpPointerRef.current = e.pointerId;
    setJumpActive(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic capture errors
    }
    engineRef.current?.setVirtualJump(true);
  };

  const handleJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (jumpPointerRef.current === e.pointerId) {
      e.preventDefault();
      jumpPointerRef.current = null;
      setJumpActive(false);
      engineRef.current?.setVirtualJump(false);
    }
  };

  const handleAttackDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setAttackActive(true);
    engineRef.current?.triggerAttack();
  };

  const handleAttackUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setAttackActive(false);
  };

  const handlePlaceDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setPlaceActive(true);
    engineRef.current?.triggerPlaceBlock();
  };

  const handlePlaceUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setPlaceActive(false);
  };

  const handleBreakDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setBreakActive(true);
    engineRef.current?.triggerBreakBlock();
  };

  const handleBreakUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setBreakActive(false);
  };

  const handleSprintDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    sprintPointerRef.current = e.pointerId;
    setSprintPressed(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic capture errors
    }
    engineRef.current?.setVirtualSprint(true);
  };

  const handleSprintUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (sprintPointerRef.current === e.pointerId) {
      e.preventDefault();
      sprintPointerRef.current = null;
      setSprintPressed(false);
      engineRef.current?.setVirtualSprint(false);
    }
  };

  const handleCrouchDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    crouchPointerRef.current = e.pointerId;
    setCrouchPressed(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic capture errors
    }
    engineRef.current?.setVirtualCrouch(true);
  };

  const handleCrouchUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (crouchPointerRef.current === e.pointerId) {
      e.preventDefault();
      crouchPointerRef.current = null;
      setCrouchPressed(false);
      engineRef.current?.setVirtualCrouch(false);
    }
  };

  const leftHanded = settings.controls.leftHanded;
  const showSprintBtn =
    settings.controls.showSprintButton && settings.controls.sprintMode !== 'auto';
  const showCrouchBtn = settings.controls.showCrouchButton;
  const sprintIsActive = sprintPressed || snap.sprinting;
  const crouchIsActive = crouchPressed || snap.crouching;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#88b8e6]">
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 w-full h-full"
      />

      <div className="fixed inset-0 z-10 pointer-events-none select-none">
        <div className="fixed top-2.5 left-3 flex flex-col gap-0.5 pointer-events-none">
          {settings.hud.showFps && (
            <div
              data-testid="sandbox-fps"
              className="font-mono-num text-xs font-semibold text-white/95 hud-text-shadow"
            >
              FPS {fps > 0 ? fps : '--'}
            </div>
          )}
          <div
            data-testid="sandbox-player-hp"
            className="font-mono-num text-xs font-bold text-sky-100 hud-text-shadow"
          >
            {snap.playerAlive ? `YOU ${snap.playerHp}/${snap.playerMaxHp}` : 'YOU RESPAWNING'}
          </div>
          {settings.hud.showTelemetry && (
            <div
              data-testid="sandbox-telemetry"
              className="font-mono-num text-[11px] font-semibold text-slate-100/90 hud-text-shadow"
            >
              {snap.speed.toFixed(1)} m/s · X {snap.posX.toFixed(1)} · Z {snap.posZ.toFixed(1)}
            </div>
          )}
        </div>

        {settings.hud.showBotHp && (
          <div
            data-testid="sandbox-bot-hp"
            className="fixed top-14 sm:top-2.5 left-1/2 -translate-x-1/2 font-mono-num text-xs font-bold text-white/95 hud-text-shadow pointer-events-none whitespace-nowrap"
          >
            {snap.botAlive ? `BOT ${snap.botHp}/${snap.botMaxHp} · ${snap.botState}` : `BOT ${snap.botState}`}
          </div>
        )}

        <div className="fixed top-2.5 right-3 flex items-center gap-2 pointer-events-none">
          <button
            type="button"
            data-testid="sandbox-settings-btn"
            aria-label="Open Settings"
            onPointerDown={handleOpenSettings}
            onClick={(e) => {
              if (e.detail === 0) setSettingsOpen(true);
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="pointer-events-auto touch-none select-none min-h-[40px] px-3 py-2 rounded-lg bg-slate-950/70 border border-white/35 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:bg-slate-800/85 whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            data-testid="sandbox-reset-btn"
            aria-label="Reset Arena"
            onPointerDown={handleReset}
            onClick={(e) => {
              if (e.detail === 0) engineRef.current?.resetArena();
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="pointer-events-auto touch-none select-none min-h-[40px] px-3 py-2 rounded-lg bg-slate-950/70 border border-white/35 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:bg-slate-800/85 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Reset</span>
          </button>
        </div>

        <DynamicCrosshair settings={settings.hud} hitMarker={snap.hitMarker} />

        <div
          className={`fixed bottom-4 pointer-events-none ${leftHanded ? 'right-4' : 'left-4'}`}
        >
          <VirtualJoystick
            onMove={handleJoystickMove}
            scale={settings.controls.joystickScale}
            opacity={settings.controls.joystickOpacity}
            deadzone={settings.controls.joystickDeadzone}
            originCorner={leftHanded ? 'bottom right' : 'bottom left'}
          />
        </div>

        <div
          style={{
            transform:
              settings.controls.buttonScale !== 1
                ? `scale(${settings.controls.buttonScale})`
                : undefined,
            transformOrigin: leftHanded ? 'bottom left' : 'bottom right',
            opacity: settings.controls.buttonOpacity,
          }}
          className={`fixed bottom-4 flex flex-col gap-2 pointer-events-none ${
            leftHanded ? 'left-4 items-start' : 'right-4 items-end'
          }`}
        >
          <div
            className={`flex items-center gap-2 pointer-events-none ${
              leftHanded ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            {showSprintBtn && (
              <button
                type="button"
                data-testid="sandbox-sprint-btn"
                aria-label="Sprint"
                aria-pressed={sprintIsActive}
                onPointerDown={handleSprintDown}
                onPointerUp={handleSprintUp}
                onPointerCancel={handleSprintUp}
                onLostPointerCapture={() => {
                  if (sprintPointerRef.current !== null) {
                    sprintPointerRef.current = null;
                    setSprintPressed(false);
                    engineRef.current?.setVirtualSprint(false);
                  }
                }}
                onTouchStart={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                className={`pointer-events-auto touch-none select-none min-w-[60px] h-[44px] px-2.5 rounded-xl border-2 text-white text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap ${
                  sprintIsActive
                    ? 'bg-emerald-500/85 border-emerald-100 scale-95'
                    : 'bg-slate-950/65 border-white/50'
                }`}
              >
                SPRINT
              </button>
            )}

            {showCrouchBtn && (
              <button
                type="button"
                data-testid="sandbox-crouch-btn"
                aria-label="Crouch"
                aria-pressed={crouchIsActive}
                onPointerDown={handleCrouchDown}
                onPointerUp={handleCrouchUp}
                onPointerCancel={handleCrouchUp}
                onLostPointerCapture={() => {
                  if (crouchPointerRef.current !== null) {
                    crouchPointerRef.current = null;
                    setCrouchPressed(false);
                    engineRef.current?.setVirtualCrouch(false);
                  }
                }}
                onTouchStart={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                className={`pointer-events-auto touch-none select-none min-w-[64px] h-[44px] px-2.5 rounded-xl border-2 text-white text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap ${
                  crouchIsActive
                    ? 'bg-amber-500/85 border-amber-100 scale-95'
                    : 'bg-slate-950/65 border-white/50'
                }`}
              >
                CROUCH
              </button>
            )}

            <button
              type="button"
              data-testid="sandbox-break-btn"
              aria-label="Break Block"
              onPointerDown={handleBreakDown}
              onPointerUp={handleBreakUp}
              onPointerCancel={handleBreakUp}
              onPointerLeave={handleBreakUp}
              onTouchStart={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              className={`pointer-events-auto touch-none select-none min-w-[56px] h-[44px] px-2.5 rounded-xl border-2 text-white text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap ${
                breakActive
                  ? 'bg-orange-500 border-orange-100 scale-95'
                  : 'bg-slate-950/65 border-white/50'
              }`}
            >
              BREAK
            </button>

            <button
              type="button"
              data-testid="sandbox-place-btn"
              aria-label="Place Block"
              onPointerDown={handlePlaceDown}
              onPointerUp={handlePlaceUp}
              onPointerCancel={handlePlaceUp}
              onPointerLeave={handlePlaceUp}
              onTouchStart={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative pointer-events-auto touch-none select-none min-w-[64px] h-[44px] px-2.5 rounded-xl border-2 text-white text-[11px] font-bold tracking-wide cursor-pointer whitespace-nowrap ${
                placeActive
                  ? 'bg-amber-400 text-slate-950 border-white scale-95'
                  : 'bg-slate-950/70 border-amber-300/75'
              }`}
            >
              <span>PLACE</span>
              <span
                data-testid="sandbox-block-count"
                className="ml-1 font-mono-num text-[10px] font-extrabold text-amber-300"
              >
                {snap.playerBlocks}
              </span>
            </button>
          </div>

          <div
            className={`flex items-end gap-3 pointer-events-none ${
              leftHanded ? 'flex-row-reverse' : 'flex-row'
            }`}
          >
            <button
              type="button"
              data-testid="sandbox-attack-btn"
              aria-label="Attack"
              onPointerDown={handleAttackDown}
              onPointerUp={handleAttackUp}
              onPointerCancel={handleAttackUp}
              onPointerLeave={handleAttackUp}
              onTouchStart={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              className={`pointer-events-auto touch-none select-none w-[68px] h-[68px] rounded-2xl border-2 text-white text-xs font-bold cursor-pointer ${
                attackActive
                  ? 'bg-red-500 border-red-100 scale-95'
                  : 'bg-red-900/75 border-red-300/70'
              }`}
            >
              HIT
            </button>

            <button
              type="button"
              data-testid="sandbox-jump-btn"
              aria-label="Jump"
              onPointerDown={handleJumpDown}
              onPointerUp={handleJumpUp}
              onPointerCancel={handleJumpUp}
              onLostPointerCapture={() => {
                if (jumpPointerRef.current !== null) {
                  jumpPointerRef.current = null;
                  setJumpActive(false);
                  engineRef.current?.setVirtualJump(false);
                }
              }}
              onTouchStart={(e) => e.stopPropagation()}
              onContextMenu={(e) => e.preventDefault()}
              className={`pointer-events-auto touch-none select-none w-[76px] h-[76px] rounded-2xl border-2 text-white text-xs font-bold cursor-pointer ${
                jumpActive
                  ? 'bg-sky-400 border-white scale-95'
                  : 'bg-slate-950/65 border-white/60'
              }`}
            >
              JUMP
            </button>
          </div>
        </div>
      </div>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}
