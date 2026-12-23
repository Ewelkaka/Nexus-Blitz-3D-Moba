// D27.3 evidence: builds the REAL SliceArena terrain/scatter in the PlayMode
// test scene (AddComponent runs Awake in play mode), renders the main
// camera to PNG under docs/D27_3_Screenshots/ from several viewpoints and
// quality tiers, and asserts the files exist. The shipped Slice.unity uses
// a legacy serialized format that blocks the editor with an upgrade prompt,
// so this test constructs the arena objects directly — the terrain/scatter
// code path under test is the production one.
using System.Collections;
using System.IO;
using AetherGame;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace AetherGame.PlayTests
{
    public class EnvironmentCapturePlayTests
    {
        private const string ShotDir = "D27_3_Screenshots";

        [UnityTest]
        public IEnumerator Capture_TerrainScreenshots()
        {
            var lightGo = new GameObject("D27CaptureLight");
            var light = lightGo.AddComponent<Light>();
            light.type = LightType.Directional;
            light.transform.rotation = Quaternion.Euler(50f, -30f, 0f);

            var arenaGo = new GameObject("Arena");
            arenaGo.AddComponent<SliceArena>(); // Awake builds terrain + scatter

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 70f;
            cam.farClipPlane = 5000f;
            cam.transform.position = new Vector3(1500f, 900f, 1650f);
            cam.transform.LookAt(new Vector3(1500f, 0f, 950f));

            for (int i = 0; i < 30; i++) yield return null;

            Assert.IsTrue(EnvironmentData.HasData, "environment bundle must load in play mode");

            // Whole arena (HIGH tier default of the slice).
            RenderToPng(cam, "unity-arena-overview-high.png");

            // Trees / forest: stand among a tree cluster (deterministic first items).
            var tree = FirstOf("tree");
            var tree2 = FirstOf("tree", 3);
            Focus(cam, new Vector3(tree.x, 60f, tree.z + 90f), new Vector3(tree2.x, 30f, tree2.z));
            yield return Frames(8);
            RenderToPng(cam, "unity-trees-closeup.png");

            // Rocks.
            var rock = FirstOf("rock");
            Focus(cam, new Vector3(rock.x + 55f, 45f, rock.z + 70f), new Vector3(rock.x, 5f, rock.z));
            yield return Frames(8);
            RenderToPng(cam, "unity-rocks-closeup.png");

            // Grass / small dressing.
            var grass = FirstOf("grass");
            Focus(cam, new Vector3(grass.x + 18f, 16f, grass.z + 22f), new Vector3(grass.x, 2f, grass.z));
            yield return Frames(8);
            RenderToPng(cam, "unity-grass-closeup.png");

            // PBR materials: close on a trunk + canopy.
            Focus(cam, new Vector3(tree.x + 12f, 22f, tree.z + 16f), new Vector3(tree.x, 26f, tree.z));
            yield return Frames(8);
            RenderToPng(cam, "unity-materials-pbr.png");

            // Quality tiers: LOW (shadows off) vs HIGH from the overview.
            Focus(cam, new Vector3(1500f, 900f, 1650f), new Vector3(1500f, 0f, 950f));
            yield return Frames(8);
            QualityProfile.Apply(QualityTier.LOW);
            yield return Frames(8);
            RenderToPng(cam, "unity-arena-overview-low.png");
            QualityProfile.Apply(QualityTier.HIGH);
            yield return Frames(8);
            RenderToPng(cam, "unity-arena-overview-high2.png");

            // Forest panorama for the client comparison.
            Focus(cam, new Vector3(400f, 700f, 1700f), new Vector3(1100f, 0f, 900f));
            yield return Frames(8);
            RenderToPng(cam, "unity-forest-view.png");
        }

        private static EnvironmentData.ScatterItem FirstOf(string cat, int index = 0)
        {
            int seen = 0;
            foreach (var it in EnvironmentData.Scatter)
            {
                if (it.c != cat) continue;
                if (seen++ == index) return it;
            }
            return EnvironmentData.Scatter.Length > 0 ? EnvironmentData.Scatter[0] : new EnvironmentData.ScatterItem();
        }

        private static void Focus(Camera cam, Vector3 from, Vector3 at)
        {
            cam.transform.position = from;
            cam.transform.LookAt(at);
        }

        private static IEnumerator Frames(int n)
        {
            for (int i = 0; i < n; i++) yield return null;
        }

        private static void RenderToPng(Camera cam, string fileName)
        {
            Debug.Log($"D27CAMSHOT {fileName} pos={cam.transform.position}");
            const int w = 1280, h = 720;
            var rt = new RenderTexture(w, h, 24, RenderTextureFormat.ARGB32);
            var prev = cam.targetTexture;
            cam.targetTexture = rt;
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            tex.Apply();
            cam.targetTexture = prev;
            RenderTexture.active = null;
            var dir = Path.Combine(Application.dataPath, "..", "docs", ShotDir);
            Directory.CreateDirectory(dir);
            var path = Path.Combine(dir, fileName);
            File.WriteAllBytes(path, tex.EncodeToPNG());
            Assert.IsTrue(File.Exists(path), $"capture written: {path}");
            Object.Destroy(tex);
            rt.Release();
            Object.Destroy(rt);
        }
    }
}
