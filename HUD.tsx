import React from 'react';
import { motion } from 'motion/react';
import { Shield, Zap, Sword, Target, HelpCircle, Plus, Coins, ShoppingBag, Flame, Wind, Ghost, ArrowUp, Lock, Unlock, Skull, Gauge, Snowflake, Anchor, VolumeX, Droplet, Crown, Eye } from 'lucide-react';
import { Entity, Ability, Team, AbilitySlot, HEROES, Hero, StatusEffectType, EntityType, BuffType } from './game/types';
import { upgradeCheck, abilityNextValue } from './game/progression';
import { COMBAT } from './game/combat';
import { CameraMode } from './game/controlSettings';
import { GameEngine } from './game/engine';
import { Minimap } from './Minimap';
import { KillFeed } from './KillFeed';
import { GameMessages } from './GameMessages';
import { Announcements } from './components/Announcements';
import { ItemIcon } from './components/ItemIcon';

interface HUDProps {
  engine: GameEngine;
  player: Entity;
  onAbility: (key: string) => void;
  onUpgradeAbility: (key: string) => void;
  onToggleShop: () => void;
  onUseItem: (slot: number) => void;
  onDodge: () => void;
  cameraMode: CameraMode;
  attackMoveMode: boolean;
  onAttackMove: (x: number, y: number) => void;
  onCancelAttackMove: () => void;
  pingAim: boolean;
  onPingAim: (world: { x: number; y: number }, screen: { x: number; y: number }) => void;
  onCancelPing: () => void;
}

const CameraLockHint: React.FC<{ mode: CameraMode }> = ({ mode }) => {
  const [visible, setVisible] = React.useState(true);

  React.useEffect(() => {
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 6000);
    return () => clearTimeout(t);
  }, [mode]);

  const Icon = mode === 'free' ? Unlock : Lock;
  const label = mode === 'locked' ? 'Camera locked' : mode === 'semi' ? 'Camera semi-locked' : 'Camera free';
  return (
    <motion.div
      className="absolute top-16 left-1/2 -translate-x-1/2 z-40"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : -8 }}
      transition={{ duration: 0.35 }}
    >
      <div className="flex items-center gap-2 bg-slate-900/80 border border-slate-700 px-4 py-2 rounded-full backdrop-blur-md shadow-xl">
        <Icon className="w-3.5 h-3.5 text-slate-300" />
        <span className="text-[11px] font-bold uppercase tracking-widest text-slate-300">
          {label}
        </span>
        <kbd className="text-[10px] font-mono font-bold bg-slate-800 border border-slate-600 px-1.5 py-0.5 rounded text-slate-200">
          SPACE
        </kbd>
        <kbd className="text-[10px] font-mono font-bold bg-slate-800 border border-slate-600 px-1.5 py-0.5 rounded text-slate-200">
          Y
        </kbd>
      </div>
    </motion.div>
  );
};

const ICON_MAP: { [key: string]: React.ReactNode } = {
  'Target': <Target className="w-6 h-6" />,
  'Shield': <Shield className="w-6 h-6" />,
  'Zap': <Zap className="w-6 h-6" />,
  'Sword': <Sword className="w-6 h-6" />,
  'Flame': <Flame className="w-6 h-6" />,
  'Wind': <Wind className="w-6 h-6" />,
  'Ghost': <Ghost className="w-6 h-6" />,
  'ArrowUp': <ArrowUp className="w-6 h-6" />,
};

const HERO_CLASS_ICON: { [key: string]: React.ReactNode } = {
  warrior: <Sword className="w-7 h-7" />,
  mage: <Zap className="w-7 h-7" />,
  assassin: <Ghost className="w-7 h-7" />,
  tank: <Shield className="w-7 h-7" />,
  ranger: <Target className="w-7 h-7" />,
};

function heroOf(player: Entity): Hero {
  return HEROES.find((h) => h.id === player.heroId) ?? HEROES[0];
}

