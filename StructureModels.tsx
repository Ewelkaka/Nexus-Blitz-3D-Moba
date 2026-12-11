import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Entity } from './game/types';
import {
  G, PAL, teamPalette, merged, displaced, vcolMatte, vcolMetal, vcolGlow,
  ringMat, stoneMat, woodMat, barkMat, crystalMat, runeMat, haloMat, spriteMat,
  B, S, CY, KN, TO, OC,
} from './Materials';

// Fantasy structures & terrain: stone blockwork with normal maps, rune
// inlays, floating crystals, natural trees and rocks. Static parts merged.

// Tower: stone blockwork base + shaft, wooden war platform, dark steel roof,
// floating team crystal with halo.
export const TowerModel: React.FC<{ entity: Entity }> = ({ entity }) => {
  const pal = teamPalette(entity.team);
  const crystal = useRef<THREE.Group>(null);

  const trim = merged(`tw-trim-${entity.team}`, [
    TO(52, 3, PAL.STEEL_DARK, [0, 20, 0], [Math.PI / 2, 0, 0]),
    TO(42, 2.5, PAL.STEEL_DARK, [0, 62, 0], [Math.PI / 2, 0, 0]),
    TO(54, 2.5, PAL.STEEL_DARK, [0, 92, 0], [Math.PI / 2, 0, 0]),
    B(10, 14, 3, PAL.WOOD, [0, 30, 46]),
    B(12, 3, 3.5, PAL.STEEL_DARK, [0, 38, 46]),
    KN(4, 10, PAL.GOLD, [0, 138, 0]),
  ]);
  const roof = merged('tw-roof', [
    KN(58, 34, '#2b3550', [0, 116, 0], undefined, 10),
    CY(54, 58, 8, '#1e293b', [0, 101, 0], undefined, 10),
  ]);
  const core = merged(`tw-core-${entity.team}`, [
    S(8, teamPalette(entity.team).light, [0, 0, 0]),
  ]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (crystal.current) {
      crystal.current.rotation.y = t * 0.6;
      crystal.current.position.y = 128 + Math.sin(t * 1.4) * 4;
    }
  });

  return (
    <group>
      <mesh geometry={G.ring(60, 70)} material={ringMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <mesh geometry={G.cyl(56, 68, 18, 12)} material={stoneMat()} position={[0, 9, 0]} castShadow />
      <mesh geometry={G.circle(46)} material={runeMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 18.5, 0]} />
      <mesh geometry={G.cyl(38, 50, 74, 12)} material={stoneMat()} position={[0, 55, 0]} castShadow />
      <mesh geometry={trim} material={vcolMetal()} />
      <mesh geometry={G.cyl(54, 54, 10, 12)} material={woodMat()} position={[0, 96, 0]} castShadow />
      <mesh geometry={G.cyl(40, 44, 8, 10)} material={woodMat()} position={[0, 104, 0]} />
      <mesh geometry={roof} material={vcolMatte()} castShadow />
      <group ref={crystal} position={[0, 128, 0]}>
        <mesh geometry={G.octa(16)} material={crystalMat(pal.main)} />
        <mesh geometry={core} material={vcolGlow()} />
      </group>
      <sprite material={spriteMat(pal.main)} position={[0, 128, 0]} scale={[90, 90, 1]} />
    </group>
  );
};

// Nexus: faction heart — stepped stone dais with a glowing rune circle,
// corner pylons, massive spinning crystal with orbiting shards + sky beam.
export const NexusModel: React.FC<{ entity: Entity }> = ({ entity }) => {
  const pal = teamPalette(entity.team);
  const crystal = useRef<THREE.Group>(null);
  const shards = useRef<THREE.Group>(null);

  const pylons = merged(`nx-pylons-${entity.team}`, [
    CY(6, 9, 56, '#273449', [-78, 28, -78]),
    CY(6, 9, 56, '#273449', [78, 28, -78]),
    CY(6, 9, 56, '#273449', [-78, 28, 78]),
    CY(6, 9, 56, '#273449', [78, 28, 78]),
    CY(9, 6, 8, '#273449', [-78, 58, -78]),
    CY(9, 6, 8, '#273449', [78, 58, -78]),
    CY(9, 6, 8, '#273449', [-78, 58, 78]),
    CY(9, 6, 8, '#273449', [78, 58, 78]),
  ]);
  const tips = merged(`nx-tips-${entity.team}`, [
    S(5, pal.light, [-78, 66, -78]),
    S(5, pal.light, [78, 66, -78]),
    S(5, pal.light, [-78, 66, 78]),
    S(5, pal.light, [78, 66, 78]),
  ]);
  const shardGeo = merged(`nx-shards-${entity.team}`, [
    OC(7, pal.light, [58, 0, 0]),
    OC(5, pal.light, [-29, 8, 50]),
    OC(5, pal.light, [-29, -6, -50]),
  ]);
  const heartGeo = merged(`nx-heart-${entity.team}`, [
    OC(30, pal.light, [0, 0, 0], [1, 1.45, 1]),
  ]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (crystal.current) {
      crystal.current.rotation.y = t * 0.4;
      crystal.current.position.y = 100 + Math.sin(t * 1.1) * 5;
    }
    if (shards.current) {
      shards.current.rotation.y = -t * 0.9;
      shards.current.position.y = 100 + Math.sin(t * 1.1 + 1) * 7;
    }
  });

  return (
    <group>
      <mesh geometry={G.ring(95, 112)} material={ringMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <mesh geometry={G.cyl(88, 104, 16, 14)} material={stoneMat()} position={[0, 8, 0]} castShadow />
      <mesh geometry={G.cyl(60, 74, 22, 12)} material={stoneMat()} position={[0, 27, 0]} castShadow />
      <mesh geometry={G.circle(58)} material={runeMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 38.5, 0]} />
      <mesh geometry={pylons} material={vcolMatte()} castShadow />
      <mesh geometry={tips} material={vcolGlow()} />
      <group ref={crystal} position={[0, 100, 0]}>
        <mesh geometry={G.octa(52)} material={crystalMat(pal.main)} scale={[1, 1.45, 1]} />
        <mesh geometry={heartGeo} material={vcolGlow()} />
      </group>
      <group ref={shards} position={[0, 100, 0]}>
        <mesh geometry={shardGeo} material={vcolGlow()} />
      </group>
      <mesh geometry={G.cyl(26, 40, 320, 12)} material={haloMat(pal.main)} position={[0, 190, 0]} />
      <sprite material={spriteMat(pal.main)} position={[0, 100, 0]} scale={[220, 220, 1]} />
    </group>
  );
};

