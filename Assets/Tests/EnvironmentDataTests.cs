// D27.2 EditMode tests for the Environment Generator v2 runtime bundle.
// Requires the import setup to have run once (EnvironmentImportSetup.Run)
// so heightmap/splat textures import as linear data. Control heights were
// computed from the generated heightmap.png with the shared bilinear rule
// (generator sample centers); tolerance covers PNG quantization only.
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

namespace AetherGame.Tests
{
    public class EnvironmentDataTests
    {
        [SetUp]
        public void SetUp()
        {
            EnvironmentData.ResetForTests();
        }

        [Test]
        public void Manifest_LoadsV1Bundle()
        {
            Assert.IsTrue(EnvironmentData.HasData, "environment bundle must load from Resources/Env");
            var m = EnvironmentData.Manifest;
            Assert.AreEqual("aether-environment", m.format);
            Assert.AreEqual(1, m.formatVersion);
            Assert.AreEqual(2701, m.seed);
            Assert.AreEqual(3000, m.world.width);
            Assert.AreEqual(2000, m.world.height);
            Assert.AreEqual(768, m.heightmap.width);
            Assert.AreEqual(512, m.heightmap.height);
        }

        [Test]
        public void Height_ControlPointsMatchGenerator()
        {
            // lane / pads / pit must be flat (gameplay surfaces)
            Assert.Less(Mathf.Abs(EnvironmentData.SampleHeight(1500f, 1000f)), 0.1f);
            Assert.Less(Mathf.Abs(EnvironmentData.SampleHeight(200f, 1000f)), 0.1f);
            Assert.Less(Mathf.Abs(EnvironmentData.SampleHeight(2800f, 1000f)), 0.1f);
            Assert.Less(Mathf.Abs(EnvironmentData.SampleHeight(900f, 1000f)), 0.1f);
            // jungle / camp / river relief (bilinear from heightmap.png)
            Assert.AreEqual(-1.867f, EnvironmentData.SampleHeight(800f, 400f), 0.2f);
            Assert.AreEqual(-0.706f, EnvironmentData.SampleHeight(2200f, 400f), 0.2f);
            Assert.AreEqual(0.993f, EnvironmentData.SampleHeight(1500f, 700f), 0.2f);
            Assert.AreEqual(-1.020f, EnvironmentData.SampleHeight(1620f, 600f), 0.2f);
        }

        [Test]
        public void TerrainMesh_LaneRowFlatWithReliefElsewhere()
        {
            var mesh = SliceArena.BuildTerrainMesh(48, 32);
            Assert.AreEqual(49 * 33, mesh.vertexCount);
            float minY = float.MaxValue, maxY = float.MinValue;
            float laneY = 0f;
            bool foundLane = false;
            foreach (var v in mesh.vertices)
            {
                minY = Mathf.Min(minY, v.y);
                maxY = Mathf.Max(maxY, v.y);
                if (Mathf.Approximately(v.x, 1500f) && Mathf.Approximately(v.z, 1000f))
                {
                    laneY = v.y;
                    foundLane = true;
                }
            }
            Assert.IsTrue(foundLane);
            Assert.Less(Mathf.Abs(laneY), 0.1f);
            Assert.Greater(maxY - minY, 2f);
        }

        [Test]
        public void Scatter_LoadsAndStaysInBounds()
        {
            var items = EnvironmentData.Scatter;
            Assert.AreEqual(1521, items.Length);
            var counts = new Dictionary<string, int>();
            foreach (var it in items)
            {
                Assert.IsTrue(it.x >= 0f && it.x <= 3000f && it.z >= 0f && it.z <= 2000f, it.id);
                Assert.IsTrue(float.IsFinite(it.x) && float.IsFinite(it.y) && float.IsFinite(it.z), it.id);
                counts[it.c] = counts.TryGetValue(it.c, out var n) ? n + 1 : 1;
            }
            Assert.AreEqual(112, counts["tree"]);
            Assert.AreEqual(70, counts["rock"]);
            Assert.AreEqual(140, counts["bush"]);
            Assert.AreEqual(900, counts["grass"]);
            Assert.AreEqual(120, counts["flower"]);
            Assert.AreEqual(90, counts["fern"]);
            Assert.AreEqual(89, counts["root"]);
        }
    }
}
