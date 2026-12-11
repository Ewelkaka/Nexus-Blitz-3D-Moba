import React, { useEffect, useRef } from 'react';
import { GameEngine } from './game/engine';
import { EntityType, Team, GAME_CONFIG, HEROES, PingType } from './game/types';
import { JUNGLE } from './game/jungle';
import { controls } from './game/controlSettings';
import { socket } from './socket';

interface MinimapProps {
  engine: GameEngine;
  playerTeam: Team;
  pingAim: boolean;
  onPingAim: (world: { x: number; y: number }, screen: { x: number; y: number }) => void;
  onCancelPing: () => void;
  attackMoveMode: boolean;
  onAttackMove: (x: number, y: number) => void;
  onCancelAttackMove: () => void;
}

const PING_COLORS: Record<PingType, string> = {
  [PingType.ATTACK]: '#ef4444',
  [PingType.DEFEND]: '#38bdf8',
  [PingType.DANGER]: '#fbbf24',
  [PingType.ON_MY_WAY]: '#34d399',
};

const CANVAS_W = 200;
const CANVAS_H = 133; // Aspect ratio of map (3000x2000) -> 3:2

export const Minimap: React.FC<MinimapProps> = ({ engine, playerTeam, pingAim, onPingAim, onCancelPing, attackMoveMode, onAttackMove, onCancelAttackMove }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let tick = 0;

    const render = () => {
      animationFrameId = requestAnimationFrame(render);
      // 200px tactical dots don't need 60fps; ~15fps is indistinguishable.
      tick++;
      if (tick % 4 !== 0) return;
      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Draw Background (simple rect)
      ctx.fillStyle = '#0f172a'; // slate-900
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw Lanes (simplified)
      ctx.strokeStyle = '#334155'; // slate-700
      ctx.lineWidth = 2;

      // Top Lane
      ctx.beginPath();
      ctx.moveTo(20, 20);
      ctx.lineTo(canvas.width - 20, 20);
      ctx.stroke();

      // Bot Lane
      ctx.beginPath();
      ctx.moveTo(20, canvas.height - 20);
      ctx.lineTo(canvas.width - 20, canvas.height - 20);
      ctx.stroke();

      // Mid Lane
      ctx.beginPath();
      ctx.moveTo(20, 20);
      ctx.lineTo(canvas.width - 20, canvas.height - 20);
      ctx.stroke();

      // Scale factors
      const scaleX = canvas.width / GAME_CONFIG.MAP_WIDTH;
      const scaleY = canvas.height / GAME_CONFIG.MAP_HEIGHT;

      // Draw Entities (fog of war respected: hidden enemies never render)
      engine.entities.forEach((entity) => {
        if (entity.isDead || !entity.isVisible) return;

        const x = entity.pos.x * scaleX;
        const y = entity.pos.y * scaleY;

        let color = '#fbbf24'; // Neutral (Yellow)
        if (entity.team === Team.BLUE) color = '#3b82f6'; // Blue
        if (entity.team === Team.RED) color = '#ef4444'; // Red
        if (entity.id === engine.playerID) color = '#ffffff'; // Self (White)

        let size = 2;
        if (entity.type === EntityType.CHAMPION) size = 4;
        if (entity.type === EntityType.TOWER) size = 3;
        if (entity.type === EntityType.NEXUS) size = 5;
        if (entity.type === EntityType.INHIBITOR) size = 3;
        if (entity.type === EntityType.BOSS) size = 4;

        // Draw Entity
        ctx.fillStyle = color;

        if (entity.type === EntityType.CHAMPION) {
          // Draw a diamond/square for champions instead of a circle
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-size, -size, size * 2, size * 2);

          // Draw a small letter for the hero
          const hero = HEROES.find(h => h.id === entity.heroId);
          if (hero) {
            ctx.rotate(-Math.PI / 4);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 8px Inter';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(hero.name[0], 0, 0);
          }
          ctx.restore();
        } else if (entity.type === EntityType.TOWER || entity.type === EntityType.NEXUS) {
          // Draw a square for structures
          ctx.fillRect(x - size, y - size, size * 2, size * 2);
        } else if (entity.type === EntityType.INHIBITOR) {
          // Hollow square for inhibitors
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x - size, y - size, size * 2, size * 2);
        } else if (entity.type === EntityType.BOSS) {
          // Purple diamond for the boss objective
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = '#a78bfa';
          ctx.fillRect(-size, -size, size * 2, size * 2);
          ctx.restore();
        } else {
          // Draw a small circle for minions
          ctx.beginPath();
          ctx.arc(x, y, size, 0, Math.PI * 2);
          ctx.fill();
        }

        // Draw Vision Cone or Icon for Self
        if (entity.id === engine.playerID) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, size + 2, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      // Draw active pings (pulsing rings, 3.5s TTL like the 3D markers)
      const now = Date.now();
      for (const ping of engine.pings) {
        const age = now - ping.at;
        if (age >= GameEngine.PING_TTL_MS) continue;
        const x = ping.x * scaleX;
        const y = ping.y * scaleY;
        const pulse = 3 + ((age / 350) % 3);
        ctx.strokeStyle = PING_COLORS[ping.type] ?? '#fbbf24';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, pulse + 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = PING_COLORS[ping.type] ?? '#fbbf24';
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jungle camps: alive = hollow marker, respawning = grey + progress.
      for (const camp of engine.monsterCamps) {
        const x = camp.pos.x * scaleX;
        const y = camp.pos.y * scaleY;
        const isBoss = camp.type === 'BOSS';
        if (!camp.isDead) {
          ctx.strokeStyle = isBoss ? '#ef4444' : camp.type === 'ELITE' ? '#a78bfa' : '#fbbf24';
          ctx.lineWidth = isBoss ? 2.5 : 1.5;
          ctx.beginPath();
          ctx.arc(x, y, isBoss ? 6 : 4, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const total = JUNGLE.RESPAWN_MS[camp.type] ?? 90000;
          const left = camp.respawnTime - now;
          if (left > 0 && total > 0) {
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(x, y, isBoss ? 6 : 4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = isBoss ? '#ef4444' : '#94a3b8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, isBoss ? 6 : 4, -Math.PI / 2, -Math.PI / 2 + (1 - left / total) * Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // Vision wards (team-colored diamonds).
      for (const w of engine.wards) {
        if (w.expiresAt <= now) continue;
        const x = w.x * scaleX;
        const y = w.y * scaleY;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = w.team === playerTeam ? '#22d3ee' : '#f472b6';
        ctx.fillRect(-2.5, -2.5, 5, 5);
        ctx.restore();
      }

      // Draw Camera Viewport Rect
      const viewW = (GAME_CONFIG.VIEWPORT_WIDTH * scaleX);
      const viewH = (GAME_CONFIG.VIEWPORT_HEIGHT * scaleY);
      const camX = (engine.camera.x * scaleX) - viewW / 2;
      const camY = (engine.camera.y * scaleY) - viewH / 2;

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(camX, camY, viewW, viewH);
    };

    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [engine, playerTeam]);

  const toWorld = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    return {
      x: Math.max(0, Math.min(GAME_CONFIG.MAP_WIDTH, nx * GAME_CONFIG.MAP_WIDTH)),
      y: Math.max(0, Math.min(GAME_CONFIG.MAP_HEIGHT, ny * GAME_CONFIG.MAP_HEIGHT)),
    };
  };

  return (
    <div className="relative w-full h-full bg-slate-900 border border-slate-700 rounded-xl overflow-hidden shadow-xl">
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className={`w-full h-full object-contain ${pingAim ? 'cursor-crosshair' : 'cursor-pointer'}`}
        title={pingAim ? 'Click to place ping' : 'Click to move here'}
        onClick={(e) => {
          const world = toWorld(e);
          if (pingAim) {
            onPingAim(world, { x: e.clientX, y: e.clientY });
            return;
          }
          if (attackMoveMode) {
            onAttackMove(world.x, world.y);
            return;
          }
          if (!controls.clickMove) return;
          // Left-click issues a move order at the clicked map position.
          if (engine.multiplayer) {
            socket.emit('game_input', { type: 'MOVE', data: { x: world.x, y: world.y, isWorld: true } });
          } else {
            engine.handleInput('MOVE', { x: world.x, y: world.y, isWorld: true });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (pingAim) onCancelPing();
          if (attackMoveMode) onCancelAttackMove();
        }}
      />
    </div>
  );
};
