// PlayMode integration tests (run headless: unity test --mode PlayMode).
// Slice_LiveMatch requires the Node backend at 127.0.0.1:3000 (start with
// `npm run dev` in pre-stitch before running PlayMode tests).
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using AetherNet;
using AetherGame;

namespace AetherGame.Tests.PlayMode
{
    public class SlicePlayTests
    {
        private static double NowMs()
        {
            return (System.DateTime.UtcNow - new System.DateTime(1970, 1, 1)).TotalMilliseconds;
        }

        [UnityTest]
        public IEnumerator HeroView_StateTransitions()
        {
            var clientGo = new GameObject("TestClient");
            var client = clientGo.AddComponent<GameClient>();
            var dto = new EntityDto {
                id = "hero-1", type = "CHAMPION", team = "BLUE", heroId = "valkyrie",
                pos = new Vec2 { x = 200f, y = 1000f }, health = 800f, maxHealth = 800f,
            };
            client.Entities[dto.id] = dto;
            // Bypass spawn guard: HeroView only needs Entities + Resources.
            var go = HeroView.TrySpawn(dto);
            if (go == null) {
                Object.DestroyImmediate(clientGo);
                Assert.Ignore("licensed RFA art not installed (see docs/PRIVATE_ART_SETUP.md)");
            }
            Assert.IsNotNull(go, "spawn");
            var view = go.GetComponent<HeroView>();
            yield return null;
            Assert.AreEqual("Idle", view.CurrentState);
            dto.isMoving = true;
            yield return null;
            Assert.AreEqual("Run", view.CurrentState);
            dto.isMoving = false;
            dto.lastAttackTime = NowMs() + 5000;
            yield return null;
            Assert.AreEqual("Attack", view.CurrentState);
            dto.lastAttackTime = 0;
            dto.lastDamageTime = NowMs() + 5000;
            yield return null;
            Assert.AreEqual("Hit", view.CurrentState);
            dto.lastDamageTime = 0;
            dto.isDead = true;
            yield return null;
            Assert.AreEqual("Death", view.CurrentState);
            UnityEngine.Object.DestroyImmediate(go);
            UnityEngine.Object.DestroyImmediate(clientGo);
        }

        // Stage A: shared authored dressing imports and instantiates.
        // No backend needed (pure Resources + TerrainArt).
        [UnityTest]
        public IEnumerator StageA_TerrainArtLoads()
        {
            var treePrefab = Resources.Load<GameObject>("Env/env-tree");
            var rockPrefab = Resources.Load<GameObject>("Env/env-rock");
            var ground = Resources.Load<Texture2D>("Env/ground-stageA");
            Assert.IsNotNull(treePrefab, "env-tree imports");
            Assert.IsNotNull(rockPrefab, "env-rock imports");
            Assert.IsNotNull(ground, "ground-stageA imports");
            Assert.AreEqual(2048, ground.width, "ground width");
            Assert.AreEqual(1024, ground.height, "ground height");

            var tree = TerrainArt.TrySpawn("TREE", 30f);
            Assert.IsNotNull(tree, "tree spawns");
            Assert.AreEqual(Vector3.one, tree.transform.localScale, "tree unit scale");
            // Unity merges OBJ objects into one mesh; materials survive as
            // submeshes (bark + 2 leaf tones).
            var treeMesh = tree.GetComponentInChildren<MeshFilter>().sharedMesh;
            Assert.IsNotNull(treeMesh, "tree mesh");
            Assert.AreEqual(3, treeMesh.subMeshCount, "tree material slots");

            var rock = TerrainArt.TrySpawn("ROCK", 40f);
            Assert.IsNotNull(rock, "rock spawns");
            Assert.AreEqual(new Vector3(40f, 40f, 40f), rock.transform.localScale, "rock scaled");
            yield return null;

            Assert.IsNull(TerrainArt.TrySpawn("RIVER", 10f), "unknown keeps fallback");
            UnityEngine.Object.DestroyImmediate(tree);
            UnityEngine.Object.DestroyImmediate(rock);
        }

        // Stage B1: shared minion meshes import, spawn and tint per-team.
        [UnityTest]
        public IEnumerator StageB_MinionArtLoads()
        {
            var melee = MinionArt.TrySpawn("MELEE", "BLUE");
            var ranged = MinionArt.TrySpawn("RANGED", "RED");
            Assert.IsNotNull(melee, "melee spawns");
            Assert.IsNotNull(ranged, "ranged spawns");
            var meleeMesh = melee.GetComponentInChildren<MeshFilter>().sharedMesh;
            Assert.AreEqual(4, meleeMesh.subMeshCount, "melee material slots");
            var trim = FindTrim(melee);
            Assert.IsNotNull(trim, "melee trim found");
            Assert.AreEqual(new Color(0.23f, 0.51f, 0.96f), trim.color, "blue trim");
            var trimR = FindTrim(ranged);
            Assert.IsNotNull(trimR, "ranged trim found");
            Assert.AreEqual(new Color(0.94f, 0.27f, 0.27f), trimR.color, "red trim");
            yield return null;
            UnityEngine.Object.DestroyImmediate(melee);
            UnityEngine.Object.DestroyImmediate(ranged);
        }

