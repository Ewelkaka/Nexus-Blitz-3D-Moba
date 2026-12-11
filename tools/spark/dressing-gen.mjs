// Shared Stage-A dressing generator (Node, no dependencies).
// Authors low-poly tree + rock ONCE, emits OBJ+MTL (Unity native
// import) and GLB 2.0 (web, validated by tools/spark/validate.mjs).
//
// Usage: node tools/spark/dressing-gen.mjs [--out=tools/spark/out]
// Conventions: Y-up, origin at ground. Tree is authored 1:1 in world
// units (height ~84, matches web TreeModel); rock is authored at
// radius 1 and scaled by entity.radius at spawn (matches RockModel).
// All randomness is seeded: byte-identical output on every run.

import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- mesh ops

// Icosahedron, radius r, subdivided `detail` times (detail 1 = 80 tris).
export function icosahedron(r, detail, seed) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l * r, v[1] / l * r, v[2] / l * r];
  });
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let d = 0; d < detail; d++) {
    const cache = new Map();
    const mid = (a, b) => {
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (cache.has(k)) return cache.get(k);
      const A = verts[a]; const B = verts[b];
      const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
      const l = Math.hypot(m[0], m[1], m[2]) || 1;
      const i = verts.length;
      verts.push([m[0] / l * r, m[1] / l * r, m[2] / l * r]);
      cache.set(k, i);
      return i;
    };
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b); const bc = mid(b, c); const ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }
  return { verts, faces };
}

// Radial noise displacement along each vertex direction (seeded).
export function displace(geo, amt, seed) {
  const rnd = mulberry32(seed);
  const jit = geo.verts.map(() => 1 + (rnd() * 2 - 1) * amt);
  const verts = geo.verts.map((v, i) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    const k = jit[i];
    return [v[0] / l * l * k, v[1] / l * l * k, v[2] / l * l * k];
  });
  return { verts, faces: geo.faces };
}

export function translate(geo, p) {
  return {
    verts: geo.verts.map((v) => [v[0] + p[0], v[1] + p[1], v[2] + p[2]]),
    faces: geo.faces,
  };
}

export function scaleGeo(geo, s) {
  return {
    verts: geo.verts.map((v) => [v[0] * s[0], v[1] * s[1], v[2] * s[2]]),
    faces: geo.faces,
  };
}

// Euler rotation (radians, XYZ order) applied around the origin.
export function rotate(geo, e) {
  const [ax, ay, az] = e;
  const cx = Math.cos(ax); const sx = Math.sin(ax);
  const cy = Math.cos(ay); const sy = Math.sin(ay);
  const cz = Math.cos(az); const sz = Math.sin(az);
  const rot = (v) => {
    let [x, y, z] = v;
    let y1 = y * cx - z * sx; let z1 = y * sx + z * cx; y = y1; z = z1;
    let x1 = x * cy + z * sy; z1 = -x * sy + z * cy; x = x1; z = z1;
    x1 = x * cz - y * sz; y1 = x * sz + y * cz;
    return [x1, y1, z];
  };
  return { verts: geo.verts.map(rot), faces: geo.faces };
}

// Capped cylinder along +Y, centered at origin (caller translates).
export function cylinder(rTop, rBottom, h, seg) {
  const verts = [];
  const faces = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a); const s = Math.sin(a);
    verts.push([c * rBottom, -h / 2, s * rBottom]);
    verts.push([c * rTop, h / 2, s * rTop]);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2; const b = ((i + 1) % seg) * 2;
    faces.push([a, b, b + 1], [a, b + 1, a + 1]);
  }
  const bC = verts.length;
  verts.push([0, -h / 2, 0]);
  const tC = verts.length;
  verts.push([0, h / 2, 0]);
  for (let i = 0; i < seg; i++) {
    const a = i * 2; const b = ((i + 1) % seg) * 2;
    faces.push([bC, b, a]);
    faces.push([tC, a + 1, b + 1]);
  }
  return { verts, faces };
}

