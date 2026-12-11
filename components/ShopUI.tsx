import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Coins, X, Search, ArrowUpDown, Sparkles, Lock, FlaskConical } from 'lucide-react';
import { Entity, Item, ItemCategory, ItemStats, HEROES } from '../game/types';
import { GameEngine } from '../game/engine';
import { ITEMS, itemById } from '../game/items';
import { ItemIcon } from './ItemIcon';

interface ShopUIProps {
  engine: GameEngine;
  player: Entity;
  onBuy: (itemId: string) => void;
  onSell: (itemIndex: number) => void;
  onClose: () => void;
}

const CATEGORIES: ('Recommended' | 'All' | ItemCategory)[] = [
  'Recommended', 'All', 'Attack', 'Defense', 'Magic', 'Mobility', 'Critical', 'Support', 'Hybrid',
];

type SortMode = 'price-asc' | 'price-desc' | 'name' | 'tier';
const TIER_ORDER: Record<string, number> = { basic: 0, intermediate: 1, advanced: 2, legendary: 3 };

const STAT_LABELS: Record<keyof ItemStats, string> = {
  damage: 'Attack Damage',
  health: 'Health',
  maxMana: 'Mana',
  moveSpeed: 'Move Speed',
  attackSpeed: 'Attack Speed',
  abilityPower: 'Ability Power',
  armor: 'Armor',
  magicResistance: 'Magic Resist',
  critChance: 'Crit Chance',
  critDamage: 'Crit Damage',
  healthRegen: 'Health Regen',
  manaRegen: 'Mana Regen',
  cooldownReduction: 'Cooldown Red.',
};

function formatStat(key: keyof ItemStats, value: number): string {
  if (key === 'attackSpeed' || key === 'critChance' || key === 'cooldownReduction') return `+${Math.round(value * 100)}%`;
  if (key === 'critDamage') return `+${Math.round(value * 100)}%`;
  if (key === 'moveSpeed') return `+${value.toFixed(1)}`;
  if (key === 'healthRegen' || key === 'manaRegen') return `+${value}/s`;
  return `+${value}`;
}

function heroClassOf(player: Entity): string {
  const hero = HEROES.find((h) => h.id === player.heroId);
  return String(hero?.class ?? '').toLowerCase();
}

