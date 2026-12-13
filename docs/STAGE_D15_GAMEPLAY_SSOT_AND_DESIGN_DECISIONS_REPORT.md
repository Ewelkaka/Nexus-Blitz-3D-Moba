# D15 — GAMEPLAY SSOT & DESIGN DECISIONS

Stan: ZAKOŃCZONY (raport końcowy). Unity EditMode/PlayMode: BLOCKED
(licencja) — do powtórzenia po stronie właścicielki; diff nie dotyka C#.

## 1. Stan wyjściowy

- Start: `6e903ab` (D14), drzewo czyste, tag `d15-start`.
- Re-audyt plików (nie tylko raportu): `game/engine.ts`, `game/heroData.ts`,
  `game/progression.ts`, `game/combat.ts`, `game/systems/CombatManager.ts`,
  `CombatFX.tsx`, `CharacterRig.tsx`, `server.ts`, `tests/aether-abilitycontract-test.mts`.
- Od D14 brak zmian w kodzie poza pracą D15.

## 2. SSOT — architektura

Trzy warstwy, każda z jednym właścicielem:

| Pytanie | Właściciel | Plik |
|---|---|---|
| Jakie liczby/tekst? | heroData | `game/heroData.ts` |
| Co się dzieje? | executory | `game/engine.ts` (+ systemy) |
| Co to znaczy? | warstwa kanoniczna | `game/abilityDefs.ts` (NOWY) |

`game/abilityDefs.ts` nie kopiuje liczb — czyta je z heroData i dodaje
zaobserwowaną semantykę: tag mechaniki, typ celu (`self`/`point`),
profil wizualny, flagi deklarowane-vs-egzekwowane, `contractVersion = 1`.
Suita `aether-abilitycontract-test.mts` (§4) wymusza synchronizację
20/20 liczb kanonicznych z heroData przy każdym przebiegu.

Usunięto martwą warstwę po-audycie (zero importów w żywym kodzie):
`ChampionBase`, `AbilityBase`, `AbilityController`, `SkillshotAbility`.

## 3. Re-audyt 20 umiejętności (Etap 6, wynik)

- Wszystkie 20 slotów castowanych headless i obserwowanych: PASS.
- Opisy nazywają zaobserwowane kity (20 slotów): PASS.
- Diff D14 (`d14-start..6e903ab`, `game/heroData.ts`): 26 linii, tylko
  nazwy/opisy — zero zmian mechaniki. D15 nie dodał nowego dryfu.
- Zaobserwowane mechaniki (słownik `Mechanic` w abilityDefs):
  valkyrie Q DASH_STRIKE / W SHIELD_SELF / E BLINK / R SELF_KNOCKUP;
  ignis Q PROJECTILE / W SHIELD_SELF / E BLINK / R TARGETED_AOE_SLOW;
  shadow Q PROJECTILE_SLOW / W BUFF_SELF / E DASH / R BLINK_STRIKE;
  titan Q SELF_AOE_SLOW / W SHIELD_SELF / E CHARGE_ROOT / R SELF_AOE_STUN;
  hawk Q PROJECTILE / W BUFF_SELF / E BACKDASH / R TARGETED_AOE_SLOW.

## 4. Martwe pola — dowody (nie opinie)

- `castTime`: JEDYNY odczyt `.castTime` w grze to linia dokumentująca
  w abilityDefs. Zero odczytów w executorach. Deklaracje 0–1000 ms
  w heroData nie mają żadnego efektu.
- `isCasting`: zero zapisów `= true` w całym `game/`; zero czytelników
  w `components/`. Ścieżka w rigu istnieje (`CharacterRig.tsx:338`:
  `entity.isCasting && rig.resolved.cast`), ale stan CAST nigdy nie
  zapada — animacja castowania jest nieosiągalna.
- `projectileSpeed`: deklarowane 20, efektywne 12 (executor), flaga
  `enforced: false` w SSOT.
- Wizualnie: Q/E/R nie-valkyrie = generyczny burst w kolorze bohatera;
  tarcza (dowolna ścieżka, 0→gain) = puls ring; W shadow/hawk (buffy
  bez tarczy) = BRAK jakiegokolwiek efektu. Wniosek: gracz nie widzi
  odpalenia Shadow Focus ani Hawk W poza ikonką buffa.

