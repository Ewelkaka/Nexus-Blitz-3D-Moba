import React from 'react';
import { motion } from 'motion/react';
import { Skull, Swords } from 'lucide-react';
import { Hero } from '../game/types';

// Non-blocking cinematic overlays: purely visual, skippable, and never
// gating gameplay (safe for multiplayer — the sim runs underneath).

export const ChampionIntro: React.FC<{ hero: Hero; role?: string; skinName?: string; onSkip: () => void }> = ({
  hero, role, skinName, onSkip,
}) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.5 }}
    className="absolute inset-0 z-[60] flex items-center justify-center cursor-pointer"
    onClick={onSkip}
  >
    <div className="absolute inset-0 bg-gradient-to-b from-slate-950/90 via-slate-950/60 to-slate-950/90 pointer-events-none" />
    <div
      className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px] pointer-events-none animate-pulse"
      style={{ backgroundColor: `${hero.color}45` }}
    />
    <div className="relative text-center space-y-3 px-6">
      <motion.div
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.15, type: 'spring', stiffness: 200, damping: 20 }}
        className="flex justify-center"
      >
        <Swords className="w-10 h-10" style={{ color: hero.color }} />
      </motion.div>
      <motion.h2
        initial={{ y: 18, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.25 }}
        className="text-5xl sm:text-6xl font-black uppercase italic tracking-tighter text-white drop-shadow-2xl"
      >
        {hero.name}
      </motion.h2>
      <motion.p
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.4 }}
        className="font-mono text-xs sm:text-sm uppercase tracking-widest text-slate-300"
      >
        {hero.class}{role ? ` · ${role}` : ''}{skinName ? ` · ${skinName}` : ''}
      </motion.p>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.7 }}
        className="font-mono text-[10px] uppercase tracking-widest text-slate-500 animate-pulse"
      >
        Entering the Rift — click to skip
      </motion.p>
    </div>
  </motion.div>
);

export const BossIntro: React.FC<{ onSkip: () => void }> = ({ onSkip }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.4 }}
    className="absolute inset-0 z-[60] flex items-center justify-center pointer-events-none"
  >
    {/* Letterbox bars */}
    <motion.div
      initial={{ height: 0 }}
      animate={{ height: 72 }}
      exit={{ height: 0 }}
      className="absolute top-0 left-0 right-0 bg-black/90"
    />
    <motion.div
      initial={{ height: 0 }}
      animate={{ height: 72 }}
      exit={{ height: 0 }}
      className="absolute bottom-0 left-0 right-0 bg-black/90"
    />
    <div className="relative text-center space-y-2 px-6">
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 16 }}
        className="flex justify-center"
      >
        <Skull className="w-12 h-12 text-red-500 drop-shadow-[0_0_20px_rgba(239,68,68,0.8)]" />
      </motion.div>
      <motion.h2
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.15 }}
        className="text-4xl sm:text-5xl font-black uppercase italic tracking-tighter text-red-400 drop-shadow-2xl"
      >
        Rift Titan
      </motion.h2>
      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.35 }}
        className="font-mono text-[10px] uppercase tracking-widest text-slate-400"
      >
        An ancient terror stirs
      </motion.p>
      <button
        onClick={onSkip}
        className="pointer-events-auto mt-2 font-mono text-[10px] uppercase tracking-widest text-slate-500 hover:text-white transition-colors animate-pulse"
      >
        Click to dismiss
      </button>
    </div>
  </motion.div>
);
