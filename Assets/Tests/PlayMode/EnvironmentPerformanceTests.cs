// D27.4.1 performance baseline (PlayMode, real arena render).
//
// Methodology note: in headless batchmode the player loop is NOT GPU-bound
// (measured >900 fps with no render markers available), so loop deltas alone
// would misrepresent performance. The primary metric here is a SYNCHRONIZED
// render benchmark: each sample renders the camera into a 1280x720
// RenderTexture and reads back one pixel, which stalls until the GPU has
// finished the frame; wall time is taken with a Stopwatch around it. This
// measures end-to-end CPU+GPU frame cost on the real scene, comparable
// across quality tiers. Memory counters come from ProfilerRecorder.
//
// Results are written incrementally as JSON under docs/D27_4_1_Screenshots/
// so partial runs survive interruptions.
//
// Run: Unity.exe -batchmode -projectPath . -runTests -testPlatform PlayMode
//      -testFilter AetherGame.PlayTests.EnvironmentPerformanceTests
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text;
using AetherGame;
using NUnit.Framework;
using Unity.Profiling;
using UnityEngine;
using UnityEngine.TestTools;
using Debug = UnityEngine.Debug;

namespace AetherGame.PlayTests
{
    public class EnvironmentPerformanceTests
    {
        private const string OutDir = "D27_4_1_Screenshots";
        private const int SamplesPerScenario = 60;
        private static string Dir => Path.Combine(Application.dataPath, "..", "docs", OutDir);

        private static string Num(double v) => v.ToString("0.###", CultureInfo.InvariantCulture);

        private static string Stats(double[] xs)
        {
            if (xs == null || xs.Length == 0) return "null";
            var sorted = (double[])xs.Clone();
            Array.Sort(sorted);
            double mean = 0;
            foreach (var x in xs) mean += x;
            mean /= xs.Length;
            double P(double p) => sorted[Math.Min(sorted.Length - 1, (int)Math.Floor(p * (sorted.Length - 1)))];
            return $"{{\"n\":{xs.Length},\"mean\":{Num(mean)},\"p50\":{Num(P(0.5))},\"p95\":{Num(P(0.95))},\"p99\":{Num(P(0.99))},\"max\":{Num(sorted[sorted.Length - 1])}}}";
        }

        private static string MarkerStats(ProfilerRecorder r)
        {
            if (!r.Valid) return "\"unavailable\"";
            var values = new List<double>();
            for (int i = 0; i < r.Count; i++) values.Add(r.GetSample(i).Value / 1e6); // ns -> ms
            return values.Count == 0 ? "\"unavailable\"" : Stats(values.ToArray());
        }

        private static string BytesMB(ProfilerRecorder r) =>
            r.Valid ? Num(r.LastValue / (1024.0 * 1024.0)) : "\"unavailable\"";

        private static void WriteFile(string name, string json)
        {
            Directory.CreateDirectory(Dir);
            File.WriteAllText(Path.Combine(Dir, name), json + "\n", new UTF8Encoding(false));
        }

        private static string QualityJson(int tier) =>
            "{\"tier\":\"" + (QualityTier)tier + "\",\"levelName\":\"" + QualitySettings.names[QualitySettings.GetQualityLevel()]
            + "\",\"shadows\":\"" + QualitySettings.shadows + "\",\"shadowDistance\":" + Num(QualitySettings.shadowDistance)
            + ",\"pixelLightCount\":" + QualitySettings.pixelLightCount + ",\"antiAliasing\":" + QualitySettings.antiAliasing
            + ",\"lodBias\":" + Num(QualitySettings.lodBias) + "}";

