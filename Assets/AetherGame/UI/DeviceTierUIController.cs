// Shared DeviceTier row (label + Auto/LOW/MEDIUM/HIGH/ULTRA). Used by
// the start panel and the pause menu. Delegates to DeviceTierManager.
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class DeviceTierUIController : MonoBehaviour
    {
        private Text _label;

        public void Build(Transform parent)
        {
            var row = new GameObject("QualityRow", typeof(RectTransform));
            row.transform.SetParent(transform, false);
            var rt = row.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
            _label = UiTheme.Label(row.transform, "QualityLabel", UiTheme.BodySize, UiTheme.Text);
            var lrt = _label.GetComponent<RectTransform>();
            lrt.anchorMin = new Vector2(0f, 1f);
            lrt.anchorMax = new Vector2(1f, 1f);
            lrt.offsetMin = new Vector2(0f, -30f);
            lrt.offsetMax = Vector2.zero;
            var btns = new GameObject("Buttons", typeof(RectTransform));
            btns.transform.SetParent(row.transform, false);
            var brt = btns.GetComponent<RectTransform>();
            brt.anchorMin = new Vector2(0f, 0f);
            brt.anchorMax = new Vector2(1f, 0f);
            brt.offsetMin = new Vector2(0f, 8f);
            brt.offsetMax = new Vector2(0f, 60f);
            var layout = btns.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = 8f;
            layout.childAlignment = TextAnchor.MiddleCenter;
            AddTierButton(btns.transform, "Auto", null);
            foreach (QualityTier t in System.Enum.GetValues(typeof(QualityTier))) {
                AddTierButton(btns.transform, t.ToString(), t);
            }
            Refresh();
        }

        private void AddTierButton(Transform parent, string text, QualityTier? tier)
        {
            var b = UiTheme.Button(parent, "Q_" + text, text, () => {
                var mgr = DeviceTierManager.Instance;
                if (mgr == null) return;
                if (tier.HasValue) mgr.SetTier(tier.Value);
                else mgr.SetAuto();
                Refresh();
            });
            b.GetComponent<RectTransform>().sizeDelta = new Vector2(96f, 52f);
        }

        public void Refresh()
        {
            var mgr = DeviceTierManager.Instance;
            if (_label == null) return;
            _label.text = mgr == null ? "Quality: …"
                : "Quality: " + (mgr.IsAuto ? "AUTO → " + mgr.Effective : mgr.Effective.ToString());
        }
    }
}
