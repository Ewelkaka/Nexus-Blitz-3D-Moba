// Slice UI (IMGUI, zero authoring assets): connect, draft (hero + ready),
// lobby code for the second player, in-match status, match end + replay.
using UnityEngine;
using UnityEngine.SceneManagement;

namespace AetherGame
{
    public class SliceUI : MonoBehaviour
    {
        private static readonly string[] Heroes = { "valkyrie", "ignis", "shadow", "titan", "hawk" };
        private string _host = "127.0.0.1";
        private Texture2D _px;

        private Texture2D Px()
        {
            if (_px == null) {
                _px = new Texture2D(1, 1, TextureFormat.RGBA32, false);
                _px.SetPixel(0, 0, Color.white);
                _px.Apply();
            }
            return _px;
        }

        private void Bar(Rect r, float frac, Color fill, Color back)
        {
            frac = Mathf.Clamp01(frac);
            GUI.color = back;
            GUI.DrawTexture(r, Px());
            GUI.color = fill;
            GUI.DrawTexture(new Rect(r.x, r.y, r.width * frac, r.height), Px());
            GUI.color = Color.white;
        }

        private void DrawHud(AetherNet.GameClient client)
        {
            var me = client.MyEntity();
            int blue = 0;
            int red = 0;
            foreach (var e in client.Entities.Values) {
                if (e == null || e.type != "CHAMPION") continue;
                if (e.team == "BLUE") blue += e.kills;
                else if (e.team == "RED") red += e.kills;
            }
            GUILayout.Label($"BLUE {blue} — {red} RED");
            if (me == null) {
                GUILayout.Label("waiting for snapshot…");
                return;
            }
            GUILayout.Label($"{me.heroId} lv{me.level}  K/D/A {me.kills}/{me.deaths}/{me.assists}  SP:{me.skillPoints}");
            GUILayout.Label($"HP {me.health:0}/{me.maxHealth:0}");
            var hpR = GUILayoutUtility.GetRect(220f, 10f);
            Bar(hpR, me.maxHealth > 0 ? me.health / me.maxHealth : 0f,
                new Color(0.2f, 0.8f, 0.25f), new Color(0.1f, 0.1f, 0.1f));
            GUILayout.Label($"MP {me.mana:0}/{me.maxMana:0}");
            var mpR = GUILayoutUtility.GetRect(220f, 8f);
            Bar(mpR, me.maxMana > 0 ? me.mana / me.maxMana : 0f,
                new Color(0.25f, 0.5f, 1f), new Color(0.1f, 0.1f, 0.1f));
            GUILayout.BeginHorizontal();
            DrawAbility(client, me, "q", me.abilities?.q);
            DrawAbility(client, me, "w", me.abilities?.w);
            DrawAbility(client, me, "e", me.abilities?.e);
            DrawAbility(client, me, "r", me.abilities?.r);
            GUILayout.EndHorizontal();
            GUILayout.Label("RMB attack-move · Q/W/E/R · Shift dodge · S stop");
            foreach (var f in client.Feed) {
                if (Time.unscaledTime - f.at < 8f) GUILayout.Label("• " + f.text);
            }
        }

        private void DrawQualityRow()
        {
            var mgr = DeviceTierManager.Instance;
            string label = mgr == null
                ? "Quality: …"
                : "Quality: " + (mgr.IsAuto ? "AUTO → " + mgr.Effective : mgr.Effective.ToString());
            GUILayout.Label(label);
            GUILayout.BeginHorizontal();
            if (GUILayout.Button("Auto", GUILayout.Width(64))) {
                if (mgr != null) mgr.SetAuto();
            }
            foreach (QualityTier t in System.Enum.GetValues(typeof(QualityTier))) {
                if (GUILayout.Button(t.ToString(), GUILayout.Width(80))) {
                    if (mgr != null) mgr.SetTier(t);
                }
            }
            GUILayout.EndHorizontal();
        }

