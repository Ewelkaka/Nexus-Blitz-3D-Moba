import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GAME_CONFIG, Vector2D } from './game/types';
import type { GameEngine } from './game/engine';
import { G, PL, S, CY, grassMat, leafMat, barkMat, rockMat, merged, displaced, mulberry32, makeCanvas, heightToNormal, canvasTex, vcolMatte } from './Materials';
import { useEnvironmentData, makeEnvTextures, envNormalQuat, loadScatterGltf, modelFamilyMaterial, type EnvironmentData } from './environment';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

// Visual-only height field. Server movement, collision and targeting remain
// 2D; this function only gives the browser surface enough relief to catch
// light and break the flat-plane look without creating gameplay obstacles.
export function terrainHeight(x: number, z: number): number {
  const W = GAME_CONFIG.MAP_WIDTH;
  const H = GAME_CONFIG.MAP_HEIGHT;
  const ridge = Math.sin(x * 0.0041 + Math.sin(z * 0.0022) * 1.7)
    + Math.sin(z * 0.0093 + x * 0.0014) * 0.45;
  const basin = Math.cos((x - W * 0.5) * 0.0024) * Math.sin((z - H * 0.5) * 0.0031);
  const edgeFalloff = Math.min(1, Math.min(x, W - x, z, H - z) / 260);
  return THREE.MathUtils.clamp((ridge * 1.35 + basin * 1.1) * Math.max(0.35, edgeFalloff), -3.2, 3.2);
}

