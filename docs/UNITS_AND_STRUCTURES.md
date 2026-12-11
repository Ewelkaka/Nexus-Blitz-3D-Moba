# Units & Structures (production spec)

Target replacements for primitives (Unity) and procedural stand-ins
(web). One shared art set, two import paths.

| Unit | Tris target | LODs | Anims | Notes |
|---|---|---|---|---|
| Melee minion | ≤2k | 2 | Idle/Walk/Attack/Death | Capsule-collider stays |
| Ranged minion | ≤2k | 2 | + Cast | Projectile socket |
| Siege minion | ≤4k | 2 | Walk/Attack/Death | Larger footprint |
| Tower | ≤8k | 2 | Destroy (collapse) | Team tint mask |
| Nexus | ≤12k | 1 | Idle glow/Destroy | Crystal + base |
| Inhibitor | ≤6k | 1 | Destroy/Rebuild | Per-lane |
| Boss | ≤10k | 2 | Idle/Attack/Death + tells | Boss pit scale |
| Jungle monster (small) | ≤1.5k | 1 | Idle/Attack/Death | Camp-resident |
| Jungle monster (large) | ≤3k | 2 | Idle/Attack/Death | Leash behavior |

Requirements per model: PBR (albedo/normal/rough), team-tintable
materials, explicit LOD group (Unity) / distance swap already supported
by wjazd rules (web), collider specs documented, license receipt filed.

Order: minions (most numerous on screen) → towers → nexus/inhibitor →
boss → jungle monsters.