const ChampionPortrait: React.FC<{ engine: GameEngine; player: Entity }> = ({ engine, player }) => {
  const hero = heroOf(player);
  const icon = HERO_CLASS_ICON[String(hero.class).toLowerCase()] ?? <Sword className="w-7 h-7" />;
  const respawnIn = engine.getRespawnRemaining(player);
  return (
    <div className="relative shrink-0">
      <div
        className={`w-20 h-20 rounded-2xl flex items-center justify-center border-2 shadow-xl transition-all ${player.isDead ? 'grayscale opacity-70' : ''}`}
        style={{
          backgroundColor: `${hero.color}18`,
          color: hero.color,
          borderColor: `${hero.color}60`,
          boxShadow: player.isDead ? undefined : `0 0 24px ${hero.color}30`,
        }}
        title={`${hero.name} — ${hero.class}`}
      >
        {player.isDead ? <Skull className="w-8 h-8 text-slate-400" /> : icon}
      </div>
      <div className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-slate-950 border-2 border-yellow-500 flex items-center justify-center text-yellow-400 font-black text-sm shadow-lg">
        {player.level}
      </div>
      {player.isDead && (
        <div className="absolute inset-0 rounded-2xl bg-slate-950/60 flex items-center justify-center">
          <span className="text-red-400 font-black text-lg tabular-nums">
            {respawnIn > 0 ? `${Math.ceil(respawnIn)}s` : '…'}
          </span>
        </div>
      )}
    </div>
  );
};

const CC_STYLE: Record<string, { icon: React.ReactNode; cls: string; label: string }> = {
  [StatusEffectType.STUN]: { icon: <Zap className="w-3.5 h-3.5" />, cls: 'text-yellow-300 border-yellow-500/50 bg-yellow-950/50', label: 'Stunned' },
  [StatusEffectType.SLOW]: { icon: <Snowflake className="w-3.5 h-3.5" />, cls: 'text-sky-300 border-sky-500/50 bg-sky-950/50', label: 'Slowed' },
  [StatusEffectType.ROOT]: { icon: <Anchor className="w-3.5 h-3.5" />, cls: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/50', label: 'Rooted' },
  [StatusEffectType.SILENCE]: { icon: <VolumeX className="w-3.5 h-3.5" />, cls: 'text-violet-300 border-violet-500/50 bg-violet-950/50', label: 'Silenced' },
  [StatusEffectType.AIRBORNE]: { icon: <Wind className="w-3.5 h-3.5" />, cls: 'text-orange-300 border-orange-500/50 bg-orange-950/50', label: 'Airborne' },
  [StatusEffectType.BURN]: { icon: <Flame className="w-3.5 h-3.5" />, cls: 'text-red-300 border-red-500/50 bg-red-950/50', label: 'Burning' },
};

// Live combat statuses on the player (CC + block + dodge phase).
const ActiveEffects: React.FC<{ player: Entity }> = ({ player }) => {
  const now = Date.now();
  const items: { key: string; icon: React.ReactNode; cls: string; label: string; secs: number }[] = [];
  for (const e of player.activeStatusEffects ?? []) {
    const left = (e.endTime - now) / 1000;
    if (left <= 0) continue;
    const s = CC_STYLE[e.type];
    if (!s) continue;
    items.push({ key: e.type, icon: s.icon, cls: s.cls, label: s.label, secs: left });
  }
  if (player.blockUntil && player.blockUntil > now) {
    items.push({
      key: 'BLOCK', icon: <Shield className="w-3.5 h-3.5" />,
      cls: 'text-blue-300 border-blue-500/50 bg-blue-950/50', label: 'Blocking',
      secs: (player.blockUntil - now) / 1000,
    });
  }
  if (player.dodgeEvadeUntil && player.dodgeEvadeUntil > now) {
    items.push({
      key: 'PHASE', icon: <Ghost className="w-3.5 h-3.5" />,
      cls: 'text-cyan-300 border-cyan-500/50 bg-cyan-950/50', label: 'Phased',
      secs: (player.dodgeEvadeUntil - now) / 1000,
    });
  }
  if (items.length === 0) return null;
  return (
    <div className="flex gap-1.5 justify-center">
      {items.map((it) => (
        <div
          key={it.key}
          title={it.label}
          className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold font-mono tabular-nums ${it.cls}`}
        >
          {it.icon}
          {it.secs.toFixed(1)}s
        </div>
      ))}
    </div>
  );
};

// Boss HP frame (shows while the Rift Titan is in combat and visible).
const BossFrame: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const boss = Array.from(engine.entities.values()).find(
    (e) => e.type === EntityType.BOSS && !e.isDead && e.isVisible !== false && e.target
  );
  if (!boss) return null;
  const pct = Math.max(0, (boss.health / boss.maxHealth) * 100);
  const phase = boss.bossPhase ?? 1;
  return (
    <div className="absolute top-40 left-1/2 -translate-x-1/2 z-30 pointer-events-none w-72 sm:w-96">
      <div className="text-center text-[10px] font-black uppercase tracking-widest text-red-300 mb-1 flex items-center justify-center gap-2">
        <Skull className="w-3 h-3" /> Rift Titan · Phase {phase}
      </div>
      <div className="h-2.5 bg-slate-950/80 rounded-full overflow-hidden border border-red-900/70">
        <div className="h-full bg-gradient-to-r from-red-700 to-red-500 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
};

// Jungle buffs on the player with remaining time.
const BuffChips: React.FC<{ player: Entity }> = ({ player }) => {
  const now = Date.now();
  const buffs = (player.activeBuffs ?? []).filter((b) => b.endTime > now);
  if (buffs.length === 0) return null;
  const style = (t: BuffType) =>
    t === BuffType.RED_BUFF
      ? { icon: <Flame className="w-3 h-3" />, cls: 'text-red-300 border-red-500/50 bg-red-950/50', label: 'Red Fury' }
      : t === BuffType.BLUE_BUFF
        ? { icon: <Droplet className="w-3 h-3" />, cls: 'text-sky-300 border-sky-500/50 bg-sky-950/50', label: 'Blue Essence' }
        : { icon: <Crown className="w-3 h-3" />, cls: 'text-amber-300 border-amber-500/50 bg-amber-950/50', label: 'Titan Blessing' };
  return (
    <div className="flex gap-1.5 flex-wrap">
      {buffs.map((b) => {
        const s = style(b.type);
        return (
          <div key={b.type} title={s.label} className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] font-bold font-mono tabular-nums ${s.cls}`}>
            {s.icon}
            {Math.ceil((b.endTime - now) / 1000)}s
          </div>
        );
      })}
    </div>
  );
};

