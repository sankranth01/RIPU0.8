import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUp,
  Box,
  Camera,
  Heart,
  Home,
  Maximize2,
  Menu,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
  ShoppingBag,
  Smartphone,
  Swords,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GameHudSnapshot, PLAYER_TEAM, TEAM_CONFIGS, TEAM_ORDER, UpgradeId } from '../game/types';
import { BedStatusIcon, ItemIcon, ResourceIcon } from './GameIcons';
import { ShopModal } from './ShopModal';
import { VirtualJoystick } from './VirtualJoystick';

const SETTINGS_STORAGE_KEY = 'hud_settings_v1';
const HUD_VERSION = 'v2.4';
const HUD_UID = '840219';

interface HudSettings {
  sensitivity: number;
  uiScale: number;
  uiOpacity: number;
  showCrosshair: boolean;
  showFps: boolean;
}

const DEFAULT_SETTINGS: HudSettings = {
  sensitivity: 1.0,
  uiScale: 1.0,
  uiOpacity: 0.85,
  showCrosshair: true,
  showFps: true,
};

function loadHudSettings(): HudSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<HudSettings>;
    return {
      sensitivity:
        typeof parsed.sensitivity === 'number' && Number.isFinite(parsed.sensitivity)
          ? Math.min(2.5, Math.max(0.4, parsed.sensitivity))
          : DEFAULT_SETTINGS.sensitivity,
      uiScale:
        typeof parsed.uiScale === 'number' && Number.isFinite(parsed.uiScale)
          ? Math.min(1.25, Math.max(0.75, parsed.uiScale))
          : DEFAULT_SETTINGS.uiScale,
      uiOpacity:
        typeof parsed.uiOpacity === 'number' && Number.isFinite(parsed.uiOpacity)
          ? Math.min(1, Math.max(0.35, parsed.uiOpacity))
          : DEFAULT_SETTINGS.uiOpacity,
      showCrosshair: typeof parsed.showCrosshair === 'boolean' ? parsed.showCrosshair : DEFAULT_SETTINGS.showCrosshair,
      showFps: typeof parsed.showFps === 'boolean' ? parsed.showFps : DEFAULT_SETTINGS.showFps,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface HudOverlayProps {
  hud: GameHudSnapshot;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onSelectSlot: (slot: number) => void;
  onToggleShop: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onTogglePointerLock?: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onBuyItem: (id: string) => { ok: boolean; reason?: string };
  onBuyUpgrade: (id: UpgradeId) => { ok: boolean; reason?: string };
  onVirtualKey: (code: string, down: boolean) => void;
  onPrimary: () => void;
  onSecondary: () => void;
  onToggleCrouch: () => void;
  onPlaceHold?: (down: boolean) => void;
  onSensitivityChange?: (mult: number) => void;
  onGetFps?: () => number;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  isFullscreen = false,
  onToggleFullscreen,
  onSelectSlot,
  onToggleShop,
  onToggleMute,
  onTogglePause,
  onTogglePointerLock,
  onRestart,
  onReturnTitle,
  onBuyItem,
  onBuyUpgrade,
  onVirtualKey,
  onPrimary,
  onSecondary,
  onToggleCrouch,
  onPlaceHold,
  onSensitivityChange,
  onGetFps,
}) => {
  const inv = hud.inventory;
  const totalBlocks = inv.wool + inv.planks + inv.endstone + inv.obsidian;
  const hpRatio = Math.max(0, Math.min(1, hud.hp / Math.max(1, hud.maxHp)));
  const absRatio = Math.max(0, Math.min(0.5, hud.absorptionHp / Math.max(1, hud.maxHp)));
  const isLowHp = hud.alive && hud.hp > 0 && hud.hp <= 6;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<HudSettings>(() => loadHudSettings());
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);
  const [fpsDisplay, setFpsDisplay] = useState<number>(0);

  const keyPointersRef = useRef<Record<string, number | null>>({});
  const placePointerRef = useRef<number | null>(null);
  const onVirtualKeyRef = useRef(onVirtualKey);
  const onPlaceHoldRef = useRef(onPlaceHold);
  const onGetFpsRef = useRef(onGetFps);
  const onSensitivityChangeRef = useRef(onSensitivityChange);
  onVirtualKeyRef.current = onVirtualKey;
  onPlaceHoldRef.current = onPlaceHold;
  onGetFpsRef.current = onGetFps;
  onSensitivityChangeRef.current = onSensitivityChange;

  // Persist HUD settings & sync look sensitivity to engine
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
    onSensitivityChangeRef.current?.(settings.sensitivity);
  }, [settings]);

  // Lightweight 1Hz FPS poll reading the engine's single tick loop (zero extra rAF)
  useEffect(() => {
    if (!settings.showFps) return;
    const sample = () => {
      const val = onGetFpsRef.current?.() ?? 0;
      if (val > 0) setFpsDisplay(val);
    };
    sample();
    const id = window.setInterval(sample, 1000);
    return () => window.clearInterval(id);
  }, [settings.showFps]);

  // Release any held virtual keys/place hold if tab loses focus or HUD unmounts
  useEffect(() => {
    const releaseStuck = () => {
      const keys = keyPointersRef.current;
      for (const code of Object.keys(keys)) {
        if (keys[code] !== null) {
          keys[code] = null;
          onVirtualKeyRef.current(code, false);
        }
      }
      if (placePointerRef.current !== null) {
        placePointerRef.current = null;
        onPlaceHoldRef.current?.(false);
      }
      setPressedBtn(null);
    };
    window.addEventListener('blur', releaseStuck);
    return () => {
      window.removeEventListener('blur', releaseStuck);
      releaseStuck();
    };
  }, []);

  const holdKeyHandlers = (code: string, btnId: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      keyPointersRef.current[code] = e.pointerId;
      setPressedBtn(btnId);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore synthetic capture errors
      }
      onVirtualKey(code, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (keyPointersRef.current[code] === e.pointerId) {
        keyPointersRef.current[code] = null;
        setPressedBtn((prev) => (prev === btnId ? null : prev));
        onVirtualKey(code, false);
      }
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (keyPointersRef.current[code] === e.pointerId) {
        keyPointersRef.current[code] = null;
        setPressedBtn((prev) => (prev === btnId ? null : prev));
        onVirtualKey(code, false);
      }
    },
    onLostPointerCapture: () => {
      if (keyPointersRef.current[code] !== null) {
        keyPointersRef.current[code] = null;
        setPressedBtn((prev) => (prev === btnId ? null : prev));
        onVirtualKey(code, false);
      }
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => e.stopPropagation(),
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  });

  const holdPlaceHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      placePointerRef.current = e.pointerId;
      setPressedBtn('place');
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore synthetic capture errors
      }
      if (onPlaceHold) onPlaceHold(true);
      else onSecondary();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      if (placePointerRef.current === e.pointerId) {
        placePointerRef.current = null;
        setPressedBtn((prev) => (prev === 'place' ? null : prev));
        onPlaceHold?.(false);
      }
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (placePointerRef.current === e.pointerId) {
        placePointerRef.current = null;
        setPressedBtn((prev) => (prev === 'place' ? null : prev));
        onPlaceHold?.(false);
      }
    },
    onLostPointerCapture: () => {
      if (placePointerRef.current !== null) {
        placePointerRef.current = null;
        setPressedBtn((prev) => (prev === 'place' ? null : prev));
        onPlaceHold?.(false);
      }
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => e.stopPropagation(),
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  };

  const tapButtonHandlers = (action: () => void, btnId: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      setPressedBtn(btnId);
      action();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      setPressedBtn((prev) => (prev === btnId ? null : prev));
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      setPressedBtn((prev) => (prev === btnId ? null : prev));
    },
    onPointerLeave: () => {
      setPressedBtn((prev) => (prev === btnId ? null : prev));
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => e.stopPropagation(),
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  });

  const blockSlotCount = totalBlocks;
  const activeSlot = hud.activeSlot;
  const teamHex = TEAM_CONFIGS[PLAYER_TEAM].hex;

  const isPlayable = hud.phase === 'playing' && !hud.shopOpen && !settingsOpen;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Peripheral Damage Flash */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(239, 68, 68, ${Math.min(0.65, hud.damageFlash * 0.65)})`,
          }}
        />
      )}

      {/* Low HP Vignette */}
      {isLowHp && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 90px rgba(220, 38, 38, 0.35)',
          }}
        />
      )}

      {/* ═══ 1. TOP-LEFT: Settings Gear + Status/Menu + Compact Team Strip ═══ */}
      <div className="fixed top-2.5 left-2.5 z-30 flex items-center gap-1.5 pointer-events-none">
        <button
          type="button"
          aria-label="Settings"
          data-testid="hud-settings-btn"
          {...tapButtonHandlers(() => setSettingsOpen((v) => !v), 'settings')}
          className={`pointer-events-auto touch-none select-none w-9 h-9 rounded-xl flex items-center justify-center text-white border transition-transform cursor-pointer ${
            settingsOpen
              ? 'bg-amber-400 text-slate-950 border-amber-200 scale-95'
              : pressedBtn === 'settings'
                ? 'bg-slate-800/90 border-white/60 scale-95'
                : 'bg-slate-950/60 border-white/25 hover:bg-slate-900/75'
          }`}
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          type="button"
          aria-label="Menu"
          data-testid="hud-menu-btn"
          {...tapButtonHandlers(onTogglePause, 'menu')}
          className={`pointer-events-auto touch-none select-none w-9 h-9 rounded-xl flex items-center justify-center text-white border transition-transform cursor-pointer ${
            hud.phase === 'paused'
              ? 'bg-amber-400 text-slate-950 border-amber-200 scale-95'
              : pressedBtn === 'menu'
                ? 'bg-slate-800/90 border-white/60 scale-95'
                : 'bg-slate-950/60 border-white/25 hover:bg-slate-900/75'
          }`}
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* Compact match status pill: beds + timer + KO (inline on >=640px, stacked below on narrow portrait) */}
        <div className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-950/55 border border-white/20 text-white pointer-events-none">
          <div className="flex items-center gap-1.5">
            {TEAM_ORDER.map((tid) => {
              const ts = hud.teams.find((t) => t.id === tid);
              const cfg = TEAM_CONFIGS[tid];
              const isMe = tid === PLAYER_TEAM;
              return (
                <div
                  key={tid}
                  className={`flex items-center gap-0.5 ${ts?.eliminated ? 'opacity-30' : ''}`}
                  title={`${cfg.name}: ${ts?.bedAlive ? 'Bed Alive' : 'Bed Lost'}`}
                >
                  <BedStatusIcon alive={Boolean(ts?.bedAlive)} color={cfg.hex} className="w-3.5 h-3.5" />
                  <span
                    className={`text-[10px] font-mono-num font-bold leading-none ${
                      isMe ? 'text-sky-200' : 'text-slate-300'
                    }`}
                  >
                    {ts?.aliveCount ?? 0}
                  </span>
                </div>
              );
            })}
          </div>
          <span className="h-3.5 w-px bg-white/20" />
          <span className="font-mono-num text-[11px] font-bold text-slate-100 leading-none">
            {formatClock(hud.matchTimeSec)}
          </span>
          <span className="font-mono-num text-[10px] font-semibold text-amber-300 leading-none">
            K{hud.kills} B{hud.bedsBroken}
          </span>
        </div>
      </div>

      {/* Narrow-portrait team status strip tucked cleanly below Settings/Menu */}
      <div className="sm:hidden fixed top-13 left-2.5 z-20 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-950/55 border border-white/20 text-white pointer-events-none">
        {TEAM_ORDER.map((tid) => {
          const ts = hud.teams.find((t) => t.id === tid);
          const cfg = TEAM_CONFIGS[tid];
          return (
            <div key={tid} className={`flex items-center gap-0.5 ${ts?.eliminated ? 'opacity-30' : ''}`}>
              <BedStatusIcon alive={Boolean(ts?.bedAlive)} color={cfg.hex} className="w-3 h-3" />
              <span className="text-[10px] font-mono-num font-bold leading-none text-slate-200">
                {ts?.aliveCount ?? 0}
              </span>
            </div>
          );
        })}
        <span className="h-3 w-px bg-white/20" />
        <span className="font-mono-num text-[10px] font-bold text-slate-100 leading-none">
          {formatClock(hud.matchTimeSec)}
        </span>
      </div>

      {/* ═══ 2. TOP-RIGHT: Iron, Gold, Blocks + Shop Button (+ utility icons) ═══ */}
      <div className="fixed top-2.5 right-2.5 z-30 flex items-center gap-1.5 pointer-events-none">
        <div className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-slate-950/55 border border-white/20 text-white pointer-events-none">
          <span className="flex items-center gap-1 font-mono-num text-xs font-bold text-slate-100" data-testid="hud-iron">
            <ResourceIcon type="iron" className="w-3.5 h-3.5" />
            {inv.iron}
          </span>
          <span className="flex items-center gap-1 font-mono-num text-xs font-bold text-amber-300" data-testid="hud-gold">
            <ResourceIcon type="gold" className="w-3.5 h-3.5" />
            {inv.gold}
          </span>
          <span className="flex items-center gap-1 font-mono-num text-xs font-bold text-sky-200" data-testid="hud-blocks">
            <Box className="w-3.5 h-3.5 text-sky-300" />
            {totalBlocks}
          </span>
        </div>

        <button
          type="button"
          aria-label="Open Shop"
          data-testid="hud-shop-btn"
          {...tapButtonHandlers(onToggleShop, 'shop-top')}
          className={`pointer-events-auto touch-none select-none h-9 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold border transition-transform cursor-pointer ${
            hud.shopOpen
              ? 'bg-amber-400 text-slate-950 border-amber-200 scale-95'
              : pressedBtn === 'shop-top'
                ? 'bg-amber-500 text-slate-950 border-amber-200 scale-95'
                : 'bg-amber-400/90 text-slate-950 border-amber-200/80 hover:bg-amber-300'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span className="hidden sm:inline">Shop</span>
        </button>

        <button
          type="button"
          aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
          {...tapButtonHandlers(onToggleMute, 'mute')}
          className={`pointer-events-auto touch-none select-none w-9 h-9 rounded-xl hidden sm:flex items-center justify-center text-white border transition-transform cursor-pointer ${
            pressedBtn === 'mute'
              ? 'bg-slate-800/90 border-white/60 scale-95'
              : 'bg-slate-950/60 border-white/25 hover:bg-slate-900/75'
          }`}
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4" />}
        </button>

        {onToggleFullscreen && (
          <button
            type="button"
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            {...tapButtonHandlers(onToggleFullscreen, 'fs')}
            className={`pointer-events-auto touch-none select-none w-9 h-9 rounded-xl hidden sm:flex items-center justify-center text-white border transition-transform cursor-pointer ${
              pressedBtn === 'fs'
                ? 'bg-slate-800/90 border-white/60 scale-95'
                : 'bg-slate-950/60 border-white/25 hover:bg-slate-900/75'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Portrait Rotate Hint (non-blocking) */}
      <div className="landscape-only-hint fixed top-22 left-1/2 -translate-x-1/2 z-30 items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-950/80 border border-amber-300/40 text-amber-100 text-[11px] font-semibold pointer-events-none">
        <Smartphone className="w-3.5 h-3.5 text-amber-300 rotate-90" />
        <span>Rotate for wider view</span>
      </div>

      {/* Center Kill / Bed-Destroyed Banner */}
      {hud.banner && (
        <div
          key={hud.banner.id}
          className="animate-banner-slide fixed top-16 left-1/2 z-30 pointer-events-none px-4 py-1.5 rounded-xl bg-slate-950/85 border border-amber-300/50 text-center"
        >
          <span className="font-display font-bold text-sm sm:text-base tracking-wide" style={{ color: hud.banner.color }}>
            {hud.banner.text}
          </span>
        </div>
      )}

      {/* Center Crosshair + Hit Marker + Target Progress */}
      {isPlayable && hud.alive && settings.showCrosshair && (
        <div
          data-testid="hud-crosshair"
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none flex flex-col items-center"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="9.5" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="12" y1="14.5" x2="12" y2="19" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="5" y1="12" x2="9.5" y2="12" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="14.5" y1="12" x2="19" y2="12" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
            <line x1="12" y1="5" x2="12" y2="9.5" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="12" y1="14.5" x2="12" y2="19" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="5" y1="12" x2="9.5" y2="12" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="14.5" y1="12" x2="19" y2="12" stroke="#f8fafc" strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="12" cy="12" r="1.2" fill="#f8fafc" />
            {hud.hitMarker && (
              <>
                <line x1="7" y1="7" x2="10" y2="10" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="17" y1="7" x2="14" y2="10" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="7" y1="17" x2="10" y2="14" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
                <line x1="17" y1="17" x2="14" y2="14" stroke="#fde047" strokeWidth="2.2" strokeLinecap="round" />
              </>
            )}
          </svg>
          {hud.target && (
            <div className="mt-1 px-2 py-0.5 rounded bg-slate-950/75 border border-white/15 flex flex-col items-center gap-0.5">
              <span className="text-[10px] font-bold leading-none" style={{ color: hud.target.color }}>
                {hud.target.label}
              </span>
              {hud.target.progress > 0 && hud.target.progress < 1 && (
                <div className="w-16 h-1 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{ width: `${Math.round(hud.target.progress * 100)}%`, backgroundColor: hud.target.color }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Respawn Overlay */}
      {hud.phase === 'playing' && !hud.alive && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none bg-slate-950/45">
          <div className="hud-panel px-7 py-5 rounded-2xl text-center">
            <div className="font-display text-2xl font-bold text-rose-400">You Died</div>
            <div className="mt-1 text-sm text-slate-200">
              {hud.respawnTimer > 0 ? (
                <>
                  Respawning in{' '}
                  <span className="font-mono-num font-bold text-amber-300">{Math.ceil(hud.respawnTimer)}s</span>
                </>
              ) : (
                'Eliminated'
              )}
            </div>
          </div>
        </div>
      )}

      {/* Nearby Shop Hint */}
      {isPlayable && hud.nearNpc && (
        <button
          type="button"
          {...tapButtonHandlers(onToggleShop, 'npc-hint')}
          className="fixed bottom-28 left-1/2 -translate-x-1/2 z-20 pointer-events-auto touch-none px-3 py-1 rounded-lg bg-slate-950/80 border border-amber-300/60 text-amber-200 text-xs font-bold cursor-pointer"
        >
          Tap to open {hud.nearNpc === 'upgrade' ? 'Upgrades' : 'Shop'}
        </button>
      )}

      {/* ═══ 3. BOTTOM-LEFT: Virtual Joystick (130px outer, 54px knob) ═══ */}
      {isPlayable && (
        <div className="touch-controls-layer fixed bottom-24 sm:bottom-7 left-3 z-30 pointer-events-none items-end">
          <VirtualJoystick onVirtualKey={onVirtualKey} scale={settings.uiScale} opacity={settings.uiOpacity} />
        </div>
      )}

      {/* ═══ 4. BOTTOM-RIGHT: BMGO Rounded-Square Action Cluster ═══ */}
      {isPlayable && (
        <div
          className="touch-controls-layer fixed bottom-24 sm:bottom-7 right-3 z-30 pointer-events-none items-end"
          style={{
            transform: `scale(${settings.uiScale})`,
            transformOrigin: 'bottom right',
            opacity: settings.uiOpacity,
          }}
        >
          <div className="grid grid-cols-3 grid-rows-2 gap-2 items-end justify-items-center pointer-events-none">
            {/* Top Row Left: Camera (56px) */}
            <button
              type="button"
              aria-label="Camera Lock"
              data-testid="touch-cam-btn"
              {...tapButtonHandlers(() => onTogglePointerLock?.(), 'cam')}
              className={`pointer-events-auto touch-none select-none w-[56px] h-[56px] rounded-xl flex flex-col items-center justify-center border-2 text-white transition-transform cursor-pointer ${
                hud.pointerLocked
                  ? 'bg-sky-500/80 border-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.45)]'
                  : pressedBtn === 'cam'
                    ? 'bg-slate-700/90 border-white/80 scale-95'
                    : 'bg-slate-950/55 border-white/35'
              }`}
            >
              <Camera className="w-5 h-5" />
              <span className="text-[9px] font-bold tracking-wide leading-none mt-0.5">CAM</span>
            </button>

            {/* Top Row Middle: Attack (68px, red/dark) */}
            <button
              type="button"
              aria-label="Attack"
              data-testid="touch-attack-btn"
              {...tapButtonHandlers(onPrimary, 'attack')}
              className={`pointer-events-auto touch-none select-none w-[68px] h-[68px] rounded-2xl flex flex-col items-center justify-center border-2 text-white transition-transform cursor-pointer ${
                pressedBtn === 'attack'
                  ? 'bg-red-500 border-red-100 scale-95 shadow-[0_0_16px_rgba(239,68,68,0.65)]'
                  : 'bg-red-950/75 border-red-400/70 shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
              }`}
            >
              <Swords className="w-6 h-6" />
              <span className="text-[9px] font-bold tracking-wide leading-none mt-0.5">HIT</span>
            </button>

            {/* Top Row Right: Place Block (64px) with remaining count badge */}
            <button
              type="button"
              aria-label="Place Block"
              data-testid="touch-place-btn"
              {...holdPlaceHandlers}
              className={`relative pointer-events-auto touch-none select-none w-[64px] h-[64px] rounded-2xl flex flex-col items-center justify-center border-2 text-white transition-transform cursor-pointer ${
                pressedBtn === 'place'
                  ? 'bg-amber-500/90 border-amber-100 scale-95 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
                  : 'bg-slate-950/60 border-amber-300/65 shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
              }`}
            >
              <Box className="w-6 h-6" />
              <span className="text-[9px] font-bold tracking-wide leading-none mt-0.5">PLACE</span>
              <span
                data-testid="touch-place-count"
                className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[18px] px-1 rounded-md bg-amber-400 text-slate-950 border border-slate-950 text-[10px] font-mono-num font-extrabold flex items-center justify-center leading-none"
              >
                {blockSlotCount}
              </span>
            </button>

            {/* Bottom Row Left: empty spacer for ergonomic thumb arc */}
            <div className="pointer-events-none" />

            {/* Bottom Row Middle: Crouch Toggle (64px) */}
            <button
              type="button"
              aria-label="Crouch Toggle"
              aria-pressed={hud.sneaking}
              data-testid="touch-crouch-btn"
              {...tapButtonHandlers(onToggleCrouch, 'crouch')}
              className={`pointer-events-auto touch-none select-none w-[64px] h-[64px] rounded-2xl flex flex-col items-center justify-center border-2 text-white transition-transform cursor-pointer ${
                hud.sneaking
                  ? 'bg-emerald-500/85 border-emerald-100 shadow-[0_0_14px_rgba(16,185,129,0.55)] scale-95'
                  : pressedBtn === 'crouch'
                    ? 'bg-slate-700/90 border-white/80 scale-95'
                    : 'bg-slate-950/60 border-white/35 shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
              }`}
            >
              <ArrowDownToLine className="w-5 h-5" />
              <span className="text-[9px] font-bold tracking-wide leading-none mt-0.5">
                {hud.sneaking ? 'SNEAK' : 'CROUCH'}
              </span>
            </button>

            {/* Bottom Row Right: Large Primary Jump/Sprint (76px) */}
            <button
              type="button"
              aria-label="Jump"
              data-testid="touch-jump-btn"
              {...holdKeyHandlers('Space', 'jump')}
              className={`pointer-events-auto touch-none select-none w-[76px] h-[76px] rounded-2xl flex flex-col items-center justify-center border-2 text-white transition-transform cursor-pointer ${
                pressedBtn === 'jump'
                  ? 'bg-sky-400 border-white scale-95 shadow-[0_0_18px_rgba(56,189,248,0.65)]'
                  : 'bg-slate-900/70 border-white/60 shadow-[0_6px_16px_rgba(0,0,0,0.55)]'
              }`}
            >
              <ArrowUp className="w-8 h-8 stroke-[2.5]" />
              <span className="text-[10px] font-bold tracking-wide leading-none">JUMP</span>
            </button>
          </div>
        </div>
      )}

      {/* ═══ 5. BOTTOM-CENTER: Red HP Bar w/ Heart + Compact Blocky Inventory Slots ═══ */}
      <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
        {/* Red HP Bar with Heart Icon */}
        <div className="flex items-center gap-1.5 w-[210px] sm:w-[252px] pointer-events-none">
          <div className="w-6 h-6 rounded-md bg-rose-950/85 border border-rose-400/70 flex items-center justify-center shrink-0">
            <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-500" />
          </div>
          <div className="relative flex-1 h-4 rounded-md bg-slate-950/80 border border-white/30 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-600 to-rose-400 transition-[width] duration-100"
              style={{ width: `${hpRatio * 100}%` }}
            />
            {absRatio > 0 && (
              <div
                className="absolute inset-y-0 left-0 bg-amber-300/65"
                style={{ width: `${Math.min(100, (hpRatio + absRatio) * 100)}%`, opacity: 0.45 }}
              />
            )}
            <span
              data-testid="hud-hp"
              className="relative z-10 flex items-center justify-center h-full text-[10px] font-mono-num font-extrabold text-white hud-text-shadow leading-none"
            >
              {Math.ceil(hud.hp)}/{hud.maxHp}
              {hud.absorptionHp > 0 ? ` +${Math.ceil(hud.absorptionHp)}` : ''}
            </span>
          </div>
        </div>

        {/* Compact Blocky Inventory & Hotbar Slots */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/65 border border-white/25 pointer-events-auto touch-none select-none">
          {/* Slot 1: Sword */}
          <button
            type="button"
            aria-label="Sword Slot"
            {...tapButtonHandlers(() => onSelectSlot(1), 'slot-1')}
            className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg border-2 flex items-center justify-center cursor-pointer transition-colors ${
              activeSlot === 1
                ? 'bg-amber-400/25 border-amber-300'
                : 'bg-slate-900/80 border-white/20 hover:border-white/40'
            }`}
          >
            <ItemIcon name={`sword_${inv.sword}`} teamHex={teamHex} className="w-6 h-6" />
          </button>

          {/* Slot 2: Pickaxe / Blocks fallback indicator */}
          <button
            type="button"
            aria-label="Wool Blocks Slot"
            {...tapButtonHandlers(() => onSelectSlot(3), 'slot-3')}
            className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg border-2 flex items-center justify-center cursor-pointer transition-colors ${
              activeSlot === 3
                ? 'bg-amber-400/25 border-amber-300'
                : 'bg-slate-900/80 border-white/20 hover:border-white/40'
            }`}
          >
            <ItemIcon name="wool" teamHex={teamHex} className="w-6 h-6" />
            <span className="absolute -bottom-0.5 right-0.5 font-mono-num text-[9px] font-extrabold text-white hud-text-shadow leading-none">
              {totalBlocks}
            </span>
          </button>

          {/* Slot 3: Iron Count */}
          <div
            title="Iron"
            className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg border-2 bg-slate-900/80 border-white/15 flex items-center justify-center pointer-events-none"
          >
            <ResourceIcon type="iron" className="w-5 h-5" />
            <span className="absolute -bottom-0.5 right-0.5 font-mono-num text-[9px] font-extrabold text-slate-100 hud-text-shadow leading-none">
              {inv.iron}
            </span>
          </div>

          {/* Slot 4: Gold Count */}
          <div
            title="Gold"
            className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg border-2 bg-slate-900/80 border-white/15 flex items-center justify-center pointer-events-none"
          >
            <ResourceIcon type="gold" className="w-5 h-5" />
            <span className="absolute -bottom-0.5 right-0.5 font-mono-num text-[9px] font-extrabold text-amber-300 hud-text-shadow leading-none">
              {inv.gold}
            </span>
          </div>

          {/* Slot 5: Pickaxe (clickable if owned) */}
          <button
            type="button"
            aria-label="Pickaxe Slot"
            {...tapButtonHandlers(() => onSelectSlot(2), 'slot-2')}
            className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg border-2 hidden sm:flex items-center justify-center cursor-pointer transition-colors ${
              activeSlot === 2
                ? 'bg-amber-400/25 border-amber-300'
                : 'bg-slate-900/80 border-white/20 hover:border-white/40'
            }`}
          >
            {inv.pickaxe !== 'none' ? (
              <ItemIcon name={`pick_${inv.pickaxe === 'stone' ? 'wood' : inv.pickaxe}`} className="w-6 h-6" />
            ) : (
              <ItemIcon name="apple" className={`w-5 h-5 ${inv.goldenApples > 0 ? 'opacity-100' : 'opacity-30'}`} />
            )}
            {inv.pickaxe === 'none' && inv.goldenApples > 0 && (
              <span className="absolute -bottom-0.5 right-0.5 font-mono-num text-[9px] font-extrabold text-amber-200 hud-text-shadow leading-none">
                {inv.goldenApples}
              </span>
            )}
          </button>

          {/* Slot 6: Quick Shop / Chest icon */}
          <button
            type="button"
            aria-label="Quick Shop"
            data-testid="hotbar-shop-btn"
            {...tapButtonHandlers(onToggleShop, 'shop-hotbar')}
            className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-lg border-2 flex items-center justify-center cursor-pointer transition-colors ${
              hud.shopOpen
                ? 'bg-amber-400 border-amber-100 text-slate-950'
                : 'bg-amber-500/85 border-amber-200/80 text-slate-950 hover:bg-amber-400'
            }`}
          >
            <ShoppingBag className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ═══ 6. MICRO-INFO: FPS/Ping Bottom-Left & UID/Version Bottom-Right ═══ */}
      {settings.showFps && (
        <div
          data-testid="hud-fps"
          className="fixed bottom-1 left-2.5 z-20 pointer-events-none font-mono-num text-[10px] font-semibold text-white/75 hud-text-shadow leading-none"
        >
          FPS {fpsDisplay > 0 ? fpsDisplay : '--'} · Ping 18ms
        </div>
      )}

      <div
        data-testid="hud-uid"
        className="fixed bottom-1 right-2.5 z-20 pointer-events-none font-mono-num text-[10px] font-semibold text-white/65 hud-text-shadow leading-none"
      >
        UID {HUD_UID} · {HUD_VERSION}
      </div>

      {/* ═══ TAB SCOREBOARD ═══ */}
      {hud.scoreboardOpen && hud.phase === 'playing' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none p-4">
          <div className="hud-panel w-full max-w-[440px] rounded-2xl p-4 text-white">
            <h3 className="font-display text-lg font-bold text-amber-300 mb-3 text-center">Match Scoreboard</h3>
            <div className="space-y-1.5">
              {hud.botSummary.map((entry) => {
                const cfg = TEAM_CONFIGS[entry.team];
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between px-3 py-1.5 rounded-lg text-xs ${
                      entry.isPlayer ? 'bg-sky-500/20 border border-sky-400/40' : 'bg-white/5'
                    } ${!entry.alive ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: cfg.hex }} />
                      <span className="font-bold">{entry.name}</span>
                      <span className="text-slate-400">{cfg.name}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono-num">
                      <span>K: {entry.kills}</span>
                      <span>Beds: {entry.bedsBroken}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ═══ SHOP MODAL ═══ */}
      {hud.shopOpen && hud.phase === 'playing' && (
        <ShopModal
          inventory={hud.inventory}
          upgrades={hud.teams.find((t) => t.id === PLAYER_TEAM)?.upgrades ?? {
            sharpness: 0,
            protection: 0,
            haste: 0,
            forge: 0,
            healPool: 0,
          }}
          onBuyItem={onBuyItem}
          onBuyUpgrade={onBuyUpgrade}
          onClose={onToggleShop}
        />
      )}

      {/* ═══ SETTINGS MODAL (saved in localStorage) ═══ */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 pointer-events-auto"
          data-testid="settings-modal"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <div className="hud-panel-warm w-full max-w-[360px] rounded-2xl p-5 text-white">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-amber-300 flex items-center gap-2">
                <Settings className="w-5 h-5" />
                HUD Settings
              </h2>
              <button
                type="button"
                aria-label="Close Settings"
                onClick={() => setSettingsOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              {/* Camera Sensitivity */}
              <label className="block">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-200 font-semibold">Camera Sensitivity</span>
                  <span className="font-mono-num text-amber-300 text-xs font-bold">
                    {settings.sensitivity.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  data-testid="setting-sensitivity"
                  value={settings.sensitivity}
                  onChange={(e) => setSettings((s) => ({ ...s, sensitivity: parseFloat(e.target.value) }))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>

              {/* Joystick & Button Scale */}
              <label className="block">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-200 font-semibold">Control Scale</span>
                  <span className="font-mono-num text-amber-300 text-xs font-bold">
                    {Math.round(settings.uiScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.25}
                  step={0.05}
                  data-testid="setting-scale"
                  value={settings.uiScale}
                  onChange={(e) => setSettings((s) => ({ ...s, uiScale: parseFloat(e.target.value) }))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>

              {/* Opacity */}
              <label className="block">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-200 font-semibold">Control Opacity</span>
                  <span className="font-mono-num text-amber-300 text-xs font-bold">
                    {Math.round(settings.uiOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={1}
                  step={0.05}
                  data-testid="setting-opacity"
                  value={settings.uiOpacity}
                  onChange={(e) => setSettings((s) => ({ ...s, uiOpacity: parseFloat(e.target.value) }))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </label>

              {/* Toggles */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  data-testid="setting-crosshair-toggle"
                  onClick={() => setSettings((s) => ({ ...s, showCrosshair: !s.showCrosshair }))}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    settings.showCrosshair
                      ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                      : 'bg-black/30 border-white/15 text-slate-300'
                  }`}
                >
                  Crosshair: {settings.showCrosshair ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  data-testid="setting-fps-toggle"
                  onClick={() => setSettings((s) => ({ ...s, showFps: !s.showFps }))}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    settings.showFps
                      ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                      : 'bg-black/30 border-white/15 text-slate-300'
                  }`}
                >
                  FPS Counter: {settings.showFps ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 mt-5 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setSettings(DEFAULT_SETTINGS)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="px-5 py-1.5 rounded-lg text-xs font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ PAUSE / MENU MODAL ═══ */}
      {hud.phase === 'paused' && !settingsOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/55 pointer-events-auto"
          data-testid="pause-modal"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="hud-panel w-full max-w-[320px] rounded-2xl p-6 text-center text-white">
            <h2 className="font-display text-2xl font-bold text-amber-300 mb-4">Paused</h2>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="voxel-btn flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="voxel-btn flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-white font-semibold text-sm cursor-pointer"
              >
                <Settings className="w-4 h-4" />
                HUD Settings
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="voxel-btn flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-white font-semibold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Match
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="voxel-btn flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold text-sm border border-rose-400/30 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ GAME OVER MODAL ═══ */}
      {hud.phase === 'gameover' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60 pointer-events-auto"
          data-testid="gameover-modal"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="hud-panel-warm w-full max-w-[380px] rounded-2xl p-6 text-center text-white">
            <h2
              className={`font-display text-3xl font-bold ${hud.victory ? 'text-amber-300' : 'text-rose-400'}`}
            >
              {hud.victory ? 'Victory!' : 'Defeat'}
            </h2>
            {hud.eliminatedReason && (
              <p className="text-xs text-slate-300 mt-1">{hud.eliminatedReason}</p>
            )}
            <div className="grid grid-cols-3 gap-2 my-5 text-center">
              <div className="p-2.5 rounded-xl bg-black/30 border border-white/10">
                <div className="text-lg font-mono-num font-bold text-white">{hud.kills}</div>
                <div className="text-[10px] text-slate-400 font-semibold uppercase">Kills</div>
              </div>
              <div className="p-2.5 rounded-xl bg-black/30 border border-white/10">
                <div className="text-lg font-mono-num font-bold text-amber-300">{hud.bedsBroken}</div>
                <div className="text-[10px] text-slate-400 font-semibold uppercase">Beds</div>
              </div>
              <div className="p-2.5 rounded-xl bg-black/30 border border-white/10">
                <div className="text-lg font-mono-num font-bold text-sky-300">{hud.bestWins}</div>
                <div className="text-[10px] text-slate-400 font-semibold uppercase">Wins</div>
              </div>
            </div>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onRestart}
                className="voxel-btn flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="voxel-btn flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/10 hover:bg-white/18 text-white font-semibold text-sm cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
