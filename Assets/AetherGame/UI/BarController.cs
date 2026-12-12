// Thin labeled fill-bar (HP/MP). Cached text: no per-frame strings
// unless values change. The controller's own GameObject is the bar
// root (caller positions its RectTransform).
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class BarController : MonoBehaviour
    {
        private Image _fill;
        private Text _label;
        private string _last = "";
        private float _lastFrac = -1f;

        public void Build(Color fillColor, int labelSize)
        {
            var bgGo = UiTheme.MakePanel(transform, "Back", UiTheme.Back);
            UiTheme.Border(bgGo, new Color(0f, 0f, 0f, 0.9f), 1f);
            Stretch(bgGo.GetComponent<RectTransform>());
            _fill = UiTheme.BarFill(transform, "Fill", fillColor);
            _label = UiTheme.Label(transform, "Label", labelSize, UiTheme.Text);
            Stretch(_label.GetComponent<RectTransform>());
        }

        private static void Stretch(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }

        public void Refresh(float v, float max, string text)
        {
            float frac = UiFormat.Frac(v, max);
            if (!Mathf.Approximately(frac, _lastFrac)) {
                _lastFrac = frac;
                if (_fill != null) _fill.fillAmount = frac;
            }
            if (text != _last) {
                _last = text;
                if (_label != null) _label.text = text;
            }
        }

        // Test hooks (read-only state, no Unity internals needed).
        public float LastFrac => _lastFrac;
        public string LastText => _last;
    }

    public class HealthBarController : BarController { }
    public class ManaBarController : BarController { }
}
