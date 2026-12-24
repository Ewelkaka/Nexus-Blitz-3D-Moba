// D28.2 appearance path resolution (Unity side of Hero + Race).
// Pure path logic, safe without any assets on disk: a validated variant
// under Heroes/<Hero>/<Race>/RFA_Model wins when it exists (Resources.Load
// non-null check is the caller's); otherwise the hero's base model path.
// Race normalization mirrors the web resolver (game/sparkAssets.ts):
// unknown/missing race -> "human". No gameplay fields are involved.
namespace AetherGame
{
    public static class AppearanceResolver
    {
        public static string NormalizeRace(string raceId)
        {
            switch (raceId)
            {
                case "human":
                case "elf":
                case "dwarf":
                case "orc":
                case "astral":
                    return raceId;
                default:
                    return "human";
            }
        }

        // Candidate Resources paths in priority order: race variant, then base.
        public static string[] ModelCandidates(string heroId, string raceId)
        {
            var hero = string.IsNullOrEmpty(heroId) ? "Valkyrie" : Capitalize(heroId);
            var race = NormalizeRace(raceId);
            if (race == "human")
            {
                return new[] { $"Heroes/{hero}/RFA_Model" };
            }
            return new[]
            {
                $"Heroes/{hero}/{Capitalize(race)}/RFA_Model",
                $"Heroes/{hero}/RFA_Model",
            };
        }

        private static string Capitalize(string s) =>
            string.IsNullOrEmpty(s) ? s : char.ToUpperInvariant(s[0]) + s.Substring(1);
    }
}
