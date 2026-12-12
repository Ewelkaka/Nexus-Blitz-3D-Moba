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

        // Remaining cooldown fraction 1→0. Server cooldowns are
        // MILLISECONDS (web divides by 1000); sent/now are client seconds.
        // (The old IMGUI sweep mixed the two and never visibly moved.)
        public static float CdFraction(float sentSec, float totalMs, float nowSec)
        {
            if (totalMs <= 0f) return 0f;
            return Mathf.Clamp01(1f - (nowSec - sentSec) * 1000f / totalMs);
        }

        public static string CdText(float frac, float totalMs)
        {
            // Invariant decimal point (locales like pl-PL print "3,0s").
            if (frac <= 0f) return "";
            float secs = frac * totalMs / 1000f;
            return secs.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture) + "s";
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

        // XP curve mirror (game/progression.ts: 280 + level*100; golden vectors).
        public static int XpForNext(int level)
        {
            return 280 + level * 100;
        }

        public static string XpText(int xp, int level)
        {
            return $"{xp} / {XpForNext(level)} XP";
        }

        public static string ItemDetail(AetherNet.ItemDto item)
        {
            if (item == null) return "Select an item.";
            var sb = new System.Text.StringBuilder();
            sb.AppendLine(item.name);
            sb.AppendLine($"{item.cost}g · {item.category} · {item.tier}");
            sb.AppendLine(item.description ?? "");
            var s = item.stats;
            if (s != null) {
                AppendStat(sb, s.damage, "damage");
                AppendStat(sb, s.health, "health");
                AppendStat(sb, s.armor, "armor");
                AppendStat(sb, s.magicResistance, "magic resist");
                AppendStat(sb, s.maxMana, "mana");
                AppendStat(sb, s.abilityPower, "ability power");
                AppendStat(sb, s.attackSpeed, "attack speed");
                AppendStat(sb, s.moveSpeed, "move speed");
                AppendStat(sb, s.critChance, "crit chance");
                AppendStat(sb, s.critDamage, "crit damage");
                AppendStat(sb, s.healthRegen, "HP regen");
                AppendStat(sb, s.manaRegen, "mana regen");
                AppendStat(sb, s.cooldownReduction, "CDR");
            }
            if (item.buildsFrom != null && item.buildsFrom.Length > 0) {
                sb.Append("Builds from: ").AppendLine(string.Join(", ", item.buildsFrom));
            }
            if (item.unique) sb.AppendLine("UNIQUE");
            if (item.active != null) {
                sb.AppendLine($"ACTIVE: {item.active.name} — {item.active.description}");
            }
            return sb.ToString();
        }

        private static void AppendStat(System.Text.StringBuilder sb, float v, string name)
        {
            if (Mathf.Abs(v) > 0.0001f) {
                sb.Append("+").Append(v.ToString("0.###", System.Globalization.CultureInfo.InvariantCulture));
                sb.Append(' ').AppendLine(name);
            }
        }
    }
}
