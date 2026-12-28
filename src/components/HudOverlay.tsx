import React, { useState } from 'react';
import {
  ArrowUp,
  Box,
  Camera,
  ChevronDown,
  Maximize2,
  Minimize2,
  Pause,
  RotateCw,
  ShoppingBag,
  Swords,
  Volume2,
  VolumeX,
  X,
  Settings,
} from 'lucide-react';
import { formatMatchTime, totalBlocksInInventory } from '../game/rules';
import { GameHudSnapshot, PLAYER_TEAM, TEAM_CONFIGS, UpgradeId } from '../game/types';
import { BedStatusIcon, ItemIcon, ResourceIcon } from './GameIcons';
import { ShopModal } from './ShopModal';
import { VirtualJoystick } from './VirtualJoystick';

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
  onToggleCrouch?: () => void;
  onPlaceHold?: (down: boolean) => void;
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
}) => {
  const [hideRotateHint, setHideRotateHint] = useState(false);
  const [pressedBtn, setPressedBtn] = useState<string | null>(null);
  const [isCrouching, setIsCrouching] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  
  const [settings, setSettings] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('hud_settings_v1');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch {}
      }
    }
    return { sensitivity: 1.0, uiScale: 1.0, uiOpacity: 0.85, showCrosshair: true, showFps: false };
  });

  const updateSetting = (key: string, value: any) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    localStorage.setItem('hud_settings_v1', JSON.stringify(newSettings));
  };

  const { inventory } = hud;
  const totalBlocks = totalBlocksInInventory(inventory);
  const myTeamState = hud.teams.find((t) => t.id === PLAYER_TEAM)!;

  const requestLandscape = () => {
    try {
      const ori = (window.screen as unknown as { orientation?: { lock?: (o: string) => Promise<void> } }).orientation;
      const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches;
      if (ori?.lock && (document.fullscreenElement || isStandalone)) {
        Promise.resolve(ori.lock('landscape')).catch(() => {});
      }
    } catch {
      // ignore if unsupported
    }
    setHideRotateHint(true);
  };

  const tapButtonHandlers = (action: () => void, visualId?: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      if (visualId) setPressedBtn(visualId);
      action(); // Trigger immediately on single pointerdown
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
    },
  });

  const holdKeyHandlers = (code: string, visualId?: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      if (visualId) setPressedBtn(visualId);
      onVirtualKey(code, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
      onVirtualKey(code, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
      onVirtualKey(code, false);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.buttons === 0) {
        if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
        onVirtualKey(code, false);
      }
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
    },
  });

  const holdPlaceHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
      setPressedBtn('place');
      onPlaceHold?.(true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
      setPressedBtn((curr) => (curr === 'place' ? null : curr));
      onPlaceHold?.(false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
      setPressedBtn((curr) => (curr === 'place' ? null : curr));
      onPlaceHold?.(false);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.buttons === 0) {
        setPressedBtn((curr) => (curr === 'place' ? null : curr));
        onPlaceHold?.(false);
      }
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => { e.stopPropagation(); e.preventDefault(); },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => { e.stopPropagation(); },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => { e.stopPropagation(); e.preventDefault(); },
  };

  const hotbarSlots = [
    { slot: 1, icon: `sword_${inventory.sword}`, label: 'Sword', count: null, active: hud.activeSlot === 1 },
    { slot: 2, icon: inventory.pickaxe === 'none' ? 'pick_wood' : `pick_${inventory.pickaxe === 'stone' ? 'iron' : inventory.pickaxe}`, label: inventory.pickaxe === 'none' ? 'No Pick' : 'Pick', count: null, dimmed: inventory.pickaxe === 'none', active: hud.activeSlot === 2 },
    { slot: 3, icon: inventory.wool > 0 ? 'wool' : inventory.planks > 0 ? 'planks' : inventory.endstone > 0 ? 'endstone' : 'obsidian', label: 'Blocks', count: totalBlocks, dimmed: totalBlocks === 0, active: hud.activeSlot === 3 },
    { slot: 4, icon: 'fireball', label: 'Fireball', count: inventory.fireballs, dimmed: inventory.fireballs === 0, active: hud.activeSlot === 4 },
    { slot: 5, icon: inventory.goldenApples > 0 || inventory.healthPotions === 0 ? 'apple' : 'potion', label: 'Heal', count: inventory.goldenApples + inventory.healthPotions, dimmed: inventory.goldenApples + inventory.healthPotions === 0, active: hud.activeSlot === 5 },
    { slot: 6, icon: 'pearl', label: 'Pearl', count: inventory.enderPearls, dimmed: inventory.enderPearls === 0, active: hud.activeSlot === 6 },
    { slot: 7, icon: 'stick', label: 'KB', count: inventory.hasKbStick ? 1 : 0, dimmed: !inventory.hasKbStick, active: hud.activeSlot === 7 },
    { slot: 8, icon: 'bow', label: 'Bow', count: inventory.hasBow ? inventory.arrows : 0, dimmed: !inventory.hasBow, active: hud.activeSlot === 8 },
  ];

  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const absPct = Math.max(0, Math.min(50, (hud.absorptionHp / hud.maxHp) * 100));

  return (
    <div className="hud-root fixed inset-0 z-10 pointer-events-none select-none">
      <style>{`
        .hud-root {
          --ui-scale: ${settings.uiScale};
          --ui-opacity: ${settings.uiOpacity};
          transform: scale(var(--ui-scale));
          transform-origin: bottom center;
          opacity: var(--ui-opacity);
        }
        .hud-panel {
          background: rgba(15, 23, 42, calc(0.85 * var(--ui-opacity)));
        }
      `}</style>

      {/* Peripheral damage flash */}
      {hud.damageFlash > 0.01 && (
        <div
          className="fixed inset-0 z-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, transparent 48%, rgba(239, 68, 68, ${hud.damageFlash * 0.65}) 100%)`,
          }}
        />
      )}

      {/* Critical low HP subtle edge warning */}
      {hud.alive && hud.hp <= 6 && hud.phase === 'playing' && (
        <div
          className="fixed inset-0 z-0 pointer-events-none"
          style={{
            background: 'radial-gradient(circle at center, transparent 58%, rgba(220, 38, 38, 0.32) 100%)',
          }}
        />
      )}

      {/* Top Status Bar: HP, Iron/Gold counts, Bed status + Top-right 52px SHOP button */}
      {hud.phase === 'playing' && (
        <div
          data-testid="top-status-bar"
          className="fixed top-2.5 [@media(max-height:520px)]:top-2 inset-x-2.5 z-20 pointer-events-none flex items-start justify-between gap-2"
        >
          {/* Top-Left: Team Bed Status + Compact HP + Iron/Gold */}
          <div className="flex flex-col gap-1.5 pointer-events-none min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap pointer-events-none">
              {/* Bed Status Strip */}
              <div
                data-testid="top-bed-status"
                className="hud-panel rounded-xl px-2 sm:px-2.5 py-1.5 flex items-center gap-1.5 sm:gap-2 pointer-events-none shrink-0"
              >
                {hud.teams.map((t) => {
                  const cfg = TEAM_CONFIGS[t.id];
                  return (
                    <div
                      key={t.id}
                      className={`flex items-center gap-0.5 ${t.eliminated ? 'opacity-35' : ''}`}
                      title={`${cfg.name} Team`}
                    >
                      <span
                        className="w-4 h-4 rounded font-display text-[10px] font-bold flex items-center justify-center text-slate-950"
                        style={{ backgroundColor: cfg.hex }}
                      >
                        {cfg.short}
                      </span>
                      <BedStatusIcon alive={t.bedAlive} color={cfg.hex} className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      <span className="font-mono-num text-[10px] font-bold text-slate-200">{t.aliveCount}</span>
                    </div>
                  );
                })}
                <div className="h-3.5 w-px bg-white/15 hidden sm:block" />
                <span className="font-mono-num text-[10px] font-bold text-amber-200 hidden sm:inline">
                  {formatMatchTime(hud.matchTimeSec)}
                </span>
              </div>

              {/* Iron & Gold (+ Diamond/Emerald on wider screens) */}
              <div className="hud-panel rounded-xl px-2 sm:px-2.5 py-1.5 flex items-center gap-2 sm:gap-2.5 font-mono-num text-xs font-bold pointer-events-none shrink-0">
                <span className="flex items-center gap-1 text-slate-100" data-testid="res-iron">
                  <ResourceIcon type="iron" className="w-3.5 h-3.5" />
                  {inventory.iron}
                </span>
                <span className="flex items-center gap-1 text-amber-300" data-testid="res-gold">
                  <ResourceIcon type="gold" className="w-3.5 h-3.5" />
                  {inventory.gold}
                </span>
                <span className="hidden sm:flex items-center gap-1 text-sky-300" data-testid="res-diamond">
                  <ResourceIcon type="diamond" className="w-3.5 h-3.5" />
                  {inventory.diamond}
                </span>
                <span className="hidden sm:flex items-center gap-1 text-emerald-300" data-testid="res-emerald">
                  <ResourceIcon type="emerald" className="w-3.5 h-3.5" />
                  {inventory.emerald}
                </span>
              </div>
            </div>

            {/* Clean Top HP Bar + Bed/Kill Summary */}
            <div className="flex items-center gap-2 pointer-events-none flex-wrap">
              <div
                data-testid="top-hp-bar"
                className="w-32 sm:w-48 h-4 rounded-lg bg-slate-950/85 border border-white/25 overflow-hidden relative shadow-md pointer-events-none shrink-0"
              >
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${hpPct}%`,
                    background: hud.hp <= 6 ? '#ef4444' : '#22c55e',
                  }}
                />
                {absPct > 0 && (
                  <div
                    className="h-full absolute top-0 left-0 bg-amber-300/75"
                    style={{ width: `${Math.min(100, absPct)}%` }}
                  />
                )}
                <span className="absolute inset-0 flex items-center justify-center font-mono-num text-[10px] font-bold text-white hud-text-shadow whitespace-nowrap">
                  {Math.ceil(hud.hp)}/{hud.maxHp} HP
                  {hud.absorptionHp > 0 ? ` +${Math.ceil(hud.absorptionHp)}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono-num font-bold text-white hud-text-shadow pointer-events-none whitespace-nowrap">
                <span>{myTeamState.bedAlive ? 'BED OK' : 'NO BED'}</span>
                <span className="text-white/50">·</span>
                <span>K {hud.kills}</span>
              </div>
            </div>
          </div>

          {/* Top-Right: 52px SHOP Circle anchored at corner + Compact Utility Buttons */}
          <div className="flex flex-col sm:flex-row-reverse items-end sm:items-start gap-1.5 pointer-events-none shrink-0">
            {/* SHOP Button: 52px circle at top-right corner */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="shop-btn"
              data-pressed={pressedBtn === 'shop' ? 'true' : 'false'}
              {...tapButtonHandlers(onToggleShop, 'shop')}
              aria-label="Open Item Shop"
              title="Item Shop [B]"
              className={`pointer-events-auto touch-none select-none w-[52px] h-[52px] rounded-full flex flex-col items-center justify-center gap-0.5 border-2 font-bold cursor-pointer transition-transform shrink-0 ${
                hud.shopOpen || pressedBtn === 'shop'
                  ? 'bg-amber-400 text-slate-950 border-amber-100 scale-95 shadow-[0_0_20px_rgba(251,191,36,0.6)]'
                  : 'bg-slate-950/85 text-amber-300 border-amber-400 shadow-[0_6px_18px_rgba(2,6,23,0.6)] hover:bg-slate-900'
              }`}
            >
              <ShoppingBag className="w-4 h-4 leading-none" strokeWidth={2.4} />
              <span className="text-[9px] font-display leading-none tracking-wide">SHOP</span>
            </button>

            <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-none">
              <button
                type="button"
                tabIndex={-1}
                data-testid="mute-btn"
                {...tapButtonHandlers(onToggleMute, 'mute')}
                aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
                title="Mute [M]"
                className={`voxel-btn hud-panel pointer-events-auto touch-none select-none w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-slate-200 hover:text-white cursor-pointer ${
                  pressedBtn === 'mute' ? 'scale-90 brightness-125 border-white/60' : ''
                }`}
              >
                {hud.muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>
              {onToggleFullscreen && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="fullscreen-btn"
                  {...tapButtonHandlers(onToggleFullscreen, 'fullscreen')}
                  aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className={`voxel-btn hud-panel pointer-events-auto touch-none select-none w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-sky-200 hover:text-white cursor-pointer ${
                    pressedBtn === 'fullscreen' ? 'scale-90 brightness-125 border-sky-300' : ''
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                data-testid="pause-btn"
                {...tapButtonHandlers(onTogglePause, 'pause')}
                aria-label="Pause Game"
                title="Pause [P]"
                className={`voxel-btn hud-panel pointer-events-auto touch-none select-none w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-slate-200 hover:text-white cursor-pointer ${
                  pressedBtn === 'pause' ? 'scale-90 brightness-125 border-white/60' : ''
                }`}
              >
                <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking portrait-to-landscape rotate hint */}
      {!hideRotateHint && hud.phase === 'playing' && (
        <div className="landscape-only-hint fixed top-[120px] left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-2 hud-panel rounded-full px-3 py-1.5 whitespace-nowrap">
          <RotateCw className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="text-[11px] font-bold text-white">Rotate for horizontal play</span>
          <button
            type="button"
            {...tapButtonHandlers(requestLandscape)}
            className="voxel-btn pointer-events-auto touch-none select-none px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold cursor-pointer"
          >
            Rotate
          </button>
          <button
            type="button"
            {...tapButtonHandlers(() => setHideRotateHint(true))}
            aria-label="Dismiss rotate tip"
            className="pointer-events-auto touch-none select-none p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <X class
