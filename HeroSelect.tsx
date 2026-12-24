import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from './components/three-compat/Controls';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HEROES, Hero, Entity, EntityType, Team, HeroClass } from './game/types';
import { getHeroAbilities, ROLES, LaneRole, heroMeta, heroSkins, heroSkinById } from './game/heroData';
import {
  PRACTICE_DRAFT, createDraft, currentSlotIndex, isComplete, isHeroAvailable,
  setPendingHero, setPendingRole, setPendingSkin, setPendingRace, randomPendingHero,
  canLock, lockPending, autoPick, canUndo, undoLastLock, toPracticeResult,
} from './game/draft';
import { RACE_IDS, normalizeRace } from './game/sparkAssets';
import { ChampionModel } from './UnitModels';
import { WebGLGuard } from './WebGLFallback';
import { motion, AnimatePresence } from 'motion/react';
import {
  Sword, Zap, Ghost, Shield, Target, Heart, Info, Shuffle, Check,
  ChevronLeft, Swords, Star, Dices, Undo2, Lock,
} from 'lucide-react';

export interface DraftPick {
  hero: Hero;
  role: LaneRole;
  skinId: string;
  raceId: string;
  enemyHero: Hero;
}

interface HeroSelectProps {
  onSelect: (draft: DraftPick) => void;
  onBack?: () => void;
}

const HERO_CLASS_ICON: Record<string, React.ReactNode> = {
  warrior: <Sword className="w-5 h-5" />,
  mage: <Zap className="w-5 h-5" />,
  assassin: <Ghost className="w-5 h-5" />,
  tank: <Shield className="w-5 h-5" />,
  ranger: <Target className="w-5 h-5" />,
};

const ROLE_ICON: Record<string, React.ReactNode> = {
  Shield: <Shield className="w-4 h-4" />,
  Ghost: <Ghost className="w-4 h-4" />,
  Zap: <Zap className="w-4 h-4" />,
  Target: <Target className="w-4 h-4" />,
  Heart: <Heart className="w-4 h-4" />,
};

const ABILITY_ICON: Record<string, React.ReactNode> = {
  Target: <Target className="w-4 h-4" />,
  Shield: <Shield className="w-4 h-4" />,
  Zap: <Zap className="w-4 h-4" />,
  Sword: <Sword className="w-4 h-4" />,
  Flame: <Sword className="w-4 h-4" />,
  Wind: <Zap className="w-4 h-4" />,
  Ghost: <Ghost className="w-4 h-4" />,
  ArrowUp: <Sword className="w-4 h-4" />,
};

// WYSIWYG preview: the exact same renderer the arena uses (GLB rig for
// Valkyrie, class procedural body otherwise), idle animation included.
// Camera framing follows the model's real height (GLB hero vs smaller
// procedural bodies).
// Studio image-based lighting (same local PMREM pattern as GameCanvas):
// without an environment map, PBR metals render near-black under direct
// lights only. Slightly stronger than the arena mood for select-screen pop.
const SelectEnvRig: React.FC = () => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.35;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

