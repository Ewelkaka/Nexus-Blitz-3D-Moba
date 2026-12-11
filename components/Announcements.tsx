import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Droplet, Swords, Flame, Skull, TowerControl, AlertTriangle } from 'lucide-react';
import { GameEngine } from '../game/engine';
import { AnnounceEvent, AnnounceKind, EntityType, HEROES, Team } from '../game/types';
import { soundManager } from '../game/SoundManager';

interface AnnouncementsProps {
  engine: GameEngine;
}

interface ShownAnnounce extends AnnounceEvent {
  uid: number;
}

let uidCounter = 0;
const DISPLAY_MS = 3200;

function heroName(engine: GameEngine, id: string | undefined): string {
  if (!id) return 'Unknown';
  const e = engine.entities.get(id);
  if (!e) return 'Unknown';
  if (e.type !== EntityType.CHAMPION) return e.type;
  return HEROES.find((h) => h.id === e.heroId)?.name ?? 'Champion';
}

function announceStyle(kind: AnnounceKind, engine: GameEngine, a: AnnounceEvent): {
  title: string;
  sub: string;
  accent: string;
  glow: string;
  Icon: React.ReactNode;
} {
  const mine = engine.entities.get(engine.playerID)?.team ?? Team.BLUE;
  switch (kind) {
    case 'FIRST_BLOOD':
      return {
        title: 'FIRST BLOOD',
        sub: `${heroName(engine, a.killerId)}  →  ${heroName(engine, a.victimId)}`,
        accent: 'text-red-400',
        glow: 'shadow-[0_0_40px_rgba(239,68,68,0.35)] border-red-500/40',
        Icon: <Droplet className="w-6 h-6" />,
      };
    case 'DOUBLE_KILL':
      return {
        title: 'DOUBLE KILL',
        sub: heroName(engine, a.killerId),
        accent: 'text-orange-400',
        glow: 'shadow-[0_0_40px_rgba(249,115,22,0.35)] border-orange-500/40',
        Icon: <Swords className="w-6 h-6" />,
      };
    case 'TRIPLE_KILL':
      return {
        title: 'TRIPLE KILL',
        sub: heroName(engine, a.killerId),
        accent: 'text-amber-300',
        glow: 'shadow-[0_0_40px_rgba(251,191,36,0.4)] border-amber-400/40',
        Icon: <Flame className="w-6 h-6" />,
      };
    case 'KILLING_SPREE':
      return {
        title: 'KILLING SPREE',
        sub: heroName(engine, a.killerId),
        accent: 'text-violet-300',
        glow: 'shadow-[0_0_40px_rgba(167,139,250,0.4)] border-violet-500/40',
        Icon: <Skull className="w-6 h-6" />,
      };
    case 'TOWER_DESTROYED': {
      const allyLost = a.team === mine;
      return {
        title: allyLost ? 'ALLY TOWER DESTROYED' : 'ENEMY TOWER DESTROYED',
        sub: allyLost ? 'Defend the Nexus!' : 'Push the advantage!',
        accent: allyLost ? 'text-red-400' : 'text-emerald-400',
        glow: allyLost
          ? 'shadow-[0_0_40px_rgba(239,68,68,0.3)] border-red-500/40'
          : 'shadow-[0_0_40px_rgba(16,185,129,0.3)] border-emerald-500/40',
        Icon: <TowerControl className="w-6 h-6" />,
      };
    }
    case 'NEXUS_UNDER_ATTACK': {
      const mineAttacked = a.team === mine;
      return {
        title: mineAttacked ? 'YOUR NEXUS IS UNDER ATTACK' : 'ENEMY NEXUS UNDER ATTACK',
        sub: mineAttacked ? 'Recall and defend!' : 'Finish them!',
        accent: mineAttacked ? 'text-red-400' : 'text-sky-300',
        glow: mineAttacked
          ? 'shadow-[0_0_40px_rgba(239,68,68,0.45)] border-red-500/50'
          : 'shadow-[0_0_40px_rgba(56,189,248,0.3)] border-sky-500/40',
        Icon: <AlertTriangle className="w-6 h-6" />,
      };
    }
  }
}

function announceSound(kind: AnnounceKind, engine: GameEngine, a: AnnounceEvent) {
  const mine = engine.entities.get(engine.playerID)?.team ?? Team.BLUE;
  const killerTeam = a.killerId ? engine.entities.get(a.killerId)?.team : undefined;
  const good = killerTeam
    ? killerTeam === mine
    : a.team
      ? a.team !== mine
      : true;
  if (kind === 'NEXUS_UNDER_ATTACK' && a.team === mine) {
    soundManager.play('hit', 0.7, { bus: 'voice' });
    return;
  }
  soundManager.play(good ? 'levelUp' : 'death', 0.6, { bus: 'voice' });
}

// Center-screen event announcements, driven ONLY by real engine events
// ('announce'). Victory/Defeat are covered by the dedicated end screen.
export const Announcements: React.FC<AnnouncementsProps> = ({ engine }) => {
  const [items, setItems] = useState<ShownAnnounce[]>([]);

  useEffect(() => {
    const handle = (data: AnnounceEvent) => {
      if (!data || !data.kind) return;
      const uid = ++uidCounter;
      setItems((prev) => [...prev.slice(-2), { ...data, uid }]);
      announceSound(data.kind, engine, data);
      setTimeout(() => {
        setItems((prev) => prev.filter((i) => i.uid !== uid));
      }, DISPLAY_MS);
    };
    const off = engine.on('announce', handle);
    return off;
  }, [engine]);

  return (
    <div className="absolute top-24 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 pointer-events-none">
      <AnimatePresence>
        {items.map((a) => {
          const s = announceStyle(a.kind, engine, a);
          return (
            <motion.div
              key={a.uid}
              initial={{ opacity: 0, scale: 0.7, y: -16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 26 }}
              className={`flex items-center gap-3 bg-slate-950/85 border ${s.glow} px-6 py-2.5 rounded-2xl backdrop-blur-md`}
            >
              <span className={s.accent}>{s.Icon}</span>
              <div className="text-center">
                <div className={`text-xl sm:text-2xl font-black uppercase italic tracking-tight ${s.accent} drop-shadow-lg whitespace-nowrap`}>
                  {s.title}
                </div>
                <div className="text-[11px] font-mono uppercase tracking-widest text-slate-400">
                  {s.sub}
                </div>
              </div>
              <span className={s.accent}>{s.Icon}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
