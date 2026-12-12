// Parity tests: the SAME golden vectors (contracts/v1/vectors, copied to
// Assets/Tests/Vectors) executed against the C# rule mirrors. Run in the
// Unity editor (Test Runner) or headless: unity test <project>.
using System;
using NUnit.Framework;
using UnityEngine;
using AetherNet;
#if UNITY_EDITOR
using UnityEditor;
#endif

namespace AetherGame.Tests
{
    [Serializable] internal class DamageTarget { public float armor; public float magicResistance; public float blockUntilOffset; public float blockAmount; public float shieldEndOffset; public float dodgeEvadeOffset; }
    [Serializable] internal class DamageExpect { public float damage; public bool crit; public bool blocked; public bool dodged; }
    [Serializable] internal class DamageCase { public string name; public float @base; public string dtype; public bool allowCrit; public bool evadable; public DamageTarget target; public DamageExpect expect; }
    [Serializable] internal class DamageFile { public int version; public float timeBase; public DamageCase[] cases; }

    [Serializable] internal class XpRow { public int level; public int xp; }
    [Serializable] internal class GrowthRow { public string @class; public float hp; public float mana; public float ad; public float @as; public float armor; public float mr; public float ap; }
    [Serializable] internal class ProgressionFile { public int version; public int maxLevel; public XpRow[] xpForNextLevel; public int[] ultLevels; public GrowthRow[] growth; }

    [Serializable] internal class ValueCase { public float @base; public float perLevel; public int level; public float value; public float next; }
    [Serializable] internal class UpgradeCase { public string name; public string slot; public int maxLevel; public int level; public int skillPoints; public int heroLevel; public bool ok; public string reason; }
    [Serializable] internal class AbilitiesFile { public int version; public ValueCase[] valueCases; public UpgradeCase[] upgradeCases; }

    [Serializable] internal class DraftOp { public string op; public string heroId; public float rng; }
    [Serializable] internal class DraftLock { public string heroId; public string team; public string owner; public int slotIndex; }
    [Serializable] internal class DraftFile { public int version; public DraftLock[] expectLocks; public bool expectComplete; }

    [Serializable] internal class FormationSlot { public int slot; public float lateral; public float back; }
    [Serializable] internal class FormationFile { public int version; public FormationSlot[] slots; public float minionDiameter; }

    public class ContractParityTests
    {
        private static string LoadVector(string name)
        {
#if UNITY_EDITOR
            var asset = AssetDatabase.LoadAssetAtPath<TextAsset>("Assets/Tests/Vectors/" + name + ".json");
            Assert.IsNotNull(asset, "missing vector " + name);
            return asset.text;
#else
            throw new InvalidOperationException("vector tests run in the editor");
#endif
        }

        [Test]
        public void Damage_VectorsMatchServerRules()
        {
            var file = JsonUtility.FromJson<DamageFile>(LoadVector("damage"));
            Assert.AreEqual(1, file.version);
            foreach (var c in file.cases) {
                // Offsets are now-relative in the vectors: only future ones apply.
                bool block = c.target.blockAmount > 0f && c.target.blockUntilOffset > 0f;
                bool shield = c.target.shieldEndOffset > 0f;
                bool dodge = c.target.dodgeEvadeOffset > 0f;
                var r = NetRules.ResolveHit(c.@base, c.dtype,
                    c.target.armor, c.target.magicResistance,
                    block, c.target.blockAmount, shield, dodge,
                    c.allowCrit, c.evadable, 0f, 2f, 0.5f);
                Assert.AreEqual(c.expect.damage, r.damage, 1e-4f, c.name);
                Assert.AreEqual(c.expect.crit, r.crit, c.name);
                Assert.AreEqual(c.expect.blocked, r.blocked, c.name);
                Assert.AreEqual(c.expect.dodged, r.dodged, c.name);
            }
        }

        [Test]
        public void Progression_VectorsMatchServerRules()
        {
            var file = JsonUtility.FromJson<ProgressionFile>(LoadVector("progression"));
            Assert.AreEqual(NetRules.MaxLevel, file.maxLevel);
            CollectionAssert.AreEqual(NetRules.UltLevels, file.ultLevels);
            foreach (var row in file.xpForNextLevel) {
                Assert.AreEqual(row.xp, NetRules.XpForNextLevel(row.level), "xp L" + row.level);
            }
        }

        [Test]
        public void Abilities_ValueAndUpgradeRules()
        {
            var file = JsonUtility.FromJson<AbilitiesFile>(LoadVector("abilities"));
            foreach (var c in file.valueCases) {
                Assert.AreEqual(c.value, NetRules.AbilityValue(c.@base, c.perLevel, c.level), 1e-6f);
            }
            foreach (var c in file.upgradeCases) {
                string reason = NetRules.UpgradeBlockReason(c.slot, c.level, c.maxLevel, c.skillPoints, c.heroLevel);
                Assert.AreEqual(c.ok, reason == null, c.name);
                if (!c.ok) Assert.AreEqual(c.reason, reason, c.name);
            }
        }

        [Test]
        public void Draft_PracticeOrder()
        {
            // Structural gate: the practice draft shape the slice implements.
            var file = JsonUtility.FromJson<DraftFile>(LoadVector("draft"));
            Assert.IsTrue(file.expectComplete);
            Assert.AreEqual(2, file.expectLocks.Length);
            Assert.AreEqual("valkyrie", file.expectLocks[0].heroId);
            Assert.AreEqual("BLUE", file.expectLocks[0].team);
            Assert.AreEqual("RED", file.expectLocks[1].team);
        }

