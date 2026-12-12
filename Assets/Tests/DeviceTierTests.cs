// DeviceTier mapping: hardware assessment + quality-level table.
// Pure functions, EditMode-safe (no SystemInfo dependency).
using NUnit.Framework;
using UnityEngine;

namespace AetherGame.Tests
{
    public class DeviceTierTests
    {
        [Test]
        public void SoftwareGL_AlwaysLow()
        {
            Assert.AreEqual(QualityTier.LOW,
                DeviceCapabilities.Assess("SwiftShader Device", 8192, 16, 32768));
            Assert.AreEqual(QualityTier.LOW,
                DeviceCapabilities.Assess("llvmpipe (LLVM 15)", 8192, 16, 32768));
        }

        [Test]
        public void AncientGpu_CappedAtLow()
        {
            Assert.AreEqual(QualityTier.LOW,
                DeviceCapabilities.Assess("GeForce GT 520", 2048, 4, 8192));
            Assert.AreEqual(QualityTier.LOW,
                DeviceCapabilities.Assess("ATI Radeon HD 5450", 1024, 4, 8192));
        }

        [Test]
        public void ModernHardware_ScalesUp()
        {
            Assert.AreEqual(QualityTier.ULTRA,
                DeviceCapabilities.Assess("NVIDIA GeForce RTX 4070", 12288, 12, 32768));
            Assert.AreEqual(QualityTier.HIGH,
                DeviceCapabilities.Assess("Intel Iris Xe Graphics", 4096, 8, 16384));
        }

        [Test]
        public void UnknownHardware_DegradesToMedium()
        {
            Assert.AreEqual(QualityTier.MEDIUM,
                DeviceCapabilities.Assess("", 0, 0, 0));
            Assert.AreEqual(QualityTier.MEDIUM,
                DeviceCapabilities.Assess(null, -1, -1, -1));
        }

        [Test]
        public void WeakSpecs_DegradeToLow()
        {
            Assert.AreEqual(QualityTier.LOW,
                DeviceCapabilities.Assess("Mali-G52", 0, 4, 2048));
        }

        private static int Feed(GovernorCore g, float dt, float t0, int n, int current, int ceiling)
        {
            int last = -1;
            for (int i = 0; i < n; i++) {
                int r = g.Push(dt, t0 + i * dt, current, ceiling);
                if (r >= 0) last = r;
            }
            return last;
        }

        [Test]
        public void Governor_SustainedLowFps_StepsDownOnce()
        {
            var g = new GovernorCore();
            int r = Feed(g, 0.05f, 100f, GovernorCore.WindowFrames, 2, 3); // 20fps
            Assert.AreEqual(1, r);
            // Cooldown blocks an immediate second step.
            int r2 = Feed(g, 0.05f, 101f, GovernorCore.WindowFrames, 1, 3);
            Assert.AreEqual(-1, r2);
        }

        [Test]
        public void Governor_SustainedHighFps_StepsUpToCeiling()
        {
            var g = new GovernorCore();
            int r = Feed(g, 0.01f, 100f, GovernorCore.WindowFrames * 3, 1, 2); // 100fps
            Assert.AreEqual(2, r);
            int r2 = Feed(g, 0.01f, 200f, GovernorCore.WindowFrames * 3, 2, 2);
            Assert.AreEqual(-1, r2); // never above ceiling
        }

        [Test]
        public void Governor_Oscillation_SwitchesAtMostOnce()
        {
            var g = new GovernorCore();
            int cur = 1;
            int switches = 0;
            float t = 100f;
            for (int w = 0; w < 8; w++) {
                float dt = w % 2 == 0 ? 0.05f : 0.01f; // alternate 20fps / 100fps
                for (int i = 0; i < GovernorCore.WindowFrames; i++) {
                    int r = g.Push(dt, t + i * dt, cur, 3);
                    if (r >= 0) { switches++; cur = r; }
                }
                t += 1f;
            }
            Assert.LessOrEqual(switches, 1, "switches=" + switches);
        }

        [Test]
        public void Governor_IgnoresHitchesAndFloor()
        {
            var g = new GovernorCore();
            Assert.AreEqual(-1, g.Push(5f, 100f, 2, 3)); // pause-length gap
            Assert.AreEqual(-1, g.Push(0f, 100f, 2, 3)); // zero delta
            var g2 = new GovernorCore();
            int r = Feed(g2, 0.05f, 100f, GovernorCore.WindowFrames, 0, 3);
            Assert.AreEqual(-1, r); // already at floor
        }

        [Test]
        public void ProfileTable_MapsToBuiltInLevels()
        {
            Assert.AreEqual(1, QualityProfile.For(QualityTier.LOW).qualityLevel);
            Assert.AreEqual(2, QualityProfile.For(QualityTier.MEDIUM).qualityLevel);
            Assert.AreEqual(3, QualityProfile.For(QualityTier.HIGH).qualityLevel);
            Assert.AreEqual(5, QualityProfile.For(QualityTier.ULTRA).qualityLevel);
            Assert.AreEqual("Ultra", QualityProfile.For(QualityTier.ULTRA).levelName);
        }
    }
}
