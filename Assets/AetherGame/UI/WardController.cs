// Ward control: HUD button + V key, cooldown sweep from the
// authoritative wardReadyAt (45s server cooldown, 900 range), aim mode
// (next left-click on the ground places, right-click/Esc cancels).
// There is no ward inventory count in the protocol — the UI shows
// cooldown only, never a fake count.
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class WardController : MonoBehaviour
    {
        public const float CooldownSec = 45f;

        private Button _button;
        private Image _sweep;
        private Text _label;
        private Camera _cam;
        public bool Armed { get; private set; }

        public void Build(Transform parent, Vector2 anchoredPos)
        {
            // Panel anchors to the (full-rect) parent, not to this logic holder.
            var go = UiTheme.MakePanel(parent, "Ward", UiTheme.PanelLight);
            UiTheme.Border(go, UiTheme.Teal, 1.5f);
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0.5f, 0f);
            rt.anchorMax = new Vector2(0.5f, 0f);
            rt.anchoredPosition = anchoredPos;
            rt.sizeDelta = new Vector2(76f, 76f);
            transform.SetParent(parent, false);
            _button = go.AddComponent<Button>();
            var colors = _button.colors;
            colors.disabledColor = new Color(0.45f, 0.45f, 0.45f);
            _button.colors = colors;
            _button.onClick.AddListener(() => SetArmed(!Armed));
            _label = UiTheme.Label(go.transform, "Key", UiTheme.BodySize, UiTheme.Teal);
            Stretch(_label.GetComponent<RectTransform>());
            _label.text = "WARD\n[V]";
            var sweepGo = new GameObject("Sweep", typeof(RectTransform), typeof(Image));
            sweepGo.transform.SetParent(go.transform, false);
            _sweep = sweepGo.GetComponent<Image>();
            _sweep.color = new Color(0f, 0f, 0f, 0.72f);
            _sweep.type = Image.Type.Filled;
            _sweep.fillMethod = Image.FillMethod.Radial360;
            _sweep.fillAmount = 0f;
            _sweep.raycastTarget = false;
            Stretch(sweepGo.GetComponent<RectTransform>());
        }

        private static void Stretch(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }

        private static double NowMs()
        {
            return (System.DateTime.UtcNow - new System.DateTime(1970, 1, 1)).TotalMilliseconds;
        }

        public void Refresh(AetherNet.EntityDto me)
        {
            if (_sweep == null) return;
            double readyAt = me != null ? me.wardReadyAt : 0;
            float frac = 0f;
            if (readyAt > 0) {
                frac = Mathf.Clamp01((float)((readyAt - NowMs()) / 1000.0 / CooldownSec));
            }
            _sweep.fillAmount = frac;
            if (_button != null) _button.interactable = frac <= 0f;
            if (_label != null) {
                _label.text = Armed ? "AIM…" : (frac > 0f ? $"WARD\n{frac * CooldownSec:0}s" : "WARD\n[V]");
            }
        }

        public void SetArmed(bool armed)
        {
            Armed = armed;
        }

        private void Update()
        {
            var client = AetherNet.GameClient.Instance;
            if (client == null || client.Phase != AetherNet.ClientPhase.InGame) {
                if (Armed) Armed = false;
                return;
            }
            if (Input.GetKeyDown(KeyCode.V)) SetArmed(!Armed);
            if (!Armed) return;
            if (Input.GetMouseButtonDown(1) || Input.GetKeyDown(KeyCode.Escape)) {
                Armed = false;
                return;
            }
            if (Input.GetMouseButtonDown(0) && CursorGround(out var hit)) {
                client.SendWard(hit.x, hit.z);
                Armed = false;
            }
        }

        private bool CursorGround(out Vector3 hit)
        {
            hit = Vector3.zero;
            if (_cam == null) {
                _cam = Camera.main;
                if (_cam == null) return false;
            }
            var ray = _cam.ScreenPointToRay(Input.mousePosition);
            var plane = new Plane(Vector3.up, 0f);
            if (!plane.Raycast(ray, out float dist)) return false;
            hit = ray.GetPoint(dist);
            return true;
        }
    }
}
