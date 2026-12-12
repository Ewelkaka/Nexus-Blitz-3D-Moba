// Q/W/E/R bar: key label, level pips, radial cooldown sweep, mana
// cost, affordable/active dimming. Mirrors IMGUI rules (client
// LastCastAt prediction, mana gate, level>0 gate).
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class AbilityBarController : MonoBehaviour
    {
        private class Slot
        {
            public string key;
            public Text keyLabel;
            public Text levelLabel;
            public Text costLabel;
            public Text cdLabel;
            public Image sweep;
            public Image bg;
            public string lastLevel = "";
            public string lastCost = "";
            public string lastCd = "";
            public float lastFrac = -1f;
        }

        private readonly List<Slot> _slots = new List<Slot>();
        private static readonly string[] Keys = { "q", "w", "e", "r" };

        public void Build(Transform parent)
        {
            foreach (var key in Keys) {
                var cell = UiTheme.MakePanel(parent, "Ability_" + key, UiTheme.PanelLight);
                UiTheme.Border(cell, new Color(0.35f, 0.28f, 0.16f), 1.5f);
                var bg = cell.GetComponent<Image>();
                var keyLabel = UiTheme.Label(cell.transform, "Key", UiTheme.BodySize, UiTheme.Gold);
                PlaceFull(keyLabel.GetComponent<RectTransform>());
                keyLabel.text = key.ToUpperInvariant();
                keyLabel.alignment = TextAnchor.UpperCenter;
                var sweepGo = new GameObject("Sweep", typeof(RectTransform), typeof(Image));
                sweepGo.transform.SetParent(cell.transform, false);
                var sweep = sweepGo.GetComponent<Image>();
                sweep.color = new Color(0f, 0f, 0f, 0.72f);
                sweep.type = Image.Type.Filled;
                sweep.fillMethod = Image.FillMethod.Radial360;
                sweep.fillOrigin = 2; // top
                sweep.fillClockwise = false;
                sweep.fillAmount = 0f;
                sweep.raycastTarget = false;
                PlaceFull(sweepGo.GetComponent<RectTransform>());
                var cdLabel = UiTheme.Label(cell.transform, "Cd", UiTheme.BodySize, UiTheme.Text);
                PlaceFull(cdLabel.GetComponent<RectTransform>());
                var levelLabel = UiTheme.Label(cell.transform, "Level", UiTheme.SmallSize, UiTheme.Cyan);
                var lrt = levelLabel.GetComponent<RectTransform>();
                lrt.anchorMin = new Vector2(0f, 0f);
                lrt.anchorMax = new Vector2(1f, 0f);
                lrt.offsetMin = new Vector2(0f, 2f);
                lrt.offsetMax = new Vector2(0f, 20f);
                var costLabel = UiTheme.Label(cell.transform, "Cost", UiTheme.SmallSize, UiTheme.MpBlue);
                var crt = costLabel.GetComponent<RectTransform>();
                crt.anchorMin = new Vector2(0f, 1f);
                crt.anchorMax = new Vector2(1f, 1f);
                crt.offsetMin = new Vector2(0f, -18f);
                crt.offsetMax = new Vector2(0f, -2f);
                _slots.Add(new Slot {
                    key = key, keyLabel = keyLabel, levelLabel = levelLabel,
                    costLabel = costLabel, cdLabel = cdLabel, sweep = sweep, bg = bg,
                });
            }
        }

        private static void PlaceFull(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }

        // mana: hero mana pool; lastCastAt: client prediction map; now: unscaled time.
        public void Refresh(AetherNet.AbilitySlots slots, float mana,
            Dictionary<string, float> lastCastAt, float now)
        {
            var states = new AetherNet.AbilityStateDto[] {
                slots?.q, slots?.w, slots?.e, slots?.r,
            };
            for (int i = 0; i < _slots.Count; i++) {
                var s = _slots[i];
                var ab = states[i];
                float total = ab?.data != null ? ab.data.cooldown : 0f;
                float frac = 0f;
                if (lastCastAt != null && lastCastAt.TryGetValue(s.key, out var sent)) {
                    frac = UiFormat.CdFraction(sent, total, now);
                }
                if (!Mathf.Approximately(frac, s.lastFrac)) {
                    s.lastFrac = frac;
                    s.sweep.fillAmount = frac;
                }
                string cd = UiFormat.CdText(frac, total);
                if (cd != s.lastCd) { s.lastCd = cd; s.cdLabel.text = cd; }
                string lv = ab != null ? $"lv {ab.level}/{ab.maxLevel}" : "—";
                if (lv != s.lastLevel) { s.lastLevel = lv; s.levelLabel.text = lv; }
                string cost = ab?.data != null ? $"{ab.data.manaCost:0}" : "";
                if (cost != s.lastCost) { s.lastCost = cost; s.costLabel.text = cost; }
                bool usable = ab != null && ab.level > 0 && (ab.data == null || mana >= ab.data.manaCost);
                s.bg.color = usable ? UiTheme.PanelLight : new Color(0.05f, 0.06f, 0.1f);
                s.keyLabel.color = usable ? UiTheme.Gold : UiTheme.Dim;
            }
        }
    }
}
