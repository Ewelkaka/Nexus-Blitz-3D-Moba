// D3 UI + economy flows: synthetic snapshot drives (no backend) for
// shop/inventory/level-up/ward UI, plus debounce. Live roundtrip is in
// ShopLiveTests (needs the Node backend).
using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using AetherGame.UI;

namespace AetherGame.Tests.PlayMode
{
    public class ShopUiTests
    {
        private static AetherNet.EntityDto Champ(int gold, int sp, int qLevel)
        {
            return new AetherNet.EntityDto {
                id = "me", type = "CHAMPION", team = "BLUE", heroId = "valkyrie",
                pos = new AetherNet.Vec2 { x = 1500f, y = 1000f },
                health = 800f, maxHealth = 800f, mana = 200f, maxMana = 200f,
                level = 3, xp = 100, gold = gold, skillPoints = sp, isDead = false,
                items = new AetherNet.ItemDto[0],
                abilities = new AetherNet.AbilitySlots {
                    q = new AetherNet.AbilityStateDto {
                        level = qLevel, maxLevel = 5,
                        data = new AetherNet.AbilityDataDto { id = "valk_q", cooldown = 4f, manaCost = 50f },
                    },
                },
            };
        }

        private static void SetPhase(AetherNet.GameClient client, AetherNet.ClientPhase phase)
        {
            typeof(AetherNet.GameClient).GetProperty("Phase")
                .GetSetMethod(true).Invoke(client, new object[] { phase });
        }

        [UnityTest]
        public IEnumerator Shop_BuildsCatalogAndFilters()
        {
            var clientGo = new GameObject("TestClientS0");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            SetPhase(client, AetherNet.ClientPhase.InGame);
            var go = new GameObject("TestShop", typeof(RectTransform));
            var shop = go.AddComponent<ShopController>();
            shop.Build(go.transform);
            shop.SetOpen(true);
            yield return null;
            int total = ShopCatalog.Items.Count;
            Assert.Greater(total, 20, "catalog loaded, count=" + total);
            Assert.AreEqual(total, shop.RowCount, "one row per item");
            var attackBtn = GameObject.Find("TestShop/Shop/Card/Tabs/Tab_Attack")
                .GetComponent<UnityEngine.UI.Button>();
            attackBtn.onClick.Invoke();
            yield return null;
            int visible = 0;
            foreach (var item in ShopCatalog.Items) {
                if (item.category == "Attack") visible++;
            }
            int active = 0;
            foreach (Transform c in GameObject.Find("TestShop/Shop/Card/List/Content").transform) {
                if (c.gameObject.activeSelf) active++;
            }
            Assert.AreEqual(visible, active, "attack filter");
            Assert.Greater(active, 0, "non-empty category");
            Object.DestroyImmediate(go);
            Object.DestroyImmediate(clientGo);
        }

        [UnityTest]
        public IEnumerator Shop_BuyPendingConfirmsOnSnapshot()
        {
            var clientGo = new GameObject("TestClientS");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            var me = Champ(500, 0, 1);
            client.Entities[me.id] = me;
            typeof(AetherNet.GameClient).GetProperty("MyEntityId")
                .GetSetMethod(true).Invoke(client, new object[] { me.id });
            SetPhase(client, AetherNet.ClientPhase.InGame);
            var go = new GameObject("TestShop2", typeof(RectTransform));
            var shop = go.AddComponent<ShopController>();
            shop.Build(go.transform);
            shop.SetOpen(true);
            yield return null;
            // Select dagger row then BUY (no backend: emit is null-safe).
            var rowBtn = GameObject.Find("TestShop2/Shop/Card/List/Content/Item_dagger")
                .GetComponent<UnityEngine.UI.Button>();
            rowBtn.onClick.Invoke();
            var buy = GameObject.Find("TestShop2/Shop/Card/Buy")
                .GetComponent<UnityEngine.UI.Button>();
            buy.onClick.Invoke();
            Assert.AreEqual("buy", shop.PendingKind, "pending after click");
            // Authoritative confirm arrives: item present, gold moved.
            var confirmed = Champ(200, 0, 1);
            confirmed.items = new AetherNet.ItemDto[] {
                new AetherNet.ItemDto { id = "dagger", name = "Dagger", cost = 300 },
            };
            shop.Refresh(confirmed);
            Assert.IsNull(shop.PendingKind, "pending cleared");
            StringAssert.Contains("Bought", shop.FeedbackText);
            Object.DestroyImmediate(go);
            Object.DestroyImmediate(clientGo);
        }

