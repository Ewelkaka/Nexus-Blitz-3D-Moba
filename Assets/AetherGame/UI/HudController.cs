// In-match HUD: top score bar, hero plate (portrait initial, name,
// HP/MP, KDA, level, SP), ability bar, kill feed, respawn veil,
// victory/defeat overlay. Refresh-on-snapshot; cooldown sweeps tick
// in Update. All actions route through existing GameClient methods.
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace AetherGame.UI
{
    public class HudController : MonoBehaviour
    {
        private Text _score;
        private Text _status;
        private Text _portrait;
        private Text _heroLine;
        private HealthBarController _hp;
        private ManaBarController _mp;
        private BarController _xp;
        private Text _gold;
        private AbilityBarController _abilities;
        public ShopController Shop { get; set; }
        private KillFeedController _feed;
        private GameObject _veil;
        private Text _veilLabel;
        private GameObject _end;
        private Text _endTitle;
        private Text _endDetail;

        private AetherNet.EntityDto _me;
        private AetherNet.GameClient _client;

        public void Build(Transform parent)
        {
            // Top bar.
            var top = UiTheme.MakePanel(transform, "TopBar", new Color(0.02f, 0.03f, 0.06f, 0.85f));
            UiTheme.Place(top.GetComponent<RectTransform>(), 0.5f, 1f, 0.5f, 1f, 0f, -28f, 560f, 52f);
            _score = UiTheme.Label(top.transform, "Score", UiTheme.HeaderSize, UiTheme.Gold, TextAnchor.MiddleCenter, true);
            Stretch(_score.GetComponent<RectTransform>());
            _status = UiTheme.Label(transform, "Status", UiTheme.SmallSize, UiTheme.Dim, TextAnchor.UpperCenter);
            UiTheme.Place(_status.GetComponent<RectTransform>(), 0.5f, 1f, 0.5f, 1f, 0f, -68f, 560f, 22f);

            // Hero plate (bottom-left).
            var plate = UiTheme.MakePanel(transform, "HeroPlate", new Color(0.02f, 0.03f, 0.06f, 0.85f));
            UiTheme.Border(plate, new Color(0.35f, 0.28f, 0.16f));
            UiTheme.Place(plate.GetComponent<RectTransform>(), 0f, 0f, 0f, 0f, 152f, 112f, 288f, 208f);
            _portrait = UiTheme.Label(plate.transform, "Portrait", UiTheme.TitleSize, UiTheme.Gold);
            UiTheme.Place(_portrait.GetComponent<RectTransform>(), 0f, 1f, 0f, 1f, 40f, -40f, 64f, 64f);
            _heroLine = UiTheme.Label(plate.transform, "HeroLine", UiTheme.SmallSize, UiTheme.Text, TextAnchor.MiddleLeft, true);
            UiTheme.Place(_heroLine.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -84f, 0f, 24f);
            var hpGo = new GameObject("HP", typeof(RectTransform));
            hpGo.transform.SetParent(plate.transform, false);
            UiTheme.Place(hpGo.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -116f, -16f, 26f);
            _hp = hpGo.AddComponent<HealthBarController>();
            _hp.Build(UiTheme.HpGreen, UiTheme.SmallSize);
            var mpGo = new GameObject("MP", typeof(RectTransform));
            mpGo.transform.SetParent(plate.transform, false);
            UiTheme.Place(mpGo.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -148f, -16f, 22f);
            _mp = mpGo.AddComponent<ManaBarController>();
            _mp.Build(UiTheme.MpBlue, UiTheme.SmallSize);
            var xpGo = new GameObject("XP", typeof(RectTransform));
            xpGo.transform.SetParent(plate.transform, false);
            UiTheme.Place(xpGo.GetComponent<RectTransform>(), 0f, 1f, 1f, 1f, 0f, -180f, -16f, 16f);
            _xp = xpGo.AddComponent<BarController>();
            _xp.Build(UiTheme.Teal, UiTheme.SmallSize);
            _gold = UiTheme.Label(plate.transform, "Gold", UiTheme.BodySize, UiTheme.Gold, TextAnchor.MiddleRight);
            UiTheme.Place(_gold.GetComponent<RectTransform>(), 1f, 1f, 1f, 1f, -80f, -24f, 150f, 28f);
            var shopBtn = UiTheme.Button(transform, "ShopBtn", "SHOP (P)", () => {
                if (Shop != null) Shop.SetOpen(!Shop.IsOpen);
            });
            UiTheme.Place(shopBtn.GetComponent<RectTransform>(), 1f, 1f, 1f, 1f, -100f, -40f, 170f, 46f);

            // Ability bar (bottom-center).
            var abGo = new GameObject("Abilities", typeof(RectTransform));
            abGo.transform.SetParent(transform, false);
            UiTheme.Place(abGo.GetComponent<RectTransform>(), 0.5f, 0f, 0.5f, 0f, 0f, 62f, 320f, 76f);
            var layout = abGo.AddComponent<HorizontalLayoutGroup>();
            layout.spacing = 12f;
            layout.childAlignment = TextAnchor.MiddleCenter;
            layout.childForceExpandWidth = false;
            _abilities = abGo.AddComponent<AbilityBarController>();
            _abilities.Build(abGo.transform);
            foreach (Transform c in abGo.transform) {
                var rt = c.GetComponent<RectTransform>();
                if (rt != null) rt.sizeDelta = new Vector2(68f, 76f);
            }

            // Feed (left, above plate).
            var feedGo = new GameObject("Feed", typeof(RectTransform));
            feedGo.transform.SetParent(transform, false);
            UiTheme.Place(feedGo.GetComponent<RectTransform>(), 0f, 0f, 0f, 0f, 170f, 320f, 340f, 200f);
            _feed = feedGo.AddComponent<KillFeedController>();
            _feed.Build(feedGo.transform);

            // Respawn veil.
            _veil = UiTheme.MakePanel(transform, "Veil", UiTheme.Veil);
            Stretch(_veil.GetComponent<RectTransform>());
            _veilLabel = UiTheme.Label(_veil.transform, "VeilLabel", UiTheme.TitleSize, UiTheme.Red);
            Stretch(_veilLabel.GetComponent<RectTransform>());
            _veilLabel.text = "YOU DIED";
            _veil.SetActive(false);

            // End overlay.
            _end = UiTheme.MakePanel(transform, "End", UiTheme.Veil);
            Stretch(_end.GetComponent<RectTransform>());
            _endTitle = UiTheme.Label(_end.transform, "EndTitle", 64, UiTheme.Gold, TextAnchor.MiddleCenter, true);
            UiTheme.Place(_endTitle.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, 60f, 600f, 90f);
            _endDetail = UiTheme.Label(_end.transform, "EndDetail", UiTheme.HeaderSize, UiTheme.Text);
            UiTheme.Place(_endDetail.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, -10f, 600f, 40f);
            var again = UiTheme.Button(_end.transform, "Again", "PLAY AGAIN", () => {
                var gc = AetherNet.GameClient.Instance;
                if (gc != null) Destroy(gc.gameObject);
                SceneManager.LoadScene(SceneManager.GetActiveScene().name);
            });
            UiTheme.Place(again.GetComponent<RectTransform>(), 0.5f, 0.5f, 0.5f, 0.5f, 0f, -80f, 260f, 54f);
            _end.SetActive(false);
            UiFader.Attach(gameObject);
        }

        private static void Stretch(RectTransform rt)
        {
            rt.anchorMin = Vector2.zero;
            rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero;
            rt.offsetMax = Vector2.zero;
        }

        public void Refresh(AetherNet.GameClient client)
        {
            _client = client;
            if (client == null) return;
            UiFormat.TeamScore(client.Entities.Values, out int blue, out int red);
            _score.text = UiFormat.ScoreLine(blue, red);
            _status.text = client.Status ?? "";
            _me = client.MyEntity();
            if (_me == null) {
                _heroLine.text = "waiting for snapshot…";
                return;
            }
            _portrait.text = UiFormat.PortraitLetter(_me.heroId);
            _heroLine.text = UiFormat.HeroLine(_me.heroId, _me.level, _me.kills, _me.deaths, _me.assists, _me.skillPoints);
            _hp.Refresh(_me.health, _me.maxHealth, UiFormat.HpText(_me.health, _me.maxHealth));
            _mp.Refresh(_me.mana, _me.maxMana, UiFormat.MpText(_me.mana, _me.maxMana));
            _xp.Refresh(_me.xp, UiFormat.XpForNext(_me.level), UiFormat.XpText(_me.xp, _me.level));
            _gold.text = $"{_me.gold}g";
            _abilities.Refresh(_me.abilities, _me.mana, client.LastCastAt, Time.unscaledTime,
                _me.skillPoints, (key) => client.SendUpgradeAbility(key));
            _feed.Refresh(client.Feed, Time.unscaledTime);
            _veil.SetActive(_me.isDead);
        }

        private void Update()
        {
            // Cooldown sweeps + feed fade tick cheaply; text cached inside.
            if (_client == null || _me == null) return;
            _abilities.Refresh(_me.abilities, _me.mana, _client.LastCastAt, Time.unscaledTime,
                _me.skillPoints, (key) => _client.SendUpgradeAbility(key));
            _feed.Refresh(_client.Feed, Time.unscaledTime);
        }

        public void ShowEnd(string title, string detail, bool victory)
        {
            _end.SetActive(true);
            _endTitle.text = title;
            _endTitle.color = victory ? UiTheme.Gold : UiTheme.Red;
            _endDetail.text = detail ?? "";
        }

        public void HideEnd()
        {
            _end.SetActive(false);
        }

        public bool EndVisible => _end != null && _end.activeSelf;
        public bool VeilVisible => _veil != null && _veil.activeSelf;
    }
}
