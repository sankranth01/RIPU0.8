import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Box,
  Camera,
  ChevronDown,
  Maximize2,
  Minimize2,
  Pickaxe,
  RotateCcw,
  Settings,
  Sword,
} from 'lucide-react';
import { SettingsModal } from './components/SettingsModal';
import { VirtualJoystick } from './components/VirtualJoystick';
import { BedWarsEngine, SandboxSnapshot } from './game/engine';
import {
  HUD_CONTROL_SPECS,
  pxToClampedPct,
  resolveAllControlPlacements,
} from './game/hudLayout';
import { PHYSICS } from './game/sandboxLogic';
import {
  DEFAULT_CONTROLS,
  HudControlId,
  HudLayoutMap,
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
  const rootRef = useRef<HTMLElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BedWarsEngine | null>(null);

  const jumpPointerRef = useRef<number | null>(null);
  const attackPointerRef = useRef<number | null>(null);
  const placePointerRef = useRef<number | null>(null);
  const breakPointerRef = useRef<number | null>(null);
  const sprintPointerRef = useRef<number | null>(null);
  const crouchPointerRef = useRef<number | null>(null);
  const camPointerRef = useRef<number | null>(null);

  const dragEditRef = useRef<{
    id: HudControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startPxX: number;
    startPxY: number;
    itemScale: number;
  } | null>(null);

  const [settings, setSettings] = useState<SandboxSettings>(() => loadSandboxSettings());
  const initialSettingsRef = useRef<SandboxSettings>(settings);

  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editHudMode, setEditHudMode] = useState(false);
  const [selectedControl, setSelectedControl] = useState<HudControlId>('jump');
  const [draftLayout, setDraftLayout] = useState<HudLayoutMap>(() => settings.hudLayout);
  const [draftOpacity, setDraftOpacity] = useState<number>(settings.controls.buttonOpacity);

  const [isFullscreenApi, setIsFullscreenApi] = useState(false);
  const [isImmersive, setIsImmersive] = useState(false);

  const [snap, setSnap] = useState<SandboxSnapshot>(INITIAL_SNAPSHOT);
  const [fps, setFps] = useState(0);
  const [jumpActive, setJumpActive] = useState(false);
  const [attackActive, setAttackActive] = useState(false);
  const [placeActive, setPlaceActive] = useState(false);
  const [breakActive, setBreakActive] = useState(false);
  const [sprintPressed, setSprintPressed] = useState(false);
  const [crouchPressed, setCrouchPressed] = useState(false);
  const [camActive, setCamActive] = useState(false);

  const clearTouchButtons = useCallback(() => {
    jumpPointerRef.current = null;
    attackPointerRef.current = null;
    placePointerRef.current = null;
    breakPointerRef.current = null;
    sprintPointerRef.current = null;
    crouchPointerRef.current = null;
    camPointerRef.current = null;
    setJumpActive(false);
    setAttackActive(false);
    setPlaceActive(false);
    setBreakActive(false);
    setSprintPressed(false);
    setCrouchPressed(false);
    setCamActive(false);
    engineRef.current?.setVirtualJump(false);
    engineRef.current?.setVirtualSprint(false);
    engineRef.current?.setVirtualCrouch(false);
    engineRef.current?.setVirtualPlace(false);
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

    const onBlur = () => clearTouchButtons();
    const onVisChange = () => {
      if (document.hidden) clearTouchButtons();
    };
    const updateViewport = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreenApi(active);
      if (active) setIsImmersive(false);
      updateViewport();
    };
    const onFsError = () => {
      setIsFullscreenApi(false);
    };

    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('resize', updateViewport);
    window.addEventListener('orientationchange', updateViewport);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('fullscreenerror', onFsError);

    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('resize', updateViewport);
      window.removeEventListener('orientationchange', updateViewport);
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('fullscreenerror', onFsError);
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
    const paused = settingsOpen || editHudMode;
    engineRef.current?.setModalOpen(paused);
    if (paused) {
      clearTouchButtons();
    }
  }, [settingsOpen, editHudMode, clearTouchButtons]);

  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickMove(x, y);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => setIsImmersive(false));
      return;
    }
    if (isImmersive) {
      setIsImmersive(false);
      return;
    }
    const target = rootRef.current || document.documentElement;
    if (target?.requestFullscreen) {
      target.requestFullscreen().catch(() => {
        setIsImmersive(true);
      });
    } else {
      setIsImmersive(true);
    }
  }, [isImmersive]);

  const handleFullscreenDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    toggleFullscreen();
  };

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

  const enterEditHud = useCallback(() => {
    setDraftLayout({ ...settings.hudLayout });
    setDraftOpacity(settings.controls.buttonOpacity);
    setSelectedControl('jump');
    setSettingsOpen(false);
    setEditHudMode(true);
  }, [settings.hudLayout, settings.controls.buttonOpacity]);

  const capturePointer = (target: HTMLElement, pointerId: number) => {
    try {
      target.setPointerCapture?.(pointerId);
    } catch {
      // ignore synthetic capture errors
    }
  };

  const releasePointer = (target: HTMLElement, pointerId: number) => {
    try {
      if (target.hasPointerCapture?.(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore synthetic release errors
    }
  };

  // Gameplay touch handlers
  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    jumpPointerRef.current = e.pointerId;
    setJumpActive(true);
    capturePointer(e.currentTarget, e.pointerId);
    engineRef.current?.setVirtualJump(true);
  };

  const handleJumpUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (jumpPointerRef.current === e.pointerId) {
      e.preventDefault();
      releasePointer(e.currentTarget, e.pointerId);
      jumpPointerRef.current = null;
      setJumpActive(false);
      engineRef.current?.setVirtualJump(false);
    }
  };

  const handleAttackDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    attackPointerRef.current = e.pointerId;
    setAttackActive(true);
    capturePointer(e.currentTarget, e.pointerId);
    engineRef.current?.triggerAttack();
  };

  const handleAttackUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (attackPointerRef.current === e.pointerId) {
      releasePointer(e.currentTarget, e.pointerId);
      attackPointerRef.current = null;
      setAttackActive(false);
    }
  };

  const handlePlaceDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    placePointerRef.current = e.pointerId;
    setPlaceActive(true);
    capturePointer(e.currentTarget, e.pointerId);
    engineRef.current?.setVirtualPlace(true);
  };

  const handlePlaceUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (placePointerRef.current === e.pointerId) {
      e.preventDefault();
      releasePointer(e.currentTarget, e.pointerId);
      placePointerRef.current = null;
      setPlaceActive(false);
      engineRef.current?.setVirtualPlace(false);
    }
  };

  const handleBreakDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    breakPointerRef.current = e.pointerId;
    setBreakActive(true);
    capturePointer(e.currentTarget, e.pointerId);
    engineRef.current?.triggerBreakBlock();
  };

  const handleBreakUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (breakPointerRef.current === e.pointerId) {
      releasePointer(e.currentTarget, e.pointerId);
      breakPointerRef.current = null;
      setBreakActive(false);
    }
  };

  const handleSprintDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    sprintPointerRef.current = e.pointerId;
    setSprintPressed(true);
    capturePointer(e.currentTarget, e.pointerId);
    engineRef.current?.setVirtualSprint(true);
  };

  const handleSprintUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (sprintPointerRef.current === e.pointerId) {
      e.preventDefault();
      releasePointer(e.currentTarget, e.pointerId);
      sprintPointerRef.current = null;
      setSprintPressed(false);
      engineRef.current?.setVirtualSprint(false);
    }
  };

  const handleCrouchDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    crouchPointerRef.current = e.pointerId;
    setCrouchPressed(true);
    capturePointer(e.currentTarget, e.pointerId);
    engineRef.current?.setVirtualCrouch(true);
  };

  const handleCrouchUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (crouchPointerRef.current === e.pointerId) {
      e.preventDefault();
      releasePointer(e.currentTarget, e.pointerId);
      crouchPointerRef.current = null;
      setCrouchPressed(false);
      engineRef.current?.setVirtualCrouch(false);
    }
  };

  const handleCamDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    camPointerRef.current = e.pointerId;
    setCamActive(true);
    capturePointer(e.currentTarget, e.pointerId);
    setSettings((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        perspective: prev.camera.perspective === 'third' ? 'first' : 'third',
      },
    }));
  };

  const handleCamUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editHudMode) return;
    e.stopPropagation();
    if (camPointerRef.current === e.pointerId) {
      releasePointer(e.currentTarget, e.pointerId);
      camPointerRef.current = null;
      setCamActive(false);
    }
  };

  // Layout placements (resolved from draftLayout during Edit HUD, else persisted settings.hudLayout)
  const activeLayout = editHudMode ? draftLayout : settings.hudLayout;
  const activeOpacity = editHudMode ? draftOpacity : settings.controls.buttonOpacity;
  const activeJoyOpacity = editHudMode ? draftOpacity : settings.controls.joystickOpacity;
  const leftHanded = settings.controls.leftHanded;

  const placements = useMemo(
    () =>
      resolveAllControlPlacements(
        activeLayout,
        viewport.w,
        viewport.h,
        leftHanded,
        settings.controls.buttonScale,
        settings.controls.joystickScale,
      ),
    [
      activeLayout,
      viewport.w,
      viewport.h,
      leftHanded,
      settings.controls.buttonScale,
      settings.controls.joystickScale,
    ],
  );

  // Edit HUD drag handlers (writes localStorage ONLY on release/save)
  const commitDraftToSettings = useCallback(
    (nextLayout: HudLayoutMap, nextOpacity: number) => {
      setSettings((prev) => ({
        ...prev,
        controls: {
          ...prev.controls,
          buttonOpacity: nextOpacity,
          joystickOpacity: nextOpacity,
        },
        hudLayout: { ...nextLayout },
      }));
    },
    [],
  );

  const handleEditSlotDown = (id: HudControlId) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editHudMode) return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedControl(id);
    capturePointer(e.currentTarget, e.pointerId);
    const cur = placements[id];
    dragEditRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPxX: cur.x,
      startPxY: cur.y,
      itemScale: cur.itemScale,
    };
  };

  const handleEditSlotMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragEditRef.current;
    if (!editHudMode || !drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const entry = pxToClampedPct(
      drag.id,
      drag.startPxX + dx,
      drag.startPxY + dy,
      drag.itemScale,
      settings.controls.buttonScale,
      settings.controls.joystickScale,
      viewport.w,
      viewport.h,
    );
    setDraftLayout((prev) => ({ ...prev, [drag.id]: entry }));
  };

  const handleEditSlotUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragEditRef.current;
    if (!editHudMode || !drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    releasePointer(e.currentTarget, e.pointerId);
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const entry = pxToClampedPct(
      drag.id,
      drag.startPxX + dx,
      drag.startPxY + dy,
      drag.itemScale,
      settings.controls.buttonScale,
      settings.controls.joystickScale,
      viewport.w,
      viewport.h,
    );
    dragEditRef.current = null;
    const nextLayout = { ...draftLayout, [drag.id]: entry };
    setDraftLayout(nextLayout);
    commitDraftToSettings(nextLayout, draftOpacity);
  };

  const selectedScale = placements[selectedControl].itemScale;

  const handleSelectedScaleChange = (nextScale: number) => {
    const cur = placements[selectedControl];
    const entry = pxToClampedPct(
      selectedControl,
      cur.x,
      cur.y,
      nextScale,
      settings.controls.buttonScale,
      settings.controls.joystickScale,
      viewport.w,
      viewport.h,
    );
    setDraftLayout((prev) => ({ ...prev, [selectedControl]: entry }));
  };

  const handleResetSelectedControl = () => {
    const nextLayout = { ...draftLayout };
    delete nextLayout[selectedControl];
    setDraftLayout(nextLayout);
    commitDraftToSettings(nextLayout, draftOpacity);
  };

  const handleResetAllEditHud = () => {
    const defOpacity = DEFAULT_CONTROLS.buttonOpacity;
    setDraftLayout({});
    setDraftOpacity(defOpacity);
    commitDraftToSettings({}, defOpacity);
  };

  const handleSaveExitEditHud = () => {
    commitDraftToSettings(draftLayout, draftOpacity);
    setEditHudMode(false);
  };

  const showSprintBtn =
    settings.controls.showSprintButton && settings.controls.sprintMode !== 'auto';
  const showCrouchBtn = settings.controls.showCrouchButton;
  const sprintIsActive = sprintPressed || snap.sprinting;
  const crouchIsActive = crouchPressed || snap.crouching;
  const firstPersonActive = settings.camera.perspective === 'first';
  const fullscreenActive = isFullscreenApi || isImmersive;

  const hudCssVars = {
    '--hud-scale': String(settings.controls.buttonScale),
    '--hud-opacity': String(activeOpacity),
    '--joy-scale': String(settings.controls.joystickScale),
    '--joy-opacity': String(activeJoyOpacity),
  } as React.CSSProperties;

  const slotStyle = (id: HudControlId, withScale = true): React.CSSProperties => ({
    left: `${placements[id].x}px`,
    top: `${placements[id].y}px`,
    transform: withScale
      ? `translate(-50%, -50%) scale(calc(var(--hud-scale, 1) * ${placements[id].itemScale}))`
      : 'translate(-50%, -50%)',
    opacity: withScale ? 'var(--hud-opacity, 1)' : undefined,
  });

  const editFrameClass = (id: HudControlId) =>
    editHudMode
      ? `cursor-grab active:cursor-grabbing rounded-2xl ring-2 ${
          selectedControl === id ? 'ring-amber-400 bg-amber-400/15' : 'ring-white/45 bg-slate-950/20'
        }`
      : '';

  return (
    <main
      ref={rootRef}
      data-fullscreen={fullscreenActive ? 'true' : 'false'}
      data-edit-hud={editHudMode ? 'true' : 'false'}
      className={`relative w-full h-full overflow-hidden bg-[#88b8e6] ${
        isImmersive ? 'immersive-fullscreen' : ''
      }`}
    >
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 z-0 w-full h-full"
      />

      {editHudMode && (
        <div
          data-testid="edit-hud-backdrop"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
          }}
          onTouchStart={(e) => e.stopPropagation()}
          className="fixed inset-0 z-10 bg-slate-950/35 pointer-events-auto"
        />
      )}

      <div style={hudCssVars} className="fixed inset-0 z-20 pointer-events-none select-none">
        {!editHudMode && (
          <>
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
                className="pointer-events-auto touch-none select-none min-h-[40px] px-3 py-2 rounded-lg bg-slate-950/75 border border-white/35 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.92] transition-transform duration-75 whitespace-nowrap shrink-0"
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
                className="pointer-events-auto touch-none select-none min-h-[40px] px-3 py-2 rounded-lg bg-slate-950/75 border border-white/35 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.92] transition-transform duration-75 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                data-testid="sandbox-fullscreen-btn"
                aria-label={fullscreenActive ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                aria-pressed={fullscreenActive}
                onPointerDown={handleFullscreenDown}
                onClick={(e) => {
                  if (e.detail === 0) toggleFullscreen();
                }}
                onTouchStart={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.preventDefault()}
                className="pointer-events-auto touch-none select-none w-10 h-10 rounded-lg bg-slate-950/75 border border-white/35 text-white flex items-center justify-center cursor-pointer active:scale-[0.92] transition-transform duration-75 shrink-0"
              >
                {fullscreenActive ? (
                  <Minimize2 className="w-4 h-4 text-white" />
                ) : (
                  <Maximize2 className="w-4 h-4 text-white" />
                )}
              </button>
            </div>

            <DynamicCrosshair settings={settings.hud} hitMarker={snap.hitMarker} />
          </>
        )}

        {/* Edit HUD Floating Toolbar */}
        {editHudMode && (
          <div
            data-testid="edit-hud-bar"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="fixed top-2.5 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[540px] px-3.5 py-2.5 rounded-xl bg-slate-950/92 border border-white/25 text-white shadow-xl pointer-events-auto flex flex-col gap-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-amber-300">
                Edit HUD · {HUD_CONTROL_SPECS[selectedControl].label}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="edit-hud-reset-btn"
                  onClick={handleResetSelectedControl}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  Reset
                </button>
                <button
                  type="button"
                  data-testid="edit-hud-reset-all-btn"
                  onClick={handleResetAllEditHud}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-semibold text-rose-200 cursor-pointer whitespace-nowrap"
                >
                  Reset All
                </button>
                <button
                  type="button"
                  data-testid="edit-hud-save-btn"
                  onClick={handleSaveExitEditHud}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Save & Exit
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <label className="flex items-center gap-2 text-xs">
                <span className="text-slate-300 font-semibold whitespace-nowrap">Size</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.05}
                  value={selectedScale}
                  data-testid="edit-hud-scale-slider"
                  onChange={(e) => handleSelectedScaleChange(parseFloat(e.target.value))}
                  onPointerUp={() => commitDraftToSettings(draftLayout, draftOpacity)}
                  className="flex-1 h-2 accent-amber-400 cursor-pointer"
                />
                <span className="font-mono-num w-11 text-right font-bold text-amber-300">
                  {selectedScale.toFixed(2)}×
                </span>
              </label>

              <label className="flex items-center gap-2 text-xs">
                <span className="text-slate-300 font-semibold whitespace-nowrap">Opacity</span>
                <input
                  type="range"
                  min={0.3}
                  max={1.0}
                  step={0.05}
                  value={draftOpacity}
                  data-testid="edit-hud-opacity-slider"
                  onChange={(e) => setDraftOpacity(parseFloat(e.target.value))}
                  onPointerUp={() => commitDraftToSettings(draftLayout, draftOpacity)}
                  className="flex-1 h-2 accent-sky-400 cursor-pointer"
                />
                <span className="font-mono-num w-11 text-right font-bold text-sky-300">
                  {Math.round(draftOpacity * 100)}%
                </span>
              </label>
            </div>
          </div>
        )}

        {/* Joystick Slot */}
        <div
          data-testid="edit-slot-joystick"
          style={slotStyle('joystick', false)}
          onPointerDown={handleEditSlotDown('joystick')}
          onPointerMove={handleEditSlotMove}
          onPointerUp={handleEditSlotUp}
          onPointerCancel={handleEditSlotUp}
          onLostPointerCapture={handleEditSlotUp}
          className={`fixed touch-none select-none ${
            editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
          } ${editHudMode ? (selectedControl === 'joystick' ? 'rounded-full ring-2 ring-amber-400 bg-amber-400/15' : 'rounded-full ring-1 ring-white/45') : ''}`}
        >
          <VirtualJoystick
            onMove={handleJoystickMove}
            itemScale={placements.joystick.itemScale}
            deadzone={settings.controls.joystickDeadzone}
            originCorner="center"
            disabled={editHudMode}
          />
        </div>

        {/* Optional Sprint button when sprint mode is hold/toggle */}
        {showSprintBtn && !editHudMode && (
          <button
            type="button"
            data-testid="sandbox-sprint-btn"
            aria-label="Sprint"
            aria-pressed={sprintIsActive}
            style={{
              left: `${placements.break.x - 66}px`,
              top: `${placements.break.y}px`,
              transform: `translate(-50%, -50%) scale(calc(var(--hud-scale, 1) * ${sprintIsActive ? 0.92 : 1}))`,
              opacity: 'var(--hud-opacity, 1)',
            }}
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
            className={`fixed pointer-events-auto touch-none select-none w-[56px] h-[56px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
              sprintIsActive
                ? 'bg-emerald-500/90 border-emerald-100'
                : 'bg-slate-950/70 border-white/50'
            }`}
          >
            <span className="text-[10px] font-bold tracking-wide">SPRINT</span>
          </button>
        )}

        {/* CAM 56 */}
        <div
          data-testid="edit-slot-cam"
          style={slotStyle('cam')}
          onPointerDown={handleEditSlotDown('cam')}
          onPointerMove={handleEditSlotMove}
          onPointerUp={handleEditSlotUp}
          onPointerCancel={handleEditSlotUp}
          onLostPointerCapture={handleEditSlotUp}
          className={`fixed touch-none select-none ${
            editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
          } ${editFrameClass('cam')}`}
        >
          <button
            type="button"
            data-testid="sandbox-cam-btn"
            aria-label="Toggle Camera Perspective"
            aria-pressed={firstPersonActive}
            onPointerDown={handleCamDown}
            onPointerUp={handleCamUp}
            onPointerCancel={handleCamUp}
            onLostPointerCapture={() => {
              if (camPointerRef.current !== null) {
                camPointerRef.current = null;
                setCamActive(false);
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className={`touch-none select-none w-[56px] h-[56px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
              editHudMode ? 'pointer-events-none' : 'pointer-events-auto'
            } ${camActive ? 'scale-[0.92]' : ''} ${
              firstPersonActive
                ? 'bg-sky-500/85 border-sky-100'
                : 'bg-slate-950/70 border-white/50'
            }`}
          >
            <Camera className="w-5 h-5 text-white shrink-0" />
            <span className="text-[10px] font-bold leading-none">
              {firstPersonActive ? '1ST' : 'CAM'}
            </span>
          </button>
        </div>

        {/* BREAK 56 */}
        <div
          data-testid="edit-slot-break"
          style={slotStyle('break')}
          onPointerDown={handleEditSlotDown('break')}
          onPointerMove={handleEditSlotMove}
          onPointerUp={handleEditSlotUp}
          onPointerCancel={handleEditSlotUp}
          onLostPointerCapture={handleEditSlotUp}
          className={`fixed touch-none select-none ${
            editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
          } ${editFrameClass('break')}`}
        >
          <button
            type="button"
            data-testid="sandbox-break-btn"
            aria-label="Break Block"
            onPointerDown={handleBreakDown}
            onPointerUp={handleBreakUp}
            onPointerCancel={handleBreakUp}
            onLostPointerCapture={() => {
              if (breakPointerRef.current !== null) {
                breakPointerRef.current = null;
                setBreakActive(false);
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className={`touch-none select-none w-[56px] h-[56px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
              editHudMode ? 'pointer-events-none' : 'pointer-events-auto'
            } ${
              breakActive
                ? 'bg-orange-500 border-orange-100 scale-[0.92]'
                : 'bg-slate-950/70 border-white/50'
            }`}
          >
            <Pickaxe className="w-5 h-5 text-white shrink-0" />
            <span className="text-[10px] font-bold leading-none">BREAK</span>
          </button>
        </div>

        {/* PLACE 64 + live count badge */}
        <div
          data-testid="edit-slot-place"
          style={slotStyle('place')}
          onPointerDown={handleEditSlotDown('place')}
          onPointerMove={handleEditSlotMove}
          onPointerUp={handleEditSlotUp}
          onPointerCancel={handleEditSlotUp}
          onLostPointerCapture={handleEditSlotUp}
          className={`fixed touch-none select-none ${
            editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
          } ${editFrameClass('place')}`}
        >
          <button
            type="button"
            data-testid="sandbox-place-btn"
            aria-label="Place Block"
            onPointerDown={handlePlaceDown}
            onPointerUp={handlePlaceUp}
            onPointerCancel={handlePlaceUp}
            onLostPointerCapture={() => {
              if (placePointerRef.current !== null) {
                placePointerRef.current = null;
                setPlaceActive(false);
                engineRef.current?.setVirtualPlace(false);
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className={`relative touch-none select-none w-[64px] h-[64px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
              editHudMode ? 'pointer-events-none' : 'pointer-events-auto'
            } ${
              placeActive
                ? 'bg-amber-500 border-white scale-[0.92]'
                : 'bg-slate-950/75 border-amber-300/75'
            }`}
          >
            <Box className="w-6 h-6 text-white shrink-0" />
            <span className="text-[10px] font-bold leading-none">PLACE</span>
            <span
              data-testid="sandbox-block-count"
              className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[18px] px-1 rounded-md bg-slate-950 border border-amber-300/80 font-mono-num text-[10px] font-extrabold text-amber-300 flex items-center justify-center"
            >
              {snap.playerBlocks}
            </span>
          </button>
        </div>

        {/* CROUCH 64 toggle */}
        {(showCrouchBtn || editHudMode) && (
          <div
            data-testid="edit-slot-crouch"
            style={slotStyle('crouch')}
            onPointerDown={handleEditSlotDown('crouch')}
            onPointerMove={handleEditSlotMove}
            onPointerUp={handleEditSlotUp}
            onPointerCancel={handleEditSlotUp}
            onLostPointerCapture={handleEditSlotUp}
            className={`fixed touch-none select-none ${
              editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
            } ${editFrameClass('crouch')}`}
          >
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
              className={`touch-none select-none w-[64px] h-[64px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
                editHudMode ? 'pointer-events-none' : 'pointer-events-auto'
              } ${crouchPressed ? 'scale-[0.92]' : ''} ${
                crouchIsActive
                  ? 'bg-amber-500/90 border-amber-100'
                  : 'bg-slate-950/70 border-white/50'
              }`}
            >
              <ChevronDown className="w-6 h-6 text-white shrink-0" />
              <span className="text-[10px] font-bold leading-none">CROUCH</span>
            </button>
          </div>
        )}

        {/* HIT 68 */}
        <div
          data-testid="edit-slot-hit"
          style={slotStyle('hit')}
          onPointerDown={handleEditSlotDown('hit')}
          onPointerMove={handleEditSlotMove}
          onPointerUp={handleEditSlotUp}
          onPointerCancel={handleEditSlotUp}
          onLostPointerCapture={handleEditSlotUp}
          className={`fixed touch-none select-none ${
            editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
          } ${editFrameClass('hit')}`}
        >
          <button
            type="button"
            data-testid="sandbox-attack-btn"
            aria-label="Attack"
            onPointerDown={handleAttackDown}
            onPointerUp={handleAttackUp}
            onPointerCancel={handleAttackUp}
            onLostPointerCapture={() => {
              if (attackPointerRef.current !== null) {
                attackPointerRef.current = null;
                setAttackActive(false);
              }
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className={`touch-none select-none w-[68px] h-[68px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
              editHudMode ? 'pointer-events-none' : 'pointer-events-auto'
            } ${
              attackActive
                ? 'bg-red-500 border-red-100 scale-[0.92]'
                : 'bg-red-900/80 border-red-300/75'
            }`}
          >
            <Sword className="w-6 h-6 text-white shrink-0" />
            <span className="text-[11px] font-bold leading-none">HIT</span>
          </button>
        </div>

        {/* JUMP 76 */}
        <div
          data-testid="edit-slot-jump"
          style={slotStyle('jump')}
          onPointerDown={handleEditSlotDown('jump')}
          onPointerMove={handleEditSlotMove}
          onPointerUp={handleEditSlotUp}
          onPointerCancel={handleEditSlotUp}
          onLostPointerCapture={handleEditSlotUp}
          className={`fixed touch-none select-none ${
            editHudMode ? 'pointer-events-auto' : 'pointer-events-none'
          } ${editFrameClass('jump')}`}
        >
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
            className={`touch-none select-none w-[76px] h-[76px] rounded-2xl border-2 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform duration-75 ${
              editHudMode ? 'pointer-events-none' : 'pointer-events-auto'
            } ${
              jumpActive
                ? 'bg-sky-500 border-white scale-[0.92]'
                : 'bg-slate-950/70 border-white/60'
            }`}
          >
            <ArrowUp className="w-7 h-7 text-white shrink-0" />
            <span className="text-[11px] font-bold leading-none">JUMP</span>
          </button>
        </div>
      </div>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setSettingsOpen(false)}
          onEnterEditHud={enterEditHud}
        />
      )}
    </main>
  );
}
