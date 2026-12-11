// Stage-B2 structure art: maps TOWER/NEXUS/INHIBITOR entities to shared
// authored meshes (tools/spark/dressing-gen.mjs, 1:1 world units).
// Trim is tinted per-team; crystal gets team color + emission.
// Slots identified by material NAME (importers may reorder).
using UnityEngine;

namespace AetherGame
{
    public static class StructureArt
    {
        public struct Spec
        {
            public string resource;
            public Color trimColor;
            public Color crystalColor;
        }

        public static Color TrimColorFor(string team)
        {
            if (team == "BLUE") return new Color(0.23f, 0.51f, 0.96f);
            if (team == "RED") return new Color(0.94f, 0.27f, 0.27f);
            return new Color(0.55f, 0.55f, 0.58f);
        }

        public static Color CrystalColorFor(string team)
        {
            if (team == "BLUE") return new Color(0.45f, 0.7f, 1f);
            if (team == "RED") return new Color(1f, 0.45f, 0.4f);
            return new Color(0.7f, 0.75f, 0.8f);
        }

        public static bool TrySpec(string entityType, string team, out Spec spec)
        {
            string resource = null;
            if (entityType == "TOWER") resource = "Env/structure-tower";
            else if (entityType == "NEXUS") resource = "Env/structure-nexus";
            else if (entityType == "INHIBITOR") resource = "Env/structure-inhibitor";
            if (resource == null) {
                spec = default(Spec);
                return false;
            }
            spec = new Spec {
                resource = resource,
                trimColor = TrimColorFor(team),
                crystalColor = CrystalColorFor(team),
            };
            return true;
        }

        public static GameObject TrySpawn(string entityType, string team)
        {
            Spec spec;
            if (!TrySpec(entityType, team, out spec)) return null;
            var prefab = Resources.Load<GameObject>(spec.resource);
            if (prefab == null) return null;
            var go = Object.Instantiate(prefab);
            var rend = go.GetComponentInChildren<MeshRenderer>();
            if (rend != null) {
                var mats = rend.materials;
                for (int i = 0; i < mats.Length; i++) {
                    if (mats[i] == null) continue;
                    if (mats[i].name.StartsWith("trim")) {
                        mats[i].color = spec.trimColor;
                    } else if (mats[i].name.StartsWith("crystal")) {
                        mats[i].color = spec.crystalColor;
                        mats[i].SetColor("_EmissionColor", spec.crystalColor);
                        mats[i].EnableKeyword("_EMISSION");
                    }
                }
                rend.materials = mats;
            }
            return go;
        }
    }
}
