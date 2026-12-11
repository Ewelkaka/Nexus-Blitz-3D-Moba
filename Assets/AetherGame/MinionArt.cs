// Stage-B1 minion art: maps MINION entities to shared authored meshes
// (tools/spark/dressing-gen.mjs). Trim material is tinted per-team at
// spawn; identified by material NAME (importers may reorder slots).
using UnityEngine;

namespace AetherGame
{
    public static class MinionArt
    {
        public struct Spec
        {
            public string resource;
            public Color trimColor;
        }

        public static Color TrimColorFor(string team)
        {
            if (team == "BLUE") return new Color(0.23f, 0.51f, 0.96f);
            if (team == "RED") return new Color(0.94f, 0.27f, 0.27f);
            return new Color(0.55f, 0.55f, 0.58f);
        }

        public static bool TrySpec(string minionType, string team, out Spec spec)
        {
            string resource = null;
            if (minionType == "MELEE") resource = "Env/unit-minion-melee";
            else if (minionType == "RANGED") resource = "Env/unit-minion-ranged";
            else if (string.IsNullOrEmpty(minionType)) resource = "Env/unit-minion-melee";
            if (resource == null) {
                spec = default(Spec);
                return false;
            }
            spec = new Spec { resource = resource, trimColor = TrimColorFor(team) };
            return true;
        }

        public static GameObject TrySpawn(string minionType, string team)
        {
            Spec spec;
            if (!TrySpec(minionType, team, out spec)) return null;
            var prefab = Resources.Load<GameObject>(spec.resource);
            if (prefab == null) return null;
            var go = Object.Instantiate(prefab);
            var rend = go.GetComponentInChildren<MeshRenderer>();
            if (rend != null) {
                var mats = rend.materials;
                for (int i = 0; i < mats.Length; i++) {
                    if (mats[i] != null && mats[i].name.StartsWith("trim")) {
                        mats[i].color = spec.trimColor;
                    }
                }
                rend.materials = mats;
            }
            return go;
        }
    }
}
