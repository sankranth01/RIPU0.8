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
      e.currentTarget.blur();
      if (visualId) setPressedBtn(visualId);
      action();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
    },
    onPointerLeave: () => {
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (e.detail === 0) {
        action();
      }
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  });

  const holdKeyHandlers = (code: string, visualId?: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore synthetic/released pointer capture errors
      }
      if (visualId) setPressedBtn(visualId);
      onVirtualKey(code, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release errors
      }
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
      onVirtualKey(code, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore release errors
      }
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
      onVirtualKey(code, false);
    },
    onLostPointerCapture: () => {
      if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
      onVirtualKey(code, false);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.buttons === 0) {
        if (visualId) setPressedBtn((curr) => (curr === visualId ? null : curr));
        onVirtualKey(code, false);
      }
    },
    onTouchStart: (e: React.TouchEvent<HTMLButtonElement>) => {
      e.stopPropagation();
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
    },
    onContextMenu: (e: React.MouseEvent<HTMLButtonElement>) => e.preventDefault(),
  });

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
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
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
        <div className="landscape-only-hint fixed top-[120px] left-1/2 -translate-x-1/2 z-30 pointer-events-none items-center gap-2 hud-panel rounded-full px-3 py-1.5 whitespace-nowrap">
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
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Center Kill / Bed-Destroyed Banner */}
      {hud.phase === 'playing' && hud.banner && (
        <div
          key={hud.banner.id}
          className="fixed top-20 left-1/2 z-10 pointer-events-none animate-banner-slide px-5 py-2 rounded-xl text-center hud-panel whitespace-nowrap"
          style={{ borderColor: hud.banner.color }}
        >
          <span
            className={`${hud.banner.isBed ? 'font-display text-lg' : 'text-sm'} font-bold tracking-wide hud-text-shadow`}
            style={{ color: hud.banner.color }}
          >
            {hud.banner.text}
          </span>
        </div>
      )}

      {/* Center Crosshair + Hit Marker + Target Progress */}
      {hud.phase === 'playing' && !hud.shopOpen && hud.alive && (() => {
        const tKind = hud.target?.kind;
        const retColor =
          tKind === 'enemy' || (tKind === 'bed' && hud.target?.label !== 'Your Bed')
            ? '#ef4444'
            : tKind === 'block' || tKind === 'shop' || tKind === 'upgrade'
              ? '#facc15'
              : '#ffffff';
        const gap = tKind === 'enemy' ? 2 : 0;
        return (
          <div
            data-crosshair-target={tKind ?? 'none'}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none flex flex-col items-center"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
              <rect x="13" y={4 - gap} width="2.2" height="6.5" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <rect x="13" y={17.5 + gap} width="2.2" height="6.5" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <rect x={4 - gap} y="13" width="6.5" height="2.2" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <rect x={17.5 + gap} y="13" width="6.5" height="2.2" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <circle cx="14.1" cy="14.1" r="1.15" fill={retColor} />
              {hud.hitMarker && (
                <g stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round">
                  <line x1="6" y1="6" x2="10.5" y2="10.5" />
                  <line x1="22" y1="6" x2="17.5" y2="10.5" />
                  <line x1="6" y1="22" x2="10.5" y2="17.5" />
                  <line x1="22" y1="22" x2="17.5" y2="17.5" />
                </g>
              )}
            </svg>
            {hud.target && (
              <div className="mt-2 flex flex-col items-center gap-1">
                <span className="text-xs font-bold hud-text-shadow capitalize" style={{ color: hud.target.color }}>
                  {hud.target.label}
                </span>
                {hud.target.progress > 0 && (
                  <div className="w-24 h-1.5 rounded-full bg-slate-950/80 border border-white/25 overflow-hidden">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${Math.round(hud.target.progress * 100)}%`,
                        backgroundColor: hud.target.color,
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Respawn countdown overlay */}
      {hud.phase === 'playing' && !hud.alive && hud.respawnTimer > 0 && (
        <div className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center bg-slate-950/45">
          <div className="hud-panel rounded-2xl px-8 py-6 text-center">
            <div className="font-display text-3xl font-bold text-rose-400">You Died</div>
            <div className="font-mono-num text-lg text-white mt-2">
              Respawning in {Math.ceil(hud.respawnTimer)}s
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Center: 8-Slot Hotbar (clears joystick & action cluster in both portrait & landscape) */}
      {hud.phase === 'playing' && !hud.shopOpen && (
        <div
          data-testid="hotbar-container"
          className="fixed bottom-2.5 [@media(max-height:520px)]:bottom-2 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center gap-1"
        >
          <div className="hud-panel rounded-2xl p-1.5 [@media(max-height:520px)]:p-1 [@media(max-width:480px)]:p-1 flex items-center gap-1 pointer-events-none">
            {hotbarSlots.map((slot) => (
              <button
                key={slot.slot}
                type="button"
                tabIndex={-1}
                {...tapButtonHandlers(() => onSelectSlot(slot.slot), `slot-${slot.slot}`)}
                aria-label={`Slot ${slot.slot}: ${slot.label}`}
                className={`relative pointer-events-auto touch-none select-none w-10 h-10 sm:w-11 sm:h-11 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 [@media(max-width:480px)]:w-9 [@media(max-width:480px)]:h-9 rounded-xl [@media(max-height:520px)]:rounded-lg [@media(max-width:480px)]:rounded-lg flex flex-col items-center justify-center border-2 transition-colors cursor-pointer ${
                  slot.active
                    ? 'bg-amber-400/25 border-amber-300'
                    : 'bg-black/30 border-white/10 hover:border-white/25'
                } ${pressedBtn === `slot-${slot.slot}` ? 'scale-90 brightness-125' : ''} ${slot.dimmed ? 'opacity-45' : ''}`}
              >
                <span className="absolute top-0.5 left-1 text-[8px] font-mono-num text-white/75 leading-none">
                  {slot.slot}
                </span>
                <ItemIcon name={slot.icon} teamHex={TEAM_CONFIGS[PLAYER_TEAM].hex} className="w-5 h-5" />
                {slot.count !== null && slot.count > 0 && (
                  <span className="absolute bottom-0.5 right-1 font-mono-num text-[9px] font-bold text-white hud-text-shadow leading-none">
                    {slot.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mobile Touch Controls: Bottom-Left Virtual Joystick + Bottom-Right Ergonomic Action Cluster */}
      {hud.phase === 'playing' && !hud.shopOpen && (
        <div
          data-testid="touch-controls"
          className="touch-controls-layer fixed bottom-3 [@media(max-height:520px)]:bottom-2 [@media(max-width:640px)]:bottom-[68px] inset-x-3 [@media(max-height:520px)]:inset-x-3 z-20 items-end justify-between pointer-events-none"
        >
          {/* Bottom-Left: 130px Virtual Joystick (56px knob, gold border) */}
          <div className="pointer-events-none pb-1">
            <VirtualJoystick onVirtualKey={onVirtualKey} />
          </div>

          {/* Bottom-Right: Ergonomic Action Cluster (160x220px, zero overlaps) */}
          <div
            data-testid="action-cluster"
            className="relative w-[160px] h-[220px] shrink-0 pointer-events-none"
          >
            {/* CAM (56px circle) — top-right of the cluster */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="cam-btn"
              data-pressed={pressedBtn === 'cam' ? 'true' : 'false'}
              aria-label="Toggle Camera Lock"
              aria-pressed={hud.pointerLocked}
              {...tapButtonHandlers(() => onTogglePointerLock?.(), 'cam')}
              className={`absolute right-[12px] bottom-[164px] w-[56px] h-[56px] rounded-full pointer-events-auto touch-none select-none flex flex-col items-center justify-center gap-0.5 border-2 cursor-pointer transition-transform ${
                hud.pointerLocked || pressedBtn === 'cam'
                  ? 'bg-sky-400 text-slate-950 border-sky-100 scale-92 shadow-[0_0_18px_rgba(56,189,248,0.65)]'
                  : 'bg-slate-950/75 text-sky-200 border-sky-400/75 shadow-[0_6px_16px_rgba(2,6,23,0.55)]'
              }`}
            >
              <Camera className="w-4 h-4 leading-none" strokeWidth={2.4} />
              <span className="text-[9px] font-display font-bold leading-none tracking-wide">CAM</span>
            </button>

            {/* CROUCH toggle (60px circle) — above Jump, highlighted when active */}
            {onToggleCrouch && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="crouch-toggle-btn"
                data-pressed={pressedBtn === 'crouch' ? 'true' : 'false'}
                aria-label="Toggle Crouch"
                aria-pressed={hud.sneaking}
                {...tapButtonHandlers(onToggleCrouch, 'crouch')}
                className={`absolute right-[10px] bottom-[92px] w-[60px] h-[60px] rounded-full pointer-events-auto touch-none select-none flex flex-col items-center justify-center gap-0.5 border-2 cursor-pointer transition-transform ${
                  hud.sneaking
                    ? 'bg-amber-400 text-slate-950 border-amber-100 ring-2 ring-amber-300/70 shadow-[0_0_20px_rgba(251,191,36,0.6)]'
                    : 'bg-slate-950/75 text-slate-100 border-white/40 shadow-[0_6px_16px_rgba(2,6,23,0.55)]'
                } ${pressedBtn === 'crouch' ? 'scale-92 brightness-110' : ''}`}
              >
                <ChevronDown className="w-4 h-4 leading-none" strokeWidth={3} />
                <span className="text-[9px] font-display font-bold leading-none tracking-wide">
                  {hud.sneaking ? 'ON' : 'CROUCH'}
                </span>
              </button>
            )}

            {/* PLACE BLOCK (68px circle) — above/left, showing remaining block count */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="place-block-btn"
              data-pressed={pressedBtn === 'place' ? 'true' : 'false'}
              aria-label={`Place Block (${totalBlocks} left)`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                try {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                } catch {
                  // ignore synthetic/released pointer capture errors
                }
                setPressedBtn('place');
                if (onPlaceHold) onPlaceHold(true);
                else onSecondary();
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                try {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // ignore release errors
                }
                setPressedBtn((curr) => (curr === 'place' ? null : curr));
                onPlaceHold?.(false);
              }}
              onPointerCancel={(e) => {
                e.stopPropagation();
                try {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // ignore release errors
                }
                setPressedBtn((curr) => (curr === 'place' ? null : curr));
                onPlaceHold?.(false);
              }}
              onLostPointerCapture={() => {
                setPressedBtn((curr) => (curr === 'place' ? null : curr));
                onPlaceHold?.(false);
              }}
              onPointerLeave={(e) => {
                if (e.buttons === 0) {
                  setPressedBtn((curr) => (curr === 'place' ? null : curr));
                  onPlaceHold?.(false);
                }
              }}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (e.detail === 0) onSecondary();
              }}
              onContextMenu={(e) => e.preventDefault()}
              className={`absolute right-[88px] bottom-[86px] w-[68px] h-[68px] rounded-full pointer-events-auto touch-none select-none flex flex-col items-center justify-center gap-0.5 border-2 cursor-pointer transition-transform ${
                pressedBtn === 'place'
                  ? 'bg-blue-400 text-slate-950 border-blue-100 scale-92 shadow-[0_0_20px_rgba(96,165,250,0.75)]'
                  : totalBlocks > 0
                    ? 'bg-blue-600/85 text-white border-sky-200/85 shadow-[0_6px_18px_rgba(2,6,23,0.6)]'
                    : 'bg-slate-900/70 text-slate-300 border-white/25 opacity-65'
              }`}
            >
              <Box className="w-5 h-5 leading-none" strokeWidth={2.4} />
              <span className="text-[9px] font-display font-bold leading-none tracking-wide">PLACE</span>
              <span
                data-testid="place-block-count"
                className="absolute -top-1 -right-1 min-w-[22px] h-[22px] px-1 rounded-full bg-slate-950 border border-amber-300 font-mono-num text-[10px] font-bold text-amber-200 flex items-center justify-center leading-none pointer-events-none"
              >
                {totalBlocks}
              </span>
            </button>

            {/* ATTACK (68px circle) — left of Jump */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="attack-btn"
              data-pressed={pressedBtn === 'attack' ? 'true' : 'false'}
              aria-label="Attack"
              {...tapButtonHandlers(onPrimary, 'attack')}
              className={`absolute right-[92px] bottom-[6px] w-[68px] h-[68px] rounded-full pointer-events-auto touch-none select-none flex flex-col items-center justify-center gap-0.5 border-2 cursor-pointer transition-transform ${
                pressedBtn === 'attack'
                  ? 'bg-rose-400 text-slate-950 border-rose-100 scale-92 shadow-[0_0_22px_rgba(251,113,133,0.75)]'
                  : 'bg-rose-600/85 text-white border-rose-200/85 shadow-[0_6px_18px_rgba(2,6,23,0.6)]'
              }`}
            >
              <Swords className="w-5 h-5 leading-none" strokeWidth={2.4} />
              <span className="text-[10px] font-display font-bold leading-none tracking-wide">HIT</span>
            </button>

            {/* JUMP (80px circle) — large bottom-right corner anchor */}
            <button
              type="button"
              tabIndex={-1}
              data-testid="jump-btn"
              data-pressed={pressedBtn === 'jump' ? 'true' : 'false'}
              aria-label="Jump"
              {...holdKeyHandlers('Space', 'jump')}
              className={`absolute right-0 bottom-0 w-[80px] h-[80px] rounded-full pointer-events-auto touch-none select-none flex flex-col items-center justify-center gap-0.5 border-[3px] cursor-pointer transition-transform ${
                pressedBtn === 'jump'
                  ? 'bg-amber-300 text-slate-950 border-white scale-92 shadow-[0_0_26px_rgba(251,191,36,0.8)]'
                  : 'bg-amber-400/90 text-slate-950 border-amber-100 shadow-[0_8px_22px_rgba(2,6,23,0.65)]'
              }`}
            >
              <ArrowUp className="w-7 h-7 leading-none" strokeWidth={3} />
              <span className="text-[11px] font-display font-bold leading-none tracking-wide">JUMP</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab Scoreboard (2-column compact layout fits all 16 players in 4v4v4v4) */}
      {hud.phase === 'playing' && hud.scoreboardOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/35">
          <div className="hud-panel w-full max-w-2xl rounded-2xl p-5 text-white">
            <div className="font-display text-lg font-bold text-amber-300 mb-3">
              Match Scoreboard ({hud.botSummary.length} Players)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[65vh] overflow-y-auto">
              {hud.botSummary.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/5 text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: TEAM_CONFIGS[row.team].hex }}
                    />
                    <span className={`truncate ${row.isPlayer ? 'font-bold text-amber-200' : 'text-slate-100'}`}>
                      {row.name}
                    </span>
                  </div>
                  <div className="font-mono-num text-xs text-slate-300 flex items-center gap-2.5 shrink-0">
                    <span>{row.kills} KO</span>
                    <span>{row.bedsBroken} B</span>
                    <span className={row.alive ? 'text-emerald-300' : 'text-rose-400'}>
                      {row.alive ? 'Alive' : 'Out'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Item Shop & Team Upgrades Modal */}
      {hud.phase === 'playing' && hud.shopOpen && (
        <ShopModal
          inventory={hud.inventory}
          upgrades={myTeamState.upgrades}
          onBuyItem={onBuyItem}
          onBuyUpgrade={onBuyUpgrade}
          onClose={onToggleShop}
        />
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
          <div className="hud-panel rounded-2xl p-7 w-full max-w-sm text-center text-white">
            <h2 className="font-display text-3xl font-bold text-amber-300">Paused</h2>
            <p className="text-sm text-slate-300 mt-1 font-mono-num">
              Time {formatMatchTime(hud.matchTimeSec)} · Kills {hud.kills} · Beds {hud.bedsBroken}
            </p>
            <div className="flex flex-col gap-2.5 mt-6">
              <button
                type="button"
                onClick={onTogglePause}
                className="voxel-btn w-full py-3 rounded-xl font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 cursor-pointer"
              >
                Resume Match
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="voxel-btn w-full py-2.5 rounded-xl font-semibold text-white bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                Restart Match
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="voxel-btn w-full py-2.5 rounded-xl font-semibold text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory / Defeat Modal */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60 pointer-events-auto">
          <div className="hud-panel rounded-2xl p-8 w-full max-w-md text-center text-white">
            <h2
              className={`font-display text-4xl font-bold ${
                hud.victory ? 'text-amber-300' : 'text-rose-400'
              }`}
            >
              {hud.victory ? 'Victory!' : 'Defeated'}
            </h2>
            <p className="text-sm text-slate-300 mt-1.5">
              {hud.victory
                ? 'All rival beds and teams have been eliminated.'
                : hud.eliminatedReason || 'Your bed was destroyed and your team fell.'}
            </p>

            <div className="grid grid-cols-3 gap-2.5 my-6">
              <div className="rounded-xl bg-black/30 p-3">
                <div className="font-mono-num text-2xl font-bold text-white">{hud.kills}</div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 mt-0.5">Kills</div>
              </div>
              <div className="rounded-xl bg-black/30 p-3">
                <div className="font-mono-num text-2xl font-bold text-amber-300">{hud.bedsBroken}</div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 mt-0.5">Beds</div>
              </div>
              <div className="rounded-xl bg-black/30 p-3">
                <div className="font-mono-num text-2xl font-bold text-sky-300">
                  {formatMatchTime(hud.matchTimeSec)}
                </div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400 mt-0.5">Time</div>
              </div>
            </div>

            <div className="text-xs font-mono-num text-slate-400 mb-5">
              Final Kills {hud.finalKills} · Damage Taken {hud.damageTaken} · Total Wins {hud.bestWins}
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onRestart}
                className="voxel-btn font-display w-full py-3.5 rounded-xl text-xl font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="voxel-btn w-full py-2.5 rounded-xl font-semibold text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
