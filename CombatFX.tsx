import React, { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { GameEngine } from './game/engine';
import { Entity, DamageType, Team, HEROES } from './game/types';
import { G, glowSpriteTex, runeCircleTex, beamMat, teamPalette } from './Materials';
import { scaledPoolCap } from './game/qualityProfiles';

// Combat VFX: short, pooled, honest one-shots driven by real engine events
// (damage/kill/ability_cast) and entity state (lastAttackTime/isCasting).
// No continuous emitters, no per-frame allocation; geometries shared,
// per-instance materials only where a fade needs one (bounded pools).

// ---------- shared feedback registries (view-only, timestamped) ----------
export interface DamageEvent {
  targetId?: string;
  amount: number;
  type: DamageType;
  sourceId?: string;
  position: { x: number; y: number };
  targetMaxHealth?: number;
}

// Presentation-only "heavy hit" rule: blows above 12% of max HP read as
// heavy in gold (item crits from champions use the same styling).
export function isHeavyHit(amount: number, targetMaxHealth?: number): boolean {
  const ref = targetMaxHealth && targetMaxHealth > 0 ? targetMaxHealth : 250;
  return amount >= Math.max(30, ref * 0.12);
}

// Per-unit animation hit-stop (mixer freeze end timestamps, read by rigs).
export const hitStopUntil = new Map<string, number>();
// Heavy-hit flash boost windows (read by EntityMesh).
export const heavyUntil = new Map<string, number>();
// Visual-only knockback offsets (world XZ, decayed in EntityMesh).
export interface Knock { dx: number; dz: number; mag: number; t0: number }
export const knockbacks = new Map<string, Knock>();
export const KNOCK_MS = 180;

// Single subscriber that feeds the registries; mounted once in GameScene.
export const CombatFeedbackSync: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  useEffect(() => {
    const offDamage = engine.on('damage', (data: DamageEvent) => {
      if (!data || !data.position || !(data.amount > 0)) return;
      const now = Date.now();
      const heavy = isHeavyHit(data.amount, data.targetMaxHealth);
      if (data.targetId) {
        if (heavy) {
          hitStopUntil.set(data.targetId, now + 70);
          heavyUntil.set(data.targetId, now + 260);
        } else {
          hitStopUntil.set(data.targetId, now + 35);
        }
        const mag = heavy
          ? Math.min(14, 6 + data.amount * 0.03)
          : Math.min(6, 2.5 + data.amount * 0.06);
        let dx = 0;
        let dz = 0;
        const src = data.sourceId ? engine.entities.get(data.sourceId) : undefined;
        if (src) {
          dx = data.position.x - src.pos.x;
          dz = data.position.y - src.pos.y;
        } else {
          const a = Math.random() * Math.PI * 2;
          dx = Math.cos(a);
          dz = Math.sin(a);
        }
        const len = Math.hypot(dx, dz) || 1;
        knockbacks.set(data.targetId, { dx: dx / len, dz: dz / len, mag, t0: now });
      }
      if (heavy && data.sourceId) hitStopUntil.set(data.sourceId, now + 90);
      // Amortized prune: entity ids churn (minions), so drop expired
      // entries once the maps grow instead of leaking them.
      if (hitStopUntil.size + heavyUntil.size + knockbacks.size > 96) {
        for (const [k, v] of hitStopUntil) if (v <= now) hitStopUntil.delete(k);
        for (const [k, v] of heavyUntil) if (v <= now) heavyUntil.delete(k);
        for (const [k, v] of knockbacks) if (now - v.t0 >= KNOCK_MS) knockbacks.delete(k);
      }
    });
    const offKill = engine.on('kill', (data: { targetId: string }) => {
      if (!data || !data.targetId) return;
      hitStopUntil.delete(data.targetId);
      heavyUntil.delete(data.targetId);
      knockbacks.delete(data.targetId);
    });
    return () => {
      offDamage();
      offKill();
    };
  }, [engine]);
  return null;
};

// ---------- hit sparks (real damage events only) ----------
const SPARK_MAX = 12;
const SPARK_MS = 200;
const SPARK_HEAVY_MS = 300;

function sparkColor(type: DamageType, heavy: boolean): string {
  if (heavy) return '#fff3c4';
  if (type === DamageType.PHYSICAL) return '#ffe3c2';
  if (type === DamageType.MAGICAL) return '#7cc4ff';
  return '#ff6b6b';
}