const HeroPreview3D: React.FC<{ hero: Hero; skinId: string; raceId?: string | null }> = ({ hero, skinId, raceId }) => {
  const frame = hero.id === 'valkyrie' ? 1 : 0.55;
  const entity = useMemo(() => ({
    id: 'draft-preview',
    type: EntityType.CHAMPION,
    heroId: hero.id,
    skinId,
    raceId: normalizeRace(raceId),
    team: Team.BLUE,
    pos: { x: 0, y: 0 },
    radius: 25,
    health: 100,
    maxHealth: 100,
    isDead: false,
    isMoving: false,
    isCasting: false,
    isStunned: false,
    lastAttackTime: 0,
  } as unknown as Entity), [hero.id, skinId, raceId]);

  return (
    <div className="relative w-full h-full">
      <WebGLGuard>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 95 * frame, 300 * frame], fov: 42 }}
          gl={{ antialias: true, alpha: true }}
        >
          <hemisphereLight args={['#9db8ff', '#241a30', 0.55]} />
          <directionalLight position={[120, 220, 140]} intensity={1.1} color="#ffe7c4" castShadow />
          <directionalLight position={[-160, 120, -100]} intensity={0.5} color="#6f9bff" />
          <directionalLight position={[0, 140, -220]} intensity={0.6} color="#cfe6ff" />
          <pointLight position={[0, 40, 0]} intensity={0.6} color={hero.color} distance={400} />
          <SelectEnvRig />
          {/* Pedestal (scaled to the model's frame) */}
          <group scale={frame}>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
              <circleGeometry args={[95, 48]} />
              <meshStandardMaterial color="#131c33" roughness={0.9} metalness={0.1} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]}>
              <ringGeometry args={[88, 95, 48]} />
              <meshBasicMaterial color={hero.color} transparent opacity={0.55} side={THREE.DoubleSide} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]}>
              <ringGeometry args={[60, 63, 48]} />
              <meshBasicMaterial color="#8b5cf6" transparent opacity={0.35} side={THREE.DoubleSide} />
            </mesh>
          </group>
          <Suspense fallback={null}>
            <group key={hero.id}>
              <ChampionModel entity={entity} raceId={raceId} />
            </group>
          </Suspense>
          <OrbitControls
            enablePan={false}
            autoRotate
            autoRotateSpeed={1.1}
            minDistance={150 * frame}
            maxDistance={480 * frame}
            minPolarAngle={0.9}
            maxPolarAngle={1.52}
            target={[0, 55 * frame, 0]}
          />
        </Canvas>
      </WebGLGuard>
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] font-mono uppercase tracking-widest text-slate-500 pointer-events-none">
        Drag to rotate · Scroll to zoom
      </div>
    </div>
  );
};

const StatBar: React.FC<{ label: string; pct: number; color: string; value: string }> = ({ label, pct, color, value }) => (
  <div className="space-y-1">
    <div className="flex justify-between text-[10px] text-slate-400 uppercase font-bold">
      <span>{label}</span>
      <span className="font-mono text-slate-300">{value}</span>
    </div>
    <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
      <motion.div
        className={`h-full ${color}`}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        transition={{ duration: 0.4 }}
      />
    </div>
  </div>
);

