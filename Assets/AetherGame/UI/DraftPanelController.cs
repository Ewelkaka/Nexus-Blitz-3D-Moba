// Draft panel: lobby code, hero pick buttons, picked label, ready.
// Routes through existing PickHero/ToggleReady only.
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class DraftPanelController : MonoBehaviour
    {
        private static readonly string[] Heroes = { "valkyrie", "ignis", "shadow", "titan", "hawk" };
        private Text _code;
        private Text _picked;
        private Text _status;

        public void Build(Transform parent)
        {
            var root = UiTheme.MakePanel(transform, "Root", UiTheme.Veil);
            var rrt = root.GetComponent<RectTransform>();
            rrt.anchorMin = Vector2.zero;
            rrt.anchorMax = Vector2.one;
            rrt.offsetMin = Vector2.zero;
            rrt.offsetMax = Vector2.zero;

            var card = UiTheme.MakePanel(root.transform, "Card", UiTheme.Panel);
            UiTheme.Border(card, UiTheme.Gold);
            UiTheme.Place(card.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, 0f, 560f, 420f);
            var title = UiTheme.Label(card.transform, "Title", UiTheme.HeaderSize, UiTheme.Gold);
            UiTheme.Place(title.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -44f, 0f, 44f);
            title.text = "DRAFT";
            var hint = UiTheme.Label(card.transform, "Hint", UiTheme.SmallSize, UiTheme.Dim);
            UiTheme.Place(hint.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -80f, 0f, 24f);
            hint.text = "Lobby code (2nd player joins from the browser):";
            _code = UiTheme.Label(card.transform, "Code", UiTheme.HeaderSize, UiTheme.Cyan);
            UiTheme.Place(_code.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -116f, 0f, 36f);
            var row = new GameObject("Heroes", typeof(RectTransform));
            row.transform.SetParent(card.transform, false);
            UiTheme.Place(row.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -180f, -20f, 56f);
            var layout = row.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = 8f;
            layout.childAlignment = TextAnchor.MiddleCenter;
            foreach (var h in Heroes) {
                string hero = h;
                var b = UiTheme.Button(row.transform, "Hero_" + hero, hero, () => {
                    var client = AetherNet.GameClient.Instance;
                    if (client != null) client.PickHero(hero);
                });
                b.GetComponent<RectTransform>().sizeDelta = new Vector2(100f, 52f);
            }
            _picked = UiTheme.Label(card.transform, "Picked", UiTheme.BodySize, UiTheme.Text);
            UiTheme.Place(_picked.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -232f, 0f, 30f);
            var ready = UiTheme.Button(card.transform, "Ready", "READY", () => {
                var client = AetherNet.GameClient.Instance;
                if (client != null) client.ToggleReady();
            });
            UiTheme.Place(ready.GetComponent<RectTransform>(), 0.5f, 1f, 0.5f, 1f, 0f, -300f, 280f, 54f);
            _status = UiTheme.Label(card.transform, "Status", UiTheme.SmallSize, UiTheme.Dim);
            UiTheme.Place(_status.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -344f, 0f, 24f);
            UiFader.Attach(gameObject);
        }

        public void Refresh(AetherNet.GameClient client)
        {
            if (client == null) return;
            _code.text = client.LobbyId ?? "…";
            _picked.text = "Picked: " + (client.MyHeroId ?? "—");
            _status.text = client.Status ?? "";
        }
    }
}