export const HitSparks: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  // Quality-scaled pool (parent remounts this tree on tier change).
  const CAP = React.useMemo(() => scaledPoolCap(SPARK_MAX), []);
  const sprites = useRef<Array<THREE.Sprite | null>>([]);
  const mats = useRef<Array<THREE.SpriteMaterial | null>>([]);
  const live = useRef<Array<{ x: number; y: number; t0: number; heavy: boolean } | null>>(
    Array.from({ length: CAP }, () => null),
  );
  const cursor = useRef(0);

  useEffect(() => {
    return engine.on('damage', (data: DamageEvent) => {
      if (!data || !data.position || !(data.amount > 0)) return;
      const i = cursor.current;
      cursor.current = (cursor.current + 1) % CAP;
      const heavy = isHeavyHit(data.amount, data.targetMaxHealth);
      live.current[i] = { x: data.position.x, y: data.position.y, t0: Date.now(), heavy };
      const m = mats.current[i];
      if (m) m.color.set(sparkColor(data.type, heavy));
    });
  }, [engine]);

  useFrame(() => {
    const now = Date.now();
    for (let i = 0; i < CAP; i++) {
      const s = live.current[i];
      const spr = sprites.current[i];
      const m = mats.current[i];
      if (!s || !spr || !m) continue;
      const t = (now - s.t0) / (s.heavy ? SPARK_HEAVY_MS : SPARK_MS);
      if (t >= 1) {
        spr.visible = false;
        live.current[i] = null;
        continue;
      }
      spr.visible = true;
      spr.position.set(s.x, 38, s.y);
      const sc = s.heavy ? 34 + t * 48 : 22 + t * 30;
      spr.scale.set(sc, sc, 1);
      m.opacity = (s.heavy ? 1 : 0.9) * (1 - t);
    }
  });

  return (
    <>
      {Array.from({ length: CAP }, (_, i) => (
        <sprite
          key={i}
          ref={(el) => { sprites.current[i] = el; }}
          visible={false}
        >
          <spriteMaterial
            ref={(el) => { mats.current[i] = el; }}
            color="#ffe3c2"
            map={glowSpriteTex()}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      ))}
    </>
  );
};

// ---------- hit rings (faction-tinted energy splash) ----------
const HITRING_MAX = 6;
const HITRING_MS = 350;
const hitRingGeo = G.ring(20, 26);

export const HitRings: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const CAP = React.useMemo(() => scaledPoolCap(HITRING_MAX), []);
  const meshes = useRef<Array<THREE.Mesh | null>>([]);
  const mats = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const live = useRef<Array<{ x: number; y: number; t0: number; heavy: boolean } | null>>(
    Array.from({ length: CAP }, () => null),
  );
  const cursor = useRef(0);

  useEffect(() => {
    return engine.on('damage', (data: DamageEvent) => {
      if (!data || !data.position || !(data.amount > 0)) return;
      const i = cursor.current;
      cursor.current = (cursor.current + 1) % CAP;
      const heavy = isHeavyHit(data.amount, data.targetMaxHealth);
      live.current[i] = { x: data.position.x, y: data.position.y, t0: Date.now(), heavy };
      const m = mats.current[i];
      if (m) {
        const victim = data.targetId ? engine.entities.get(data.targetId) : undefined;
        const team = victim ? victim.team : Team.NEUTRAL;
        m.color.set(heavy ? '#ffd76a' : teamPalette(team).main);
      }
    });
  }, [engine]);

  useFrame(() => {
    const now = Date.now();
    for (let i = 0; i < CAP; i++) {
      const s = live.current[i];
      const mesh = meshes.current[i];
      const m = mats.current[i];
      if (!s || !mesh || !m) continue;
      const t = (now - s.t0) / HITRING_MS;
      if (t >= 1) {
        mesh.visible = false;
        live.current[i] = null;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(s.x, 4, s.y);
      const sc = (s.heavy ? 1.6 : 1) * (0.5 + t * 2.2);
      mesh.scale.set(sc, sc, sc);
      m.opacity = 0.65 * (1 - t);
    }
  });

  return (
    <>
      {Array.from({ length: CAP }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => { meshes.current[i] = el; }}
          geometry={hitRingGeo}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <meshBasicMaterial
            ref={(el) => { mats.current[i] = el; }}
            color="#ffffff"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
};

// ---------- Valkyrie slash arc (real attack swings only) ----------
const SLASH_MS = 320;
// Sector centered on local +Z (model forward). RingGeometry lies in XY with
// theta from +X; rotation.x=-PI/2 maps +Y to -Z, so centering the sector on
// -Y (3PI/2) puts it on +Z after the rotation.
const slashGeo = new THREE.RingGeometry(24, 48, 20, 1, Math.PI * 1.5 - 0.9, 1.8);

export const SlashArc: React.FC<{ entity: Entity }> = ({ entity }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const m = mesh.current;
    const mm = mat.current;
    if (!m || !mm) return;
    const dt = entity.lastAttackTime ? Date.now() - entity.lastAttackTime : 1e9;
    // Two-phase swing: fast grow (~140ms, lands with melee impact) then fade.
    if (dt < 0 || dt >= SLASH_MS) {
      m.visible = false;
      return;
    }
    m.visible = true;
    const g = Math.min(1, dt / 140);
    const f = Math.max(0, 1 - (dt - 140) / (SLASH_MS - 140));
    const s = 0.45 + g * 0.75;
    m.scale.set(s, s, s);
    mm.opacity = 0.8 * g * f;
  });
  return (
    <mesh ref={mesh} geometry={slashGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 46, 12]} visible={false}>
      <meshBasicMaterial
        ref={mat}
        color="#cfe4ff"
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

// ---------- cast ring (while the engine reports casting) ----------
export const CastRing: React.FC<{ entity: Entity; color: string }> = ({ entity, color }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const m = mesh.current;
    const mm = mat.current;
    if (!m || !mm) return;
    if (!entity.isCasting) {
      m.visible = false;
      return;
    }
    m.visible = true;
    const t = (Date.now() % 600) / 600;
    const s = 0.8 + t * 0.6;
    m.scale.set(s, s, s);
    m.rotation.z = t * Math.PI * 2;
    mm.opacity = 0.35 * (1 - t * 0.5);
  });
  return (
    <mesh ref={mesh} geometry={G.ring(30, 38)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 2.5, 0]} visible={false}>
      <meshBasicMaterial
        ref={mat}
        color={color}
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