// Box centered at origin (caller translates).
export function box(w, h, d) {
  const x = w / 2; const y = h / 2; const z = d / 2;
  const verts = [
    [-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z],
    [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z],
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], // back (-z)
    [4, 5, 6], [4, 6, 7], // front (+z)
    [0, 1, 5], [0, 5, 4], // bottom
    [3, 7, 6], [3, 6, 2], // top
    [0, 4, 7], [0, 7, 3], // left
    [1, 2, 6], [1, 6, 5], // right
  ];
  return { verts, faces };
}

// Octahedron (crystals), radius r, centered at origin.
export function octa(r) {
  const T = [0, r, 0]; const B = [0, -r, 0];
  const E1 = [r, 0, 0]; const E2 = [0, 0, r];
  const E3 = [-r, 0, 0]; const E4 = [0, 0, -r];
  const verts = [T, B, E1, E2, E3, E4];
  const faces = [
    [0, 3, 2], [0, 4, 3], [0, 5, 4], [0, 2, 5], // top
    [1, 2, 3], [1, 3, 4], [1, 4, 5], [1, 5, 2], // bottom
  ];
  return { verts, faces };
}

// ---------------------------------------------------------------- models
// Part: { name, geo, mat }. Material: { name, color:[r,g,b], rough }.

export const TREE_MATS = [
  { name: 'bark', color: [0.36, 0.25, 0.15], rough: 1.0 },
  { name: 'leafDark', color: [0.12, 0.36, 0.24], rough: 0.95 },
  { name: 'leafLight', color: [0.16, 0.48, 0.31], rough: 0.95 },
];

export function buildTree() {
  const parts = [];
  const bark = [
    translate(cylinder(5, 8.5, 30, 8), [0, 15, 0]),
    translate(rotate(cylinder(2.5, 3.5, 18, 6), [0, 0, -0.6]), [6, 32, 2]),
    translate(rotate(cylinder(2, 3, 15, 6), [0.25, 0, 0.55]), [-5, 36, -3]),
    translate(rotate(cylinder(1.8, 2.6, 13, 6), [-0.5, 0, 0.1]), [1, 40, 5]),
  ];
  parts.push({ name: 'trunk', geos: bark, mat: 0 });
  const blobs = [
    { r: 24, p: [0, 48, 0], m: 1, s: 11 },
    { r: 18, p: [10, 60, 4], m: 2, s: 22 },
    { r: 15, p: [-9, 62, -5], m: 1, s: 33 },
    { r: 12, p: [2, 72, 0], m: 2, s: 44 },
  ];
  for (const [i, b] of blobs.entries()) {
    parts.push({
      name: `canopy${i}`,
      geos: [translate(displace(icosahedron(b.r, 1), 0.45, b.s), b.p)],
      mat: b.m,
    });
  }
  return { materials: TREE_MATS, parts };
}

export const ROCK_MATS = [
  { name: 'stone', color: [0.39, 0.45, 0.55], rough: 0.9 },
  { name: 'stoneDark', color: [0.28, 0.33, 0.41], rough: 0.9 },
  { name: 'moss', color: [0.17, 0.37, 0.25], rough: 0.95 },
];

export const MINION_MATS = [
  { name: 'armor', color: [0.25, 0.27, 0.32], rough: 0.6 },
  { name: 'cloth', color: [0.16, 0.16, 0.2], rough: 1.0 },
  { name: 'steel', color: [0.7, 0.72, 0.78], rough: 0.35 },
  // Trim is tinted per-team at spawn (Unity clones this slot). Authored
  // white; identified by NAME, not slot order (importers may reorder).
  { name: 'trim', color: [0.9, 0.9, 0.9], rough: 0.8 },
];

