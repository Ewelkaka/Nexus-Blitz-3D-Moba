// D4 live validation (needs the Node backend at 127.0.0.1:3000):
// active-item combine+use, ability mana cost, death/respawn — all
// against the authoritative server. Each test owns its match and
// cleans up in finally (no singleton poisoning).
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using AetherNet;

namespace AetherGame.Tests.PlayMode
{
    public class ShopLiveD4Tests
    {
        private class LivePair
        {
            public GameObject clientGo;
            public GameClient client;
            public SocketIOClient raw;
        }

        private static double NowMs()
        {
            return (System.DateTime.UtcNow - new System.DateTime(1970, 1, 1)).TotalMilliseconds;
        }

        private static bool HasItem(AetherNet.EntityDto me, string id)
        {
            if (me?.items == null) return false;
            foreach (var it in me.items) {
                if (it != null && it.id == id) return true;
            }
            return false;
        }

        private IEnumerator SetupMatch(LivePair pair, string heroA, string heroB, int gold, string keySuffix)
        {
            pair.clientGo = new GameObject("TestClientD4");
            pair.client = pair.clientGo.AddComponent<GameClient>();
            pair.client.startingGold = gold;
            pair.client.Connect();
            float deadline = Time.realtimeSinceStartup + 30f;
            while (pair.client.Phase != ClientPhase.Lobby && pair.client.Phase != ClientPhase.Draft
                && Time.realtimeSinceStartup < deadline) {
                yield return null;
            }
            Assert.IsTrue(pair.client.Phase == ClientPhase.Lobby || pair.client.Phase == ClientPhase.Draft,
                "lobby reached, phase=" + pair.client.Phase);

            pair.raw = new SocketIOClient();
            string tokenB = null;
            string lobbyId = pair.client.LobbyId;
            pair.raw.On("welcome", (p) => pair.raw.Emit("ranked_identify",
                "{\"playerKey\":\"eeeeeeee-0000-4000-8000-00000000000" + keySuffix + "\",\"name\":\"D4B\"}"));
            pair.raw.On("ranked_profile", (p) => {
                tokenB = "x";
                pair.raw.Emit("join_lobby", "{\"lobbyId\":\"" + lobbyId + "\",\"playerName\":\"D4B\"}");
            });
            pair.raw.On("lobby_updated", (p) => { });
            pair.raw.OnConnected += () => pair.raw.Emit("hello", "{\"protocol\":1,\"client\":\"web\",\"build\":\"d4-test\"}");
            var connectTask = pair.raw.ConnectAsync("127.0.0.1", 3000);
            float pumpEnd = Time.realtimeSinceStartup + 25f;
            while (!connectTask.IsCompleted && Time.realtimeSinceStartup < pumpEnd) {
                pair.raw.Pump();
                yield return null;
            }
            Assert.IsTrue(connectTask.IsCompleted && !connectTask.IsFaulted, "raw connected");
            float profEnd = Time.realtimeSinceStartup + 20f;
            while (string.IsNullOrEmpty(tokenB) && Time.realtimeSinceStartup < profEnd) {
                pair.raw.Pump();
                yield return null;
            }
            pair.client.PickHero(heroA);
            pair.raw.Emit("select_hero", "{\"lobbyId\":\"" + lobbyId + "\",\"heroId\":\"" + heroB + "\"}");
            pair.client.ToggleReady();
            pair.raw.Emit("toggle_ready", "{\"lobbyId\":\"" + lobbyId + "\"}");
            deadline = Time.realtimeSinceStartup + 45f;
            while (pair.client.Phase != ClientPhase.InGame && Time.realtimeSinceStartup < deadline) {
                pair.raw.Pump();
                yield return null;
            }
            Assert.AreEqual(ClientPhase.InGame, pair.client.Phase, "match started: " + pair.client.Status);
        }

        private void CleanupPair(LivePair pair)
        {
            try { pair.raw?.Dispose(); } catch { }
            if (pair.clientGo != null) Object.DestroyImmediate(pair.clientGo);
        }

        private IEnumerator WaitEntity(LivePair pair, float timeoutSec)
        {
            float deadline = Time.realtimeSinceStartup + timeoutSec;
            while (Time.realtimeSinceStartup < deadline) {
                pair.raw.Pump();
                yield return null;
                if (pair.client.MyEntity() != null) yield break;
            }
        }

