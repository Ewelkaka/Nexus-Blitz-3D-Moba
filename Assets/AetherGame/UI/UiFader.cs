// Fade-in transition: plays automatically whenever the panel is
// enabled (0 → 1 alpha over 0.18s, unscaled time). Attach to panel
// roots; zero call-site code.
using UnityEngine;

namespace AetherGame.UI
{
    [RequireComponent(typeof(CanvasGroup))]
    public class UiFader : MonoBehaviour
    {
        public const float DurationSec = 0.18f;

        private CanvasGroup _cg;
        private float _t;

        private void Awake()
        {
            _cg = GetComponent<CanvasGroup>();
        }

        private void OnEnable()
        {
            _t = 0f;
            if (_cg == null) _cg = GetComponent<CanvasGroup>();
            if (_cg != null) {
                _cg.alpha = 0f;
                _cg.interactable = true;
            }
        }

        private void Update()
        {
            if (_cg == null || _cg.alpha >= 1f) return;
            _t += Time.unscaledDeltaTime;
            _cg.alpha = Mathf.Clamp01(_t / DurationSec);
        }

        public static UiFader Attach(GameObject go)
        {
            if (go.GetComponent<CanvasGroup>() == null) go.AddComponent<CanvasGroup>();
            var fader = go.GetComponent<UiFader>();
            if (fader == null) fader = go.AddComponent<UiFader>();
            return fader;
        }
    }
}