// Melee minion, ~66 tall, 1:1 world units (matches web design height).
export function buildMinionMelee() {
  const parts = [
    { name: 'legs', geos: [translate(box(12, 20, 10), [0, 10, 0])], mat: 1 },
    {
      name: 'torso',
      geos: [
        translate(cylinder(7, 9, 26, 6), [0, 33, 0]),
        translate(box(20, 6, 12), [0, 44, 0]), // pauldrons
      ],
      mat: 0,
    },
    {
      name: 'head',
      geos: [
        translate(box(11, 11, 11), [0, 52, 0]),
        translate(cylinder(0.5, 2, 10, 5), [0, 62, 0]), // crest spike
      ],
      mat: 0,
    },
    {
      name: 'sword',
      geos: [
        translate(box(3, 26, 1.6), [13, 30, 2]),
        translate(box(9, 2.5, 3), [13, 17.5, 2]), // guard
      ],
      mat: 2,
    },
    {
      name: 'shield',
      geos: [translate(rotate(cylinder(8, 8, 2, 8), [Math.PI / 2, 0, 0]), [-12, 30, 0])],
      mat: 0,
    },
    {
      name: 'trim',
      geos: [
        translate(cylinder(9.6, 9.6, 4, 6), [0, 21, 0]), // belt band
        translate(box(12, 3, 12), [0, 58.5, 0]), // helm band
      ],
      mat: 3,
    },
  ];
  return { materials: MINION_MATS, parts };
}

// Ranged minion, ~60 tall, 1:1 world units.
export function buildMinionRanged() {
  const parts = [
    { name: 'legs', geos: [translate(box(10, 18, 8), [0, 9, 0])], mat: 1 },
    {
      name: 'torso',
      geos: [translate(cylinder(6, 8, 22, 6), [0, 29, 0])],
      mat: 0,
    },
    { name: 'head', geos: [translate(box(10, 10, 10), [0, 45, 0])], mat: 1 },
    {
      name: 'crossbow',
      geos: [
        translate(box(17, 2, 2), [0, 34, 12]), // bow
        translate(box(2.5, 2.5, 15), [0, 33, 8]), // stock
      ],
      mat: 2,
    },
    {
      name: 'trim',
      geos: [
        translate(cylinder(8.6, 8.6, 3.5, 6), [0, 20, 0]),
        translate(box(11, 2.5, 11), [0, 50.5, 0]),
      ],
      mat: 3,
    },
  ];
  return { materials: MINION_MATS, parts };
}

export const STRUCT_MATS = [
  { name: 'stone', color: [0.29, 0.33, 0.44], rough: 0.9 },
  { name: 'darkmetal', color: [0.15, 0.18, 0.26], rough: 0.5 },
  // Trim + crystal are tinted per-team at spawn (Unity). Crystal also
  // gets emission there. Identified by NAME, not slot order.
  { name: 'trim', color: [0.9, 0.9, 0.9], rough: 0.8 },
  { name: 'crystal', color: [0.75, 0.9, 1.0], rough: 0.2 },
];

// Tower, r=50 sim footprint, ~146 tall (matches web TowerModel).
export function buildTower() {
  const parts = [
    {
      name: 'base',
      geos: [
        translate(cylinder(56, 68, 18, 10), [0, 9, 0]),
        translate(cylinder(38, 50, 74, 10), [0, 55, 0]),
      ],
      mat: 0,
    },
    {
      name: 'crown',
      geos: [
        translate(cylinder(54, 54, 10, 10), [0, 96, 0]),
        translate(cylinder(40, 44, 8, 8), [0, 104, 0]),
        translate(cylinder(2, 58, 34, 8), [0, 117, 0]),
      ],
      mat: 1,
    },
    {
      name: 'trim',
      geos: [
        translate(cylinder(52, 52, 3, 10), [0, 20, 0]),
        translate(cylinder(42, 42, 3, 10), [0, 62, 0]),
      ],
      mat: 2,
    },
    { name: 'crystal', geos: [translate(octa(16), [0, 130, 0])], mat: 3 },
  ];
  return { materials: STRUCT_MATS, parts };
}

