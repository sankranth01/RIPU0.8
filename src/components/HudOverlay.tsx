import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Crosshair, Maximize2, Minimize2, Pause, RotateCw, ShoppingBag, Volume2, VolumeX, X } from 'lucide-react';
import { formatMatchTime, totalBlocksInInventory } from '../game/rules';
import { GameHudSnapshot, PLAYER_TEAM, TEAM_CONFIGS, UpgradeId } from '../game/types';
import { BedStatusIcon, ItemIcon, ResourceIcon } from './GameIcons';
import { ShopModal } from './ShopModal';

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
}) => {
  const [hideRotateHint, setHideRotateHint] = useState(false);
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

  const holdKeyHandlers = (code: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore synthetic/released pointer capture errors
      }
      onVirtualKey(code, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onVirtualKey(code, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onVirtualKey(code, false);
    },
    onPointerLeave: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.buttons === 0) onVirtualKey(code, false);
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
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, transparent 48%, rgba(239, 68, 68, ${hud.damageFlash * 0.65}) 100%)`,
          }}
        />
      )}

      {/* Critical low HP subtle edge warning */}
      {hud.alive && hud.hp <= 6 && hud.phase === 'playing' && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: 'radial-gradient(circle at center, transparent 58%, rgba(220, 38, 38, 0.32) 100%)',
          }}
        />
      )}

      {/* Top HUD Bar: side-by-side on desktop & landscape, cleanly wrapped on narrow portrait */}
      {hud.phase === 'playing' && (
        <div className="fixed top-3 [@media(max-height:520px)]:top-2 inset-x-3 [@media(max-height:520px)]:inset-x-2.5 flex items-start justify-between gap-2 [@media(max-width:640px)]:flex-wrap">
          {/* Top-Left: Authentic 4-Team Bed Status Strip + Match Clock */}
          <div className="flex flex-col gap-1.5 [@media(max-width:640px)]:gap-1">
            <div className="hud-panel rounded-xl px-3 [@media(max-height:520px)]:px-2.5 [@media(max-width:480px)]:px-2 py-2 [@media(max-height:520px)]:py-1.5 [@media(max-width:480px)]:py-1.5 flex items-center gap-3 [@media(max-height:520px)]:gap-2 [@media(max-width:480px)]:gap-1.5">
              {hud.teams.map((t) => {
                const cfg = TEAM_CONFIGS[t.id];
                return (
                  <div
                    key={t.id}
                    className={`flex items-center gap-1.5 [@media(max-height:520px)]:gap-1 [@media(max-width:480px)]:gap-0.5 ${t.eliminated ? 'opacity-40' : ''}`}
                    title={`${cfg.name} Team`}
                  >
                    <span
                      className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4 rounded font-display text-xs [@media(max-height:520px)]:text-[10px] [@media(max-width:480px)]:text-[10px] font-bold flex items-center justify-center text-slate-950"
                      style={{ backgroundColor: cfg.hex }}
                    >
                      {cfg.short}
                    </span>
                    <BedStatusIcon alive={t.bedAlive} color={cfg.hex} className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
                    <span className="font-mono-num text-xs [@media(max-height:520px)]:text-[11px] [@media(max-width:480px)]:text-[10px] font-bold text-slate-200">{t.aliveCount}</span>
                  </div>
                );
              })}
              <div className="h-4 w-px bg-white/15 mx-0.5" />
              <span className="font-mono-num text-xs [@media(max-height:520px)]:text-[11px] [@media(max-width:480px)]:text-[10px] font-bold text-amber-200">
                {formatMatchTime(hud.matchTimeSec)}
              </span>
            </div>

            <div className="flex items-center gap-3 px-2 text-xs [@media(max-height:520px)]:text-[11px] [@media(max-width:480px)]:text-[10px] font-mono-num font-bold text-white hud-text-shadow">
              <span>Kills {hud.kills}</span>
              <span className="text-white/50">·</span>
              <span>Beds {hud.bedsBroken}</span>
              <span className="text-white/50">·</span>
              <span className="text-sky-200">{inventory.armor.toUpperCase()}</span>
            </div>
          </div>

          {/* Top-Right: Resource Counters + Utility Buttons */}
          <div className="flex items-center gap-2 [@media(max-height:520px)]:gap-1.5 [@media(max-width:480px)]:w-full [@media(max-width:480px)]:justify-between">
            <div className="hud-panel rounded-xl px-3 [@media(max-height:520px)]:px-2.5 [@media(max-width:480px)]:px-2.5 py-2 [@media(max-height:520px)]:py-1.5 [@media(max-width:480px)]:py-1.5 flex items-center gap-3 [@media(max-height:520px)]:gap-2 [@media(max-width:480px)]:gap-2 font-mono-num text-sm [@media(max-height:520px)]:text-xs [@media(max-width:480px)]:text-xs font-bold">
              <span className="flex items-center gap-1 text-slate-100" data-testid="res-iron">
                <ResourceIcon type="iron" className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5" />
                {inventory.iron}
              </span>
              <span className="flex items-center gap-1 text-amber-300" data-testid="res-gold">
                <ResourceIcon type="gold" className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5" />
                {inventory.gold}
              </span>
              <span className="flex items-center gap-1 text-sky-300" data-testid="res-diamond">
                <ResourceIcon type="diamond" className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5" />
                {inventory.diamond}
              </span>
              <span className="flex items-center gap-1 text-emerald-300" data-testid="res-emerald">
                <ResourceIcon type="emerald" className="w-4 h-4 [@media(max-height:520px)]:w-3.5 [@media(max-height:520px)]:h-3.5" />
                {inventory.emerald}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              {onTogglePointerLock && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="lock-aim-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePointerLock();
                  }}
                  aria-label={hud.pointerLocked ? 'Unlock Aim' : 'Lock Aim'}
                  title={hud.pointerLocked ? 'Aim Locked (Esc to release)' : 'Lock Mouse Aim (or double-click canvas)'}
                  className={`voxel-btn desktop-only-btn [@media(max-width:640px)]:hidden hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-xl items-center justify-center cursor-pointer ${
                    hud.pointerLocked
                      ? 'text-slate-950 bg-amber-400 border-amber-200'
                      : 'text-sky-200 hover:text-white'
                  }`}
                >
                  <Crosshair className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4" />
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleShop();
                }}
                aria-label="Open Item Shop"
                title="Item Shop [B]"
                className="voxel-btn hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 [@media(max-width:480px)]:w-9 [@media(max-width:480px)]:h-9 rounded-xl flex items-center justify-center text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                <ShoppingBag className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
                title="Mute [M]"
                className="voxel-btn hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 [@media(max-width:480px)]:w-9 [@media(max-width:480px)]:h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                {hud.muted ? (
                  <VolumeX className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
                ) : (
                  <Volume2 className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
                )}
              </button>
              {onToggleFullscreen && (
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="fullscreen-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleFullscreen();
                  }}
                  aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="voxel-btn hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 [@media(max-width:480px)]:w-9 [@media(max-width:480px)]:h-9 rounded-xl flex items-center justify-center text-sky-200 hover:text-white cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
                  ) : (
                    <Maximize2 className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
                  )}
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                aria-label="Pause Game"
                title="Pause [P]"
                className="voxel-btn hud-panel w-10 h-10 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 [@media(max-width:480px)]:w-9 [@media(max-width:480px)]:h-9 rounded-xl flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <Pause className="w-5 h-5 [@media(max-height:520px)]:w-4 [@media(max-height:520px)]:h-4 [@media(max-width:480px)]:w-4 [@media(max-width:480px)]:h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Non-blocking portrait-to-landscape rotate hint */}
      {!hideRotateHint && hud.phase === 'playing' && (
        <div className="landscape-only-hint fixed top-28 left-1/2 -translate-x-1/2 z-30 pointer-events-auto items-center gap-2 hud-panel rounded-full px-3.5 py-1.5 whitespace-nowrap">
          <RotateCw className="w-4 h-4 text-amber-300 shrink-0" />
          <span className="text-xs font-bold text-white">Rotate phone for horizontal play</span>
          <button
            type="button"
            onClick={requestLandscape}
            className="voxel-btn px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold cursor-pointer"
          >
            Rotate
          </button>
          <button
            type="button"
            onClick={() => setHideRotateHint(true)}
            aria-label="Dismiss rotate tip"
            className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Center Kill / Bed-Destroyed Banner */}
      {hud.phase === 'playing' && hud.banner && (
        <div
          key={hud.banner.id}
          className="fixed top-20 left-1/2 animate-banner-slide px-5 py-2 rounded-xl text-center hud-panel whitespace-nowrap"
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
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
          >
            <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
              {/* Outer crisp reticle lines */}
              <rect x="13" y={4 - gap} width="2.2" height="6.5" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <rect x="13" y={17.5 + gap} width="2.2" height="6.5" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <rect x={4 - gap} y="13" width="6.5" height="2.2" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <rect x={17.5 + gap} y="13" width="6.5" height="2.2" rx="0.6" fill={retColor} stroke="rgba(15,23,42,0.85)" strokeWidth="0.9" />
              <circle cx="14.1" cy="14.1" r="1.15" fill={retColor} />
              {/* Diagonal hit marker X flash */}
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
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950/45">
          <div className="hud-panel rounded-2xl px-8 py-6 text-center">
            <div className="font-display text-3xl font-bold text-rose-400">You Died</div>
            <div className="font-mono-num text-lg text-white mt-2">
              Respawning in {Math.ceil(hud.respawnTimer)}s
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Center: Health Bar + 8-Slot Hotbar */}
      {hud.phase === 'playing' && !hud.shopOpen && (
        <div className="fixed bottom-3 [@media(max-height:520px)]:bottom-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 [@media(max-height:520px)]:gap-1 pointer-events-auto">
          {/* HP Bar + Absorption + Context hint */}
          <div className="flex items-center gap-3 w-full max-w-[460px] [@media(max-height:520px)]:max-w-[330px] px-1">
            <div className="flex-1 h-4 [@media(max-height:520px)]:h-3.5 rounded-lg bg-slate-950/85 border-2 border-white/20 overflow-hidden relative shadow-md">
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${hpPct}%`,
                  background: hud.hp <= 6 ? '#ef4444' : '#22c55e',
                }}
              />
              {absPct > 0 && (
                <div
                  className="h-full absolute top-0 left-0 bg-amber-300/70"
                  style={{ width: `${Math.min(100, absPct)}%` }}
                />
              )}
              <span className="absolute inset-0 flex items-center justify-center font-mono-num text-[11px] [@media(max-height:520px)]:text-[10px] font-bold text-white hud-text-shadow">
                {Math.ceil(hud.hp)} / {hud.maxHp} HP
                {hud.absorptionHp > 0 ? ` (+${Math.ceil(hud.absorptionHp)})` : ''}
              </span>
            </div>
            <div className="text-[11px] [@media(max-height:520px)]:hidden [@media(max-width:640px)]:hidden font-mono-num font-bold text-white/90 hud-text-shadow whitespace-nowrap">
              {hud.nearNpc === 'shop'
                ? '[E/B] Shop'
                : hud.nearNpc === 'upgrade'
                  ? '[F] Upgrades'
                  : hud.sneaking
                    ? 'SNEAK'
                    : hud.pointerLocked
                      ? 'Aim Locked · [Esc]'
                      : '[B] Shop · [Q/J/L] Turn'}
            </div>
          </div>

          {/* 8-Slot Blockman GO Hotbar */}
          <div className="hud-panel rounded-2xl p-1.5 [@media(max-height:520px)]:p-1 [@media(max-width:480px)]:p-1 flex items-center gap-1">
            {hotbarSlots.map((slot) => (
              <button
                key={slot.slot}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSlot(slot.slot);
                }}
                aria-label={`Slot ${slot.slot}: ${slot.label}`}
                className={`relative w-11 h-11 sm:w-12 sm:h-12 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 [@media(max-width:480px)]:w-9 [@media(max-width:480px)]:h-9 rounded-xl [@media(max-height:520px)]:rounded-lg [@media(max-width:480px)]:rounded-lg flex flex-col items-center justify-center border-2 transition-colors cursor-pointer ${
                  slot.active
                    ? 'bg-amber-400/25 border-amber-300'
                    : 'bg-black/30 border-white/10 hover:border-white/25'
                } ${slot.dimmed ? 'opacity-45' : ''}`}
              >
                <span className="absolute top-0.5 left-1 text-[9px] font-mono-num text-white/75 leading-none">
                  {slot.slot}
                </span>
                <ItemIcon name={slot.icon} teamHex={TEAM_CONFIGS[PLAYER_TEAM].hex} className="w-6 h-6 [@media(max-height:520px)]:w-5 [@media(max-height:520px)]:h-5 [@media(max-width:480px)]:w-5 [@media(max-width:480px)]:h-5" />
                {slot.count !== null && slot.count > 0 && (
                  <span className="absolute bottom-0.5 right-1 font-mono-num text-[10px] font-bold text-white hud-text-shadow leading-none">
                    {slot.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Touch & Compact Horizontal Controls (auto-shown on touch, narrow, or short landscape screens) */}
      {hud.phase === 'playing' && !hud.shopOpen && (
        <div
          data-testid="touch-controls"
          className="touch-controls-layer fixed bottom-3 [@media(max-width:640px)]:bottom-28 inset-x-3 items-end justify-between pointer-events-none"
        >
          {/* Left: D-Pad Movement */}
          <div className="grid grid-cols-3 gap-1 pointer-events-auto touch-none">
            <div />
            <button
              type="button"
              aria-label="Move Forward"
              {...holdKeyHandlers('KeyW')}
              className="w-11 h-11 [@media(max-height:520px)]:w-10 [@media(max-height:520px)]:h-10 rounded-lg bg-slate-900/75 active:bg-slate-700/90 border border-white/25 text-white text-xs font-bold touch-none"
            >
              W
            </button>
            <div />
            <button
              type="button"
              aria-label="Strafe Left"
              {...holdKeyHandlers('KeyA')}
              className="w-11 h-11 [@media(max-height:520px)]:w-10 [@media(max-height:520px)]:h-10 rounded-lg bg-slate-900/75 active:bg-slate-700/90 border border-white/25 text-white text-xs font-bold touch-none"
            >
              A
            </button>
            <button
              type="button"
              aria-label="Move Back"
              {...holdKeyHandlers('KeyS')}
              className="w-11 h-11 [@media(max-height:520px)]:w-10 [@media(max-height:520px)]:h-10 rounded-lg bg-slate-900/75 active:bg-slate-700/90 border border-white/25 text-white text-xs font-bold touch-none"
            >
              S
            </button>
            <button
              type="button"
              aria-label="Strafe Right"
              {...holdKeyHandlers('KeyD')}
              className="w-11 h-11 [@media(max-height:520px)]:w-10 [@media(max-height:520px)]:h-10 rounded-lg bg-slate-900/75 active:bg-slate-700/90 border border-white/25 text-white text-xs font-bold touch-none"
            >
              D
            </button>
          </div>

          {/* Right: Drag-to-aim tip + Turn Buttons + Action Buttons */}
          <div className="flex flex-col items-end gap-1.5 pointer-events-auto touch-none">
            <div className="text-[10px] font-bold tracking-wide text-white/90 px-2 py-0.5 rounded-full bg-slate-950/65 pointer-events-none">
              Drag screen to aim
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Turn Left"
                {...holdKeyHandlers('KeyJ')}
                className="w-10 h-10 rounded-lg bg-slate-900/75 active:bg-slate-700/90 border border-white/25 text-sky-200 flex items-center justify-center touch-none"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Turn Right"
                {...holdKeyHandlers('KeyL')}
                className="w-10 h-10 rounded-lg bg-slate-900/75 active:bg-slate-700/90 border border-white/25 text-sky-200 flex items-center justify-center touch-none"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onPrimary();
                }}
                onContextMenu={(e) => e.preventDefault()}
                className="px-3.5 py-2.5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 rounded-lg bg-rose-500/90 active:bg-rose-400 border border-white/25 text-white text-xs font-bold touch-none"
              >
                Hit
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  onSecondary();
                }}
                onContextMenu={(e) => e.preventDefault()}
                className="px-3.5 py-2.5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 rounded-lg bg-blue-500/90 active:bg-blue-400 border border-white/25 text-white text-xs font-bold touch-none"
              >
                Place
              </button>
              <button
                type="button"
                {...holdKeyHandlers('Space')}
                className="px-3.5 py-2.5 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-2 rounded-lg bg-amber-400/90 active:bg-amber-300 border border-white/25 text-slate-950 text-xs font-bold touch-none"
              >
                Jump
              </button>
            </div>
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
