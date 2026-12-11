// Stage-A terrain art mapping: TERRAIN entities resolve to the shared
// authored meshes (Resources/Env). Pure mapping, EditMode-safe.
using NUnit.Framework;

namespace AetherGame.Tests
{
    public class TerrainArtTests
    {
        [Test]
        public void Tree_ResolvesToEnvTreeAtUnitScale()
        {
            TerrainArt.Spec spec;
            Assert.IsTrue(TerrainArt.TrySpec("TREE", 30f, out spec));
            Assert.AreEqual("Env/env-tree", spec.resource);
            Assert.AreEqual(1f, spec.scale);
        }

        [Test]
        public void Rock_ResolvesToEnvRockScaledByRadius()
        {
            TerrainArt.Spec spec;
            Assert.IsTrue(TerrainArt.TrySpec("ROCK", 40f, out spec));
            Assert.AreEqual("Env/env-rock", spec.resource);
            Assert.AreEqual(40f, spec.scale);
        }

        [Test]
        public void Rock_MissingRadiusFallsBackTo40()
        {
            TerrainArt.Spec spec;
            Assert.IsTrue(TerrainArt.TrySpec("ROCK", 0f, out spec));
            Assert.AreEqual(40f, spec.scale);
        }

        [Test]
        public void Unknown_TerrainTypeKeepsCubeFallback()
        {
            TerrainArt.Spec spec;
            Assert.IsFalse(TerrainArt.TrySpec("RIVER", 10f, out spec));
            Assert.IsFalse(TerrainArt.TrySpec(null, 10f, out spec));
        }
    }
}