        [UnityTest]
        public IEnumerator ActiveItem_CombineUseAndCooldown()
        {
            var pair = new LivePair();
            try {
                yield return SetupMatch(pair, "valkyrie", "ignis", 2000, "3");
                yield return WaitEntity(pair, 15f);
                var me = pair.client.MyEntity();
                Assert.IsNotNull(me, "own entity");
                Assert.GreaterOrEqual(me.gold, 2000, "custom starting gold");

                // Components: mantle (350) + dagger (300).
                pair.client.SendBuyItem("null_magic_mantle");
                bool mantle = false;
                float deadline = Time.realtimeSinceStartup + 15f;
                while (Time.realtimeSinceStartup < deadline && !mantle) {
                    pair.raw.Pump();
                    yield return null;
                    mantle = HasItem(pair.client.MyEntity(), "null_magic_mantle");
                }
                Assert.IsTrue(mantle, "mantle bought");
                pair.client.SendBuyItem("dagger");
                bool dagger = false;
                deadline = Time.realtimeSinceStartup + 15f;
                while (Time.realtimeSinceStartup < deadline && !dagger) {
                    pair.raw.Pump();
                    yield return null;
                    dagger = HasItem(pair.client.MyEntity(), "dagger");
                }
                Assert.IsTrue(dagger, "dagger bought");

                // Combine quicksilver (2000 - 650 = 1350 + trickle covers it).
                pair.client.SendBuyItem("quicksilver");
                bool combined = false;
                deadline = Time.realtimeSinceStartup + 15f;
                while (Time.realtimeSinceStartup < deadline && !combined) {
                    pair.raw.Pump();
                    yield return null;
                    me = pair.client.MyEntity();
                    combined = me != null && me.items != null && me.items.Length == 1
                        && me.items[0] != null && me.items[0].id == "quicksilver";
                }
                Assert.IsTrue(combined, "quicksilver combined, components consumed");
                Assert.IsNotNull(me.items[0].active, "active present");

                // USE slot 0: cooldown stamped (~+75s), effect applied.
                pair.client.SendUseItem(0);
                bool used = false;
                deadline = Time.realtimeSinceStartup + 15f;
                while (Time.realtimeSinceStartup < deadline && !used) {
                    pair.raw.Pump();
                    yield return null;
                    me = pair.client.MyEntity();
                    used = me != null && me.itemCooldowns != null && me.itemCooldowns.Length > 0
                        && me.itemCooldowns[0] > NowMs();
                }
                Assert.IsTrue(used, "cooldown stamped");
                double cd1 = me.itemCooldowns[0];
                Assert.LessOrEqual(cd1, NowMs() + 76000, "cooldown ≈75s");

                // Immediate reuse: server rejects (stamp unchanged).
                yield return new WaitForSecondsRealtime(0.7f); // past client debounce
                pair.client.SendUseItem(0);
                float settle = Time.realtimeSinceStartup + 4f;
                while (Time.realtimeSinceStartup < settle) { pair.raw.Pump(); yield return null; }
                me = pair.client.MyEntity();
                Assert.AreEqual(cd1, me.itemCooldowns[0], "cooldown unchanged on early reuse");
            } finally {
                CleanupPair(pair);
            }
        }

        [UnityTest]
        public IEnumerator AbilityCast_ConsumesManaLive()
        {
            var pair = new LivePair();
            try {
                yield return SetupMatch(pair, "valkyrie", "ignis", 500, "4");
                yield return WaitEntity(pair, 15f);
                var me = pair.client.MyEntity();
                Assert.IsNotNull(me, "own entity");
                // Upgrade q first (spells need level > 0).
                string qId = me.abilities != null && me.abilities.q != null && me.abilities.q.data != null
                    ? me.abilities.q.data.id : null;
                Assert.IsFalse(string.IsNullOrEmpty(qId), "q id present");
                pair.client.SendUpgradeAbility(qId);
                bool up = false;
                float deadline = Time.realtimeSinceStartup + 15f;
                while (Time.realtimeSinceStartup < deadline && !up) {
                    pair.raw.Pump();
                    yield return null;
                    var m = pair.client.MyEntity();
                    up = m != null && m.abilities != null && m.abilities.q != null && m.abilities.q.level == 1;
                }
                Assert.IsTrue(up, "q upgraded");
                // Cast at mid: mana must drop faster than regen covers.
                me = pair.client.MyEntity();
                float manaBefore = me.mana;
                pair.client.SendAbility("q", 1500f, 1000f);
                bool spent = false;
                deadline = Time.realtimeSinceStartup + 8f;
                while (Time.realtimeSinceStartup < deadline && !spent) {
                    pair.raw.Pump();
                    yield return null;
                    var m = pair.client.MyEntity();
                    spent = m != null && manaBefore - m.mana >= 40f;
                }
                Assert.IsTrue(spent, $"mana consumed (was {manaBefore})");
            } finally {
                CleanupPair(pair);
            }
        }

        [UnityTest]
        public IEnumerator DeathRespawn_ObservedLive()
        {
            var pair = new LivePair();
            try {
                yield return SetupMatch(pair, "valkyrie", "ignis", 500, "5");
                yield return WaitEntity(pair, 15f);
                Assert.IsNotNull(pair.client.MyEntity(), "own entity");
                // Suicide march into the boss pit (120 dmg/hit); single order,
                // no re-issue spam (attack-move persists, re-issues cancel swings).
                pair.client.SendAttackMove(1500f, 1000f);
                bool died = false;
                float deadline = Time.realtimeSinceStartup + 180f;
                while (Time.realtimeSinceStartup < deadline && !died) {
                    pair.raw.Pump();
                    yield return null;
                    var m = pair.client.MyEntity();
                    if (m != null && m.isDead) died = true;
                }
                Assert.IsTrue(died, "hero died in boss pit");
                bool back = false;
                deadline = Time.realtimeSinceStartup + 60f;
                while (Time.realtimeSinceStartup < deadline && !back) {
                    pair.raw.Pump();
                    yield return null;
                    var m = pair.client.MyEntity();
                    back = m != null && !m.isDead;
                }
                Assert.IsTrue(back, "hero respawned");
            } finally {
                CleanupPair(pair);
            }
        }
    }
}
