import React, { useEffect, useRef, useState, useMemo, useSyncExternalStore } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Html } from './components/three-compat/Html';
import { MapControls } from './components/three-compat/Controls';
import { Sky, Stars } from './components/three-compat/Environment';
import { PerspectiveCamera } from './components/three-compat/PerspectiveCamera';
import * as THREE from 'three';
import { EffectComposer, Bloom, Noise } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { GameEngine } from './game/engine';
import { Entity, EntityType, Team, GAME_CONFIG, HEROES, HeroClass, GameState, StatusEffectType } from './game/types';
import { controls, CameraMode } from './game/controlSettings';
import { DamageNumbers } from './DamageNumbers';
import { WebGLFallbackScreen } from './WebGLFallback';
import { MinionModel, MonsterModel, ChampionModel, isValkyrie, isTree, barAnchorY } from './UnitModels';
import { InhibitorModel, TowerModel, NexusModel, TreeModel, RockModel } from './StructureModels';
import { ArenaGround, ArenaDetails, MagicLights } from './Arena';
import { G, flashMat, shieldMat } from './Materials';
import { HitSparks, HitRings, SlashArc, CastRing, BossWave, BossTell, AbilityFX, DeathPoof, LevelUpFX, RespawnFX, CombatFeedbackSync, knockbacks, heavyUntil, KNOCK_MS } from './CombatFX';
import { PingMarkers } from './components/PingMarkers';
import { WardMarkers } from './components/WardMarkers';
import { canonicalAbility } from './game/abilityDefs';
import { subscribeQuality, getEffectiveProfile, getQualityState, setDetectedTier, setWebGLRecoveryCap, TIER_ORDER } from './game/qualityProfiles';
import { collectCaps, detectTier, TierMonitor } from './game/deviceTier';

// Shared temp for health-bar visibility checks (single-threaded use only).
const barProjTmp = new THREE.Vector3();

// Live registry of health-bar DOM nodes for the screen-space de-collider.
// View-layer only: offsets shift bar divs, never game state.
const barRegistry = new Map<string, HTMLDivElement>();

// AUTO-mode frame governor: feeds rAF deltas to the tier monitor and
// applies downgrade/upgrade suggestions (hysteresis inside TierMonitor).
// Inactive under a manual selection. View-only: never touches the sim.
const QualityGovernor: React.FC = () => {
  const monitor = useRef<TierMonitor | null>(null);
  useFrame((_, dt) => {
    const st = getQualityState();
    if (st.selection !== 'AUTO') return;
    if (!monitor.current) monitor.current = new TierMonitor(st.effective);
    const suggestion = monitor.current.push(dt * 1000, performance.now(), st.effective);
    if (suggestion) setDetectedTier(suggestion);
  });
  return null;
};

// Subtle image-based lighting so PBR metals get gentle reflections instead
// of flat shading. One-time PMREM bake, low intensity to keep the dark mood.
const EnvRig: React.FC = () => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.35;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
};

interface GameCanvasProps {
  engine: GameEngine;
  activeAbilityId: string | null;
  onCast: (x: number, y: number) => void;
  onCancel: () => void;
  onLockChange?: (mode: CameraMode) => void;
  pingAim: boolean;
  onPingAim: (world: { x: number; y: number }, screen: { x: number; y: number }) => void;
  onCancelPing: () => void;
  attackMoveMode: boolean;
  onAttackMove: (x: number, y: number) => void;
  onCancelAttackMove: () => void;
}

const AbilityIndicator = ({ 
  player, 
  abilityId, 
  mousePos 
}: { 
  player: Entity, 
  abilityId: string, 
  mousePos: THREE.Vector3 
}) => {
  const meshRef = useRef<THREE.Mesh>(null);
  
  // Define ranges/shapes based on ability ID
  // Ideally this comes from config, but hardcoding for now based on engine values
  let range = 0;
  let type: 'line' | 'circle' = 'line';
  let width = 50; // Width of skillshot
  
  if (abilityId === 'q') {
    range = 600;
    type = 'line';
  } else if (abilityId === 'w') {
    // Self shield - maybe just a circle around player
    range = player.radius * 2;
    type = 'circle';
  } else if (abilityId === 'e') {
    range = 200; // Dash range
    type = 'line';
  } else if (abilityId === 'r') {
    range = 300; // AOE radius
    type = 'circle';
  }

  useFrame(() => {
    if (meshRef.current) {
      meshRef.current.position.x = player.pos.x;
      meshRef.current.position.z = player.pos.y;
      meshRef.current.position.y = 2; // Slightly above ground

      if (type === 'line') {
        const angle = Math.atan2(mousePos.z - player.pos.y, mousePos.x - player.pos.x);
        meshRef.current.rotation.y = -angle; // Three.js rotation is counter-clockwise? No, standard is CCW.
        // Actually, plane geometry is usually X-Y. We rotate to lie flat X-Z.
        // Let's use a simple box or plane and rotate it to point to mouse.
        
        meshRef.current.lookAt(mousePos.x, 2, mousePos.z);
      }
    }
  });

  if (type === 'line') {
    return (
      <mesh ref={meshRef}>
        {/* Length is range, width is 50. Origin at one end? */}
        {/* Translate geometry so pivot is at start */}
        <planeGeometry args={[width, range]} /> 
        {/* Rotate -90 X to lie flat. Then rotate Y to point. */}
        {/* Wait, lookAt points +Z usually. */}
        {/* Let's construct it manually: A long rectangle starting at 0,0,0 extending to 0,0,-range */}
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.3} side={THREE.DoubleSide} />
      </mesh>
    );
  }

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[range - 2, range, 32]} />
      <meshBasicMaterial color="#ef4444" transparent opacity={0.5} side={THREE.DoubleSide} />
      <mesh rotation={[0, 0, 0]}>
         <circleGeometry args={[range, 32]} />
         <meshBasicMaterial color="#ef4444" transparent opacity={0.1} side={THREE.DoubleSide} />
      </mesh>
    </mesh>
  );
};

// Improved Indicator Component
const SkillshotIndicator = ({ origin, target, range, width = 50, color = "#3b82f6" }: any) => {
    const ref = useRef<THREE.Mesh>(null);
    
    useFrame(() => {
        if (ref.current) {
            ref.current.position.set(origin.x, 2, origin.y);
            ref.current.lookAt(target.x, 2, target.z);
        }
    });

    return (
        <mesh ref={ref}>
            <planeGeometry args={[width, range]} />
            <meshBasicMaterial color={color} transparent opacity={0.3} side={THREE.DoubleSide} />
            {/* Shift geometry so it starts at origin and extends forward */}
            {/* By default plane is centered. We need to shift it by range/2 in Z? */}
            {/* Actually, let's just use a Box and shift it */}
        </mesh>
    );
}

