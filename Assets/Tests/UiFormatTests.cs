// uGUI formatting/mapping: same numbers the IMGUI showed (score,
// cooldown, minimap projection, labels). Pure, EditMode-safe.
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;

namespace AetherGame.Tests
{
    public class UiFormatTests
    {
        [Test]
        public void Frac_ClampsAndGuardsZero()
        {
            Assert.AreEqual(0.5f, UI.UiFormat.Frac(50f, 100f), 0.001f);
            Assert.AreEqual(1f, UI.UiFormat.Frac(200f, 100f));
            Assert.AreEqual(0f, UI.UiFormat.Frac(-5f, 100f));
            Assert.AreEqual(0f, UI.UiFormat.Frac(10f, 0f));
        }

        [Test]
        public void Labels_MatchImguiText()
        {
            Assert.AreEqual("800/1000", UI.UiFormat.HpText(800f, 1000f));
            Assert.AreEqual("120/200", UI.UiFormat.MpText(120f, 200f));
            Assert.AreEqual("3/1/5", UI.UiFormat.Kda(3, 1, 5));
            Assert.AreEqual("BLUE 7 — 4 RED", UI.UiFormat.ScoreLine(7, 4));
            Assert.AreEqual("valkyrie lv6  K/D/A 3/1/5  SP:2",
                UI.UiFormat.HeroLine("valkyrie", 6, 3, 1, 5, 2));
            Assert.AreEqual("V", UI.UiFormat.PortraitLetter("valkyrie"));
            Assert.AreEqual("?", UI.UiFormat.PortraitLetter(null));
        }

        [Test]
        public void Cooldown_UsesServerMilliseconds()
        {
            // sent at t=10s, total 4000ms, now t=11s → 3/4 remaining.
            Assert.AreEqual(0.75f, UI.UiFormat.CdFraction(10f, 4000f, 11f), 0.001f);
            Assert.AreEqual(0f, UI.UiFormat.CdFraction(10f, 4000f, 15f));
            Assert.AreEqual(0f, UI.UiFormat.CdFraction(0f, 0f, 11f));
            Assert.AreEqual("3.0s", UI.UiFormat.CdText(0.75f, 4000f));
            Assert.AreEqual("", UI.UiFormat.CdText(0f, 4f));
        }

        [Test]
        public void TeamScore_SumsChampionKills()
        {
            var ents = new List<AetherNet.EntityDto> {
                new AetherNet.EntityDto { type = "CHAMPION", team = "BLUE", kills = 3 },
                new AetherNet.EntityDto { type = "CHAMPION", team = "BLUE", kills = 4 },
                new AetherNet.EntityDto { type = "CHAMPION", team = "RED", kills = 2 },
                new AetherNet.EntityDto { type = "MINION", team = "BLUE", kills = 99 },
                null,
            };
            UI.UiFormat.TeamScore(ents, out int blue, out int red);
            Assert.AreEqual(7, blue);
            Assert.AreEqual(2, red);
        }

        [Test]
        public void Minimap_ProjectsLikeImgui()
        {
            var p = UI.UiFormat.MinimapPos(1500f, 1000f, 220f, 150f);
            Assert.AreEqual(110f, p.x, 0.01f);
            Assert.AreEqual(75f, p.y, 0.01f);
            var corner = UI.UiFormat.MinimapPos(0f, 2000f, 220f, 150f);
            Assert.AreEqual(0f, corner.x, 0.01f);
            Assert.AreEqual(150f, corner.y, 0.01f);
            Assert.AreEqual(7f, UI.UiFormat.DotSize("CHAMPION"));
            Assert.AreEqual(3f, UI.UiFormat.DotSize("MINION"));
            Assert.AreEqual(5f, UI.UiFormat.DotSize("TOWER"));
        }
    }
}
