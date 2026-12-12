// Aether Rift Unity slice client: transport + match state machine.
// Flow: connect -> hello -> identify -> create/join lobby -> draft ->
// ready -> snapshots -> input. Snapshots update on the Unity thread via
// SocketIOClient.Pump(). Reconnect replays hello + rejoin when possible.
using System;
using System.Collections.Generic;
using UnityEngine;

namespace AetherNet
{
    public enum ClientPhase
    {
        Disconnected,
        Connecting,
        Lobby,
        Draft,
        Starting,
        InGame,
        Over,
    }

    public class GameClient : MonoBehaviour
    {
        public static GameClient Instance { get; private set; }

        [Header("Server")]
        public string host = "127.0.0.1";
        public int port = 3000;
        public int startingGold = 500;

        public ClientPhase Phase { get; private set; } = ClientPhase.Disconnected;
        public string Status { get; private set; } = "idle";
        public string LobbyId { get; private set; }
        public string MyHeroId { get; private set; }
        public string MyEntityId { get; private set; }
        public string MyTeam { get; private set; }
        public string MatchWinner { get; private set; }
        public string MatchResult { get; private set; }
        public string PlayerKey { get; private set; }

        public readonly Dictionary<string, EntityDto> Entities = new Dictionary<string, EntityDto>();
        /// <summary>Last raw snapshot payload (diagnostics only).</summary>
        public string LastSnapshotJson { get; private set; }
        public event Action SnapshotsUpdated;

        public struct FeedEntry
        {
            public string text;
            public float at;
        }

        private readonly List<FeedEntry> _feed = new List<FeedEntry>();
        public IReadOnlyList<FeedEntry> Feed => _feed;

        private void PushFeed(string text)
        {
            _feed.Add(new FeedEntry { text = text, at = Time.unscaledTime });
            while (_feed.Count > 8) _feed.RemoveAt(0);
        }

        private SocketIOClient _net;
        private bool _transportWasOpen;
        private string _token;
        private bool _rejoinArmed;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            DontDestroyOnLoad(gameObject);
            PlayerKey = PlayerPrefs.GetString("aether.playerKey", "");
            if (string.IsNullOrEmpty(PlayerKey)) {
                PlayerKey = Guid.NewGuid().ToString();
                PlayerPrefs.SetString("aether.playerKey", PlayerKey);
                PlayerPrefs.Save();
            }
            _token = PlayerPrefs.GetString("aether.token", "");
        }

        private void OnDestroy()
        {
            if (Instance == this) Instance = null;
            try { _net?.Dispose(); } catch { }
        }

        public async void Connect()
        {
            if (Phase != ClientPhase.Disconnected) return;
            Phase = ClientPhase.Connecting;
            Status = "connecting…";
            try { _net?.Dispose(); } catch { }
            _net = new SocketIOClient();
            _transportWasOpen = false;
            _net.OnConnected += () => {
                // First connect binds the entity; rejoins keep the ORIGINAL
                // entity id (the engine never renames it).
                if (string.IsNullOrEmpty(MyEntityId) && !string.IsNullOrEmpty(_net.SocketId)) {
                    MyEntityId = _net.SocketId;
                }
                _net.EmitJson("hello", new HelloData());
            };
            OnConnected_Subscribe();
            try {
                await _net.ConnectAsync(host, port);
            } catch (Exception e) {
                Status = "connect failed: " + e.Message;
                Phase = ClientPhase.Disconnected;
            }
        }

        private float _nextRetryAt;

        private void Update()
        {
            _net?.Pump();
            if (_net == null) return;
            if (_net.TransportOpen) _transportWasOpen = true;
            if (!_transportWasOpen) return;
            // Transport drop mid-match: reconnect, then rejoin on welcome.
            if (!_net.TransportOpen && Phase == ClientPhase.InGame
                && !string.IsNullOrEmpty(_token) && Time.unscaledTime >= _nextRetryAt) {
                _nextRetryAt = Time.unscaledTime + 3f;
                Status = "reconnecting…";
                _rejoinArmed = true;
                Phase = ClientPhase.Connecting;
                ConnectFromDrop();
                return;
            }
            // Drop outside a match: release to the connect screen instead of
            // dead-ending (Connect refuses unless Disconnected).
            if (ConnectRules.ShouldResetToDisconnected(Phase.ToString(), _net.TransportOpen)) {
                Phase = ClientPhase.Disconnected;
                Status = "disconnected";
                Entities.Clear();
            }
        }