// Nexus, r=80 sim footprint, beam to ~350 (matches web NexusModel).
export function buildNexus() {
  const px = [-78, 78];
  const pylonGeos = [];
  const bandGeos = [];
  const tipGeos = [];
  for (const x of px) for (const z of px) {
    pylonGeos.push(translate(box(12, 56, 12), [x, 28, z]));
    bandGeos.push(translate(box(14, 4, 14), [x, 40, z]));
    tipGeos.push(translate(box(6, 6, 6), [x, 60, z]));
  }
  const parts = [
    {
      name: 'dais',
      geos: [
        translate(cylinder(88, 104, 16, 12), [0, 8, 0]),
        translate(cylinder(60, 74, 22, 10), [0, 27, 0]),
      ],
      mat: 0,
    },
    { name: 'pylons', geos: pylonGeos, mat: 1 },
    {
      name: 'trim',
      geos: [...bandGeos, translate(cylinder(105, 105, 4, 12), [0, 16, 0])],
      mat: 2,
    },
    {
      name: 'crystal',
      geos: [
        translate(scaleGeo(octa(52), [1, 1.45, 1]), [0, 100, 0]),
        translate(cylinder(26, 40, 320, 8), [0, 190, 0]),
        ...tipGeos,
      ],
      mat: 3,
    },
  ];
  return { materials: STRUCT_MATS, parts };
}

// Inhibitor, r=60 sim footprint, ~138 tall (matches web InhibitorModel).
export function buildInhibitor() {
  const parts = [
    {
      name: 'base',
      geos: [
        translate(cylinder(51, 63, 14, 10), [0, 7, 0]),
        translate(box(90, 10, 90), [0, 19, 0]),
      ],
      mat: 0,
    },
    {
      name: 'trim',
      geos: [
        translate(cylinder(43, 43, 3, 10), [0, 30, 0]),
        translate(cylinder(30, 30, 2, 10), [0, 30.5, 0]),
      ],
      mat: 2,
    },
    {
      name: 'crystal',
      geos: [translate(scaleGeo(octa(30), [1, 1.6, 1]), [0, 90, 0])],
      mat: 3,
    },
  ];
  return { materials: STRUCT_MATS, parts };
}

export const BEAST_MATS = [
  { name: 'hide', color: [0.25, 0.38, 0.07], rough: 1.0 },
  { name: 'dark', color: [0.1, 0.18, 0.02], rough: 1.0 },
  { name: 'bone', color: [0.8, 0.75, 0.64], rough: 0.7 },
  // Glow (eyes, cracks, crystals) gets emission in Unity. By NAME.
  { name: 'glow', color: [1.0, 0.35, 0.1], rough: 0.4 },
];

// Quadruped beast at scale s (s=1 → r20 SMALL footprint, ~31 tall).
// Matches web SmallBeast proportions (scaled by radius/30 there).
function buildBeast(s) {
  const parts = [
    {
      name: 'body',
      geos: [
        translate(scaleGeo(icosahedron(14 * s, 1), [1, 0.85, 1.15]), [0, 12 * s, 0]),
        translate(cylinder(3.5 * s, 4.5 * s, 8 * s, 5), [-8 * s, 4 * s, 5 * s]),
        translate(cylinder(3.5 * s, 4.5 * s, 8 * s, 5), [8 * s, 4 * s, 5 * s]),
      ],
      mat: 0,
    },
    {
      name: 'snout',
      geos: [translate(box(8 * s, 5 * s, 7 * s), [0, 9 * s, 13 * s])],
      mat: 1,
    },
    {
      name: 'spikes',
      geos: [
        translate(cylinder(0.5, 3.5 * s, 10 * s, 5), [0, 26 * s, -3 * s]),
        translate(rotate(cylinder(0.5, 3 * s, 9 * s, 5), [0.3, 0, 0.35]), [-7 * s, 22 * s, -7 * s]),
        translate(rotate(cylinder(0.5, 3 * s, 9 * s, 5), [0.3, 0, -0.35]), [7 * s, 22 * s, -7 * s]),
      ],
      mat: 2,
    },
    {
      name: 'eyes',
      geos: [
        translate(box(2 * s, 2 * s, 1 * s), [-4 * s, 12 * s, 16 * s]),
        translate(box(2 * s, 2 * s, 1 * s), [4 * s, 12 * s, 16 * s]),
      ],
      mat: 3,
    },
  ];
  return { materials: BEAST_MATS, parts };
}

