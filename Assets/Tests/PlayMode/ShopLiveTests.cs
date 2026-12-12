// D3 live economy (needs the Node backend at 127.0.0.1:3000):
// buy/sell/upgrade/ward against the authoritative server. Real gold
// math asserted (500 start, dagger 300, 0.7 sellback).
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace AetherGame.Tests.PlayMode
{
    public class ShopLiveTests
    {
        private static bool HasItem(AetherNet.EntityDto me, string id)
        {
            if (me?.items == null) return false;
            foreach (var it in me.items) {
                if (it != null && it.id == id) return true;
            }
            return false;
        }

        [UnityTest]
        public IEnumerator ShopLive_FullEconomyRoundtrip()
        {
            // try/finally: a failed assert must not leak a live client
            // (DontDestroyOnLoad singleton would poison later tests).
            var clientGo = new GameObject("TestClientLive");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            var raw = new AetherNet.SocketIOClient();
            try {
                yield return RunEconomy(client, raw);
            } finally {
                try { raw.Dispose(); } catch { }
                if (clientGo != null) Object.DestroyImmediate(clientGo);
            }
        }

        private IEnumerator RunEconomy(AetherNet.GameClient client, AetherNet.SocketIOClient raw)
        {
            client.Connect();
            float deadline = Time.realtimeSinceStartup + 30f;
            while (client.Phase != AetherNet.ClientPhase.Lobby && client.Phase != AetherNet.ClientPhase.Draft
                && Time.realtimeSinceStartup < deadline) {
                yield return null;
            }
            Assert.IsTrue(client.Phase == AetherNet.ClientPhase.Lobby || client.Phase == AetherNet.ClientPhase.Draft,
                "lobby reached, phase=" + client.Phase);

            string tokenB = null;
            raw.On("welcome", (p) => raw.Emit("ranked_identify",
                "{\"playerKey\":\"eeeeeeee-0000-4000-8000-000000000002\",\"name\":\"ShopB\"}"));
            raw.On("ranked_profile", (p) => {
                tokenB = "x";
                raw.Emit("join_lobby", "{\"lobbyId\":\"" + client.LobbyId + "\",\"playerName\":\"ShopB\"}");
            });
            raw.On("lobby_updated", (p) => { });
            raw.OnConnected += () => raw.Emit("hello", "{\"protocol\":1,\"client\":\"web\",\"build\":\"shop-test\"}");
            var connectTask = raw.ConnectAsync("127.0.0.1", 3000);
            float pumpEnd = Time.realtimeSinceStartup + 25f;
            while (!connectTask.IsCompleted && Time.realtimeSinceStartup < pumpEnd) {
                raw.Pump();
                yield return null;
            }
            Assert.IsTrue(connectTask.IsCompleted && !connectTask.IsFaulted, "raw connected");
            float profEnd = Time.realtimeSinceStartup + 20f;
            while (string.IsNullOrEmpty(tokenB) && Time.realtimeSinceStartup < profEnd) {
                raw.Pump();
                yield return null;
            }
            client.PickHero("valkyrie");
            raw.Emit("select_hero", "{\"lobbyId\":\"" + client.LobbyId + "\",\"heroId\":\"ignis\"}");
            client.ToggleReady();
            raw.Emit("toggle_ready", "{\"lobbyId\":\"" + client.LobbyId + "\"}");
            deadline = Time.realtimeSinceStartup + 45f;
            while (client.Phase != AetherNet.ClientPhase.InGame && Time.realtimeSinceStartup < deadline) {
                raw.Pump();
                yield return null;
            }
            Assert.AreEqual(AetherNet.ClientPhase.InGame, client.Phase, "match started");

            deadline = Time.realtimeSinceStartup + 15f;
            AetherNet.EntityDto me = null;
            while (Time.realtimeSinceStartup < deadline) {
                raw.Pump();
                yield return null;
                me = client.MyEntity();
                if (me != null) break;
            }
            Assert.IsNotNull(me, "own entity");
            // Passive income (+3g/5s) may already have ticked: bound, don't pin.
            Assert.GreaterOrEqual(me.gold, 500, "starting gold floor");

            // UPGRADE with the banked starting point: q+1, SP-1.
            // (First action: nothing died yet, so no level-up race.)
            Assert.AreEqual(1, me.skillPoints, "1 SP banked at start");
            int qStart = me.abilities != null && me.abilities.q != null ? me.abilities.q.level : 0;
            string qId = me.abilities != null && me.abilities.q != null && me.abilities.q.data != null
                ? me.abilities.q.data.id : null;
            Assert.IsFalse(string.IsNullOrEmpty(qId), "server sends ability data id");
            client.SendUpgradeAbility(qId);
            bool upgraded = false;
            deadline = Time.realtimeSinceStartup + 15f;
            while (Time.realtimeSinceStartup < deadline && !upgraded) {
                raw.Pump();
                yield return null;
                me = client.MyEntity();
                int qNow = me != null && me.abilities != null && me.abilities.q != null ? me.abilities.q.level : 0;
                upgraded = me != null && qNow == qStart + 1 && me.skillPoints == 0;
            }
            Assert.IsTrue(upgraded, "q upgraded, SP consumed");

            // BUY dagger (300): item appears, net spend is 300 minus trickle.
            int buyBase = me.gold;
            client.SendBuyItem("dagger");
            bool bought = false;
            deadline = Time.realtimeSinceStartup + 15f;
            while (Time.realtimeSinceStartup < deadline && !bought) {
                raw.Pump();
                yield return null;
                me = client.MyEntity();
                int spent = buyBase - (me != null ? me.gold : buyBase);
                bought = me != null && HasItem(me, "dagger") && spent >= 291 && spent <= 300;
            }
            Assert.IsTrue(bought, "dagger bought for ~300 net");

            // BUY unknown id: server ignores (gold only trickles up).
            int goldBefore = me.gold;
            int itemsBefore = me.items != null ? me.items.Length : 0;
            client.SendBuyItem("nope-not-an-item");
            float settle = Time.realtimeSinceStartup + 4f;
            while (Time.realtimeSinceStartup < settle) { raw.Pump(); yield return null; }
            me = client.MyEntity();
            Assert.GreaterOrEqual(me.gold, goldBefore, "no spend on bad buy");
            Assert.AreEqual(itemsBefore, me.items != null ? me.items.Length : 0, "no item on bad buy");

            // SELL slot 0: +210 (0.7 rate) plus trickle, item gone.
            int sellBase = me.gold;
            client.SendSellItem(0);
            bool sold = false;
            deadline = Time.realtimeSinceStartup + 15f;
            while (Time.realtimeSinceStartup < deadline && !sold) {
                raw.Pump();
                yield return null;
                me = client.MyEntity();
                int gained = (me != null ? me.gold : sellBase) - sellBase;
                sold = me != null && !HasItem(me, "dagger") && gained >= 201 && gained <= 219;
            }
            Assert.IsTrue(sold, "dagger sold for ~210 net");

            // WARD near own position (free, cooldown-gated): wards list grows.
            me = client.MyEntity();
            int wardsBefore = client.Wards.Count;
            float wx = me.pos != null ? me.pos.x + 100f : 1500f;
            float wy = me.pos != null ? me.pos.y : 1000f;
            client.SendWard(wx, wy);
            bool warded = false;
            deadline = Time.realtimeSinceStartup + 15f;
            while (Time.realtimeSinceStartup < deadline && !warded) {
                raw.Pump();
                yield return null;
                warded = client.Wards.Count > wardsBefore;
            }
            Assert.IsTrue(warded, "ward placed");
            Assert.AreEqual(me.team, client.Wards[client.Wards.Count - 1].team, "ward team");
        }
    }
}