        [UnityTest]
        public IEnumerator Shop_BuyRejectsAfterTimeout()
        {
            var clientGo = new GameObject("TestClientS2");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            var me = Champ(500, 0, 1);
            client.Entities[me.id] = me;
            typeof(AetherNet.GameClient).GetProperty("MyEntityId")
                .GetSetMethod(true).Invoke(client, new object[] { me.id });
            SetPhase(client, AetherNet.ClientPhase.InGame);
            var go = new GameObject("TestShop3", typeof(RectTransform));
            var shop = go.AddComponent<ShopController>();
            shop.Build(go.transform);
            shop.SetOpen(true);
            yield return null;
            GameObject.Find("TestShop3/Shop/Card/List/Content/Item_dagger")
                .GetComponent<UnityEngine.UI.Button>().onClick.Invoke();
            GameObject.Find("TestShop3/Shop/Card/Buy")
                .GetComponent<UnityEngine.UI.Button>().onClick.Invoke();
            Assert.AreEqual("buy", shop.PendingKind);
            yield return new WaitForSecondsRealtime(2.3f);
            shop.Refresh(me); // snapshot unchanged: server said no
            Assert.IsNull(shop.PendingKind, "pending cleared");
            StringAssert.Contains("Rejected", shop.FeedbackText);
            Object.DestroyImmediate(go);
            Object.DestroyImmediate(clientGo);
        }

        [UnityTest]
        public IEnumerator LevelUp_ButtonVisibleOnlyWhenLegal()
        {
            var hudGo = new GameObject("TestHUD3", typeof(RectTransform));
            var hud = hudGo.AddComponent<HudController>();
            hud.Build(hudGo.transform);
            var clientGo = new GameObject("TestClientU");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            var me = Champ(500, 2, 1);
            client.Entities[me.id] = me;
            typeof(AetherNet.GameClient).GetProperty("MyEntityId")
                .GetSetMethod(true).Invoke(client, new object[] { me.id });
            hud.Refresh(client);
            yield return null;
            var plus = GameObject.Find("TestHUD3/Abilities/Ability_q/Plus");
            Assert.IsTrue(plus.activeSelf, "plus with SP>0 and headroom");
            var maxed = Champ(500, 2, 5);
            client.Entities[maxed.id] = maxed;
            hud.Refresh(client);
            yield return null;
            Assert.IsFalse(plus.activeSelf, "hidden at max level");
            Object.DestroyImmediate(hudGo);
            Object.DestroyImmediate(clientGo);
        }

        [UnityTest]
        public IEnumerator Ward_ButtonShowsCooldownAndArms()
        {
            var wardGo = new GameObject("TestWard");
            var ward = wardGo.AddComponent<WardController>();
            var parent = new GameObject("TestWardParent", typeof(RectTransform));
            ward.Build(parent.transform, Vector2.zero);
            var me = Champ(500, 0, 1);
            me.wardReadyAt = (System.DateTime.UtcNow - new System.DateTime(1970, 1, 1)).TotalMilliseconds + 20000;
            ward.Refresh(me);
            yield return null;
            var sweep = GameObject.Find("TestWardParent/Ward/Sweep").GetComponent<UnityEngine.UI.Image>();
            Assert.Greater(sweep.fillAmount, 0f, "cooldown sweep visible");
            Assert.IsFalse(ward.Armed);
            ward.SetArmed(true);
            Assert.IsTrue(ward.Armed);
            Object.DestroyImmediate(wardGo);
            Object.DestroyImmediate(parent);
        }

        [UnityTest]
        public IEnumerator Minimap_DrawsWardDots()
        {
            var mapGo = new GameObject("TestMap2", typeof(RectTransform));
            var map = mapGo.AddComponent<MinimapController>();
            map.Build(mapGo.transform);
            var ents = new List<AetherNet.EntityDto> { Champ(500, 0, 1) };
            var wards = new List<AetherNet.WardDto> {
                new AetherNet.WardDto { id = "w1", x = 1500f, y = 1000f, team = "BLUE" },
                new AetherNet.WardDto { id = "w2", x = 500f, y = 500f, team = "RED" },
            };
            map.Refresh(ents, "me", wards);
            yield return null;
            Assert.AreEqual(3, map.ActiveDots, "1 entity + 2 wards");
            Object.DestroyImmediate(mapGo);
        }

        [UnityTest]
        public IEnumerator Discrete_DebouncesRepeats()
        {
            var clientGo = new GameObject("TestClientD");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            Assert.IsTrue(client.TryDiscrete("buy:dagger"), "first passes");
            Assert.IsFalse(client.TryDiscrete("buy:dagger"), "immediate repeat blocked");
            Assert.IsTrue(client.TryDiscrete("buy:sword"), "other target passes");
            yield return new WaitForSecondsRealtime(0.6f);
            Assert.IsTrue(client.TryDiscrete("buy:dagger"), "passes after window");
            Object.DestroyImmediate(clientGo);
        }
    }
}