// Correct implementation of Line Indicator
const LineIndicator = ({ origin, target, range, width = 40 }: any) => {
    const ref = useRef<THREE.Group>(null);
    
    useFrame(() => {
        if (ref.current) {
            ref.current.position.set(origin.x, 2, origin.y);
            ref.current.lookAt(target.x, 2, target.z);
        }
    });

    return (
        <group ref={ref}>
            {/* The mesh is offset so its start is at 0,0,0 */}
            <mesh position={[0, 0, range / 2]} rotation={[-Math.PI/2, 0, 0]}>
                <planeGeometry args={[width, range]} />
                <meshBasicMaterial color="#0ea5e9" transparent opacity={0.3} />
                <lineSegments>
                    <edgesGeometry args={[new THREE.PlaneGeometry(width, range)]} />
                    <lineBasicMaterial color="#38bdf8" />
                </lineSegments>
            </mesh>
            {/* End cap */}
            <mesh position={[0, 0, range]} rotation={[-Math.PI/2, 0, 0]}>
                 <ringGeometry args={[0, width/2, 16]} />
                 <meshBasicMaterial color="#0ea5e9" transparent opacity={0.5} />
            </mesh>
        </group>
    );
}

// D21: hawk E vaults AWAY from the cursor — mirror the line target so
// the indicator shows the vault direction, not the click point.
const hawkVaultTarget = (origin: { x: number; y: number }, cursor: { x: number; z: number }) => ({
  x: 2 * origin.x - cursor.x,
  y: 2,
  z: 2 * origin.y - cursor.z,
});

// D21: targeted-AoE reticle — circle at the cursor clamped to the
// ability range (display mirror of the castAt/server clamp; the server
// stays the truth). Maps three.js x/z back to engine x/y.
const rTargetPoint = (player: any, cursor: { x: number; z: number }) => {
  const range = canonicalAbility(player.heroId, 'r').range;
  const dx = cursor.x - player.pos.x;
  const dz = cursor.z - player.pos.y;
  const d = Math.hypot(dx, dz);
  if (range > 0 && d > range) {
    return { x: player.pos.x + (dx / d) * range, y: player.pos.y + (dz / d) * range };
  }
  return { x: cursor.x, y: cursor.z };
};

const CircleIndicator = ({ origin, radius, color = "#ef4444" }: any) => {
    const ref = useRef<THREE.Group>(null);
    
    useFrame(() => {
        if (ref.current) {
            ref.current.position.set(origin.x, 2, origin.y);
        }
    });

    return (
        <group ref={ref}>
            <mesh rotation={[-Math.PI/2, 0, 0]}>
                <circleGeometry args={[radius, 64]} />
                <meshBasicMaterial color={color} transparent opacity={0.2} />
            </mesh>
            <mesh rotation={[-Math.PI/2, 0, 0]}>
                <ringGeometry args={[radius - 2, radius, 64]} />
                <meshBasicMaterial color={color} transparent opacity={0.8} />
            </mesh>
        </group>
    );
}

const FogOfWar = ({ entities }: { entities: Entity[] }) => {
  const canvas = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    return c;
  }, []);
  
  const texture = useMemo(() => new THREE.CanvasTexture(canvas), [canvas]);

  useFrame(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear with black (Fog)
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'black'; 
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Cut holes for vision
    ctx.globalCompositeOperation = 'destination-out';
    
    const scaleX = canvas.width / GAME_CONFIG.MAP_WIDTH;
    const scaleY = canvas.height / GAME_CONFIG.MAP_HEIGHT;

    entities.forEach(entity => {
      if (entity.team === Team.BLUE && !entity.isDead) {
        const x = entity.pos.x * scaleX;
        const y = entity.pos.y * scaleY;
        const radius = (entity.visionRange || 400) * scaleX;

        // Draw gradient for soft edges
        const gradient = ctx.createRadialGradient(x, y, radius * 0.5, x, y, radius);
        gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    texture.needsUpdate = true;
  });

  return (
    <mesh 
      rotation={[-Math.PI / 2, 0, 0]} 
      position={[GAME_CONFIG.MAP_WIDTH / 2, 20, GAME_CONFIG.MAP_HEIGHT / 2]} 
    >
      <planeGeometry args={[GAME_CONFIG.MAP_WIDTH, GAME_CONFIG.MAP_HEIGHT]} />
      <meshBasicMaterial transparent opacity={0.6} map={texture} color="black" depthWrite={false} />
    </mesh>
  );
};

// Attack-range indicator around the player while attack-move targeting.
// Follows the live attackRange stat (items included); one mesh, no pooling.
const AttackRangeRing: React.FC<{ engine: GameEngine; visible: boolean }> = ({ engine, visible }) => {
  const ref = useRef<THREE.Mesh>(null);
  const geoKey = useRef('');
  const [geo, setGeo] = useState(() => G.ring(58, 60));
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const me = engine.entities.get(engine.playerID);
    if (!visible || !me || me.isDead) {
      m.visible = false;
      return;
    }
    m.visible = true;
    m.position.set(me.pos.x, 2, me.pos.y);
    const key = `${Math.round(me.attackRange)}`;
    if (key !== geoKey.current) {
      geoKey.current = key;
      setGeo(G.ring(Math.max(10, me.attackRange - 2), me.attackRange));
    }
  });
  return (
    <mesh ref={ref} geometry={geo} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <meshBasicMaterial color="#ef4444" transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
};

