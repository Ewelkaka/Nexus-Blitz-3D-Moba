import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Entity, EntityType, MinionType, TerrainType, HEROES, HeroClass, Team } from './game/types';
import {
  G, PAL, teamPalette, merged, vcolMatte, vcolMetal, vcolGlow, ringMat, capeMat,
  B, S, CY, KN, TO, OC, DM,
} from './Materials';
import { CharacterRig } from './CharacterRig';
import { useGLTF } from './components/three-compat/GLTF';
import { heroSkinById } from './game/heroData';
import { isSparkEnabled, loadSparkManifest, sparkModelForRace, loadAppearanceManifest } from './game/sparkAssets';

// GLB-driven units (Quaternius CC0 rigs) + procedural small beasts.
// Visual scale matches the previous tuning; hitboxes stay engine-side.

// Minion grafts are authored in game world units (designHeight = unit height,
// extraScale 1) in the bind-pose world frame; rotations below are the inverse
// bind quats of the anchor bones (see glb-probe5), so grafts sit exactly on
// the body and follow the bones through every animation clip.
const MM_SHIELD_ROT: [number, number, number] = [-0.775, 1.530, -2.472];
const MM_SHIELD_POS: [number, number, number] = [0.401, 4.915, 5.429];

// Melee: round shield strapped to the left forearm (single matte graft:
// painted steel reads fine at minion size) + gold hood band with team brow.
function mmShield(pal: { cloth: string; dark: string; light: string }): THREE.BufferGeometry {
  return merged(`mm-shield-${pal.cloth}`, [
    CY(7.5, 7.5, 2.2, pal.cloth, [0, 0, 0], [0, 0, -Math.PI / 2], 18),
    CY(5.2, 5.2, 2.6, pal.dark, [0, 0, 0], [0, 0, -Math.PI / 2], 18),
    B(0.6, 11, 1.8, pal.light, [1.35, 0, 0]),
    B(0.6, 1.8, 11, pal.light, [1.35, 0, 0]),
    TO(7.5, 0.9, '#cbd5e1', [0, 0, 0], [0, Math.PI / 2, 0]),
    S(1.9, '#64748b', [1.6, 0, 0]),
    S(2.2, PAL.LEATHER, [-1.2, 0, 0], [0.6, 1, 1]),
  ]);
}
function mmHoodTrim(pal: { cloth: string; light: string }): THREE.BufferGeometry {
  return merged(`mm-hoodtrim-${pal.cloth}`, [
    TO(6.4, 1.0, PAL.GOLD, [0, -2.5, 0], [Math.PI / 2, 0, 0]),
    B(6, 1.2, 1.0, pal.cloth, [0, 1.8, 4.2]),
    OC(1.0, pal.light, [0, 1.8, 4.9]),
  ]);
}

// Ranged: cloth cloak with gold hem (cape finish), team hood over the hair,
// crossbow worn across the back so the silhouette reads "ranged" instantly.
function rgCloak(pal: { cloth: string; dark: string }): THREE.BufferGeometry {
  return merged(`rg-cloak-${pal.cloth}`, [
    B(12, 2.5, 7.5, pal.dark, [0, 5.5, -1.5]),
    B(11, 22, 1, pal.cloth, [0, -7, -5], [-0.1, 0, 0]),
    B(13, 9, 1, pal.cloth, [0, -19, -6.5], [-0.18, 0, 0]),
    B(13.5, 1.2, 1.2, PAL.GOLD, [0, -23, -7.3]),
    B(5, 1.5, 1, PAL.GOLD, [0, 4, 3.4]),
  ]);
}
function rgHood(pal: { cloth: string; dark: string }): THREE.BufferGeometry {
  return merged(`rg-hood-${pal.cloth}`, [
    DM(8.5, pal.dark, [0, 4, -1.5]),
    S(8.5, pal.dark, [0, 1.5, -4], [1, 1.1, 1]),
    KN(2.8, 5.5, pal.cloth, [0, 8.5, -5], [-0.9, 0, 0]),
  ]);
}
const RG_XBOW = merged('rg-xbow', [
  B(1.6, 13, 1.6, PAL.WOOD, [3.5, -2, -7.5], [0, 0, 0.5]),
  B(9, 1.2, 1.2, '#cbd5e1', [0.8, 3.4, -7.6], [0, 0, 0.5]),
  B(0.5, 9, 0.5, PAL.BONE, [3.2, -1.5, -6.8], [0, 0, 0.5]),
  S(1.3, '#64748b', [0.8, 3.4, -7.0]),
]);

