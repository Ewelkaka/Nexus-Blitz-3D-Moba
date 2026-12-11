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

        private void OnGUI()
        {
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
            if (client.Phase == AetherNet.ClientPhase.InGame) {
                var me = client.MyEntity();
                GUILayout.Label(me != null
                    ? $"lv{me.level} HP {me.health:0}/{me.maxHealth:0} K/D/A {me.kills}/{me.deaths}/{me.assists}"
                    : "waiting for snapshot…");
                GUILayout.Label($"entities: {client.Entities.Count}");
                GUILayout.Label("RMB attack-move · Q/W/E/R · Shift dodge · S stop");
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
        }
    }
}
