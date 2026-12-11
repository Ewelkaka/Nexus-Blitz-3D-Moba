import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Entity } from './game/types';
import { hitStopUntil } from './CombatFX';

// GLB character pipeline: cached load, per-instance skeleton clone, height
// normalization (feet at y=0), team-tinted shared materials, crossfaded
// animation state machine, far-range mixer freeze (LOD), bone grafts.

export interface ClipSet {
  idle: string[];
  walk: string[];
  attack: string[];
  death?: string[];
  cast?: string[];
}

export interface GraftDef {
  bone: string;
  geo: THREE.BufferGeometry;
  material: THREE.Material;
  /** Offset in graft-design units (scaled to the model automatically). */
  position?: [number, number, number];
  rotation?: [number, number, number];
  /** Design body height the graft offsets were authored for. */
  designHeight: number;
  extraScale?: number;
}

interface RigProps {
  url: string;
  entity: Entity;
  height: number;
  team: 'BLUE' | 'RED' | 'NEUTRAL';
  clips: ClipSet;
  mode?: 'live' | 'death';
  lodDist?: number;
  grafts?: GraftDef[];
  yaw?: number;
  /** Ms after lastAttackTime during which the attack clip holds. */
  attackWindowMs?: number;
  /** Crossfade seconds between locomotion/combat states. */
  fade?: number;
  /** Playback speed for idle/walk/cast. */
  timeScale?: number;
  /** Playback speed for the attack clip (defaults to timeScale). */
  attackTimeScale?: number;
  /** Optional skin recolor tint (RGB multiplier); null/undefined = original. */
  skinTint?: [number, number, number] | null;
}

const TEAM_TINT: Record<string, [number, number, number]> = {
  BLUE: [0.86, 0.92, 1.0],
  RED: [1.0, 0.87, 0.83],
  NEUTRAL: [1, 1, 1],
};

// Per (model, team) cloned material sets. Geometries stay shared; only the
// small material list is duplicated per team.
const teamMatCache = new Map<string, Map<string, THREE.Material>>();

// GLB PBR classification: Quaternius files ship every part with identical
// roughness/metalness (uniform semi-gloss plastic). Retune per material
// name so metal, skin, hair, leather and cloth read as different finishes.
// Names verified against the actual files (see glb-mats probe). Per-file
// overrides resolve ambiguous names (valkyrie "Brown" = eyes, melee
// "Black" = hood, rogue "Material.006" = dagger blades).
function glbFinish(name: string, mapped: boolean, url: string): { roughness: number; metalness: number; envMapIntensity: number } {
  if (mapped) return { roughness: 0.85, metalness: 0.05, envMapIntensity: 0.8 };
  const n = name.toLowerCase();
  if (url.includes('valkyrie') && n === 'brown') return { roughness: 0.32, metalness: 0.1, envMapIntensity: 1.2 };
  if (url.includes('melee') && n === 'black') return { roughness: 0.85, metalness: 0, envMapIntensity: 0.7 };
  if (url.includes('melee') && n === 'gold') return { roughness: 0.3, metalness: 1.0, envMapIntensity: 1.5 };
  if (url.includes('ranged') && n.startsWith('material.')) return { roughness: 0.35, metalness: 0.85, envMapIntensity: 1.3 };
  if (/(metal|gold|steel|sword|blade|iron)/.test(n)) return { roughness: 0.38, metalness: 0.9, envMapIntensity: 1.6 };
  if (/(eye|pupil)/.test(n)) return { roughness: 0.2, metalness: 0.1, envMapIntensity: 1.0 };
  if (n.includes('skin')) return { roughness: 0.55, metalness: 0, envMapIntensity: 0.9 };
  if (n.includes('hair')) return { roughness: 0.55, metalness: 0, envMapIntensity: 1.0 };
  if (/(boot|brown|black|grey|gray|leather)/.test(n)) return { roughness: 0.68, metalness: 0.05, envMapIntensity: 0.8 };
  if (/(white|shirt|pants|under|cloth|cape|orange|detail)/.test(n)) return { roughness: 0.85, metalness: 0, envMapIntensity: 0.7 };
  return { roughness: 0.7, metalness: 0.05, envMapIntensity: 0.8 };
}

