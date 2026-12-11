import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, Swords, History, Crown, Play, X, Check, ChevronLeft, Timer, Users, Plus, Trash2 } from 'lucide-react';
import { socket } from '../socket';
import { getPlayerKey, getPlayerName, setPlayerName, getFriends, addFriend, removeFriend } from '../game/identity';
import { RankBadge } from './RankBadge';
import { HEROES } from '../game/types';

interface RatingData {
  mmr: number;
  lp: number;
  tier: string;
  division: number;
  wins: number;
  losses: number;
  placementsDone: number;
  placed: boolean;
  streak: number;
  label: string;
}

interface HistoryEntry {
  matchId: string;
  playedAt: number;
  mode: string;
  winner: string;
  durationMs: number;
  team: string;
  won: boolean;
  heroId: string | null;
  role: string | null;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  mmrBefore: number | null;
  mmrAfter: number | null;
  lpBefore: number | null;
  lpAfter: number | null;
}

interface BoardEntry {
  rank: number;
  playerKey: string;
  name: string;
  label: string;
  tier: string;
  division: number;
  mmr: number;
  lp: number;
  wins: number;
  losses: number;
  winRate: number;
  games: number;
}

interface RewardEntry {
  seasonId: string;
  mode: string;
  tier: string;
  division: number;
  label: string;
  grantedAt: number;
}

interface ProfilePayload {
  name: string;
  season: string;
  region: string;
  rating: RatingData;
  ratingTeam: RatingData;
  rewards: RewardEntry[];
  history: HistoryEntry[];
  board: BoardEntry[];
  placementGames: number;
}

interface RankedHubProps {
  onBack: () => void;
  onAssignedLobby: () => void;
}

type Tab = 'play' | 'history' | 'board';