        private async void ConnectFromDrop()
        {
            var keepNet = _net;
            _net = new SocketIOClient();
            _transportWasOpen = false;
            try { keepNet?.Dispose(); } catch { }
            _net.OnConnected += () => {
                _net.EmitJson("hello", new HelloData());
            };
            OnConnected_Subscribe();
            try {
                await _net.ConnectAsync(host, port);
            } catch {
                Phase = ClientPhase.InGame; // retry on next window
            }
        }

        private void OnConnected_Subscribe()
        {
            _net.On("welcome", OnWelcome);
            _net.On("kill_feed", OnKillFeed);
            _net.On("announce", OnAnnounce);
            _net.On("incompatible", OnIncompatible);
            _net.On("ranked_profile", OnProfile);
            _net.On("lobby_created", OnLobby);
            _net.On("lobby_updated", OnLobby);
            _net.On("lobby_error", OnLobbyError);
            _net.On("match_starting", OnMatchStarting);
            _net.On("game_start", OnGameStart);
            _net.On("game_state_update", OnSnapshot);
            _net.On("game_over", OnGameOver);
            _net.On("rejoin_ok", OnRejoinOk);
            _net.On("rejoin_failed", OnRejoinFailed);
        }

        private void OnWelcome(string json)
        {
            string matchId = PlayerPrefs.GetString("aether.match", "");
            if (_rejoinArmed && !string.IsNullOrEmpty(_token) && !string.IsNullOrEmpty(matchId)) {
                Status = "rejoining…";
                _net.Emit("rejoin", JsonUtility.ToJson(new RejoinData(_token, matchId)));
                return;
            }
            _rejoinArmed = false;
            Status = "identify…";
            _net.Emit("ranked_identify", JsonUtility.ToJson(new IdentifyData(PlayerKey)));
        }

        private void OnIncompatible(string json)
        {
            var d = JsonUtility.FromJson<IncompatibleData>(json);
            Status = "server requires protocol " + d.minProtocol;
            Phase = ClientPhase.Disconnected;
        }

        private void OnKillFeed(string json)
        {
            try {
                var d = JsonUtility.FromJson<KillFeedData>(json);
                if (d != null) PushFeed("⚔ " + ShortId(d.killerId) + " → " + ShortId(d.targetId));
            } catch { }
        }

        private void OnAnnounce(string json)
        {
            try {
                var d = JsonUtility.FromJson<AnnounceData>(json);
                string text = d != null ? (d.text ?? d.message) : null;
                if (!string.IsNullOrEmpty(text)) PushFeed(text);
            } catch { }
        }

        private static string ShortId(string id)
        {
            if (string.IsNullOrEmpty(id)) return "?";
            return id.Length > 8 ? id.Substring(0, 8) : id;
        }

        private void OnProfile(string json)
        {
            var d = JsonUtility.FromJson<RankedProfileData>(json);
            if (d == null) return;
            if (!string.IsNullOrEmpty(d.token)) {
                _token = d.token;
                PlayerPrefs.SetString("aether.token", _token);
                PlayerPrefs.Save();
            } else if (string.IsNullOrEmpty(_token)) {
                _token = PlayerPrefs.GetString("aether.token", "");
            }
            if (Phase == ClientPhase.Connecting) {
                Status = "lobby…";
                // CUSTOM lobbies accept 500/1000/2000 starting gold (server
                // validates; anything else falls back to 500 there too).
                string mode = startingGold == 500 ? "NORMAL" : "CUSTOM";
                _net.Emit("create_lobby", "{\"playerName\":\"Unity\",\"mode\":\"" + mode
                    + "\",\"startingGold\":" + startingGold + "}");
            }
        }