        private static Material FindTrim(GameObject go)
        {
            var rend = go.GetComponentInChildren<MeshRenderer>();
            foreach (var m in rend.materials) {
                if (m != null && m.name.StartsWith("trim")) return m;
            }
            return null;
        }

        // Stage B2: shared structure meshes import, spawn and tint.
        [UnityTest]
        public IEnumerator StageB2_StructureArtLoads()
        {
            var tower = StructureArt.TrySpawn("TOWER", "BLUE");
            var nexus = StructureArt.TrySpawn("NEXUS", "RED");
            var inhib = StructureArt.TrySpawn("INHIBITOR", "BLUE");
            Assert.IsNotNull(tower, "tower spawns");
            Assert.IsNotNull(nexus, "nexus spawns");
            Assert.IsNotNull(inhib, "inhibitor spawns");
            var towerMesh = tower.GetComponentInChildren<MeshFilter>().sharedMesh;
            Assert.AreEqual(4, towerMesh.subMeshCount, "tower material slots");
            var trim = FindNamed(tower, "trim");
            Assert.IsNotNull(trim, "tower trim found");
            Assert.AreEqual(new Color(0.23f, 0.51f, 0.96f), trim.color, "blue trim");
            var crystal = FindNamed(nexus, "crystal");
            Assert.IsNotNull(crystal, "nexus crystal found");
            Assert.AreEqual(new Color(1f, 0.45f, 0.4f), crystal.color, "red crystal");
            Assert.IsTrue(crystal.IsKeywordEnabled("_EMISSION"), "crystal emissive");
            yield return null;
            UnityEngine.Object.DestroyImmediate(tower);
            UnityEngine.Object.DestroyImmediate(nexus);
            UnityEngine.Object.DestroyImmediate(inhib);
        }

        private static Material FindNamed(GameObject go, string prefix)
        {
            var rend = go.GetComponentInChildren<MeshRenderer>();
            foreach (var m in rend.materials) {
                if (m != null && m.name.StartsWith(prefix)) return m;
            }
            return null;
        }

        // Stage B3: shared beast meshes import, spawn and glow.
        [UnityTest]
        public IEnumerator StageB3_MonsterArtLoads()
        {
            var small = MonsterArt.TrySpawn("MONSTER", 20f);
            var elite = MonsterArt.TrySpawn("MONSTER", 45f);
            var boss = MonsterArt.TrySpawn("BOSS", 60f);
            Assert.IsNotNull(small, "small spawns");
            Assert.IsNotNull(elite, "elite spawns");
            Assert.IsNotNull(boss, "boss spawns");
            var bossMesh = boss.GetComponentInChildren<MeshFilter>().sharedMesh;
            Assert.AreEqual(4, bossMesh.subMeshCount, "boss material slots");
            var glow = FindNamed(boss, "glow");
            Assert.IsNotNull(glow, "boss glow found");
            Assert.IsTrue(glow.IsKeywordEnabled("_EMISSION"), "glow emissive");
            yield return null;
            UnityEngine.Object.DestroyImmediate(small);
            UnityEngine.Object.DestroyImmediate(elite);
            UnityEngine.Object.DestroyImmediate(boss);
        }

        // DeviceTier: runtime bootstrap creates the manager and applies a
        // valid quality level (AUTO from live SystemInfo or saved manual).
        [UnityTest]
        public IEnumerator DeviceTier_BootstrapApplies()
        {
            yield return null;
            var mgr = DeviceTierManager.Instance;
            Assert.IsNotNull(mgr, "manager bootstrapped");
            int level = QualitySettings.GetQualityLevel();
            Assert.GreaterOrEqual(level, 0, "level valid");
            Assert.Less(level, QualitySettings.names.Length, "level exists");
            Assert.AreEqual(QualityProfile.For(mgr.Effective).qualityLevel, level, "level matches tier");
        }

        // DeviceTier validation: every tier applies its built-in level
        // live (headless-safe: no GPU work, only QualitySettings state).
        [UnityTest]
        public IEnumerator DeviceTier_AllTiersApplyLive()
        {
            yield return null;
            var mgr = DeviceTierManager.Instance;
            Assert.IsNotNull(mgr, "manager bootstrapped");
            foreach (QualityTier t in System.Enum.GetValues(typeof(QualityTier))) {
                mgr.SetTier(t);
                yield return null;
                Assert.AreEqual(t, mgr.Effective, "effective " + t);
                Assert.IsFalse(mgr.IsAuto, "manual sticks " + t);
                Assert.AreEqual(QualityProfile.For(t).qualityLevel,
                    QualitySettings.GetQualityLevel(), "level " + t);
            }
            mgr.SetAuto();
            yield return null;
            Assert.IsTrue(mgr.IsAuto, "back to auto");
            Assert.AreEqual(QualityProfile.For(mgr.Effective).qualityLevel,
                QualitySettings.GetQualityLevel(), "auto level applied");
        }