// ---------- boss shockwave (real boss attacks only) ----------
const WAVE_MS = 500;

export const BossWave: React.FC<{ entity: Entity }> = ({ entity }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const m = mesh.current;
    const mm = mat.current;
    if (!m || !mm) return;
    const t = entity.lastAttackTime ? (Date.now() - entity.lastAttackTime) / WAVE_MS : 99;
    if (t < 0 || t >= 1) {
      m.visible = false;
      return;
    }
    m.visible = true;
    const s = 0.45 + t * 0.8;
    m.scale.set(s, s, s);
    mm.opacity = 0.55 * (1 - t);
  });
  return (
    <mesh ref={mesh} geometry={G.ring(100, 118)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 4, 0]} visible={false}>
      <meshBasicMaterial
        ref={mat}
        color="#ff7a2a"
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

// ---------- minion death poof (mounted only for real corpses) ----------
const POOF_MS = 380;

// ---------- boss wind-up telltale (cooldown-derived, view-only) ----------
// Shrinking red ring during the last 650ms before the boss's next attack
// lands, so heavy swings read as telegraphed. No engine state is touched.
const TELL_MS = 650;

export const BossTell: React.FC<{ entity: Entity; engine: GameEngine }> = ({ entity, engine }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const m = mesh.current;
    const mm = mat.current;
    if (!m || !mm) return;
    const target = entity.target ? engine.entities.get(entity.target) : undefined;
    const cd = entity.attackSpeed > 0 ? 1000 / entity.attackSpeed : 1e9;
    const remain = entity.lastAttackTime ? entity.lastAttackTime + cd - Date.now() : 1e9;
    if (!target || target.isDead || remain <= 0 || remain >= TELL_MS) {
      m.visible = false;
      return;
    }
    m.visible = true;
    const p = 1 - remain / TELL_MS;
    const s = 1.2 - p * 0.25;
    m.scale.set(s, s, s);
    mm.opacity = 0.45 + p * 0.45;
  });
  return (
    <mesh ref={mesh} geometry={G.ring(58, 70)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 6, 0]} visible={false}>
      <meshBasicMaterial
        ref={mat}
        color="#ffffff"
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