function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const RankedHub: React.FC<RankedHubProps> = ({ onBack, onAssignedLobby }) => {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [tab, setTab] = useState<Tab>('play');
  const [name, setName] = useState(getPlayerName());
  const [queue, setQueue] = useState<{ position: number; size: number } | null>(null);
  const [queueTime, setQueueTime] = useState(0);
  const [pending, setPending] = useState<{ matchId: string; deadline: number; players: { name: string }[] } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'won' | 'lost'>('all');
  const [heroFilter, setHeroFilter] = useState<string>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'RANKED_SOLO' | 'RANKED_TEAM'>('all');
  const [queueMode, setQueueMode] = useState<'solo' | 'team'>('solo');
  const [teamCode, setTeamCode] = useState('');
  const [boardScope, setBoardScope] = useState<'seasonal' | 'global' | 'friends' | 'regional'>('seasonal');
  const [board, setBoard] = useState<BoardEntry[] | null>(null);
  const [friends, setFriends] = useState<string[]>(() => getFriends());
  const [friendInput, setFriendInput] = useState('');

  useEffect(() => {
    socket.emit('ranked_identify', { playerKey: getPlayerKey(), name: getPlayerName() });
    const onProfile = (d: ProfilePayload) => setData(d);
    const onQueue = (q: { position: number; size: number }) => {
      setQueue(q.position > 0 ? q : null);
      if (q.position > 0) setNotice(null);
    };
    const onFound = (m: { matchId: string; deadline: number; players: { name: string }[] }) => {
      setQueue(null);
      setPending(m);
    };
    const onFailed = (d: { message?: string; requeued?: boolean }) => {
      setPending(null);
      setNotice(d.message ?? 'Match cancelled.');
      socket.emit('ranked_profile');
    };
    const onAssigned = () => {
      setPending(null);
      setQueue(null);
      onAssignedLobby();
    };
    const onBoard = (d: { scope: string; board: BoardEntry[] }) => {
      if (d && Array.isArray(d.board)) setBoard(d.board);
    };
    const onTeamLobby = () => {
      onAssignedLobby();
    };
    socket.on('ranked_profile', onProfile);
    socket.on('ranked_queue_update', onQueue);
    socket.on('ranked_match_found', onFound);
    socket.on('ranked_match_failed', onFailed);
    socket.on('ranked_assigned', onAssigned);
    socket.on('ranked_board', onBoard);
    socket.on('lobby_created', onTeamLobby);
    socket.on('lobby_updated', onTeamLobby);
    const tick = setInterval(() => {
      setNow(Date.now());
      setQueueTime((t) => t + 1);
    }, 1000);
    return () => {
      socket.off('ranked_profile', onProfile);
      socket.off('ranked_queue_update', onQueue);
      socket.off('ranked_match_found', onFound);
      socket.off('ranked_match_failed', onFailed);
      socket.off('ranked_assigned', onAssigned);
      socket.off('ranked_board', onBoard);
      socket.off('lobby_created', onTeamLobby);
      socket.off('lobby_updated', onTeamLobby);
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Board scope is server-resolved (seasonal/global/friends/regional).
  useEffect(() => {
    if (tab !== 'board') return;
    setBoard(null);
    socket.emit('ranked_board', { scope: boardScope, keys: boardScope === 'friends' ? getFriends() : [] });
  }, [tab, boardScope]);

  const startQueue = () => {
    setQueueTime(0);
    socket.emit('ranked_queue_join');
  };

  const createTeamLobby = () => {
    socket.emit('ranked_team_create', { playerName: name.trim() || getPlayerName() });
  };

  const joinTeamLobby = () => {
    if (!teamCode.trim()) return;
    socket.emit('join_lobby', { lobbyId: teamCode.trim().toUpperCase(), playerName: name.trim() || getPlayerName() });
  };

  const filteredHistory = useMemo(() => {
    if (!data) return [];
    return data.history.filter((h) => {
      if (filter === 'won' && !h.won) return false;
      if (filter === 'lost' && h.won) return false;
      if (heroFilter !== 'all' && h.heroId !== heroFilter) return false;
      if (modeFilter !== 'all' && h.mode !== modeFilter) return false;
      return true;
    });
  }, [data, filter, heroFilter, modeFilter]);

  const heroStats = useMemo(() => {
    const map = new Map<string, { games: number; wins: number }>();
    for (const h of data?.history ?? []) {
      if (!h.heroId) continue;
      const e = map.get(h.heroId) ?? { games: 0, wins: 0 };
      e.games++;
      if (h.won) e.wins++;
      map.set(h.heroId, e);
    }
    return [...map.entries()].sort((a, b) => b[1].games - a[1].games).slice(0, 3);
  }, [data]);

  const r = queueMode === 'solo' ? data?.rating : data?.ratingTeam;
  const games = (r?.wins ?? 0) + (r?.losses ?? 0);
  const winRate = games > 0 ? Math.round(((r?.wins ?? 0) / games) * 100) : 0;
  const shownBoard = board ?? data?.board ?? [];

  return (
    <div className="flex flex-col h-full w-full p-4 sm:p-6 gap-4 overflow-hidden max-w-6xl mx-auto">
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="p-2 rounded-xl bg-slate-900/70 border border-slate-700 text-slate-400 hover:text-white transition-colors" title="Back to menu">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tighter text-white leading-none">
              Ranked <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-violet-400">Solo</span>
            </h2>
            <p className="text-slate-400 font-mono tracking-widest uppercase text-[10px] sm:text-xs mt-1">
              {data ? `Season ${data.season}` : 'Connecting…'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={name}
            maxLength={24}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              setPlayerName(name.trim() || getPlayerName());
              socket.emit('ranked_identify', { playerKey: getPlayerKey(), name: name.trim() || getPlayerName() });
            }}
            className="bg-slate-900/70 border border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-200 w-36 sm:w-44 outline-none focus:border-violet-500/60"
            title="Display name"
          />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 shrink-0">
        {([
          { id: 'play', label: 'Play', Icon: Play },
          { id: 'history', label: 'History', Icon: History },
          { id: 'board', label: 'Leaderboard', Icon: Crown },
        ] as { id: Tab; label: string; Icon: typeof Play }[]).map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest border transition-all ${
              tab === id ? 'border-violet-500 bg-violet-500/15 text-violet-200' : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="shrink-0 text-center text-xs font-mono uppercase tracking-widest text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2">
          {notice}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === 'play' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              {(['solo', 'team'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setQueueMode(m)}
                  className={`flex-1 py-2.5 rounded-xl text-xs font-bold uppercase tracking-widest border transition-all ${
                    queueMode === m
                      ? 'border-violet-500 bg-violet-500/15 text-violet-200'
                      : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m === 'solo' ? 'Ranked Solo (queue)' : 'Ranked Team (premade)'}
                </button>
              ))}
            </div>
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
            {/* Profile card */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit">
              <div className="flex items-center gap-4">
                <RankBadge tier={r?.tier ?? ''} division={r?.division ?? -1} size="lg" />
                <div>
                  <div className="text-xl font-black uppercase italic text-white">{r?.label ?? '…'}</div>
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">{Math.round(r?.mmr ?? 0)} MMR</div>
                </div>
              </div>
              {r && !r.placed ? (
                <div>
                  <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                    <span>Placements</span>
                    <span className="tabular-nums">{r.placementsDone} / {data?.placementGames ?? 10}</span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-violet-500" style={{ width: `${(r.placementsDone / (data?.placementGames ?? 10)) * 100}%` }} />
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                    <span>League Points</span>
                    <span className="tabular-nums">{r?.lp ?? 0} LP</span>
                  </div>
                  <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, r?.lp ?? 0)}%` }} />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-slate-950/60 rounded-xl p-2">
                  <div className="text-lg font-black text-emerald-400 tabular-nums">{r?.wins ?? 0}</div>
                  <div className="text-[9px] uppercase tracking-widest text-slate-500">Wins</div>
                </div>
                <div className="bg-slate-950/60 rounded-xl p-2">
                  <div className="text-lg font-black text-red-400 tabular-nums">{r?.losses ?? 0}</div>
                  <div className="text-[9px] uppercase tracking-widest text-slate-500">Losses</div>
                </div>
                <div className="bg-slate-950/60 rounded-xl p-2">
                  <div className="text-lg font-black text-slate-200 tabular-nums">{winRate}%</div>
                  <div className="text-[9px] uppercase tracking-widest text-slate-500">Win rate</div>
                </div>
              </div>
              {!!r?.streak && (
                <div className={`text-center text-[11px] font-bold uppercase tracking-widest ${r.streak > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {r.streak > 0 ? `${r.streak} win streak` : `${-r.streak} loss streak`}
                </div>
              )}
              {(data?.rewards?.length ?? 0) > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Season rewards</div>
                  <div className="flex gap-2 flex-wrap">
                    {(data?.rewards ?? []).slice(0, 6).map((rw, i) => (
                      <div key={`${rw.seasonId}-${rw.mode}-${i}`} title={`${rw.seasonId} · ${rw.mode === 'RANKED_TEAM' ? 'Team' : 'Solo'} · ${rw.label}`}>
                        <RankBadge tier={rw.tier} division={rw.division} size="sm" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {heroStats.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Top heroes</div>
                  {heroStats.map(([id, s]) => {
                    const hero = HEROES.find((h) => h.id === id);
                    return (
                      <div key={id} className="flex justify-between text-xs text-slate-300">
                        <span style={{ color: hero?.color }}>{hero?.name ?? id}</span>
                        <span className="font-mono tabular-nums">{s.wins}W / {s.games - s.wins}L</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Queue / team panel */}
            {queueMode === 'team' ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center gap-4 min-h-[280px]">
                <Users className="w-12 h-12 text-fuchsia-400/80" />
                <p className="text-sm text-slate-400 text-center max-w-sm">
                  Premade lobby with friends. Needs an even roster of 4+ — teams split by solo MMR at start. Rated separately from solo.
                </p>
                <button
                  onClick={createTeamLobby}
                  className="flex items-center gap-2 px-8 py-4 rounded-2xl bg-fuchsia-600 hover:bg-fuchsia-500 font-black uppercase tracking-widest text-sm shadow-lg shadow-fuchsia-500/30 transition-all active:scale-95"
                >
                  <Plus className="w-5 h-5" /> Create team lobby
                </button>
                <div className="flex gap-2 w-full max-w-xs">
                  <input
                    value={teamCode}
                    onChange={(e) => setTeamCode(e.target.value.toUpperCase())}
                    placeholder="LOBBY CODE"
                    maxLength={12}
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 font-mono text-sm tracking-widest text-center outline-none focus:border-fuchsia-500/60 uppercase"
                  />
                  <button
                    onClick={joinTeamLobby}
                    className="px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 font-bold uppercase tracking-widest text-xs transition-all"
                  >
                    Join
                  </button>
                </div>
              </div>
            ) : (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center gap-4 min-h-[280px]">
              <Trophy className="w-12 h-12 text-amber-400/80" />
              {queue ? (
                <>
                  <div className="text-center">
                    <div className="text-2xl font-black uppercase italic text-white tabular-nums">
                      {formatDuration(queueTime * 1000)}
                    </div>
                    <div className="text-[11px] font-mono uppercase tracking-widest text-slate-400 mt-1 tabular-nums">
                      Position {queue.position} · {queue.size} in queue
                    </div>
                  </div>
                  <div className="w-48 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-violet-500 animate-pulse" style={{ width: '60%' }} />
                  </div>
                  <button
                    onClick={() => {
                      socket.emit('ranked_queue_leave');
                      setQueue(null);
                    }}
                    className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-red-900/60 hover:bg-red-900 border border-red-800 font-bold uppercase tracking-widest text-xs transition-all"
                  >
                    <X className="w-4 h-4" /> Leave queue
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm text-slate-400 text-center max-w-sm">
                    Queue up solo. Matches form from real players near your MMR — the range widens the longer you wait.
                  </p>
                  <button
                    onClick={startQueue}
                    className="flex items-center gap-2 px-8 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 font-black uppercase tracking-widest text-sm shadow-lg shadow-emerald-500/30 transition-all active:scale-95"
                  >
                    <Swords className="w-5 h-5" /> Play ranked
                  </button>
                </>
              )}
            </div>
            )}
          </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-3">
            <div className="flex gap-2 flex-wrap">
              {(['all', 'won', 'lost'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-widest border transition-colors ${
                    filter === f ? 'border-blue-500 bg-blue-500/15 text-blue-200' : 'border-slate-800 text-slate-500'
                  }`}
                >
                  {f}
                </button>
              ))}
              <span className="w-px bg-slate-800 mx-1" />
              {(['all', 'RANKED_SOLO', 'RANKED_TEAM'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setModeFilter(m)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-widest border transition-colors ${
                    modeFilter === m ? 'border-violet-500 bg-violet-500/15 text-violet-200' : 'border-slate-800 text-slate-500'
                  }`}
                >
                  {m === 'all' ? 'both' : m === 'RANKED_SOLO' ? 'solo' : 'team'}
                </button>
              ))}
              <select
                value={heroFilter}
                onChange={(e) => setHeroFilter(e.target.value)}
                className="bg-slate-900 border border-slate-700 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-300 outline-none"
              >
                <option value="all">All heroes</option>
                {HEROES.map((h) => (
                  <option key={h.id} value={h.id}>{h.name}</option>
                ))}
              </select>
            </div>
            {filteredHistory.length === 0 ? (
              <div className="text-center text-slate-500 text-sm py-16">
                No matches yet — your ranked history will appear here.
              </div>
            ) : (
              filteredHistory.map((h) => {
                const hero = HEROES.find((x) => x.id === h.heroId);
                return (
                  <div
                    key={h.matchId}
                    className={`grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_1fr_1fr_auto] items-center gap-3 sm:gap-4 bg-slate-900/60 border rounded-2xl px-4 py-3 ${
                      h.won ? 'border-emerald-800/50' : 'border-red-900/50'
                    }`}
                  >
                    <span className={`text-xs font-black uppercase tracking-widest ${h.won ? 'text-emerald-400' : 'text-red-400'}`}>
                      {h.won ? 'Win' : 'Loss'}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate" style={{ color: hero?.color ?? '#e2e8f0' }}>
                        {hero?.name ?? 'Unknown'}{h.role ? <span className="text-slate-500 font-mono text-xs"> · {h.role}</span> : null}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {new Date(h.playedAt).toLocaleDateString()} · {formatDuration(h.durationMs)} · {h.mode}
                      </div>
                    </div>
                    <div className="hidden sm:block text-xs font-mono tabular-nums text-slate-300">
                      {h.kills} / {h.deaths} / {h.assists} · {h.gold}g
                    </div>
                    <div className="text-right text-xs font-mono tabular-nums">
                      {h.mmrAfter !== null && h.mmrBefore !== null && (
                        <div className={h.mmrAfter >= h.mmrBefore ? 'text-emerald-400' : 'text-red-400'}>
                          {h.mmrAfter >= h.mmrBefore ? '+' : ''}{Math.round(h.mmrAfter - h.mmrBefore)} MMR
                        </div>
                      )}
                      {h.lpAfter !== null && h.lpBefore !== null && (
                        <div className="text-slate-400">{h.lpBefore} → {h.lpAfter} LP</div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'board' && (
          <div className="space-y-3">
            <div className="flex gap-2 flex-wrap">
              {(['seasonal', 'global', 'friends', 'regional'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setBoardScope(s)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-widest border transition-colors ${
                    boardScope === s ? 'border-amber-500 bg-amber-500/15 text-amber-200' : 'border-slate-800 text-slate-500'
                  }`}
                  title={
                    s === 'seasonal' ? 'This season, solo queue' :
                    s === 'global' ? 'Career peak MMR across seasons' :
                    s === 'friends' ? 'Saved friend keys only' :
                    `This server region (${data?.region ?? '…'})`
                  }
                >
                  {s}
                </button>
              ))}
            </div>
            {boardScope === 'friends' && (
              <div className="flex gap-2">
                <input
                  value={friendInput}
                  onChange={(e) => setFriendInput(e.target.value)}
                  placeholder="Friend player key"
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 font-mono text-xs outline-none focus:border-amber-500/60"
                />
                <button
                  onClick={() => {
                    const list = addFriend(friendInput);
                    setFriends(list);
                    setFriendInput('');
                    socket.emit('ranked_board', { scope: 'friends', keys: list });
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold uppercase tracking-widest transition-all"
                >
                  Add
                </button>
              </div>
            )}
            {boardScope === 'friends' && friends.length > 0 && (
              <div className="flex gap-1.5 flex-wrap">
                {friends.map((k) => (
                  <span key={k} className="flex items-center gap-1 text-[10px] font-mono bg-slate-800 rounded-full px-2 py-1 text-slate-400">
                    {k.slice(0, 8)}…
                    <button
                      onClick={() => {
                        const list = removeFriend(k);
                        setFriends(list);
                        socket.emit('ranked_board', { scope: 'friends', keys: list });
                      }}
                      className="hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {shownBoard.length === 0 ? (
              <div className="text-center text-slate-500 text-sm py-16">
                {boardScope === 'friends'
                  ? 'No friends on the board — add keys above to compare.'
                  : 'No ranked players here yet — be the first on the board.'}
              </div>
            ) : (
              shownBoard.map((b) => (
                <div key={b.playerKey} className="grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_auto_1fr_auto_auto] items-center gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl px-4 py-2.5">
                  <span className="font-black font-mono text-slate-500 w-8 tabular-nums">#{b.rank}</span>
                  <span className="hidden sm:block"><RankBadge tier={b.tier} division={b.division} size="sm" /></span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-100 truncate">{b.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{b.label}</div>
                  </div>
                  <div className="text-xs font-mono text-amber-300 tabular-nums">{b.lp} LP</div>
                  <div className="hidden sm:block text-[11px] font-mono text-slate-400 tabular-nums">
                    {Math.round(b.winRate * 100)}% · {b.games}g
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Accept modal */}
      <AnimatePresence>
        {pending && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-sm bg-slate-900 border border-emerald-600/50 rounded-3xl p-6 text-center space-y-4 shadow-[0_0_60px_rgba(16,185,129,0.25)]"
            >
              <div className="flex items-center justify-center gap-2 text-emerald-400">
                <Swords className="w-6 h-6" />
                <span className="text-xs font-black uppercase tracking-widest">Match found</span>
              </div>
              <div className="text-5xl font-black tabular-nums text-white">
                {Math.max(0, Math.ceil((pending.deadline - now) / 1000))}s
              </div>
              <div className="text-xs text-slate-400">
                {pending.players.map((p) => p.name).join(' · ')}
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    socket.emit('ranked_accept', { matchId: pending.matchId });
                    setPending(null);
                  }}
                  className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 font-black uppercase tracking-widest text-xs transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  <Check className="w-4 h-4" /> Accept
                </button>
                <button
                  onClick={() => {
                    socket.emit('ranked_decline', { matchId: pending.matchId });
                    setPending(null);
                  }}
                  className="flex-1 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700 font-black uppercase tracking-widest text-xs transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  <X className="w-4 h-4" /> Decline
                </button>
              </div>
              <div className="flex items-center justify-center gap-1 text-[10px] font-mono uppercase tracking-widest text-slate-500">
                <Timer className="w-3 h-3" /> Declining returns others to queue
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