// Soldier: hooded adventurer with sword. Skirmisher: rogue with daggers.
export const MinionModel: React.FC<{ entity: Entity; mode?: 'live' | 'death' }> = ({ entity, mode = 'live' }) => {
  const pal = teamPalette(entity.team);
  const melee = entity.minionType !== MinionType.RANGED;
  const url = melee ? '/models/melee.glb' : '/models/ranged.glb';
  const clips = melee
    ? { idle: ['Idle_Sword', 'Idle'], walk: ['Walk'], attack: ['Sword_Slash'], death: ['Death'], hit: ['HitRecieve', 'HitRecieve_2'] }
    : { idle: ['Attacking_Idle', 'Idle'], walk: ['Walk'], attack: ['Dagger_Attack', 'Dagger_Attack2'], death: ['Death'], hit: ['RecieveHit', 'RecieveHit_Attacking'] };
  const h = melee ? 66 : 60;
  const ring: [number, number] = melee ? [16, 22] : [14, 20];
  return (
    <group>
      <mesh geometry={G.ring(ring[0], ring[1])} material={ringMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <CharacterRig
        url={url} entity={entity} height={h} team={entity.team} clips={clips} mode={mode}
        attackTimeScale={1.3}
        grafts={melee ? [
          { bone: 'LowerArm.L', geo: mmShield(pal), material: vcolMatte(), position: MM_SHIELD_POS, rotation: MM_SHIELD_ROT, designHeight: 66 },
          { bone: 'Head', geo: mmHoodTrim(pal), material: vcolMetal(), position: [-0.003, 2.294, -0.165], rotation: [-0.072, 0.005, 0.001], designHeight: 66 },
        ] : [
          { bone: 'Torso', geo: rgCloak(pal), material: capeMat(), rotation: [-0.191, 0, 0], designHeight: 60 },
          { bone: 'Head', geo: rgHood(pal), material: vcolMatte(), rotation: [-0.070, 0.001, 0], designHeight: 60 },
          { bone: 'Torso', geo: RG_XBOW, material: vcolMatte(), rotation: [-0.191, 0, 0], designHeight: 60 },
        ]}
      />
    </group>
  );
};

// Valkyrie grafts. The sword stays in the original 74-unit authoring space;
// the armor set is authored in game world units (designHeight 120) in the
// bind-pose world frame, following the measured bones (see glb-probe5).
const VK_SWORD = merged('vk-graft-sword', [
  B(3.4, 31, 1.4, '#e8eefc', [0, -17.5, 0]),
  B(1.1, 27, 1.6, PAL.STEEL_DARK, [0, -16.5, 0]),
  KN(2.5, 6, '#e8eefc', [0, -36, 0], [Math.PI, 0, 0], 4),
  B(15, 2.5, 3, PAL.GOLD, [0, 0, 0]),
  S(1.6, PAL.GOLD, [-7.5, 1, 0]),
  S(1.6, PAL.GOLD, [7.5, 1, 0]),
  CY(1.6, 1.6, 8, PAL.LEATHER, [0, 5, 0]),
  TO(1.8, 0.5, PAL.GOLD, [0, 3, 0], [Math.PI / 2, 0, 0]),
  TO(1.8, 0.5, PAL.GOLD, [0, 7, 0], [Math.PI / 2, 0, 0]),
  S(2.4, PAL.GOLD, [0, 10, 0]),
]);
function vkSwordGem(pal: { light: string }): THREE.BufferGeometry {
  return merged(`vk-graft-swordgem-${pal.light}`, [
    OC(1.7, pal.light, [0, 0, 2.5]),
    B(0.9, 23, 0.4, pal.light, [0, -17.5, 0.9]),
  ]);
}

// Heater shield strapped to the left forearm: team field, crusader cross,
// gold rim, boss spike, one magic gem.
function vkShieldMatte(pal: { cloth: string; dark: string; light: string }): THREE.BufferGeometry {
  return merged(`vk-graft-shieldmatte-${pal.cloth}`, [
    CY(13, 13, 2.5, pal.cloth, [0, 0, 0], [0, 0, -Math.PI / 2], 20),
    CY(9, 9, 2.9, pal.dark, [0, 0, 0], [0, 0, -Math.PI / 2], 20),
    B(0.7, 21, 3.2, pal.light, [1.5, 0, 0]),
    B(0.7, 3.2, 21, pal.light, [1.5, 0, 0]),
    S(4, PAL.LEATHER, [-2, 0, 0], [0.6, 1, 1]),
  ]);
}
const VK_SHIELD_METAL = merged('vk-graft-shieldmetal', [
  TO(13, 1.6, PAL.GOLD, [0, 0, 0], [0, Math.PI / 2, 0]),
  S(3.2, PAL.STEEL, [2, 0, 0]),
  KN(1.2, 4, PAL.STEEL, [5, 0, 0], [0, 0, -Math.PI / 2]),
  S(1.1, PAL.GOLD, [1.6, 6.5, 6.5]),
  S(1.1, PAL.GOLD, [1.6, -6.5, 6.5]),
  S(1.1, PAL.GOLD, [1.6, 6.5, -6.5]),
  S(1.1, PAL.GOLD, [1.6, -6.5, -6.5]),
]);
function vkShieldGlow(pal: { light: string }): THREE.BufferGeometry {
  return merged(`vk-graft-shieldglow-${pal.light}`, [
    OC(1.3, pal.light, [4.6, 0, 0]),
  ]);
}

// Cuirass: steel breastplate with gold waist trim, center ridge, gorget and
// fauld lame; team tabard, leather belt and straps; one chest gem.
const VK_CUIRASS_METAL = merged('vk-graft-cuirassmetal', [
  B(19, 18, 8, PAL.STEEL, [0, -3, 3.5]),
  B(19.6, 1.8, 8.4, PAL.GOLD, [0, -9.5, 3.5]),
  B(2.2, 13, 1.2, PAL.GOLD, [0, -2, 7.3]),
  CY(5.5, 6.5, 3.5, PAL.STEEL, [0, 7, 2]),
  B(16, 3, 7, PAL.STEEL_DARK, [0, -12.5, 2.5], [0.3, 0, 0]),
  S(2.2, PAL.GOLD, [0, 1.5, 7.2]),
]);
function vkCuirassMatte(pal: { cloth: string }): THREE.BufferGeometry {
  return merged(`vk-graft-cuirassmatte-${pal.cloth}`, [
    B(8, 20, 1.1, pal.cloth, [0, -14, 8.2]),
    B(14, 2.5, 9.5, PAL.LEATHER, [0, -11.5, 1.5]),
    B(1.5, 12, 7.6, PAL.LEATHER, [8.6, -4, -2.5]),
    B(1.5, 12, 7.6, PAL.LEATHER, [-8.6, -4, -2.5]),
  ]);
}
function vkCuirassGlow(pal: { light: string }): THREE.BufferGeometry {
  return merged(`vk-graft-cuirassglow-${pal.light}`, [
    OC(1.8, pal.light, [0, 1.5, 9.6]),
  ]);
}

// Pauldrons: steel dome, gold rim, team under-trim, enamel gem (one shared
// geometry for both shoulders; only the graft frames are mirrored).
function vkPauldron(pal: { cloth: string; light: string }): THREE.BufferGeometry {
  return merged(`vk-graft-pauldron-${pal.cloth}`, [
    DM(6.5, PAL.STEEL, [0, 0, 0]),
    CY(6.8, 6.8, 1.6, PAL.GOLD, [0, -1, 0]),
    CY(5.8, 6.2, 2.2, pal.cloth, [0, -2, 0]),
    OC(1.3, pal.light, [0, 0.5, 5.8]),
    S(1.2, PAL.GOLD, [0, 3, 5.6]),
  ]);
}

// Bracers hug the forearm segments (part rotations baked from the measured
// LowerArm->Wrist directions); steel shell, gold cuffs, team band, elbow cop.
const VK_BRACER_L_ALIGN: [number, number, number] = [0.039, -0.600, -3.017];
const VK_BRACER_R_ALIGN: [number, number, number] = [2.723, -0.217, -0.046];
function vkBracerL(pal: { cloth: string }): THREE.BufferGeometry {
  return merged(`vk-graft-bracerL-${pal.cloth}`, [
    CY(3.4, 3.9, 9, PAL.STEEL, [0, 0, 0], VK_BRACER_L_ALIGN),
    CY(4.0, 4.0, 1.6, PAL.GOLD, [0.37, -3.58, 0.12], VK_BRACER_L_ALIGN),
    CY(4.0, 4.0, 1.6, PAL.GOLD, [-0.37, 3.58, -0.12], VK_BRACER_L_ALIGN),
    CY(3.95, 3.95, 2.0, pal.cloth, [0, 0, 0], VK_BRACER_L_ALIGN),
    S(2.6, PAL.STEEL_DARK, [-0.57, 5.47, -0.18]),
  ]);
}
function vkBracerR(pal: { cloth: string }): THREE.BufferGeometry {
  return merged(`vk-graft-bracerR-${pal.cloth}`, [
    CY(3.4, 3.9, 9, PAL.STEEL, [0, 0, 0], VK_BRACER_R_ALIGN),
    CY(4.0, 4.0, 1.6, PAL.GOLD, [0.16, -3.29, 1.43], VK_BRACER_R_ALIGN),
    CY(4.0, 4.0, 1.6, PAL.GOLD, [-0.16, 3.29, -1.43], VK_BRACER_R_ALIGN),
    CY(3.95, 3.95, 2.0, pal.cloth, [0, 0, 0], VK_BRACER_R_ALIGN),
    S(2.6, PAL.STEEL_DARK, [-0.25, 5.03, -2.18]),
  ]);
}

// Greaves hug the shin segments; steel shell, gold cuffs, dark knee cop.
const VK_GREAVE_L_ALIGN: [number, number, number] = [-2.518, -1.121, 0.399];
const VK_GREAVE_R_ALIGN: [number, number, number] = [-3.058, 0.839, -0.037];
const VK_GREAVE_L = merged('vk-graft-greaveL', [
  CY(3.8, 4.4, 12, PAL.STEEL, [0, 0, 0], VK_GREAVE_L_ALIGN),
  CY(4.5, 4.5, 1.8, PAL.GOLD, [0.85, 4.76, 1.27], VK_GREAVE_L_ALIGN),
  CY(4.0, 4.0, 1.6, PAL.GOLD, [-0.93, -5.24, -1.4], VK_GREAVE_L_ALIGN),
  S(3.2, PAL.STEEL_DARK, [1.35, 7.62, 4.5]),
]);
const VK_GREAVE_R = merged('vk-graft-greaveR', [
  CY(3.8, 4.4, 12, PAL.STEEL, [0, 0, 0], VK_GREAVE_R_ALIGN),
  CY(4.5, 4.5, 1.8, PAL.GOLD, [-0.13, 4.99, 0.28], VK_GREAVE_R_ALIGN),
  CY(4.0, 4.0, 1.6, PAL.GOLD, [0.14, -5.48, -0.31], VK_GREAVE_R_ALIGN),
  S(3.2, PAL.STEEL_DARK, [-0.2, 7.98, 2.95]),
]);

// Gauntlets ride the wrists (hand articulation); steel cuff, gold band,
// dark knuckle mitt around the fist.
const VK_GAUNTLET_R_ALIGN: [number, number, number] = [2.857, -0.070, -0.010];
const VK_GAUNTLET_L_ALIGN: [number, number, number] = [-0.055, 0.758, -3.004];
const VK_GAUNTLET_R = merged('vk-graft-gauntletR', [
  CY(2.6, 3.0, 5, PAL.STEEL, [0.035, -3.36, 0.98], VK_GAUNTLET_R_ALIGN),
  CY(3.1, 3.1, 1.2, PAL.GOLD, [0.01, -1.15, 0.34], VK_GAUNTLET_R_ALIGN),
  B(4.8, 3.2, 4.0, PAL.STEEL_DARK, [0.05, -4.32, 1.5]),
]);
const VK_GAUNTLET_L = merged('vk-graft-gauntletL', [
  CY(2.6, 3.0, 5, PAL.STEEL, [0.35, -3.48, -0.14], VK_GAUNTLET_L_ALIGN),
  CY(3.1, 3.1, 1.2, PAL.GOLD, [0.12, -1.19, -0.05], VK_GAUNTLET_L_ALIGN),
  B(4.8, 3.2, 4.0, PAL.STEEL_DARK, [0.45, -4.48, 0.1]),
]);

// Diadem: gold band, wing fins, back knot, one team gem.
const VK_DIADEM_METAL = merged('vk-graft-diadem', [
  TO(6.8, 1.0, PAL.GOLD, [0, 6.5, 0.5], [Math.PI / 2, 0, 0]),
  S(2.0, PAL.GOLD, [0, 6.5, 7.0]),
  KN(1.6, 7, PAL.STEEL, [7.2, 7, -0.5], [0, 0, -0.9]),
  KN(1.6, 7, PAL.STEEL, [-7.2, 7, -0.5], [0, 0, 0.9]),
  S(1.6, PAL.GOLD, [0, 6.5, -6.3]),
]);
function vkDiademGlow(pal: { light: string }): THREE.BufferGeometry {
  return merged(`vk-graft-diademglow-${pal.light}`, [
    OC(1.6, pal.light, [0, 6.5, 8.2]),
  ]);
}

// Valkyrie: animated heroine rig + full armor graft set (longsword, forearm
// shield, cuirass, pauldrons, bracers, greaves, diadem) and team identity.
export const ValkyrieModel: React.FC<{ entity: Entity; color: string; skinTint?: [number, number, number] | null; getCelebrate?: () => boolean; url?: string }> = ({ entity, skinTint = null, getCelebrate, url = '/models/valkyrie.glb' }) => {
  const pal = teamPalette(entity.team);
  return (
    <group>
      <mesh geometry={G.ring(32, 42)} material={ringMat(pal.main)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <CharacterRig
        url={url}
        entity={entity}
        height={120}
        team={entity.team}
        skinTint={skinTint}
        clips={{ idle: ['Idle_Sword', 'Idle'], walk: ['Walk'], run: ['Run'], attack: ['Sword_Slash'], death: ['Death'], cast: ['Interact'], hit: ['HitRecieve', 'HitRecieve_2'], roll: ['Roll'], victory: ['Wave'] }}
        attackTimeScale={1.2}
        getCelebrate={getCelebrate}
        grafts={[
          { bone: 'Wrist.R', geo: VK_SWORD, material: vcolMetal(), rotation: [0, 0, Math.PI], designHeight: 74, extraScale: 1.25 },
          { bone: 'Wrist.R', geo: vkSwordGem(pal), material: vcolGlow(), rotation: [0, 0, Math.PI], designHeight: 74, extraScale: 1.25 },
          { bone: 'LowerArm.L', geo: vkShieldMatte(pal), material: vcolMatte(), position: [1.975, 9.254, 8.944], rotation: [-0.775, 1.530, -2.472], designHeight: 120 },
          { bone: 'LowerArm.L', geo: VK_SHIELD_METAL, material: vcolMetal(), position: [1.975, 9.254, 8.944], rotation: [-0.775, 1.530, -2.472], designHeight: 120 },
          { bone: 'LowerArm.L', geo: vkShieldGlow(pal), material: vcolGlow(), position: [1.975, 9.254, 8.944], rotation: [-0.775, 1.530, -2.472], designHeight: 120 },
          { bone: 'Chest', geo: VK_CUIRASS_METAL, material: vcolMetal(), rotation: [-0.140, 0.005, 0.002], designHeight: 120 },
          { bone: 'Chest', geo: vkCuirassMatte(pal), material: vcolMatte(), rotation: [-0.140, 0.005, 0.002], designHeight: 120 },
          { bone: 'Chest', geo: vkCuirassGlow(pal), material: vcolGlow(), rotation: [-0.140, 0.005, 0.002], designHeight: 120 },
          { bone: 'Shoulder.L', geo: vkPauldron(pal), material: vcolMetal(), position: [-1.294, 1.305, 1.695], rotation: [-0.011, 0.922, 1.030], designHeight: 120 },
          { bone: 'Shoulder.R', geo: vkPauldron(pal), material: vcolMetal(), position: [1.292, 1.312, 1.691], rotation: [0.002, -0.918, -1.016], designHeight: 120 },
          { bone: 'LowerArm.L', geo: vkBracerL(pal), material: vcolMetal(), position: [0.029, 7.745, -0.014], rotation: [-0.775, 1.530, -2.472], designHeight: 120 },
          { bone: 'LowerArm.R', geo: vkBracerR(pal), material: vcolMetal(), position: [-0.033, 7.755, 0.000], rotation: [-0.914, -1.047, 2.250], designHeight: 120 },
          { bone: 'LowerLeg.L', geo: VK_GREAVE_L, material: vcolMetal(), position: [-0.054, 7.982, 0.028], rotation: [2.703, -0.930, -0.185], designHeight: 120 },
          { bone: 'LowerLeg.R', geo: VK_GREAVE_R, material: vcolMetal(), position: [0.007, 8.018, 0.056], rotation: [3.086, -0.131, -0.032], designHeight: 120 },
          { bone: 'Head', geo: VK_DIADEM_METAL, material: vcolMetal(), rotation: [-0.072, 0.005, 0.001], designHeight: 120 },
          { bone: 'Head', geo: vkDiademGlow(pal), material: vcolGlow(), rotation: [-0.072, 0.005, 0.001], designHeight: 120 },
          { bone: 'Wrist.R', geo: VK_GAUNTLET_R, material: vcolMetal(), rotation: [-0.774, -1.112, 2.428], designHeight: 120 },
          { bone: 'Wrist.L', geo: VK_GAUNTLET_L, material: vcolMetal(), rotation: [0.388, 1.526, 2.629], designHeight: 120 },
        ]}
      />
    </group>
  );
};

// Base display color for a champion (hero color, team fallback).
export function championBaseColor(entity: Entity): string {
  const hero = entity.heroId ? HEROES.find((h) => h.id === entity.heroId) : null;
  if (hero) return hero.color;
  if (entity.team === Team.BLUE) return '#3b82f6';
  if (entity.team === Team.RED) return '#ef4444';
  return '#ffffff';
}

function applyTint(hex: string, tint: [number, number, number] | null): string {
  if (!tint) return hex;
  const c = new THREE.Color(hex);
  c.multiply(new THREE.Color(tint[0], tint[1], tint[2]));
  return `#${c.getHexString()}`;
}

// Single champion renderer shared by the arena and the draft preview
// (WYSIWYG: the select screen shows exactly the in-match model).
// Valkyrie uses the GLB rig; heroes without a GLB file yet use the same
// class-based procedural body as the live game.
// D28.2: race-aware model resolution. Fetches the appearances manifest once
// per session (module-cached) and falls back to the legacy Spark resolver.
function useSparkModel(heroId: string | undefined, raceId?: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isSparkEnabled()) return;
    let alive = true;
    Promise.all([loadSparkManifest(), loadAppearanceManifest()]).then(async ([m, appearances]) => {
      const resolved = sparkModelForRace(heroId, raceId ?? null, appearances, m);
      // Licensed files may be absent (public-only checkout, Stage D9):
      // verify before swapping, else a rejecting preload unmounts the
      // canvas (no error boundary above the rig).
      if (resolved) {
        try {
          // HEAD alone is not enough: the SPA fallback answers 200 with
          // index.html for missing assets, so require a GLB content type.
          const probe = await fetch(resolved, { method: 'HEAD' });
          const ct = probe.headers.get('content-type') || '';
          if (!probe.ok || !/gltf-binary|octet-stream/.test(ct))
            throw new Error(`spark model missing (http ${probe.status}, ${ct}): ${resolved}`);
        } catch {
          console.warn(`[spark] licensed model unavailable, shipped fallback kept: ${resolved}`);
          if (alive) setUrl(null);
          return;
        }
      }
      // Warm the GLB cache before the swap so the model switch suspends
      // as briefly as possible (Suspense fallback stays a safety net).
      if (resolved) useGLTF.preload(resolved);
      if (alive) setUrl(resolved);
    });
    return () => {
      alive = false;
    };
  }, [heroId, raceId]);
  return url;
}

