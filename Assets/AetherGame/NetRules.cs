// Pure C# mirrors of server rules (game/engine.ts, game/progression.ts,
// game/netfilter.ts). Used by parity tests AND future client prediction.
// No Unity dependencies: plain C# so the same file compiles anywhere.
using System.Collections.Generic;

namespace AetherGame
{
    public static class NetRules
    {
        public struct DamageResult
        {
            public float damage;
            public bool crit;
            public bool blocked;
            public bool dodged;
        }

        // Mirror of GameEngine.resolveHit. random01 replaces Math.random
        // (tests pass fixed rolls; production passes a real roll).
        public static DamageResult ResolveHit(
            float @base, string dtype,
            float armor, float mr,
            bool blockActive, float blockAmount,
            bool shieldActive, bool dodgeActive,
            bool allowCrit, bool evadable,
            float critChance, float critMult, float random01)
        {
            if (evadable && dodgeActive) {
                return new DamageResult { damage = 0f, dodged = true };
            }
            float damage = @base;
            bool crit = false;
            if (allowCrit && critChance > 0f && random01 < System.Math.Min(System.Math.Max(critChance, 0f), 1f)) {
                damage *= critMult;
                crit = true;
            }
            if (dtype == "PHYSICAL" && armor > 0f) damage *= 100f / (100f + armor);
            else if (dtype == "MAGICAL" && mr > 0f) damage *= 100f / (100f + mr);
            bool blocked = false;
            if (blockActive && blockAmount > 0f) {
                damage *= 1f - System.Math.Min(0.9f, blockAmount);
                blocked = true;
            }
            if (shieldActive) damage *= 0.5f;
            return new DamageResult { damage = damage, crit = crit, blocked = blocked };
        }

        public const int MaxLevel = 18;
        public static readonly int[] UltLevels = { 6, 11, 16 };

        public static int XpForNextLevel(int level)
        {
            return 280 + level * 100;
        }

        public static float AbilityValue(float baseValue, float perLevel, int level)
        {
            if (level <= 0) return 0f;
            return baseValue + perLevel * (level - 1);
        }

        public static string UpgradeBlockReason(string slot, int level, int maxLevel, int skillPoints, int heroLevel)
        {
            if (level >= maxLevel) return "Max level";
            if (skillPoints <= 0) return "No skill points";
            if (slot == "R") {
                int req = UltLevels[System.Math.Min(level, UltLevels.Length - 1)];
                if (heroLevel < req) return "Requires level " + req;
            }
            return null;
        }

        // Mirror of game/netfilter.ts entityVisibleTo (stringly-typed entity).
        public static bool EntityVisibleTo(
            string id, string type, string team, float x, float y, bool isDead,
            string viewerId, float vx, float vy, float visionRange)
        {
            if (id == viewerId) return true;
            if (isDead) return true;
            if (type == "TOWER" || type == "NEXUS" || type == "INHIBITOR" || type == "TERRAIN") return true;
            float r = System.Math.Max(System.Math.Max(visionRange, 800f) + 250f, 1000f);
            float dx = x - vx;
            float dy = y - vy;
            return dx * dx + dy * dy <= r * r;
        }

        // Camera target clamp: keep the follow point over playable ground
        // with a margin so the view never fills with void. Map 3000x2000.
        public static float[] ClampToArena(float x, float z, float margin)
        {
            float minX = 0f + margin;
            float maxX = 3000f - margin;
            float minZ = 0f + margin;
            float maxZ = 2000f - margin;
            if (minX > maxX) { minX = 1500f; maxX = 1500f; }
            if (minZ > maxZ) { minZ = 1000f; maxZ = 1000f; }
            float cx = x < minX ? minX : (x > maxX ? maxX : x);
            float cz = z < minZ ? minZ : (z > maxZ ? maxZ : z);
            return new float[] { cx, cz };
        }

        // End-of-match pose: winners celebrate, everyone else keeps playing.
        public static string VictoryPose(string clientPhase, string winner, string myTeam)
        {
            if (clientPhase == "Over" && !string.IsNullOrEmpty(winner)
                && !string.IsNullOrEmpty(myTeam) && winner == myTeam) {
                return "Victory";
            }
            return null;
        }

        // Mirror of the wave-formation slot table (game/engine.ts createMinion).
        public static readonly Dictionary<int, float[]> FormationSlots = new Dictionary<int, float[]> {
            { 0, new float[] { -34f, 0f } },
            { 1, new float[] { 0f, 25f } },
            { 2, new float[] { 34f, 25f } },
            { 3, new float[] { 0f, 60f } },
        };

        // View interpolation (mirrors the web client): snap on teleport /
        // respawn, otherwise exponential approach toward the server position.
        public const float InterpSnapDistance = 600f;
        public const float InterpRate = 10f;

        public static bool ShouldSnap(float distance)
        {
            return distance > InterpSnapDistance;
        }

        public static float InterpFactor(float deltaTime)
        {
            if (deltaTime <= 0f) return 0f;
            float k = deltaTime * InterpRate;
            return k > 1f ? 1f : k;
        }

    }
}