function teamMaterials(url: string, team: string, scene: THREE.Object3D, skinTint?: [number, number, number] | null): Map<string, THREE.Material> {
  const tintKey = skinTint ? skinTint.map((v) => v.toFixed(2)).join(',') : 'base';
  const key = `${url}|${team}|${tintKey}`;
  let set = teamMatCache.get(key);
  if (!set) {
    set = new Map();
    const [r, g, b] = TEAM_TINT[team] ?? [1, 1, 1];
    const neutral = r === 1 && g === 1 && b === 1 && !skinTint;
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats as THREE.Material[]) {
        if (!m || set!.has(m.uuid)) continue;
        const c = m.clone();
        const colored = c as THREE.MeshStandardMaterial;
        if ('color' in colored && colored.color) {
          colored.color = colored.color.clone();
          if (!neutral) colored.color.multiply(new THREE.Color(r, g, b));
          if (skinTint) colored.color.multiply(new THREE.Color(skinTint[0], skinTint[1], skinTint[2]));
        }
        // Per-finish PBR + subtle emissive lift in the part's own hue so
        // units stand out from the dark arena without looking glossy.
        // The textured boss gets a stronger lift so it never melts into
        // the dark background at gameplay distance.
        if (colored.isMeshStandardMaterial) {
          const fin = glbFinish(colored.name || '', !!colored.map, url);
          colored.roughness = fin.roughness;
          colored.metalness = fin.metalness;
          colored.envMapIntensity = fin.envMapIntensity;
          if (colored.map) {
            colored.emissiveMap = colored.map;
            colored.emissive = new THREE.Color(url.includes('boss') ? 0x5a5a5a : 0x333333);
            colored.emissiveIntensity = 1;
          } else if (colored.color) {
            colored.emissive = colored.color.clone();
            colored.emissiveIntensity = 0.22;
          }
        }
        set!.set(m.uuid, c);
      }
    });
    teamMatCache.set(key, set);
  }
  return set;
}

function pickClip(names: string[], prefs: string[]): string | null {
  const lower = names.map((n) => n.toLowerCase());
  for (const p of prefs) {
    const i = lower.findIndex((n) => n.includes(p.toLowerCase()));
    if (i >= 0) return names[i];
  }
  return null;
}

// True model bounds, measured ONCE per file on the pristine original with
// forced matrix updates. (Never measure SkeletonUtils clones: their node
// matrices are mid-clone state and Box3 reports garbage on them.)
const modelBoxCache = new Map<string, { size: THREE.Vector3; minY: number }>();

function modelBox(url: string, scene: THREE.Object3D): { size: THREE.Vector3; minY: number } {
  let e = modelBoxCache.get(url);
  if (!e) {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    e = { size, minY: box.min.y };
    modelBoxCache.set(url, e);
  }
  return e;
}

