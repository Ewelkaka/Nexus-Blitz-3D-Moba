// Start panel: title, host field, connect, status, quality row.
// Shown while Disconnected/Connecting. Connect routes through
// the existing GameClient.Connect (host/port fields).
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class StartPanelController : MonoBehaviour
    {
        private InputField _host;
        private Text _status;
        private DeviceTierUIController _quality;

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
            UiTheme.Place(card.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, 0f, 520f, 480f);
            var title = UiTheme.Label(card.transform, "Title", UiTheme.TitleSize, UiTheme.Gold);
            UiTheme.Place(title.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -60f, 0f, 60f);
            title.text = "AETHER RIFT";
            var sub = UiTheme.Label(card.transform, "Sub", UiTheme.BodySize, UiTheme.Dim);
            UiTheme.Place(sub.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -104f, 0f, 28f);
            sub.text = "TACTICAL CLASH 3D — UNITY CLIENT";
            _host = UiTheme.Input(card.transform, "Host", "127.0.0.1");
            UiTheme.Place(_host.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -168f, -80f, 48f);
            var connect = UiTheme.Button(card.transform, "Connect", "CONNECT", () => {
                var client = AetherNet.GameClient.Instance;
                if (client == null) return;
                string h = _host.text != null ? _host.text.Trim() : "";
                client.host = h.Length > 0 ? h : "127.0.0.1";
                client.Connect();
            });
            UiTheme.Place(connect.GetComponent<RectTransform>(), 0.5f, 1f, 0.5f, 1f, 0f, -248f, 280f, 54f);
            _status = UiTheme.Label(card.transform, "Status", UiTheme.BodySize, UiTheme.Dim);
            UiTheme.Place(_status.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -300f, 0f, 28f);
            var qGo = new GameObject("Quality", typeof(RectTransform));
            qGo.transform.SetParent(card.transform, false);
            UiTheme.Place(qGo.GetComponent<RectTransform>(), 0f, 0f, 1f, 0f, 0f, 60f, -40f, 100f);
            _quality = qGo.AddComponent<DeviceTierUIController>();
            _quality.Build(qGo.transform);
            UiFader.Attach(gameObject);
        }

        public void Refresh(AetherNet.GameClient client)
        {
            if (_status != null) _status.text = client != null ? client.Status ?? "" : "";
            if (_quality != null) _quality.Refresh();
        }

        // Test hook.
        public string HostValue => _host != null ? _host.text : null;
    }
}