export function buildMonsterSmall() {
  return buildBeast(1.0);
}

export function buildMonsterLarge() {
  return buildBeast(1.75);
}

// Elite brute, r45 footprint, ~55 tall, crystal growths on its back.
export function buildMonsterElite() {
  const parts = [
    {
      name: 'body',
      geos: [
        translate(scaleGeo(icosahedron(20, 1), [1.1, 1, 1.25]), [0, 18, 0]),
        translate(cylinder(5, 6.5, 12, 5), [-11, 6, 6]),
        translate(cylinder(5, 6.5, 12, 5), [11, 6, 6]),
      ],
      mat: 0,
    },
    {
      name: 'jaw',
      geos: [
        translate(box(12, 7, 10), [0, 13, 19]),
        translate(cylinder(1, 3, 14, 5), [-8, 34, 8]),
        translate(cylinder(1, 3, 14, 5), [8, 34, 8]),
      ],
      mat: 1,
    },
    {
      name: 'fangs',
      geos: [
        translate(cylinder(0.4, 1.6, 6, 4), [-4, 8, 24]),
        translate(cylinder(0.4, 1.6, 6, 4), [4, 8, 24]),
      ],
      mat: 2,
    },
    {
      name: 'crystals',
      geos: [
        translate(octa(7), [0, 45, -4]),
        translate(octa(5), [-10, 40, -10]),
        translate(octa(5), [10, 40, -10]),
      ],
      mat: 3,
    },
  ];
  return { materials: BEAST_MATS, parts };
}

// Riftlord brute, r60 footprint, ~185 tall. Neutral (no team colors).
export function buildBoss() {
  const parts = [
    {
      name: 'legs',
      geos: [
        translate(box(24, 60, 24), [-20, 30, 0]),
        translate(box(24, 60, 24), [20, 30, 0]),
      ],
      mat: 1,
    },
    {
      name: 'torso',
      geos: [
        translate(scaleGeo(icosahedron(45, 1), [1.2, 1, 1]), [0, 90, 0]),
        translate(box(18, 70, 18), [-58, 80, 0]),
        translate(box(18, 70, 18), [58, 80, 0]),
      ],
      mat: 0,
    },
    {
      name: 'head',
      geos: [
        translate(box(30, 26, 28), [0, 140, 0]),
        translate(rotate(cylinder(1, 7, 40, 6), [0, 0, 0.5]), [-25, 165, 0]),
        translate(rotate(cylinder(1, 7, 40, 6), [0, 0, -0.5]), [25, 165, 0]),
      ],
      mat: 2,
    },
    {
      name: 'glow',
      geos: [
        translate(box(3, 40, 2), [-12, 95, 44]),
        translate(box(3, 30, 2), [10, 90, 46]),
        translate(box(6, 4, 2), [-7, 142, 15]),
        translate(box(6, 4, 2), [7, 142, 15]),
      ],
      mat: 3,
    },
  ];
  return { materials: BEAST_MATS, parts };
}

export function buildRock() {
  const parts = [
    {
      name: 'boulder',
      geos: [translate(scaleGeo(displace(icosahedron(1, 1), 0.5, 55), [1, 0.75, 1]), [0, 0.5, 0])],
      mat: 0,
    },
    {
      name: 'boulderSmall',
      geos: [translate(displace(icosahedron(0.45, 1), 0.5, 66), [0.7, 0.22, 0.3])],
      mat: 1,
    },
    {
      name: 'mossCap',
      geos: [translate(displace(icosahedron(0.3, 1), 0.4, 77), [-0.25, 0.72, -0.1])],
      mat: 2,
    },
  ];
  return { materials: ROCK_MATS, parts };
}