export const ChampionModel: React.FC<{ entity: Entity; getCelebrate?: () => boolean; raceId?: string | null }> = ({ entity, getCelebrate, raceId }) => {
  const skin = heroSkinById(entity.heroId ?? '', entity.skinId);
  const sparkUrl = useSparkModel(entity.heroId, raceId);
  if (isValkyrie(entity)) {
    // Spark override only when validated + opted in; otherwise shipped model.
    return (
      <ValkyrieModel
        entity={entity}
        color={championBaseColor(entity)}
        skinTint={skin.tint}
        getCelebrate={getCelebrate}
        url={sparkUrl ?? '/models/valkyrie.glb'}
      />
    );
  }
  const hero = entity.heroId ? HEROES.find((h) => h.id === entity.heroId) : null;
  const color = applyTint(championBaseColor(entity), skin.tint);
  let Geometry: any = THREE.ConeGeometry;
  let args: any[] = [entity.radius, 50, 8];
  let meshY = 25;
  switch (hero?.class) {
    case HeroClass.WARRIOR:
      Geometry = THREE.BoxGeometry;
      args = [entity.radius * 2, 50, entity.radius * 2];
      meshY = 25;
      break;
    case HeroClass.MAGE:
      Geometry = THREE.DodecahedronGeometry;
      args = [entity.radius * 1.5, 0];
      meshY = 30;
      break;
    case HeroClass.ASSASSIN:
      Geometry = THREE.TetrahedronGeometry;
      args = [entity.radius * 1.8, 0];
      meshY = 20;
      break;
    case HeroClass.TANK:
      Geometry = THREE.CylinderGeometry;
      args = [entity.radius * 1.5, entity.radius * 1.5, 40, 16];
      meshY = 20;
      break;
    case HeroClass.RANGER:
      Geometry = THREE.ConeGeometry;
      args = [entity.radius, 60, 16];
      meshY = 30;
      break;
  }
  return (
    <mesh position={[0, meshY, 0]} castShadow receiveShadow>
      {/* @ts-ignore */}
      <primitive object={new Geometry(...args)} attach="geometry" />
      <meshStandardMaterial
        color={color}
        emissive={color}
        emissiveIntensity={0.3}
        roughness={0.4}
        metalness={0.2}
      />
    </mesh>
  );
};

