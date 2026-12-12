// Team-colored dot minimap (uGUI): pooled dots (80), same projection,
// sizes and colors as the IMGUI map. Anchored bottom-right.
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class MinimapController : MonoBehaviour
    {
        public const int PoolSize = 80;
        public const float MapW = 220f;
        public const float MapH = 150f;

        private readonly List<Image> _dots = new List<Image>();

        public void Build(Transform parent)
        {
            var bg = UiTheme.MakePanel(transform, "Map", new Color(0.03f, 0.04f, 0.07f, 0.85f));
            UiTheme.Border(bg, new Color(0.35f, 0.28f, 0.16f));
            var rt = bg.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(1f, 0f);
            rt.anchorMax = new Vector2(1f, 0f);
            rt.anchoredPosition = new Vector2(-MapW / 2f - 12f, MapH / 2f + 12f);
            rt.sizeDelta = new Vector2(MapW, MapH);
            for (int i = 0; i < PoolSize; i++) {
                var d = new GameObject("Dot" + i, typeof(RectTransform), typeof(Image));
                d.transform.SetParent(bg.transform, false);
                var img = d.GetComponent<Image>();
                img.raycastTarget = false;
                img.enabled = false;
                _dots.Add(img);
            }
            UiFader.Attach(gameObject);
        }

        public int ActiveDots { get; private set; }

        public void Refresh(IEnumerable<AetherNet.EntityDto> entities, string myEntityId,
            IEnumerable<AetherNet.WardDto> wards = null)
        {
            int n = 0;
            if (entities != null) {
                foreach (var e in entities) {
                    if (e?.pos == null || n >= PoolSize) continue;
                    var p = UiFormat.MinimapPos(e.pos.x, e.pos.y, MapW, MapH);
                    n = PlaceDot(n, p, UiFormat.DotSize(e.type),
                        e.id == myEntityId ? Color.white
                        : e.team == "BLUE" ? Color.cyan
                        : e.team == "RED" ? Color.red : Color.gray);
                }
            }
            if (wards != null) {
                foreach (var w in wards) {
                    if (w == null || n >= PoolSize) continue;
                    var p = UiFormat.MinimapPos(w.x, w.y, MapW, MapH);
                    n = PlaceDot(n, p, 4f, UiTheme.Teal);
                }
            }
            for (int i = n; i < PoolSize; i++) _dots[i].enabled = false;
            ActiveDots = n;
        }

        private int PlaceDot(int n, Vector2 p, float s, Color c)
        {
            var img = _dots[n];
            var rt = img.GetComponent<RectTransform>();
            rt.anchorMin = new Vector2(0f, 0f);
            rt.anchorMax = new Vector2(0f, 0f);
            rt.anchoredPosition = p;
            rt.sizeDelta = new Vector2(s, s);
            img.color = c;
            img.enabled = true;
            return n + 1;
        }
    }
}
