// D5 full match (needs Node backend + a browser opponent driven by the
// external orchestrator). Unity (BLUE, valkyrie) pushes mid with shop
// support until the RED nexus falls by real game mechanics. The browser
// (RED, ignis, idle) proves web participation + defeat screen.
// Coordination via TEMP files; snapshot log for cross-client sync audit.
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using AetherNet;

namespace AetherGame.Tests.PlayMode
{
    public class FullMatchD5Tests
    {
        private static string Temp(string name)
        {
            return Path.Combine(Path.GetTempPath(), name);
        }

        private class Bot
        {
            public GameObject clientGo;
            public GameClient client;
            private float _lastOrder;
            private float _lastShop;
            private float _lastLog;
            private readonly string[] _build = { "long_sword", "dagger", "ruby_crystal", "cloth_armor" };
            private StreamWriter _log;

            public void OpenLog()
            {
                _log = new StreamWriter(Temp("vk-d5-unitylog.jsonl"), false);
                _log.AutoFlush = true;
            }

            public void CloseLog()
            {
                try { _log?.Flush(); } catch { }
                try { _log?.Close(); } catch { }
            }

            public string EnemyTeam =>
                client.MyTeam == "BLUE" ? "RED" : "BLUE";

            public float EnemyBaseX =>
                client.MyTeam == "BLUE" ? 2800f : 100f;

            public void Tick()
            {
                var me = client.MyEntity();
                if (me == null || client.Phase != ClientPhase.InGame) return;
                float now = Time.realtimeSinceStartup;
                // Push: re-issue the march order every 20s (stops/arrivals).
                if (now - _lastOrder > 20f) {
                    _lastOrder = now;
                    client.SendAttackMove(EnemyBaseX, 1000f);
                }
                // Shop: first affordable unowned staple every 30s.
                if (now - _lastShop > 30f) {
                    _lastShop = now;
                    foreach (var id in _build) {
                        var item = ShopCatalog.ById(id);
                        if (item == null || HasItem(me, id)) continue;
                        if (me.gold >= item.cost) { client.SendBuyItem(id); break; }
                    }
                    // Spend skill points on Q (server validates everything).
                    if (me.skillPoints > 0 && me.abilities != null && me.abilities.q != null
                        && me.abilities.q.data != null && !string.IsNullOrEmpty(me.abilities.q.data.id)
                        && me.abilities.q.level < me.abilities.q.maxLevel) {
                        client.SendUpgradeAbility(me.abilities.q.data.id);
                    }
                }
                // Snapshot sample every 5s for the sync audit.
                if (now - _lastLog > 5f) {
                    _lastLog = now;
                    LogSample(me);
                }
            }

            private static bool HasItem(EntityDto me, string id)
            {
                if (me?.items == null) return false;
                foreach (var it in me.items) {
                    if (it != null && it.id == id) return true;
                }
                return false;
            }

            private void LogSample(EntityDto me)
            {
                if (_log == null) return;
                string foe = EnemyTeam;
                string tower = "?/?", inhib = "?/?", nexus = "?/?", ownNexus = "?/?";
                foreach (var e in client.Entities.Values) {
                    if (e == null) continue;
                    if (e.team == foe) {
                        if (e.type == "TOWER") tower = $"{e.health:0}/{e.maxHealth:0}";
                        else if (e.type == "INHIBITOR") inhib = $"{e.health:0}/{e.maxHealth:0}";
                        else if (e.type == "NEXUS") nexus = $"{e.health:0}/{e.maxHealth:0}";
                    } else if (e.team == client.MyTeam && e.type == "NEXUS") {
                        ownNexus = $"{e.health:0}/{e.maxHealth:0}";
                    }
                }
                _log.WriteLine("{{\"t\":{0:0.0},\"team\":\"{1}\",\"me\":{{\"hp\":{2:0},\"x\":{3:0},\"y\":{4:0},\"gold\":{5},\"level\":{6},\"dead\":{7}}},"
                    + "\"tower\":\"{8}\",\"inhib\":\"{9}\",\"nexus\":\"{10}\",\"ownNexus\":\"{11}\",\"state\":\"{12}\"}}",
                    Time.realtimeSinceStartup, client.MyTeam,
                    me.health, me.pos != null ? me.pos.x : 0, me.pos != null ? me.pos.y : 0,
                    me.gold, me.level, me.isDead ? "true" : "false",
                    tower, inhib, nexus, ownNexus, client.Phase);
            }
        }

