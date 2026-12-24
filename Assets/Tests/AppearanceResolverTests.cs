// D28.2 light EditMode tests: appearance path resolution only (no scene,
// no rendering). Runs in batchmode with -nographics.
using NUnit.Framework;

namespace AetherGame.Tests
{
    public class AppearanceResolverTests
    {
        [Test]
        public void NormalizeRace_UnknownBecomesHuman()
        {
            Assert.AreEqual("human", AppearanceResolver.NormalizeRace(null));
            Assert.AreEqual("human", AppearanceResolver.NormalizeRace(""));
            Assert.AreEqual("human", AppearanceResolver.NormalizeRace("bogus"));
            Assert.AreEqual("elf", AppearanceResolver.NormalizeRace("elf"));
            Assert.AreEqual("astral", AppearanceResolver.NormalizeRace("astral"));
        }

        [Test]
        public void ModelCandidates_HumanIsBaseOnly()
        {
            var paths = AppearanceResolver.ModelCandidates("valkyrie", "human");
            Assert.AreEqual(1, paths.Length);
            Assert.AreEqual("Heroes/Valkyrie/RFA_Model", paths[0]);
        }

        [Test]
        public void ModelCandidates_RaceVariantFirstThenBase()
        {
            var paths = AppearanceResolver.ModelCandidates("valkyrie", "elf");
            Assert.AreEqual(2, paths.Length);
            Assert.AreEqual("Heroes/Valkyrie/Elf/RFA_Model", paths[0]);
            Assert.AreEqual("Heroes/Valkyrie/RFA_Model", paths[1]);
        }

        [Test]
        public void ModelCandidates_UnknownHeroDefaultsValkyrie()
        {
            var paths = AppearanceResolver.ModelCandidates(null, null);
            Assert.AreEqual("Heroes/Valkyrie/RFA_Model", paths[0]);
        }
    }
}
