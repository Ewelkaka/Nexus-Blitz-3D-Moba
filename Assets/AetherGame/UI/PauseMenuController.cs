// Pause overlay: resume, quality row, exit to menu. Overlay-only: the
// authoritative match continues (no time freeze in multiplayer).
// Toggled by Escape while InGame.
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class PauseMenuController : MonoBehaviour
    {
        private GameObject _root;
        private DeviceTierUIController _quality;

        public bool IsOpen => _root != null && _root.activeSelf;

        public void Build(Transform parent)
        {
            _root = UiTheme.MakePanel(transform, "Pause", UiTheme.Veil);
            var rrt = _root.GetComponent<RectTransform>();
            rrt.anchorMin = Vector2.zero;
            rrt.anchorMax = Vector2.one;
            rrt.offsetMin = Vector2.zero;
            rrt.offsetMax = Vector2.zero;

            var card = UiTheme.MakePanel(_root.transform, "Card", UiTheme.Panel);
            UiTheme.Border(card, UiTheme.Gold);
            UiTheme.Place(card.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, 0f, 460f, 420f);
            var title = UiTheme.Label(card.transform, "Title", UiTheme.HeaderSize, UiTheme.Gold);
            UiTheme.Place(title.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -44f, 0f, 44f);
            title.text = "PAUSED";
            var note = UiTheme.Label(card.transform, "Note", UiTheme.SmallSize, UiTheme.Dim);
            UiTheme.Place(note.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -76f, 0f, 24f);
            note.text = "Match continues on the server";
            var resume = UiTheme.Button(card.transform, "Resume", "RESUME", () => SetOpen(false));
            UiTheme.Place(resume.GetComponent<RectTransform>(), 0.5f, 1f, 0.5f, 1f, 0f, -140f, 280f, 54f);
            var exit = UiTheme.Button(card.transform, "Exit", "EXIT TO MENU", () => {
                var gc = AetherNet.GameClient.Instance;
                if (gc != null) Destroy(gc.gameObject);
                SceneManager.LoadScene(SceneManager.GetActiveScene().name);
            });
            UiTheme.Place(exit.GetComponent<RectTransform>(), 0.5f, 1f, 0.5f, 1f, 0f, -206f, 280f, 54f);
            var qGo = new GameObject("Quality", typeof(RectTransform));
            qGo.transform.SetParent(card.transform, false);
            UiTheme.Place(qGo.GetComponent<RectTransform>(), 0f, 0f, 1f, 0f, 0f, 56f, -40f, 100f);
            _quality = qGo.AddComponent<DeviceTierUIController>();
            _quality.Build(qGo.transform);
            UiFader.Attach(_root);
            _root.SetActive(false);
        }

        public void SetOpen(bool open)
        {
            if (_root != null) _root.SetActive(open);
            if (open && _quality != null) _quality.Refresh();
        }

        public void Toggle()
        {
            SetOpen(!IsOpen);
        }

        private void Update()
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null || client.Phase != AetherNet.ClientPhase.InGame) {
                if (IsOpen) SetOpen(false);
                return;
            }
            if (Input.GetKeyDown(KeyCode.Escape)) Toggle();
            // TAB scoreboard is owned by UIManager (needs scoreboard ref).
        }
    }
}