const ItemCard: React.FC<{
  engine: GameEngine;
  player: Entity;
  item: Item;
  onBuy: (itemId: string) => void;
}> = ({ engine, player, item, onBuy }) => {
  const shop = engine.shopSystem;
  const check = shop.canBuy(player, item.id);
  const price = shop.priceFor(player, item);
  const owned = player.items.filter((i) => i.id === item.id).length;

  return (
    <button
      onClick={() => onBuy(item.id)}
      disabled={!check.ok}
      className={`relative group flex flex-col items-center gap-2 p-3 rounded-xl border transition-all text-left
        ${check.ok
          ? 'bg-slate-800/80 border-slate-700 hover:border-yellow-400 hover:bg-slate-700/80 hover:shadow-[0_0_20px_rgba(250,204,21,0.15)] active:scale-95'
          : 'bg-slate-900/60 border-slate-800 opacity-55 cursor-not-allowed'}
      `}
    >
      <div className={`w-14 h-14 rounded-lg flex items-center justify-center border p-2.5 transition-colors
        ${check.ok ? 'bg-slate-950 border-slate-700 text-amber-300 group-hover:border-yellow-400/50' : 'bg-slate-950 border-slate-800 text-slate-600'}`}>
        <ItemIcon icon={item.icon} className="w-8 h-8" />
      </div>
      <div className="text-center w-full">
        <div className="text-slate-200 font-bold text-xs leading-tight line-clamp-2 min-h-[2rem]">{item.name}</div>
        <div className={`text-xs font-mono font-bold ${check.ok ? 'text-yellow-400' : 'text-slate-500'}`}>
          {price > 0 ? `${price} G` : 'Owned parts'}
        </div>
        {item.buildsFrom && item.buildsFrom.length > 0 && (
          <div className="flex items-center justify-center gap-0.5 mt-1" title="Builds from">
            <FlaskConical className="w-3 h-3 text-violet-400" />
            {item.buildsFrom.map((cid) => {
              const has = player.items.some((i) => i.id === cid);
              const comp = itemById(cid);
              return (
                <div
                  key={cid}
                  className={`w-5 h-5 rounded border p-0.5 ${has ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-400' : 'bg-slate-950 border-slate-800 text-slate-600'}`}
                  title={`${comp?.name ?? cid} (${comp?.cost ?? '?'}g)${has ? ' — owned' : ' — missing'}`}
                >
                  <ItemIcon icon={comp?.icon ?? '?'} className="w-full h-full" />
                </div>
              );
            })}
          </div>
        )}
      </div>
      {owned > 0 && (
        <span className="absolute top-1.5 right-1.5 text-[9px] font-black bg-slate-950/80 border border-slate-700 rounded px-1 text-slate-300">
          x{owned}
        </span>
      )}
      {item.unique && (
        <span className="absolute top-1.5 left-1.5 text-[8px] font-black uppercase tracking-wide bg-violet-950/80 border border-violet-700/60 rounded px-1 text-violet-300">
          Unique
        </span>
      )}

      {/* Tooltip */}
      <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-56 bg-slate-950 border border-slate-700 p-3 rounded-xl shadow-2xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
        <div className="font-bold text-sm text-slate-100">{item.name}</div>
        <div className="text-[10px] uppercase tracking-widest text-violet-300/80 mb-1">{item.category} · {item.tier}</div>
        <div className="text-xs text-slate-400 mb-2">{item.description}</div>
        <div className="space-y-0.5 mb-2">
          {Object.entries(item.stats).map(([key, value]) => (
            <div key={key} className="text-[11px] text-emerald-400 flex justify-between">
              <span>{STAT_LABELS[key as keyof ItemStats] ?? key}</span>
              <span className="font-mono font-bold">{formatStat(key as keyof ItemStats, value as number)}</span>
            </div>
          ))}
        </div>
        {item.active && (
          <div className="text-[11px] text-sky-300 bg-sky-950/40 border border-sky-800/50 rounded p-1.5 mb-2">
            <span className="font-bold">Active — {item.active.name}:</span> {item.active.description}
            <span className="text-slate-400"> ({Math.round(item.active.cooldown / 1000)}s cd)</span>
          </div>
        )}
        {item.buildsFrom && item.buildsFrom.length > 0 && (
          <div className="text-[11px] mb-1">
            <span className="text-slate-500 uppercase text-[9px] font-bold">Builds from:</span>
            {item.buildsFrom.map((cid) => {
              const has = player.items.some((i) => i.id === cid);
              const comp = itemById(cid);
              return (
                <div key={cid} className={`flex justify-between ${has ? 'text-emerald-400' : 'text-red-400'}`}>
                  <span>{has ? '✓' : '✗'} {comp?.name ?? cid}</span>
                  <span className="font-mono">{comp?.cost ?? '?'}g</span>
                </div>
              );
            })}
            <div className="flex justify-between text-yellow-300 font-bold mt-0.5">
              <span>Combine cost</span>
              <span className="font-mono">{price}g</span>
            </div>
          </div>
        )}
        {!check.ok && check.reason && (
          <div className="text-[11px] text-red-400 font-bold mt-1 flex items-center gap-1">
            <Lock className="w-3 h-3" /> {check.reason}
          </div>
        )}
      </div>
    </button>
  );
};

