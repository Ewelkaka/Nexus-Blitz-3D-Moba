// Aether Rift uGUI theme: palette, type scale, code-built widget
// factories. No scene edits, no prefabs, no font assets (built-in
// LegacyRuntime font; custom foundry type needs licensed TTFs).
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public static class UiTheme
    {
        public static readonly Color Navy = Hex("#040e22");
        public static readonly Color Panel = Hex("#081327");
        public static readonly Color PanelLight = Hex("#0e1c3a");
        public static readonly Color Gold = Hex("#c8aa6e");
        public static readonly Color Text = Hex("#f0e6d2");
        public static readonly Color Dim = Hex("#8b93b0");
        public static readonly Color Cyan = Hex("#00e5ff");
        public static readonly Color Teal = Hex("#0ac8b9");
        public static readonly Color Red = Hex("#e84057");
        public static readonly Color HpGreen = new Color(0.2f, 0.8f, 0.25f);
        public static readonly Color MpBlue = new Color(0.25f, 0.5f, 1f);
        public static readonly Color Back = new Color(0.1f, 0.1f, 0.1f);
        public static readonly Color Veil = new Color(0.02f, 0.03f, 0.06f, 0.78f);

        public const int TitleSize = 44;
        public const int HeaderSize = 26;
        public const int BodySize = 18;
        public const int SmallSize = 14;

        public static Color Hex(string hex)
        {
            Color c;
            if (ColorUtility.TryParseHtmlString(hex, out c)) return c;
            return Color.magenta; // never silent: invalid hex shows up
        }

        private static Texture2D _white;
        public static Texture2D White()
        {
            if (_white == null) {
                _white = new Texture2D(1, 1, TextureFormat.RGBA32, false);
                _white.SetPixel(0, 0, Color.white);
                _white.Apply();
            }
            return _white;
        }

        private static Font _font;
        public static Font DefaultFont()
        {
            if (_font == null) {
                _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
                if (_font == null) _font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            }
            return _font;
        }

        public static GameObject MakePanel(Transform parent, string name, Color bg)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var img = go.GetComponent<Image>();
            img.sprite = null;
            img.color = bg;
            return go;
        }

        public static void Place(RectTransform rt,
            float minX, float minY, float maxX, float maxY,
            float px, float py, float w, float h)
        {
            rt.anchorMin = new Vector2(minX, minY);
            rt.anchorMax = new Vector2(maxX, maxY);
            rt.anchoredPosition = new Vector2(px, py);
            rt.sizeDelta = new Vector2(w, h);
        }

        public static Text Label(Transform parent, string name, int size, Color c,
            TextAnchor align = TextAnchor.MiddleCenter, bool shadow = false)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var t = go.AddComponent<Text>();
            t.font = DefaultFont();
            t.fontSize = size;
            t.color = c;
            t.alignment = align;
            t.supportRichText = true;
            t.raycastTarget = false;
            if (shadow) {
                var sh = go.AddComponent<Shadow>();
                sh.effectColor = new Color(0f, 0f, 0f, 0.8f);
                sh.effectDistance = new Vector2(2f, -2f);
            }
            return t;
        }

        // Gold hairline frame around a panel/cell (single Outline effect).
        public static void Border(GameObject go, Color c, float distance = 2f)
        {
            var outline = go.AddComponent<Outline>();
            outline.effectColor = c;
            outline.effectDistance = new Vector2(distance, -distance);
            outline.useGraphicAlpha = false;
        }

        public static Button Button(Transform parent, string name, string text, UnityAction onClick)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image), typeof(Button));
            go.transform.SetParent(parent, false);
            var img = go.GetComponent<Image>();
            img.color = PanelLight;
            var b = go.GetComponent<Button>();
            Border(go, new Color(0.35f, 0.28f, 0.16f), 1.5f);
            var colors = b.colors;
            colors.normalColor = Color.white;
            colors.highlightedColor = new Color(1.2f, 1.2f, 1.2f);
            colors.pressedColor = new Color(0.8f, 0.8f, 0.8f);
            colors.disabledColor = new Color(0.45f, 0.45f, 0.45f);
            b.colors = colors;
            var label = Label(go.transform, "Text", BodySize, Text);
            var lrt = label.GetComponent<RectTransform>();
            lrt.anchorMin = Vector2.zero;
            lrt.anchorMax = Vector2.one;
            lrt.offsetMin = Vector2.zero;
            lrt.offsetMax = Vector2.zero;
            label.text = text;
            if (onClick != null) b.onClick.AddListener(onClick);
            return b;
        }

        public static InputField Input(Transform parent, string name, string value)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            go.GetComponent<Image>().color = new Color(0.04f, 0.07f, 0.14f);
            var input = go.AddComponent<InputField>();
            var textGo = new GameObject("Text", typeof(RectTransform));
            textGo.transform.SetParent(go.transform, false);
            var text = textGo.AddComponent<Text>();
            text.font = DefaultFont();
            text.fontSize = BodySize;
            text.color = Text;
            text.supportRichText = false;
            var trt = text.GetComponent<RectTransform>();
            trt.anchorMin = Vector2.zero;
            trt.anchorMax = Vector2.one;
            trt.offsetMin = new Vector2(10f, 0f);
            trt.offsetMax = new Vector2(-10f, 0f);
            input.textComponent = text;
            input.text = value;
            return input;
        }

        public static Image BarFill(Transform parent, string name, Color c)
        {
            var go = new GameObject(name, typeof(RectTransform), typeof(Image));
            go.transform.SetParent(parent, false);
            var img = go.GetComponent<Image>();
            img.color = c;
            img.type = Image.Type.Filled;
            img.fillMethod = Image.FillMethod.Horizontal;
            img.fillOrigin = 0;
            img.fillAmount = 1f;
            img.raycastTarget = false;
            var rt = go.GetComponent<RectTransform>();
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
            return img;
        }
    }
}
