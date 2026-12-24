import React, { useState, useEffect, useCallback, useRef } from 'react';
import { GameEngine } from './game/engine';
import { BootScreen } from './BootScreen';

// 3D viewport loads lazily so a failure in the three.js stack can never
// blank the boot screen or the menu; load errors land on the view boundary.
// Explicit .tsx (same proven pattern as main.tsx importing './App.tsx').
// Single retry covers a transient dev chunk invalidation mid-navigation.
const GameCanvas = React.lazy(() =>
  import('./GameCanvas.tsx').catch(() =>
    new Promise((resolve) => setTimeout(resolve, 500)).then(() => import('./GameCanvas.tsx'))
  )
);
import { HUD } from './HUD';
import { ShopUI } from './components/ShopUI';
import { Scoreboard } from './components/Scoreboard';
import { TopBar } from './components/TopBar';
import { PingWheel } from './components/PingWheel';
import { MatchEndScreen } from './components/MatchEndScreen';
import type { MatchSummary } from './components/MatchEndScreen';
import { AudioSettings } from './components/AudioSettings';
import { QualitySettings } from './components/QualitySettings';
import { ChampionIntro, BossIntro } from './components/Cinematics';

// Draft screen carries its own three.js preview; keep it out of the main
// bundle so the boot/menu path stays light (same pattern as GameCanvas).
const HeroSelect = React.lazy(() => import('./HeroSelect.tsx'));
import { Lobby } from './components/Lobby';
import { Entity, Team, Hero, HEROES, GameState, PingType, Ping, AnnounceEvent, GAME_CONFIG, EntityType, AbilityType } from './game/types';
import { controls, CameraMode } from './game/controlSettings';
import { ControlSettings } from './components/ControlSettings';
import { RankedHub } from './components/RankedHub';
import { motion, AnimatePresence } from 'motion/react';
import { Trophy, Skull, Swords, Info, Wallet } from 'lucide-react';
import { soundManager, spatialMix } from './game/SoundManager';
import { heroSkinById } from './game/heroData';
import { socket, clearRejoinSession } from './socket';
import { PlayingViewGuard } from './WebGLFallback';

import { Chat } from './components/Chat';
import { predictRejection, shouldToast, TOAST_TEXT, ToastKind } from './game/toastPolicy';

declare global {
  interface Window {
    ethereum?: any;
  }
}

const engine = new GameEngine();

