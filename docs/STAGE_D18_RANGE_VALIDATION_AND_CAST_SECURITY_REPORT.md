# D18 — RANGE VALIDATION & CAST SECURITY

Stan: ZAKOŃCZONY (raport końcowy).

## 1. Stan Git

- Baza: `7f62f31` (D17), drzewo czyste, tag `d18-start`.
- Ustalenia D17 zweryfikowane w kodzie (6 typów, App.tsx bez obejścia).
- Zmiany D18: 3 liczby range (E), suita §11 (7 testów), raport. Bez push.

## 2. Audyt E (5 slotów)

| Slot | Typ | Range przed → po | Executor | Werdykt |
|---|---|---|---|---|
| valk E | SKILLSHOT | 200 → 250 | moveTowards 250 | UNDER-declare naprawiony |
| ignis E | SKILLSHOT | 0 → 300 | moveTowards 300 | range-0 = artefakt typowania, naprawiony |
| shadow E | SKILLSHOT | 500 (bez zmian) | moveTowards 200 | OVER-declare nieszkodliwy (executor tnie) |
| titan E | SKILLSHOT | 0 → 200 | moveTowards 200 + AoE | range-0 = artefakt, naprawiony |
| hawk E | SKILLSHOT | 300 (bez zmian) | vault 200 wstecz (kierunek z celu) | OVER-declare nieszkodliwy |

Równoważność: stare testy behawioralne (ignis E =300, valk/titan E
lądowania) przechodzą BEZ ZMIAN po tightenigu — dowód braku zmiany
mechaniki. Dla SELF range jest ignorowany (executor nie czyta celu);
zakresy SELF (0–900) zostawione — nieszkodliwe, do higieny D19.

## 3. Macierz targetowania (20)

- SELF (7): valk W/R, ignis W, shadow W, titan Q/W/R — bez celu,
  instant, serwer ignoruje punkt (clamp na d=0 bez efektu).
- SKILLSHOT (12): kierunek/punkt; serwer clampuje do range; ruch
  dodatkowo cięty w executorze (moveTowards); pociski mają własny
  range; 2 AoE w punkcie (ignis R 1000, hawk R 800) — clamp jest
  JEDYNYM ogranicznikiem i działa (testy graniczne).
- TARGETED (1): shadow R — protokół NIE ma pola id celu, więc serwer
  egzekwuje je jako SKILLSHOT (clamp 500) + executor tnie do 400.
  Prawdziwe id-targetowanie wymagałoby protokołu v2 (propozycja D19+,
  bez zmian teraz).
- AREA: brak w enumie (decyzja D17); AoE = SKILLSHOT-aim + radialny
  executor. Bez zmian.

## 4. Audyt walidacji serwera

Ścieżka `handleInput ABILITY` (`engine.ts:2321–2378`): stan gry,
byt, śmierć (:2323), klucz q/w/e/r, typeof number, isFinite (:2326),
poziom, silence, cooldown (:2336), mana (:2341), pobór many + lastUsed,
konwersja kamery, clamp do `ability.data.range` (:2359–2368), executor.
Pozycja gracza z symulacji (nie od klienta). NaN/Infinity/ujemne/
absurdalne: odrzut albo clamp, stan sim zawsze skończony.
`castAbility` (AI/testy, :1236): CD/mana/silence/level, BEZ checku
śmierci i BEZ clamp — dozwolone, bo wołane tylko z zaufanych ścieżek
(AI operuje na żywych bytach); wejście sieciowe idzie ZAWSZE przez
handleInput. Rozjazd udokumentowany, niełatany (brak wektora ataku).

## 5. Luki i poprawki

Luk umożliwiających wymuszenie trafienia/zasięgu: NIE WYKRYTO.
- Blink poza limit: niemożliwy (moveTowards + clamp; testy D15/D18).
- Cast przez mapę: clamp do range (test 800.0/800).
- Spreparowana pozycja: clamp/odrzut (testy).
- Spreparowane targetId: ignorowane (brak pola w protokole; test).
- Różnica klient/serwer: serwer nie ufa pre-clampowi (test 2500/2500).
Poprawki: 3 uczciwe range (E) — clamp serwera aktywny na wszystkich
SKILLSHOT (wcześniej 2 sloty z range 0 go pomijały; executor i tak
ciął, więc to uszczelnienie + uczciwość danych).

## 6. Testy bezpieczeństwa (§5: 14 scenariuszy)

1. prawidłowy dystans — PASS (behawioralne §2). 2. granica — PASS
(R=1000 ląduje). 3. poza — PASS (clamp 2500). 4. NaN — PASS (D17 §10).
5. Infinity — PASS (NOWE). 6. ujemne/absurdalne — PASS (NOWE, d=800).
7. targetId — PASS (NOWE, ignorowane). 8. zły typ celu — N/A w protokole
(zły klucz: PASS D17 §10). 9. blink — PASS (D15 + NOWE ścieżką serwera).
10. CD — PASS (D15). 11. mana — PASS (D15). 12. śmierć — PASS (D17 §10).
13. podwójne żądanie — PASS (D15, płaci raz). 14. klient/serwer — PASS
(NOWE, ten sam landing). Wszystko na stanie serwera (GameEngine).

## 7. Web vs Unity

- Web: castAt clampuje (App:377–397) + instant SELF (:404–411); E po
  D18 clampowane kliencko do uczciwych wartości (efekt jak wcześniej).
- Unity: wysyła surowy punkt (GameClient.cs:370), zero logiki zasięgu
  po stronie klienta; polega w 100% na serwerze — poprawnie.
- C#: bez zmian (brak dowodu problemu).

## 8. Bateria, sieć, Unity

- lint PASS (exit 0); build PASS (`built in 19.31s`).
- Suita kontraktowa: PASS (7 nowych testów §11 + stare behawioralne
  bez zmian = dowód równoważności tightenigu).
- Bateria 10× (sandbox): EACCES trio 10/10; flake controls 1/10
  (run 3, cross-map), flake combat 1/10 (run 7, unstunned) — oba
  pre-existing, sklasyfikowane w D15/D17.
- Z siecią: run 1 = 28/29 (flake controls), run 2 = 29/29 PASS.
  Oba wyniki raportowane uczciwie; flake rate controls ~10–30%.
- Unity: BLOCKED trzeci etap (exit 198, `d18-editmode.log:126`).
  Lista do powtórki: D16 §9. Wpływ D18 na Unity: brak (3 liczby range
  w heroData; C# zasięgów nie czyta — serwer clampuje).

## 9. Ryzyka po D18

- Flake'i timingowe (controls/combat, pre-existing).
- EACCES :3000 (środowisko).
- Licencja Unity (patrz §8).
- Q-deltas (shadow Q 400/700, hawk Q 1200/1000, valk Q 300/150,
  shadow E 500/200, shadow R 500/400) — executor jest prawdą, clamp
  nieszkodliwy; higiena danych D19.
- ABILITY bez klipu do mapy (clamp tylko do range) — bezpieczne
  (executory cięte), odnotowane.

## 10. Rekomendowany zakres D19

1. Higiena Q-deltas (jak E w D18) albo jawna reguła "executor prawdą".
2. Protokół v2: rozważyć targetId dla TARGETED (osobna decyzja).
3. Powtórka Unity. 4. Browser UX pass. 5. Wariant B/castTime za zgodą.

## 11. Commit

Lokalny (bez push) — hash w `git log` poniżej wpisu D17 `7f62f31`.
