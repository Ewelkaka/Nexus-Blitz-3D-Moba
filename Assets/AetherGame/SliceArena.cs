// Slice arena dressing (code-built): terrain mesh from the Environment
// Generator v2 heightmap + splat (D27.2), flat Stage-A quad fallback when
// the bundle is absent, plus border walls, base discs and crystal clusters.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace AetherGame
{
    public class SliceArena : MonoBehaviour
    {
        private class ScatterBatch
        {
            public Mesh Mesh;
            public int Submesh;
            public Material Mat;
            public readonly List<Matrix4x4> Matrices = new List<Matrix4x4>();
            public Matrix4x4[] MatricesArray;
            public bool CastShadow;
            public string Category;
        }

        private readonly List<ScatterBatch> _scatterBatches = new List<ScatterBatch>();

        private void Awake()
        {
            BuildGround();
            BuildScatter();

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

            ConfigureAtmosphere();
            AddCrystalCluster("UpperAetherCrystals", new Vector3(1500f, EnvironmentData.SampleHeight(1500f, 430f), 430f), new Color(0.02f, 0.85f, 0.95f));
            AddCrystalCluster("LowerAetherCrystals", new Vector3(1500f, EnvironmentData.SampleHeight(1500f, 1570f), 1570f), new Color(0.05f, 0.55f, 1f));
        }

        private void OnEnable()
        {
            // Immediate-mode instanced draws must be submitted from
            // onPreCull so they belong to every camera render (main
            // loop and manual RenderTexture renders alike).
            Camera.onPreCull += DrawScatter;
        }

        private void OnDisable()
        {
            Camera.onPreCull -= DrawScatter;
        }

        private void DrawScatter(Camera cam)
        {
            foreach (var batch in _scatterBatches)
            {
                if (batch.MatricesArray != null && batch.MatricesArray.Length > 0)
                    Graphics.DrawMeshInstanced(batch.Mesh, batch.Submesh, batch.Mat, batch.MatricesArray, batch.MatricesArray.Length, null,
                        batch.CastShadow ? ShadowCastingMode.On : ShadowCastingMode.Off);
            }
        }

        // Terrain from the v2 heightmap (192x128 grid, smooth normals). Falls
        // back to the original flat Stage-A quad when the bundle is missing,
        // preserving previous behaviour byte-for-byte in that case.
        private void BuildGround()
        {
            var ground = new GameObject("Ground");
            ground.transform.SetParent(transform, false);
            var filter = ground.AddComponent<MeshFilter>();
            var rend = ground.AddComponent<MeshRenderer>();
            rend.receiveShadows = true;

            if (!EnvironmentData.HasData)
            {
                filter.mesh = BuildFlatQuad();
                var flatMat = new Material(Shader.Find("Standard")) { color = new Color(0.07f, 0.09f, 0.14f) };
                flatMat.SetFloat("_Glossiness", 0f);
                flatMat.SetFloat("_Metallic", 0.02f);
                var baked = Resources.Load<Texture2D>("Env/ground-stageA");
                if (baked != null)
                {
                    flatMat.mainTexture = baked;
                    flatMat.color = Color.white;
                }
                rend.material = flatMat;
                return;
            }

            filter.mesh = BuildTerrainMesh();
            var shader = Shader.Find("Aether/TerrainSplat");
            if (shader == null)
            {
                Debug.LogWarning("[SliceArena] Aether/TerrainSplat shader missing, Standard fallback");
                var fallback = new Material(Shader.Find("Standard")) { color = Color.white };
                var baked = Resources.Load<Texture2D>("Env/ground-stageA");
                if (baked != null) fallback.mainTexture = baked;
                rend.material = fallback;
                return;
            }
            var mat = new Material(shader);
            SetTex(mat, "_SplatMap", "Env/splat");
            SetTex(mat, "_MossMap", "Env/splat-moss");
            SetTex(mat, "_MacroMap", "Env/ground-stageA");
            SetTex(mat, "_GrassTex", "Env/layers/layer-grass");
            SetTex(mat, "_DirtTex", "Env/layers/layer-dirt");
            SetTex(mat, "_RockTex", "Env/layers/layer-rock");
            SetTex(mat, "_SandTex", "Env/layers/layer-sand");
            SetTex(mat, "_MossTex", "Env/layers/layer-moss");
            rend.material = mat;
        }

        private static void SetTex(Material mat, string prop, string path)
        {
            var tex = Resources.Load<Texture2D>(path);
            if (tex != null) mat.SetTexture(prop, tex);
        }

        public static Mesh BuildFlatQuad()
        {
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
            return mesh;
        }

        public static Mesh BuildTerrainMesh(int segX = 192, int segZ = 128)
        {
            var verts = new Vector3[(segX + 1) * (segZ + 1)];
            var uvs = new Vector2[verts.Length];
            for (int iz = 0; iz <= segZ; iz++)
            {
                float z = iz / (float)segZ * 2000f;
                for (int ix = 0; ix <= segX; ix++)
                {
                    float x = ix / (float)segX * 3000f;
                    int i = iz * (segX + 1) + ix;
                    verts[i] = new Vector3(x, EnvironmentData.SampleHeight(x, z), z);
                    uvs[i] = new Vector2(x / 3000f, z / 2000f);
                }
            }
            var tris = new int[segX * segZ * 6];
            int t = 0;
            for (int iz = 0; iz < segZ; iz++)
            {
                for (int ix = 0; ix < segX; ix++)
                {
                    int a = iz * (segX + 1) + ix;
                    int b = a + 1;
                    int c = a + segX + 1;
                    int d = c + 1;
                    tris[t++] = a; tris[t++] = c; tris[t++] = b;
                    tris[t++] = c; tris[t++] = d; tris[t++] = b;
                }
            }
            var mesh = new Mesh();
            mesh.indexFormat = IndexFormat.UInt32;
            mesh.vertices = verts;
            mesh.uv = uvs;
            mesh.triangles = tris;
            mesh.RecalculateNormals();
            mesh.name = "TerrainV2";
            return mesh;
        }

        // Static dressing from scatter.json (generator seed). Each item names
        // its asset id (D27.3 variants); items are grouped per asset and the
        // matching Resources/Env/<asset> prefab is GPU-instanced, aligned to
        // the terrain normal, at exactly the generated position. Categories
        // whose assets are missing keep the code-built placeholder.
        private void BuildScatter()
        {
            if (!EnvironmentData.HasData) return;
            var items = EnvironmentData.Scatter;
            if (items == null || items.Length == 0) return;

            AddPrefabInstances(items, "tree", 1f, 0f, true);
            AddPrefabInstances(items, "rock", 1f, -0.10f, true);
            AddPrefabInstances(items, "bush", 1f, 0f, true);
            AddPrefabInstances(items, "grass", 1f, 0f, false);
            AddPrefabInstances(items, "fern", 1f, 0f, false);
            AddPrefabInstances(items, "flower", 1f, 0f, false);
            AddPrefabInstances(items, "root", 1f, 0f, false);

            // Placeholder geometry only for categories whose assets are absent.
            var sphere = PrimitiveMesh(PrimitiveType.Sphere);
            if (!HasCategory("bush"))
                AddCardInstances(items, "bush", sphere,
                    new Color(0.16f, 0.34f, 0.18f), castShadow: true,
                    scaleOf: s => new Vector3(26f * s, 15f * s, 26f * s), yLift: _ => 0f);
            if (!HasCategory("grass"))
                AddCardInstances(items, "grass", BuildTuftMesh(16f, 18f, 6f),
                    new Color(0.18f, 0.38f, 0.16f), castShadow: false,
                    scaleOf: s => new Vector3(0.7f * s, 0.7f * s, 0.7f * s), yLift: _ => 0f);
            if (!HasCategory("fern"))
                AddCardInstances(items, "fern", BuildTuftMesh(26f, 13f, 10f),
                    new Color(0.1f, 0.32f, 0.2f), castShadow: false,
                    scaleOf: s => new Vector3(0.85f * s, 0.85f * s, 0.85f * s), yLift: _ => 0f);
            if (!HasCategory("flower"))
                AddCardInstances(items, "flower", sphere,
                    new Color(0.95f, 0.45f, 0.7f), castShadow: false,
                    scaleOf: s => new Vector3(4.5f * s, 5.5f * s, 4.5f * s), yLift: s => 6f * s);
            if (!HasCategory("root"))
                AddCardInstances(items, "root", sphere,
                    new Color(0.36f, 0.25f, 0.17f), castShadow: false,
                    scaleOf: s => new Vector3(22f * s, 6f * s, 22f * s), yLift: _ => 1f);

            foreach (var batch in _scatterBatches) batch.MatricesArray = batch.Matrices.ToArray();
        }

        private static Mesh PrimitiveMesh(PrimitiveType type)
        {
            var tmp = GameObject.CreatePrimitive(type);
            var mesh = tmp.GetComponent<MeshFilter>().sharedMesh;
            Destroy(tmp);
            return mesh;
        }

        private static Quaternion AlignedRotation(EnvironmentData.ScatterItem it)
        {
            var n = EnvironmentData.SampleNormal(it.x, it.z);
            var align = Quaternion.FromToRotation(Vector3.up, n);
            return align * Quaternion.AxisAngle(Vector3.up, it.r);
        }

        // Per-asset, per-part instancing with each part's transform relative
        // to the prefab root (root^-1 * part). The prefab root carries the OBJ
        // importer's Z-up->Y-up rotation, so composing with the part's raw
        // localToWorldMatrix lays trunks horizontal (verified in captures);
        // the relative matrix removes the root rotation and keeps part
        // pivots/offsets. No mesh vertex access (imported meshes are not
        // readable at runtime). Items are grouped by their asset id, so one
        // prefab is instantiated once per variant.
        private void AddPrefabInstances(EnvironmentData.ScatterItem[] items, string cat,
            float scaleMul, float sinkMul, bool castShadow)
        {
            var byAsset = new Dictionary<string, List<EnvironmentData.ScatterItem>>();
            foreach (var it in items)
            {
                if (it.c != cat) continue;
                var id = string.IsNullOrEmpty(it.asset) ? "env-" + cat : it.asset;
                if (!byAsset.TryGetValue(id, out var list))
                {
                    list = new List<EnvironmentData.ScatterItem>();
                    byAsset[id] = list;
                }
                list.Add(it);
            }
            foreach (var kv in byAsset)
            {
                var prefab = Resources.Load<GameObject>("Env/" + kv.Key);
                if (prefab == null) continue; // placeholder branch below covers it
                AddPrefabBatch(prefab, kv.Value, scaleMul, sinkMul, castShadow);
            }
        }

        private void AddPrefabBatch(GameObject prefab, List<EnvironmentData.ScatterItem> items,
            float scaleMul, float sinkMul, bool castShadow)
        {
            var inst = Instantiate(prefab);
            var root = inst.transform;
            // Unity imports each OBJ as ONE mesh with one submesh per `o`
            // object (materials via sharedMaterials[]) — verified from mesh
            // bounds at runtime. Instance per submesh with its own material;
            // drawing only submesh 0 shows just the trunk.
            var parts = new List<(Mesh mesh, int submesh, Material mat, Matrix4x4 rel)>();
            foreach (var f in inst.GetComponentsInChildren<MeshFilter>(true))
            {
                var rend = f.GetComponent<MeshRenderer>();
                if (f.sharedMesh == null || rend == null) continue;
                var rel = root.worldToLocalMatrix * f.transform.localToWorldMatrix;
                for (int i = 0; i < f.sharedMesh.subMeshCount; i++)
                {
                    var mat = rend.sharedMaterials != null && i < rend.sharedMaterials.Length ? rend.sharedMaterials[i] : rend.sharedMaterial;
                    if (mat == null) continue;
                    var family = FamilyMaterial(mat.name);
                    if (family != null) mat = family;
                    else mat.enableInstancing = true;
                    parts.Add((f.sharedMesh, i, mat, rel));
                }
            }
            Destroy(inst);

            foreach (var (mesh, submesh, mat, rel) in parts)
            {
                var batch = new ScatterBatch { Mesh = mesh, Submesh = submesh, Mat = mat, CastShadow = castShadow, Category = items[0].c };
                foreach (var it in items)
                {
                    float y = EnvironmentData.SampleHeight(it.x, it.z) + sinkMul * it.s;
                    var m = Matrix4x4.TRS(new Vector3(it.x, y, it.z), AlignedRotation(it),
                        new Vector3(it.s * scaleMul, it.s * scaleMul, it.s * scaleMul)) * rel;
                    batch.Matrices.Add(m);
                }
                if (batch.Matrices.Count > 0) _scatterBatches.Add(batch);
            }
        }

        private bool HasCategory(string cat)
        {
            foreach (var b in _scatterBatches)
            {
                if (b.Category == cat) return true;
            }
            return false;
        }

        // D27.4: shared PBR-ish materials for the dressing models. Family is
        // matched by material-name prefix (bark*, leaf*, stone*, moss*);
        // albedo + normal maps come from the generator bundle
        // (textures/mat-<family>-*.png, promoted to Resources/Env/materials).
        private readonly Dictionary<string, Material> _familyMats = new Dictionary<string, Material>();

        private Material FamilyMaterial(string matName)
        {
            if (string.IsNullOrEmpty(matName)) return null;
            string fam = matName.StartsWith("bark") ? "bark"
                : matName.StartsWith("leaf") ? "leaf"
                : matName.StartsWith("stone") ? "stone"
                : matName.StartsWith("moss") ? "moss" : null;
            if (fam == null) return null;
            if (_familyMats.TryGetValue(fam, out var cached)) return cached;
            var alb = Resources.Load<Texture2D>($"Env/materials/mat-{fam}-albedo");
            if (alb == null) return null;
            var m = new Material(Shader.Find("Standard")) { color = Color.white };
            m.mainTexture = alb;
            var nrm = Resources.Load<Texture2D>($"Env/materials/mat-{fam}-normal");
            if (nrm != null)
            {
                m.SetTexture("_BumpMap", nrm);
                m.EnableKeyword("_NORMALMAP");
                m.SetFloat("_BumpScale", 1f);
            }
            m.SetFloat("_Glossiness", fam == "leaf" || fam == "moss" ? 0.12f : 0.2f);
            m.SetFloat("_Metallic", 0f);
            m.enableInstancing = true;
            _familyMats[fam] = m;
            return m;
        }

        private void AddCardInstances(EnvironmentData.ScatterItem[] items, string cat, Mesh mesh, Color color,
            bool castShadow, System.Func<float, Vector3> scaleOf, System.Func<float, float> yLift)
        {
            var mat = new Material(Shader.Find("Standard")) { color = color };
            mat.enableInstancing = true;
            mat.SetFloat("_Glossiness", 0.05f);
            mat.SetFloat("_Metallic", 0f);
            mat.SetInt("_Cull", (int)CullMode.Off);
            var batch = new ScatterBatch { Mesh = mesh, Mat = mat, CastShadow = castShadow, Category = cat };
            foreach (var it in items)
            {
                if (it.c != cat) continue;
                float y = EnvironmentData.SampleHeight(it.x, it.z) + yLift(it.s);
                var m = Matrix4x4.TRS(new Vector3(it.x, y, it.z), AlignedRotation(it), scaleOf(it.s));
                batch.Matrices.Add(m);
            }
            if (batch.Matrices.Count > 0) _scatterBatches.Add(batch);
        }

        // Crossed tapered quads (3 planes at 60°) with up-normals: cheap
        // tuft/fern cards that read as vegetation from the MOBA camera.
        private static Mesh BuildTuftMesh(float width, float height, float topWidth)
        {
            var verts = new List<Vector3>();
            var normals = new List<Vector3>();
            var tris = new List<int>();
            foreach (float angDeg in new[] { 0f, 60f, 120f })
            {
                float a = angDeg * Mathf.Deg2Rad;
                float ca = Mathf.Cos(a); float sa = Mathf.Sin(a);
                int b0 = verts.Count;
                verts.Add(new Vector3(-width / 2 * ca, 0f, -width / 2 * sa));
                verts.Add(new Vector3(width / 2 * ca, 0f, width / 2 * sa));
                verts.Add(new Vector3(topWidth / 2 * ca, height, topWidth / 2 * sa));
                verts.Add(new Vector3(-topWidth / 2 * ca, height, -topWidth / 2 * sa));
                for (int i = 0; i < 4; i++) normals.Add(Vector3.up);
                tris.Add(b0); tris.Add(b0 + 2); tris.Add(b0 + 1);
                tris.Add(b0); tris.Add(b0 + 3); tris.Add(b0 + 2);
            }
            var mesh = new Mesh();
            mesh.vertices = verts.ToArray();
            mesh.normals = normals.ToArray();
            mesh.triangles = tris.ToArray();
            mesh.name = "TuftCard";
            return mesh;
        }

        private void ConfigureAtmosphere()
        {
            RenderSettings.fog = true;
            RenderSettings.fogColor = new Color(0.025f, 0.055f, 0.12f);
            RenderSettings.fogMode = FogMode.Linear;
            // Unified with the web client fog (GameCanvas: 1000 -> 3000) in D27.2.
            RenderSettings.fogStartDistance = 1000f;
            RenderSettings.fogEndDistance = 3000f;
            RenderSettings.ambientMode = AmbientMode.Trilight;
            RenderSettings.ambientSkyColor = new Color(0.10f, 0.16f, 0.30f);
            RenderSettings.ambientEquatorColor = new Color(0.08f, 0.12f, 0.20f);
            RenderSettings.ambientGroundColor = new Color(0.025f, 0.035f, 0.06f);

            var lights = FindObjectsOfType<Light>();
            foreach (var light in lights)
            {
                if (light.type != LightType.Directional) continue;
                light.color = new Color(1f, 0.88f, 0.68f);
                light.intensity = 1.15f;
                light.shadows = LightShadows.Soft;
                light.shadowStrength = 0.72f;
                break;
            }
        }

        private void AddCrystalCluster(string name, Vector3 center, Color color)
        {
            var root = new GameObject(name);
            root.transform.SetParent(transform, false);
            root.transform.position = center;
            var mat = new Material(Shader.Find("Standard")) { color = color };
            mat.SetFloat("_Metallic", 0.25f);
            mat.SetFloat("_Glossiness", 0.18f);
            mat.SetColor("_EmissionColor", color * 1.8f);
            mat.EnableKeyword("_EMISSION");
            var rotations = new[] { -0.22f, 0.08f, 0.28f };
            var scales = new[] { 22f, 34f, 18f };
            for (var i = 0; i < rotations.Length; i++)
            {
                var crystal = GameObject.CreatePrimitive(PrimitiveType.Cube);
                crystal.name = $"Crystal_{i + 1}";
                crystal.transform.SetParent(root.transform, false);
                crystal.transform.localPosition = new Vector3((i - 1) * 22f, scales[i] * 0.5f, (i % 2 == 0 ? -1f : 1f) * 12f);
                crystal.transform.localRotation = Quaternion.Euler(0f, rotations[i] * 180f, rotations[i] * 35f);
                crystal.transform.localScale = new Vector3(scales[i] * 0.32f, scales[i], scales[i] * 0.32f);
                var collider = crystal.GetComponent<Collider>();
                if (collider != null) Destroy(collider);
                var renderer = crystal.GetComponent<Renderer>();
                if (renderer != null) renderer.sharedMaterial = mat;
            }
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