export const ShopUI: React.FC<ShopUIProps> = ({ engine, player, onBuy, onSell, onClose }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Recommended');
  const [sort, setSort] = useState<SortMode>('tier');
  const heroClass = heroClassOf(player);
  const inZone = engine.shopSystem.isPlayerInShopZone(player);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = ITEMS.filter((item) => {
      if (category === 'Recommended') {
        if (!item.recommendedFor?.includes(heroClass)) return false;
      } else if (category !== 'All' && item.category !== category) {
        return false;
      }
      if (q && !`${item.name} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
    // Recommended: affordable & unowned first, then by price.
    if (category === 'Recommended') {
      list = [...list].sort((a, b) => {
        const ao = player.items.some((i) => i.id === a.id) ? 1 : 0;
        const bo = player.items.some((i) => i.id === b.id) ? 1 : 0;
        if (ao !== bo) return ao - bo;
        return engine.shopSystem.priceFor(player, a) - engine.shopSystem.priceFor(player, b);
      });
    } else {
      list = [...list].sort((a, b) => {
        switch (sort) {
          case 'price-asc': return a.cost - b.cost;
          case 'price-desc': return b.cost - a.cost;
          case 'name': return a.name.localeCompare(b.name);
          case 'tier': return TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || a.cost - b.cost;
        }
      });
    }
    return list;
  }, [query, category, sort, heroClass, player, engine]);

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm z-50 pointer-events-auto p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="bg-slate-900/95 border border-slate-700/80 rounded-2xl w-full max-w-5xl h-[85vh] max-h-[640px] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-300 to-violet-300 uppercase italic tracking-tight">
              Item Shop
            </h2>
            <div className="flex items-center gap-2 text-yellow-400 bg-yellow-400/10 px-4 py-1.5 rounded-full border border-yellow-400/20">
              <Coins className="w-4 h-4" />
              <span className="font-mono font-bold tabular-nums">{Math.floor(player.gold)} G</span>
            </div>
            {!inZone && (
              <div className="text-[11px] font-bold uppercase tracking-widest text-red-400 bg-red-950/40 border border-red-800/50 px-3 py-1.5 rounded-full">
                Return to base to shop
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search items…"
                className="bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-sm text-slate-200 placeholder:text-slate-600 outline-none focus:border-violet-500/60 w-44"
              />
            </div>
            <button
              onClick={() => setSort((s) => s === 'price-asc' ? 'price-desc' : s === 'price-desc' ? 'name' : s === 'name' ? 'tier' : 'price-asc')}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-300 transition-colors"
              title="Cycle sort mode"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              {sort === 'price-asc' ? 'Price ↑' : sort === 'price-desc' ? 'Price ↓' : sort === 'name' ? 'Name' : 'Tier'}
            </button>
            <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors p-1">
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* Categories + Item List */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex gap-1.5 px-5 pt-3 pb-1 overflow-x-auto">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-widest whitespace-nowrap transition-colors border
                    ${category === c
                      ? 'bg-violet-600/20 border-violet-500/60 text-violet-200'
                      : 'bg-slate-800/60 border-slate-700/60 text-slate-400 hover:text-slate-200'}`}
                >
                  {c === 'Recommended' ? <span className="flex items-center gap-1"><Sparkles className="w-3 h-3" /> {c}</span> : c}
                </button>
              ))}
            </div>
            <div className="flex-1 p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 content-start">
              {visible.map((item) => (
                <ItemCard key={item.id} engine={engine} player={player} item={item} onBuy={onBuy} />
              ))}
              {visible.length === 0 && (
                <div className="col-span-full text-center text-slate-500 text-sm py-12">
                  No items match your filters.
                </div>
              )}
            </div>
          </div>

          {/* Inventory Side Panel */}
          <div className="w-56 sm:w-64 shrink-0 bg-slate-950/50 border-l border-slate-800 p-4 flex flex-col gap-3 overflow-y-auto">
            <h3 className="text-slate-400 text-[11px] font-bold uppercase tracking-widest">
              Inventory ({player.items.length}/6)
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {Array.from({ length: 6 }).map((_, i) => {
                const item = player.items[i];
                const sell = item ? engine.shopSystem.sellValue(item) : 0;
                return (
                  <div
                    key={i}
                    className="aspect-square bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-center relative group p-1.5"
                    title={item ? `${item.name} — sell for ${sell}g` : 'Empty slot'}
                  >
                    {item ? (
                      <>
                        <div className="text-amber-200/90 w-7 h-7">
                          <ItemIcon icon={item.icon} className="w-7 h-7" />
                        </div>
                        {item.active && <span className="absolute top-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-sky-400" title={`Active: ${item.active.name}`} />}
                        <button
                          onClick={() => onSell(i)}
                          className="absolute inset-0 bg-red-600/85 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white text-[10px] font-bold transition-opacity rounded-lg"
                        >
                          SELL
                          <span className="font-mono">+{sell}g</span>
                        </button>
                      </>
                    ) : (
                      <div className="text-slate-800 text-lg">+</div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-auto space-y-2">
              <h3 className="text-slate-400 text-[11px] font-bold uppercase tracking-widest">Stats</h3>
              <div className="space-y-1 text-xs">
                {[
                  ['Attack Dmg', Math.round(player.attackDamage)],
                  ['Ability Pwr', Math.round(player.abilityPower || 0)],
                  ['Health', Math.round(player.maxHealth)],
                  ['Armor', Math.round(player.armor || 0)],
                  ['Magic Res', Math.round(player.magicResistance || 0)],
                  ['Crit', `${Math.round((player.critChance || 0) * 100)}%`],
                  ['Atk Speed', `${player.attackSpeed.toFixed(2)}/s`],
                  ['Move Speed', player.speed.toFixed(1)],
                  ['CDR', `${Math.round((player.cooldownReduction || 0) * 100)}%`],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex justify-between text-slate-300">
                    <span>{label}</span>
                    <span className="font-mono text-emerald-400 tabular-nums">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
