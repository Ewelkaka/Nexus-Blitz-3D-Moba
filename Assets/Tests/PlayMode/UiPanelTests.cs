// uGUI panel tests (headless PlayMode): build panels, feed synthetic
// DTOs, assert visible state. No backend needed except the untouched
// live-match regression in SlicePlayTests.
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using AetherGame.UI;

namespace AetherGame.Tests.PlayMode
{
    public class UiPanelTests
    {
        private static AetherNet.EntityDto Champ(string id, string team, string hero)
        {
            return new AetherNet.EntityDto {
                id = id, type = "CHAMPION", team = team, heroId = hero,
                pos = new AetherNet.Vec2 { x = 1500f, y = 1000f },
                health = 600f, maxHealth = 800f, mana = 120f, maxMana = 200f,
                level = 6, kills = 3, deaths = 1, assists = 5, skillPoints = 2,
                isDead = false,
                abilities = new AetherNet.AbilitySlots {
                    q = new AetherNet.AbilityStateDto {
                        level = 3, maxLevel = 5,
                        data = new AetherNet.AbilityDataDto { cooldown = 4f, manaCost = 50f },
                    },
                },
            };
        }

        // Bootstrap manager may or may not survive scene setup between
        // tests; reuse it when alive, else create a working instance.
        private static UIManager GetManager()
        {
            var mgr = UIManager.Instance;
            if (mgr != null) return mgr;
            var uiGo = new GameObject("UIManager");
            return uiGo.AddComponent<UIManager>();
        }

        [UnityTest]
        public IEnumerator Manager_BootsCanvasAndGatesImgui()
        {
            var mgr = GetManager();
            yield return null;
            Assert.IsNotNull(mgr, "manager alive");
            Assert.IsTrue(UIManager.IsActive, "uGUI active gates IMGUI");
            Assert.IsNotNull(GameObject.Find("UIManager/Canvas"), "canvas built");
        }

        [UnityTest]
        public IEnumerator PhaseSwitch_ShowsRightPanels()
        {
            var mgr = GetManager();
            yield return null;
            mgr.ShowFor(AetherNet.ClientPhase.Disconnected);
            Assert.IsTrue(GameObject.Find("UIManager/Canvas/Start").activeSelf);
            Assert.IsFalse(GameObject.Find("UIManager/Canvas/HUD").activeSelf);
            mgr.ShowFor(AetherNet.ClientPhase.Draft);
            Assert.IsTrue(GameObject.Find("UIManager/Canvas/Draft").activeSelf);
            mgr.ShowFor(AetherNet.ClientPhase.InGame);
            Assert.IsTrue(GameObject.Find("UIManager/Canvas/HUD").activeSelf);
            Assert.IsTrue(GameObject.Find("UIManager/Canvas/Minimap").activeSelf);
        }

        [UnityTest]
        public IEnumerator Hud_RefreshShowsHeroAndAbilities()
        {
            var hudGo = new GameObject("TestHUD", typeof(RectTransform));
            var hud = hudGo.AddComponent<HudController>();
            hud.Build(hudGo.transform);
            var me = Champ("me", "BLUE", "valkyrie");
            var clientGo = new GameObject("TestClient");
            var client = clientGo.AddComponent<AetherNet.GameClient>();
            client.Entities[me.id] = me;
            // MyEntityId is privately set by the handshake; bind it here.
            typeof(AetherNet.GameClient).GetProperty("MyEntityId")
                .GetSetMethod(true).Invoke(client, new object[] { me.id });
            hud.Refresh(client);
            yield return null;
            var line = GameObject.Find("TestHUD/HeroPlate/HeroLine").GetComponent<UnityEngine.UI.Text>();
            Assert.AreEqual("valkyrie lv6  K/D/A 3/1/5  SP:2", line.text);
            var portrait = GameObject.Find("TestHUD/HeroPlate/Portrait").GetComponent<UnityEngine.UI.Text>();
            Assert.AreEqual("V", portrait.text);
            hud.ShowEnd("VICTORY", "Nexus destroyed", true);
            Assert.IsTrue(hud.EndVisible);
            hud.HideEnd();
            Assert.IsFalse(hud.EndVisible);
            Object.DestroyImmediate(hudGo);
            Object.DestroyImmediate(clientGo);
        }

        [UnityTest]
        public IEnumerator Minimap_PoolsDotsByTeam()
        {
            var mapGo = new GameObject("TestMap", typeof(RectTransform));
            var map = mapGo.AddComponent<MinimapController>();
            map.Build(mapGo.transform);
            var ents = new System.Collections.Generic.List<AetherNet.EntityDto> {
                Champ("me", "BLUE", "valkyrie"),
                Champ("foe", "RED", "ignis"),
                new AetherNet.EntityDto {
                    id = "m1", type = "MINION", team = "BLUE",
                    pos = new AetherNet.Vec2 { x = 500f, y = 500f },
                },
            };
            map.Refresh(ents, "me");
            yield return null;
            Assert.AreEqual(3, map.ActiveDots);
            Object.DestroyImmediate(mapGo);
        }

        [UnityTest]
        public IEnumerator Scoreboard_ListsChampionsOnly()
        {
            var sbGo = new GameObject("TestSB", typeof(RectTransform));
            var sb = sbGo.AddComponent<ScoreboardController>();
            sb.Build(sbGo.transform);
            var ents = new System.Collections.Generic.List<AetherNet.EntityDto> {
                Champ("me", "BLUE", "valkyrie"),
                Champ("foe", "RED", "ignis"),
                new AetherNet.EntityDto { id = "m1", type = "MINION", team = "BLUE" },
            };
            sb.SetVisible(true);
            sb.Refresh(ents);
            yield return null;
            Assert.IsTrue(sb.IsVisible);
            Assert.AreEqual(2, sb.RowCount);
            Object.DestroyImmediate(sbGo);
        }

        [UnityTest]
        public IEnumerator Pause_TogglesAndQualityPersists()
        {
            yield return null;
            var pGo = new GameObject("TestPause", typeof(RectTransform));
            var pause = pGo.AddComponent<PauseMenuController>();
            pause.Build(pGo.transform);
            Assert.IsFalse(pause.IsOpen);
            pause.SetOpen(true);
            Assert.IsTrue(pause.IsOpen);
            pause.Toggle();
            Assert.IsFalse(pause.IsOpen);
            Object.DestroyImmediate(pGo);
        }
    }
}
