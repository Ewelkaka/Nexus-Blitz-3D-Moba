import React from 'react';
import { motion } from 'motion/react';
import { Trophy, Skull, Swords, Shield, RotateCcw, Home } from 'lucide-react';
import { Team } from '../game/types';

// End-of-match overlay: lives above the frozen battlefield (engine stops
// ticking on game over, so the last frame stays exactly as it was).
export interface MatchSummaryChampion {
  id: string;
  heroId?: string;
  team: Team;
  kills: number;
  deaths: number;
  assists: number;
  level: number;
  gold: number;
}

export interface MatchSummary {
  winner: Team | null;
  gameState: string;
  durationMs: number;
  blueKills: number;
  redKills: number;
  blueDeaths: number;
  redDeaths: number;
  blueAssists: number;
  redAssists: number;
  blueTowersLost: number;
  redTowersLost: number;
  champions: MatchSummaryChampion[];
}

export interface RankedDelta {
  events: { promoted: boolean; demoted: boolean; placedNow: boolean; lpDelta: number; lpBefore: number; lpAfter: number };
  rating: { label: string; mmr: number; lp: number; mode?: string };
}

interface MatchEndScreenProps {
  victory: boolean;
  winner: Team | null;
  summary: MatchSummary | null;
  playerId: string;
  ranked?: RankedDelta | null;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

export const MatchEndScreen: React.FC<MatchEndScreenProps> = ({
  victory,
  winner,
  summary,
  playerId,
  ranked = null,
  onPlayAgain,
  onMainMenu,
}) => {
  const winnerLabel = winner === Team.RED ? 'RED TEAM WINS' : winner === Team.BLUE ? 'BLUE TEAM WINS' : 'DRAW';
  const me = summary?.champions.find((c) => c.id === playerId) ?? null;
  const myTeam: Team = me?.team ?? Team.BLUE;
  const teamKills = myTeam === Team.BLUE ? summary?.blueKills ?? 0 : summary?.redKills ?? 0;
  const foeKills = myTeam === Team.BLUE ? summary?.redKills ?? 0 : summary?.blueKills ?? 0;
  const towersDown = myTeam === Team.BLUE ? summary?.redTowersLost ?? 0 : summary?.blueTowersLost ?? 0;
  const towersLost = myTeam === Team.BLUE ? summary?.blueTowersLost ?? 0 : summary?.redTowersLost ?? 0;

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-700 bg-slate-900/90 p-8 text-center shadow-2xl"
      >
        {/* Result glow */}
        <div
          className={`pointer-events-none absolute -top-24 left-1/2 h-64 w-[36rem] -translate-x-1/2 rounded-full blur-[100px] animate-pulse ${
            victory ? 'bg-emerald-500/25' : 'bg-red-600/20'
          }`}
        />

        <div className={victory ? 'relative text-emerald-400' : 'relative text-red-400'}>
          {victory ? <Trophy className="w-20 h-20 mx-auto mb-3" /> : <Skull className="w-20 h-20 mx-auto mb-3" />}
          <h2 className="text-7xl font-black uppercase italic tracking-tighter text-white">
            {victory ? 'VICTORY' : 'DEFEAT'}
          </h2>
          <p className={`mt-2 font-mono text-sm font-bold uppercase tracking-widest ${victory ? 'text-emerald-300' : 'text-red-300'}`}>
            {winnerLabel}
          </p>
        </div>

        <div className="relative mt-6 grid grid-cols-2 gap-3 text-left sm:grid-cols-4">
          <div className="rounded-xl bg-slate-800/80 p-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Duration</div>
            <div className="font-mono text-xl font-bold text-white">{formatDuration(summary?.durationMs ?? 0)}</div>
          </div>
          <div className="rounded-xl bg-slate-800/80 p-3">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Your K / D / A</div>
            <div className="font-mono text-xl font-bold text-white">
              {me ? `${me.kills} / ${me.deaths} / ${me.assists}` : '—'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-800/80 p-3">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              <Swords className="w-3 h-3" /> Team kills
            </div>
            <div className="font-mono text-xl font-bold">
              <span className="text-blue-400">{teamKills}</span>
              <span className="text-slate-500"> – </span>
              <span className="text-red-400">{foeKills}</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-800/80 p-3">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              <Shield className="w-3 h-3" /> Towers
            </div>
            <div className="font-mono text-xl font-bold">
              <span className="text-emerald-400">{towersDown}</span>
              <span className="text-slate-500"> / </span>
              <span className="text-slate-400">{towersLost}</span>
            </div>
          </div>
        </div>
        {me && (
          <p className="relative mt-3 font-mono text-xs uppercase tracking-widest text-slate-500">
            {me.heroId ?? 'hero'} · level {me.level} · {me.gold}g earned
          </p>
        )}

        {ranked && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="relative mt-4 rounded-2xl border border-violet-500/40 bg-violet-950/40 px-4 py-3"
          >
            <div className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
              {ranked.rating.mode === 'RANKED_TEAM' ? 'Ranked Team' : 'Ranked Solo'}
            </div>
            <div className="flex items-center justify-center gap-3 mt-1">
              <span className="font-black uppercase italic text-white">{ranked.rating.label}</span>
              <span className={`font-mono font-bold tabular-nums ${ranked.events.lpDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {ranked.events.lpDelta >= 0 ? '+' : ''}{ranked.events.lpDelta} LP
              </span>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {ranked.events.lpBefore} → {ranked.events.lpAfter}
              </span>
            </div>
            {(ranked.events.promoted || ranked.events.demoted || ranked.events.placedNow) && (
              <motion.div
                initial={{ scale: 0.8 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.9, type: 'spring', stiffness: 300, damping: 18 }}
                className={`mt-1 text-sm font-black uppercase tracking-widest ${
                  ranked.events.promoted || ranked.events.placedNow ? 'text-amber-300' : 'text-red-400'
                }`}
              >
                {ranked.events.placedNow ? 'Placed!' : ranked.events.promoted ? 'Promotion!' : 'Demotion'}
              </motion.div>
            )}
          </motion.div>
        )}

        <div className="relative mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            onClick={onPlayAgain}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-8 py-4 font-bold uppercase tracking-widest transition-all hover:bg-emerald-500 active:scale-95"
          >
            <RotateCcw className="w-5 h-5" /> Play Again
          </button>
          <button
            onClick={onMainMenu}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800 px-8 py-4 font-bold uppercase tracking-widest transition-all hover:bg-slate-700 active:scale-95"
          >
            <Home className="w-5 h-5" /> Main Menu
          </button>
        </div>
      </motion.div>
    </div>
  );
};
