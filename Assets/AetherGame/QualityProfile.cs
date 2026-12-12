// Shared quality tiers + Unity quality-level mapping. Tier ids match
// the web client exactly (LOW/MEDIUM/HIGH/ULTRA). Levels refer to the
// built-in ProjectSettings/QualitySettings.asset order:
// 0 Very Low, 1 Low, 2 Medium, 3 High, 4 Very High, 5 Ultra.
using UnityEngine;

namespace AetherGame
{
    public enum QualityTier
    {
        LOW = 0,
        MEDIUM = 1,
        HIGH = 2,
        ULTRA = 3,
    }

    public static class QualityProfile
    {
        public struct Entry
        {
            public int qualityLevel;
            public string levelName;
        }

        public static Entry For(QualityTier tier)
        {
            switch (tier) {
                case QualityTier.LOW: return new Entry { qualityLevel = 1, levelName = "Low" };
                case QualityTier.MEDIUM: return new Entry { qualityLevel = 2, levelName = "Medium" };
                case QualityTier.HIGH: return new Entry { qualityLevel = 3, levelName = "High" };
                default: return new Entry { qualityLevel = 5, levelName = "Ultra" };
            }
        }

        public static void Apply(QualityTier tier)
        {
            var e = For(tier);
            QualitySettings.SetQualityLevel(e.qualityLevel, true);
        }
    }
}
