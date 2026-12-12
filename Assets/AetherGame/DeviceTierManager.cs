// DeviceTierManager: AUTO hardware detection + manual override +
// sustained-performance governor with hysteresis. Persists selection
// in PlayerPrefs ("AetherQuality": -1 = AUTO, else QualityTier int).
// View-only: SetQualityLevel never touches sim or networking.
using UnityEngine;

namespace AetherGame
{
    public class DeviceTierManager : MonoBehaviour
    {
        public const string PrefsKey = "AetherQuality";
        public const int AutoValue = -1;

        public static DeviceTierManager Instance { get; private set; }

        // Scene-file-free bootstrap (no .unity edits, no GUID surgery).
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void Bootstrap()
        {
            if (Instance != null) return;
            var go = new GameObject("DeviceTier");
            go.AddComponent<DeviceTierManager>();
        }

        public bool IsAuto { get; private set; }
        public QualityTier Effective { get; private set; }

        private QualityTier _ceiling = QualityTier.ULTRA;
        private float _windowAcc;
        private int _windowFrames;
        private int _badWindows;
        private int _goodWindows;
        private float _lastChange;

        private const int WindowFrames = 240;
        private const float DownFps = 25f;
        private const float UpFps = 55f;
        private const int DownWindows = 1;
        private const int UpWindows = 3;
        private const float CooldownSec = 30f;

        private void Awake()
        {
            if (Instance != null && Instance != this) {
                Destroy(gameObject);
                return;
            }
            Instance = this;
            int saved = PlayerPrefs.GetInt(PrefsKey, AutoValue);
            if (saved == AutoValue) {
                IsAuto = true;
                var detected = DeviceCapabilities.AssessLive();
                _ceiling = detected;
                Effective = detected;
            } else {
                IsAuto = false;
                Effective = ClampTier(saved);
                _ceiling = QualityTier.ULTRA;
            }
            QualityProfile.Apply(Effective);
        }

        private void OnDestroy()
        {
            if (Instance == this) Instance = null;
        }

        private static QualityTier ClampTier(int v)
        {
            if (v < 0) return QualityTier.LOW;
            if (v > (int)QualityTier.ULTRA) return QualityTier.ULTRA;
            return (QualityTier)v;
        }

        public void SetAuto()
        {
            IsAuto = true;
            PlayerPrefs.SetInt(PrefsKey, AutoValue);
            PlayerPrefs.Save();
            var detected = DeviceCapabilities.AssessLive();
            _ceiling = detected;
            ApplyTier(detected);
        }

        public void SetTier(QualityTier tier)
        {
            IsAuto = false;
            _ceiling = QualityTier.ULTRA;
            PlayerPrefs.SetInt(PrefsKey, (int)tier);
            PlayerPrefs.Save();
            ApplyTier(tier);
        }

        private void ApplyTier(QualityTier tier)
        {
            Effective = tier;
            QualityProfile.Apply(tier);
        }

        private void Update()
        {
            if (!IsAuto) return;
            float dt = Time.unscaledDeltaTime;
            if (!(dt > 0f) || !(dt < 1f)) return; // ignore hitches/pauses
            _windowAcc += dt;
            _windowFrames++;
            if (_windowFrames < WindowFrames) return;
            float avgFps = _windowFrames / _windowAcc;
            _windowAcc = 0f;
            _windowFrames = 0;

            int idx = (int)Effective;
            if (avgFps < DownFps) {
                _goodWindows = 0;
                _badWindows++;
                if (_badWindows >= DownWindows && idx > (int)QualityTier.LOW
                    && Time.unscaledTime - _lastChange >= CooldownSec) {
                    _badWindows = 0;
                    _lastChange = Time.unscaledTime;
                    ApplyTier((QualityTier)(idx - 1));
                }
            } else if (avgFps > UpFps) {
                _badWindows = 0;
                _goodWindows++;
                if (_goodWindows >= UpWindows && idx < (int)_ceiling
                    && Time.unscaledTime - _lastChange >= CooldownSec) {
                    _goodWindows = 0;
                    _lastChange = Time.unscaledTime;
                    ApplyTier((QualityTier)(idx + 1));
                }
            } else {
                _badWindows = 0;
                _goodWindows = 0;
            }
        }
    }
}