const EntityMesh = ({ entity, engine }: { entity: Entity; engine: GameEngine }) => {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const healthBarRef = useRef<HTMLDivElement>(null);
  const shieldMeshRef = useRef<THREE.Mesh>(null);
  const shieldBarRef = useRef<HTMLDivElement>(null);
  const barWrapRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef(0);
  const flashRef = useRef<THREE.Mesh>(null);
  const targetRingRef = useRef<THREE.Mesh>(null);
  const ccRingRef = useRef<THREE.Mesh>(null);
  const ccRingMatRef = useRef<THREE.MeshBasicMaterial>(null);

  // Register the bar node for the screen-space de-collider.
  useEffect(() => {
    if (barWrapRef.current) barRegistry.set(entity.id, barWrapRef.current);
    return () => {
      barRegistry.delete(entity.id);
    };
  }, [entity.id]);

  useFrame((state, delta) => {
    const now = Date.now();
    if (groupRef.current) {
      // Update position directly from engine entity
      groupRef.current.position.x = entity.pos.x;
      groupRef.current.position.z = entity.pos.y;
      // Airborne lift (visual only; game state owns the effect).
      groupRef.current.position.y = entity.isAirborne ? 38 : 0;
      // Selection marker: whoever the local player is attacking.
      if (targetRingRef.current) {
        const myTarget = engine.entities.get(engine.playerID)?.target;
        targetRingRef.current.visible = !entity.isDead && !!myTarget && myTarget === entity.id;
      }
      // Crowd-control status ring (priority: stun > root > slow), pulsing.
      if (ccRingRef.current && ccRingMatRef.current) {
        const cc = !entity.isDead
          ? entity.isStunned ? '#facc15' : entity.isRooted ? '#4ade80' : entity.isSilenced ? '#c084fc'
          : entity.isAirborne ? '#fb923c' : null
          : null;
        const slowed = !entity.isDead && !cc && entity.activeStatusEffects?.some(
          (e) => e.type === StatusEffectType.SLOW && e.endTime > now,
        );
        if (cc) {
          ccRingRef.current.visible = true;
          ccRingMatRef.current.color.set(cc);
          ccRingMatRef.current.opacity = 0.55 + 0.35 * Math.sin(now / 130);
        } else if (slowed) {
          ccRingRef.current.visible = true;
          ccRingMatRef.current.color.set('#38bdf8');
          ccRingMatRef.current.opacity = 0.4;
        } else {
          ccRingRef.current.visible = false;
        }
      }

      // Visual-only knockback nudge (decays fast, never touches game state).
      const kb = knockbacks.get(entity.id);
      if (kb) {
        const age = now - kb.t0;
        if (age >= KNOCK_MS) {
          knockbacks.delete(entity.id);
        } else {
          const k = 1 - age / KNOCK_MS;
          groupRef.current.position.x += kb.dx * kb.mag * k * k;
          groupRef.current.position.z += kb.dz * kb.mag * k * k;
        }
      }

      // Face a live attack target first (units strike toward opponents),
      // otherwise face movement direction (models point +Z).
      const canAim = entity.type === EntityType.MINION || entity.type === EntityType.CHAMPION ||
        entity.type === EntityType.MONSTER || entity.type === EntityType.BOSS || entity.type === EntityType.TOWER;
      const aimTarget = canAim && entity.target ? engine.entities.get(entity.target) : undefined;
      if (aimTarget && !aimTarget.isDead) {
        const desired = Math.atan2(aimTarget.pos.x - entity.pos.x, aimTarget.pos.y - entity.pos.y);
        let d = desired - faceRef.current;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        faceRef.current += d * Math.min(1, delta * 10);
        groupRef.current.rotation.y = faceRef.current;
      } else if (entity.isMoving) {
        const t = entity.targetPosition ?? entity.path?.[0];
        if (t) {
          const desired = Math.atan2(t.x - entity.pos.x, t.y - entity.pos.y);
          let d = desired - faceRef.current;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          faceRef.current += d * Math.min(1, delta * 8);
          groupRef.current.rotation.y = faceRef.current;
        }
      }

      // Legacy single-mesh bob (new models animate their own limbs)
      if (meshRef.current) {
        if (entity.isMoving) {
          meshRef.current.position.y = meshY + Math.sin(state.clock.elapsedTime * 10) * 2;
        } else {
          meshRef.current.position.y = THREE.MathUtils.lerp(meshRef.current.position.y, meshY, 0.1);
        }
      }

      // Rotation for projectiles
      if (entity.type === EntityType.PROJECTILE) {
        groupRef.current.rotation.y += 0.1;
      }
    }

    // Damage feedback: shared-material units pulse a red shell instead of
    // retinting materials (materials are global singletons now).
    if (flashRef.current) {
      const heavy = (heavyUntil.get(entity.id) ?? 0) > now;
      const window = heavy ? 260 : 160;
      const damageElapsed = entity.lastDamageTime ? now - entity.lastDamageTime : Infinity;
      const hot = damageElapsed < window;
      flashRef.current.visible = hot;
      if (hot) {
        const k = 1 - damageElapsed / window;
        const p = 1 + k * (heavy ? 0.4 : 0.25);
        flashRef.current.scale.set(p, p, p);
      }
    }

    if (healthBarRef.current) {
        healthBarRef.current.style.width = `${(entity.health / entity.maxHealth) * 100}%`;
    }

    // Hide the health bar when its unit is behind the camera or outside the
    // view frustum (drei Html would otherwise mirror it onto the screen edge).
    if (barWrapRef.current) {
      barProjTmp.set(entity.pos.x, healthBarY, entity.pos.y).applyMatrix4(state.camera.matrixWorldInverse);
      let barVisible = barProjTmp.z < -10;
      if (barVisible) {
        barProjTmp.set(entity.pos.x, healthBarY, entity.pos.y).project(state.camera);
        barVisible = Math.abs(barProjTmp.x) < 1.05 && Math.abs(barProjTmp.y) < 1.05;
      }
      const want = barVisible ? 'block' : 'none';
      if (barWrapRef.current.style.display !== want) {
        barWrapRef.current.style.display = want;
      }
    }

    // Shield visuals update live (no re-render needed)
    if (shieldMeshRef.current) {
        shieldMeshRef.current.visible = entity.shield > 0;
    }
    if (shieldBarRef.current) {
        if (entity.shield > 0) {
            shieldBarRef.current.style.display = 'block';
            shieldBarRef.current.style.left = `${(entity.health / entity.maxHealth) * 100}%`;
            shieldBarRef.current.style.width = `${(entity.shield / entity.maxHealth) * 100}%`;
        } else {
            shieldBarRef.current.style.display = 'none';
        }
    }
  });

  const hero = entity.heroId ? HEROES.find(h => h.id === entity.heroId) : null;
  let color = hero ? hero.color : '#ffffff';
  if (!hero) {
    if (entity.team === Team.BLUE) color = '#3b82f6';
    if (entity.team === Team.RED) color = '#ef4444';
  }
  
  // Geometry args
  let args: any[] = [entity.radius, 32, 32];
  let Geometry: any = THREE.SphereGeometry;
  let meshY = 5;
  let healthBarY = 40;

  if (entity.type === EntityType.TOWER) {
      Geometry = THREE.CylinderGeometry;
      args = [entity.radius, entity.radius * 1.2, 80, 8];
      meshY = 40;
      healthBarY = 100;
  } else if (entity.type === EntityType.NEXUS) {
      Geometry = THREE.OctahedronGeometry;
      args = [entity.radius * 2, 0];
      meshY = 30;
      healthBarY = 80;
  } else if (entity.type === EntityType.CHAMPION && hero) {
      switch (hero.class) {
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
        default:
          Geometry = THREE.ConeGeometry;
          args = [entity.radius, 50, 8];
          meshY = 25;
      }
      healthBarY = 70;
  } else if (entity.type === EntityType.CHAMPION) {
      Geometry = THREE.ConeGeometry;
      args = [entity.radius, 50, 8];
      meshY = 25;
      healthBarY = 60;
  } else if (entity.type === EntityType.PROJECTILE) {
      Geometry = THREE.IcosahedronGeometry;
      args = [entity.radius, 1];
      meshY = 20;
      healthBarY = 0; // No health bar for projectiles
  }

  const useNewModel =
    entity.type === EntityType.MINION ||
    entity.type === EntityType.CHAMPION ||
    entity.type === EntityType.TOWER ||
    entity.type === EntityType.NEXUS ||
    entity.type === EntityType.INHIBITOR ||
    entity.type === EntityType.MONSTER ||
    entity.type === EntityType.BOSS ||
    entity.type === EntityType.TERRAIN;

  healthBarY = barAnchorY(entity);

  const shieldY = entity.type === EntityType.MINION ? 32 : isValkyrie(entity) ? 66 : meshY;
  const shieldR = entity.type === EntityType.MINION ? 30 : isValkyrie(entity) ? 56 : entity.radius * 1.5;
  const flashY =
    entity.type === EntityType.TOWER ? 70 :
    entity.type === EntityType.NEXUS ? 90 :
    entity.type === EntityType.INHIBITOR ? 55 :
    entity.type === EntityType.BOSS ? entity.radius * 1.7 :
    entity.type === EntityType.MONSTER ? entity.radius * 1.1 :
    entity.type === EntityType.TERRAIN ? (isTree(entity) ? 45 : entity.radius * 0.7) :
    shieldY;
  const flashR =
    entity.type === EntityType.TOWER ? 85 :
    entity.type === EntityType.NEXUS ? 130 :
    entity.type === EntityType.INHIBITOR ? 80 :
    entity.type === EntityType.BOSS ? entity.radius * 2.9 :
    entity.type === EntityType.MONSTER ? entity.radius * 2 :
    entity.type === EntityType.TERRAIN ? (isTree(entity) ? 40 : entity.radius * 2) :
    shieldR;

  // Bar width follows unit importance (minions stay compact, key targets
  // read at a glance). The screen-space de-collider keys off bar centers,
  // so wider bars keep working with the same thresholds.
  const barW =
    entity.type === EntityType.BOSS ? 'w-20' :
    entity.type === EntityType.CHAMPION ? 'w-14' :
    entity.type === EntityType.TOWER || entity.type === EntityType.NEXUS ||
    entity.type === EntityType.INHIBITOR ? 'w-16' :
    'w-10';

  return (
    <group ref={groupRef}>
      {useNewModel ? (
        <>
          {entity.type === EntityType.MINION && <MinionModel entity={entity} />}
          {entity.type === EntityType.CHAMPION && (
            // Local boundary: a Spark model swap suspends only the champion
            // (briefly hidden) instead of dropping the whole canvas to the
            // app-level lazy fallback mid-match.
            <React.Suspense fallback={null}>
              <ChampionModel
                entity={entity}
                raceId={entity.raceId}
                getCelebrate={() =>
                  !entity.isDead &&
                  (engine.gameState === GameState.VICTORY || engine.gameState === GameState.DEFEAT) &&
                  entity.team === engine.winningTeam
                }
              />
            </React.Suspense>
          )}
          {entity.type === EntityType.TOWER && <TowerModel entity={entity} />}
          {entity.type === EntityType.NEXUS && <NexusModel entity={entity} />}
          {entity.type === EntityType.INHIBITOR && <InhibitorModel entity={entity} />}
          {(entity.type === EntityType.MONSTER || entity.type === EntityType.BOSS) && <MonsterModel entity={entity} />}
          {entity.type === EntityType.TERRAIN && (isTree(entity) ? <TreeModel /> : <RockModel radius={entity.radius} />)}
        </>
      ) : (
        <mesh
          ref={meshRef}
          position={[0, meshY, 0]}
          castShadow
          receiveShadow
        >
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
      )}

      {/* Combat FX one-shots (driven by real engine state, refs only) */}
      {isValkyrie(entity) && <SlashArc entity={entity} />}
      {entity.type === EntityType.CHAMPION && <CastRing entity={entity} color={color} />}
      {entity.type === EntityType.BOSS && <BossWave entity={entity} />}
      {entity.type === EntityType.BOSS && <BossTell entity={entity} engine={engine} />}
      {entity.type === EntityType.CHAMPION && <AbilityFX entity={entity} engine={engine} />}

      {/* Shield Visual Effect (visibility driven live by useFrame) */}
      <mesh ref={shieldMeshRef} geometry={G.sph(shieldR, 24, 18)} material={shieldMat()} position={[0, shieldY, 0]} visible={entity.shield > 0} />

      {/* Damage flash shell (shared material, pulsed by scale/visibility) */}
      <mesh ref={flashRef} geometry={G.sph(1, 14, 10)} material={flashMat()} position={[0, flashY, 0]} scale={flashR} visible={false} />

      {/* Attack-target marker (visible only on the local player's target) */}
      <mesh ref={targetRingRef} geometry={G.ring(entity.radius + 8, entity.radius + 14)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.5, 0]} visible={false}>
        <meshBasicMaterial color="#ef4444" transparent opacity={0.9} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* CC status ring (stun/root/silence/airborne pulse, slow steady) */}
      <mesh ref={ccRingRef} geometry={G.ring(entity.radius + 16, entity.radius + 20)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.4, 0]} visible={false}>
        <meshBasicMaterial ref={ccRingMatRef} color="#facc15" transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      
      {/* Health Bar (compact so units, not bars, dominate the frame) */}
      <Html position={[0, healthBarY, 0]} center zIndexRange={[100, 0]} as="div">
        <div ref={barWrapRef} className={`${barW} h-1.5 bg-slate-950/90 border border-slate-500/70 rounded-full overflow-hidden pointer-events-none relative`}>
          <div 
            ref={healthBarRef}
            className={`h-full transition-all duration-75 absolute left-0 top-0 ${
              entity.team === Team.BLUE ? 'bg-cyan-400' : 
              entity.team === Team.RED ? 'bg-red-500' : 'bg-yellow-500'
            }`}
            style={{ width: '100%' }}
          />
          <div
            ref={shieldBarRef}
            className="h-full bg-blue-400 absolute top-0"
            style={{
              left: `${(entity.health / entity.maxHealth) * 100}%`,
              width: `${(entity.shield / entity.maxHealth) * 100}%`,
              opacity: 0.8,
              display: entity.shield > 0 ? 'block' : 'none'
            }}
          />
        </div>
      </Html>
    </group>
  );
};