        private void OnLobby(string json)
        {
            var lobby = JsonUtility.FromJson<LobbyDto>(json);
            if (lobby == null || string.IsNullOrEmpty(lobby.id)) return;
            LobbyId = lobby.id;
            PickOwnTeam(lobby);
            if (Phase == ClientPhase.Connecting) {
                Phase = ClientPhase.Lobby;
                Status = "lobby " + lobby.id + " — pick a hero";
            }
            if (Phase == ClientPhase.Lobby || Phase == ClientPhase.Draft) {
                Phase = lobby.status == "WAITING" ? ClientPhase.Draft : Phase;
            }
        }

        private void OnLobbyError(string json)
        {
            Status = "lobby error: " + json;
        }

        private void OnMatchStarting(string json)
        {
            Phase = ClientPhase.Starting;
            Status = "match starting…";
        }

        // Teams are assigned at match start; lobby_updated never carries
        // them, so game_start is the only team source (D5: MyTeam was "").
        private void PickOwnTeam(LobbyDto lobby)
        {
            if (lobby?.players == null || _net == null) return;
            foreach (var p in lobby.players) {
                if (p != null && p.id == _net.SocketId && !string.IsNullOrEmpty(p.team)) {
                    MyTeam = p.team;
                }
            }
        }

        private void OnGameStart(string json)
        {
            Phase = ClientPhase.InGame;
            Status = "in match";
            try {
                PickOwnTeam(JsonUtility.FromJson<LobbyDto>(json));
            } catch { }
            if (!string.IsNullOrEmpty(LobbyId)) {
                PlayerPrefs.SetString("aether.match", LobbyId);
                PlayerPrefs.Save();
            }
        }

        public readonly List<WardDto> Wards = new List<WardDto>();

        private void OnSnapshot(string json)
        {
            LastSnapshotJson = json;
            var snap = JsonUtility.FromJson<SnapshotData>(json);
            if (snap == null || snap.entities == null) return;
            Entities.Clear();
            foreach (var e in snap.entities) {
                if (e != null && !string.IsNullOrEmpty(e.id)) Entities[e.id] = e;
            }
            Wards.Clear();
            if (snap.wards != null) {
                foreach (var w in snap.wards) {
                    if (w != null && !string.IsNullOrEmpty(w.id)) Wards.Add(w);
                }
            }
            if (string.IsNullOrEmpty(MyEntityId)) {
                // Our entity is the champion nearest our spawn until seen moving.
                foreach (var e in snap.entities) {
                    if (e.type == "CHAMPION" && e.team == "BLUE") { MyEntityId = e.id; break; }
                }
            }
            try { SnapshotsUpdated?.Invoke(); } catch { }
        }

        private void OnGameOver(string json)
        {
            Phase = ClientPhase.Over;
            MatchResult = json;
            Status = "match over";
            _rejoinArmed = false;
            try {
                var over = JsonUtility.FromJson<GameOverData>(json);
                if (over != null) MatchWinner = over.winner;
            } catch { }
            PlayerPrefs.DeleteKey("aether.match");
        }

        private void OnRejoinOk(string json)
        {
            Phase = ClientPhase.InGame;
            Status = "rejoined";
            _rejoinArmed = false;
        }

        private void OnRejoinFailed(string json)
        {
            Status = "rejoin failed: " + json;
            Phase = ClientPhase.Disconnected;
        }

        // ---- Outgoing intents ----

        public void PickHero(string heroId)
        {
            MyHeroId = heroId;
            _net?.Emit("select_hero", JsonUtility.ToJson(new LobbyRef(LobbyId) { heroId = heroId }));
        }

        public void ToggleReady()
        {
            _net?.Emit("toggle_ready", JsonUtility.ToJson(new LobbyRef(LobbyId)));
        }

