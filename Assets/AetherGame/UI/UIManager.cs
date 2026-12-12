// uGUI root: builds the Canvas (1920x1080 scaler) + all panels in
// code (no scene/prefab edits), switches panels by client phase,
// refreshes on snapshots, owns TAB scoreboard. Disables the legacy
// SliceUI IMGUI while active (IMGUI stays as fallback: if this
// manager is absent, SliceUI renders as before).
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class UIManager : MonoBehaviour
    {
        public static UIManager Instance { get; private set; }
        public static bool IsActive => Instance != null && Instance._ready;

        private bool _ready;
        private StartPanelController _start;
        private DraftPanelController _draft;
        private HudController _hud;
        private MinimapController _minimap;
        private ScoreboardController _scoreboard;
        private PauseMenuController _pause;
        private ShopController _shop;
        private WardController _ward;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void Bootstrap()
        {
            if (Instance != null) return;
            var go = new GameObject("UIManager");
            go.AddComponent<UIManager>();
        }

        private void Awake()
        {
            if (Instance != null && Instance != this) {
                Destroy(gameObject);
                return;
            }
            Instance = this;
            BuildCanvas();
            var client = AetherNet.GameClient.Instance;
            if (client != null) client.SnapshotsUpdated += OnSnapshots;
            var imgui = FindObjectOfType<SliceUI>();
            if (imgui != null) imgui.enabled = false; // belt & braces; OnGUI self-gates too
            _ready = true;
            Refresh();
        }

        private void OnDestroy()
        {
            var client = AetherNet.GameClient.Instance;
            if (client != null) client.SnapshotsUpdated -= OnSnapshots;
            if (Instance == this) Instance = null;
        }

        private static GameObject StretchContainer(Transform parent, string name)
        {
            // Fresh RectTransforms default to a degenerate rect; panels
            // anchor their children to these containers, so stretch them.
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
            return go;
        }

        private void BuildCanvas()
        {
            var canvasGo = new GameObject("Canvas", typeof(RectTransform),
                typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            canvasGo.transform.SetParent(transform, false);
            var canvas = canvasGo.GetComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 100;
            var scaler = canvasGo.GetComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920f, 1080f);
            scaler.matchWidthOrHeight = 0.5f;

            var startGo = StretchContainer(canvasGo.transform, "Start");
            _start = startGo.AddComponent<StartPanelController>();
            _start.Build(startGo.transform);

            var draftGo = StretchContainer(canvasGo.transform, "Draft");
            _draft = draftGo.AddComponent<DraftPanelController>();
            _draft.Build(draftGo.transform);

            var hudGo = StretchContainer(canvasGo.transform, "HUD");
            _hud = hudGo.AddComponent<HudController>();
            _hud.Build(hudGo.transform);

            var mapGo = StretchContainer(canvasGo.transform, "Minimap");
            _minimap = mapGo.AddComponent<MinimapController>();
            _minimap.Build(mapGo.transform);

            var sbGo = StretchContainer(canvasGo.transform, "Scoreboard");
            _scoreboard = sbGo.AddComponent<ScoreboardController>();
            _scoreboard.Build(sbGo.transform);

            var pauseGo = StretchContainer(canvasGo.transform, "Pause");
            _pause = pauseGo.AddComponent<PauseMenuController>();
            _pause.Build(pauseGo.transform);

            var shopGo = StretchContainer(canvasGo.transform, "Shop");
            _shop = shopGo.AddComponent<ShopController>();
            _shop.Build(shopGo.transform);
            _hud.Shop = _shop;

            var wardGo = new GameObject("WardLogic");
            wardGo.transform.SetParent(hudGo.transform, false);
            _ward = wardGo.AddComponent<WardController>();
            _ward.Build(hudGo.transform, new Vector2(220f, 62f));
        }

        private void OnSnapshots()
        {
            Refresh();
        }

        private void Update()
        {
            var client = AetherNet.GameClient.Instance;
            if (client != null && client.Phase == AetherNet.ClientPhase.InGame
                && Input.GetKeyDown(KeyCode.Tab)) {
                _scoreboard.SetVisible(!_scoreboard.IsVisible);
            }
            RefreshEndState(client);
        }

        // Phase → visible panels (pure mapping over the enum; tested).
        public void ShowFor(AetherNet.ClientPhase phase)
        {
            bool start = phase == AetherNet.ClientPhase.Disconnected
                || phase == AetherNet.ClientPhase.Connecting;
            bool draft = phase == AetherNet.ClientPhase.Lobby
                || phase == AetherNet.ClientPhase.Draft;
            bool game = phase == AetherNet.ClientPhase.InGame
                || phase == AetherNet.ClientPhase.Over;
            _start.gameObject.SetActive(start);
            _draft.gameObject.SetActive(draft);
            _hud.gameObject.SetActive(game);
            _minimap.gameObject.SetActive(phase == AetherNet.ClientPhase.InGame);
            if (!game && _scoreboard.IsVisible) _scoreboard.SetVisible(false);
            if (!game && _pause.IsOpen) _pause.SetOpen(false);
        }

        public void Refresh()
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null) return;
            ShowFor(client.Phase);
            _start.Refresh(client);
            _draft.Refresh(client);
            if (_hud.gameObject.activeSelf) {
                _hud.Refresh(client);
                var me = client.MyEntity();
                _ward.Refresh(me);
                _minimap.Refresh(client.Entities.Values, client.MyEntityId, client.Wards);
                _scoreboard.Refresh(client.Entities.Values);
                if (_shop.IsOpen) _shop.Refresh(me);
            }
            bool inGameNow = client.Phase == AetherNet.ClientPhase.InGame;
            if (!inGameNow && _shop.IsOpen) _shop.SetOpen(false);
            RefreshEndState(client);
        }

        private void RefreshEndState(AetherNet.GameClient client)
        {
            if (client == null || _hud == null) return;
            if (client.Phase == AetherNet.ClientPhase.Over) {
                bool victory = client.MatchWinner != null && client.MatchWinner == client.MyTeam;
                _hud.ShowEnd(victory ? "VICTORY" : "DEFEAT", client.MatchResult ?? "", victory);
            } else {
                _hud.HideEnd();
            }
        }
    }
}
