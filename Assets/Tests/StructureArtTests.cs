// Stage-B2 structure art mapping: TOWER/NEXUS/INHIBITOR resolve to the
// shared authored meshes with per-team trim + crystal. EditMode-safe.
using NUnit.Framework;
using UnityEngine;

namespace AetherGame.Tests
{
    public class StructureArtTests
    {
        [Test]
        public void Tower_ResolvesWithBlueTrimAndCrystal()
        {
            StructureArt.Spec spec;
            Assert.IsTrue(StructureArt.TrySpec("TOWER", "BLUE", out spec));
            Assert.AreEqual("Env/structure-tower", spec.resource);
            Assert.AreEqual(new Color(0.23f, 0.51f, 0.96f), spec.trimColor);
            Assert.AreEqual(new Color(0.45f, 0.7f, 1f), spec.crystalColor);
        }

        [Test]
        public void Nexus_ResolvesWithRedTrimAndCrystal()
        {
            StructureArt.Spec spec;
            Assert.IsTrue(StructureArt.TrySpec("NEXUS", "RED", out spec));
            Assert.AreEqual("Env/structure-nexus", spec.resource);
            Assert.AreEqual(new Color(0.94f, 0.27f, 0.27f), spec.trimColor);
            Assert.AreEqual(new Color(1f, 0.45f, 0.4f), spec.crystalColor);
        }

        [Test]
        public void Inhibitor_Resolves()
        {
            StructureArt.Spec spec;
            Assert.IsTrue(StructureArt.TrySpec("INHIBITOR", "BLUE", out spec));
            Assert.AreEqual("Env/structure-inhibitor", spec.resource);
        }

        [Test]
        public void UnknownType_KeepsPrimitiveFallback()
        {
            StructureArt.Spec spec;
            Assert.IsFalse(StructureArt.TrySpec("BOSS", "NEUTRAL", out spec));
            Assert.IsFalse(StructureArt.TrySpec(null, "BLUE", out spec));
        }
    }
}
