// Slice arena dressing (code-only): dark ground plane sized to the map
// (3000x2000) plus a center line. Real art comes with the art pass.
using UnityEngine;

namespace AetherGame
{
    public class SliceArena : MonoBehaviour
    {
        private void Awake()
        {
            // Stage-A: custom ground quad with explicit UVs (world-mapped,
            // uv=(x/3000, y/2000)) textured by the lane-data bake
            // (tools/spark/ground-bake.mjs). Flat-color fallback included.
            var ground = new GameObject("Ground");
            ground.transform.SetParent(transform, false);
            var mesh = new Mesh();
            mesh.vertices = new Vector3[] {
                new Vector3(0f, 0f, 0f),
                new Vector3(3000f, 0f, 0f),
                new Vector3(0f, 0f, 2000f),
                new Vector3(3000f, 0f, 2000f),
            };
            mesh.uv = new Vector2[] {
                new Vector2(0f, 0f),
                new Vector2(1f, 0f),
                new Vector2(0f, 1f),
                new Vector2(1f, 1f),
            };
            mesh.triangles = new int[] { 0, 2, 1, 2, 3, 1 };
            mesh.normals = new Vector3[] {
                Vector3.up, Vector3.up, Vector3.up, Vector3.up,
            };
            var filter = ground.AddComponent<MeshFilter>();
            filter.mesh = mesh;
            var rend = ground.AddComponent<MeshRenderer>();
            var mat = new Material(Shader.Find("Standard")) { color = new Color(0.07f, 0.09f, 0.14f) };
            mat.SetFloat("_Glossiness", 0f);
            var baked = Resources.Load<Texture2D>("Env/ground-stageA");
            if (baked != null) {
                mat.mainTexture = baked;
                mat.color = Color.white;
            }
            rend.material = mat;

            var mid = GameObject.CreatePrimitive(PrimitiveType.Cube);
            mid.name = "MidLine";
            mid.transform.SetParent(transform, false);
            mid.transform.localScale = new Vector3(4f, 0.5f, 2000f);
            mid.transform.position = new Vector3(1500f, 0.25f, 1000f);
            var midMat = new Material(Shader.Find("Standard")) {
                color = new Color(0.2f, 0.5f, 0.9f),
            };
            midMat.SetColor("_EmissionColor", new Color(0.1f, 0.25f, 0.5f));
            midMat.EnableKeyword("_EMISSION");
            var midRend = mid.GetComponent<Renderer>();
            if (midRend != null) midRend.material = midMat;

            // Map borders (3000x2000 world units, walls just outside).
            var wallMat = new Material(Shader.Find("Standard")) { color = new Color(0.12f, 0.14f, 0.22f) };
            AddBox("WallN", new Vector3(1500f, 10f, -30f), new Vector3(3120f, 20f, 60f), wallMat);
            AddBox("WallS", new Vector3(1500f, 10f, 2030f), new Vector3(3120f, 20f, 60f), wallMat);
            AddBox("WallW", new Vector3(-30f, 10f, 1000f), new Vector3(60f, 20f, 2120f), wallMat);
            AddBox("WallE", new Vector3(3030f, 10f, 1000f), new Vector3(60f, 20f, 2120f), wallMat);

            // Base zones (match server spawns: x=200 BLUE, x=2800 RED).
            AddDisc("BaseBlue", new Vector3(200f, 0.5f, 1000f), new Color(0.15f, 0.35f, 0.8f));
            AddDisc("BaseRed", new Vector3(2800f, 0.5f, 1000f), new Color(0.8f, 0.2f, 0.2f));
        }

        private void AddBox(string name, Vector3 pos, Vector3 size, Material mat)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
            go.name = name;
            go.transform.SetParent(transform, false);
            go.transform.position = pos;
            go.transform.localScale = size;
            var rend = go.GetComponent<Renderer>();
            if (rend != null) rend.material = mat;
        }

        private void AddDisc(string name, Vector3 pos, Color color)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            go.name = name;
            go.transform.SetParent(transform, false);
            go.transform.position = pos;
            go.transform.localScale = new Vector3(120f, 0.5f, 120f);
            var mat = new Material(Shader.Find("Standard")) { color = color };
            mat.SetFloat("_Glossiness", 0f);
            var rend = go.GetComponent<Renderer>();
            if (rend != null) rend.material = mat;
        }
    }
}
