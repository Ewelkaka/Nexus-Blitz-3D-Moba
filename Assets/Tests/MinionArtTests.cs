// Stage-B1 minion art mapping: MINION entities resolve to the shared
// authored meshes with per-team trim. Pure mapping, EditMode-safe.
using NUnit.Framework;
using UnityEngine;

namespace AetherGame.Tests
{
    public class MinionArtTests
    {
        [Test]
        public void Melee_ResolvesWithBlueTrim()
        {
            MinionArt.Spec spec;
            Assert.IsTrue(MinionArt.TrySpec("MELEE", "BLUE", out spec));
            Assert.AreEqual("Env/unit-minion-melee", spec.resource);
            Assert.AreEqual(new Color(0.23f, 0.51f, 0.96f), spec.trimColor);
        }

        [Test]
        public void Ranged_ResolvesWithRedTrim()
        {
            MinionArt.Spec spec;
            Assert.IsTrue(MinionArt.TrySpec("RANGED", "RED", out spec));
            Assert.AreEqual("Env/unit-minion-ranged", spec.resource);
            Assert.AreEqual(new Color(0.94f, 0.27f, 0.27f), spec.trimColor);
        }

        [Test]
        public void MissingType_DefaultsToMelee()
        {
            MinionArt.Spec spec;
            Assert.IsTrue(MinionArt.TrySpec(null, "BLUE", out spec));
            Assert.AreEqual("Env/unit-minion-melee", spec.resource);
        }

        [Test]
        public void UnknownType_KeepsCapsuleFallback()
        {
            MinionArt.Spec spec;
            Assert.IsFalse(MinionArt.TrySpec("SIEGE", "BLUE", out spec));
        }

        [Test]
        public void UnknownTeam_GetsNeutralTrim()
        {
            Assert.AreEqual(new Color(0.55f, 0.55f, 0.58f), MinionArt.TrimColorFor("NEUTRAL"));
        }
    }
}