// Shared projectile assets: one low-poly sphere + one material per team.
// Previously every shot allocated its own 32x16 sphere geometry and material.
const projectileGeo = G.sph(5, 12, 9);
const projectileMatBlue = new THREE.MeshStandardMaterial({
  color: '#60a5fa', emissive: '#60a5fa', emissiveIntensity: 2, toneMapped: false,
});
const projectileMatRed = new THREE.MeshStandardMaterial({
  color: '#f87171', emissive: '#f87171', emissiveIntensity: 2, toneMapped: false,
});

const ProjectileMesh = ({ projectile }: { projectile: any }) => {
    const meshRef = useRef<THREE.Mesh>(null);
    useFrame(() => {
        if (meshRef.current) {
            meshRef.current.position.x = projectile.pos.x;
            meshRef.current.position.z = projectile.pos.y;
            meshRef.current.position.y = 10;
        }
    });

    return (
        <mesh
          ref={meshRef}
          position={[0, 10, 0]}
          geometry={projectileGeo}
          material={projectile.team === Team.BLUE ? projectileMatBlue : projectileMatRed}
        />
    );
}

// Visual-only death performance: the engine removes dead minions from the
// live list instantly, so the view holds a frozen snapshot at the death
// spot and plays the rig's Death clip once (~1.2 s). No raycast handlers,
// no engine reads after capture: collisions and logic are untouched.
interface Corpse {
  key: string;
  snap: Entity;
  deathAt: number;
}

