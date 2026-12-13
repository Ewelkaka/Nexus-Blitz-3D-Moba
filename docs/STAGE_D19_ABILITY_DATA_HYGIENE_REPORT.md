# D19 — ABILITY DATA HYGIENE REPORT

Stan: ZAKOŃCZONY (raport końcowy). STOP GATE: aktywny przez cały etap;
żadna zmiana nie wymagała blokady (wszystkie z dowodem równoważności).

## 1. Git i baza

- Baza: `09888c0` (D18), drzewo czyste, tag `d19-start`.
- Raporty D15–D18 przeczytane; ustalenia zweryfikowane w kodzie.
- Diff D19: 5 liczb range, suita §12 (5 testów), raport. Bez push.

## 2. Q-deltas (5/5 skorygowanych jako higiena danych)

| Slot | Przed → po | Executor (prawda) | Dowód równoważności |
|---|---|---|---|
| valk Q | 300 → 150 | moveTowards 150 | stare + nowe testy lądowań identyczne |
| shadow Q | 400 → 700 | projectile range 700 | kąt identyczny (clamp współliniowy); test range |
| shadow E | 500 → 200 | moveTowards 200 | lądowania identyczne |
| shadow R | 500 → 400 | moveTowards 400 | lądowania identyczne |
| hawk Q | 1200 → 1000 | projectile range 1000 | kąt identyczny; test range |

Analiza STOP GATE (przed implementacją): zmiana clamp wpływa na
telemetrię x/y — konsumenci: BRAK (web AbilityFX czyta tylko slot+
sourceId, `CombatFX.tsx:439`; serwer nie forwarduje `ability_cast`;
Unity używa własnych timestampów). UI nie wyświetla range (grep: zero
odczytów w C# i HUD). Kierunek pocisków współliniowy → kąt identyczny.
Werdykt: czysta higiena danych, nie mechanika. Strażnik: suita §12.

## 3. Macierz 20 (pola żywe vs martwe)

Żywe (odczyty w grze): id, slot, type (tylko App.tsx:408),
cooldown, manaCost, range (clamp), baseValue/valuePerLevel (abValue),
name/description (UI), icon (HUD.tsx:433).
Martwe (tylko deklaracje/SSOT): castTime (20), projectileSpeed (6),
radius (6). edge: `radius` na SELF i `projectileSpeed` na dashu/AoE
(valk_q, shadow_e, titan_q, hawk_r) to artefakty copy-paste — martwe,
oflagowane w SSOT, nietknięte.

## 4. Martwe pola (re-weryfikacja D19)

| Pole | Odczyty gameplay | Właściciel | Decyzja |
|---|---|---|---|
| castTime | 0 (tylko SSOT doc) | heroData | martwe, spec D15 §6 |
| isCasting | 0 zapisów true | engine/rig | martwe (rig:338 nieosiągalne) |
| radius | 0 (tylko SSOT) | heroData | KEEP (migracja), enforced:false |
| projectileSpeed | 0 (tylko SSOT) | heroData | martwe, deklaracje w 4/6 fałszywe |
| stealth/pierce/cone | brak flag/kodu | — | niezaimplementowane (spec D15 §7) |

## 5. Shadow R i protokół v2 (propozycja, bez implementacji)

- v1 `gameInput.data`: obiekt bez typu, brak `targetId`
  (`protocol.schema.json:46-53`). Shadow R egzekwowany jako
  SKILLSHOT (clamp 400) — stan ZACHOWANY.
- Propozycja v2 (osobna decyzja): opcjonalne `targetId` w ABILITY;
  serwer rozwiązuje byt (istnieje, wróg, żywy, w zasięgu castera,
  widoczny per netfilter); id obecne-nieprawidłowe → odrzut; id
  nieobecne → fallback do punktu (kompatybilność); `contracts/v2/` +
  dual-parse + flaga capabilities; testy: valid/dead/oor/fabrykowane/
  fallback/konflikt punkt-vs-id.

## 6. Poprawki i uzasadnienia

- 5× range (powyżej) — jedyne zmiany danych; każda z komentarzem D19
  i testem §12. Brak zmian: cooldowny, many, obrażenia, typy, radius,
  castTime, mechaniki, protokół, C#, assety.

## 7. Testy

- lint PASS (exit 0); build PASS (`built in 20.31s`).
- Suita kontraktowa: PASS (5 nowych testów §12 + wszystkie stare
  behawioralne bez zmian = dowód równoważności korekt).
- Bateria 10× (sandbox): TYLKO EACCES trio 10/10 — zero flake'ów
  timingowych w tym etapie (najczystsza bateria od D15).
- Z siecią: 29/29 PASS za pierwszym podejściem.

## 8. Unity

- Status: BLOCKED czwarty etap (exit 198, `d19-editmode.log:126`).
- Lista do powtórki: D16 §9 (8× EditMode + 6× PlayMode).
- Wpływ D19 na Unity: brak (5 liczb range; C# zasięgów nie czyta).

## 9. Ryzyka po D19

- Flake'i timingowe; EACCES; licencja Unity (patrz §7–8).
- Martwe deklaracje (castTime/speed/radius) nadal w heroData — jawnie
  oflagowane, nieusuwane (lint kontraktu wymaga pól; migracja później).

## 10. Rekomendowany zakres D20

1. Powtórka Unity. 2. Browser UX pass. 3. Decyzja v2 targetId.
4. Migracja radius/executor-caps do danych (docelowo) — za zgodą.
5. Wariant B / castTime — za zgodą.

## 11. Commit

Lokalny (bez push) — hash w `git log` poniżej wpisu D18 `09888c0`.
