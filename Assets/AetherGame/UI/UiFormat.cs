// Pure UI formatting + mapping (EditMode-tested). Mirrors the IMGUI
// math exactly (score sums, cooldown sweep, minimap projection) so the
// uGUI migration changes presentation, never numbers.
using System.Collections.Generic;
using UnityEngine;

namespace AetherGame.UI
{
    public static class UiFormat
    {
        public static float Frac(float v, float max)
        {
            return max > 0f ? Mathf.Clamp01(v / max) : 0f;
        }

        public static string HpText(float hp, float max)
        {
            return $"{hp:0}/{max:0}";
        }

        public static string MpText(float mana, float max)
        {
            return $"{mana:0}/{max:0}";
        }

        public static string Kda(int k, int d, int a)
        {
            return $"{k}/{d}/{a}";
        }

        public static string HeroLine(string heroId, int level, int k, int d, int a, int sp)
        {
            return $"{heroId} lv{level}  K/D/A {Kda(k, d, a)}  SP:{sp}";
        }

        // Remaining cooldown fraction 1→0 (matches SliceUI sweep).
        public static float CdFraction(float sentAt, float total, float now)
        {
            if (total <= 0f) return 0f;
            return Mathf.Clamp01(1f - (now - sentAt) / total);
        }

        public static string CdText(float frac, float total)
        {
            // Invariant decimal point (locales like pl-PL print "3,0s").
            return frac > 0f
                ? (frac * total).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "s"
                : "";
        }

        public static void TeamScore(IEnumerable<AetherNet.EntityDto> entities, out int blue, out int red)
        {
            blue = 0;
            red = 0;
            if (entities == null) return;
            foreach (var e in entities) {
                if (e == null || e.type != "CHAMPION") continue;
                if (e.team == "BLUE") blue += e.kills;
                else if (e.team == "RED") red += e.kills;
            }
        }

        public static string ScoreLine(int blue, int red)
        {
            return $"BLUE {blue} — {red} RED";
        }

        // World (3000x2000) → minimap-local point, y-up from the
        // bottom-left anchor (uGUI convention; IMGUI measured y-down, so
        // this is the vertical mirror of the old formula — same on map).
        public static Vector2 MinimapPos(float x, float y, float w, float h)
        {
            return new Vector2((x / 3000f) * w, (y / 2000f) * h);
        }

        public static float DotSize(string type)
        {
            return type == "CHAMPION" ? 7f : type == "MINION" ? 3f : 5f;
        }

        public static string PortraitLetter(string heroId)
        {
            if (string.IsNullOrEmpty(heroId)) return "?";
            return heroId.Substring(0, 1).ToUpperInvariant();
        }
    }
}
