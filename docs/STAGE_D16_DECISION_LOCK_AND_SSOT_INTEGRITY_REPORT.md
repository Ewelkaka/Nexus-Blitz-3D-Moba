# D16 — DECISION LOCK & SSOT INTEGRITY AUDIT

Stan: ZAKOŃCZONY (raport końcowy).

## 1. Stan repozytorium i commit bazowy

- Repo: `C:\Users\eweli\Aether-Rift-Backups\pre-stitch`, gałąź `main`.
- Baza: `6349a2b` (D15), drzewo czyste, tag `d16-start` = `6349a2b`.
- Raport D15 istnieje i zgadza się z diffem (7 plików).
- Zakres D15 odtworzony z Gita (nie z raportu): 4× delete martwych
  `.ts`, nowy `game/abilityDefs.ts`, +47 linii suity, raport D15.

## 2. Zakres zmian D16 (dozwolony: docs + testy + semantyka)

- `game/abilityDefs.ts`: rejestr martwego pola `radius`
  (`declared`, `enforced: false`) — zero zmian mechaniki.
- `tests/aether-abilitycontract-test.mts`: §7 lock Ignis A (4 asercje),
  §8 rejestr radius (1 asercja).
- `game/heroData.ts`: komentarz DECISION LOCK nad `case 'ignis'`
  (komentarz, zero zmian danych).
- `game/engine.ts`: komentarz `// Stealth (Speed buff)` →
  `// Shadow Focus: haste buff... No stealth exists` (komentarz).
- Niniejszy raport. Brak zmian gameplayu, liczb, protokołu, C#.

## 3. Ignis wariant A — utrwalony

- heroData (linie 183–228): Fireball / Flame Shield / Blink / Inferno,
  opisy zgodne z executorami. Zweryfikowano vs abilityDefs
  (mechaniki PROJECTILE/SHIELD_SELF/BLINK/TARGETED_AOE_SLOW) i vs
  executory (`executeIgnisAbility`): pocisk / tarcza 4 s / blink 300 /
  AoE 400 + slow. Zgodność 4/4.
- Stare nazwy (Flame Pillar/Blaze Shield/Meteor) występują TYLKO jako
  historia w D13 i propozycje B w D15 §5 — żaden dokument nie podaje
  ich jako aktualnej specyfikacji.
- Lock: komentarz w heroData + §7 suity (nazwy + frazy + zakaz starych
  nazw). Cofnięcie do B bez decyzji nie przejdzie testów.

## 4. Status wariantu B i 4 mechanik: NIEIMPLEMENTOWANE (specyfikacje)

- B-W Pillar / B-E Blaze / B-R Meteor: propozycje D15 §5, brak kodu.
- castTime: deklaracje 0–1000 ms w heroData; JEDYNY odczyt `.castTime`
  to linia dokumentująca w abilityDefs; `isCasting` nigdy nie ustawiane
  (zero zapisów w `game/`); ścieżka rigu istnieje (CharacterRig:338).
  Konflikt z cooldownami: brak (castTime nie istnieje w runtime).
  Wdrożenie wymagałoby pending-cast + re-walidacji (projekt D15 §6).
- stealth: BRAK — zero flag (`isInvisible` nie istnieje w kodzie gry;
  suita sprawdza jedynie jego nieobecność), zero filtrów; jeden
  nieaktualny komentarz naprawiony w D16. Gotowy punkt wejścia:
  `entityVisibleTo` w `game/netfilter.ts` (filtr per-viewer istnieje
  i działa; klienci obsługują brakujące byty). Spec D15 §7 aktualna.
- pierce: BRAK — pętla pocisków (`engine.ts:1613–1719`) usuwa pocisk
  po pierwszym nietrafionym-unikiem trafieniu (`hit=true; break`,
  linia 1708–1709). Precedens kontynuacji: unik (`continue`, linia
  1634) — pocisk leci dalej. Spec: licznik `pierceCount` + limit,
  struktury/terrain zgodnie z regułą D14. Testy: 2 cele na linii,
  limit, brak podwójnych obrażeń (już chroni `resolveHit` + pooling).
- cone: BRAK — całe AoE radialne (`dealAoEDamage`, `engine.ts:2623`:
  `getDistance < radius`); zero filtrowania kątowego (atan2/cos/sin
  tylko ruch/separacja/lot). Promienie hardcoded w call-sites
  (100/150/300/400). Spec: `dealConeDamage(origin, dir, range,
  halfAngle)` + deterministyczna matematyka serwerowa + aim UI.

## 5. Macierz SSOT 20/20 (niezależny audyt)

Liczby 20/20 mirror (suita §4), mechaniki 20/20 observed (suita §2),
opisy 20/20 (suita §5), wizualnie 20/20 (D15, w tym 2× `none`).
Nowe w D16 — typ heroData vs zaobserwowane wejście:

| Slot | heroData.type | Observed | Werdykt |
|---|---|---|---|
| valk Q/E/R, ignis Q/R, shadow Q/E/R, titan W/R, hawk Q/W/E/R | zgodne | — | OK (14) |
| valk E, ignis E, titan E | SELF | point | MISMATCH klasa 1 (klient obchodzi: `App.tsx:408 key !== 'e'`) |
| valk R, ignis W, titan Q | SKILLSHOT | self | MISMATCH klasa 2 (klient wymusza klik-cel na efekt self) |

