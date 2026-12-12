// Kill feed + announcements: pooled rows (6), 8s lifetime with fade.
// Mirrors IMGUI rules (client.Feed, unscaled time window).
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class KillFeedController : MonoBehaviour
    {
        public const int PoolSize = 6;
        public const float LifetimeSec = 8f;

        private readonly List<Text> _rows = new List<Text>();
        private readonly List<CanvasGroup> _groups = new List<CanvasGroup>();
        private int _cursor;

        public void Build(Transform parent)
        {
            for (int i = 0; i < PoolSize; i++) {
                var t = UiTheme.Label(transform, "Feed" + i, UiTheme.SmallSize, UiTheme.Text, TextAnchor.MiddleLeft);
                var rt = t.GetComponent<RectTransform>();
                rt.anchorMin = new Vector2(0f, 1f);
                rt.anchorMax = new Vector2(1f, 1f);
                rt.offsetMin = new Vector2(8f, -30f * (i + 1) - 4f);
                rt.offsetMax = new Vector2(-8f, -30f * i - 4f);
                var cg = t.gameObject.AddComponent<CanvasGroup>();
                t.text = "";
                _rows.Add(t);
                _groups.Add(cg);
            }
        }

        public void Refresh(IReadOnlyList<AetherNet.GameClient.FeedEntry> feed, float now)
        {
            if (feed == null) return;
            int shown = 0;
            for (int i = feed.Count - 1; i >= 0 && shown < PoolSize; i--) {
                var f = feed[i];
                float age = now - f.at;
                if (age >= LifetimeSec) continue;
                _rows[shown].text = "• " + f.text;
                _groups[shown].alpha = age < LifetimeSec - 2f ? 1f : (LifetimeSec - age) / 2f;
                shown++;
            }
            for (int i = shown; i < PoolSize; i++) {
                _rows[i].text = "";
                _groups[i].alpha = 0f;
            }
        }
    }
}
