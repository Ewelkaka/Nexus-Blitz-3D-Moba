// Stage-B3 monster art: maps MONSTER/BOSS entities to shared authored
// meshes (tools/spark/dressing-gen.mjs, 1:1 world units). The sim sends
// no size-type field, so MONSTER variants resolve by radius (SMALL 20 /
// LARGE 35 / ELITE 45); BOSS resolves by type. Neutral palette; glow
// slot gets emission. Slots identified by material NAME.
using UnityEngine;

namespace AetherGame
{
    public static class MonsterArt
    {
        public static bool TrySpec(string entityType, float radius, out string resource)
        {
            if (entityType == "BOSS") {
                resource = "Env/unit-boss";
                return true;
            }
            if (entityType == "MONSTER") {
                if (radius <= 27f) resource = "Env/unit-monster-small";
                else if (radius <= 40f) resource = "Env/unit-monster-large";
                else resource = "Env/unit-monster-elite";
                return true;
            }
            resource = null;
            return false;
        }

        public static GameObject TrySpawn(string entityType, float radius)
        {
            string resource;
            if (!TrySpec(entityType, radius, out resource)) return null;
            var prefab = Resources.Load<GameObject>(resource);
            if (prefab == null) return null;
            var go = Object.Instantiate(prefab);
            var rend = go.GetComponentInChildren<MeshRenderer>();
            if (rend != null) {
                var mats = rend.materials;
                for (int i = 0; i < mats.Length; i++) {
                    if (mats[i] != null && mats[i].name.StartsWith("glow")) {
                        mats[i].SetColor("_EmissionColor", mats[i].color);
                        mats[i].EnableKeyword("_EMISSION");
                    }
                }
                rend.materials = mats;
            }
            return go;
        }
    }
}
