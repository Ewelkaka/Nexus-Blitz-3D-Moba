// Pure hardware → tier assessment (injectable values, EditMode-safe).
// Mirrors the web scoring philosophy: no single signal decides —
// software rasterizers short-circuit to LOW, then VRAM/RAM/cores and
// ancient-GPU names combine. Unknown hardware degrades to MEDIUM.
using System;

namespace AetherGame
{
    public static class DeviceCapabilities
    {
        private static readonly string[] SoftwarePatterns = {
            "swiftshader", "llvmpipe", "softpipe", "basic render driver",
            "software", "gdi generic",
        };

        private static readonly string[] AncientPatterns = {
            "gt 5", "gtx 5", "gt 4", "gtx 4", "geforce 8", "geforce 9",
            "radeon hd 4", "radeon hd 5", "radeon hd 6",
            "hd graphics 2000", "hd graphics 3000",
            "intel gma", "mali-4", "adreno 2", "adreno 3",
        };

        private static readonly string[] IntegratedPatterns = {
            "intel iris", "intel uhd", "intel hd", "vega 8", "vega 11",
        };

        private static readonly string[] MobilePatterns = {
            "mali", "adreno", "powervr",
        };

        private static bool Matches(string name, string[] patterns)
        {
            if (string.IsNullOrEmpty(name)) return false;
            string h = name.ToLowerInvariant();
            foreach (var p in patterns) {
                if (h.Contains(p)) return true;
            }
            return false;
        }

        // gpuMemoryMB/systemMemoryMB <= 0 and processorCount <= 0 mean unknown.
        public static QualityTier Assess(string gpuName, int gpuMemoryMB, int processorCount, int systemMemoryMB)
        {
            if (Matches(gpuName, SoftwarePatterns)) return QualityTier.LOW;

            int score = 40;
            if (gpuMemoryMB > 0) {
                if (gpuMemoryMB > 4096) score += 20;
                else if (gpuMemoryMB > 2048) score += 10;
                else if (gpuMemoryMB <= 512) score -= 20;
                else if (gpuMemoryMB <= 2048) score -= 5;
            }
            if (systemMemoryMB > 0) {
                if (systemMemoryMB >= 16384) score += 15;
                else if (systemMemoryMB >= 8192) score += 5;
                else if (systemMemoryMB < 4096) score -= 15;
            }
            if (processorCount > 0) {
                if (processorCount >= 8) score += 10;
                else if (processorCount < 4) score -= 10;
            }
            // 2010-era GPUs never qualify above LOW, whatever the RAM says.
            if (Matches(gpuName, AncientPatterns)) score = Math.Min(score, 31);
            if (Matches(gpuName, IntegratedPatterns)) score = Math.Min(score, 74);
            if (Matches(gpuName, MobilePatterns)) score = Math.Min(score, 54);

            if (score >= 75) return QualityTier.ULTRA;
            if (score >= 55) return QualityTier.HIGH;
            if (score >= 32) return QualityTier.MEDIUM;
            return QualityTier.LOW;
        }

        public static QualityTier AssessLive()
        {
            return Assess(
                UnityEngine.SystemInfo.graphicsDeviceName,
                UnityEngine.SystemInfo.graphicsMemorySize,
                UnityEngine.SystemInfo.processorCount,
                UnityEngine.SystemInfo.systemMemorySize);
        }
    }
}
