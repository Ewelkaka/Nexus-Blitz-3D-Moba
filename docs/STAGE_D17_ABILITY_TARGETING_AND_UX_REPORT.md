# D17 — ABILITY TARGETING & UX CORRECTION

Stan: ZAKOŃCZONY (raport końcowy).

## 1. Stan Git

- Baza: `4fd7c4a` (D16), drzewo czyste, tag `d17-start`.
- Raport D16 przeczytany; macierz i lokalizacje zweryfikowane w kodzie
  (nie tylko w raporcie). Rozbieżności startowych brak.

## 2. Audyt 6 niezgodności (potwierdzone w kodzie)

Przepływ: heroData.type → (tylko) `App.tsx:408` → aim/instant →
`castAt` (clamp do range) → `game_input ABILITY` → serwer
(`handleInput`, `engine.ts:2321–2378`: dead/silence/level/CD/mana/
finite/range-clamp) → executor. Serwer NIGDY nie czyta AbilityType;
Unity NIGDY nie czyta AbilityType (zawsze wysyła punkt,
`GameClient.cs:370`). Blast radius zmiany = web UX + spójność danych.

Klasa A (E typowane SELF mimo targetowania): valk_e (heroData:142),
ignis_e (:205), titan_e (:327). Executory biorą punkt (blink/charge);
klient obchodził typ (`key !== 'e'`). Shadow/hawk E już SKILLSHOT —
precedens spójności.
Klasa B (self typowane SKILLSHOT): valk_r (:157, self-AoE), ignis_w
(:190, tarcza), titan_q (:297, self-AoE). Klient wymuszał klik-cel;
executory cel ignorują. Valk W (SELF) — precedens.

## 3. Macierz 20 przed/po

Przed: 14 OK + 6 MISMATCH (D16 §5). Po: 20/20 zgodnych —
SELF↔self (7: valk W, valk R, ignis W, shadow W, titan Q/W/R),
SKILLSHOT/TARGETED↔point (13). Strażnik: suita §9
(`type-shape agreement (20 slots)`).

## 4. Zmiany UX

- Klasa B: Q/R/W self odpalają natychmiast (1 klik zamiast 2).
  Aim mode dla nich już się nie aktywuje; slotowe wskaźniki
  (GameCanvas:1177–1192) ich nie dotyczą — brak zmian w GameCanvas.
- Klasa A: E wchodzi w aim przez uczciwy typ (zachowanie identyczne
  jak z obejściem); obejście `key !== 'e'` usunięte.
- Weryfikacja (§4, przegląd + testy): ikony (App:915) i Q/W/E/R
  (:599) → ten sam lejek; anulowanie (re-press :400, Escape→
  handleCancel, :605); brak many/CD/śmierć → brak bramki klienckiej,
  serwer odrzuca (testy: D15 §6, D16-input, D17 §10); re-target przez
  ponowne wejście w aim; podwójny klik → cancel (aim) / CD-gate
  (instant, płaci raz); komunikaty o złym celu nie istnieją (ciche
  odrzucenie) — bez zmian, bez nowych stringów.
- Live browser pass: NOT VERIFIED (logika pokryta suitami + przeglądem;
  brak przebiegu wizualnego w tym etapie).

## 5. SSOT i kontrakty

- heroData: 6 typów (tylko tagi, zero liczb). abilityDefs TARGETS bez
  zmian (już observed-correct) + nowy test spójności §9.
- Enum bez zmian ({SKILLSHOT, TARGETED, SELF}); AREA nie dodawane —
  AoE = SKILLSHOT-aimowany punkt + radialny executor, brak potrzeby
  kontraktowej. Protokół sieciowy nietknięty.
- Usunięte obejście: `key !== 'e'` (App.tsx). Drugiego źródła prawdy
  nie wprowadzono.

## 6. Audyt radius (6 slotów)

Mapowanie: valk E/R, ignis W/R, titan W/R (linie 147/162/195/224/
317/346). Zero odczytów ability-data radius (potwierdzone D16,
re-grep D17). Decyzja: KEEP jako deklaracja przyszła — potrzebne do
migracji (docelowo promienie z danych zamiast hardcode w executorach);
SSOT `enforced:false` + test §8 pilnują. Promienie AoE nietknięte.

## 7. Testy

| Test | Wynik | Dowód |
|---|---|---|
| lint (`tsc --noEmit`) | PASS | exit 0 |
| build (`vite build`) | PASS | `built in 20.36s` |
| suita kontraktowa (§9+§10) | PASS | ALL CHECKS PASSED (20/20 type-shape + 3 guardy serwera) |
| bateria 10× (sandbox) | 26/29 bazowo | EACCES trio 10/10; flake combat 1/10 (run 5); flake controls 1/10 (run 10) |
| pełna suita (z siecią) | PASS 29/29 | `ALL 29 SUITES PASSED` |
| Unity EditMode/PlayMode | BLOCKED | exit 198, brak licencji |

Flake combat (`unstunned minion fires`, run 5/10): suita nie czyta
AbilityType (grep: zero) — zmiana D17 nie może go powodować. Mechanizm:
wall-clock `lastAttackTime` (`engine.ts:1954`) + stagger skanu 250 ms
(`:1893–1900`); test woła AI dwa razy pod rząd na żywym zegarze.
Solo 3/3 zielone. Klasyfikacja: pre-existing timing, ta sama rodzina
co controls. Asercji nie ruszano.

## 8. Unity

- Status: BLOCKED drugi etap z rzędu (exit 198,
  `d17-editmode.log:126`). Do reaktywacji przez właścicielkę.
- Lista do powtórki: jak D16 §9 (8× EditMode + 6× PlayMode).
- Wpływ D17 na Unity: zerowy mechanicznie — C# nie czyta AbilityType
  (grep pusty), protokół nietknięty, serwer typów nie waliduje.
  (Zastrzeżenie D16 pozostaje: przebiegi muszą się odbyć.)

## 9. Ryzyka i pozostałe problemy

- Flake combat (patrz §7) — do klasyfikacji.
- Flake'i controls (pre-existing).
- EACCES :3000 w sandboxie (3 suity).
- Licencja Unity (patrz §8).
- Wskaźniki aim slotowe, nie heroowe (pre-existing design, poza D17).

## 10. Rekomendowany zakres D18

1. E range-0 tightening (otwarte od D14; teraz, gdy typy są uczciwe).
2. Powtórka Unity po reaktywacji licencji.
3. Ewentualny browser UX pass dla instant-castów (CDP).
4. Pierwszy wariant B albo castTime — tylko za zgodą.

## 11. Commit

Lokalny (bez push) — hash w `git log` poniżej wpisu D16 `4fd7c4a`.