        [Test]
        public void Formation_SlotTableAndNoOverlap()
        {
            var file = JsonUtility.FromJson<FormationFile>(LoadVector("formation"));
            foreach (var s in file.slots) {
                Assert.IsTrue(NetRules.FormationSlots.ContainsKey(s.slot));
                var want = NetRules.FormationSlots[s.slot];
                Assert.AreEqual(s.lateral, want[0], 1e-6f);
                Assert.AreEqual(s.back, want[1], 1e-6f);
            }
            for (int i = 0; i < file.slots.Length; i++) {
                for (int j = i + 1; j < file.slots.Length; j++) {
                    float dx = file.slots[i].lateral - file.slots[j].lateral;
                    float dy = file.slots[i].back - file.slots[j].back;
                    Assert.GreaterOrEqual(Math.Sqrt(dx * dx + dy * dy), file.minionDiameter);
                }
            }
        }

        [Test]
        public void Interp_SnapFarLerpNear()
        {
            Assert.IsTrue(NetRules.ShouldSnap(601f));
            Assert.IsFalse(NetRules.ShouldSnap(600f));
            Assert.AreEqual(0f, NetRules.InterpFactor(0f));
            Assert.AreEqual(1f, NetRules.InterpFactor(1f));
            Assert.AreEqual(0.16f, NetRules.InterpFactor(0.016f), 1e-6f);
        }

        [Test]
        public void DisconnectReset_OnlyOutsideMatch()
        {
            foreach (var phase in new[] { "Connecting", "Lobby", "Draft", "Starting", "Over" }) {
                Assert.IsTrue(ConnectRules.ShouldResetToDisconnected(phase, false), phase);
                Assert.IsFalse(ConnectRules.ShouldResetToDisconnected(phase, true), phase);
            }
            Assert.IsFalse(ConnectRules.ShouldResetToDisconnected("InGame", false));
            Assert.IsFalse(ConnectRules.ShouldResetToDisconnected("Disconnected", false));
        }

        [Test]
        public void Valkyrie_ModelClipsAndGraph()
        {
            var model = Resources.Load<GameObject>("Heroes/Valkyrie/RFA_Model");
            var clips = Resources.LoadAll<AnimationClip>("Heroes/Valkyrie");
            if (model == null || clips == null || clips.Length == 0)
                Assert.Ignore("licensed RFA art not installed (see docs/PRIVATE_ART_SETUP.md)");
            Assert.IsNotNull(model, "RFA_Model in Resources");
            Assert.GreaterOrEqual(clips.Length, 7, "mapped clips present");
            foreach (var token in new[] { "combatidle", "runforward", "attack", "death", "takingdamage", "ability" }) {
                bool found = false;
                foreach (var c in clips) {
                    if (c != null && c.name != null && c.name.ToLowerInvariant().Contains(token)) { found = true; break; }
                }
                Assert.IsTrue(found, "clip token " + token);
            }
            var dto = new EntityDto { id = "test-hero", type = "CHAMPION", team = "BLUE", heroId = "valkyrie" };
            var go = HeroView.TrySpawn(dto);
            Assert.IsNotNull(go, "HeroView graph build");
            Assert.IsNotNull(go.GetComponent<Animator>(), "animator bound");
            Assert.IsNotNull(go.GetComponent<CapsuleCollider>(), "body collider");
            UnityEngine.Object.DestroyImmediate(go);
        }

        [Test]
        public void CameraClamp_StaysOverArena()
        {
            var inside = NetRules.ClampToArena(1500f, 1000f, 250f);
            Assert.AreEqual(1500f, inside[0]);
            Assert.AreEqual(1000f, inside[1]);
            var corner = NetRules.ClampToArena(-500f, 9999f, 250f);
            Assert.AreEqual(250f, corner[0]);
            Assert.AreEqual(1750f, corner[1]);
            var huge = NetRules.ClampToArena(10f, 10f, 5000f);
            Assert.AreEqual(1500f, huge[0]);
            Assert.AreEqual(1000f, huge[1]);
        }

        [Test]
        public void VictoryPose_WinnersOnlyOnOver()
        {
            Assert.AreEqual("Victory", NetRules.VictoryPose("Over", "BLUE", "BLUE"));
            Assert.IsNull(NetRules.VictoryPose("Over", "RED", "BLUE"));
            Assert.IsNull(NetRules.VictoryPose("InGame", "BLUE", "BLUE"));
            Assert.IsNull(NetRules.VictoryPose("Over", null, "BLUE"));
            Assert.IsNull(NetRules.VictoryPose("Over", "BLUE", null));
        }

        [Test]
        public void Json_MissingNestedObjectDefaults()
        {
            // PROVEN Unity behavior: absent nested objects deserialize as
            // default instances, NOT null. Never null-check DTO sub-objects
            // to detect absent keys; use scalars (target, isMoving) instead.
            var e = JsonUtility.FromJson<EntityDto>("{\"id\":\"x\",\"type\":\"CHAMPION\"}");
            Assert.IsNotNull(e.targetPosition);
            Assert.AreEqual(0f, e.targetPosition.x);
            Assert.IsNull(e.target);
        }

        [Test]
        public void Interest_EnemyFarHiddenStructuresVisible()
        {
            Assert.IsTrue(NetRules.EntityVisibleTo("me", "CHAMPION", "BLUE", 1500f, 1000f, false, "me", 1500f, 1000f, 800f));
            Assert.IsFalse(NetRules.EntityVisibleTo("f", "CHAMPION", "RED", 100f, 100f, false, "me", 1500f, 1000f, 800f));
            Assert.IsTrue(NetRules.EntityVisibleTo("t", "TOWER", "RED", 100f, 100f, false, "me", 1500f, 1000f, 800f));
            Assert.IsTrue(NetRules.EntityVisibleTo("d", "MINION", "RED", 100f, 100f, true, "me", 1500f, 1000f, 800f));
        }
    }
}
