# D28.3 — Valkyrie Race Variants — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Zakres:** wyłącznie pięć wariantów rasowych Valkyrii. Bez Ignis/Shadow/Titan/Hawk,
> bez D28.4/D28.5. Oryginał `valkyrie-v2.glb` nietknięty; bez commit/push.

---

## 1. Pięć modeli

Wszystkie warianty pochodzą z istniejącego GLB Valkyrii V2 przez
`tools/spark/race-variants.mjs` (deformacje bind-space per rasa + skinnowane dodatki
anatomiczne + per-rasowe wykończenie materiałów). Ten sam rig (108 kości), te same klipy
(7) i te same sloty graftów co oryginał — wariant różni się siatką, proporcjami i dodatkami,
nie samym kolorem.

| Wariant | Plik | Rozmiar | Trójkąty | Proporcje (W×H×D, j. świata) | Różnice vs oryginał |
|---|---|---:|---:|---|---|
| Human | `valkyrie-v2.glb` (oryginał) | 14,89 MB | 59 303 | 1,33×1,81×0,47 | plik referencyjny, bez zmian |
| Elf | `valkyrie-elf.glb` | 14,88 MB | 59 331 | 1,18×1,90×0,42 | smuklejsza i wyższa sylwetka; stożki uszu przy głowie (skóra do kości Head) |
| Dwarf | `valkyrie-dwarf.glb` | 14,88 MB | 59 319 | 1,73×1,49×0,60 | wzrost −18%, szerokość +30% (tułów), broda-stożek spod szczęki |
| Orc | `valkyrie-orc.glb` | 14,88 MB | 59 327 | 1,64×1,89×0,57 | masywny tułów/szczęka, kły przy szczęce, zielonkawy tint skóry |
| Astral | `valkyrie-astral.glb` | 14,88 MB | 59 327 | 1,29×1,94×0,46 | sylwetka smukła/wyższa, 3 kryształy za głową/ramionami, emisja cyan na pancerzu i odzieży |

Deformacje są ciągłe w bind space (stopy zostają na y=0, huśtawki między strefami wygładzone),
więc animacje i grafty pozostają poprawne bez retargetu.

## 2. Rig i animacje

- Hierarchia kości, nazwy i skiny bez zmian (identyczne indeksy węzłów co w oryginale);
  warianty dodają po jednym siatkowany mesh (`Racial_<rasa>`), na istniejącym skinie.
- Klipy bez zmian w pliku GLB (te same sampl_internalne): Idle_Sword, Walk, Run,
  Attack_Sword_Slash, Death, HitRecieve, Victory_Wave. Test sprawdza zgodność nazw
  i istnienie wszystkich węzłów docelowych kanałów.
- Proporcje zmieniają się przez deformację wierzchołków w bind space (nie przez skalę węzłów),
  więc szkielet i jego animacje są dosłownie współdzielone.

## 3. Materiały i tekstury

- Tekstury wbudowane (18) współdzielone bez zmian we wszystkich wariantach (ten sam zestaw
  obrazów w GLB) — dominujący koszt rozmiaru to właśnie tekstury (10,2 MB), replikowane
  w każdym pliku GLB (ograniczenie formatu).
- Wykończenie per rasa (tylko JSON materiałów): Dwarf — matowy pancerz, ciemniejsze włosy;
  Orc — zielonkawa skóra; Astral — emissive cyan `(0,0.5,0.6)` na pancerzu, błękitny tint odzieży;
  Elf — bez zmian materiałów (różnica niesie geometria).
- Dodatki: uszy/broda używają istniejących materiałów (Head/Hair), kły — nowy `RacialIvory`,
  kryształy — nowy `AstralCrystal` z emisją.

## 4. Manifesty

`public/assets/spark/manifest/appearances.json` (schemaVersion 1): wszystkie 5 wpisów
`valkyrie-{human,elf,dwarf,orc,astral}` ma status `validated`, ścieżki GLB, wspólne
`rigId = valkyrie-rfa-v1` i `animationSetId = valkyrie-combat-v1`, osobne `materialSetId`
per rasa, `requiredTextures = 18` oraz sha256 każdego pliku.

Kopie bezpieczeństwa sprzed promocji: `%TEMP%\opencode\d283-backup` (poprzedni manifest).

## 5. Integracja Three.js

- Resolver (`sparkModelForRace`) wybiera wariant po `heroId+raceId`; wymaga opt-in
  `aether.spark=1` (jak dotychczas dla Valkyrii V2), inaczej model bazowy klienta.