export const HeroSelect: React.FC<HeroSelectProps> = ({ onSelect, onBack }) => {
  const [draft, setDraft] = useState(() => createDraft(PRACTICE_DRAFT));
  const [aiThinking, setAiThinking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const complete = isComplete(draft);
  const slotIdx = currentSlotIndex(draft);
  const slot = slotIdx >= 0 ? draft.config.slots[slotIdx] : null;
  const isPlayerTurn = !complete && slot?.owner === 'player' && !aiThinking;
  const showPickUI = !complete;

  const selectedHero = HEROES.find((h) => h.id === draft.pending.heroId) ?? HEROES[0];
  const role = draft.pending.role;
  const meta = heroMeta(selectedHero.id);
  const skins = heroSkins(selectedHero.id);
  const skin = heroSkinById(selectedHero.id, draft.pending.skinId);
  const abilities = getHeroAbilities(selectedHero.id);
  const mismatch = role !== meta.preferredRole;
  const lock = draft.locks.find((l) => l.owner === 'player');
  const foeLock = draft.locks.find((l) => l.owner === 'ai');
  const enemyHero = foeLock ? (HEROES.find((h) => h.id === foeLock.heroId) ?? null) : null;

  // AI draft turns resolve automatically with a short beat for readability.
  useEffect(() => {
    if (complete) return;
    const s = draft.config.slots[currentSlotIndex(draft)];
    if (!s || s.owner !== 'ai') return;
    setAiThinking(true);
    const t = setTimeout(() => {
      setDraft((d) => autoPick(d));
      setAiThinking(false);
    }, 900);
    return () => {
      clearTimeout(t);
      setAiThinking(false);
    };
  }, [draft, complete]);

  const pickHero = (hero: Hero) => {
    if (!isPlayerTurn) return;
    setDraft((d) => setPendingHero(d, hero.id));
  };

  const randomHero = () => {
    if (!isPlayerTurn) return;
    setDraft((d) => randomPendingHero(d));
  };

  const confirmPick = () => {
    if (!isPlayerTurn) return;
    setDraft((d) => (canLock(d) ? lockPending(d) : d));
  };

  const undoPick = () => {
    if (aiThinking) return;
    setDraft((d) => (canUndo(d) ? undoLastLock(d) : d));
  };

  const restartDraft = () => {
    setStartError(null);
    setDraft(createDraft(PRACTICE_DRAFT));
  };

  const startMatch = () => {
    if (starting) return;
    const res = toPracticeResult(draft);
    if (!res) return;
    const hero = HEROES.find((h) => h.id === res.heroId) ?? HEROES[0];
    const foe = HEROES.find((h) => h.id === res.enemyHeroId) ?? HEROES[0];
    setStarting(true);
    setStartError(null);
    try {
      onSelect({ hero, role: res.role, skinId: res.skinId, raceId: res.raceId ?? 'human', enemyHero: foe });
    } catch {
      // Never brick the screen: a failed handoff returns to reveal, armed.
      setStarting(false);
      setStartError('Failed to start the match. Please try again.');
    }
  };

  return (
    <div className="flex flex-col h-full w-full p-4 sm:p-6 gap-4 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          {onBack && showPickUI && (
            <button onClick={onBack} className="p-2 rounded-xl bg-slate-900/70 border border-slate-700 text-slate-400 hover:text-white transition-colors" title="Back to menu">
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h2 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tighter text-white leading-none">
              Champion Select
            </h2>
            <p className="text-slate-400 font-mono tracking-widest uppercase text-[10px] sm:text-xs mt-1">
              {complete ? 'Team reveal — battle is nigh' : aiThinking ? 'Enemy is picking…' : `Pick ${draft.locks.length + 1} of ${draft.config.slots.length} — choose your champion`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {showPickUI ? (
            aiThinking ? (
              <div className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700 font-bold uppercase tracking-widest text-xs text-slate-300 animate-pulse">
                <Ghost className="w-4 h-4" /> Enemy is picking…
              </div>
            ) : (
              <>
                {canUndo(draft) && (
                  <button
                    onClick={undoPick}
                    title="Undo last lock"
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 font-bold uppercase tracking-widest text-xs transition-all active:scale-95"
                  >
                    <Undo2 className="w-4 h-4" /> Undo
                  </button>
                )}
                <button
                  onClick={randomHero}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 font-bold uppercase tracking-widest text-xs transition-all active:scale-95"
                >
                  <Dices className="w-4 h-4" /> Random
                </button>
                <button
                  onClick={confirmPick}
                  disabled={!canLock(draft)}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed font-black uppercase tracking-widest text-xs shadow-lg shadow-blue-500/30 transition-all active:scale-95"
                >
                  <Check className="w-4 h-4" /> Lock In
                </button>
              </>
            )
          ) : (
            <>
              <button
                onClick={restartDraft}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 font-bold uppercase tracking-widest text-xs transition-all active:scale-95"
              >
                <ChevronLeft className="w-4 h-4" /> Change
              </button>
              <button
                onClick={startMatch}
                disabled={starting}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 font-black uppercase tracking-widest text-xs shadow-lg shadow-emerald-500/30 transition-all active:scale-95"
              >
                <Swords className="w-4 h-4" /> {starting ? 'Starting…' : 'Enter the Rift'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Draft order strip */}
      <div className="shrink-0 flex items-center justify-center gap-2 sm:gap-3">
        {draft.config.slots.map((s, i) => {
          const l = draft.locks[i];
          const hero = l ? HEROES.find((h) => h.id === l.heroId) : null;
          const current = !complete && i === slotIdx;
          return (
            <div
              key={i}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-all ${
                current
                  ? 'border-amber-400/70 bg-amber-500/10 text-amber-200 animate-pulse'
                  : l
                    ? s.team === 'BLUE'
                      ? 'border-blue-500/50 bg-blue-500/10 text-blue-200'
                      : 'border-red-500/50 bg-red-500/10 text-red-200'
                    : 'border-slate-800 bg-slate-900/50 text-slate-500'
              }`}
              title={`${s.label} · ${s.team}`}
            >
              {l && hero ? (
                <>
                  <Lock className="w-3 h-3" />
                  <span className="uppercase tracking-widest">{hero.name}</span>
                  <span className="font-mono text-slate-400">{l.role}</span>
                </>
              ) : (
                <span className="uppercase tracking-widest">
                  {s.label} · {current ? 'picking…' : 'waiting'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {startError && (
        <div className="shrink-0 text-center text-xs font-bold uppercase tracking-widest text-red-400 bg-red-950/40 border border-red-800/50 px-4 py-2 rounded-xl">
          {startError}
        </div>
      )}

      <AnimatePresence mode="wait">
        {showPickUI ? (
          <motion.div
            key="pick"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.25 }}
            className="flex-1 grid grid-cols-1 lg:grid-cols-[240px_1fr_300px] gap-4 min-h-0"
          >
            {/* Left: hero list */}
            <div className="hidden lg:flex flex-col gap-2 overflow-y-auto pr-1">
              {HEROES.map((hero) => {
                const active = hero.id === selectedHero.id;
                const hmeta = heroMeta(hero.id);
                const available = isHeroAvailable(draft, hero.id);
                const enabled = isPlayerTurn && available;
                return (
                  <button
                    key={hero.id}
                    onClick={() => pickHero(hero)}
                    disabled={!enabled}
                    title={available ? hero.name : `${hero.name} — locked by the draft`}
                    className={`relative flex items-center gap-3 p-3 rounded-2xl border-2 text-left transition-all
                      ${active
                        ? 'border-blue-500 bg-blue-500/10 shadow-[0_0_24px_rgba(59,130,246,0.3)]'
                        : !available
                          ? 'border-slate-800 bg-slate-900/30 opacity-40 cursor-not-allowed'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-600'}`}
                  >
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${hero.color}20`, color: hero.color, border: `1px solid ${hero.color}40` }}
                    >
                      {HERO_CLASS_ICON[String(hero.class).toLowerCase()] ?? <Sword className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-black uppercase italic tracking-tight text-sm text-white truncate">{hero.name}</div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">{hero.class}</span>
                        <span className="flex gap-0.5" title={`Difficulty ${hmeta.difficulty}/3`}>
                          {[1, 2, 3].map((d) => (
                            <Star key={d} className={`w-2.5 h-2.5 ${d <= hmeta.difficulty ? 'text-amber-400 fill-amber-400' : 'text-slate-700'}`} />
                          ))}
                        </span>
                      </div>
                    </div>
                    {active && <motion.div layoutId="hero-glow" className="absolute inset-0 rounded-2xl border-2 border-blue-400/40 pointer-events-none" />}
                    {!available && (
                      <span className="absolute top-2 right-2 text-slate-500" title="Locked by the draft">
                        <Lock className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
              {/* Mobile hero strip */}
            </div>
            <div className="flex lg:hidden gap-2 overflow-x-auto pb-1 shrink-0">
              {HEROES.map((hero) => {
                const available = isHeroAvailable(draft, hero.id);
                return (
                <button
                  key={hero.id}
                  onClick={() => pickHero(hero)}
                  disabled={!isPlayerTurn || !available}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border-2 whitespace-nowrap transition-all
                    ${hero.id === selectedHero.id ? 'border-blue-500 bg-blue-500/10' : !available ? 'border-slate-800 bg-slate-900/30 opacity-40' : 'border-slate-800 bg-slate-900/50'}`}
                >
                  <span style={{ color: hero.color }}>{HERO_CLASS_ICON[String(hero.class).toLowerCase()]}</span>
                  <span className="font-bold text-sm text-white">{hero.name}</span>
                </button>
                );
              })}
            </div>

            {/* Center: 3D preview */}
            <div className="relative rounded-3xl overflow-hidden border border-slate-800 bg-[radial-gradient(ellipse_at_center,#1b2547_0%,#0b1023_65%,#05080f_100%)] min-h-[320px]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={selectedHero.id}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.25 }}
                  className="absolute inset-0"
                >
                  <HeroPreview3D hero={selectedHero} skinId={skin.id} raceId={draft.pending.raceId} />
                </motion.div>
              </AnimatePresence>
              <div className="absolute top-4 left-1/2 -translate-x-1/2 text-center pointer-events-none">
                <div className="text-3xl sm:text-4xl font-black uppercase italic tracking-tighter text-white drop-shadow-lg">
                  {selectedHero.name}
                </div>
                <div className="text-[11px] font-mono uppercase tracking-widest" style={{ color: selectedHero.color }}>
                  {skin.name} · {selectedHero.class}
                </div>
              </div>
              {selectedHero.id !== 'valkyrie' && (
                <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-slate-500 bg-slate-950/70 px-3 py-1 rounded-full pointer-events-none">
                  <Info className="w-3 h-3" /> In-match model shown · full GLB pending
                </div>
              )}
            </div>

            {/* Right: info + abilities */}
            <div className="hidden lg:flex flex-col gap-3 overflow-y-auto pr-1">
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                    {selectedHero.role}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/5 text-slate-300 border border-slate-700">
                    {meta.preferredRole}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed italic">{meta.lore}</p>
                <div className="space-y-2">
                  <StatBar label="Health" pct={(selectedHero.stats.health / 1200) * 100} color="bg-emerald-500" value={`${selectedHero.stats.health}`} />
                  <StatBar label="Attack" pct={(selectedHero.stats.attackDamage / 100) * 100} color="bg-red-500" value={`${selectedHero.stats.attackDamage}`} />
                  <StatBar label="Defense" pct={(selectedHero.stats.resistance / 0.5) * 100} color="bg-sky-500" value={`${Math.round(selectedHero.stats.resistance * 100)}%`} />
                  <StatBar label="Move Speed" pct={(selectedHero.stats.speed / 6) * 100} color="bg-violet-500" value={selectedHero.stats.speed.toFixed(1)} />
                </div>
              </div>
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 space-y-2">
                <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Abilities</h4>
                {(['q', 'w', 'e', 'r'] as const).map((slot) => {
                  const a = abilities[slot];
                  return (
                    <div key={slot} className="flex gap-2.5 items-start" title={`${a.name} — ${a.description} (${Math.round(a.cooldown / 1000)}s cd, ${a.manaCost} mana)`}>
                      <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-300 shrink-0">
                        {ABILITY_ICON[a.icon ?? ''] ?? <Sword className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-200">
                          <span className="text-blue-400 font-black mr-1">{slot.toUpperCase()}</span>
                          {a.name}
                        </div>
                        <div className="text-[11px] text-slate-500 line-clamp-2">{a.description}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        ) : (
          /* Team reveal */
          <motion.div
            key="reveal"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="flex-1 flex items-center justify-center min-h-0"
          >
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-6 sm:gap-12 w-full max-w-3xl">
              {lock && (
                <TeamCard
                  hero={HEROES.find((h) => h.id === lock.heroId) ?? HEROES[0]}
                  skinName={heroSkinById(lock.heroId, lock.skinId).name}
                  role={lock.role}
                  tag="YOU"
                  ally
                />
              )}
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.2, type: 'spring', stiffness: 300, damping: 20 }}
                className="text-4xl font-black italic text-slate-600"
              >
                VS
              </motion.div>
              {enemyHero && foeLock && (
                <TeamCard
                  hero={enemyHero}
                  skinName={heroSkinById(foeLock.heroId, foeLock.skinId).name}
                  role={foeLock.role}
                  tag="ENEMY AI"
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom: role + skin (pick phase only; role edits never reset the draft) */}
      {showPickUI && (
        <div className="shrink-0 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Lane Role</div>
            <div className="flex gap-2 flex-wrap">
              {ROLES.map((r) => {
                const active = role === r.id;
                const preferred = meta.preferredRole === r.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => isPlayerTurn && setDraft((d) => setPendingRole(d, r.id))}
                    disabled={!isPlayerTurn}
                    title={r.description}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all
                      ${active ? 'border-violet-500 bg-violet-500/15 text-violet-200' : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:text-slate-200'} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {ROLE_ICON[r.icon]}
                    {r.short}
                    {preferred && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                  </button>
                );
              })}
            </div>
            {mismatch && (
              <div className="mt-2 text-[11px] text-amber-300/90 flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0" />
                Unusual pick — {selectedHero.name} prefers {meta.preferredRole}. Allowed, but play carefully.
              </div>
            )}
          </div>
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Skin</div>
            <div className="flex gap-2 flex-wrap">
              {skins.map((s) => {
                const active = s.id === skin.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => isPlayerTurn && setDraft((d) => setPendingSkin(d, s.id))}
                    disabled={!isPlayerTurn}
                    title={s.description}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all
                      ${active ? 'border-amber-500 bg-amber-500/15 text-amber-200' : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:text-slate-200'} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-white/20"
                      style={{ backgroundColor: selectedHero.color, filter: s.tint ? `sepia(0.4) hue-rotate(${s.id === 'default' ? 0 : 40}deg)` : undefined }}
                    />
                    {s.name}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 text-[11px] text-slate-500">{skin.description}</div>
          </div>
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Race (appearance)</div>
            <div className="flex gap-2 flex-wrap">
              {RACE_IDS.map((r) => {
                const active = normalizeRace(draft.pending.raceId) === r;
                const label = { human: 'Ludzie', elf: 'Elfy', dwarf: 'Krasnoludy', orc: 'Orkowie', astral: 'Astralni' }[r];
                return (
                  <button
                    key={r}
                    onClick={() => isPlayerTurn && setDraft((d) => setPendingRace(d, r))}
                    disabled={!isPlayerTurn}
                    title={`Rasa: ${label} (tylko wygląd)`}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all
                      ${active ? 'border-cyan-500 bg-cyan-500/15 text-cyan-200' : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:text-slate-200'} disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 text-[11px] text-slate-500">Wygląd nie zmienia umiejętności ani statystyk. Warianty poza Ludźmi pojawią się wraz z modelami (D28.3+); podgląd pokazuje model bazowy.</div>
          </div>
        </div>
      )}
    </div>
  );
};

const TeamCard: React.FC<{ hero: Hero; skinName: string; role: LaneRole; tag: string; ally?: boolean }> = ({
  hero, skinName, role, tag, ally,
}) => (
  <motion.div
    initial={{ opacity: 0, y: 24 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ type: 'spring', stiffness: 260, damping: 24 }}
    className={`rounded-3xl border-2 p-6 text-center space-y-3 bg-slate-900/60 backdrop-blur-xl
      ${ally ? 'border-blue-500/60 shadow-[0_0_40px_rgba(59,130,246,0.25)]' : 'border-red-500/60 shadow-[0_0_40px_rgba(239,68,68,0.25)]'}`}
  >
    <div className={`text-[10px] font-black uppercase tracking-widest ${ally ? 'text-blue-400' : 'text-red-400'}`}>
      {tag} · {ally ? 'BLUE' : 'RED'}
    </div>
    <div
      className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center"
      style={{ backgroundColor: `${hero.color}20`, color: hero.color, border: `1px solid ${hero.color}40` }}
    >
      {HERO_CLASS_ICON[String(hero.class).toLowerCase()] ?? <Sword className="w-6 h-6" />}
    </div>
    <div>
      <div className="text-xl font-black uppercase italic tracking-tight text-white">{hero.name}</div>
      <div className="text-[11px] font-mono text-slate-400">{skinName} · {role}</div>
    </div>
    <div className="flex items-center justify-center gap-1.5 text-emerald-400 text-xs font-bold uppercase tracking-widest">
      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Ready
    </div>
    {ally && (
      <div className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
        <Shuffle className="w-3 h-3" /> Enemy drafted at random
      </div>
    )}
  </motion.div>
);

export default HeroSelect;