export const CharacterRig: React.FC<RigProps> = ({
  url, entity, height, team, clips, mode = 'live', lodDist = 1500, grafts = [], yaw = 0,
  attackWindowMs = 900, fade = 0.22, timeScale = 1, attackTimeScale, skinTint = null,
}) => {
  const atkScale = attackTimeScale ?? timeScale;
  const gltf = useGLTF(url);
  const outer = useRef<THREE.Group>(null);

  const rig = useMemo(() => {
    const clone = SkeletonUtils.clone(gltf.scene) as THREE.Group;
    const mats = teamMaterials(url, team, gltf.scene, skinTint);
    // Share source geometries across all instances: SkeletonUtils.clone
    // deep-copies vertex buffers per unit, but skinned meshes animate from
    // their own skeleton, so the attributes can (and should) be shared.
    // Traverse order is deterministic, so source/clone mesh lists align.
    const srcMeshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) srcMeshes.push(o as THREE.Mesh);
    });
    const cloneMeshes: THREE.Mesh[] = [];
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) cloneMeshes.push(o as THREE.Mesh);
    });
    // Geometries owned by this rig (only when sharing is impossible).
    const ownedGeos: THREE.BufferGeometry[] = [];
    const shareable = srcMeshes.length > 0 && srcMeshes.length === cloneMeshes.length;
    cloneMeshes.forEach((mesh, i) => {
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      if (shareable) {
        mesh.geometry.dispose();
        mesh.geometry = srcMeshes[i].geometry;
      } else {
        ownedGeos.push(mesh.geometry);
      }
      const m = mesh.material as THREE.Material;
      if (m && mats.has(m.uuid)) mesh.material = mats.get(m.uuid)!;
    });
    // Normalize: feet on y=0, exact target height (visual only).
    const { size, minY } = modelBox(url, gltf.scene);
    const k = size.y > 1e-6 ? height / size.y : 1;
    const inner = new THREE.Group();
    inner.scale.setScalar(k);
    inner.position.y = -minY * k;
    inner.add(clone);
    // Bone grafts (hero equipment): offsets authored in graft-design units.
    // Scale compensates the bone's composed world scale (file node scales
    // times the normalize factor), so grafts land at authored proportions.
    for (const g of grafts) {
      const bone = clone.getObjectByName(g.bone);
      if (!bone) {
        console.warn(`[rig] bone "${g.bone}" not found in ${url}`);
        continue;
      }
      bone.updateWorldMatrix(true, false);
      const bw = new THREE.Vector3();
      bone.getWorldScale(bw);
      const bws = (bw.x + bw.y + bw.z) / 3;
      const mesh = new THREE.Mesh(g.geo, g.material);
      mesh.castShadow = true;
      const s = ((height / g.designHeight) * (g.extraScale ?? 1)) / Math.max(1e-6, bws);
      mesh.scale.setScalar(s);
      if (g.position) mesh.position.set(g.position[0] * s, g.position[1] * s, g.position[2] * s);
      if (g.rotation) mesh.rotation.set(g.rotation[0], g.rotation[1], g.rotation[2]);
      bone.add(mesh);
    }
    const mixer = new THREE.AnimationMixer(clone);
    const names = gltf.animations.map((a) => a.name);
    const byName = new Map<string, THREE.AnimationClip>();
    for (const a of gltf.animations) byName.set(a.name, a);
    const resolve = (prefs: string[]): THREE.AnimationClip | null => {
      const found = pickClip(names, prefs);
      return found ? byName.get(found)! : null;
    };
    const resolved = {
      idle: resolve(clips.idle) ?? gltf.animations[0] ?? null,
      walk: resolve(clips.walk),
      attack: resolve(clips.attack),
      death: mode === 'death' && clips.death ? resolve(clips.death) : null,
      cast: clips.cast ? resolve(clips.cast) : null,
    };
    return { inner, mixer, resolved, ownedGeos };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf, url, team, skinTint ? skinTint.join(',') : 'base']);

  const current = useRef<string>('__none');
  const currentAction = useRef<THREE.AnimationAction | null>(null);
  const lodTick = useRef(0);
  const frozen = useRef(false);

  // Death mode: play the death clip once and hold the last frame.
  useEffect(() => {
    if (mode !== 'death' || !rig.resolved.death) return;
    const action = rig.mixer.clipAction(rig.resolved.death);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.reset().play();
    current.current = '__death';
    return () => {
      action.stop();
    };
  }, [mode, rig]);

  useEffect(() => {
    return () => {
      rig.mixer.stopAllAction();
      rig.mixer.uncacheRoot(rig.inner);
      // Release per-rig vertex buffers (empty when geometries are shared).
      for (const g of rig.ownedGeos) g.dispose();
    };
  }, [rig]);

  useFrame((state, rawDelta) => {
    if (mode === 'death') {
      rig.mixer.update(Math.min(rawDelta, 0.05));
      return;
    }
    // Hit-stop: brief per-unit mixer freeze on heavy blows (view only;
    // the game loop and all other units keep running).
    const stop = hitStopUntil.get(entity.id);
    if (stop !== undefined) {
      if (Date.now() < stop) return;
      hitStopUntil.delete(entity.id);
    }
    // LOD: freeze far mixers (checked every 10 frames).
    lodTick.current++;
    if (lodTick.current % 10 === 0) {
      const dx = state.camera.position.x - entity.pos.x;
      const dz = state.camera.position.z - entity.pos.y;
      frozen.current = dx * dx + dz * dz > lodDist * lodDist;
    }
    if (frozen.current) return;
    const delta = Math.min(rawDelta, 0.05);
    // State: attack window > casting > moving > idle.
    const now = Date.now();
    const attacking = !entity.isStunned && !!entity.lastAttackTime && now - entity.lastAttackTime < attackWindowMs;
    const want = attacking && rig.resolved.attack
      ? rig.resolved.attack
      : entity.isCasting && rig.resolved.cast
        ? rig.resolved.cast
        : entity.isMoving && rig.resolved.walk
          ? rig.resolved.walk
          : rig.resolved.idle;
    if (want && current.current !== want.name) {
      currentAction.current?.fadeOut(fade);
      const next = rig.mixer.clipAction(want);
      const ts = want === rig.resolved.attack ? atkScale : timeScale;
      next.reset().setEffectiveTimeScale(ts).setEffectiveWeight(1).fadeIn(fade).play();
      currentAction.current = next;
      current.current = want.name;
    }
    rig.mixer.update(delta);
  });

  return (
    <group ref={outer} rotation={[0, yaw, 0]}>
      <primitive object={rig.inner} />
    </group>
  );
};

useGLTF.preload('/models/valkyrie.glb');
useGLTF.preload('/models/melee.glb');
useGLTF.preload('/models/ranged.glb');
useGLTF.preload('/models/boss.glb');
