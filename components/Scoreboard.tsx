import React from 'react';
import { Sword, Zap, Ghost, Shield, Target, Coins } from 'lucide-react';
import { Entity, EntityType, Team, HEROES } from '../game/types';
import { GameEngine } from '../game/engine';
import { ItemIcon } from './ItemIcon';

interface ScoreboardProps {
  engine: GameEngine;
  entities: Entity[];
  onClose: () => void;
}

const HERO_CLASS_ICON: { [key: string]: React.ReactNode } = {
  warrior: <Sword className="w-4 h-4" />,
  mage: <Zap className="w-4 h-4" />,
  assassin: <Ghost className="w-4 h-4" />,
  tank: <Shield className="w-4 h-4" />,
  ranger: <Target className="w-4 h-4" />,
};

const ChampionRow: React.FC<{ engine: GameEngine; champ: Entity; isSelf: boolean }> = ({ engine, champ, isSelf }) => {
  const hero = HEROES.find((h) => h.id === champ.heroId);
  const icon = HERO_CLASS_ICON[String(hero?.class ?? '').toLowerCase()] ?? <Sword className="w-4 h-4" />;
  const respawnIn = engine.getRespawnRemaining(champ);
  return (
    <div
      className={`flex items-center gap-2 sm:gap-3 p-1.5 sm:p-2 rounded-lg border-b border-slate-800/60 ${isSelf ? 'bg-blue-500/10 ring-1 ring-blue-500/40' : ''} ${champ.isDead ? 'opacity-75' : ''}`}
    >
      <div
        className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 ${champ.isDead ? 'grayscale' : ''}`}
        style={{
          backgroundColor: `${hero?.color ?? '#64748b'}18`,
          color: hero?.color ?? '#94a3b8',
          borderColor: `${hero?.color ?? '#64748b'}50`,
        }}
        title={hero ? `${hero.name} — ${hero.class}` : champ.heroId}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-bold text-slate-100 truncate">{hero?.name ?? champ.heroId ?? 'Champion'}</div>
        <div className="text-[10px] font-mono text-slate-500">Lvl {champ.level}</div>
      </div>
      <div className="text-xs font-mono font-bold tabular-nums shrink-0" title="Kills / Deaths / Assists">
        <span className="text-emerald-400">{champ.kills}</span>
        <span className="text-slate-600">/</span>
        <span className="text-red-400">{champ.deaths}</span>
        <span className="text-slate-600">/</span>
        <span className="text-sky-300">{champ.assists}</span>
      </div>
      <div className="hidden sm:flex items-center gap-1 text-[11px] font-mono text-yellow-400/90 w-14 shrink-0" title="Total gold earned">
        <Coins className="w-3 h-3" />
        <span className="tabular-nums">{champ.totalGoldEarned}</span>
      </div>
      <div className="hidden md:flex gap-0.5 shrink-0" title="Items">
        {Array.from({ length: 6 }).map((_, i) => {
          const item = (champ.items ?? [])[i];
          return (
            <div
              key={i}
              className="w-5 h-5 rounded bg-slate-950 border border-slate-800 flex items-center justify-center text-amber-200/80 p-0.5"
              title={item ? `${item.name} — ${item.description}` : 'Empty slot'}
            >
              {item ? <ItemIcon icon={item.icon} className="w-full h-full" /> : null}
            </div>
          );
        })}
      </div>
      <div className="w-12 text-right shrink-0">
        {champ.isDead ? (
          <span className="text-[10px] font-mono font-bold text-red-400 tabular-nums" title="Respawning">
            {respawnIn > 0 ? `${Math.ceil(respawnIn)}s` : 'DEAD'}
          </span>
        ) : (
          <span className="text-[10px] font-bold uppercase tracking-wide text-emerald-500">Alive</span>
        )}
      </div>
    </div>
  );
};

const TeamColumn: React.FC<{ engine: GameEngine; team: Team; members: Entity[] }> = ({ engine, team, members }) => {
  const ally = team === Team.BLUE;
  const totals = members.reduce(
    (s, c) => ({ k: s.k + c.kills, d: s.d + c.deaths, a: s.a + c.assists, g: s.g + c.totalGoldEarned }),
    { k: 0, d: 0, a: 0, g: 0 }
  );
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between mb-2">
        <h3 className={`font-black uppercase italic tracking-tight text-sm sm:text-base ${ally ? 'text-blue-400' : 'text-red-400'}`}>
          {ally ? 'Blue Team' : 'Red Team'}
        </h3>
        <span className="text-[11px] font-mono text-slate-400 tabular-nums">
          {totals.k} / {totals.d} / {totals.a}
        </span>
      </div>
      <div className="space-y-1">
        {members.map((c) => (
          <ChampionRow key={c.id} engine={engine} champ={c} isSelf={c.id === engine.playerID} />
        ))}
        {members.length === 0 && (
          <div className="text-xs text-slate-600 italic p-2">No champions</div>
        )}
      </div>
    </div>
  );
};

// TAB scoreboard: live data from the provided entity list (local engine in
// practice mode, server snapshots in multiplayer). Hold TAB to view.
export const Scoreboard: React.FC<ScoreboardProps> = ({ engine, entities, onClose }) => {
  const champions = entities.filter((e) => e.type === EntityType.CHAMPION);
  const blueTeam = champions.filter((c) => c.team === Team.BLUE);
  const redTeam = champions.filter((c) => c.team === Team.RED);

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 z-50 pointer-events-auto" onClick={onClose}>
      <div
        className="bg-slate-900/95 border border-slate-700/80 rounded-2xl p-4 sm:p-6 w-full max-w-4xl text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg sm:text-xl font-black uppercase italic tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-300 via-violet-300 to-blue-300">
            Scoreboard
          </h2>
          <kbd className="text-[10px] font-mono font-bold bg-slate-800 border border-slate-600 px-2 py-1 rounded text-slate-300">
            HOLD TAB
          </kbd>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
          <TeamColumn engine={engine} team={Team.BLUE} members={blueTeam} />
          <TeamColumn engine={engine} team={Team.RED} members={redTeam} />
        </div>
      </div>
    </div>
  );
};
