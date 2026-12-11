# Gameplay system status (evidence-graded)

DZIAŁA = proven by executed test; CZĘŚCIOWO = implemented, gaps remain;
PLACEHOLDER = temporary; BRAK = no implementation; NIEZWERYFIKOWANE =
test not runnable. Overall = weakest link that matters in-game.

| System | Unity | Web | Backend | Status |
|---|---|---|---|---|
| Bohaterowie | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Animacje | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Ruch | DZIAŁA | DZIAŁA | DZIAŁA | DZIAŁA |
| Atak | DZIAŁA | DZIAŁA | DZIAŁA | DZIAŁA |
| Umiejętności | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Miniony | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Wieże | PLACEHOLDER | CZĘŚCIOWO | DZIAŁA | CZĘŚCIOWO |
| Bazy (+Nexus) | PLACEHOLDER | CZĘŚCIOWO | DZIAŁA | CZĘŚCIOWO |
| Cele mapy | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Multiplayer | DZIAŁA | DZIAŁA | DZIAŁA | DZIAŁA |
| HUD | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Minimapa | CZĘŚCIOWO | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| VFX | BRAK | DZIAŁA | DZIAŁA | CZĘŚCIOWO |
| Audio | BRAK | DZIAŁA | DZIAŁA | CZĘŚCIOWO |

Notes:

- Unity heroes: local Valkyrie real; other champions capsules.
  Unity animations: 6 Valkyrie states only; minions/structures static.
- Unity skills: input + server validation + HUD cooldowns work; no
  cast/projectile visuals.
- Web structures are detailed procedurals (styled, not final art);
  Unity structures are wrong-scale primitives (B2 replaces them).
- Web VFX/audio are mesh-based + Howler/generative; no GPU particles,
  no licensed music stems.
- Backend "DZIAŁA" for VFX/audio = it emits the events/sound hooks
  clients render; rendering itself is client-side.
- Nothing in this table is NIEZWERYFIKOWANE: every DZIAŁA above was
  executed (23 web suites, 21 EditMode, 4 PlayMode incl. live match).
  Pixels on real GPU remain user-side for all visual rows.