export default function App() {
  const [player, setPlayer] = useState<Entity | null>(null);
  const [gameState, setGameState] = useState<'boot' | 'menu' | 'hero-select' | 'lobby' | 'ranked' | 'playing' | 'victory' | 'defeat'>('boot');
  const [rankedUpdate, setRankedUpdate] = useState<{
    events: { promoted: boolean; demoted: boolean; placedNow: boolean; lpDelta: number; lpBefore: number; lpAfter: number };
    rating: { label: string; mmr: number; lp: number; mode?: string };
  } | null>(null);
  const [selectedHero, setSelectedHero] = useState<Hero | null>(null);
  const lastDraftRef = useRef<{ role?: string; skinId?: string; raceId?: string; enemyHeroId?: string }>({});
  const [matchSummary, setMatchSummary] = useState<MatchSummary | null>(null);
  const [matchId, setMatchId] = useState(0);
  const endShownRef = React.useRef(false);
  const [, setLastTick] = useState(0);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [showShop, setShowShop] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [cameraMode, setCameraMode] = useState<CameraMode>('locked');
  
  // Targeting State
  const [activeAbilityId, setActiveAbilityId] = useState<string | null>(null);
  // D21: advisory rejection toasts (client prediction; server decides).
  const [toasts, setToasts] = useState<{ id: number; kind: ToastKind }[]>([]);
  const toastHist = useRef<Record<string, number>>({});
  const toastId = useRef(0);

  // Ping State (G to aim, click map, pick type from the wheel)
  const [pingAimMode, setPingAimMode] = useState(false);
  const [pingPick, setPingPick] = useState<{ world: { x: number; y: number }; screen: { x: number; y: number } } | null>(null);

  // Audio + cinematics
  const [showSettings, setShowSettings] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [showQuality, setShowQuality] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  const [showBossIntro, setShowBossIntro] = useState(false);

  // Attack-move targeting mode (A + click)
  const [attackMoveMode, setAttackMoveMode] = useState(false);

  // Autoplay unlock: browsers require a user gesture before audio.
  useEffect(() => {
    const unlock = () => soundManager.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Music director: score follows the game state (boss mood wins in combat).
  useEffect(() => {
    if (gameState === 'boot' || gameState === 'menu') {
      soundManager.playMusic('menu');
      soundManager.stopAmbient();
    } else if (gameState === 'hero-select' || gameState === 'lobby' || gameState === 'ranked') {
      soundManager.playMusic('select');
      soundManager.stopAmbient();
    } else if (gameState === 'playing') {
      soundManager.playMusic('game');
      soundManager.startAmbient();
    }
    // victory/defeat stingers fire from the match-end handlers below.
  }, [gameState]);

  // Champion intro: once per match, non-blocking, skippable.
  useEffect(() => {
    if (gameState !== 'playing') {
      setShowIntro(false);
      return;
    }
    setShowIntro(true);
    const t = setTimeout(() => setShowIntro(false), 3500);
    return () => clearTimeout(t);
  }, [gameState, matchId]);

  // Boss intro cinematic (local engine event; server version bridged below).
  useEffect(() => {
    const off = engine.on('boss_intro', () => setShowBossIntro(true));
    return off;
  }, []);

  useEffect(() => {
    if (!showBossIntro) return;
    const t = setTimeout(() => setShowBossIntro(false), 3000);
    return () => clearTimeout(t);
  }, [showBossIntro]);

  // Game Loop Interval
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        setShowScoreboard(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const p = engine.entities.get(engine.playerID);
      if (p) {
        setPlayer({ ...p });
      }

      // Boss music takes over while the Rift Titan is engaged.
      if (gameState === 'playing') {
        const bossEngaged = Array.from(engine.entities.values()).some(
          (e) => e.type === EntityType.BOSS && !e.isDead && e.target
        );
        soundManager.playMusic(bossEngaged ? 'boss' : 'game');
      }

      setLastTick(Date.now());
    }, 100);

    const handleGameStateUpdate = (state: any) => {
      if (gameState === 'playing') {
        // Update local engine state with server state
        state.entities.forEach((serverEntity: any) => {
          const localEntity = engine.entities.get(serverEntity.id);
          if (localEntity) {
            // Save current pos for interpolation
            const currentPos = { ...localEntity.pos };
            Object.assign(localEntity, serverEntity);
            (localEntity as any).serverPos = { ...serverEntity.pos };
            localEntity.pos = currentPos; // Keep current pos, we will interpolate to serverPos
          } else {
            engine.entities.set(serverEntity.id, serverEntity);
            (serverEntity as any).serverPos = { ...serverEntity.pos };
          }
        });
        
        // Remove entities that no longer exist on server
        const serverEntityIds = new Set(state.entities.map((e: any) => e.id));
        for (const id of engine.entities.keys()) {
          if (!serverEntityIds.has(id)) {
            engine.entities.delete(id);
          }
        }

        engine.gold = state.gold;
        engine.gameState = state.gameState;
        engine.activeEvent = state.activeEvent;
        engine.activeEventEndTime = state.activeEventEndTime;
        if (Array.isArray(state.camps)) engine.monsterCamps = state.camps;
        if (Array.isArray(state.wards)) engine.wards = state.wards;
        
        // Update projectiles
        state.projectiles.forEach((serverProj: any) => {
          const localProj = engine.projectiles.find(p => p.id === serverProj.id);
          if (localProj) {
            const currentPos = { ...localProj.pos };
            Object.assign(localProj, serverProj);
            (localProj as any).serverPos = { ...serverProj.pos };
            localProj.pos = currentPos;
          } else {
            engine.projectiles.push(serverProj);
            (serverProj as any).serverPos = { ...serverProj.pos };
          }
        });

        // Remove projectiles that no longer exist on server
        const serverProjIds = new Set(state.projectiles.map((p: any) => p.id));
        engine.projectiles = engine.projectiles.filter(p => serverProjIds.has(p.id));

        // Play sounds (positional entries mix against our own camera)
        if (state.sounds) {
          state.sounds.forEach((s: any) => {
            if (typeof s.x === 'number' && typeof s.y === 'number') {
              const cx = engine.camera.x + GAME_CONFIG.VIEWPORT_WIDTH / 2;
              const cy = engine.camera.y + GAME_CONFIG.VIEWPORT_HEIGHT / 2;
              const { gain, pan } = spatialMix(s.x, s.y, cx, cy);
              if (gain > 0) soundManager.play(s.sound, s.volume * gain, { bus: s.bus ?? 'sfx', pan, rate: s.rate });
            } else {
              soundManager.play(s.sound, s.volume, { bus: s.bus ?? 'sfx', rate: s.rate });
            }
          });
        }
      }
    };

    socket.on('game_state_update', handleGameStateUpdate);

    // Authoritative match end in multiplayer: only the server declares it.
    const handleServerGameOver = (data: { winner: Team; summary: MatchSummary }) => {
      if (!engine.multiplayer || gameState !== 'playing' || endShownRef.current) return;
      endShownRef.current = true;
      setMatchSummary(data.summary);
      const mine = engine.entities.get(engine.playerID)?.team ?? Team.BLUE;
      const won = data.winner === mine;
      setActiveAbilityId(null);
      setIsPaused(false);
      setShowShop(false);
      setShowScoreboard(false);
      setPingAimMode(false);
      setPingPick(null);
      setGameState(won ? 'victory' : 'defeat');
      soundManager.playMusic('none');
      soundManager.stopAmbient();
      soundManager.playMotif(won ? 'victory' : 'defeat');
    };
    socket.on('game_over', handleServerGameOver);

    // Multiplayer HUD bridges: the server engine is the single source of
    // truth; clients only re-emit these locally for KillFeed/Announcements.
    const handleKillFeed = (data: unknown) => {
      if (engine.multiplayer) engine.emit('kill', data);
    };
    const handleAnnounce = (data: AnnounceEvent) => {
      if (engine.multiplayer) engine.emit('announce', data);
    };
    const handlePing = (data: Ping) => {
      if (!engine.multiplayer || !data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
      engine.addPing(data.x, data.y, data.type, data.fromId);
      soundManager.play('hit', 0.25);
    };
    const handleShopMessage = (data: { text?: string; type?: string }) => {
      if (engine.multiplayer && data && typeof data.text === 'string') engine.emit('message', data);
    };
    const handleLevelUp = (data: { entityId?: string; level?: number }) => {
      if (engine.multiplayer && data && typeof data.entityId === 'string') {
        engine.emit('level_up', data);
        if (data.entityId === engine.playerID) soundManager.play('levelUp', 0.7, { bus: 'voice' });
      }
    };
    const handleBossIntro = () => {
      if (engine.multiplayer) setShowBossIntro(true);
    };
    socket.on('kill_feed', handleKillFeed);
    socket.on('announce', handleAnnounce);
    socket.on('ping', handlePing);
    socket.on('shop_message', handleShopMessage);
    socket.on('level_up', handleLevelUp);
    socket.on('boss_intro', handleBossIntro);
    const handleRankedUpdate = (data: typeof rankedUpdate & { matchId: string }) => {
      if (!data || !data.events || !data.rating) return;
      setRankedUpdate({ events: data.events, rating: data.rating });
    };
    socket.on('ranked_update', handleRankedUpdate);

    return () => {
      clearInterval(interval);
      socket.off('game_state_update', handleGameStateUpdate);
      socket.off('game_over', handleServerGameOver);
      socket.off('kill_feed', handleKillFeed);
      socket.off('announce', handleAnnounce);
      socket.off('ping', handlePing);
      socket.off('shop_message', handleShopMessage);
      socket.off('level_up', handleLevelUp);
      socket.off('boss_intro', handleBossIntro);
      socket.off('ranked_update', handleRankedUpdate);
    };
  }, [gameState]);

  // Rejoin on transport drop (multiplayer only): the engine entity keeps
  // the old socket id server-side, so gameplay resumes from snapshots.
  // The singleton socket module owns disconnect/connect so view rerenders
  // cannot lose the transport listener.
  useEffect(() => {
    const onRejoinFailed = () => {
      clearRejoinSession();
      handleExitToMenu();
    };
    socket.on('rejoin_failed', onRejoinFailed);
    return () => {
      socket.off('rejoin_failed', onRejoinFailed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Local match end: single source of truth is the engine's one-shot event.
  // (In multiplayer the local engine never ticks, so this never self-fires.)
  useEffect(() => {
    const handleLocalGameOver = (data: { winner: Team; summary: MatchSummary }) => {
      if (engine.multiplayer || endShownRef.current) return;
      endShownRef.current = true;
      setMatchSummary(data.summary);
      const mine = engine.entities.get(engine.playerID)?.team ?? Team.BLUE;
      const won = data.winner === mine;
      setActiveAbilityId(null);
      setIsPaused(false);
      setShowShop(false);
      setShowScoreboard(false);
      setPingAimMode(false);
      setPingPick(null);
      setGameState(won ? 'victory' : 'defeat');
      soundManager.playMusic('none');
      soundManager.stopAmbient();
      soundManager.playMotif(won ? 'victory' : 'defeat');
    };
    const off = engine.on('game_over', handleLocalGameOver);
    return off;
  }, []);

  // Fresh match, fresh end-screen gate.
  useEffect(() => {
    if (gameState === 'playing') endShownRef.current = false;
  }, [gameState]);

  // Targeting modes only live while playing.
  useEffect(() => {
    if (gameState !== 'playing') {
      setAttackMoveMode(false);
      setActiveAbilityId(null);
    }
  }, [gameState]);

  // D20: a dead caster holds no aim — clear targeting modes on local
  // death so no stale indicator survives into the respawn. The server
  // rejects dead casts regardless; this is state cleanup only.
  useEffect(() => {
    const off = engine.on('kill', (data: { targetId: string }) => {
      if (data && data.targetId === engine.playerID) {
        setAttackMoveMode(false);
        setActiveAbilityId(null);
      }
    });
    return off;
  }, []);


  // Cast with range validation (targeted points clamp to ability range).
  const castAt = useCallback((key: string, x: number, y: number) => {
    let cx = x;
    let cy = y;
    const me = engine.entities.get(engine.playerID);
    const ab = (me?.abilities as any)?.[key];
    const range = ab?.data?.range ?? 0;
    if (me && range > 0) {
      const dx = x - me.pos.x;
      const dy = y - me.pos.y;
      const d = Math.hypot(dx, dy);
      if (d > range) {
        cx = me.pos.x + (dx / d) * range;
        cy = me.pos.y + (dy / d) * range;
      }
    }
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'ABILITY', data: { key, x: cx, y: cy, isWorld: true } });
    } else {
      engine.handleInput('ABILITY', { key, x: cx, y: cy, isWorld: true });
    }
  }, []);

  // D21: advisory rejection prediction. Shows a deduped toast when the
  // snapshot suggests the server will reject; NEVER blocks the attempt.
  const pushToast = useCallback((kind: ToastKind, slotKey: string) => {
    if (!shouldToast(toastHist.current, `${slotKey}:${kind}`, Date.now())) return;
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-2), { id, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2000);
  }, []);
  const maybeToast = useCallback((key: string) => {
    const me = engine.entities.get(engine.playerID);
    const ab = (me?.abilities as any)?.[key];
    if (!me || !ab) return;
    const kind = predictRejection({
      isDead: !!me.isDead, level: ab.level ?? 0, isSilenced: !!me.isSilenced,
      lastUsed: ab.lastUsed ?? 0, effectiveCooldown: engine.cooldownOf(me, ab.data.cooldown),
      mana: me.mana || 0, manaCost: ab.data.manaCost, now: Date.now(),
    });
    if (kind) pushToast(kind, key);
  }, [pushToast]);

  const handleAbility = useCallback((key: string) => {
    if (activeAbilityId === key) {
      setActiveAbilityId(null);
      return;
    }
    // SELF-typed abilities fire instantly at the caster (D17: types are
    // truthful now — E dashes are SKILLSHOT, self-AoE/shields are SELF).
    const me = engine.entities.get(engine.playerID);
    const ab = (me?.abilities as any)?.[key];
    maybeToast(key);
    if (me && ab && ab.data.type === AbilityType.SELF) {
      castAt(key, me.pos.x, me.pos.y);
      return;
    }
    setAttackMoveMode(false);
    setActiveAbilityId(key);
  }, [activeAbilityId, castAt, maybeToast]);

  const handleCast = useCallback((x: number, y: number) => {
    if (activeAbilityId) {
      maybeToast(activeAbilityId);
      castAt(activeAbilityId, x, y);
      setActiveAbilityId(null);
    }
  }, [activeAbilityId, castAt, maybeToast]);

  const handleAttackMove = useCallback((x: number, y: number) => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'ATTACK_MOVE', data: { x, y, isWorld: true } });
    } else {
      engine.handleInput('ATTACK_MOVE', { x, y, isWorld: true });
    }
    setAttackMoveMode(false);
  }, []);

  const handleCancelAttackMove = useCallback(() => {
    setAttackMoveMode(false);
  }, []);

  const handleStop = useCallback(() => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'STOP', data: {} });
    } else {
      engine.handleInput('STOP', {});
    }
  }, []);

  const handleCancel = useCallback(() => {
    setActiveAbilityId(null);
  }, []);

  const handleUpgradeAbility = useCallback((key: string) => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'UPGRADE_ABILITY', data: { key } });
    } else {
      engine.upgradeAbility(key);
    }
  }, []);

  const handleToggleShop = useCallback(() => {
    setShowShop(prev => !prev);
  }, []);

  const handleCancelPing = useCallback(() => {
    setPingAimMode(false);
    setPingPick(null);
  }, []);

  const handlePingAim = useCallback((world: { x: number; y: number }, screen: { x: number; y: number }) => {
    setPingAimMode(false);
    setPingPick({ world, screen });
  }, []);

  const handleSendPing = useCallback((type: PingType) => {
    setPingPick((pick) => {
      if (pick) {
        if (engine.multiplayer) {
          // Server validates, rate-limits and echoes back to the lobby.
          socket.emit('ping', { x: pick.world.x, y: pick.world.y, type });
        } else {
          engine.addPing(pick.world.x, pick.world.y, type, engine.playerID);
          soundManager.play('hit', 0.25);
        }
      }
      return null;
    });
  }, []);

  const handleExitToMenu = useCallback(() => {
    engine.entities.clear();
    engine.projectiles = [];
    engine.pings = [];
    engine.wards = [];
    engine.aiControllers.clear();
    soundManager.stopAll();
    // Park the sim outside IN_GAME so no stray tick can run gameplay
    // after exit; the next engine.init() restores a fresh IN_GAME match.
    engine.gameState = GameState.MAIN_MENU;
    engine.winningTeam = null;
    engine.gameOverAt = 0;
    setGameState('menu');
  }, []);

  const handlePlayAgain = useCallback(() => {
    const heroId = selectedHero?.id ?? engine.entities.get(engine.playerID)?.heroId ?? 'valkyrie';
    engine.multiplayer = false;
    engine.playerID = 'player-1';
    engine.init(heroId, undefined, lastDraftRef.current.enemyHeroId);
    setMatchSummary(null);
    setMatchId((m) => m + 1);
    const p = engine.entities.get('player-1');
    if (p) {
      if (lastDraftRef.current.skinId) p.skinId = lastDraftRef.current.skinId;
      if (lastDraftRef.current.role) p.laneRole = lastDraftRef.current.role;
      setPlayer({ ...p });
    }
    setShowShop(false);
    setShowScoreboard(false);
    setIsPaused(false);
    setActiveAbilityId(null);
    setPingAimMode(false);
    setPingPick(null);
    setCameraMode('locked');
    setGameState('playing');
  }, [selectedHero]);

  const handleMainMenu = useCallback(() => {
    setIsPaused(false);
    setActiveAbilityId(null);
    setShowShop(false);
    setShowScoreboard(false);
    setPingAimMode(false);
    setPingPick(null);
    setMatchSummary(null);
    handleExitToMenu();
  }, [handleExitToMenu]);

  const handleBuyItem = useCallback((itemId: string) => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'BUY_ITEM', data: { itemId } });
    } else {
      engine.buyItem(itemId);
    }
  }, []);

  const handleSellItem = useCallback((itemIndex: number) => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'SELL_ITEM', data: { itemIndex } });
    } else {
      engine.sellItem(itemIndex);
    }
  }, []);

  const handleUseItem = useCallback((slot: number) => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'USE_ITEM', data: { slot } });
    } else {
      engine.useItem(slot);
    }
  }, []);

  const handleDodge = useCallback(() => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'DODGE', data: { x: engine.mousePos.x, y: engine.mousePos.y, isWorld: true } });
    } else {
      engine.dodge();
    }
  }, []);

  const handleWard = useCallback(() => {
    if (engine.multiplayer) {
      socket.emit('game_input', { type: 'WARD', data: { x: engine.mousePos.x, y: engine.mousePos.y, isWorld: true } });
    } else {
      engine.placeWard();
    }
  }, []);

  // Input Handling
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'Escape') {
        if (attackMoveMode || activeAbilityId) {
          handleCancelAttackMove();
          handleCancel();
          return;
        }
        if (pingAimMode || pingPick) {
          handleCancelPing();
          return;
        }
        if (showShop) {
          setShowShop(false);
        } else if (gameState === 'playing') {
          setIsPaused(prev => !prev);
        }
      }
      if (isPaused) return;

      if (['q', 'w', 'e', 'r'].includes(e.key.toLowerCase())) {
        handleAbility(e.key.toLowerCase());
      }
      // MOBA scheme: attack-move + stop keys (WASD scheme steers instead).
      if (controls.scheme === 'MOBA' && gameState === 'playing') {
        if (e.key.toLowerCase() === controls.attackMoveKey) {
          setActiveAbilityId(null);
          setAttackMoveMode((prev) => !prev);
        }
        if (e.key.toLowerCase() === controls.stopKey) {
          handleStop();
        }
      }
      if (e.key.toLowerCase() === 'p') {
        handleToggleShop();
      }
      if (/^[1-6]$/.test(e.key) && gameState === 'playing') {
        handleUseItem(Number(e.key) - 1);
      }
      if (e.key === 'Shift' && gameState === 'playing') {
        handleDodge();
      }
      if (e.key.toLowerCase() === 'v' && gameState === 'playing') {
        handleWard();
      }
      if (e.key.toLowerCase() === 'm') {
        soundManager.toggleMute();
      }
      if (e.key.toLowerCase() === 'g' && gameState === 'playing') {
        setPingPick(null);
        setPingAimMode((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleAbility, handleToggleShop, handleCancelPing, handleCancel, handleCancelAttackMove, handleUseItem, handleDodge, handleWard, handleStop, showShop, gameState, isPaused, pingAimMode, pingPick, attackMoveMode, activeAbilityId]);

  const connectWallet = async () => {
    if (window.ethereum) {
      try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        setWalletAddress(accounts[0]);
      } catch (error: any) {
        if (error.code === 4001) {
          console.warn("User rejected the connection request.");
        } else {
          console.error("Failed to connect to MetaMask", error);
          alert("Failed to connect to MetaMask: " + error.message);
        }
      }
    } else {
      alert("MetaMask is not installed! Please install it to connect your wallet.");
    }
  };

  return (
    <div
      className="w-screen h-screen bg-slate-950 text-slate-100 font-sans selection:bg-blue-500/30 overflow-hidden flex items-center justify-center touch-none select-none"
      onContextMenu={(e) => {
        // Right-click drives the game; never show the browser menu in-match.
        if (gameState === 'playing') e.preventDefault();
      }}
    >
      
      {/* Pause Menu */}
      {isPaused && (
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center">
          <div className="bg-slate-900 border border-slate-700 p-8 rounded-2xl shadow-2xl w-80 text-center space-y-4">
            <h2 className="text-3xl font-black uppercase italic text-slate-100 mb-8">Paused</h2>
            
            <button 
              onClick={() => setIsPaused(false)}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 rounded-xl font-bold uppercase tracking-widest transition-all"
            >
              Resume
            </button>
            
            <button
              onClick={() => setShowSettings(true)}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold uppercase tracking-widest transition-all text-slate-400"
            >
              Audio Settings
            </button>

            <button
              onClick={() => setShowControls(true)}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold uppercase tracking-widest transition-all text-slate-400"
            >
              Control Settings
            </button>

            <button
              onClick={() => setShowQuality(true)}
              className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold uppercase tracking-widest transition-all text-slate-400"
            >
              Graphics Settings
            </button>

            <button
              onClick={() => {
                setIsPaused(false);
                handleExitToMenu();
              }}
              className="w-full py-3 bg-red-900/50 hover:bg-red-900 rounded-xl font-bold uppercase tracking-widest transition-all text-red-200 border border-red-900"
            >
              Exit Match
            </button>
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {gameState === 'boot' && (
          <motion.div
            key="boot"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-10"
          >
            <BootScreen onLaunch={() => { soundManager.unlock(); setGameState('menu'); }} />
          </motion.div>
        )}

        {gameState === 'menu' && (
          <motion.div 
            key="menu"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            className="text-center space-y-8 z-10"
          >
            <div className="space-y-2">
              <h1 className="text-7xl font-black tracking-tighter italic uppercase text-transparent bg-clip-text bg-gradient-to-b from-white to-slate-500">
                Aether Rift: Tactical Clash 3D
              </h1>
              <p className="text-slate-400 font-mono tracking-widest uppercase text-sm">3D MOBA Prototype</p>
            </div>

            <div className="flex flex-col gap-4 max-w-md mx-auto bg-slate-900/50 p-8 rounded-3xl border border-slate-800 backdrop-blur-xl">
              <div className="grid grid-cols-2 gap-4 text-left mb-6">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-blue-400 text-xs font-bold uppercase">
                    <Info className="w-3 h-3" /> Controls
                  </div>
                  <p className="text-[10px] text-slate-500">Right Click: Move</p>
                  <p className="text-[10px] text-slate-500">Q/W/E/R: Abilities</p>
                  <p className="text-[10px] text-slate-500">Shift: Dodge · V: Ward · G + Click: Ping · Tab: Score</p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase">
                    <Trophy className="w-3 h-3" /> Goal
                  </div>
                  <p className="text-[10px] text-slate-500">Destroy enemy Nexus</p>
                </div>
              </div>

              {walletAddress ? (
                <div className="bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-xl flex items-center justify-center gap-2 mb-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-emerald-400 font-mono text-xs truncate max-w-[200px]">
                    {walletAddress}
                  </span>
                </div>
              ) : (
                <button 
                  onClick={connectWallet}
                  className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2 transition-all mb-2 border border-slate-700"
                >
                  <Wallet className="w-4 h-4" /> Connect Wallet
                </button>
              )}

              <button 
                onClick={() => {
                  setGameState('lobby');
                }}
                className="group relative px-8 py-4 bg-emerald-600 rounded-2xl font-bold uppercase tracking-widest hover:bg-emerald-500 transition-all active:scale-95 overflow-hidden shadow-lg shadow-emerald-500/20 mb-2"
              >
                <span className="relative z-10 flex items-center justify-center gap-2">
                  <Swords className="w-5 h-5" /> Multiplayer
                </span>
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
              </button>

              <button
                onClick={() => {
                  setGameState('hero-select');
                }}
                className="group relative px-8 py-4 bg-blue-600 rounded-2xl font-bold uppercase tracking-widest hover:bg-blue-500 transition-all active:scale-95 overflow-hidden shadow-lg shadow-blue-500/20"
              >
                <span className="relative z-10 flex items-center justify-center gap-2">
                  <Skull className="w-5 h-5" /> Practice Mode
                </span>
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
              </button>

              <button
                onClick={() => {
                  setRankedUpdate(null);
                  setGameState('ranked');
                }}
                className="group relative px-8 py-4 bg-violet-600 rounded-2xl font-bold uppercase tracking-widest hover:bg-violet-500 transition-all active:scale-95 overflow-hidden shadow-lg shadow-violet-500/20"
              >
                <span className="relative z-10 flex items-center justify-center gap-2">
                  <Trophy className="w-5 h-5" /> Ranked Solo
                </span>
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
              </button>
            </div>
          </motion.div>
        )}

        {gameState === 'hero-select' && (
          <motion.div 
            key="hero-select"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="absolute inset-0 z-10"
          >
            <React.Suspense fallback={
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950">
                <div className="text-slate-400 font-mono uppercase tracking-widest text-sm animate-pulse">
                  Loading champion select…
                </div>
              </div>
            }>
            <HeroSelect onBack={() => setGameState('menu')} onSelect={(draft) => {
              setSelectedHero(draft.hero);
              lastDraftRef.current = { role: draft.role, skinId: draft.skinId, raceId: draft.raceId, enemyHeroId: draft.enemyHero.id };
              engine.multiplayer = false;
              engine.playerID = 'player-1';
              engine.init(draft.hero.id, undefined, draft.enemyHero.id);
              const p = engine.entities.get('player-1');
              if (p) {
                p.skinId = draft.skinId;
                p.raceId = draft.raceId;
                p.laneRole = draft.role;
              }
              setGameState('playing');
            }} />
            </React.Suspense>
          </motion.div>
        )}

        {gameState === 'lobby' && (
          <motion.div 
            key="lobby"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="absolute inset-0 z-10"
          >
            <Lobby 
              onBack={() => setGameState('menu')}
              onStartGame={(lobbyData) => {
                const myPlayer = lobbyData.players.find(p => p.id === socket.id);
                if (myPlayer && myPlayer.heroId) {
                  const hero = HEROES.find(h => h.id === myPlayer.heroId);
                  if (hero) {
                    setSelectedHero(hero);
                    engine.playerID = myPlayer.id;
                    engine.multiplayer = true;
                    const players = lobbyData.players.map(p => ({
                      id: p.id,
                      heroId: p.heroId as string,
                      team: p.team as Team,
                      skinId: (p as { skinId?: string }).skinId,
                      laneRole: (p as { role?: string }).role,
                    }));
                    engine.init(hero.id, players);
                    setGameState('playing');
                  }
                }
              }} 
            />
          </motion.div>
        )}

        {['playing', 'victory', 'defeat'].includes(gameState) && player && (
          <motion.div
            key="game"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 w-screen h-screen"
          >
            <PlayingViewGuard engine={engine} player={player} onExitToMenu={handleExitToMenu}>
            <React.Suspense fallback={
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950">
                <div className="text-slate-400 font-mono uppercase tracking-widest text-sm animate-pulse">
                  Ładowanie sceny 3D…
                </div>
              </div>
            }>
            <GameCanvas
              key={matchId}
              engine={engine}
              activeAbilityId={activeAbilityId}
              onCast={handleCast}
              onCancel={handleCancel}
              onLockChange={setCameraMode}
              pingAim={pingAimMode}
              onPingAim={handlePingAim}
              onCancelPing={handleCancelPing}
              attackMoveMode={attackMoveMode}
              onAttackMove={handleAttackMove}
              onCancelAttackMove={handleCancelAttackMove}
            />
            </React.Suspense>
            {/* D21: advisory rejection toasts (client prediction only). */}
            <div className="absolute top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex flex-col items-center gap-2">
              {toasts.map((t) => (
                <div
                  key={t.id}
                  className="px-4 py-2 rounded-lg bg-slate-950/85 border border-red-500/50 text-red-300 text-sm font-bold shadow-xl animate-pulse"
                >
                  {TOAST_TEXT[t.kind]}
                </div>
              ))}
            </div>
            <div className="absolute inset-0 z-10 pointer-events-none">
              <HUD
                engine={engine}
                player={player}
                onAbility={handleAbility}
                onUpgradeAbility={handleUpgradeAbility}
                onToggleShop={handleToggleShop}
                onUseItem={handleUseItem}
                onDodge={handleDodge}
                cameraMode={cameraMode}
                pingAim={pingAimMode}
                onPingAim={handlePingAim}
                onCancelPing={handleCancelPing}
                attackMoveMode={attackMoveMode}
                onAttackMove={handleAttackMove}
                onCancelAttackMove={handleCancelAttackMove}
              />
            </div>
            
            <AnimatePresence>
              {showScoreboard && (
                <Scoreboard
                  engine={engine}
                  entities={Array.from(engine.entities.values())}
                  onClose={() => setShowScoreboard(false)}
                />
              )}
              
              {showShop && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="absolute inset-0 z-50 pointer-events-none"
                >
                  <ShopUI
                    engine={engine}
                    player={player}
                    onBuy={handleBuyItem}
                    onSell={handleSellItem}
                    onClose={() => setShowShop(false)}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Top match status bar (kills, gold, timer, towers, nexuses) */}
            <TopBar engine={engine} />
            </PlayingViewGuard>
          </motion.div>
        )}

        {gameState === 'ranked' && (
          <motion.div
            key="ranked"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="absolute inset-0 z-10"
          >
            <RankedHub
              onBack={() => setGameState('menu')}
              onAssignedLobby={() => {
                setRankedUpdate(null);
                setGameState('lobby');
              }}
            />
          </motion.div>
        )}

        {(gameState === 'victory' || gameState === 'defeat') && (
          <MatchEndScreen
            key="end"
            victory={gameState === 'victory'}
            winner={matchSummary?.winner ?? null}
            summary={matchSummary}
            playerId={engine.playerID}
            ranked={rankedUpdate}
            onPlayAgain={handlePlayAgain}
            onMainMenu={handleMainMenu}
          />
        )}
      </AnimatePresence>

      {pingPick && gameState === 'playing' && (
        <PingWheel
          x={pingPick.screen.x}
          y={pingPick.screen.y}
          onSelect={handleSendPing}
          onCancel={handleCancelPing}
        />
      )}

      {showSettings && <AudioSettings onClose={() => setShowSettings(false)} />}
      {showControls && <ControlSettings onClose={() => setShowControls(false)} />}
      {showQuality && <QualitySettings onClose={() => setShowQuality(false)} />}

      {showIntro && gameState === 'playing' && selectedHero && (
        <ChampionIntro
          hero={selectedHero}
          role={lastDraftRef.current.role}
          skinName={heroSkinById(selectedHero.id, engine.entities.get(engine.playerID)?.skinId).name}
          onSkip={() => setShowIntro(false)}
        />
      )}

      {showBossIntro && gameState === 'playing' && (
        <BossIntro onSkip={() => setShowBossIntro(false)} />
      )}

      {/* Atmospheric Background */}
      <Chat />
      <div className="fixed inset-0 -z-10 pointer-events-none">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-600/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-red-600/10 blur-[120px] rounded-full" />
      </div>
    </div>
  );

}