- `HeroSelect`: selektor rasy (Ludzie/Elfy/Krasnoludy/Orkowie/Astralni); podgląd przekazuje
  `raceId` do `ChampionModel`; w meczu `entity.raceId` (practice) trafia do tego samego resolvera.
- Fallback: brak zwalidowanego wariantu → wariant ludzki → model bazowy (bez zmian z D28.2).

## 6. Integracja Unity

- `AppearanceResolver` próbuje `Heroes/Valkyrie/<Race>/RFA_Model`, potem bazę.
- **Ograniczenie:** warianty wyprodukowano jako GLB; klient Unity nie ma importera glTF
  (pakietu glTFast nie ma w projekcie i nie dodawano zależności w tym etapie), więc Unity
  nadal pokazuje bazową Valkyrię (poprawny fallback). Warianty FBX dla Unity to osobna decyzja
  produkcyjna (eksport z tych samych deformacji wymagałby przebudowy procesu w Unity).

## 7. Walidacja

- `validate.mjs --appearances=...` → **PASS, 27 kontroli** (checksumy SHA-256 pięciu plików,
  mount bones, klipy bojowe, liczba tekstur, unikalność ID).
- Każdy wariant osobno przez walidator postaci (`--category=characters --check-only`) → PASS (exit 0).
- Test `tests/aether-appearance-test.mts`: proporcje każdego wariantu różnią się od oryginału
  (pomiar z akcesorów POSITION), zestaw animacji identyczny, tekstury obecne.

## 8. Wyniki testów

| Test | Wynik |
|---|---|
| Walidator manifestu wyglądu (5 wariantów) | **PASS, 27 kontroli** |
| Walidator postaci per GLB (elf/dwarf/orc/astral) | PASS (exit 0 każdy) |
| `tests/aether-appearance-test.mts` (resolver, rig, klipy, proporcje 25 wariantów) | **PASS** |
| `npm run lint` | PASS |
| Render podglądu Elf w przeglądarce | **NOT VERIFIED** — próba zrzutu przekroczyła limit ładowania strony (120 s); bez ponawiania na wyraźną prośbę użytkowniczki o nienadużywanie obciążania komputera |

Zrzuty: brak nowych plików w `docs/D28_3_Screenshots/` (jedyna próba — podgląd Elfa —
nie doszła do skutku z powodu timeoutu ładowania). Dowody renderowania wariantów wymagają
kolejnej, krótkiej sesji przeglądarkowej za zgodą użytkowniczki.

## 9. Rozmiary assetów

| Element | Rozmiar |
|---|---:|
| valkyrie-v2.glb (oryginał) | 14,89 MB |
| 4 nowe warianty GLB | 14,88 MB każdy (łącznie +59,5 MB) |
| Tekstury (współdzielone, wbudowane w każdy GLB) | 10,17 MB na plik |
| Animacje (współdzielone bez zmian) | 0,39 MB na plik |

Wniosek: bez eksternalizacji tekstur koszt 25 wariantów × ~15 MB jest nie do przyjęcia;
kolejny krok powinien objąć współdzielenie tekstur poza GLB albo kompresję (osobna decyzja).

## 10. Problemy i ograniczenia

1. Warianty są **deformacjami istniejącego mesha** (nie rzeźbami od zera): anatomia sylwetki
   i dodatki są realne, ale twarz pozostaje twarzą Valkyrii V2 w proporcjach rasowych —
   to uczciwy model pilotażowy, nie pełna produkcja rzeźbiarska.
2. Unity nie importuje tych GLB (brak glTFast) — warianty są dziś klientem webowym.
3. Każdy GLB niesie pełny zestaw tekstur (10,2 MB) — kompresja/współdzielenie = D28.6.
4. `raceId` w multiplayerze nadal nie jest synchronizowany (kontrakt bez zmian - D28.2).

## 11. Status

**PARTIAL.** Pięć pełnych wariantów GLB istnieje, przechodzą walidację i respektują
wspólny rig/animacje, a resolver webowy je obsługuje end-to-end (wybór w drafcie
i podglądzie, fallback). PARTIAL, bo: Unity nie importuje GLB (fallback do bazy),
teksty są duplikowane per plik, render wariantu w przeglądarce nie został zwizualizowany
(timeout ładowania; bez ponawiania na prośbę użytkowniczki), a multiplayer nie synchronizuje rasy.
