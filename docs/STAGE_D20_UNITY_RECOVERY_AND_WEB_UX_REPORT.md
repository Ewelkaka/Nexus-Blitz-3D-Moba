# D20 — UNITY RECOVERY & WEB UX CONSISTENCY

Stan: ZAKOŃCZONY (raport końcowy). STOP GATE: aktywny; zero blokad.

## 1. Git

- Baza: `82c7f1a` (D19), drzewo czyste, tag `d20-start`.
- SSOT 20/20 zielony na starcie; Ignis A i typy D17 zachowane.
- Diff: HUD CDR, App aim-clear, suita §13, raport. Bez push.

## 2. Licencja Unity

- Próba EditMode: exit 198, `No valid Unity Editor license found`
  (`d20-editmode.log:126`) — BLOCKED piąty etap. Bez obchodzenia.

## 3. EditMode / PlayMode

- BLOCKED (licencja). Lista do powtórki: D16 §9 (8+6 plików).
- Wpływ D20 na Unity: brak (2 pliki webowe .tsx + suita .mts).

## 4. Audyt UX 20 (przepływ heroData→FX)

- SELF (7): instant, bez aim — po D17 poprawne we wszystkich.
- SKILLSHOT (12): aim + clamp kliencki + clamp serwera; wskaźniki
  slotowe (GameCanvas:1177) — zgrubne, ale spójne; hero-specyfika
  poza zakresem (pre-existing).
- TARGETED (1, shadow R): aim punktowy per protokół v1 — zgodne.
- AREA: radialnie w punkcie (ignis/hawk R) — clamp serwera jedynym
  ogranicznikiem, testowany D18.
- Ikony = klawisze (jeden lejek App:handleAbility); anulowanie:
  re-press/Escape/attack-move-toggle; śmierć: serwer odrzuca (testy);
  respawn: veil + timer (HUD:228); lag/reconnect: intencje przez
  serwer, stan ze snapshotów (suita rejoin zielona z siecią).
- Znalezione niespójności (2, obie naprawione — patrz §5).

## 5. Zmiany w Web

1. **HUD CDR** (`HUD.tsx:435-436,504`): przycisk używał surowego
   `ability.data.cooldown`, serwer `cooldownOf()` (przedmioty + Blue
   15%). Przy CDR przycisk był nieaktywny, choć serwer by przyjął
   (klawiatura — bez bramki — już pozwalała). Fix: HUD woła
   `engine.cooldownOf()` — ta sama reguła co serwer. STOP GATE:
   brak nowych możliwości (klawiatura miała je od zawsze).
2. **Aim-clear przy śmierci** (`App.tsx`, nowy effect): `kill` z
   `targetId === playerID` czyści aim + attackMove. Wcześniej
   wskaźnik mógł przetrwać śmierć do respawnu. Serwer i tak odrzucał
   casty — tylko sprzątanie stanu.

## 6. Dowody kontraktów

- Suita §13 (NOWE, 3 testy): `cooldownOf` 4000→3400 z Blue;
  HUD-reguła == bramka serwera w oknie CDR (serwer przyjmuje, stara
  reguła by blokowała); `kill` niesie `targetId` (kontrakt aim-clear).
- §5 briefu (14 punktów): 1–5,10–12 pokryte suitami §2/§6/§10/§11;
  6–9 przegląd kodu (jeden lejek, anulowanie, brak podwójnego ognia);
  13 respawn veil + aim-clear; 14 suita rejoin (PASS z siecią).
- Live browser pass: NOT VERIFIED (jak D15–D19; logika pokryta).

## 7. Testy

- lint PASS (exit 0); build PASS (`built in 19.66s`).
- Suita kontraktowa: PASS (3 nowe testy §13).
- Bateria 10× (sandbox): TYLKO EACCES trio — zero flake'ów.
- Z siecią: 29/29 PASS za pierwszym podejściem.

## 8. Statusy

| Obszar | Status |
|---|---|
| Web lint/build/suity | PASS |
| SSOT 20/20 + Ignis A + typy D17 | PASS (suita zielona) |
| UX CDR + aim-clear | PASS (testy §13 + przegląd) |
| Live browser pass | NOT VERIFIED |
| Unity EditMode/PlayMode | BLOCKED (licencja, exit 198) |

## 9. Blokady STOP GATE

Brak (0). Obie zmiany z dowodem braku nowych możliwości.

## 10. Ryzyka i D21

- Licencja Unity (5. etap), EACCES, flake'i timingowe.
- Brak komunikatów o odrzutach (ciche) — propozycja D21 (toasty).
- Wskaźniki aim hero-specyficzne — propozycja D21.
- D21: powtórka Unity, browser UX pass (CDP), toasty odrzutów,
  protokół v2 targetId (decyzja), wariant B/castTime (zgoda).

## 11. Commit

Lokalny (bez push) — hash w `git log` poniżej wpisu D19 `82c7f1a`.
