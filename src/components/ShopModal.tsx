import React, { useState } from 'react';
import { X } from 'lucide-react';
import { canAffordShopItem } from '../game/rules';
import {
  Inventory,
  PLAYER_TEAM,
  SHOP_ITEMS,
  ShopCategory,
  TEAM_CONFIGS,
  TeamUpgrades,
  UPGRADE_DEFS,
  UpgradeId,
} from '../game/types';
import { ItemIcon, ResourceIcon } from './GameIcons';

interface ShopModalProps {
  inventory: Inventory;
  upgrades: TeamUpgrades;
  onBuyItem: (itemId: string) => { ok: boolean; reason?: string };
  onBuyUpgrade: (upgradeId: UpgradeId) => { ok: boolean; reason?: string };
  onClose: () => void;
}

const CATEGORIES: Array<{ id: ShopCategory; label: string }> = [
  { id: 'blocks', label: 'Blocks' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'armor', label: 'Armor' },
  { id: 'tools', label: 'Tools' },
  { id: 'utility', label: 'Utility' },
  { id: 'upgrades', label: 'Upgrades' },
];

export const ShopModal: React.FC<ShopModalProps> = ({
  inventory,
  upgrades,
  onBuyItem,
  onBuyUpgrade,
  onClose,
}) => {
  const [cat, setCat] = useState<ShopCategory>('blocks');
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null);

  const handleBuy = (id: string, name: string) => {
    const res = onBuyItem(id);
    if (res.ok) setFeedback({ text: `Bought ${name}`, ok: true });
    else setFeedback({ text: res.reason || 'Cannot buy', ok: false });
  };

  const handleUpgrade = (id: UpgradeId, name: string) => {
    const res = onBuyUpgrade(id);
    if (res.ok) setFeedback({ text: `Upgraded ${name}`, ok: true });
    else setFeedback({ text: res.reason || 'Cannot upgrade', ok: false });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/50 pointer-events-auto">
      <div className="hud-panel-warm w-full max-w-[760px] rounded-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-amber-200/15 bg-black/25">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-xl font-bold text-amber-300 tracking-wide">
              {cat === 'upgrades' ? 'Team Upgrades' : 'Item Shop'}
            </h2>
            <div className="flex items-center gap-3 text-sm font-mono-num">
              <span className="flex items-center gap-1 text-slate-200">
                <ResourceIcon type="iron" /> {inventory.iron}
              </span>
              <span className="flex items-center gap-1 text-amber-300">
                <ResourceIcon type="gold" /> {inventory.gold}
              </span>
              <span className="flex items-center gap-1 text-sky-300">
                <ResourceIcon type="diamond" /> {inventory.diamond}
              </span>
              <span className="flex items-center gap-1 text-emerald-300">
                <ResourceIcon type="emerald" /> {inventory.emerald}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Shop"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 bg-black/15 border-b border-white/10 overflow-x-auto">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCat(c.id);
                setFeedback(null);
              }}
              className={`voxel-btn px-3.5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                cat === c.id
                  ? c.id === 'upgrades'
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-amber-400 text-slate-950'
                  : 'bg-white/5 text-slate-200 hover:bg-white/12'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Items Grid */}
        <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[58vh] overflow-y-auto">
          {cat !== 'upgrades'
            ? SHOP_ITEMS.filter((i) => i.category === cat).map((item) => {
                const status = canAffordShopItem(inventory, item.id);
                const owned = !status.ok && status.reason === 'Already owned';
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!status.ok}
                    onClick={() => handleBuy(item.id, item.name)}
                    className={`voxel-btn flex flex-col items-start gap-2 p-3.5 rounded-xl text-left border-2 transition-colors ${
                      status.ok
                        ? 'bg-white/8 border-amber-200/25 hover:bg-white/15 hover:border-amber-300 cursor-pointer'
                        : owned
                          ? 'bg-emerald-950/35 border-emerald-500/35 opacity-80 cursor-default'
                          : 'bg-black/25 border-white/10 opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-lg bg-black/35 flex items-center justify-center">
                        <ItemIcon name={item.icon} teamHex={TEAM_CONFIGS[PLAYER_TEAM].hex} className="w-7 h-7" />
                      </div>
                      {item.amount > 1 && (
                        <span className="font-mono-num text-sm font-bold text-slate-200">×{item.amount}</span>
                      )}
                    </div>
                    <div className="w-full">
                      <div className="font-bold text-sm text-white truncate">{item.name}</div>
                      <div className="text-xs text-slate-300 mt-0.5">{item.role}</div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono-num font-bold mt-auto pt-1">
                      {owned ? (
                        <span className="text-emerald-300">Owned</span>
                      ) : (
                        <>
                          <ResourceIcon type={item.costType} className="w-4 h-4" />
                          <span className={status.ok ? 'text-white' : 'text-rose-300'}>
                            {item.cost} {item.costType}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            : UPGRADE_DEFS.map((u) => {
                const lvl = upgrades[u.id];
                const maxed = lvl >= u.maxLevel;
                const cost = maxed ? 0 : u.costs[lvl];
                const canBuy = !maxed && inventory.diamond >= cost;
                return (
                  <button
                    key={u.id}
                    type="button"
                    disabled={!canBuy}
                    onClick={() => handleUpgrade(u.id, u.name)}
                    className={`voxel-btn flex flex-col items-start gap-2 p-3.5 rounded-xl text-left border-2 ${
                      canBuy
                        ? 'bg-sky-950/35 border-sky-400/40 hover:bg-sky-900/45 hover:border-sky-300 cursor-pointer'
                        : maxed
                          ? 'bg-emerald-950/35 border-emerald-500/40 cursor-default'
                          : 'bg-black/25 border-white/10 opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-lg bg-black/35 flex items-center justify-center">
                        <ResourceIcon type="diamond" className="w-6 h-6" />
                      </div>
                      <span className="font-mono-num text-xs font-bold text-sky-200">
                        Lv {lvl}/{u.maxLevel}
                      </span>
                    </div>
                    <div>
                      <div className="font-bold text-sm text-white">{u.name}</div>
                      <div className="text-xs text-slate-300 mt-0.5">{u.role}</div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono-num font-bold mt-auto pt-1">
                      {maxed ? (
                        <span className="text-emerald-300">Maxed</span>
                      ) : (
                        <>
                          <ResourceIcon type="diamond" className="w-4 h-4" />
                          <span className={canBuy ? 'text-sky-200' : 'text-rose-300'}>{cost} diamond</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
        </div>

        {/* Footer feedback line */}
        <div className="flex items-center justify-between px-5 py-2.5 bg-black/25 border-t border-white/10 text-xs">
          <span className={feedback ? (feedback.ok ? 'text-emerald-300 font-semibold' : 'text-rose-300 font-semibold') : 'text-slate-400'}>
            {feedback ? feedback.text : 'Click an item to buy · Press B or Esc to return to battle'}
          </span>
          <span className="text-slate-400 font-mono-num">
            Armor: {inventory.armor.toUpperCase()} · Sword: {inventory.sword.toUpperCase()}
          </span>
        </div>
      </div>
    </div>
  );
};