        [UnityTest]
        public IEnumerator Slice_LiveMatch_TwoPlayers()
        {
            var clientGo = new GameObject("TestClient");
            var client = clientGo.AddComponent<GameClient>();
            client.Connect();
            float deadline = Time.realtimeSinceStartup + 30f;
            while (client.Phase != ClientPhase.Lobby && client.Phase != ClientPhase.Draft
                && Time.realtimeSinceStartup < deadline) {
                yield return null;
            }
            Assert.IsTrue(client.Phase == ClientPhase.Lobby || client.Phase == ClientPhase.Draft,
                "lobby reached, phase=" + client.Phase + " status=" + client.Status);
            Assert.IsFalse(string.IsNullOrEmpty(client.LobbyId), "lobby code");

            // Second player: raw transport (no MonoBehaviour needed).
            var raw = new SocketIOClient();
            string lobbyId = null;
            string tokenB = null;
            raw.On("welcome", (p) => raw.Emit("ranked_identify",
                "{\"playerKey\":\"eeeeeeee-0000-4000-8000-000000000001\",\"name\":\"PmB\"}"));
            raw.On("ranked_profile", (p) => {
                try {
                    var prof = JsonUtility.FromJson<RankedProfileData>(p);
                    tokenB = prof.token;
                } catch { }
                raw.Emit("join_lobby", "{\"lobbyId\":\"" + client.LobbyId + "\",\"playerName\":\"PmB\"}");
            });
            raw.On("lobby_updated", (p) => { });
            raw.OnConnected += () => raw.Emit("hello", "{\"protocol\":1,\"client\":\"web\",\"build\":\"pm-test\"}");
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
            Assert.IsFalse(string.IsNullOrEmpty(tokenB), "raw identified");

            client.PickHero("valkyrie");
            raw.Emit("select_hero", "{\"lobbyId\":\"" + client.LobbyId + "\",\"heroId\":\"ignis\"}");
            client.ToggleReady();
            raw.Emit("toggle_ready", "{\"lobbyId\":\"" + client.LobbyId + "\"}");
            deadline = Time.realtimeSinceStartup + 45f;
            while (client.Phase != ClientPhase.InGame && Time.realtimeSinceStartup < deadline) {
                raw.Pump();
                yield return null;
            }
            Assert.AreEqual(ClientPhase.InGame, client.Phase, "match started: " + client.Status);

            // Snapshots flow through the REAL GameClient parsing (JsonUtility DTOs).
            deadline = Time.realtimeSinceStartup + 15f;
            while ((client.Entities.Count == 0) && Time.realtimeSinceStartup < deadline) {
                raw.Pump();
                yield return null;
            }
            Assert.Greater(client.Entities.Count, 0, "entities received");
            Assert.IsFalse(string.IsNullOrEmpty(client.MyEntityId), "entity id bound");
            Assert.IsTrue(client.Entities.ContainsKey(client.MyEntityId), "own entity present");

            // Input roundtrip through the real stack.
            client.SendAttackMove(1500f, 1000f);
            bool applied = false;
            deadline = Time.realtimeSinceStartup + 15f;
            while (Time.realtimeSinceStartup < deadline && !applied) {
                raw.Pump();
                yield return null;
                if (client.Entities.TryGetValue(client.MyEntityId, out var me) && me != null) {
                    applied = !string.IsNullOrEmpty(me.target) || me.isMoving;
                }
            }
            Assert.IsTrue(applied, "input applied to own entity");
            lobbyId = client.LobbyId;
            Assert.IsFalse(string.IsNullOrEmpty(lobbyId));

            // STOP clears the order: no attack target and no movement.
            // (targetPosition intentionally NOT asserted: JsonUtility
            // materializes absent nested objects as default instances, see
            // Json_MissingNestedObjectStaysNull for the documented rule.)
            client.SendStop();
            bool stopped = false;
            deadline = Time.realtimeSinceStartup + 15f;
            while (Time.realtimeSinceStartup < deadline && !stopped) {
                raw.Pump();
                yield return null;
                if (client.Entities.TryGetValue(client.MyEntityId, out var halted) && halted != null) {
                    stopped = string.IsNullOrEmpty(halted.target) && !halted.isMoving;
                }
            }
            Assert.IsTrue(stopped, "stop clears order");
            client.SendDodge(1600f, 1000f);
            yield return null;
            yield return null;
            Assert.AreEqual(ClientPhase.InGame, client.Phase, "alive after dodge");

            // Transport drop mid-match: auto-reconnect + token rejoin.
            string entityBefore = client.MyEntityId;
            client.DebugDropTransport();
            bool back = false;
            deadline = Time.realtimeSinceStartup + 40f;
            while (Time.realtimeSinceStartup < deadline && !back) {
                raw.Pump();
                yield return null;
                back = client.Phase == ClientPhase.InGame
                    && client.Entities.ContainsKey(entityBefore);
            }
            Assert.IsTrue(back, "rejoined after drop");
            client.SendStop();
            yield return null;
            Assert.AreEqual(ClientPhase.InGame, client.Phase, "playable after rejoin");

            raw.Dispose();
            UnityEngine.Object.DestroyImmediate(clientGo);
        }
    }
}
