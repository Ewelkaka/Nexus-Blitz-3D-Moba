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