export const HUD: React.FC<HUDProps> = ({ engine, player, onAbility, onUpgradeAbility, onToggleShop, onUseItem, onDodge, cameraMode, attackMoveMode, onAttackMove, onCancelAttackMove, pingAim, onPingAim, onCancelPing }) => {
  const hero = heroOf(player);
  const abilities = player.abilities
    ? [player.abilities.passive, player.abilities.q, player.abilities.w, player.abilities.e, player.abilities.r].filter((a): a is Ability => !!a)
    : [];

  const xpNeeded = engine.economySystem.getXPForNextLevel(player.level);
  const xpProgress = xpNeeded > 0 ? (player.xp / xpNeeded) * 100 : 100;
  const hpPct = Math.max(0, (player.health / player.maxHealth) * 100);
  const manaPct = Math.max(0, ((player.mana || 0) / (player.maxMana || 1)) * 100);
  const respawnIn = engine.getRespawnRemaining(player);
  const dodgeCdLeft = Math.max(0, (player.dodgeReadyAt || 0) - Date.now());
  const dodgeReady = dodgeCdLeft <= 0 && !player.isDead;

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Camera lock hint: shows briefly on toggle and at match start */}
      <CameraLockHint mode={cameraMode} />

      {/* Game Messages */}
      <GameMessages engine={engine} />

      {/* Event announcements (First Blood, multikills, structures) */}
      <Announcements engine={engine} />

      {/* Kill Feed */}
      <KillFeed engine={engine} />

      {/* Boss frame */}
      <BossFrame engine={engine} />

      {/* Ping aiming hint */}
      {pingAim && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
          <div className="bg-violet-600/90 border border-violet-400/60 px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-[0_0_30px_rgba(139,92,246,0.5)] animate-pulse">
            Click the map to place a ping — right-click to cancel
          </div>
        </div>
      )}

      {/* Attack-move aiming hint */}
      {attackMoveMode && (
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 z-40 pointer-events-none mt-12">
          <div className="bg-red-600/90 border border-red-400/60 px-5 py-2 rounded-full text-xs font-bold uppercase tracking-widest shadow-[0_0_30px_rgba(239,68,68,0.5)] animate-pulse">
            Attack-move: click a location — right-click to cancel
          </div>
        </div>
      )}

      {/* Respawn Timer */}
      {player.isDead && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none text-center z-50">
          <div className="text-red-500 font-black text-6xl drop-shadow-[0_0_10px_rgba(239,68,68,0.8)] animate-pulse tabular-nums">
            {respawnIn > 0 ? `${Math.ceil(respawnIn)}s` : '…'}
          </div>
          <div className="text-slate-300 font-bold uppercase tracking-widest text-sm mt-2 bg-slate-900/80 px-4 py-1 rounded-full backdrop-blur-sm">
            Respawning
          </div>
        </div>
      )}

      <div className="absolute bottom-0 left-0 right-0 px-2 pb-3 sm:p-6 flex justify-center items-end gap-2 sm:gap-4 xl:gap-8 scale-[.82] sm:scale-100 origin-bottom">
      {/* Champion + Stats Panel */}
      <div className="bg-slate-900/90 border border-slate-700/80 p-3 sm:p-4 rounded-xl pointer-events-auto backdrop-blur-sm shadow-xl w-60 sm:w-72 origin-bottom scale-90 sm:scale-95 xl:scale-100">
        <div className="flex gap-3">
          <ChampionPortrait engine={engine} player={player} />
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex justify-between items-center gap-2">
              <div className="min-w-0">
                <div className="font-black uppercase italic tracking-tight text-sm text-white truncate">{hero.name}</div>
                <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                  <span className="text-emerald-400 font-bold">{player.kills}</span>
                  {' / '}
                  <span className="text-red-400 font-bold">{player.deaths}</span>
                  {' / '}
                  <span className="text-sky-300 font-bold">{player.assists}</span>
                  <span className="text-slate-500"> KDA</span>
                </div>
              </div>
              <div className="flex items-center gap-1 text-yellow-400 bg-yellow-400/10 px-2 py-1 rounded border border-yellow-400/20 shrink-0">
                <Coins className="w-3 h-3" />
                <span className="font-mono text-xs font-bold tabular-nums">{Math.floor(player.gold)}</span>
              </div>
            </div>

            {/* Health */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-400 uppercase font-bold">
                <span>Health</span>
                <span className="tabular-nums">{Math.max(0, Math.ceil(player.health))}{player.shield > 0 ? ` (+${Math.ceil(player.shield)})` : ''} / {player.maxHealth}</span>
              </div>
              <div className="h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700 relative">
                <motion.div
                  className={`h-full absolute left-0 top-0 ${hpPct > 50 ? 'bg-emerald-500' : hpPct > 25 ? 'bg-amber-500' : 'bg-red-500'}`}
                  initial={{ width: '100%' }}
                  animate={{ width: `${hpPct}%` }}
                />
                {player.shield > 0 && (
                  <motion.div
                    className="h-full bg-sky-300 absolute top-0"
                    initial={{ opacity: 0 }}
                    animate={{
                      opacity: 0.8,
                      left: `${hpPct}%`,
                      width: `${(player.shield / player.maxHealth) * 100}%`
                    }}
                  />
                )}
              </div>
            </div>

            {/* Mana */}
            <div className="space-y-0.5">
              <div className="flex justify-between text-[10px] text-slate-400 uppercase font-bold">
                <span>Mana</span>
                <span className="tabular-nums">{Math.ceil(player.mana || 0)} / {player.maxMana || 0}</span>
              </div>
              <div className="h-2 bg-slate-800 rounded-full overflow-hidden border border-slate-700 relative">
                <motion.div
                  className="h-full bg-blue-500"
                  initial={{ width: '100%' }}
                  animate={{ width: `${manaPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* XP Bar */}
        <div className="mt-2 space-y-0.5" title={`${Math.floor(player.xp)} / ${xpNeeded} XP`}>
          <div className="h-1 bg-slate-800 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-violet-500"
              initial={{ width: '0%' }}
              animate={{ width: `${Math.min(100, xpProgress)}%` }}
            />
          </div>
          <div className="flex justify-between text-[9px] text-slate-500 font-mono uppercase">
            <span>Level {player.level}</span>
            <span className="tabular-nums">{Math.floor(player.xp)} / {xpNeeded} XP</span>
          </div>
        </div>

        <div className="mt-2 space-y-1.5">
          <BuffChips player={player} />
          <div className="flex items-center justify-between text-[10px] text-slate-400 uppercase font-bold" title="Vision ward at cursor (V)">
            <span className="flex items-center gap-1"><Eye className="w-3 h-3 text-cyan-400" /> Ward (V)</span>
            <span className={`font-mono tabular-nums ${(player.wardReadyAt || 0) <= Date.now() ? 'text-emerald-400' : 'text-slate-500'}`}>
              {(player.wardReadyAt || 0) <= Date.now() ? 'READY' : `${Math.ceil(((player.wardReadyAt || 0) - Date.now()) / 1000)}s`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-1.5 text-slate-300 text-xs" title="Attack damage">
            <Sword className="w-3 h-3 text-red-400 shrink-0" />
            <span className="tabular-nums">{Math.round(player.attackDamage)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300 text-xs" title="Attack speed">
            <Gauge className="w-3 h-3 text-amber-400 shrink-0" />
            <span className="tabular-nums">{player.attackSpeed.toFixed(2)}/s</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300 text-xs" title="Damage reduction">
            <Shield className="w-3 h-3 text-blue-400 shrink-0" />
            <span className="tabular-nums">{Math.round((player.resistance || 0) * 100)}%</span>
          </div>
        </div>
      </div>

      {/* Abilities Panel */}
      <div className="flex gap-2 sm:gap-3 pointer-events-auto bg-slate-900/80 p-2 sm:p-3 rounded-2xl border border-slate-700/80 backdrop-blur-md shadow-xl relative origin-bottom scale-90 sm:scale-95 xl:scale-100">
        {/* Skill Points Notification (clears the ability buttons) */}
        {player.skillPoints > 0 && (
          <div className="absolute -top-14 left-1/2 -translate-x-1/2 bg-yellow-500 text-slate-900 px-3 py-0.5 rounded-full text-[11px] font-bold animate-bounce shadow-lg shadow-yellow-500/50 whitespace-nowrap pointer-events-none">
            {player.skillPoints} Skill Point{player.skillPoints > 1 ? 's' : ''} Available!
          </div>
        )}

        {/* Active combat effects (CC, block, dodge phase) */}
        <div className="absolute -top-9 left-1/2 -translate-x-1/2 pointer-events-none">
          <ActiveEffects player={player} />
        </div>

        {/* Dodge (dash toward cursor + brief projectile phase) */}
        <div className="relative group">
          <button
            onClick={() => dodgeReady && onDodge()}
            disabled={!dodgeReady}
            title={`Dodge — dash ${COMBAT.DODGE.DISTANCE} units toward the cursor, phasing through projectiles (${Math.round(COMBAT.DODGE.COOLDOWN_MS / 1000)}s cooldown)`}
            className={`w-14 h-14 sm:w-16 sm:h-16 bg-slate-800 border-2 rounded-xl flex items-center justify-center transition-all overflow-hidden relative
              ${!dodgeReady ? 'border-slate-700 opacity-50 cursor-not-allowed' : 'border-cyan-700 hover:border-cyan-400 hover:bg-slate-700 active:scale-95'}`}
          >
            <div className={`${dodgeReady ? 'text-cyan-300 group-hover:text-cyan-200' : 'text-slate-500'}`}>
              <Ghost className="w-6 h-6" />
            </div>
            <span className="absolute bottom-1 right-1 text-[8px] font-black text-slate-400 uppercase bg-slate-950/70 px-1 rounded">
              SHIFT
            </span>
            {!dodgeReady && (
              <div
                className="absolute inset-0 flex flex-col items-center justify-center z-10"
                style={{
                  background: `conic-gradient(transparent ${((COMBAT.DODGE.COOLDOWN_MS - dodgeCdLeft) / COMBAT.DODGE.COOLDOWN_MS) * 360}deg, rgba(2,6,23,0.85) 0deg)`
                }}
              >
                <span className="text-white font-black text-xl tabular-nums drop-shadow z-20">
                  {Math.ceil(dodgeCdLeft / 1000)}
                </span>
              </div>
            )}
          </button>
        </div>


        {abilities.map((ability) => {
          const Icon = ICON_MAP[ability.data.icon || ''] || <HelpCircle className="w-6 h-6" />;
          const now = Date.now();
          // D20: same CDR-aware rule the server enforces (was raw base CD,
          // which over-restricted the button whenever CDR applied).
          const cd = engine.cooldownOf(player, ability.data.cooldown);
          const onCooldown = now - ability.lastUsed < cd;
          const cooldownRemaining = Math.ceil((cd - (now - ability.lastUsed)) / 1000);
          const up = upgradeCheck(player, ability);
          const showUpgrade = player.skillPoints > 0 && ability.level < ability.maxLevel;
          const noMana = ability.level > 0 && (player.mana || 0) < ability.data.manaCost;
          const slotKey = ability.data.slot === AbilitySlot.PASSIVE ? 'P' : AbilitySlot[ability.data.slot];
          const nextInfo = ability.level < ability.maxLevel && ability.data.valuePerLevel > 0
            ? ` — next rank: ${abilityNextValue(ability)}`
            : '';
          const reqInfo = !up.ok && up.reason ? ` [${up.reason}]` : '';

          return (
            <div key={ability.data.id} className="relative group">
              {/* Upgrade Button (shared rule set with the engine; gated ranks show why) */}
              {showUpgrade && (
                <button
                  onClick={() => up.ok && onUpgradeAbility(ability.data.id)}
                  disabled={!up.ok}
                  title={up.ok ? `Upgrade ${ability.data.name} (rank ${ability.level + 1})` : up.reason}
                  className={`absolute -top-3 -right-3 w-6 h-6 rounded-full flex items-center justify-center z-20 shadow-lg border-2 border-slate-900 transition-colors ${
                    up.ok
                      ? 'bg-yellow-500 text-slate-900 hover:bg-yellow-400'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Plus className="w-4 h-4 font-bold" />
                </button>
              )}

              {/* Level Dots */}
              <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 flex gap-0.5">
                {Array.from({ length: ability.maxLevel }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-1 h-1 rounded-full ${i < ability.level ? 'bg-yellow-500' : 'bg-slate-700'}`}
                  />
                ))}
              </div>

              <button
                onClick={() => onAbility(AbilitySlot[ability.data.slot].toLowerCase())}
                disabled={onCooldown || ability.level === 0}
                className={`w-14 h-14 sm:w-16 sm:h-16 bg-slate-800 border-2 rounded-xl flex items-center justify-center transition-all overflow-hidden relative
                  ${onCooldown ? 'border-slate-700 opacity-50 cursor-not-allowed' :
                    ability.level === 0 ? 'border-slate-800 opacity-30 grayscale' :
                    noMana ? 'border-blue-900 hover:border-blue-500 active:scale-95' :
                    'border-slate-600 hover:border-blue-400 hover:bg-slate-700 active:scale-95'}
                `}
                title={`${ability.data.name} (rank ${ability.level}/${ability.maxLevel}) — ${ability.data.description} (Cost: ${ability.data.manaCost} mana${nextInfo})${reqInfo}`}
              >
                <div className={`transition-colors ${!onCooldown && ability.level > 0 ? (noMana ? 'text-blue-700' : 'text-slate-400 group-hover:text-blue-400') : 'text-slate-400'}`}>
                  {Icon}
                </div>

                <span className="absolute bottom-1 right-1 text-[10px] font-black text-slate-400 uppercase bg-slate-950/70 px-1 rounded">
                  {slotKey}
                </span>

                {ability.level > 0 && ability.data.manaCost > 0 && (
                  <span className={`absolute top-1 left-1 text-[9px] font-bold font-mono px-1 rounded flex items-center gap-0.5 ${noMana ? 'text-red-400 bg-red-950/70' : 'text-blue-300 bg-slate-950/70'}`} title="Mana cost">
                    <Zap className="w-2 h-2" />{ability.data.manaCost}
                  </span>
                )}

                {/* Cooldown Overlay */}
                {onCooldown && (
                  <div
                    className="absolute inset-0 bg-slate-950/40 flex flex-col items-center justify-center z-10"
                    style={{
                      background: `conic-gradient(transparent ${((now - ability.lastUsed) / cd) * 360}deg, rgba(15, 23, 42, 0.8) 0deg)`
                    }}
                  >
                    <span className="text-white font-black text-xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] z-20 tabular-nums">
                      {cooldownRemaining}
                    </span>
                  </div>
                )}

                {!onCooldown && ability.level > 0 && (
                  <div className="absolute inset-0 bg-blue-500/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Inventory & Shop */}
      <div className="bg-slate-900/90 border border-slate-700/80 p-3 rounded-xl pointer-events-auto hidden md:flex flex-col gap-2 backdrop-blur-sm shadow-xl origin-bottom scale-90 sm:scale-95 xl:scale-100">
        <div className="grid grid-cols-3 gap-1 w-[108px]">
          {Array.from({ length: 6 }).map((_, i) => {
            const item = (player.items ?? [])[i];
            const cdUntil = (player.itemCooldowns ?? [])[i] || 0;
            const cdLeft = Math.max(0, cdUntil - Date.now());
            const onCd = cdLeft > 0;
            const hasActive = !!item?.active;
            const usable = hasActive && !onCd && !player.isDead;
            return (
              <button
                key={i}
                onClick={() => usable && onUseItem(i)}
                disabled={!usable}
                className={`aspect-square rounded border flex items-center justify-center relative group p-1
                  ${usable ? 'bg-slate-950 border-sky-600/70 hover:border-sky-400 cursor-pointer shadow-[0_0_10px_rgba(56,189,248,0.25)]'
                    : 'bg-slate-950 border-slate-800'}
                `}
                title={item ? (hasActive ? `${item.name} — Active: ${item.active!.name} (${item.active!.description})` : `${item.name} — ${item.description}`) : `Empty slot (${i + 1})`}
              >
                {item ? (
                  <>
                    <div className={`w-6 h-6 ${onCd ? 'opacity-40 grayscale' : 'text-amber-200/90'}`}>
                      <ItemIcon icon={item.icon} className="w-6 h-6" />
                    </div>
                    {hasActive && (
                      <span className="absolute bottom-0 right-0.5 text-[8px] font-black text-sky-300/80">{i + 1}</span>
                    )}
                    {onCd && item.active && (
                      <div
                        className="absolute inset-0 rounded flex items-center justify-center"
                        style={{
                          background: `conic-gradient(transparent ${((item.active.cooldown - cdLeft) / item.active.cooldown) * 360}deg, rgba(2,6,23,0.85) 0deg)`
                        }}
                      >
                        <span className="text-white font-black text-sm tabular-nums drop-shadow">{Math.ceil(cdLeft / 1000)}</span>
                      </div>
                    )}
                    {/* Tooltip */}
                    <div className="absolute bottom-full mb-2 right-0 w-40 bg-slate-900 border border-slate-700 p-2 rounded shadow-xl opacity-0 group-hover:opacity-100 pointer-events-none z-50 text-[10px] text-left">
                      <div className="text-yellow-400 font-bold">{item.name}</div>
                      <div className="text-slate-400">{item.description}</div>
                      {hasActive && (
                        <div className="text-sky-300 mt-1">Press {i + 1} or click to use{onCd ? ` (${Math.ceil(cdLeft / 1000)}s)` : ''}</div>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="text-slate-800 text-xs">+</span>
                )}
              </button>
            );
          })}
        </div>

        <button
          onClick={onToggleShop}
          className="w-full py-2 bg-yellow-600 hover:bg-yellow-500 text-slate-900 font-bold text-xs uppercase rounded flex items-center justify-center gap-2 transition-colors"
        >
          <ShoppingBag className="w-3 h-3" /> Shop
        </button>
      </div>

      {/* Minimap */}
      <div className="bg-slate-900/90 border border-slate-700/80 w-36 h-36 sm:w-44 sm:h-44 xl:w-48 xl:h-48 rounded-xl pointer-events-auto overflow-hidden relative backdrop-blur-sm shadow-xl origin-bottom-right">
        <Minimap
          engine={engine}
          playerTeam={player.team}
          pingAim={pingAim}
          onPingAim={onPingAim}
          onCancelPing={onCancelPing}
          attackMoveMode={attackMoveMode}
          onAttackMove={onAttackMove}
          onCancelAttackMove={onCancelAttackMove}
        />
      </div>
    </div>
  </div>
  );
};
