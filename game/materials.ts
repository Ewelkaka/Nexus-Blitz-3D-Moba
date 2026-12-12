// GLB PBR classification (extracted from CharacterRig, logic unchanged).
// Quaternius files ship every part with identical roughness/metalness
// (uniform semi-gloss plastic). This retunes per material name so metal,
// skin, hair, leather and cloth read as different finishes.
// Names verified against the actual files (see glb-mats probe). Per-file
// overrides resolve ambiguous names (valkyrie "Brown" = eyes, melee
// "Black" = hood, ranged "Material.006" = dagger blades).

export interface PbrFinish {
  roughness: number;
  metalness: number;
  envMapIntensity: number;
}

export function glbFinish(name: string, mapped: boolean, url: string): PbrFinish {
  if (mapped) {
    // Textured branch (spark V2 heroes, boss): keep the albedo maps but
    // finish per part — a flat 0.85/0.05 turns plate armour into dull
    // plastic (D7 audit: the file itself ships metalness 1.0 everywhere,
    // equally wrong). Unknown parts keep the old neutral default.
    const n = name.toLowerCase();
    if (/(armour|armor|weapon|sword|blade|shield|metal|gold|steel|iron)/.test(n))
      return { roughness: 0.35, metalness: 0.9, envMapIntensity: 1.4 };
    if (/(head|skin|face|body)/.test(n)) return { roughness: 0.5, metalness: 0, envMapIntensity: 0.9 };
    if (n.includes('hair')) return { roughness: 0.55, metalness: 0, envMapIntensity: 1.0 };
    if (/(cloth|leather|boot|glove|cape|gown|robe)/.test(n))
      return { roughness: 0.9, metalness: 0, envMapIntensity: 0.7 };
    return { roughness: 0.85, metalness: 0.05, envMapIntensity: 0.8 };
  }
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