## 5. Ignis — macierz decyzji (stan po D14!)

D14 wybrał już de facto wariant A (mechanika kept, tekst adapted).
Tabela w briefie D15 pokazuje PRZED-D14 nazwy (Pillar/Blaze/Meteor) —
poniżej rzeczywistość po D14:

| Slot | Implementacja (observed) | Nazwa/opis po D14 | Status |
|---|---|---|---|
| Q | pocisk, eff. speed 12, zasięg 800 | Fireball — zgodny | A wdrożone, do zatwierdzenia |
| W | tarcza self 4 s | Flame Shield — zgodny | A wdrożone, do zatwierdzenia |
| E | blink 300 w stronę celu | Blink — zgodny | A wdrożone, do zatwierdzenia |
| R | natychmiastowe AoE 400 + slow | Inferno — zgodny | A wdrożone, do zatwierdzenia |

Wariant B (powrót do konceptów, NOWE mechaniki) — tylko projekty:

**B-W "Flame Pillar"**: opóźnione AoE w punkcie (delay ~0.75 s, telegraph
ring), obrażenia + krótki slow. Parametry do ustalenia: radius, delay,
obrażenia. Backend: kolejka zdarzeń opóźnionych + snapshot telegraphu.
Klienci: ring telegraph + pillar FX. Testy: trafienie po delayu,
uniknięcie przez wyjście z pola, brak podwójnego odpalenia.

**B-E "Blaze"**: tarcza self + aura burn (DPS w promieniu ~250 przez 3 s).
Parametry: siła tarczy, DPS, radius. Backend: aura tick w `update()`.
Klienci: ring ognia wokół postaci. Testy: tick DPS, wygaśnięcie,
brak stackowania przy recast.

**B-R "Meteor Strike"**: meteor z delayem 1.0–1.25 s, duży telegraph,
duże AoE + slow. Parametry: radius, delay, obrażenia. Jak B-W plus
skala ultimate. Testy jak B-W + przerwanie castu śmiercią castera
(patrz §6: czy meteor spada mimo śmierci? decyzja projektowa).

Rekomendacja: ZATWIERDZIĆ A (gra jest spójna i przetestowana na A),
B traktować jako osobne feature requesty z własnym balansem.

## 6. castTime — propozycja architektury (bez implementacji)

- Kolejka pending-cast po stronie serwera: request → walidacja wstępna
  (CD, mana, stan, cel) → rezerwacja many → `isCasting=true, castEndsAt`
  → snapshot niesie pasek casta → resolve: re-walidacja (caster żyje,
  brak stun/silence/airborne, cel legalny) → wykonanie albo refund.
- Przerwania: śmierć, stun, silence, airborne, knockback anulują;
  ruch anuluje, chyba że flaga mobile-cast (do decyzji per umiejętność).
- Anti-double: jeden slot pending na byt + token casta w telemetrii.
- Klient: pasek casta ze snapshotu; predykcja lokalna tylko wizualna.
- Refund many przy przerwaniu: TAK/NIE — decyzja projektowa (LoL: tak).
- Wpływ: zmienia timing i balans → wymaga zatwierdzenia. Typy/kontrakty
  można przygotować wcześniej bez aktywacji.

## 7. Brakujące mechaniki — specyfikacje (bez implementacji)

**Stealth**: niewrażliwość na point-target + ukrycie przed wrogim
klientem. Dane: `isInvisible`, `revealRadius`. Serwer: filtr widoczności
w snapshotach per drużyna (sprawdzić vs interest management!), reveal
przy zadaniu/otrzymaniu obrażeń, bliskości, wardach (kontrakt wardów
istnieje). Prezentacja: półprzezroczystość + cząstki dla sojuszników,
ukrycie dla wrogów. Testy: brak celu, brak pozycji w snapshotcie wroga,
reveal na damage.

**Pierce**: pocisk leci dalej przez N celów. Dane: `pierceCount`.
Serwer: pętla kolizji zbiera trafienia do limitu (falloff obrażeń? —
decyzja). Testy: 2 cele na linii, limit 1 = drugi nietknięty, struktury
nadal blokują/nie (spójnie z regułą terrain-exclusion).

