// D3 client capability: snapshot economy/ward parsing, XP curve vs
// golden vectors, shop detail formatting. Pure JSON + math.
using NUnit.Framework;

namespace AetherGame.Tests
{
    public class ShopClientTests
    {
        private const string SnapJson = @"{
            ""entities"": [{
                ""id"": ""c1"", ""type"": ""CHAMPION"", ""team"": ""BLUE"",
                ""gold"": 500, ""xp"": 120,
                ""items"": [{ ""id"": ""dagger"", ""name"": ""Dagger"", ""description"": ""Fast blade."",
                    ""icon"": ""Sword"", ""cost"": 300, ""category"": ""Attack"", ""tier"": ""basic"",
                    ""stats"": { ""damage"": 12 }, ""buildsFrom"": [], ""unique"": false }],
                ""itemCooldowns"": [], ""wardReadyAt"": 0
            }],
            ""wards"": [{ ""id"": ""w1"", ""x"": 1500, ""y"": 1000, ""team"": ""BLUE"",
                ""fromId"": ""c1"", ""placedAt"": 1000, ""expiresAt"": 121000 }],
            ""gameState"": ""playing""
        }";

        [Test]
        public void Snapshot_ParsesEconomyAndWards()
        {
            var snap = UnityEngine.JsonUtility.FromJson<AetherNet.SnapshotData>(SnapJson);
            Assert.IsNotNull(snap);
            Assert.AreEqual(1, snap.entities.Length);
            var me = snap.entities[0];
            Assert.AreEqual(500, me.gold);
            Assert.AreEqual(120, me.xp);
            Assert.IsNotNull(me.items);
            Assert.AreEqual(1, me.items.Length);
            Assert.AreEqual("dagger", me.items[0].id);
            Assert.AreEqual(300, me.items[0].cost);
            Assert.IsNotNull(me.items[0].stats);
            Assert.AreEqual(12f, me.items[0].stats.damage);
            Assert.IsNotNull(snap.wards);
            Assert.AreEqual(1, snap.wards.Length);
            Assert.AreEqual("w1", snap.wards[0].id);
            Assert.AreEqual(1500f, snap.wards[0].x);
        }

        [Test]
        public void Snapshot_MissingEconomyStaysNullSafe()
        {
            var snap = UnityEngine.JsonUtility.FromJson<AetherNet.SnapshotData>(
                @"{ ""entities"": [{ ""id"": ""c1"" }], ""gameState"": ""playing"" }");
            Assert.IsNotNull(snap.entities[0]);
            Assert.IsNull(snap.entities[0].items);
            Assert.IsNull(snap.wards);
        }

        [Test]
        public void XpCurve_MatchesGoldenVectors()
        {
            Assert.AreEqual(380, UI.UiFormat.XpForNext(1));
            Assert.AreEqual(780, UI.UiFormat.XpForNext(5));
            Assert.AreEqual(1280, UI.UiFormat.XpForNext(10));
            Assert.AreEqual(1980, UI.UiFormat.XpForNext(17));
            Assert.AreEqual("120 / 980 XP", UI.UiFormat.XpText(120, 7));
        }

        [Test]
        public void IntentPayloads_MatchServerShapes()
        {
            // Exact shapes the server parses (engine.applyInput + socket.ts).
            var up = new AetherNet.GameInputData { type = "UPGRADE_ABILITY" };
            up.data.key = "valk_q";
            StringAssert.Contains("\"key\":\"valk_q\"", UnityEngine.JsonUtility.ToJson(up));
            var buy = new AetherNet.GameInputData { type = "BUY_ITEM" };
            buy.data.itemId = "dagger";
            StringAssert.Contains("\"itemId\":\"dagger\"", UnityEngine.JsonUtility.ToJson(buy));
            var sell = new AetherNet.GameInputData { type = "SELL_ITEM" };
            sell.data.itemIndex = 0;
            StringAssert.Contains("\"itemIndex\":0", UnityEngine.JsonUtility.ToJson(sell));
            var use = new AetherNet.GameInputData { type = "USE_ITEM" };
            use.data.slot = 2;
            StringAssert.Contains("\"slot\":2", UnityEngine.JsonUtility.ToJson(use));
            var ward = new AetherNet.GameInputData { type = "WARD" };
            ward.data.x = 1500f; ward.data.y = 1000f; ward.data.isWorld = true;
            string wj = UnityEngine.JsonUtility.ToJson(ward);
            StringAssert.Contains("\"x\":1500", wj);
            StringAssert.Contains("\"isWorld\":true", wj);
        }

        [Test]
        public void ItemDetail_FormatsStatsAndFlags()
        {
            var item = new AetherNet.ItemDto {
                id = "dagger", name = "Dagger", description = "Fast blade.",
                cost = 300, category = "Attack", tier = "basic",
                stats = new AetherNet.ItemStatsDto { damage = 12f, attackSpeed = 0.15f },
                buildsFrom = new string[] { "blade" }, unique = true,
            };
            string detail = UI.UiFormat.ItemDetail(item);
            StringAssert.Contains("Dagger", detail);
            StringAssert.Contains("300g", detail);
            StringAssert.Contains("+12 damage", detail);
            StringAssert.Contains("+0.15 attack speed", detail);
            StringAssert.Contains("Builds from: blade", detail);
            StringAssert.Contains("UNIQUE", detail);
            Assert.AreEqual("Select an item.", UI.UiFormat.ItemDetail(null));
        }
    }
}