        [UnityTest, Timeout(3600000)]
        public IEnumerator Measure_Environment()
        {
            var lightGo = new GameObject("D27PerfLight");
            var light = lightGo.AddComponent<Light>();
            light.type = LightType.Directional;
            light.transform.rotation = Quaternion.Euler(50f, -30f, 0f);

            var arenaGo = new GameObject("Arena");
            arenaGo.AddComponent<SliceArena>();

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 70f;
            cam.farClipPlane = 5000f;

            var mainThread = Recorders.Try(ProfilerCategory.Internal, "Main Thread");
            var totalMemory = Recorders.Try(ProfilerCategory.Memory, "Total Used Memory");
            var textureMemory = Recorders.Try(ProfilerCategory.Memory, "Texture Memory");
            var gcReserved = Recorders.Try(ProfilerCategory.Memory, "GC Reserved Memory");

            var rt = new RenderTexture(1280, 720, 24, RenderTextureFormat.ARGB32);
            var readback = new Texture2D(1, 1, TextureFormat.RGBA32, false);

            for (int i = 0; i < 40; i++) yield return null; // warm-up
            Assert.IsTrue(EnvironmentData.HasData, "environment bundle loads");

            var sw = new Stopwatch();
            var results = new List<string>();
            foreach (var tier in new[] { QualityTier.LOW, QualityTier.MEDIUM, QualityTier.HIGH })
            {
                QualityProfile.Apply(tier);
                for (int i = 0; i < 10; i++) yield return null;

                foreach (var scenario in new[] { "A-idle", "D-dense" })
                {
                    if (scenario == "A-idle")
                    {
                        cam.transform.position = new Vector3(1500f, 900f, 1650f);
                        cam.transform.LookAt(new Vector3(1500f, 0f, 950f));
                    }
                    else
                    {
                        var items = EnvironmentData.Scatter;
                        float bestX = 800f, bestZ = 400f; int best = -1;
                        for (int i = 0; i < items.Length; i += 7)
                        {
                            int n = 0;
                            for (int j = 0; j < items.Length; j += 3)
                            {
                                if (Mathf.Abs(items[j].x - items[i].x) < 300f && Mathf.Abs(items[j].z - items[i].z) < 300f) n++;
                            }
                            if (n > best) { best = n; bestX = items[i].x; bestZ = items[i].z; }
                        }
                        cam.transform.position = new Vector3(bestX, 160f, bestZ + 220f);
                        cam.transform.LookAt(new Vector3(bestX, 0f, bestZ));
                    }
                    for (int i = 0; i < 5; i++) yield return null;

                    var samples = new double[SamplesPerScenario];
                    for (int s = 0; s < SamplesPerScenario; s++)
                    {
                        sw.Restart();
                        cam.targetTexture = rt;
                        cam.Render();
                        RenderTexture.active = rt;
                        readback.ReadPixels(new Rect(0, 0, 1, 1), 0, 0);
                        readback.Apply(false);
                        RenderTexture.active = null;
                        cam.targetTexture = null;
                        sw.Stop();
                        samples[s] = sw.Elapsed.TotalMilliseconds;
                        yield return null;
                    }
                    double mean = 0;
                    foreach (var x in samples) mean += x;
                    mean /= samples.Length;
                    var json = new StringBuilder();
                    json.Append("{\"stage\":\"D27.4.1\",\"engine\":\"Unity 6000.7.0f1\",\"mode\":\"Editor PlayMode, synchronized render to RenderTexture (GPU-inclusive)\",");
                    json.Append("\"scenario\":\"" + scenario + "\",\"samples\":" + SamplesPerScenario + ",");
                    json.Append("\"quality\":" + QualityJson((int)tier) + ",");
                    json.Append("\"fps\":" + Num(1000.0 / mean) + ",");
                    json.Append("\"frameMs\":" + Stats(samples) + ",");
                    json.Append("\"mainThreadMs\":" + MarkerStats(mainThread) + ",");
                    json.Append("\"totalMemoryMB\":" + BytesMB(totalMemory) + ",");
                    json.Append("\"textureMemoryMB\":" + BytesMB(textureMemory) + ",");
                    json.Append("\"gcReservedMB\":" + BytesMB(gcReserved) + "}");
                    WriteFile($"unity-perf-sync-{(QualityTier)tier}-{scenario}.json", json.ToString());
                    results.Add($"{(QualityTier)tier} {scenario} fps={Num(1000.0 / mean)}");
                    Debug.Log($"D2741SYNC {(QualityTier)tier} {scenario}: mean={Num(mean)}ms fps={Num(1000.0 / mean)}");
                }
            }
            Debug.Log("D2741DONE " + string.Join(" | ", results));

            mainThread.Dispose(); totalMemory.Dispose(); textureMemory.Dispose(); gcReserved.Dispose();
            rt.Release();
            UnityEngine.Object.Destroy(rt);
            UnityEngine.Object.Destroy(readback);
        }

        private static class Recorders
        {
            public static ProfilerRecorder Try(ProfilerCategory cat, string name)
            {
                try
                {
                    var r = new ProfilerRecorder(cat, name, 1, ProfilerRecorderOptions.StartImmediately);
                    return r.Valid ? r : default;
                }
                catch { return default; }
            }
        }
    }
}
