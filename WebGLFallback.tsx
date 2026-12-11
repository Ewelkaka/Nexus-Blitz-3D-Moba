import React from 'react';
import { AlertTriangle, RotateCcw, Home, Heart, Droplet, Coins, Swords } from 'lucide-react';
import { GameEngine } from './game/engine';
import { Entity, EntityType, Team, HEROES } from './game/types';

// Probe for WebGL2 without touching the real renderer.
// Runs lazily on the client only; never at module scope.
export function isWebGL2Available(): boolean {
  try {
    if (typeof document === 'undefined') return false;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    // Release the probe context immediately.
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();
    return true;
  } catch {
    return false;
  }
}

interface FallbackScreenProps {
  reason: 'unsupported' | 'crashed';
  errorMessage?: string;
  onRetry?: () => void;
  onExitToMenu?: () => void;
}

export const WebGLFallbackScreen: React.FC<FallbackScreenProps> = ({ reason, errorMessage, onRetry, onExitToMenu }) => {
  const goToMenu = onExitToMenu ?? (() => window.location.reload());

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950 p-8">
      <div className="max-w-md w-full bg-slate-900/80 border border-slate-700 p-8 rounded-3xl text-center space-y-6 backdrop-blur-xl">
        <AlertTriangle className="w-16 h-16 mx-auto text-amber-400" />
        <div className="space-y-2">
          <h2 className="text-3xl font-black uppercase italic tracking-tighter text-white">
            3D Graphics Unavailable
          </h2>
          <p className="text-slate-400 text-sm">
            {reason === 'unsupported'
              ? 'This browser or device does not provide WebGL2, which Aether Rift needs to render the 3D battlefield.'
              : 'The 3D viewport crashed during rendering. The game state is intact.'}
          </p>
        </div>

        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 text-left space-y-1">
          <p className="text-[11px] text-slate-500 uppercase font-bold tracking-widest">What you can try</p>
          <p className="text-xs text-slate-400">1. Enable hardware acceleration in your browser settings</p>
          <p className="text-xs text-slate-400">2. Update your browser and GPU drivers</p>
          <p className="text-xs text-slate-400">3. Try the latest Chrome or Edge</p>
        </div>

        {reason === 'crashed' && errorMessage && (
          <div className="bg-red-950/40 border border-red-900/50 rounded-xl p-3 text-left">
            <p className="text-[11px] text-red-400/70 uppercase font-bold tracking-widest mb-1">Technical detail</p>
            <p className="text-xs font-mono text-red-300 break-words">{errorMessage}</p>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {onRetry && (
            <button
              onClick={onRetry}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 rounded-xl font-bold uppercase tracking-widest text-sm transition-all active:scale-95 flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4" /> Try 3D View Again
            </button>
          )}
          <button
            onClick={goToMenu}
            className="w-full py-3 bg-slate-800 hover:bg-slate-700 rounded-xl font-bold uppercase tracking-widest text-sm transition-all active:scale-95 flex items-center justify-center gap-2 text-slate-300"
          >
            <Home className="w-4 h-4" /> Back to Menu
          </button>
        </div>
      </div>
    </div>
  );
};

interface BoundaryState {
  error: Error | null;
}

// Catches runtime crashes inside the 3D viewport (renderer, shaders,
// post-processing) so they show a message instead of a blank page.
class WebGLErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[Aether Rift] 3D viewport crashed:', error);
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <WebGLFallbackScreen
          reason="crashed"
          errorMessage={this.state.error.message}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}

export const WebGLGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [supported] = React.useState(() => isWebGL2Available());

  if (!supported) {
    return <WebGLFallbackScreen reason="unsupported" />;
  }
  return <WebGLErrorBoundary>{children}</WebGLErrorBoundary>;
};

interface EmergencyScreenProps {
  engine: GameEngine;
  player: Entity;
  onExitToMenu: () => void;
}

