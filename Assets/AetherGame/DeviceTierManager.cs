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
        private readonly GovernorCore _governor = new GovernorCore();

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
            int next = _governor.Push(Time.unscaledDeltaTime, Time.unscaledTime,
                (int)Effective, (int)_ceiling, (int)QualityTier.LOW);
            if (next >= 0) ApplyTier((QualityTier)next);
        }
    }
}