// Boss: animated brute rig with shockwave aura. Small jungle beasts stay
// procedural (compact 2-mesh models).
export const MonsterModel: React.FC<{ entity: Entity }> = ({ entity }) => {
  if (entity.type === EntityType.BOSS) return <BossModel entity={entity} />;
  return <SmallBeast entity={entity} />;
};

// Riftlord grafts, authored in game world units (designHeight 250) in the
// bind-pose world frame. Palette: dark steel, bone, lava glow — no team
// colors (NEUTRAL), so every geometry is a static shared singleton.
const BS_HORN_L_ALIGN: [number, number, number] = [0.053, -0.015, -0.558];
const BS_HORN_R_ALIGN: [number, number, number] = [0.053, 0.015, 0.558];
const BS_HORNS = merged('bs-horns', [
  KN(5, 16, '#cbbfa3', [15.9, 20.5, 7.2], BS_HORN_L_ALIGN),
  KN(3.4, 13, PAL.BONE, [22.78, 31.51, 5.89], BS_HORN_L_ALIGN),
  KN(1.8, 11, '#f2ecdc', [28.07, 40.98, 3.42], BS_HORN_L_ALIGN),
  KN(5, 16, '#cbbfa3', [-12.1, 20.5, 7.2], BS_HORN_R_ALIGN),
  KN(3.4, 13, PAL.BONE, [-19.0, 31.5, 5.9], BS_HORN_R_ALIGN),
  KN(1.8, 11, '#f2ecdc', [-24.3, 41.0, 3.4], BS_HORN_R_ALIGN),
]);
const BS_EYES = merged('bs-eyes', [
  S(2.8, '#ff7a1a', [6.9, 10.5, 17.7]),
  S(2.8, '#ff7a1a', [-3.1, 10.5, 17.7]),
  B(12, 1.5, 1.5, '#c23c10', [1.9, 13.5, 16.5]),
  OC(1.8, '#ffd23e', [1.9, 17, 15]),
  CY(5.4, 5.4, 1.6, '#ff7a1a', [16.96, 22.19, 7.31], BS_HORN_L_ALIGN),
  CY(5.4, 5.4, 1.6, '#ff7a1a', [-13.16, 22.19, 7.31], BS_HORN_R_ALIGN),
]);
// Spiked pauldrons (one shared geometry, mirrored graft frames).
const BS_PAULDRON = merged('bs-pauldron', [
  DM(13, '#343a46', [0, 0, 0]),
  CY(13.5, 13.5, 2.5, '#23272f', [0, -1.5, 0]),
  KN(3, 13, PAL.BONE, [0, 14, 0]),
  KN(2.6, 11, PAL.BONE, [7, 11, 0], [0, 0, -0.5]),
  KN(2.6, 11, PAL.BONE, [-7, 11, 0], [0, 0, 0.5]),
  TO(13, 1.2, '#ff5a1a', [0, -1.5, 0], [Math.PI / 2, 0, 0]),
]);
// Rift core: dark housing with claw prongs + nested lava glow.
const BS_CORE_METAL = merged('bs-coremetal', [
  TO(8, 2, '#343a46', [0, 0, 5]),
  KN(1.5, 7, '#23272f', [-7, 7, 5], [0, 0, 0.5]),
  KN(1.5, 7, '#23272f', [7, 7, 5], [0, 0, -0.5]),
  KN(1.5, 7, '#23272f', [-7, -7, 5], [0, 0, 3.64]),
  KN(1.5, 7, '#23272f', [7, -7, 5], [0, 0, -3.64]),
  CY(9, 9, 2, '#23272f', [0, 0, 0], [Math.PI / 2, 0, 0]),
]);
const BS_CORE_GLOW = merged('bs-coreglow', [
  OC(6.5, '#ff6a1a', [0, 0, 5]),
  OC(3.5, '#ffd23e', [0, 0, 6.5]),
]);
// War axe: wooden haft with leather grip, double-bit head, lava edges.
const BS_AXE_HAFT = merged('bs-axehaft', [
  CY(2.2, 2.6, 80, PAL.WOOD, [0, 20, 0]),
  CY(2.7, 2.7, 12, PAL.LEATHER, [0, 2, 0]),
]);
const BS_AXE_HEAD = merged('bs-axehead', [
  B(22, 13, 2.5, '#3a3f4a', [0, 52, 0]),
  KN(2.5, 12, '#9aa3b2', [0, 64, 0]),
  B(4, 8, 3.5, '#23272f', [0, 42, 0]),
  S(3.2, '#23272f', [0, -21, 0]),
  S(1.6, '#ff5a1a', [5, 52, 1.9]),
  S(1.6, '#ff5a1a', [-5, 52, 1.9]),
  S(1.6, '#ff5a1a', [5, 52, -1.9]),
  S(1.6, '#ff5a1a', [-5, 52, -1.9]),
]);
const BS_AXE_GLOW = merged('bs-axeglow', [
  B(1.6, 11, 3.0, '#ff7a1a', [10.5, 52, 0]),
  B(1.6, 11, 3.0, '#ff7a1a', [-10.5, 52, 0]),
  B(1.0, 30, 1.0, '#ff7a1a', [0, 20, 2.6]),
]);