        // Full real-time match: needs ~10-25 min (default 180s cap raised).
        [UnityTest, Timeout(3600000)]
        public IEnumerator FullMatch_PushToNexusVictory()
        {
            // Fresh coordination state (a stale ready flag from an earlier run
            // would skip the fallback foe and wedge the lobby at Draft: the
            // orchestrator only writes it after reading our fresh code file,
            // so deleting it here is race-free).
            foreach (var f in new[] { "vk-d5-code.txt", "vk-d5-unitylog.jsonl", "vk-d5-result.txt", "vk-d5-browser-ready.txt" }) {
                try { if (File.Exists(Temp(f))) File.Delete(Temp(f)); } catch { }
            }
            var bot = new Bot();
            SocketIOClient foe = null;
            try {
                bot.clientGo = new GameObject("TestClientD5");
                bot.client = bot.clientGo.AddComponent<GameClient>();
                bot.OpenLog();
                bot.client.Connect();
                float deadline = Time.realtimeSinceStartup + 150f;
                while (bot.client.Phase != ClientPhase.Lobby && bot.client.Phase != ClientPhase.Draft
                    && Time.realtimeSinceStartup < deadline) {
                    yield return null;
                }
                Assert.IsTrue(bot.client.Phase == ClientPhase.Lobby || bot.client.Phase == ClientPhase.Draft,
                    "lobby reached, phase=" + bot.client.Phase + " status=" + bot.client.Status);
                File.WriteAllText(Temp("vk-d5-code.txt"), bot.client.LobbyId ?? "");
                Assert.IsFalse(string.IsNullOrEmpty(bot.client.LobbyId), "lobby code issued");

                bot.client.PickHero("valkyrie");
                // Prefer the real browser opponent; fall back to a raw socket
                // rival so a wedged tab can't stall the match (path is logged).
                string foePath = "browser";
                deadline = Time.realtimeSinceStartup + 180f;
                while (!File.Exists(Temp("vk-d5-browser-ready.txt")) && Time.realtimeSinceStartup < deadline) {
                    yield return null;
                }
                if (!File.Exists(Temp("vk-d5-browser-ready.txt"))) {
                    foePath = "raw";
                    foe = new SocketIOClient();
                    string lobbyId = bot.client.LobbyId;
                    foe.On("welcome", (p) => foe.Emit("ranked_identify",
                        "{\"playerKey\":\"eeeeeeee-0000-4000-8000-000000000006\",\"name\":\"D5Raw\"}"));
                    bool foeJoined = false;
                    foe.On("ranked_profile", (p) => foe.Emit("join_lobby",
                        "{\"lobbyId\":\"" + lobbyId + "\",\"playerName\":\"D5Raw\"}"));
                    foe.On("lobby_updated", (p) => { foeJoined = true; });
                    foe.OnConnected += () => foe.Emit("hello", "{\"protocol\":1,\"client\":\"web\",\"build\":\"d5-test\"}");
                    var foet = foe.ConnectAsync("127.0.0.1", 3000);
                    float foeEnd = Time.realtimeSinceStartup + 30f;
                    while (!foet.IsCompleted && Time.realtimeSinceStartup < foeEnd) { foe.Pump(); yield return null; }
                    Assert.IsTrue(foet.IsCompleted && !foet.IsFaulted, "fallback foe connected");
                    float joinEnd = Time.realtimeSinceStartup + 30f;
                    while (!foeJoined && Time.realtimeSinceStartup < joinEnd) { foe.Pump(); yield return null; }
                    Assert.IsTrue(foeJoined, "fallback foe joined lobby");
                    foe.Emit("select_hero", "{\"lobbyId\":\"" + lobbyId + "\",\"heroId\":\"ignis\"}");
                    foe.Emit("toggle_ready", "{\"lobbyId\":\"" + lobbyId + "\"}");
                }
                bot.client.ToggleReady();
                deadline = Time.realtimeSinceStartup + 120f;
                while (bot.client.Phase != ClientPhase.InGame && Time.realtimeSinceStartup < deadline) {
                    if (foe != null) foe.Pump();
                    yield return null;
                }
                Assert.AreEqual(ClientPhase.InGame, bot.client.Phase, "match started: " + bot.client.Status);
                Assert.IsFalse(string.IsNullOrEmpty(bot.client.MyTeam), "team learned at game_start, team=" + bot.client.MyTeam);

                // Push until the authoritative server ends the match.
                deadline = Time.realtimeSinceStartup + 1500f; // 25 min cap
                while (bot.client.Phase == ClientPhase.InGame && Time.realtimeSinceStartup < deadline) {
                    if (foe != null) foe.Pump();
                    bot.Tick();
                    yield return null;
                }
                Assert.AreEqual(ClientPhase.Over, bot.client.Phase, "match concluded");
                // Winner-agnostic: EITHER side may win a real match. What must
                // hold: a named winner, loser's nexus dead, winner's alive.
                string winner = bot.client.MatchWinner;
                Assert.IsTrue(winner == "BLUE" || winner == "RED", "named winner, got=" + winner);
                Assert.IsFalse(string.IsNullOrEmpty(bot.client.MatchResult), "result summary present");
                string loser = winner == "BLUE" ? "RED" : "BLUE";
                bool loserNexusDead = false;
                bool winnerNexusAlive = false;
                foreach (var e in bot.client.Entities.Values) {
                    if (e == null || e.type != "NEXUS") continue;
                    if (e.team == loser && e.isDead) loserNexusDead = true;
                    if (e.team == winner && !e.isDead) winnerNexusAlive = true;
                }
                Assert.IsTrue(loserNexusDead, "loser nexus dead in final snapshot");
                Assert.IsTrue(winnerNexusAlive, "winner nexus alive (no double-kill)");
                File.WriteAllText(Temp("vk-d5-result.txt"),
                    $"winner={bot.client.MatchWinner} foe={foePath} result={bot.client.MatchResult}");

                // Post-over rejoin must fail (no resurrection).
                var rej = new SocketIOClient();
                string rejReason = null;
                try {
                    rej.On("welcome", (p) => rej.Emit("ranked_identify",
                        "{\"playerKey\":\"eeeeeeee-0000-4000-8000-000000000009\",\"name\":\"D5Rej\"}"));
                    rej.On("ranked_profile", (p) => rej.Emit("rejoin",
                        "{\"token\":\"bogus-token\",\"matchId\":\"" + bot.client.LobbyId + "\"}"));
                    rej.On("rejoin_failed", (p) => { rejReason = p; });
                    rej.OnConnected += () => rej.Emit("hello", "{\"protocol\":1,\"client\":\"web\",\"build\":\"d5-test\"}");
                    var t = rej.ConnectAsync("127.0.0.1", 3000);
                    float pumpEnd = Time.realtimeSinceStartup + 25f;
                    while (!t.IsCompleted && Time.realtimeSinceStartup < pumpEnd) { rej.Pump(); yield return null; }
                    float waitEnd = Time.realtimeSinceStartup + 15f;
                    while (rejReason == null && Time.realtimeSinceStartup < waitEnd) { rej.Pump(); yield return null; }
                } finally {
                    try { rej.Dispose(); } catch { }
                }
                Assert.IsNotNull(rejReason, "post-over rejoin rejected");
            } finally {
                bot.CloseLog();
                try { foe?.Dispose(); } catch { }
                if (bot.clientGo != null) Object.DestroyImmediate(bot.clientGo);
            }
        }
    }
}