        public void SendMove(float x, float y)
        {
            var d = new GameInputData { type = "MOVE" };
            d.data.x = x; d.data.y = y; d.data.isWorld = true;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        public void SendAttackMove(float x, float y)
        {
            var d = new GameInputData { type = "ATTACK_MOVE" };
            d.data.x = x; d.data.y = y; d.data.isWorld = true;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        /// <summary>Local send timestamps per ability key (cooldown sweep prediction).</summary>
        public readonly Dictionary<string, float> LastCastAt = new Dictionary<string, float>();

        public void SendAbility(string key, float x, float y)
        {
            var d = new GameInputData { type = "ABILITY" };
            d.data.key = key; d.data.x = x; d.data.y = y; d.data.isWorld = true;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
            LastCastAt[key] = Time.unscaledTime;
        }

        public void SendStop()
        {
            var d = new GameInputData { type = "STOP" };
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        public void SendDodge(float x, float y)
        {
            var d = new GameInputData { type = "DODGE" };
            d.data.x = x; d.data.y = y; d.data.isWorld = true;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        // abilityId is the server ability data id (e.g. "valk_q"), NOT the
        // slot letter — the server matches upgrades by data id (web parity).
        public void SendUpgradeAbility(string abilityId)
        {
            var d = new GameInputData { type = "UPGRADE_ABILITY" };
            d.data.key = abilityId;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        // Discrete economy actions are debounced per action+target (500ms):
        // the server validates everything, this only stops double-clicks
        // from spamming. Movement/abilities/upgrade stay unthrottled.
        private readonly Dictionary<string, float> _lastDiscreteAt = new Dictionary<string, float>();

        public bool TryDiscrete(string actionKey)
        {
            float now = Time.unscaledTime;
            if (_lastDiscreteAt.TryGetValue(actionKey, out var last) && now - last < 0.5f) return false;
            _lastDiscreteAt[actionKey] = now;
            return true;
        }

        public void SendBuyItem(string itemId)
        {
            if (!TryDiscrete("buy:" + itemId)) return;
            var d = new GameInputData { type = "BUY_ITEM" };
            d.data.itemId = itemId;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        public void SendSellItem(int itemIndex)
        {
            if (!TryDiscrete("sell:" + itemIndex)) return;
            var d = new GameInputData { type = "SELL_ITEM" };
            d.data.itemIndex = itemIndex;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        public void SendUseItem(int slot)
        {
            if (!TryDiscrete("use:" + slot)) return;
            var d = new GameInputData { type = "USE_ITEM" };
            d.data.slot = slot;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        public void SendWard(float x, float y)
        {
            if (!TryDiscrete("ward")) return;
            var d = new GameInputData { type = "WARD" };
            d.data.x = x; d.data.y = y; d.data.isWorld = true;
            _net?.Emit("game_input", JsonUtility.ToJson(d));
        }

        public EntityDto MyEntity()
        {
            if (!string.IsNullOrEmpty(MyEntityId) && Entities.TryGetValue(MyEntityId, out var e)) return e;
            return null;
        }

        /// <summary>Test hook: simulates a transport drop (PlayMode rejoin test).
        /// Keeps the client object so Update() runs the reconnect path.</summary>
        public void DebugDropTransport()
        {
            try { _net?.Dispose(); } catch { }
        }

        [Serializable]
        private class IdentifyData
        {
            public string playerKey;
            public string name = "Unity";
            public IdentifyData(string key) { playerKey = key; }
        }

        [Serializable]
        private class LobbyRef
        {
            public string lobbyId;
            public string heroId;
            public LobbyRef(string id) { lobbyId = id; }
        }

        [Serializable]
        private class RejoinData
        {
            public string token;
            public string matchId;
            public RejoinData(string t, string m) { token = t; matchId = m; }
        }

        [Serializable]
        private class GameOverData
        {
            public string winner;
        }

        [Serializable]
        private class KillFeedData
        {
            public string killerId;
            public string targetId;
        }

        [Serializable]
        private class AnnounceData
        {
            public string text;
            public string message;
        }
    }
}