const BossModel: React.FC<{ entity: Entity }> = ({ entity }) => {
  const aura = useRef<THREE.Mesh>(null);
  const auraOuter = useRef<THREE.Mesh>(null);
  const auraGeo = merged('boss-aura', [TO(68, 5.5, '#ff5a1a', [0, 0, 0])]);
  const auraOuterGeo = merged('boss-aura-outer', [TO(90, 3.5, '#c23c10', [0, 0, 0])]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (aura.current) {
      aura.current.rotation.z = t * 0.7;
      const p = 1 + Math.sin(t * 2.4) * 0.03;
      aura.current.scale.set(p, p, p);
    }
    if (auraOuter.current) auraOuter.current.rotation.z = -t * 0.45;
  });
  return (
    <group>
      <mesh geometry={G.ring(88, 100)} material={ringMat('#ff5a1a')} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <CharacterRig
        url="/models/boss.glb"
        entity={entity}
        height={250}
        team="NEUTRAL"
        clips={{ idle: ['ZombieIdle'], walk: ['ZombieWalk', 'ZombieRun'], attack: ['ZombieBite'] }}
        lodDist={2200}
        attackWindowMs={2500}
        fade={0.35}
        timeScale={0.85}
        attackTimeScale={0.8}
        grafts={[
          { bone: 'Head', geo: BS_HORNS, material: vcolMatte(), rotation: [-0.749, -0.838, -0.352], designHeight: 250 },
          { bone: 'Head', geo: BS_EYES, material: vcolGlow(), rotation: [-0.749, -0.838, -0.352], designHeight: 250 },
          { bone: 'LeftShoulder', geo: BS_PAULDRON, material: vcolMatte(), position: [2.979, -1.342, -2.307], rotation: [2.931, -0.705, -1.362], designHeight: 250 },
          { bone: 'RightShoulder', geo: BS_PAULDRON, material: vcolMatte(), position: [-3.017, -1.020, -2.420], rotation: [2.383, 0.684, 1.804], designHeight: 250 },
          { bone: 'Spine2', geo: BS_CORE_METAL, material: vcolMetal(), position: [3.646, 6.696, 11.263], rotation: [-0.845, 0.252, 0.106], designHeight: 250 },
          { bone: 'Spine2', geo: BS_CORE_GLOW, material: vcolGlow(), position: [3.646, 6.696, 11.263], rotation: [-0.845, 0.252, 0.106], designHeight: 250 },
          { bone: 'RightHand', geo: BS_AXE_HAFT, material: vcolMatte(), rotation: [-1.793, 0.335, -1.034], designHeight: 250 },
          { bone: 'RightHand', geo: BS_AXE_HEAD, material: vcolMetal(), rotation: [-1.793, 0.335, -1.034], designHeight: 250 },
          { bone: 'RightHand', geo: BS_AXE_GLOW, material: vcolGlow(), rotation: [-1.793, 0.335, -1.034], designHeight: 250 },
        ]}
      />
      <mesh ref={aura} geometry={auraGeo} material={vcolGlow()} rotation={[-Math.PI / 2, 0, 0]} position={[0, 5, 0]} />
      <mesh ref={auraOuter} geometry={auraOuterGeo} material={vcolGlow()} rotation={[-Math.PI / 2, 0, 0]} position={[0, 3, 0]} scale={1.15} />
    </group>
  );
};