function makeTerrainGeometry(sampleHeight?: ((x: number, z: number) => number) | null): THREE.BufferGeometry {
  const W = GAME_CONFIG.MAP_WIDTH;
  const H = GAME_CONFIG.MAP_HEIGHT;
  const cols = 96;
  const rows = 64;
  const geometry = new THREE.PlaneGeometry(W, H, cols, rows);
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const localX = pos.getX(i);
    const localZ = pos.getY(i);
    const wx = localX + W / 2; const wz = localZ + H / 2;
    // D27.2: shared generator heightmap when loaded, analytic fallback otherwise.
    pos.setXYZ(i, wx, sampleHeight ? sampleHeight(wx, wz) : terrainHeight(wx, wz), wz);
  }
  // PlaneGeometry faces +Z; its vertices now live in the XZ plane, so the
  // winding must be reversed to face +Y (otherwise the ground is
  // backface-culled from the game camera and normals point down).
  const index = geometry.index!;
  const arr = index.array as Uint16Array | Uint32Array;
  for (let i = 0; i < arr.length; i += 3) {
    const a = arr[i]; arr[i] = arr[i + 2]; arr[i + 2] = a;
  }
  index.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function makeStreamGeometry(startZ: number, endZ: number, phase: number, sampleHeight?: ((x: number, z: number) => number) | null): THREE.BufferGeometry {
  const W = GAME_CONFIG.MAP_WIDTH;
  const segments = 22;
  const width = 72;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = THREE.MathUtils.lerp(startZ, endZ, t);
    const x = W * 0.5 + Math.sin(t * Math.PI * 1.6 + phase) * 120 + Math.sin(t * Math.PI * 4 + phase) * 32;
    const dx = Math.cos(t * Math.PI * 1.6 + phase) * 120 * Math.PI * 1.6 / (endZ - startZ);
    const dz = 1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const leftX = x + nx * width;
    const leftZ = z + nz * width;
    const rightX = x - nx * width;
    const rightZ = z - nz * width;
    const y = (sampleHeight ? sampleHeight(x, z) : terrainHeight(x, z)) + 1.1;
    vertices.push(leftX, y, leftZ, rightX, y, rightZ);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const WaterFeature: React.FC<{ sampleHeight?: ((x: number, z: number) => number) | null }> = ({ sampleHeight }) => {
  const upper = useMemo(() => makeStreamGeometry(245, 820, 0.3, sampleHeight), [sampleHeight]);
  const lower = useMemo(() => makeStreamGeometry(1180, 1755, 2.4, sampleHeight), [sampleHeight]);
  const material = useMemo(() => new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.y += sin(p.x * 0.018 + uTime * 0.9) * 0.35 + sin(p.z * 0.026 - uTime * 0.65) * 0.22;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float ripple = 0.5 + 0.5 * sin(vUv.y * 42.0 + uTime * 1.4);
        vec3 deep = vec3(0.015, 0.18, 0.27);
        vec3 light = vec3(0.02, 0.62, 0.67);
        vec3 color = mix(deep, light, ripple * 0.22 + 0.12);
        gl_FragColor = vec4(color, 0.72);
      }
    `,
  }), []);
  useFrame(({ clock }) => { material.uniforms.uTime.value = clock.elapsedTime; });
  useEffect(() => () => {
    upper.dispose();
    lower.dispose();
    material.dispose();
  }, [upper, lower, material]);
  return <group name="AetherStreams">
    <mesh geometry={upper} material={material} raycast={() => null} />
    <mesh geometry={lower} material={material} raycast={() => null} />
  </group>;
};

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

// D27.2 splat material: MeshStandardMaterial whose map channel carries the
// splat weights; onBeforeCompile replaces the diffuse map sample with a
// 5-layer blend (grass/dirt/rock/sand from splat RGBA + moss grayscale) of
// the generator's tileable layer albedos, tiled in world space (140u/tile,
// same constant as the Unity TerrainSplat shader). Lighting, shadows and
// fog stay on the standard pipeline.
function makeSplatMaterial(env: EnvironmentData): THREE.MeshStandardMaterial {
  const tex = makeEnvTextures(env);
  const mat = new THREE.MeshStandardMaterial({
    map: tex.splat,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.7,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uMossMap = { value: tex.moss };
    shader.uniforms.uLayerGrass = { value: tex.layers.grass };
    shader.uniforms.uLayerDirt = { value: tex.layers.dirt };
    shader.uniforms.uLayerRock = { value: tex.layers.rock };
    shader.uniforms.uLayerSand = { value: tex.layers.sand };
    shader.uniforms.uLayerMoss = { value: tex.layers.moss };
    shader.vertexShader = 'varying vec3 vWorldPosEco;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvWorldPosEco = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
    shader.fragmentShader = [
      'uniform sampler2D uMossMap;',
      'uniform sampler2D uLayerGrass;',
      'uniform sampler2D uLayerDirt;',
      'uniform sampler2D uLayerRock;',
      'uniform sampler2D uLayerSand;',
      'uniform sampler2D uLayerMoss;',
      'varying vec3 vWorldPosEco;',
      'vec2 rotEco(vec2 uv, float a) { float c = cos(a); float s = sin(a); return vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c); }',
      '',
      shader.fragmentShader,
    ].join('\n').replace(
      '#include <map_fragment>',
      [
        'vec4 splatW = texture2D(map, vMapUv);',
        'float mossW = texture2D(uMossMap, vMapUv).r;',
        'vec2 duvEco = vWorldPosEco.xz / 140.0;',
        'float varEco = 0.92 + 0.08 * sin(vWorldPosEco.x * 0.013 + sin(vWorldPosEco.z * 0.017) * 2.0) + 0.04 * sin(vWorldPosEco.z * 0.031 + 1.3);',
        'vec3 albEco = texture2D(uLayerGrass, rotEco(duvEco * 1.00, 0.0)).rgb * splatW.r',
        '  + texture2D(uLayerDirt, rotEco(duvEco * 0.83, 0.6)).rgb * splatW.g',
        '  + texture2D(uLayerRock, rotEco(duvEco * 1.17, 2.1)).rgb * splatW.b',
        '  + texture2D(uLayerSand, rotEco(duvEco * 0.91, 3.9)).rgb * splatW.a',
        '  + texture2D(uLayerMoss, rotEco(duvEco * 1.31, 5.2)).rgb * mossW;',
        'albEco *= varEco;',
        'albEco /= max(splatW.r + splatW.g + splatW.b + splatW.a + mossW, 1e-4);',
        'diffuseColor.rgb = albEco;',
      ].join('\n'),
    );
  };
  mat.customProgramCacheKey = () => 'AetherTerrainSplat';
  (mat as any).userData.envTextures = tex;
  return mat;
}

export const ArenaGround: React.FC<GroundProps> = ({ engine, onPointerDown, onPointerMove }) => {
  const env = useEnvironmentData();
  const maps = useMemo(() => {
    const map = paintGround(engine.lanes);
    map.anisotropy = 8;
    const normalMap = canvasTex(heightToNormal(paintGroundHeight(engine.lanes), 3.0), { srgb: false });
    normalMap.anisotropy = 8;
    const roughnessMap = canvasTex(paintGroundRough(engine.lanes), { srgb: false });
    return { map, normalMap, roughnessMap };
  }, [engine]);
  const terrainGeo = useMemo(() => makeTerrainGeometry(env?.sampleHeight ?? null), [env]);
  const splatMat = useMemo(() => (env ? makeSplatMaterial(env) : null), [env]);
  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      if (splatMat) {
        const tex = (splatMat as any).userData.envTextures as ReturnType<typeof makeEnvTextures> | undefined;
        if (tex) {
          tex.splat.dispose(); tex.moss.dispose();
          Object.values(tex.layers).forEach((t) => t.dispose());
        }
        splatMat.dispose();
      }
    };
  }, [terrainGeo, splatMat]);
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
      {/* Terrain geometry is already in world coordinates (0..3000 x 0..2000),
          so the mesh itself carries no rotation — only the -1 drop. */}
      {splatMat ? (
        <mesh
          geometry={terrainGeo}
          material={splatMat}
          position={[0, -1, 0]}
          receiveShadow
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onContextMenu={(e: any) => e.nativeEvent.preventDefault()}
        />
      ) : (
        <mesh
          position={[0, -1, 0]}
          receiveShadow
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onContextMenu={(e) => e.nativeEvent.preventDefault()}
        >
          <primitive object={terrainGeo} attach="geometry" />
          <meshStandardMaterial
            map={maps.map}
            normalMap={maps.normalMap}
            roughnessMap={maps.roughnessMap}
            roughness={1}
            metalness={0}
            envMapIntensity={0.7}
          />
        </mesh>
      )}
      <WaterFeature sampleHeight={env?.sampleHeight ?? null} />
      <GrassField engine={engine} />
    </>
  );
};

/** Instanced jungle canopy and rock formations. These are visual dressing only:
 * every placement is kept clear of lanes, structures and monster camps. */
const NaturalEnvironment: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const trunk = useRef<THREE.InstancedMesh>(null);
  const canopy = useRef<THREE.InstancedMesh>(null);
  const canopySmall = useRef<THREE.InstancedMesh>(null);
  const rocks = useRef<THREE.InstancedMesh>(null);
  const quality = React.useSyncExternalStore(subscribeQuality, () => getEffectiveProfile().tier);
  const env = useEnvironmentData();
  const data = useMemo(() => {
    const W = GAME_CONFIG.MAP_WIDTH;
    const H = GAME_CONFIG.MAP_HEIGHT;
    const structures: Vector2D[] = [
      { x: 100, y: H / 2 }, { x: W - 100, y: H / 2 },
      { x: 400, y: H / 2 }, { x: W - 400, y: H / 2 },
      { x: 800, y: H / 2 }, { x: W - 800, y: H / 2 },
      { x: W / 2, y: H / 2 },
    ];
    const camps = engine.monsterCamps.map((c) => c.pos);
    // D27.2: shared generator scatter (same seed/positions as Unity) when loaded.
    if (env?.scatter) {
      const trees = env.scatter.filter((i) => i.c === 'tree');
      const rocks = env.scatter.filter((i) => i.c === 'rock');
      if (trees.length > 0) {
        const rnd2 = mulberry32(2701);
        const treeMatrices: THREE.Matrix4[] = []; const topMatrices: THREE.Matrix4[] = [];
        const lowMatrices: THREE.Matrix4[] = []; const rockMatrices: THREE.Matrix4[] = [];
        const treeColors: THREE.Color[] = []; const canopyColors: THREE.Color[] = []; const rockColors: THREE.Color[] = [];
        const m2 = new THREE.Matrix4(); const p2 = new THREE.Vector3(); const s2 = new THREE.Vector3();
        const col2 = (hex: string, a: number) => new THREE.Color(hex).multiplyScalar(a);
        for (const it of trees) {
          const groundY = env.sampleHeight(it.x, it.z);
          const height = 95 * it.s;
          const width = 30 * it.s;
          const q2 = envNormalQuat(env.sampleHeight, it.x, it.z, it.r);
          p2.set(it.x, groundY + height * 0.5, it.z); s2.set(0.6 + 0.5 * it.s, height / 100, 0.6 + 0.5 * it.s);
          m2.compose(p2, q2, s2); treeMatrices.push(m2.clone());
          p2.set(it.x, groundY + height + 10, it.z); s2.set(width, width * 0.85, width);
          m2.compose(p2, q2, s2); topMatrices.push(m2.clone());
          p2.set(it.x + (rnd2() - 0.5) * width * 0.85, groundY + height + width * 0.58, it.z + (rnd2() - 0.5) * width * 0.75);
          s2.set(width * 0.72, width * 0.72, width * 0.72);
          m2.compose(p2, q2, s2); lowMatrices.push(m2.clone());
          treeColors.push(col2(rnd2() > 0.5 ? '#68452f' : '#513b31', 0.82 + rnd2() * 0.34));
          canopyColors.push(col2(['#315b3b', '#3d6941', '#456d42', '#284e3b'][Math.floor(rnd2() * 4)], 0.85 + rnd2() * 0.28));
        }
        for (const it of rocks) {
          const radius = it.s * 0.6;
          const q2 = envNormalQuat(env.sampleHeight, it.x, it.z, it.r);
          p2.set(it.x, env.sampleHeight(it.x, it.z) + radius * 0.64, it.z);
          s2.set(radius * (0.8 + rnd2() * 0.7), radius * (0.55 + rnd2() * 0.52), radius * (0.72 + rnd2() * 0.58));
          m2.compose(p2, q2, s2); rockMatrices.push(m2.clone());
          rockColors.push(col2(rnd2() > 0.72 ? '#59664e' : '#646b79', 0.78 + rnd2() * 0.32));
        }
        return { treeMatrices, topMatrices, lowMatrices, rockMatrices, treeColors, canopyColors, rockColors };
      }
    }
    const rnd = mulberry32(270027);
    const treeMatrices: THREE.Matrix4[] = [];
    const topMatrices: THREE.Matrix4[] = [];
    const lowMatrices: THREE.Matrix4[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const treeColors: THREE.Color[] = [];
    const canopyColors: THREE.Color[] = [];
    const rockColors: THREE.Color[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const color = (hex: string, amount: number) => new THREE.Color(hex).multiplyScalar(amount);
    for (let tries = 0; tries < 6000 && treeMatrices.length < 112; tries++) {
      const x = 170 + rnd() * (W - 340);
      const z = 125 + rnd() * (H - 250);
      const spot = { x, y: z };
      if (distToLanes(spot, engine.lanes) < 170) continue;
      if (structures.some((v) => Math.hypot(v.x - x, v.y - z) < 230)) continue;
      if (camps.some((v) => Math.hypot(v.x - x, v.y - z) < 155)) continue;
      if (treeMatrices.some((old) => {
        const qv = new THREE.Vector3().setFromMatrixPosition(old);
        return Math.hypot(qv.x - x, qv.z - z) < 82;
      })) continue;
      const height = 88 + rnd() * 62;
      const width = 25 + rnd() * 14;
      e.set(0, rnd() * Math.PI * 2, 0); q.setFromEuler(e);
      const groundY = terrainHeight(x, z);
      p.set(x, groundY + height * 0.5, z); s.set(0.72 + rnd() * 0.62, height / 100, 0.72 + rnd() * 0.62);
      m.compose(p, q, s); treeMatrices.push(m.clone());
      p.set(x, groundY + height + 10, z); s.set(width * (1 + rnd() * 0.28), width * (0.72 + rnd() * 0.24), width * (1 + rnd() * 0.24));
      m.compose(p, q, s); topMatrices.push(m.clone());
      p.set(x + (rnd() - 0.5) * width * 0.85, groundY + height + width * 0.58, z + (rnd() - 0.5) * width * 0.75);
      s.set(width * 0.72, width * 0.72, width * 0.72);
      m.compose(p, q, s); lowMatrices.push(m.clone());
      treeColors.push(color(rnd() > 0.5 ? '#68452f' : '#513b31', 0.82 + rnd() * 0.34));
      canopyColors.push(color(['#315b3b', '#3d6941', '#456d42', '#284e3b'][Math.floor(rnd() * 4)], 0.85 + rnd() * 0.28));
    }
    for (let tries = 0; tries < 8000 && rockMatrices.length < 150; tries++) {
      const x = 140 + rnd() * (W - 280);
      const z = 120 + rnd() * (H - 240);
      if (distToLanes({ x, y: z }, engine.lanes) < 118) continue;
      if (structures.some((v) => Math.hypot(v.x - x, v.y - z) < 175)) continue;
      if (camps.some((v) => Math.hypot(v.x - x, v.y - z) < 115)) continue;
      const radius = 12 + rnd() * 24;
      e.set((rnd() - 0.5) * 0.38, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.38); q.setFromEuler(e);
      p.set(x, terrainHeight(x, z) + radius * 0.64, z); s.set(radius * (0.8 + rnd() * 0.7), radius * (0.55 + rnd() * 0.52), radius * (0.72 + rnd() * 0.58));
      m.compose(p, q, s); rockMatrices.push(m.clone());
      rockColors.push(color(rnd() > 0.72 ? '#59664e' : '#646b79', 0.78 + rnd() * 0.32));
    }
    return { treeMatrices, topMatrices, lowMatrices, rockMatrices, treeColors, canopyColors, rockColors };
  }, [engine, env]);

  const counts = { LOW: 24, MEDIUM: 48, HIGH: 82, ULTRA: 112 } as const;
  const visibleTrees = counts[quality];
  const visibleRocks = Math.round(visibleTrees * 1.3);
  useEffect(() => {
    const write = (mesh: THREE.InstancedMesh | null, matrices: THREE.Matrix4[], colors?: THREE.Color[]) => {
      if (!mesh) return;
      matrices.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        if (colors) mesh.setColorAt(i, colors[i]);
      });
      mesh.count = Math.min(matrices.length, mesh === rocks.current ? visibleRocks : visibleTrees);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    write(trunk.current, data.treeMatrices, data.treeColors);
    write(canopy.current, data.topMatrices, data.canopyColors);
    write(canopySmall.current, data.lowMatrices, data.canopyColors);
    write(rocks.current, data.rockMatrices, data.rockColors);
  }, [data, visibleTrees, visibleRocks]);

  return <group>
    <instancedMesh ref={trunk} args={[undefined, undefined, data.treeMatrices.length]} castShadow receiveShadow>
      <cylinderGeometry args={[7, 11, 100, 7]} /><primitive object={barkMat()} attach="material" />
    </instancedMesh>
    <instancedMesh ref={canopy} args={[undefined, undefined, data.topMatrices.length]} castShadow receiveShadow>
      <primitive object={displaced('canopy-large', new THREE.IcosahedronGeometry(1, 2), 0.24, 1201)} attach="geometry" /><primitive object={leafMat()} attach="material" />
    </instancedMesh>
    <instancedMesh ref={canopySmall} args={[undefined, undefined, data.lowMatrices.length]} castShadow>
      <primitive object={displaced('canopy-small', new THREE.IcosahedronGeometry(1, 1), 0.18, 1202)} attach="geometry" /><primitive object={leafMat()} attach="material" />
    </instancedMesh>
    <instancedMesh ref={rocks} args={[undefined, undefined, data.rockMatrices.length]} castShadow receiveShadow>
      <primitive object={displaced('jungle-rock', new THREE.DodecahedronGeometry(1, 1), 0.28, 2301)} attach="geometry" /><primitive object={rockMat()} attach="material" />
    </instancedMesh>
  </group>;
};

// D27.3 scatter from real GLB assets (bush/flower/fern/root): each variant in
// public/assets/spark/imported is loaded once, its meshes merged per
// material, and instanced at the shared generator positions aligned to the
// shared terrain. Falls back to nothing when an asset fails (the procedural
// dressing elsewhere in the scene still renders).
const InstancedPart: React.FC<{
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  castShadow?: boolean;
}> = ({ geometry, material, matrices, castShadow }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const im = ref.current;
    if (!im) return;
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.count = matrices.length;
    im.instanceMatrix.needsUpdate = true;
  }, [matrices]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, matrices.length)]}
      castShadow={castShadow}
      receiveShadow={castShadow}
      frustumCulled={false}
    />
  );
};

const ScatterCards: React.FC = () => {
  const env = useEnvironmentData();
  const items = useMemo(
    () => (env?.scatter ?? []).filter(
      (i) => i.c === 'tree' || i.c === 'rock' || i.c === 'bush' || i.c === 'flower' || i.c === 'fern' || i.c === 'root',
    ),
    [env],
  );
  const ids = useMemo(() => Array.from(new Set(items.map((i) => i.asset))).sort(), [items]);
  const [assets, setAssets] = useState<Record<string, any>>({});

  useEffect(() => {
    let live = true;
    Promise.all(ids.map((id) => loadScatterGltf(id).then((g) => [id, g] as const).catch(() => null)))
      .then((pairs) => {
        if (!live) return;
        const next: Record<string, any> = {};
        for (const p of pairs) if (p) next[p[0]] = p[1];
        setAssets(next);
      });
    return () => { live = false; };
  }, [ids]);

  const groups = useMemo(() => {
    const out: Array<{ key: string; geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; castShadow: boolean }> = [];
    if (!env) return out;
    for (const [id, gltf] of Object.entries(assets)) {
      const mine = items.filter((i) => i.asset === id);
      if (mine.length === 0) continue;
      const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
      (gltf as any).scene.updateMatrixWorld(true);
      (gltf as any).scene.traverse((o: any) => {
        if (!o.isMesh) return;
        const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
        const material = modelFamilyMaterial(o.material?.name) ?? o.material;
        const list = byMaterial.get(material) ?? [];
        list.push(g.index ? g.toNonIndexed() : g);
        byMaterial.set(material, list);
      });
      for (const [material, geos] of byMaterial) {
        const geometry = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
        geos.forEach((g) => { if (g !== geometry) g.dispose(); });
        if (!geometry) continue;
        const matrices = mine.map((it) => new THREE.Matrix4().compose(
          new THREE.Vector3(it.x, env.sampleHeight(it.x, it.z), it.z),
          envNormalQuat(env.sampleHeight, it.x, it.z, it.r),
          new THREE.Vector3(it.s, it.s, it.s),
        ));
        out.push({ key: `${id}:${material.name || material.uuid}`, geometry, material, matrices, castShadow: mine[0].c === 'tree' || mine[0].c === 'rock' || mine[0].c === 'bush' });
      }
    }
    return out;
  }, [assets, items, env]);

  useEffect(() => () => { groups.forEach((g) => g.geometry.dispose()); }, [groups]);

  if (!env?.scatter) return null;
  return (
    <group name="ScatterCards">
      {groups.map((g) => (
        <InstancedPart key={g.key} geometry={g.geometry} material={g.material} matrices={g.matrices} castShadow={g.castShadow} />
      ))}
    </group>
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
  const env = useEnvironmentData();

  const data = useMemo(() => {
    const geo = merged('grass-cross', [
      { geo: G.plane(34, 44), color: '#ffffff', p: [0, 22, 0] },
      { geo: G.plane(34, 44), color: '#ffffff', p: [0, 22, 0], r: [0, Math.PI / 2, 0] },
    ]);
    // D27.2: generator grass scatter (shared positions/seed with Unity).
    if (env?.scatter) {
      const grassItems = env.scatter.filter((i) => i.c === 'grass');
      if (grassItems.length > 0) {
        const m2 = new THREE.Matrix4(); const v2 = new THREE.Vector3(); const sc2 = new THREE.Vector3();
        const mats4 = grassItems.map((it) => {
          const q2 = envNormalQuat(env.sampleHeight, it.x, it.z, it.r);
          v2.set(it.x, env.sampleHeight(it.x, it.z), it.z);
          sc2.set(it.s, it.s, it.s);
          m2.compose(v2, q2, sc2);
          return m2.clone();
        });
        return { geo, mats4 };
      }
    }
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
      v.set(x, env?.sampleHeight ? env.sampleHeight(x, z) : terrainHeight(x, z), z);
      m.compose(v, q, sc);
      mats4.push(m.clone());
    }
    return { geo, mats4 };
  }, [engine, env]);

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

  return <instancedMesh ref={ref} args={[data.geo, grassMat(), Math.max(GRASS_MAX, data.mats4.length)]} frustumCulled={false} />;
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
  const env = useEnvironmentData();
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
      {!env?.scatter && <NaturalEnvironment engine={engine} />}
      <ScatterCards />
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
        <group key={i} position={[b.x, env ? env.sampleHeight(b.x, b.z) : 0, b.z]}>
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