const CORPSE_MS = 1200;

const DeathCorpse: React.FC<{ snap: Entity; deathAt: number }> = ({ snap, deathAt }) => {
  return (
    <group position={[snap.pos.x, 0, snap.pos.y]}>
      <MinionModel entity={snap} mode="death" />
      <DeathPoof deathAt={deathAt} radius={snap.radius} />
    </group>
  );
};

const GameScene = ({ engine, activeAbilityId, onCast, onCancel, onLockChange, pingAim, onPingAim, onCancelPing, attackMoveMode, onAttackMove, onCancelAttackMove }: { engine: GameEngine, activeAbilityId: string | null, onCast: any, onCancel: any, onLockChange?: (mode: CameraMode) => void, pingAim: boolean, onPingAim: (world: { x: number; y: number }, screen: { x: number; y: number }) => void, onCancelPing: () => void, attackMoveMode: boolean, onAttackMove: (x: number, y: number) => void, onCancelAttackMove: () => void }) => {
  const quality = useSyncExternalStore(subscribeQuality, getEffectiveProfile);
  const [entityList, setEntityList] = useState<Entity[]>([]);
  const [projectileList, setProjectileList] = useState<any[]>([]);
  const [corpses, setCorpses] = useState<Corpse[]>([]);
  const aliveMinions = useRef<Set<string>>(new Set());
  const collideTick = useRef(0);
  const [camMode, setCamMode] = useState<CameraMode>(() => controls.cameraMode);
  const controlsRef = useRef<any>(null);
  const entitySigRef = useRef('');
  // Camera extras (refs: no re-renders): zoom factor, semi-lock offset,
  // edge-scroll cursor, WASD keys.
  const zoomRef = useRef(1);
  const zoomSmRef = useRef(1);
  const semiOffRef = useRef({ x: 0, z: 0 });
  const mouseRef = useRef({ x: 0, y: 0, onCanvas: false });
  const keysRef = useRef<Set<string>>(new Set());
  const wasdActiveRef = useRef(false);
  const wasdSentAtRef = useRef(0);

  // Track mouse for indicators (ref: no re-render on every mouse move)
  const mouseWorldPosRef = useRef(new THREE.Vector3());
  // Reused camera temps (no per-frame allocation)
  const camTarget = useMemo(() => new THREE.Vector3(), []);
  const camGoal = useMemo(() => new THREE.Vector3(), []);
  // First follow frame snaps instead of lerping (the JSX camera starts at
  // the map corner; without the snap the match opens with a long swoop).
  const camSnappedRef = useRef(false);

  // Camera modes: Space toggles lock/free, Y cycles locked/semi/free.
  useEffect(() => {
    const isTyping = () => {
      const t = document.activeElement as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setCamMode((prev) => {
          semiOffRef.current = { x: 0, z: 0 };
          return prev === 'locked' ? 'free' : 'locked';
        });
      } else if (e.key.toLowerCase() === 'y') {
        setCamMode((prev) => {
          semiOffRef.current = { x: 0, z: 0 };
          return prev === 'locked' ? 'semi' : prev === 'semi' ? 'free' : 'locked';
        });
      }
    };
    // WASD key state (movement itself runs in useFrame, throttled for MP).
    const keyDown = (e: KeyboardEvent) => {
      if (isTyping()) return;
      keysRef.current.add(e.key.toLowerCase());
    };
    const keyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    // Focus loss: drop keys and halt (prevents runaway movement).
    const blur = () => {
      keysRef.current.clear();
      if (wasdActiveRef.current) {
        wasdActiveRef.current = false;
        const me = engine.entities.get(engine.playerID);
        if (me && engine.gameState === GameState.IN_GAME) {
          if (engine.multiplayer) {
            import('./socket').then(({ socket }) => {
              socket.emit('game_input', { type: 'STOP', data: {} });
            });
          } else {
            engine.handleInput('STOP', {});
          }
        }
      }
    };
    // Edge-scroll cursor (canvas-only: HUD panels are above the canvas).
    const mouseMove = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      mouseRef.current = {
        x: e.clientX,
        y: e.clientY,
        onCanvas: !!t && !!t.closest && !!t.closest('canvas'),
      };
    };
    // Locked-mode zoom (free mode keeps MapControls dolly).
    const wheel = (e: WheelEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t || !t.closest || !t.closest('canvas')) return;
      zoomRef.current = THREE.MathUtils.clamp(zoomRef.current + Math.sign(e.deltaY) * 0.08, 0.65, 1.5);
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    window.addEventListener('mousemove', mouseMove);
    window.addEventListener('wheel', wheel, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
      window.removeEventListener('mousemove', mouseMove);
      window.removeEventListener('wheel', wheel);
    };
  }, [engine]);

  // Report camera mode to the HUD hint (mechanic itself stays here)
  useEffect(() => {
    onLockChange?.(camMode);
  }, [camMode, onLockChange]);

  // Retire finished death performances (no-op render when empty).
  useEffect(() => {
    const id = setInterval(() => {
      setCorpses((old) => {
        if (old.length === 0) return old;
        const now = Date.now();
        if (old.every((c) => now - c.deathAt < CORPSE_MS + 50)) return old;
        return old.filter((c) => now - c.deathAt < CORPSE_MS + 50);
      });
    }, 300);
    return () => clearInterval(id);
  }, []);

  useFrame((state, delta) => {
    // Run Game Loop
    if (!engine.multiplayer) {
      engine.update();
    } else {
      // Interpolate entities
      for (const entity of engine.entities.values()) {
        const serverPos = (entity as any).serverPos;
        if (serverPos) {
          entity.pos.x += (serverPos.x - entity.pos.x) * 10 * delta;
          entity.pos.y += (serverPos.y - entity.pos.y) * 10 * delta;
        }
      }

      // Interpolate projectiles
      for (const proj of engine.projectiles) {
        const serverPos = (proj as any).serverPos;
        if (serverPos) {
          proj.pos.x += (serverPos.x - proj.pos.x) * 10 * delta;
          proj.pos.y += (serverPos.y - proj.pos.y) * 10 * delta;
        }
      }
    }

    // WASD steering (opt-in scheme): reuses validated MOVE orders, so the
    // server stays authoritative over speed and position.
    if (controls.scheme === 'WASD' && engine.gameState === GameState.IN_GAME) {
      const keys = keysRef.current;
      let dx = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      let dy = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
      const me = engine.entities.get(engine.playerID);
      if ((dx !== 0 || dy !== 0) && me && !me.isDead) {
        const len = Math.hypot(dx, dy); // normalized: no diagonal speed bonus
        dx /= len;
        dy /= len;
        const tx = me.pos.x + dx * 400;
        const ty = me.pos.y + dy * 400;
        wasdActiveRef.current = true;
        if (engine.multiplayer) {
          const nowMs = Date.now();
          if (nowMs - wasdSentAtRef.current >= 100) {
            wasdSentAtRef.current = nowMs;
            import('./socket').then(({ socket }) => {
              socket.emit('game_input', { type: 'MOVE', data: { x: tx, y: ty, isWorld: true, raw: true } });
            });
          }
        } else {
          engine.handleInput('MOVE', { x: tx, y: ty, isWorld: true, raw: true });
        }
      } else if (wasdActiveRef.current) {
        wasdActiveRef.current = false;
        if (engine.multiplayer) {
          import('./socket').then(({ socket }) => {
            socket.emit('game_input', { type: 'STOP', data: {} });
          });
        } else {
          engine.handleInput('STOP', {});
        }
      }
    } else {
      wasdActiveRef.current = false;
    }

    // Sync Entity List only when membership changes (positions/health update live via refs)
    const currentEntities = Array.from(engine.entities.values()).filter(e => !e.isDead && (e.isVisible !== false));
    const sig = currentEntities.map(e => e.id).join(',') + '|' + engine.projectiles.map(p => p.id).join(',');
    if (sig !== entitySigRef.current) {
      entitySigRef.current = sig;
      // Capture freshly died minions as visual-only corpses (frozen
      // snapshots; the engine itself is never touched).
      const now = Date.now();
      const prev = aliveMinions.current;
      const next = new Set<string>();
      for (const e of currentEntities) {
        if (e.type === EntityType.MINION) next.add(e.id);
      }
      const fresh: Corpse[] = [];
      prev.forEach((id) => {
        if (!next.has(id)) {
          const dead = engine.entities.get(id);
          if (dead && dead.isDead && dead.type === EntityType.MINION) {
            fresh.push({ key: `${id}-${now}`, snap: { ...dead, pos: { ...dead.pos } }, deathAt: now });
          }
        }
      });
      aliveMinions.current = next;
      setEntityList(currentEntities);
      setProjectileList([...engine.projectiles]);
      if (fresh.length > 0) {
        setCorpses((old) => [...old.filter((c) => now - c.deathAt < CORPSE_MS + 50).slice(-19), ...fresh].slice(-20));
      }
    }

    // Health-bar de-collision (view layer only): every 6th frame, project
    // visible bar anchors to screen space and push overlapping bars apart
    // vertically via inner-div margin. Game state is never touched.
    collideTick.current++;
    if (collideTick.current % 6 === 0) {
      const items: Array<{ el: HTMLDivElement; sx: number; sy: number; dy: number }> = [];
      for (const e of entityList) {
        const el = barRegistry.get(e.id);
        if (!el || el.style.display === 'none') continue;
        barProjTmp.set(e.pos.x, barAnchorY(e), e.pos.y).applyMatrix4(state.camera.matrixWorldInverse);
        if (barProjTmp.z > -10) continue;
        barProjTmp.set(e.pos.x, barAnchorY(e), e.pos.y).project(state.camera);
        if (Math.abs(barProjTmp.x) > 1.05 || Math.abs(barProjTmp.y) > 1.05) continue;
        items.push({
          el,
          sx: (barProjTmp.x * 0.5 + 0.5) * state.size.width,
          sy: (-barProjTmp.y * 0.5 + 0.5) * state.size.height,
          dy: 0,
        });
      }
      items.sort((a, b) => a.sy - b.sy);
      const GAP = 13;
      for (let i = 0; i < items.length; i++) {
        let dy = 0;
        for (let j = i - 1; j >= 0; j--) {
          if (items[i].sy - (items[j].sy + items[j].dy) > GAP) break;
          if (Math.abs(items[i].sx - items[j].sx) < 56) {
            dy = Math.max(dy, items[j].sy + items[j].dy + GAP - items[i].sy);
          }
        }
        dy = Math.min(dy, 40);
        items[i].dy = dy;
        const v = `${Math.round(dy)}px`;
        if (items[i].el.style.marginTop !== v) items[i].el.style.marginTop = v;
      }
    }

    // Camera Follow (isometric-ish view, slightly closer for readability).
    // Near map edges the target is pulled gently toward the map center so
    // the frame shows battlefield instead of void, but the pull stays small
    // enough that base structures near the hero keep a margin from the edge.
    // The target is also biased slightly south so gameplay sits above the
    // bottom HUD bar instead of hiding behind it.
    // Modes: locked (hard follow), semi (follow + edge-scroll offset),
    // free (MapControls pan). Zoom applies to locked/semi.
    zoomSmRef.current += (zoomRef.current - zoomSmRef.current) * Math.min(1, delta * 8);
    const player = engine.entities.get(engine.playerID);
    if (player && camMode !== 'free') {
      const cam = state.camera as THREE.PerspectiveCamera;
      const halfH = 850 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      const halfW = halfH * (state.size.width / Math.max(1, state.size.height));
      const maxOffX = Math.min(halfW * 0.38, 500);
      const maxOffZ = Math.min(halfH * 0.45, 400);
      const cx = GAME_CONFIG.MAP_WIDTH / 2;
      const cz = GAME_CONFIG.MAP_HEIGHT / 2;
      camTarget.set(
        player.pos.x + THREE.MathUtils.clamp(cx - player.pos.x, -maxOffX, maxOffX),
        0,
        player.pos.y + THREE.MathUtils.clamp(cz - player.pos.y, -maxOffZ, maxOffZ)
      );
      camTarget.z = Math.min(camTarget.z + 100, GAME_CONFIG.MAP_HEIGHT - 100);
      if (camMode === 'semi') {
        camTarget.x += semiOffRef.current.x;
        camTarget.z += semiOffRef.current.z;
      }
      const z = zoomSmRef.current;
      camGoal.set(camTarget.x, 680 * z, camTarget.z + 510 * z);

      // Smooth lerp (snap on the very first follow frame)
      if (!camSnappedRef.current) {
        state.camera.position.copy(camGoal);
        camSnappedRef.current = true;
      } else {
        state.camera.position.lerp(camGoal, 0.1);
      }
      state.camera.lookAt(camTarget);

      // Sync controls target so when we unlock, it doesn't jump
      if (controlsRef.current) {
          controlsRef.current.target.copy(camTarget);
      }
    }

    // Edge scrolling (semi: shifts the follow offset; free: pans the view).
    // Canvas-only (never fires over HUD panels) and map-clamped.
    if (controls.edgeScroll && camMode !== 'locked' && mouseRef.current.onCanvas) {
      const m = mouseRef.current;
      const margin = controls.edgeMargin;
      const w = state.size.width;
      const h = state.size.height;
      let ex = 0;
      let ez = 0;
      if (m.x < margin) ex = -1;
      else if (m.x > w - margin) ex = 1;
      if (m.y < margin) ez = -1;
      else if (m.y > h - margin) ez = 1;
      if (ex !== 0 || ez !== 0) {
        const step = controls.edgeSpeed * Math.min(delta, 0.05);
        if (camMode === 'semi') {
          semiOffRef.current.x = THREE.MathUtils.clamp(semiOffRef.current.x + ex * step, -700, 700);
          semiOffRef.current.z = THREE.MathUtils.clamp(semiOffRef.current.z + ez * step, -700, 700);
        } else if (controlsRef.current) {
          controlsRef.current.target.x += ex * step;
          controlsRef.current.target.z += ez * step;
        }
      }
    }

    // Free camera: keep the pan target over the map so the view can't be
    // lost in the void outside the arena.
    if (controlsRef.current && camMode === 'free') {
      controlsRef.current.target.x = THREE.MathUtils.clamp(
        controlsRef.current.target.x, 250, GAME_CONFIG.MAP_WIDTH - 250);
      controlsRef.current.target.z = THREE.MathUtils.clamp(
        controlsRef.current.target.z, 150, GAME_CONFIG.MAP_HEIGHT - 150);
    }

  });

  const handlePointerDown = (e: any) => {
    // e.point is the 3D point on the ground mesh
    if (e.button === 2) { // Right click
        if (pingAim) {
            onCancelPing();
            return;
        }
        if (activeAbilityId) {
            onCancel();
            return;
        }
        if (attackMoveMode) {
            onCancelAttackMove();
            return;
        }
        const me = engine.entities.get(engine.playerID);
        const clickedEnemy = me && Array.from(engine.entities.values())
          .filter((other) => other.team !== me.team && !other.isDead && other.type !== EntityType.TERRAIN)
          .find((other) => Math.hypot(other.pos.x - e.point.x, other.pos.y - e.point.z) <= other.radius + 10);
        // With click-to-move off, right-click only attacks, never moves.
        if (!controls.clickMove && !clickedEnemy) return;
        if (clickedEnemy && me && Math.hypot(clickedEnemy.pos.x - me.pos.x, clickedEnemy.pos.y - me.pos.y)
          <= me.attackRange + clickedEnemy.radius) {
          if (engine.multiplayer) {
            import('./socket').then(({ socket }) => socket.emit('game_input', {
              type: 'ATTACK', data: { targetId: clickedEnemy.id },
            }));
          } else {
            engine.handleInput('ATTACK', { targetId: clickedEnemy.id });
          }
          return;
        }
        if (engine.multiplayer) {
          engine.targetMovePos = { x: e.point.x, y: e.point.z };
          import('./socket').then(({ socket }) => {
            socket.emit('game_input', { type: 'MOVE', data: { x: e.point.x, y: e.point.z, isWorld: true } });
          });
        } else {
          engine.handleInput('MOVE', { x: e.point.x, y: e.point.z, isWorld: true });
        }
    } else if (e.button === 0) { // Left click
        if (pingAim) {
            const native = e.nativeEvent as PointerEvent | undefined;
            onPingAim(
              { x: e.point.x, y: e.point.z },
              { x: native?.clientX ?? window.innerWidth / 2, y: native?.clientY ?? window.innerHeight / 2 }
            );
        } else if (activeAbilityId) {
            onCast(e.point.x, e.point.z);
        } else if (attackMoveMode) {
            onAttackMove(e.point.x, e.point.z);
        } else {
            // Plain left click selects nothing (attack via right-click / A-move)
        }
    }
  };

  const player = engine.entities.get(engine.playerID);

  return (
    <>
      <MapControls
        ref={controlsRef}
        enabled={camMode === 'free'}
        enableRotate={false}
        screenSpacePanning={false}
        minDistance={200}
        maxDistance={1000}
        mouseButtons={{
            LEFT: THREE.MOUSE.PAN, 
            MIDDLE: THREE.MOUSE.DOLLY,
            RIGHT: THREE.MOUSE.ROTATE
        }}
      />

      <hemisphereLight args={['#9db8ff', '#241a30', 0.75]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        key={`shadow-${quality.shadowMapSize}`}
        position={[100, 200, 100]}
        intensity={1.5}
        color="#ffe7c4"
        castShadow={quality.shadowMapSize > 0}
        shadow-mapSize={[quality.shadowMapSize || 1024, quality.shadowMapSize || 1024]}
        shadow-camera-left={-1500}
        shadow-camera-right={1500}
        shadow-camera-top={1500}
        shadow-camera-bottom={-1500}
      />
      <directionalLight position={[-200, 150, -120]} intensity={0.45} color="#6f9bff" />
      <MagicLights engine={engine} />
      
      {/* Background/Skybox */}
      <color attach="background" args={['#0f172a']} />
      <fog attach="fog" args={['#0f172a', 1000, 3000]} />

      {/* Arena: textured ground (keeps click/move handlers) + static dressing */}
      <ArenaGround
        engine={engine}
        onPointerDown={handlePointerDown}
        onPointerMove={(e: any) => {
            engine.mousePos = { x: e.point.x, y: e.point.z };
            mouseWorldPosRef.current.copy(e.point);
        }}
      />
      <ArenaDetails engine={engine} />

      {/* Environment */}
      <Sky sunPosition={[100, 20, 100]} />
      <group position={[GAME_CONFIG.MAP_WIDTH / 2, 800, GAME_CONFIG.MAP_HEIGHT / 2]}>
        <Stars radius={100} depth={50} count={1200} factor={2.2} saturation={0} fade speed={1} />
      </group>
      
      {/* Fog of War */}
      <FogOfWar entities={Array.from(engine.entities.values())} />

      {/* Indicators (D21: honest per-hero geometry from observed SSOT). */}
      {activeAbilityId && player && (
          <>
            {activeAbilityId === 'q' && (
                <LineIndicator origin={player.pos} target={mouseWorldPosRef.current} range={600} />
            )}
            {activeAbilityId === 'w' && (
                <CircleIndicator origin={player.pos} radius={player.radius * 2} color="#60a5fa" />
            )}
            {activeAbilityId === 'e' && player.heroId !== 'hawk' && (
                <LineIndicator origin={player.pos} target={mouseWorldPosRef.current} range={200} width={30} />
            )}
            {activeAbilityId === 'e' && player.heroId === 'hawk' && (
                <LineIndicator
                  origin={player.pos}
                  target={hawkVaultTarget(player.pos, mouseWorldPosRef.current)}
                  range={200}
                  width={30}
                />
            )}
            {(activeAbilityId === 'r' && (player.heroId === 'ignis' || player.heroId === 'hawk')) && (
                <CircleIndicator
                  origin={rTargetPoint(player, mouseWorldPosRef.current)}
                  radius={canonicalAbility(player.heroId, 'r').aoeRadius ?? 300}
                  color="#ef4444"
                />
            )}
            {activeAbilityId === 'r' && player.heroId === 'shadow' && (
                <LineIndicator origin={player.pos} target={mouseWorldPosRef.current} range={400} width={30} />
            )}
          </>
      )}

      {/* Entities */}
      {entityList.map(entity => (
        <EntityMesh key={entity.id} entity={entity} engine={engine} />
      ))}

      {/* Projectiles */}
      {projectileList.map((p) => (
        <ProjectileMesh key={p.id} projectile={p} />
      ))}

      {/* Fallen minions: frozen snapshots playing tip-over (visual only) */}
      {corpses.map((c) => (
        <DeathCorpse key={c.key} snap={c.snap} deathAt={c.deathAt} />
      ))}
      
      <DamageNumbers engine={engine} />
      {/* Pooled FX remount on tier change (fresh pool caps; in-flight
          one-shots ≤1.2s are view-only and safe to drop). */}
      <group key={`fx-${quality.tier}`}>
        <HitSparks engine={engine} />
        <HitRings engine={engine} />
        <LevelUpFX engine={engine} />
        <RespawnFX engine={engine} />
      </group>
      <PingMarkers engine={engine} />
      <WardMarkers engine={engine} />
      <AttackRangeRing engine={engine} visible={attackMoveMode} />
      <CombatFeedbackSync engine={engine} />
    </>
  );
};