const SmallBeast: React.FC<{ entity: Entity }> = ({ entity }) => {
  const s = entity.radius / 30;
  const body = useRef<THREE.Group>(null);
  const matte = merged('beast-matte', [
    S(20, '#3f6212', [0, 17, 0], [1, 0.85, 1.15]),
    S(11, '#1a2e05', [0, 10, 11], [0.8, 0.7, 0.7]),
    B(10, 6, 8, '#22380a', [0, 12, 17]),
    KN(4.4, 14, PAL.BONE, [0, 31, -4]),
    KN(3.6, 11, PAL.BONE, [-8, 27, -9], [0.3, 0, 0.35]),
    KN(3.6, 11, PAL.BONE, [8, 27, -9], [0.3, 0, -0.35]),
    CY(4.4, 5.6, 10, '#3f6212', [-10, 4, 6]),
    CY(4.4, 5.6, 10, '#3f6212', [10, 4, 6]),
    KN(1.6, 4, PAL.BONE, [-12, 1, 13], [1.2, 0, 0], 5),
    KN(1.6, 4, PAL.BONE, [-8, 1, 14], [1.2, 0, 0], 5),
    KN(1.6, 4, PAL.BONE, [12, 1, 13], [1.2, 0, 0], 5),
    KN(1.6, 4, PAL.BONE, [8, 1, 14], [1.2, 0, 0], 5),
  ]);
  const glow = merged('beast-glow', [
    S(2.6, '#ff2d2d', [-5.6, 21, 15.6]),
    S(2.6, '#ff2d2d', [5.6, 21, 15.6]),
  ]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (body.current) {
      const breathe = 1 + Math.sin(t * 3) * 0.03;
      body.current.scale.set(s * (1.5 - breathe * 0.5), s * breathe, s);
      body.current.position.y = (entity.isMoving ? Math.abs(Math.sin(t * 8)) * 4 : 0) + Math.sin(t * 3) * 1.2;
    }
  });

  return (
    <group>
      <mesh geometry={G.ring(21, 26)} material={ringMat('#f97316')} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.8, 0]} />
      <group ref={body} scale={s}>
        <mesh geometry={matte} material={vcolMatte()} castShadow />
        <mesh geometry={glow} material={vcolGlow()} />
      </group>
    </group>
  );
};

export function isValkyrie(entity: Entity): boolean {
  return entity.type === EntityType.CHAMPION && entity.heroId === 'valkyrie';
}

export function isTree(entity: Entity): boolean {
  return (entity as unknown as { terrainType?: TerrainType }).terrainType === TerrainType.TREE;
}

// Single source of truth for health-bar anchor heights (world units above
// the unit origin). Used by EntityMesh and the screen-space de-collider.
export function barAnchorY(entity: Entity): number {
  if (entity.type === EntityType.MINION) return entity.minionType === MinionType.RANGED ? 64 : 70;
  if (isValkyrie(entity)) return 124;
  if (entity.type === EntityType.TOWER) return 152;
  if (entity.type === EntityType.NEXUS) return 178;
  if (entity.type === EntityType.INHIBITOR) return 108;
  if (entity.type === EntityType.BOSS) return entity.radius * 4 + 12;
  if (entity.type === EntityType.MONSTER) return entity.radius + 24;
  if (entity.type === EntityType.TERRAIN) return isTree(entity) ? 84 : entity.radius * 1.9;
  if (entity.type === EntityType.CHAMPION) return entity.heroId ? 70 : 60;
  if (entity.type === EntityType.PROJECTILE) return 0;
  return 40;
}