Klasa 1: dane niespójne (shadow/hawk E poprawnie SKILLSHOT), obejście
w kodzie — do ujednolicenia (D17, zmiana UX: wymaga zgody).
Klasa 2: UX — gracz musi wskazać cel dla tarczy/AoE przy sobie;
mechanika bezpieczna (executor ignoruje cel). Propozycja D17: typ
SELF jak valk W. Bez zgody NIE zmieniane.
`shadow_r` to jedyny TARGETED w rosterze; executor przyjmuje punkt —
spójne z obserwacją.

## 6. Flagi deklarowane vs egzekwowane

| Pole | Deklaracje | Odczyty gameplay | Status |
|---|---|---|---|
| castTime | 20 (0–1000 ms) | 0 | martwe (SSOT: enforced false) |
| projectileSpeed | Q-sloty (20) | 0 (executor: 12) | martwe (SSOT) |
| radius | 6 slotów (D16: NOWE w SSOT) | 0 (radii hardcoded w executorach) | martwe (SSOT) |
| AbilityType | 20 | 1 (App.tsx:408, UX self-cast) | żywe tylko po stronie klienta |
| isCasting | inicjalizacje false | 0 zapisów true | martwe (rig:338 nieosiągalne) |

## 7. Autorytatywność serwera (§5)

- 3 testy D15 (suita §6) przechodzą: cicha odmowa, płatność 1×, cap 300.
- Walidacja wejścia: guardy `Number.isFinite` w `engine.ts`
  (linie 959/985/1079/2249/2285/2326) — NaN/Infinity odrzucane przed
  symulacją. Suita steruje GameEngine bezpośrednio = stan serwera,
  nie projekcja klienta.
- Zakres: mana, cooldown, zasięg/blink, odrzucenia bez efektów
  ubocznych. Poza zakresem D16 (osobne ryzyka): rate-limiting wejścia,
  autoryzacja sesji (audyt D6), timeouty pending (nie istnieje).

## 8. Testy

| Test | Wynik | Dowód |
|---|---|---|
| lint (`tsc --noEmit`) | PASS | exit 0 |
| build (`vite build`) | PASS | `built in 36.46s` |
| suita kontraktowa (rozszerzona §7+§8) | PASS | ALL CHECKS PASSED, 5 nowych asercji zielonych |
| bateria 10× (sandbox) | 26/29 bazowo | 3 suity serwerowe FAIL 10/10 przez `EACCES :3000` (sandbox); flake `arrival clears order` w 3/10 (runy 5/7/8) — pre-existing, ten sam co D14/D15 |
| pełna suita (z siecią) | PASS 29/29 | `ALL 29 SUITES PASSED` |
| Unity EditMode | BLOCKED | exit 198, `No valid Unity Editor license found` (log `$env:TEMP\d16-editmode.log:126`) |
| Unity PlayMode | BLOCKED | nie uruchamiano — ta sama blokada licencji |

Rozdział wyników: sandbox ≠ sieć (powyżej osobno). Flake'i: nie nowe
(`controls` isolated-green w D15 3/3); asercji nie osłabiano.

## 9. Unity — status i lista do powtórki

- Licencja: brak ważnej licencji dla batchmode (0 entitlements,
  `Access token is unavailable`). Bez obchodzenia — do reaktywacji
  przez właścicielkę w Unity Hub.
- Po reaktywacji powtórzyć (projekt = root repo, Editor 6000.7.0f1):
  EditMode: ContractParityTests, DeviceTierTests, MinionArtTests,
  MonsterArtTests, ShopClientTests, StructureArtTests, TerrainArtTests,
  UiFormatTests (bazowo 48/48 w D14); PlayMode: FullMatchD5Tests,
  ShopLiveD4Tests, ShopLiveTests, ShopUiTests, SlicePlayTests,
  UiPanelTests (bazowo 28/28 w D14).
- Zastrzeżenie (§6): brak zmian w C# NIE jest dowodem braku regresji —
  przebiegi muszą się odbyć; D16 nie zmienia kontraktów ani C#.

## 10. Wykryte problemy i poprawki

1. (NOWE) Martwy `radius` w 6 slotach — dodany do rejestru SSOT + test.
2. (NOWE) 6 niezgodności AbilityType (2 klasy) — udokumentowane,
   poprawka D17 za zgodą (zmiana UX).
3. (NOWE) Stale komentarz "Stealth (Speed buff)" — poprawiony.
4. Ignis A — zlockowany testem, cofnąć się nie da po cichu.

## 11. Ryzyka po D16

- Flake'i timingowe `controls` (pre-existing, isolated green).
- Sandbox EACCES :3000 — 3 suity wymagają uprawnień sieciowych.
- Licencja Unity (jeśli nadal BLOCKED — patrz §9).
- Klasa 2 typów może mylić graczy (klik-cel na self efekt) — niski
  priorytet, mechanika bezpieczna.

## 12. Rekomendowany zakres D17

1. Decyzja UX: ujednolicenie 6 typów (SELF↔SKILLSHOT) + testy aim.
2. Powtórka Unity EditMode/PlayMode po reaktywacji licencji.
3. E range-0 tightening (otwarte od D14) — razem z pkt 1.
4. Ewentualnie: pierwszy wariant B albo castTime — tylko za zgodą.

## 13. Commit

Lokalny (bez push) — hash w `git log` poniżej wpisu D15 `6349a2b`.