export const GameCanvas: React.FC<GameCanvasProps> = ({ engine, activeAbilityId, onCast, onCancel, onLockChange, pingAim, onPingAim, onCancelPing, attackMoveMode, onAttackMove, onCancelAttackMove }) => {
  const [contextLost, setContextLost] = useState(false);
  const recoveryAttempted = useRef(false);
  const quality = useSyncExternalStore(subscribeQuality, getEffectiveProfile);

  const handleContextLost = (event: Event) => {
    event.preventDefault();
    const index = TIER_ORDER.indexOf(quality.tier);
    setWebGLRecoveryCap(TIER_ORDER[Math.max(0, index - 1)]);
    setContextLost(true);
  };

  useEffect(() => {
    if (!contextLost || recoveryAttempted.current) return;
    recoveryAttempted.current = true;
    // Let the browser release the lost context, then recreate the Canvas once
    // at the lower recovery profile. A repeated failure remains user-visible.
    const timer = window.setTimeout(() => setContextLost(false), 750);
    return () => window.clearTimeout(timer);
  }, [contextLost]);

  // Async GPU death (context lost after mount) bypasses detection and error
  // boundaries, so handle it explicitly instead of showing a black canvas.
  if (contextLost) {
    return (
      <WebGLFallbackScreen
        reason="crashed"
        errorMessage="WebGL context was lost (GPU reset or driver issue). Retry creates a fresh context."
        onRetry={() => setContextLost(false)}
      />
    );
  }

  return (
    <div className="w-full h-full bg-slate-950 relative z-0 overflow-hidden">
      <Canvas shadows={quality.shadowMapSize > 0} dpr={[1, quality.pixelRatioCap]} gl={{ antialias: quality.antialias }} onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', handleContextLost);
        // AUTO-mode hardware detection (no-op under manual selection).
        try {
          const caps = collectCaps(gl.getContext(), navigator, window.innerWidth);
          setDetectedTier(detectTier(caps));
        } catch { /* keep default tier */ }
      }}>
      <PerspectiveCamera makeDefault position={[0, 420, 420]} fov={70} />
        <EnvRig />
        <QualityGovernor />
        <GameScene engine={engine} activeAbilityId={activeAbilityId} onCast={onCast} onCancel={onCancel} onLockChange={onLockChange} pingAim={pingAim} onPingAim={onPingAim} onCancelPing={onCancelPing} attackMoveMode={attackMoveMode} onAttackMove={onAttackMove} onCancelAttackMove={onCancelAttackMove} />

        {quality.postprocessing && (
        <EffectComposer>
            <Bloom
                intensity={1.0}
                luminanceThreshold={0.3}
                luminanceSmoothing={0.9}
                blendFunction={BlendFunction.ADD}
            />
            <Noise opacity={0.012} />
        </EffectComposer>
        )}
      </Canvas>
    </div>
  );
};

export default GameCanvas;