// ---------- champion ability FX (ability_cast telemetry) ----------
// Valkyrie: Q blue slash + dash trail, W shield-gain pulse, E energy burst,
// R rune circle + light beam + shockwave. Other heroes get a generic burst.
// Mounted per champion inside its (already facing) EntityMesh group; every
// one-shot hides itself, and unmounts with a dead caster.
const Q_MS = 450;
const E_MS = 400;
const R_MS = 1000;
const W_MS = 500;
const R_RADIUS = 300;

export const AbilityFX: React.FC<{ entity: Entity; engine: GameEngine }> = ({ entity, engine }) => {
  const cast = useRef<Record<string, number>>({});
  const wT0 = useRef(-1e9);
  const prevShield = useRef(entity.shield);
  const qSlash = useRef<THREE.Mesh>(null);
  const qSlashMat = useRef<THREE.MeshBasicMaterial>(null);
  const qTrail = useRef<THREE.Mesh>(null);
  const qTrailMat = useRef<THREE.MeshBasicMaterial>(null);
  const burst = useRef<THREE.Sprite>(null);
  const burstMat = useRef<THREE.SpriteMaterial>(null);
  const burstRing = useRef<THREE.Mesh>(null);
  const burstRingMat = useRef<THREE.MeshBasicMaterial>(null);
  const rune = useRef<THREE.Mesh>(null);
  const runeMatOwn = useRef<THREE.MeshBasicMaterial>(null);
  const beam = useRef<THREE.Mesh>(null);
  const wave = useRef<THREE.Mesh>(null);
  const waveMat = useRef<THREE.MeshBasicMaterial>(null);
  const wRing = useRef<THREE.Mesh>(null);
  const wRingMat = useRef<THREE.MeshBasicMaterial>(null);

  const pal = teamPalette(entity.team);
  const isValk = entity.heroId === 'valkyrie';
  // Non-valkyrie bursts read the hero's own color so each kit is distinct.
  const heroColor = HEROES.find((h) => h.id === entity.heroId)?.color ?? pal.main;

  useEffect(() => {
    return engine.on('ability_cast', (data: { sourceId: string; slot: string }) => {
      if (!data || data.sourceId !== entity.id) return;
      cast.current[data.slot] = Date.now();
    });
  }, [engine, entity.id]);

  useFrame(() => {
    const now = Date.now();
    // W / any shield gain: pulse on 0 -> >0 transition (covers all paths).
    if (prevShield.current <= 0 && entity.shield > 0) wT0.current = now;
    prevShield.current = entity.shield;
    const wdt = now - wT0.current;
    if (wRing.current && wRingMat.current) {
      if (wdt >= 0 && wdt < W_MS) {
        const t = wdt / W_MS;
        wRing.current.visible = true;
        const s = 0.6 + t * 1.6;
        wRing.current.scale.set(s, s, s);
        wRingMat.current.opacity = 0.7 * (1 - t);
      } else {
        wRing.current.visible = false;
      }
    }

    const c = cast.current;
    const show = (slot: string, ms: number): number => {
      const t0 = c[slot];
      if (t0 === undefined) return -1;
      const dt = now - t0;
      return dt >= 0 && dt < ms ? dt / ms : -1;
    };
    // Q: blue slash + dash trail (valk) or generic burst.
    const tq = show('q', Q_MS);
    if (qSlash.current && qSlashMat.current) {
      if (tq >= 0 && isValk) {
        qSlash.current.visible = true;
        const g = Math.min(1, tq / 0.3);
        const s = 1.1 + g * 0.5;
        qSlash.current.scale.set(s, s, s);
        qSlashMat.current.opacity = 0.9 * g * (1 - tq);
      } else {
        qSlash.current.visible = false;
      }
    }
    if (qTrail.current && qTrailMat.current) {
      if (tq >= 0 && isValk) {
        qTrail.current.visible = true;
        qTrailMat.current.opacity = 0.55 * (1 - tq);
      } else {
        qTrail.current.visible = false;
      }
    }
    // E: energy burst (valk); other heroes reuse it as a generic burst
    // on whichever of q/e/r fired.
    const te = show('e', E_MS);
    let tbT = isValk ? te : -1;
    if (!isValk) {
      tbT = Math.max(show('q', E_MS), show('e', E_MS), show('r', E_MS));
    }
    if (burst.current && burstMat.current) {
      if (tbT >= 0) {
        burst.current.visible = true;
        const sc = 50 + tbT * 110;
        burst.current.scale.set(sc, sc, 1);
        burstMat.current.opacity = 0.85 * (1 - tbT);
      } else {
        burst.current.visible = false;
      }
    }
    if (burstRing.current && burstRingMat.current) {
      if (tbT >= 0) {
        burstRing.current.visible = true;
        const s = 0.7 + tbT * 2.6;
        burstRing.current.scale.set(s, s, s);
        burstRingMat.current.opacity = 0.7 * (1 - tbT);
      } else {
        burstRing.current.visible = false;
      }
    }
    // R: rune circle + light beam + shockwave (valk).
    const tr = show('r', R_MS);
    if (rune.current && runeMatOwn.current) {
      if (tr >= 0 && isValk) {
        rune.current.visible = true;
        const grow = Math.min(1, tr / 0.2);
        const out = tr > 0.8 ? 1 - (tr - 0.8) / 0.2 : 1;
        const s = 0.25 + grow * 0.75;
        rune.current.scale.set(s, s, s);
        runeMatOwn.current.opacity = out;
      } else {
        rune.current.visible = false;
      }
    }
    if (beam.current) {
      if (tr >= 0 && isValk) {
        beam.current.visible = true;
        const s = tr < 0.15 ? 0.3 + (tr / 0.15) * 0.7 : 1 - Math.max(0, (tr - 0.6) / 0.4);
        beam.current.scale.set(Math.max(0.001, s), 1, Math.max(0.001, s));
      } else {
        beam.current.visible = false;
      }
    }
    if (wave.current && waveMat.current) {
      if (tr >= 0 && isValk) {
        wave.current.visible = true;
        const s = 0.35 + tr * 1.1;
        wave.current.scale.set(s, s, s);
        waveMat.current.opacity = 0.6 * (1 - tr);
      } else {
        wave.current.visible = false;
      }
    }
  });

  return (
    <group>
      <mesh ref={qSlash} geometry={slashGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 46, 40]} visible={false}>
        <meshBasicMaterial ref={qSlashMat} color="#5aa9ff" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={qTrail} geometry={G.plane(44, 170)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 3, -70]} visible={false}>
        <meshBasicMaterial ref={qTrailMat} color="#3b82f6" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <sprite ref={burst} position={[0, 60, 0]} visible={false}>
        <spriteMaterial ref={burstMat} color={isValk ? '#bfe0ff' : heroColor} map={glowSpriteTex()} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
      </sprite>
      <mesh ref={burstRing} geometry={G.ring(30, 38)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 3, 0]} visible={false}>
        <meshBasicMaterial ref={burstRingMat} color={isValk ? '#7cc4ff' : heroColor} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={rune} geometry={G.circle(R_RADIUS)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 2.5, 0]} visible={false}>
        <meshBasicMaterial ref={runeMatOwn} color={pal.main} map={runeCircleTex()} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={beam} geometry={G.cyl(20, 30, 260, 12)} material={beamMat(pal.main)} position={[0, 130, 0]} visible={false} />
      <mesh ref={wave} geometry={G.ring(R_RADIUS * 0.8, R_RADIUS)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 4, 0]} visible={false}>
        <meshBasicMaterial ref={waveMat} color={pal.light} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={wRing} geometry={G.ring(30, 38)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 3, 0]} visible={false}>
        <meshBasicMaterial ref={wRingMat} color="#60a5fa" transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