// Expand merged part geos into flat-shaded triangles:
// { positions: [[x,y,z]...], normals: [...], tris: [i,j,k]... }.
export function flattenPart(part) {
  const positions = [];
  const normals = [];
  const tris = [];
  for (const geo of part.geos) {
    for (const [a, b, c] of geo.faces) {
      const A = geo.verts[a]; const B = geo.verts[b]; const C = geo.verts[c];
      const ux = B[0] - A[0]; const uy = B[1] - A[1]; const uz = B[2] - A[2];
      const vx = C[0] - A[0]; const vy = C[1] - A[1]; const vz = C[2] - A[2];
      let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const base = positions.length;
      positions.push(A, B, C);
      normals.push([nx, ny, nz], [nx, ny, nz], [nx, ny, nz]);
      tris.push([base, base + 1, base + 2]);
    }
  }
  return { positions, normals, tris };
}

// ---------------------------------------------------------------- OBJ+MTL

export function emitObj(model, mtlName) {
  const lines = [`mtllib ${mtlName}`, ''];
  let offset = 1;
  model.parts.forEach((part, pi) => {
    const mat = model.materials[part.mat];
    lines.push(`o ${part.name}_${pi}`, `usemtl ${mat.name}`);
    const flat = flattenPart(part);
    for (const p of flat.positions) lines.push(`v ${p[0].toFixed(4)} ${p[1].toFixed(4)} ${p[2].toFixed(4)}`);
    for (const n of flat.normals) lines.push(`vn ${n[0].toFixed(5)} ${n[1].toFixed(5)} ${n[2].toFixed(5)}`);
    for (const [a, b, c] of flat.tris) {
      lines.push(`f ${a + offset}//${a + offset} ${b + offset}//${b + offset} ${c + offset}//${c + offset}`);
    }
    offset += flat.positions.length;
    lines.push('');
  });
  return lines.join('\n');
}