        private void DrawAbility(AetherNet.GameClient client, AetherNet.EntityDto me, string key, AetherNet.AbilityStateDto ab)
        {
            GUILayout.BeginVertical(GUILayout.Width(52f));
            string label = key.ToUpper() + (ab != null ? $" {ab.level}" : "");
            float cd = 0f;
            float total = 0f;
            if (ab?.data != null) total = ab.data.cooldown;
            if (client.LastCastAt.TryGetValue(key, out var sent) && total > 0f) {
                cd = Mathf.Clamp01(1f - (Time.unscaledTime - sent) / total);
            }
            bool afford = ab?.data == null || me.mana >= ab.data.manaCost;
            GUI.enabled = afford && ab != null && ab.level > 0;
            GUILayout.Box(label + (cd > 0f ? $"\n{cd * total:0.0}s" : ""), GUILayout.Width(52f), GUILayout.Height(52f));
            GUI.enabled = true;
            GUILayout.EndVertical();
        }

        private void DrawMinimap(AetherNet.GameClient client)
        {
            float w = 220f;
            float h = 150f;
            var r = new Rect(Screen.width - w - 12f, Screen.height - h - 12f, w, h);
            GUI.color = new Color(0.03f, 0.04f, 0.07f, 0.85f);
            GUI.DrawTexture(r, Px());
            GUI.color = Color.white;
            foreach (var e in client.Entities.Values) {
                if (e?.pos == null) continue;
                float px = r.x + (e.pos.x / 3000f) * r.width;
                float py = r.y + r.height - (e.pos.y / 2000f) * r.height;
                float s = e.type == "CHAMPION" ? 7f : e.type == "MINION" ? 3f : 5f;
                GUI.color = e.team == "BLUE" ? Color.cyan : e.team == "RED" ? Color.red : Color.gray;
                if (e.id == client.MyEntityId) GUI.color = Color.white;
                GUI.DrawTexture(new Rect(px - s / 2f, py - s / 2f, s, s), Px());
            }
            GUI.color = Color.white;
        }

        private void OnGUI()
        {
            // uGUI owns the screen when active (order-proof: works no matter
            // which manager instance booted first). IMGUI stays as fallback.
            if (UI.UIManager.IsActive) return;
            var client = AetherNet.GameClient.Instance;
            if (client == null) return;
            GUILayout.BeginArea(new Rect(16, 16, 420, 600));
            GUILayout.Label("AETHER RIFT (Unity slice) — " + client.Status);
            if (client.Phase == AetherNet.ClientPhase.Disconnected) {
                GUILayout.BeginHorizontal();
                GUILayout.Label("Host:", GUILayout.Width(50));
                _host = GUILayout.TextField(_host, GUILayout.Width(200));
                GUILayout.EndHorizontal();
                if (GUILayout.Button("Connect", GUILayout.Width(200))) {
                    client.host = _host.Trim().Length > 0 ? _host.Trim() : "127.0.0.1";
                    client.Connect();
                }
                DrawQualityRow();
            }
            if (client.Phase == AetherNet.ClientPhase.Lobby
                || client.Phase == AetherNet.ClientPhase.Draft) {
                GUILayout.Label("Lobby code (2nd player joins from the browser):");
                GUILayout.TextField(client.LobbyId ?? "…", GUILayout.Width(200));
                GUILayout.Label("Pick hero:");
                GUILayout.BeginHorizontal();
                foreach (var h in Heroes) {
                    if (GUILayout.Button(h)) client.PickHero(h);
                }
                GUILayout.EndHorizontal();
                GUILayout.Label("Picked: " + (client.MyHeroId ?? "—"));
                if (GUILayout.Button("Ready", GUILayout.Width(200))) client.ToggleReady();
            }
            bool inGame = client.Phase == AetherNet.ClientPhase.InGame;
            if (inGame) {
                DrawHud(client);
            }
            if (client.Phase == AetherNet.ClientPhase.Over) {
                GUILayout.Label("MATCH OVER");
                GUILayout.Label(client.MatchResult ?? "");
                if (GUILayout.Button("Play again", GUILayout.Width(200))) {
                    var gc = AetherNet.GameClient.Instance;
                    if (gc != null) Destroy(gc.gameObject);
                    SceneManager.LoadScene(SceneManager.GetActiveScene().name);
                }
            }
            GUILayout.EndArea();
            if (inGame) {
                DrawMinimap(client);
            }
        }
    }
}
