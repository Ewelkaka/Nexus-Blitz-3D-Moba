// Stage-A terrain art: maps TERRAIN entities to shared authored meshes
// (tools/spark/dressing-gen.mjs). Pure mapping (testable); loading and
// instantiation stay in EntityViews with a cube fallback.
using UnityEngine;

namespace AetherGame
{
    public static class TerrainArt
    {
        public struct Spec
        {
            public string resource;
            public float scale;
            public float y;
        }

        // terrainType: "TREE" | "ROCK" (server sends full entities).
        // Tree is authored 1:1 in world units; rock is authored at
        // radius 1 and scaled by entity.radius (matches web models).
        public static bool TrySpec(string terrainType, float radius, out Spec spec)
        {
            if (terrainType == "TREE") {
                spec = new Spec { resource = "Env/env-tree", scale = 1f, y = 0f };
                return true;
            }
            if (terrainType == "ROCK") {
                spec = new Spec {
                    resource = "Env/env-rock",
                    scale = radius > 0f ? radius : 40f,
                    y = 0f,
                };
                return true;
            }
            spec = default(Spec);
            return false;
        }

        public static GameObject TrySpawn(string terrainType, float radius)
        {
            Spec spec;
            if (!TrySpec(terrainType, radius, out spec)) return null;
            var prefab = Resources.Load<GameObject>(spec.resource);
            if (prefab == null) return null;
            var go = Object.Instantiate(prefab);
            go.transform.localScale = new Vector3(spec.scale, spec.scale, spec.scale);
            return go;
        }
    }
}