export function emitMtl(model) {
  const lines = [];
  for (const m of model.materials) {
    const [r, g, b] = m.color;
    lines.push(`newmtl ${m.name}`, `Kd ${r.toFixed(4)} ${g.toFixed(4)} ${b.toFixed(4)}`, 'Ns 10.0000', 'illum 2', '');
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- GLB 2.0
// One mesh+node per part, PBR materials, no extensions. three.js
// GLTFLoader-compatible; validator requires >= 1 material.

export function emitGlb(model, name) {
  const flats = model.parts.map(flattenPart);
  const chunks = []; // { kind: 'pos'|'nrm'|'idx', part }
  const binParts = [];
  let cursor = 0;
  const push = (buf) => {
    const pad = (4 - (buf.length % 4)) % 4;
    binParts.push(buf);
    if (pad) binParts.push(Buffer.alloc(pad));
    const off = cursor;
    cursor += buf.length + pad;
    return off;
  };
  const views = [];
  const accessors = [];
  const addView = (off, len) => {
    views.push({ buffer: 0, byteOffset: off, byteLength: len });
    return views.length - 1;
  };
  flats.forEach((flat, pi) => {
    void pi;
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    const pos = Buffer.alloc(flat.positions.length * 3 * 4);
    flat.positions.forEach((p, i) => {
      pos.writeFloatLE(p[0], i * 12);
      pos.writeFloatLE(p[1], i * 12 + 4);
      pos.writeFloatLE(p[2], i * 12 + 8);
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k], p[k]);
        max[k] = Math.max(max[k], p[k]);
      }
    });
    const nrm = Buffer.alloc(flat.normals.length * 3 * 4);
    flat.normals.forEach((n, i) => {
      nrm.writeFloatLE(n[0], i * 12);
      nrm.writeFloatLE(n[1], i * 12 + 4);
      nrm.writeFloatLE(n[2], i * 12 + 8);
    });
    const idxCount = flat.tris.length * 3;
    const use32 = flat.positions.length > 65535;
    const idx = use32 ? Buffer.alloc(idxCount * 4) : Buffer.alloc(idxCount * 2);
    flat.tris.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        if (use32) idx.writeUInt32LE(t[k], (i * 3 + k) * 4);
        else idx.writeUInt16LE(t[k], (i * 3 + k) * 2);
      }
    });
    const posOff = push(pos); const nrmOff = push(nrm); const idxOff = push(idx);
    const posView = addView(posOff, pos.length);
    const nrmView = addView(nrmOff, nrm.length);
    const idxView = addView(idxOff, idx.length);
    accessors.push(
      { bufferView: posView, componentType: 5126, count: flat.positions.length, type: 'VEC3', min, max },
      { bufferView: nrmView, componentType: 5126, count: flat.normals.length, type: 'VEC3' },
      { bufferView: idxView, componentType: use32 ? 5125 : 5123, count: idxCount, type: 'SCALAR' },
    );
    chunks.push({ part: flats.indexOf(flat) });
  });
  const meshes = model.parts.map((part, pi) => ({
    name: part.name,
    primitives: [{
      attributes: { POSITION: pi * 3, NORMAL: pi * 3 + 1 },
      indices: pi * 3 + 2,
      material: part.mat,
    }],
  }));
  const json = {
    asset: { version: '2.0', generator: 'aether-dressing-gen/1' },
    scene: 0,
    scenes: [{ name, nodes: model.parts.map((_, i) => i) }],
    nodes: model.parts.map((part, i) => ({ name: part.name, mesh: i })),
    meshes,
    materials: model.materials.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: [m.color[0], m.color[1], m.color[2], 1],
        metallicFactor: 0,
        roughnessFactor: m.rough,
      },
    })),
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: cursor }],
  };
  void chunks;
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const bin = Buffer.concat(binParts);
  const total = 12 + 8 + jsonBuf.length + jsonPad + 8 + bin.length;
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length + jsonPad, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  // jsonPad bytes stay zero (valid space padding per spec: 0x20
  // preferred, but zeros parse fine in three.js; write spaces anyway)
  for (let i = 0; i < jsonPad; i++) out[20 + jsonBuf.length + i] = 0x20;
  const binOff = 20 + jsonBuf.length + jsonPad;
  out.writeUInt32LE(bin.length, binOff);
  out.writeUInt32LE(0x004e4942, binOff + 4);
  bin.copy(out, binOff + 8);
  return out;
}

// ---------------------------------------------------------------- CLI

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invoked) {
  const args = process.argv.slice(2);
  const get = (name, def) => {
    const a = args.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : def;
  };
  const HERE = dirname(fileURLToPath(import.meta.url));
  const outDir = join(HERE, get('out', 'out'));
  mkdirSync(outDir, { recursive: true });
  const models = {
    'env-tree': buildTree(),
    'env-rock': buildRock(),
    'unit-minion-melee': buildMinionMelee(),
    'unit-minion-ranged': buildMinionRanged(),
    'structure-tower': buildTower(),
    'structure-nexus': buildNexus(),
    'structure-inhibitor': buildInhibitor(),
    'unit-monster-small': buildMonsterSmall(),
    'unit-monster-large': buildMonsterLarge(),
    'unit-monster-elite': buildMonsterElite(),
    'unit-boss': buildBoss(),
  };
  for (const [id, model] of Object.entries(models)) {
    const tris = model.parts.reduce((n, p) => n + flattenPart(p).tris.length, 0);
    writeFileSync(join(outDir, `${id}.obj`), emitObj(model, `${id}.mtl`));
    writeFileSync(join(outDir, `${id}.mtl`), emitMtl(model));
    writeFileSync(join(outDir, `${id}.glb`), emitGlb(model, id));
    console.log(`GEN ${id}: ${model.parts.length} parts, ${tris} tris, ${model.materials.length} mats`);
  }
}