// Honest 2D/CSS emergency view: live simulation numbers, no fake 3D.
export const Emergency2DScreen: React.FC<EmergencyScreenProps> = ({ engine, player, onExitToMenu }) => {
  // Headless simulation tick (single-player only; multiplayer is server-driven).
  React.useEffect(() => {
    if (engine.multiplayer) return;
    const id = setInterval(() => {
      try {
        engine.update();
      } catch (err) {
        console.error('[Aether Rift] headless engine tick failed:', err);
      }
    }, 50);
    return () => clearInterval(id);
  }, [engine]);

  const hero = player.heroId ? HEROES.find(h => h.id === player.heroId) : null;
  const alive = Array.from(engine.entities.values()).filter(e => !e.isDead);
  const blue = alive.filter(e => e.team === Team.BLUE).length;
  const red = alive.filter(e => e.team === Team.RED).length;
  const towers = alive.filter(e => e.type === EntityType.TOWER).length;
  const hpPct = Math.max(0, Math.min(100, (player.health / player.maxHealth) * 100));
  const maxMana = player.maxMana || 0;
  const manaPct = maxMana > 0 ? Math.max(0, Math.min(100, ((player.mana || 0) / maxMana) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-[90] overflow-y-auto bg-slate-950 p-6 flex items-center justify-center">
      <div className="max-w-2xl w-full space-y-4 my-auto">
        <div className="bg-slate-900/80 border border-amber-500/40 p-6 rounded-3xl text-center space-y-2 backdrop-blur-xl">
          <div className="flex items-center justify-center gap-2 text-amber-400">
            <AlertTriangle className="w-5 h-5" />
            <span className="text-xs font-bold uppercase tracking-widest">Emergency 2D View</span>
          </div>
          <h2 className="text-3xl font-black uppercase italic tracking-tighter text-white">
            {hero ? hero.name : 'Champion'}
            <span className="ml-3 text-lg not-italic text-yellow-500 font-mono">Lv {player.level}</span>
          </h2>
          <p className="text-slate-400 text-sm">
            3D renderer unavailable — WebGL2 was not detected. Numbers below are live simulation data, not 3D graphics.
          </p>
        </div>

        <div className="bg-slate-900/80 border border-slate-700 p-6 rounded-3xl space-y-4 backdrop-blur-xl">
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-400 uppercase font-bold">
              <span className="flex items-center gap-1"><Heart className="w-3 h-3 text-red-400" /> Health</span>
              <span>{Math.ceil(player.health)} / {player.maxHealth}</span>
            </div>
            <div className="h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
              <div className="h-full bg-emerald-500" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-400 uppercase font-bold">
              <span className="flex items-center gap-1"><Droplet className="w-3 h-3 text-blue-400" /> Mana</span>
              <span>{Math.ceil(player.mana || 0)} / {maxMana}</span>
            </div>
            <div className="h-3 bg-slate-800 rounded-full overflow-hidden border border-slate-700">
              <div className="h-full bg-blue-500" style={{ width: `${manaPct}%` }} />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-center">
            <div className="space-y-1">
              <Coins className="w-4 h-4 mx-auto text-yellow-400" />
              <div className="font-mono text-sm font-bold text-yellow-400">{Math.floor(player.gold)}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold">Gold</div>
            </div>
            <div className="space-y-1">
              <Swords className="w-4 h-4 mx-auto text-slate-300" />
              <div className="font-mono text-sm font-bold text-slate-200">{player.kills}/{player.deaths}/{player.assists}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold">K / D / A</div>
            </div>
            <div className="space-y-1">
              <span className="font-mono text-sm font-bold text-slate-200">{Math.round(player.pos.x)}, {Math.round(player.pos.y)}</span>
              <div className="text-[10px] text-slate-500 uppercase font-bold">Position</div>
            </div>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-700 p-6 rounded-3xl backdrop-blur-xl">
          <div className="text-[10px] text-slate-500 uppercase font-bold tracking-widest mb-3">Battlefield (alive)</div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3">
              <div className="font-mono text-xl font-bold text-blue-400">{blue}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold">Blue</div>
            </div>
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3">
              <div className="font-mono text-xl font-bold text-red-400">{red}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold">Red</div>
            </div>
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3">
              <div className="font-mono text-xl font-bold text-slate-200">{towers}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold">Towers</div>
            </div>
            <div className="bg-slate-800/60 border border-slate-700 rounded-xl p-3">
              <div className="font-mono text-xl font-bold text-slate-200">{engine.projectiles.length}</div>
              <div className="text-[10px] text-slate-500 uppercase font-bold">Shots</div>
            </div>
          </div>
        </div>

        <button
          onClick={onExitToMenu}
          className="w-full py-4 bg-slate-800 hover:bg-slate-700 rounded-2xl font-bold uppercase tracking-widest text-sm transition-all active:scale-95 flex items-center justify-center gap-2 text-slate-200 border border-slate-700"
        >
          <Home className="w-4 h-4" /> Back to Menu
        </button>
      </div>
    </div>
  );
};

// Catches crashes anywhere in the playing view (3D viewport AND HUD),
// so a failure outside the Canvas cannot produce a blank page either.
class PlayingViewErrorBoundary extends React.Component<{ children: React.ReactNode; onExitToMenu: () => void }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[Aether Rift] playing view crashed:', error);
  }

  handleRetry = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <WebGLFallbackScreen
          reason="crashed"
          errorMessage={this.state.error.message}
          onRetry={this.handleRetry}
          onExitToMenu={this.props.onExitToMenu}
        />
      );
    }
    return this.props.children;
  }
}

export const PlayingViewGuard: React.FC<{ engine: GameEngine; player: Entity; onExitToMenu: () => void; children: React.ReactNode }> = ({ engine, player, onExitToMenu, children }) => {
  const [supported] = React.useState(() => isWebGL2Available());

  if (!supported) {
    return <Emergency2DScreen engine={engine} player={player} onExitToMenu={onExitToMenu} />;
  }
  return <PlayingViewErrorBoundary onExitToMenu={onExitToMenu}>{children}</PlayingViewErrorBoundary>;
};
