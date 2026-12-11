# Phase 4 Roadmap (stages A–I)

Each stage: scope → deps → risks → acceptance. Stages run in order
except E/F which may parallelize after C.

A. Arena i środowisko (`ARENA_PRODUCTION_PLAN.md`)
   Deps: none. Risk: lane-data drift — mitigate by baking from sim
   data. Accept: sim-position match ≤5u, silhouette readability.
B. Modele jednostek i struktur (`UNITS_AND_STRUCTURES.md`)
   Deps: A (placement). Risk: license gaps — no import without receipt.
   Accept: budgets in `PERFORMANCE_BUDGET.md`, LODs wired.
C. Pipeline bohaterów (`CHARACTER_ASSET_PIPELINE.md`)
   Deps: none (ValkyrieV2 done). Risk: bone-name drift — contract +
   sanitization tests. Accept: new hero = manifest + both clients +
   pixel proof.
D. HUD i uGUI (`UNITY_UI_PRODUCTION_PLAN.md`)
   Deps: none. Risk: IMGUI/uGUI duplication — one-panel rule.
   Accept: per-panel tests, IMGUI retired panel-by-panel.
E. Efekty wizualne (`VFX_AUDIO_PIPELINE.md` §1)
   Deps: B, C. Risk: FX-as-truth — subscribe-only rule.
   Accept: event-driven, pooled, budgeted.
F. Audio (`VFX_AUDIO_PIPELINE.md` §2–3)
   Deps: none. Risk: unlicensed stems — source log mandatory.
   Accept: 4-group mix, event hooks, no leaks.
G. Optymalizacja (`PERFORMANCE_BUDGET.md`)
   Deps: A–F. Risk: no local GPU — user-side captures.
   Accept: profiler captures attached, budgets met.
H. Integracja z multiplayerem
   Deps: A–G. Risk: visual/logic coupling — re-run parity + 2-client
   match. Accept: 21 web suites + 12/12 + 2/2 Unity green, live match.
I. Testy jakościowe
   Deps: H. Risk: subjective bar — checklist in audit doc.
   Accept: screenshots + checklist signed off.

Recommended next step after plan approval: Stage A (shared dressing
set first — unblocks B and both clients at once).
