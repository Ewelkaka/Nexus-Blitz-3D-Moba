import React from 'react';
import { Swords, TowerControl, Diamond } from 'lucide-react';
import { GameEngine } from '../game/engine';
import { EntityType, GameState, Team } from '../game/types';

interface TopBarProps {
  engine: GameEngine;
}

function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function NexusBar({ engine, team }: { engine: GameEngine; team: Team }) {
  const nexus = Array.from(engine.entities.values()).find(
    (e) => e.type === EntityType.NEXUS && e.team === team
  );
  const pct = nexus ? Math.max(0, (nexus.health / nexus.maxHealth) * 100) : 0;
  const dead = !nexus || nexus.isDead;
  const ally = team === Team.BLUE;
  return (
    <div className="flex items-center gap-1.5" title={`${ally ? 'Blue' : 'Red'} Nexus: ${nexus ? Math.max(0, Math.ceil(nexus.health)) : 0} HP`}>
      <Diamond className={`w-3 h-3 ${dead ? 'text-slate-600' : ally ? 'text-blue-400' : 'text-red-400'}`} />
      <div className="w-14 sm:w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
        <div
          className={`h-full rounded-full transition-all ${dead ? 'bg-slate-700' : ally ? 'bg-blue-500' : 'bg-red-500'}`}
          style={{ width: `${dead ? 100 : pct}%` }}
        />
      </div>
    </div>
  );
}

// Top match status bar: all values read live from the engine (the App
// re-renders on its 100ms tick, so no local timers are needed here).
export const TopBar: React.FC<TopBarProps> = ({ engine }) => {
  const champions = Array.from(engine.entities.values()).filter((e) => e.type === EntityType.CHAMPION);
  const kills = (team: Team) => champions.filter((c) => c.team === team).reduce((s, c) => s + c.kills, 0);
  const blueKills = kills(Team.BLUE);
  const redKills = kills(Team.RED);
  const timeMs = (engine.gameOverAt || Date.now()) - engine.gameStartTime;
  const status = engine.gameState === GameState.IN_GAME
    ? 'LIVE'
    : engine.gameState === GameState.VICTORY || engine.gameState === GameState.DEFEAT
      ? 'ENDED'
      : engine.gameState;

  return (
    <div className="absolute top-0 left-0 right-0 p-2 sm:p-4 flex justify-center items-start pointer-events-none z-20">
      <div className="bg-slate-900/85 px-3 sm:px-5 py-2 rounded-2xl border border-slate-700/80 backdrop-blur-md shadow-xl flex items-center gap-3 sm:gap-5">
        {/* Blue side */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
            <span className="text-sm sm:text-base font-black font-mono text-blue-300">{blueKills}</span>
          </div>
          <span className="text-[10px] sm:text-xs font-bold font-mono text-yellow-400/90">{engine.gold[Team.BLUE]}g</span>
          <div className="hidden sm:flex items-center gap-1 text-slate-400" title="Blue towers lost">
            <TowerControl className="w-3.5 h-3.5" />
            <span className="text-[11px] font-mono font-bold">{engine.towersDestroyed[Team.BLUE]}</span>
          </div>
        </div>

        <div className="w-px h-8 bg-slate-700/60" />

        {/* Center: timer + nexus status */}
        <div className="flex flex-col items-center gap-1">
          <div className="flex items-center gap-2">
            <span className="relative flex h-1.5 w-1.5">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${status === 'LIVE' ? 'bg-emerald-400' : 'bg-slate-500'}`} />
              <span className={`relative inline-flex rounded-full h-1.5 w-1.5 ${status === 'LIVE' ? 'bg-emerald-500' : 'bg-slate-500'}`} />
            </span>
            <span className="text-xs sm:text-sm font-mono font-bold text-slate-200 tabular-nums">{formatTime(timeMs)}</span>
            <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded ${status === 'LIVE' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-slate-700/50 text-slate-400'}`}>
              {status}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <NexusBar engine={engine} team={Team.BLUE} />
            <Swords className="w-3 h-3 text-slate-600" />
            <NexusBar engine={engine} team={Team.RED} />
          </div>
        </div>

        <div className="w-px h-8 bg-slate-700/60" />

        {/* Red side */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:flex items-center gap-1 text-slate-400" title="Red towers lost">
            <TowerControl className="w-3.5 h-3.5" />
            <span className="text-[11px] font-mono font-bold">{engine.towersDestroyed[Team.RED]}</span>
          </div>
          <span className="text-[10px] sm:text-xs font-bold font-mono text-yellow-400/90">{engine.gold[Team.RED]}g</span>
          <div className="flex items-center gap-1.5">
            <span className="text-sm sm:text-base font-black font-mono text-red-300">{redKills}</span>
            <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
          </div>
        </div>
      </div>
    </div>
  );
};
