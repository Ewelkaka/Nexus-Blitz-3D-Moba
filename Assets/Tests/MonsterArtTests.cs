// Stage-B3 monster art mapping: radius-derived variants (SMALL 20 /
// LARGE 35 / ELITE 45), BOSS by type. Pure mapping, EditMode-safe.
using NUnit.Framework;

namespace AetherGame.Tests
{
    public class MonsterArtTests
    {
        [Test]
        public void Boss_ResolvesByType()
        {
            string resource;
            Assert.IsTrue(MonsterArt.TrySpec("BOSS", 60f, out resource));
            Assert.AreEqual("Env/unit-boss", resource);
        }

        [Test]
        public void MonsterVariants_ResolveByRadius()
        {
            string small, large, elite;
            Assert.IsTrue(MonsterArt.TrySpec("MONSTER", 20f, out small));
            Assert.IsTrue(MonsterArt.TrySpec("MONSTER", 35f, out large));
            Assert.IsTrue(MonsterArt.TrySpec("MONSTER", 45f, out elite));
            Assert.AreEqual("Env/unit-monster-small", small);
            Assert.AreEqual("Env/unit-monster-large", large);
            Assert.AreEqual("Env/unit-monster-elite", elite);
        }

        [Test]
        public void UnknownType_KeepsSphereFallback()
        {
            string resource;
            Assert.IsFalse(MonsterArt.TrySpec("MINION", 15f, out resource));
            Assert.IsFalse(MonsterArt.TrySpec(null, 20f, out resource));
        }
    }
}
