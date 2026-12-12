import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG, Vector2D } from './game/types';
import type { GameEngine } from './game/engine';
import { G, grassMat, merged, mulberry32, makeCanvas, heightToNormal, canvasTex } from './Materials';
import { subscribeQuality, getEffectiveProfile } from './game/qualityProfiles';

function distToSeg(p: Vector2D, a: Vector2D, b: Vector2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function distToLanes(p: Vector2D, lanes: { [key: string]: Vector2D[] }): number {
  let best = Infinity;
  for (const key of Object.keys(lanes)) {
    const pts = lanes[key];
    for (let i = 0; i + 1 < pts.length; i++) {
      best = Math.min(best, distToSeg(p, pts[i], pts[i + 1]));
    }
  }
  return best;
}

// Ground texture painted once in world coordinates: stone base, team wash,
// lane ribbons, base pads, boss pit and camp marks. Purely visual —
// collisions and pathing stay in the engine.
function paintGround(lanes: { [key: string]: Vector2D[] }): THREE.CanvasTexture {
  const W = GAME_CONFIG.MAP_WIDTH;
  const H = GAME_CONFIG.MAP_HEIGHT;
  const cw = 2048;
  const ch = 1366;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(cw / W, ch / H);

  // Base
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#232c42');
  base.addColorStop(0.5, '#20263a');
  base.addColorStop(1, '#1b2236');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Large soft patches
  const rnd = mulberry32(1337);
  const patchColors = ['#2b3654', '#1a2133', '#26314d', '#2e3a5c'];
  for (let i = 0; i < 16; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = 200 + rnd() * 420;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = patchColors[i % patchColors.length];
    g.addColorStop(0, c + '55');
    g.addColorStop(1, c + '00');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Team wash: blue west, red east
  const wash = ctx.createLinearGradient(0, 0, W, 0);
  wash.addColorStop(0, 'rgba(59,130,246,0.16)');
  wash.addColorStop(0.32, 'rgba(59,130,246,0)');
  wash.addColorStop(0.68, 'rgba(239,68,68,0)');
  wash.addColorStop(1, 'rgba(239,68,68,0.16)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);

  // Stone flecks (texture without a grid look)
  for (let i = 0; i < 700; i++) {
    const a = 0.03 + rnd() * 0.05;
    ctx.fillStyle = rnd() > 0.5 ? `rgba(148,163,184,${a})` : `rgba(2,6,17,${a + 0.03})`;
    const s = 12 + rnd() * 46;
    ctx.fillRect(rnd() * W, rnd() * H, s, s * (0.5 + rnd()));
  }

  // Cracked stone slabs under everything structural
  paintSlabs(ctx, W, H, 'a');

  // Cobbled lanes with stone beds
  paintCobbles(ctx, lanes, 'a');

  // Dirt patches and moss beds
  const dg = mulberry32(5150);
  for (let i = 0; i < 22; i++) {
    const x = dg() * W;
    const y = dg() * H;
    const r = 90 + dg() * 200;
    const g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (dg() > 0.45) {
      g2.addColorStop(0, 'rgba(96,68,44,0.20)');
    } else {
      g2.addColorStop(0, 'rgba(34,80,52,0.20)');
    }
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Grass fringe clustered off-lane
  let placed = 0;
  for (let tries = 0; tries < 600 && placed < 70; tries++) {
    const x = dg() * W;
    const y = dg() * H;
    if (distToLanes({ x, y }, lanes) < 120) continue;
    placed++;
    for (let k = 0; k < 36; k++) {
      const a = dg() * Math.PI * 2;
      const rr = dg() * 46;
      ctx.fillStyle = `rgba(${40 + dg() * 30},${110 + dg() * 60},${60 + dg() * 30},${0.25 + dg() * 0.3})`;
      ctx.fillRect(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 2 + dg() * 4, 2 + dg() * 6);
    }
  }

  // Base pads
  const pad = (x: number, y: number, color: string) => {
    ctx.save();
    ctx.fillStyle = color + '38';
    ctx.beginPath();
    ctx.arc(x, y, 230, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(x, y, 230, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, 130, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };
  pad(100, H / 2, '#3b82f6');
  pad(W - 100, H / 2, '#ef4444');

  // Tower pads
  for (const x of [800, W - 800]) {
    ctx.save();
    ctx.strokeStyle = '#8fa0c8';
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(x, H / 2, 100, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Boss pit + camp marks
  ctx.save();
  ctx.fillStyle = 'rgba(10,14,26,0.8)';
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 160, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ef4444';
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 160, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  const camps: Array<[number, number]> = [
    [800, 400], [2200, 400], [1500, 300],
    [800, H - 400], [2200, H - 400], [1500, H - 300],
  ];
  ctx.save();
  ctx.fillStyle = 'rgba(10,14,26,0.55)';
  ctx.strokeStyle = '#556080';
  ctx.lineWidth = 5;
  for (const [x, y] of camps) {
    ctx.beginPath();
    ctx.arc(x, y, 80, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Speckle + vignette
  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = `rgba(226,232,240,${0.03 + rnd() * 0.05})`;
    ctx.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
  vig.addColorStop(0, 'rgba(2,6,17,0)');
  vig.addColorStop(1, 'rgba(2,6,17,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Shared slab/cobble painters: identical seeded sequences keep albedo and
// height layers aligned. Mode 'a' paints color, 'h' paints height.
function paintSlabs(ctx: CanvasRenderingContext2D, W: number, H: number, mode: 'a' | 'h'): void {
  const rnd = mulberry32(6101);
  const cell = 175;
  for (let gy = 0; gy * cell < H + cell; gy++) {
    for (let gx = 0; gx * cell < W + cell; gx++) {
      const jx = (rnd() - 0.5) * 22;
      const jy = (rnd() - 0.5) * 22;
      const x = gx * cell + jx;
      const y = gy * cell + jy;
      const w = cell - 10 - rnd() * 8;
      const h = cell - 10 - rnd() * 8;
      if (mode === 'a') {
        const t = 0.72 + rnd() * 0.55;
        ctx.fillStyle = `rgb(${Math.round(38 * t)},${Math.round(44 * t)},${Math.round(62 * t)})`;
      } else {
        const g = Math.round(120 + rnd() * 40);
        ctx.fillStyle = `rgb(${g},${g},${g})`;
      }
      ctx.fillRect(x, y, w, h);
      if (mode === 'a') {
        ctx.fillStyle = 'rgba(150,170,220,0.10)';
        ctx.fillRect(x, y, w, 3);
      }
      if (rnd() > 0.55) {
        ctx.strokeStyle = mode === 'a' ? 'rgba(8,12,24,0.55)' : 'rgb(30,30,30)';
        ctx.lineWidth = mode === 'a' ? 3 : 2;
        ctx.beginPath();
        let px = x + rnd() * w;
        let py = y;
        ctx.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
          px += (rnd() - 0.5) * w * 0.5;
          py += h / 4;
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
  }
}

function walkLane(pts: Vector2D[], step: number, cb: (x: number, y: number, a: number) => void): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i].x;
    const ay = pts[i].y;
    const bx = pts[i + 1].x;
    const by = pts[i + 1].y;
    const len = Math.hypot(bx - ax, by - ay);
    const ang = Math.atan2(by - ay, bx - ax);
    const start = i === 0 ? 0 : step / 2;
    for (let d = start; d < len; d += step) {
      const t = d / len;
      cb(ax + (bx - ax) * t, ay + (by - ay) * t, ang);
    }
  }
}

function paintCobbles(ctx: CanvasRenderingContext2D, lanes: { [key: string]: Vector2D[] }, mode: 'a' | 'h'): void {
  const rnd = mulberry32(7707);
  const stroke = (pts: Vector2D[], width: number, style: string, dash: number[] = []) => {
    ctx.save();
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  };
  for (const key of Object.keys(lanes)) {
    const pts = lanes[key];
    if (mode === 'a') {
      stroke(pts, 178, '#232b45');
      stroke(pts, 140, '#2e3752');
    } else {
      stroke(pts, 178, '#4a4a4a');
      stroke(pts, 140, '#6e6e6e');
    }
    walkLane(pts, 52, (x, y, a) => {
      const off = (rnd() - 0.5) * 92;
      const px = x - Math.sin(a) * off;
      const py = y + Math.cos(a) * off;
      const rx = 26 + rnd() * 10;
      const ry = 20 + rnd() * 8;
      const rot = a + (rnd() - 0.5) * 0.5;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rot);
      if (mode === 'a') {
        const t = 0.7 + rnd() * 0.6;
        ctx.fillStyle = `rgb(${Math.round(74 * t)},${Math.round(84 * t)},${Math.round(108 * t)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(10,14,26,0.6)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(170,190,230,0.12)';
        ctx.beginPath();
        ctx.ellipse(-rx * 0.2, -ry * 0.25, rx * 0.5, ry * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const g = Math.round(150 + rnd() * 50);
        ctx.fillStyle = `rgb(${g},${g},${g})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgb(60,60,60)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();
    });
    if (mode === 'a') stroke(pts, 6, 'rgba(150,165,200,0.5)', [30, 34]);
  }
}

function paintGroundHeight(lanes: { [key: string]: Vector2D[] }): HTMLCanvasElement {
  const W = GAME_CONFIG.MAP_WIDTH;
  const H = GAME_CONFIG.MAP_HEIGHT;
  const [c, ctx] = makeCanvas(1024, 683);
  ctx.setTransform(1024 / W, 0, 0, 683 / H, 0, 0);
  ctx.fillStyle = '#4a4a4a';
  ctx.fillRect(0, 0, W, H);
  paintSlabs(ctx, W, H, 'h');
  paintCobbles(ctx, lanes, 'h');
  ctx.fillStyle = '#909090';
  for (const [x, y] of [[100, H / 2], [W - 100, H / 2]] as Array<[number, number]>) {
    ctx.beginPath();
    ctx.arc(x, y, 230, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, 160, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function paintGroundRough(lanes: { [key: string]: Vector2D[] }): HTMLCanvasElement {
  const W = GAME_CONFIG.MAP_WIDTH;
  const H = GAME_CONFIG.MAP_HEIGHT;
  const [c, ctx] = makeCanvas(1024, 683);
  ctx.setTransform(1024 / W, 0, 0, 683 / H, 0, 0);
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#b0b0b0';
  ctx.lineWidth = 175;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const key of Object.keys(lanes)) {
    const pts = lanes[key];
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }
  ctx.fillStyle = '#c8c8c8';
  for (const [x, y] of [[100, H / 2], [W - 100, H / 2]] as Array<[number, number]>) {
    ctx.beginPath();
    ctx.arc(x, y, 230, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

interface GroundProps {
  engine: GameEngine;
  onPointerDown: (e: any) => void;
  onPointerMove: (e: any) => void;
}

export const ArenaGround: React.FC<GroundProps> = ({ engine, onPointerDown, onPointerMove }) => {
  const maps = useMemo(() => {
    const map = paintGround(engine.lanes);
    map.anisotropy = 8;
    const normalMap = canvasTex(heightToNormal(paintGroundHeight(engine.lanes), 3.0), { srgb: false });
    normalMap.anisotropy = 8;
    const roughnessMap = canvasTex(paintGroundRough(engine.lanes), { srgb: false });
    return { map, normalMap, roughnessMap };
  }, [engine]);
  return (
    <>
      {/* Dark under-plane: rays past the map edge hit dark ground instead of
          the bright sky-horizon band (the white wedge on screen edges). */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[GAME_CONFIG.MAP_WIDTH / 2, -3, GAME_CONFIG.MAP_HEIGHT / 2]}
      >
        <planeGeometry args={[16000, 16000]} />
        <meshStandardMaterial color="#0b1020" roughness={1} metalness={0} />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[GAME_CONFIG.MAP_WIDTH / 2, -1, GAME_CONFIG.MAP_HEIGHT / 2]}
        receiveShadow
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onContextMenu={(e) => e.nativeEvent.preventDefault()}
      >
        <planeGeometry args={[GAME_CONFIG.MAP_WIDTH, GAME_CONFIG.MAP_HEIGHT]} />
        <meshStandardMaterial
          map={maps.map}
          normalMap={maps.normalMap}
          roughnessMap={maps.roughnessMap}
          roughness={1}
          metalness={0}
          envMapIntensity={0.7}
        />
      </mesh>
      <GrassField engine={engine} />
    </>
  );
};

// Subtle magic point lights over both Nexuses (resolved live from the
// engine) and the boss pit. No shadows: cheap accent lighting only.
export const MagicLights: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const spots = useMemo(() => {
    const out: Array<{ x: number; z: number; color: string; intensity: number; distance: number }> = [];
    const blue = engine.entities.get('blue-nexus');
    const red = engine.entities.get('red-nexus');
    if (blue) out.push({ x: blue.pos.x, z: blue.pos.y, color: '#3b82f6', intensity: 4000, distance: 600 });
    if (red) out.push({ x: red.pos.x, z: red.pos.y, color: '#ef4444', intensity: 4000, distance: 600 });
    out.push({ x: GAME_CONFIG.MAP_WIDTH / 2, z: GAME_CONFIG.MAP_HEIGHT / 2, color: '#a855f7', intensity: 2500, distance: 500 });
    return out;
  }, [engine]);
  return (
    <>
      {spots.map((s, i) => (
        <pointLight key={i} position={[s.x, 90, s.z]} color={s.color} intensity={s.intensity} distance={s.distance} decay={2} />
      ))}
    </>
  );
};

// Instanced grass tufts: hundreds of crossed alpha-cutout quads in ONE draw
// call. Static matrices, seeded placement off lanes and structures.
const GRASS_MAX = 700;

const GrassField: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const ref = useRef<THREE.InstancedMesh>(null);

  const data = useMemo(() => {
    const geo = merged('grass-cross', [
      { geo: G.plane(34, 44), color: '#ffffff', p: [0, 22, 0] },
      { geo: G.plane(34, 44), color: '#ffffff', p: [0, 22, 0], r: [0, Math.PI / 2, 0] },
    ]);
    const W = GAME_CONFIG.MAP_WIDTH;
    const H = GAME_CONFIG.MAP_HEIGHT;
    const structures: Vector2D[] = [
      { x: 100, y: H / 2 }, { x: W - 100, y: H / 2 },
      { x: 400, y: H / 2 }, { x: W - 400, y: H / 2 },
      { x: 800, y: H / 2 }, { x: W - 800, y: H / 2 },
      { x: W / 2, y: H / 2 },
    ];
    const rnd = mulberry32(2024);
    const mats4: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    for (let tries = 0; tries < 4000 && mats4.length < 600; tries++) {
      const x = 120 + rnd() * (W - 240);
      const z = 100 + rnd() * (H - 200);
      if (distToLanes({ x, y: z }, engine.lanes) < 95) continue;
      if (structures.some((s) => Math.hypot(s.x - x, s.y - z) < 170)) continue;
      if (engine.monsterCamps.some((c) => Math.hypot(c.pos.x - x, c.pos.y - z) < 110)) continue;
      e.set(0, rnd() * Math.PI, 0);
      q.setFromEuler(e);
      const sk = 0.7 + rnd() * 0.8;
      sc.set(sk, sk * (0.85 + rnd() * 0.3), sk);
      v.set(x, 0, z);
      m.compose(v, q, sc);
      mats4.push(m.clone());
    }
    return { geo, mats4 };
  }, [engine]);

  // Quality: tuft count follows the effective profile live (count 0
  // hides the field; matrices stay cached, no rebuild needed).
  const grassCap = React.useSyncExternalStore(
    subscribeQuality,
    () => getEffectiveProfile().grass
  );

  useEffect(() => {
    const im = ref.current;
    if (!im) return;
    data.mats4.forEach((mm, i) => im.setMatrixAt(i, mm));
    im.count = Math.min(data.mats4.length, grassCap);
    im.instanceMatrix.needsUpdate = true;
  }, [data, grassCap]);

  return <instancedMesh ref={ref} args={[data.geo, grassMat(), GRASS_MAX]} frustumCulled={false} />;
};

interface DetailMats {
  stone: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  fire: THREE.MeshBasicMaterial;
  halo: THREE.MeshBasicMaterial;
  bush: THREE.MeshStandardMaterial;
  bush2: THREE.MeshStandardMaterial;
  blue: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  edge: THREE.MeshStandardMaterial;
}

// Static battlefield dressing: braziers along mid lane, seeded bushes kept
// off lanes and structures, faction banners at both bases and a boss-pit
// ring. One shared useFrame flickers every flame.
export const ArenaDetails: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const group = useRef<THREE.Group>(null);
  const fires = useRef<Array<{ m: THREE.Mesh; p: number }>>([]);

  const mats = useMemo<DetailMats>(
    () => ({
      stone: new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.9, flatShading: true }),
      dark: new THREE.MeshStandardMaterial({ color: '#273449', roughness: 0.9 }),
      fire: new THREE.MeshBasicMaterial({ color: '#ffa03c' }),
      halo: new THREE.MeshBasicMaterial({ color: '#ff9a3c', transparent: true, opacity: 0.3, depthWrite: false }),
      bush: new THREE.MeshStandardMaterial({ color: '#234d33', roughness: 0.95, flatShading: true }),
      bush2: new THREE.MeshStandardMaterial({ color: '#2c5f3f', roughness: 0.95, flatShading: true }),
      blue: new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.85, side: THREE.DoubleSide }),
      red: new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.85, side: THREE.DoubleSide }),
      gold: new THREE.MeshStandardMaterial({ color: '#e5c587', metalness: 0.8, roughness: 0.3 }),
      edge: new THREE.MeshStandardMaterial({ color: '#4a5a8a', emissive: '#2b3a66', emissiveIntensity: 0.6, roughness: 0.7 }),
    }),
    []
  );

  const spots = useMemo(() => {
    const W = GAME_CONFIG.MAP_WIDTH;
    const H = GAME_CONFIG.MAP_HEIGHT;
    const structures: Vector2D[] = [
      { x: 100, y: H / 2 }, { x: W - 100, y: H / 2 },
      { x: 400, y: H / 2 }, { x: W - 400, y: H / 2 },
      { x: 800, y: H / 2 }, { x: W - 800, y: H / 2 },
      { x: W / 2, y: H / 2 },
    ];
    const rnd = mulberry32(4242);
    const bushes: Array<{ x: number; z: number; r: number; twin: boolean }> = [];
    for (let tries = 0; tries < 300 && bushes.length < 26; tries++) {
      const x = 250 + rnd() * (W - 500);
      const z = 150 + rnd() * (H - 300);
      const p = { x, y: z };
      if (distToLanes(p, engine.lanes) < 110) continue;
      if (structures.some((s) => Math.hypot(s.x - x, s.y - z) < 220)) continue;
      if (engine.monsterCamps.some((c) => Math.hypot(c.pos.x - x, c.pos.y - z) < 130)) continue;
      bushes.push({ x, z, r: 16 + rnd() * 14, twin: rnd() > 0.7 });
    }
    return { bushes };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  React.useEffect(() => {
    const found: Array<{ m: THREE.Mesh; p: number }> = [];
    group.current?.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.userData.fire !== undefined) {
        found.push({ m: mesh, p: mesh.userData.fire as number });
      }
    });
    fires.current = found;
  }, []);

  // useMemo materials aren't R3F-disposed (only JSX-created ones are), so
  // release them here; shared G.* geometries stay alive intentionally.
  React.useEffect(() => {
    const m = mats;
    return () => {
      for (const mat of Object.values(m)) mat.dispose();
    };
  }, [mats]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (const f of fires.current) {
      const k = 1 + Math.sin(t * 13 + f.p) * 0.12 + Math.sin(t * 29 + f.p * 2) * 0.06;
      f.m.scale.set(k, 1 + (k - 1) * 1.6, k);
    }
  });

  const W = GAME_CONFIG.MAP_WIDTH;
  const H = GAME_CONFIG.MAP_HEIGHT;
  const brazierX = [800, 1500, 2200];
  const brazierZ = [H / 2 - 190, H / 2 + 190];
  const banners: Array<{ x: number; z: number; blue: boolean }> = [
    { x: 260, z: H / 2 - 170, blue: true },
    { x: 260, z: H / 2 + 170, blue: true },
    { x: 2740, z: H / 2 - 170, blue: false },
    { x: 2740, z: H / 2 + 170, blue: false },
  ];

  return (
    <group ref={group}>
      {brazierX.map((x) =>
        brazierZ.map((z) => (
          <group key={`${x}-${z}`} position={[x, 0, z]}>
            <mesh geometry={G.cyl(12, 16, 12, 8)} material={mats.stone} position={[0, 6, 0]} castShadow />
            <mesh geometry={G.cyl(3, 3, 44, 6)} material={mats.dark} position={[0, 30, 0]} />
            <mesh geometry={G.cyl(13, 7, 10, 8)} material={mats.dark} position={[0, 55, 0]} />
            <mesh geometry={G.sph(8, 8, 6)} material={mats.fire} position={[0, 64, 0]} userData={{ fire: x + z }} />
            <mesh geometry={G.ring(10, 22)} material={mats.halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.2, 0]} />
          </group>
        ))
      )}
      {spots.bushes.map((b, i) => (
        <group key={i} position={[b.x, 0, b.z]}>
          <mesh geometry={G.ico(b.r)} material={i % 2 ? mats.bush : mats.bush2} position={[0, b.r * 0.55, 0]} scale={[1, 0.7, 1]} />
          {b.twin && (
            <mesh geometry={G.ico(b.r * 0.55)} material={mats.bush2} position={[b.r * 0.8, b.r * 0.3, b.r * 0.4]} scale={[1, 0.7, 1]} />
          )}
        </group>
      ))}
      {banners.map((b, i) => (
        <group key={i} position={[b.x, 0, b.z]}>
          <mesh geometry={G.cyl(2.5, 2.5, 100, 6)} material={mats.dark} position={[0, 50, 0]} />
          <mesh geometry={G.box(34, 3, 3)} material={mats.dark} position={[15, 92, 0]} />
          <mesh geometry={G.plane(30, 44)} material={b.blue ? mats.blue : mats.red} position={[16, 68, 0]} />
          <mesh geometry={G.sph(4)} material={mats.gold} position={[0, 102, 0]} />
        </group>
      ))}
      <mesh geometry={G.ring(150, 168)} material={mats.halo} rotation={[-Math.PI / 2, 0, 0]} position={[1500, 1.2, H / 2]} />
      {/* Subtle playable-bounds frame (visual only, clear of all units) */}
      <mesh geometry={G.box(W + 24, 4, 12)} material={mats.edge} position={[W / 2, 2, -6]} />
      <mesh geometry={G.box(W + 24, 4, 12)} material={mats.edge} position={[W / 2, 2, H + 6]} />
      <mesh geometry={G.box(12, 4, H + 24)} material={mats.edge} position={[-6, 2, H / 2]} />
      <mesh geometry={G.box(12, 4, H + 24)} material={mats.edge} position={[W + 6, 2, H / 2]} />
    </group>
  );
};

