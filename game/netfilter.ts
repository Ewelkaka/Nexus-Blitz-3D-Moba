import { Entity, EntityType, Ward, Projectile } from './types';

// Interest management for snapshots (Phase 1): each socket receives the
// entities its champion could plausibly see, plus global structures.
// Rules:
// - Always visible: the viewer's own entity, dead entities (kill
//   confirmation), structures (tower/nexus/inhibitor), terrain.
// - Units (champions/minions/monsters/boss/camps): within viewer range.
// - Wards: own team only (enemy wards were previously leaked).
// - Projectiles: midpoint within range.
// Viewer range = max(visionRange, 800) + 250 margin, min 1000.
// Clients already add/remove entities absent from snapshots (App.tsx),
// so filtering is backward compatible with the web client.

const STRUCTURES = new Set([
  EntityType.TOWER,
  EntityType.NEXUS,
  EntityType.INHIBITOR,
  EntityType.TERRAIN,
]);

export function viewerRange(viewer: Entity | undefined): number {
  const base = viewer && typeof viewer.visionRange === 'number' ? viewer.visionRange : 800;
  return Math.max(Math.max(base, 800) + 250, 1000);
}

function within(ax: number, ay: number, bx: number, by: number, r: number): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy <= r * r;
}

export function entityVisibleTo(e: Entity, viewer: Entity | undefined): boolean {
  if (!viewer) return true;
  if (e.id === viewer.id) return true;
  if (e.isDead) return true;
  if (STRUCTURES.has(e.type)) return true;
  if (!e.pos || !viewer.pos) return true;
  return within(e.pos.x, e.pos.y, viewer.pos.x, viewer.pos.y, viewerRange(viewer));
}

export interface FilteredSnapshot {
  entities: Entity[];
  projectiles: Projectile[];
  wards: Ward[];
}

export function filterSnapshotFor(
  entities: Entity[],
  projectiles: Projectile[],
  wards: Ward[],
  viewer: Entity | undefined,
): FilteredSnapshot {
  if (!viewer) return { entities, projectiles, wards };
  const r = viewerRange(viewer);
  return {
    entities: entities.filter((e) => entityVisibleTo(e, viewer)),
    projectiles: projectiles.filter((p) => !p.pos || !viewer.pos || within(p.pos.x, p.pos.y, viewer.pos.x, viewer.pos.y, r)),
    wards: wards.filter((w) => w.team === viewer.team),
  };
}