// ---------- level-up burst (real level_up events only) ----------
const LVL_MAX = 4;
const LVL_MS = 900;
const lvlRingGeo = G.ring(26, 34);

export const LevelUpFX: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const CAP = React.useMemo(() => scaledPoolCap(LVL_MAX), []);
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const ringMats = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const beams = useRef<Array<THREE.Mesh | null>>([]);
  const beamMats = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const live = useRef<Array<{ x: number; y: number; t0: number } | null>>(
    Array.from({ length: CAP }, () => null),
  );
  const cursor = useRef(0);

  useEffect(() => {
    return engine.on('level_up', (data: { entityId?: string; position?: { x: number; y: number } }) => {
      if (!data) return;
      const e = data.entityId ? engine.entities.get(data.entityId) : undefined;
      const x = data.position?.x ?? e?.pos.x;
      const y = data.position?.y ?? e?.pos.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const i = cursor.current;
      cursor.current = (cursor.current + 1) % CAP;
      live.current[i] = { x: x as number, y: y as number, t0: Date.now() };
    });
  }, [engine]);

  useFrame(() => {
    const now = Date.now();
    for (let i = 0; i < CAP; i++) {
      const s = live.current[i];
      const ring = rings.current[i];
      const rm = ringMats.current[i];
      const beam = beams.current[i];
      const bm = beamMats.current[i];
      if (!s || !ring || !rm || !beam || !bm) continue;
      const t = (now - s.t0) / LVL_MS;
      if (t >= 1) {
        ring.visible = false;
        beam.visible = false;
        live.current[i] = null;
        continue;
      }
      ring.visible = true;
      beam.visible = true;
      ring.position.set(s.x, 3, s.y);
      const sc = 0.6 + t * 3.2;
      ring.scale.set(sc, sc, sc);
      rm.opacity = 0.8 * (1 - t);
      beam.position.set(s.x, 60 * t + 10, s.y);
      beam.scale.set(1 + t * 0.6, 1, 1 + t * 0.6);
      bm.opacity = 0.5 * (1 - t);
    }
  });

  return (
    <>
      {Array.from({ length: CAP }, (_, i) => (
        <group key={i}>
          <mesh
            ref={(el) => { rings.current[i] = el; }}
            geometry={lvlRingGeo}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
          >
            <meshBasicMaterial
              ref={(el) => { ringMats.current[i] = el; }}
              color="#ffd76a"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={(el) => { beams.current[i] = el; }}
            position={[0, -1000, 0]}
            visible={false}
          >
            <cylinderGeometry args={[14, 26, 120, 12, 1, true]} />
            <meshBasicMaterial
              ref={(el) => { beamMats.current[i] = el; }}
              color="#ffe9a8"
              transparent
              opacity={0}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </>
  );
};

// ---------- respawn burst (real respawn events only) ----------
// Cyan converging rings: the inverse read of the gold level-up burst.
const RSP_MAX = 4;
const RSP_MS = 800;

export const RespawnFX: React.FC<{ engine: GameEngine }> = ({ engine }) => {
  const CAP = React.useMemo(() => scaledPoolCap(RSP_MAX), []);
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const ringMats = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const live = useRef<Array<{ x: number; y: number; t0: number } | null>>(
    Array.from({ length: CAP }, () => null),
  );
  const cursor = useRef(0);

  useEffect(() => {
    return engine.on('respawn', (data: { entityId?: string; position?: { x: number; y: number } }) => {
      if (!data) return;
      const e = data.entityId ? engine.entities.get(data.entityId) : undefined;
      const x = data.position?.x ?? e?.pos.x;
      const y = data.position?.y ?? e?.pos.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const i = cursor.current;
      cursor.current = (cursor.current + 1) % CAP;
      live.current[i] = { x: x as number, y: y as number, t0: Date.now() };
    });
  }, [engine]);

  useFrame(() => {
    const now = Date.now();
    for (let i = 0; i < CAP; i++) {
      const s = live.current[i];
      const ring = rings.current[i];
      const rm = ringMats.current[i];
      if (!s || !ring || !rm) continue;
      const t = (now - s.t0) / RSP_MS;
      if (t >= 1) {
        ring.visible = false;
        live.current[i] = null;
        continue;
      }
      ring.visible = true;
      ring.position.set(s.x, 3, s.y);
      const sc = 3.4 - t * 2.6; // converges inward as the hero materializes
      ring.scale.set(sc, sc, sc);
      rm.opacity = 0.85 * (1 - t);
    }
  });

  return (
    <>
      {Array.from({ length: CAP }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => { rings.current[i] = el; }}
          geometry={lvlRingGeo}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <meshBasicMaterial
            ref={(el) => { ringMats.current[i] = el; }}
            color="#67e8f9"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
};

export const DeathPoof: React.FC<{ deathAt: number; radius: number }> = ({ deathAt, radius }) => {
  const spr = useRef<THREE.Sprite>(null);
  const mat = useRef<THREE.SpriteMaterial>(null);
  useFrame(() => {
    const s = spr.current;
    const mm = mat.current;
    if (!s || !mm) return;
    const t = (Date.now() - deathAt) / POOF_MS;
    if (t < 0 || t >= 1) {
      s.visible = false;
      return;
    }
    s.visible = true;
    const sc = radius * (1 + t * 1.4);
    s.scale.set(sc, sc, 1);
    mm.opacity = 0.5 * (1 - t);
  });
  return (
    <sprite ref={spr} position={[0, radius * 0.9, 0]} visible={false}>
      <spriteMaterial
        ref={mat}
        color="#cfd6e4"
        map={glowSpriteTex()}
        transparent
        opacity={0}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </sprite>
  );
};