**Cone**: nowy targetType `cone` = punkt + kierunek z chwili casta.
Dane: `range`, `halfAngleDeg`. Serwer: walidacja kąta/obrotu.
UX: wskaźnik stożka w aim. Testy: trafienie w stożku, pudło obok,
cel za plecami nietrafiony.

## 8. Testy (Etap 8, wyniki)

| Test | Wynik | Dowód |
|---|---|---|
| lint (`tsc --noEmit`) | PASS | exit 0 |
| build (`vite build`) | PASS | `built in 25.04s` (ostrzeżenia chunk-size pre-existing) |
| suita kontraktowa (rozszerzona) | PASS | ALL CHECKS PASSED, w tym 4 asercje SSOT + 3 autorytatywności |
| bateria 10× (sandbox) | 26/29; 3 suity serwerowe FAIL środowiskowo | `EACCES: permission denied 0.0.0.0:3000` — sandbox blokuje listen |
| 3 suity serwerowe (z siecią) | PASS 3/3 | handshake, ranked-live, rejoin: ALL CHECKS PASSED |
| pełna suita (z siecią) | PASS 29/29 | `ALL 29 SUITES PASSED` |
| controls solo 3× | PASS 3/3 | flake'i `arrival clears order` / `cross-map arrival` (4/10 w baterii) = pre-existing timing, isolated green jak w D14 |
| Unity EditMode/PlayMode | BLOCKED | exit 198: `No valid Unity Editor license found` (0 entitlements); `unity` CLI nie ma w PATH tej sesji |

Uwaga: zmiana D15 nie dotyka żadnego pliku C# ani `contracts/v1` —
ryzyko regresji Unity jest zerowe z natury diffa; przebiegi Unity
pozostają do powtórzenia po reaktywacji licencji przez właścicielkę.

## 9. Macierz decyzji dla użytkowniczki

| # | Decyzja | Rekomendacja | Konsekwencje / zakres |
|---|---|---|---|
| 1 | Ignis W — mechanika czy opis? | ZATWIERDZIĆ A (Flame Shield) | brak zmian; B = nowa mechanika Pillar (backend kolejka delay + telegraph, FX, testy) |
| 2 | Ignis E — mechanika czy opis? | ZATWIERDZIĆ A (Blink) | brak zmian; B = Blaze aura (tick DPS, FX) |
| 3 | Ignis R — mechanika czy opis? | ZATWIERDZIĆ A (Inferno) | brak zmian; B = Meteor z delayem (jak B-W + decyzja o śmierci castera) |
| 4 | Wdrażać castTime? | NIE w D16 bez osobnej decyzji balansowej | pending-cast, paski casta, refundy, re-walidacja — projekt w §6 gotowy |
| 5 | Stealth? | NIE (rozszerzenie kontraktów) | filtr snapshotów per drużyna, reveal — spec w §7 |
| 6 | Pierce? | NIE (rozszerzenie) | pętla kolizji pocisków + falloff — spec w §7 |
| 7 | Cone targeting? | NIE (rozszerzenie) | nowy targetType + aim UI — spec w §7 |
| 8 | Wartości gameplayowe bez zmian? | TAK | D15 nie zmienił żadnej liczby ani mechaniki |

## 10. Git

- Start: `6e903ab`, tag `d15-start`, drzewo czyste.
- Diff D15: 4× delete martwych `.ts` (194 linie), +47 linii suity,
  +`game/abilityDefs.ts` (nowy), +niniejszy raport.
- Zero zmian: mechanika, liczby, kontrakty, C#, assety, build.
- Commit lokalny (bez push): patrz `git log`.

## 11. Warunek zakończenia D15

- [x] Jedno kanoniczne źródło definicji (`abilityDefs.ts` + walidacja w suitce).
- [x] 20 umiejętności sprawdzonych behawioralnie, brak nowego dryfu.
- [x] Mechanika niezmieniona (diff to tekst-struktura-testy).
- [x] castTime/stealth/pierce/cone: specyfikacje bez implementacji.
- [x] Backend autorytatywny: 3 nowe testy regresji (cicha odmowa, płatność 1×, cap blinka).
- [x] Testy i ryzyka udokumentowane (sandbox EACCES, licencja Unity, flake controls).
- [x] Decyzje (§9) jasno przedstawione. D16 nie rozpoczęty.
