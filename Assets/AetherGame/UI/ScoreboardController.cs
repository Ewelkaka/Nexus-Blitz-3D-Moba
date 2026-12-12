// TAB scoreboard: one row per champion (hero, team, lv, KDA).
// Data comes from live snapshots; hidden unless toggled.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class ScoreboardController : MonoBehaviour
    {
        private GameObject _root;
        private readonly List<Text> _rows = new List<Text>();
        private Text _title;

        public bool IsVisible => _root != null && _root.activeSelf;
        public int RowCount { get; private set; }

        public void Build(Transform parent)
        {
            _root = UiTheme.MakePanel(transform, "Scoreboard", new Color(0.02f, 0.03f, 0.06f, 0.92f));
            var rt = _root.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0.5f, 0.5f);
            rt.anchorMax = new Vector2(0.5f, 0.5f);
            rt.anchoredPosition = Vector2.zero;
            rt.sizeDelta = new Vector2(520f, 360f);
            _title = UiTheme.Label(_root.transform, "Title", UiTheme.HeaderSize, UiTheme.Gold);
            var trt = _title.GetComponent<RectTransform>();
            trt.anchorMin = new Vector2(0f, 1f);
            trt.anchorMax = new Vector2(1f, 1f);
            trt.offsetMin = new Vector2(0f, -52f);
            trt.offsetMax = new Vector2(0f, -8f);
            _title.text = "SCOREBOARD";
            UiTheme.Border(_root, UiTheme.Gold);
            for (int i = 0; i < 10; i++) {
                if (i % 2 == 0) {
                    var zebra = UiTheme.MakePanel(_root.transform, "Zebra" + i, new Color(1f, 1f, 1f, 0.03f));
                    var zrt = zebra.GetComponent<RectTransform>();
                    zrt.anchorMin = new Vector2(0f, 1f);
                    zrt.anchorMax = new Vector2(1f, 1f);
                    zrt.offsetMin = new Vector2(12f, -84f - 28f * i);
                    zrt.offsetMax = new Vector2(-12f, -60f - 28f * i);
                }
                var t = UiTheme.Label(_root.transform, "Row" + i, UiTheme.BodySize, UiTheme.Text, TextAnchor.MiddleLeft);
                var rrt = t.GetComponent<RectTransform>();
                rrt.anchorMin = new Vector2(0f, 1f);
                rrt.anchorMax = new Vector2(1f, 1f);
                rrt.offsetMin = new Vector2(24f, -84f - 28f * i);
                rrt.offsetMax = new Vector2(-24f, -60f - 28f * i);
                _rows.Add(t);
            }
            UiFader.Attach(_root);
            _root.SetActive(false);
        }

        public void SetVisible(bool v)
        {
            if (_root != null) _root.SetActive(v);
        }

        public void Refresh(IEnumerable<AetherNet.EntityDto> entities)
        {
            int n = 0;
            if (entities != null) {
                foreach (var e in entities) {
                    if (e == null || e.type != "CHAMPION" || n >= _rows.Count) continue;
                    _rows[n].text = $"{e.team}  {e.heroId}  lv{e.level}  " +
                        $"K/D/A {UiFormat.Kda(e.kills, e.deaths, e.assists)}";
                    _rows[n].color = e.team == "BLUE" ? UiTheme.Cyan
                        : e.team == "RED" ? UiTheme.Red : UiTheme.Text;
                    n++;
                }
            }
            for (int i = n; i < _rows.Count; i++) _rows[i].text = "";
            RowCount = n;
        }
    }
}
