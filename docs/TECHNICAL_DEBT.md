# Technical debt (acknowledged, ordered by risk)

1. **No real-GPU pixel verification** (either client). All visual
   claims rest on headless loads + logic tests. Owner-side captures
   required before any visual "verified" stamp.
2. **Unity units unanimated** (minions glide; structures static).
   Needs rigged minion pipeline or procedural animation pass.
3. **Unity HUD in IMGUI**; uGUI migration planned panel-by-panel.
4. **Ranked identity interim** (client random key). R2: real auth,
   cross-process sessions.
5. **Flaky web suites** (rare): random terrain blocks test shots
   (`aether-controls` etc.). Mitigated by clearing; structural fix =
   seeded terrain in tests.
6. **Legacy `src/` scaffold** in merged main: dead, preserved,
   excluded from tsc. Removal needs owner approval (history call).
7. **Camp-timer leak** (pre-existing, documented earlier): timers
   survive past match end in an edge case.
8. **Web structures procedural**; Unity structures placeholder until
   B2 lands. Style gap between clients until shared finals.
9. **No GPU particles** (web mesh-FX only); no Unity VFX/audio at all.
10. **CI workflow never run** (written, unexecuted); single backup
    copy discipline still applies.
11. **`main` contains unpushed-to-branch Unity B1** (686c025):
    `unity-client` branch lags it. Decide: push branch forward or
    leave branches as lines (current: lines preserved by design).
12. **Vite+Unity root coexistence**: watcher ignores Unity dirs
    (fixed); future Unity-generated names must be added to both
    `.gitignore` and `vite.config.ts` together.