// Inhibitor: rune-etched stone seat with a floating team crystal.
export const InhibitorModel: React.FC<{ entity: Entity }> = ({ entity }) => {
  const pal = teamPalette(entity.team);
  const crystal = useRef<THREE.Group>(null);
  const r = entity.radius;

  const seat = merged(`in-seat-${entity.team}`, [
    B(r * 1.5, 10, r * 1.5, '#3b4763', [0, 5, 0]),
  ]);
  const bands = merged(`in-bands-${entity.team}`, [
    TO(r * 0.72, 3, pal.main, [0, 16, 0], [Math.PI / 2, 0, 0]),
    TO(r * 0.5, 2, pal.light, [0, 16.5, 0], [Math.PI / 2, 0, 0]),
  ]);
  const gem = merged(`in-gem-${entity.team}`, [
    OC(r * 0.5, pal.light, [0, 0, 0], [1, 1.6, 1]),
  ]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (crystal.current) {
      crystal.current.rotation.y = t * 0.8;
      crystal.current.position.y = r * 1.5 + Math.sin(t * 1.6) * 5;
    }
  });

  return (
    <group>
      <mesh geometry={G.ring(r * 1.0, r * 1.2)} material={ringMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <mesh geometry={G.cyl(r * 0.85, r * 1.05, 14, 12)} material={stoneMat()} position={[0, 7, 0]} castShadow />
      <mesh geometry={seat} material={vcolMatte()} position={[0, 14, 0]} />
      <mesh geometry={bands} material={vcolGlow()} position={[0, 14, 0]} />
      <mesh geometry={G.circle(r * 0.8)} material={runeMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 24.5, 0]} />
      <group ref={crystal} position={[0, r * 1.5, 0]}>
        <mesh geometry={G.octa(r * 0.55)} material={crystalMat(pal.main)} scale={[1, 1.6, 1]} />
        <mesh geometry={gem} material={vcolGlow()} />
      </group>
    </group>
  );
};

// Natural tree: bark trunk with branches + layered wind-shaped canopy.
// NOTE (Stage A): shared authored GLBs exist (assets/spark/imported/
// env-tree.glb, env-rock.glb) as the Unity source; web keeps these
// higher-detail procedural models deliberately (near-camera dressing).
export const TreeModel: React.FC = () => {
  const trunk = merged('tree-trunk', [
    CY(5, 8.5, 30, '#ffffff', [0, 15, 0], undefined, 8),
    CY(2.5, 3.5, 18, '#ffffff', [6, 32, 2], [0, 0, -0.6], 6),
    CY(2, 3, 15, '#ffffff', [-5, 36, -3], [0.25, 0, 0.55], 6),
    CY(1.8, 2.6, 13, '#ffffff', [1, 40, 5], [-0.5, 0, 0.1], 6),
  ]);
  const canopy = merged('tree-canopy', [
    { geo: displaced('can-a', G.ico(24, 1), 0.45, 11), color: '#1f5c3d', p: [0, 48, 0] },
    { geo: displaced('can-b', G.ico(18, 1), 0.45, 22), color: '#2a7a4e', p: [10, 60, 4] },
    { geo: displaced('can-c', G.ico(15, 1), 0.45, 33), color: '#1f5c3d', p: [-9, 62, -5] },
    { geo: displaced('can-d', G.ico(12, 1), 0.4, 44), color: '#35945c', p: [2, 72, 0] },
  ]);
  return (
    <group>
      <mesh geometry={trunk} material={barkMat()} castShadow />
      <mesh geometry={canopy} material={vcolMatte()} castShadow />
    </group>
  );
};

// Natural rock: displaced boulders with moss cap.
export const RockModel: React.FC<{ radius: number }> = ({ radius }) => {
  const rock = merged(`rock-${Math.round(radius)}`, [
    { geo: displaced(`rk-a-${Math.round(radius)}`, G.dodeca(radius), 0.5, 55), color: '#64748b', p: [0, radius * 0.5, 0], s: [1, 0.75, 1] },
    { geo: displaced(`rk-b-${Math.round(radius)}`, G.dodeca(radius * 0.45), 0.5, 66), color: '#475569', p: [radius * 0.7, radius * 0.22, radius * 0.3] },
    { geo: displaced(`rk-c-${Math.round(radius)}`, G.dodeca(radius * 0.3), 0.4, 77), color: '#2c5f3f', p: [-radius * 0.25, radius * 0.72, -radius * 0.1] },
  ]);
  return (
    <group>
      <mesh geometry={rock} material={vcolMatte()} castShadow />
    </group>
  );
};
