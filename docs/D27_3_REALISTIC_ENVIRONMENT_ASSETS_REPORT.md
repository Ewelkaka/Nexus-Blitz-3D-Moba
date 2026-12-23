# D27.3 — Realistic Environment Assets — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch`
> **Zakres:** docelowe modele środowiskowe dla wspólnego formatu `aether-environment/1`
> (drzewa, skały, roślinność), integracja Unity (Built-in RP) i Three.js, zachowanie seeda 2701
> i pozycji scatteru.
> **Zasady:** brak zmian backendu/multiplayera/mechanik, brak migracji do URP, brak Drei,
> bez `git reset/clean/stash`, bez commit/push. D27.4 nie rozpoczęto.

---

## 1. Nowe modele (13 wariantów, 6 656 trójkątów)

Wszystkie zbudowane proceduralnie w `tools/spark/dressing-gen.mjs` (`buildEnvironmentAssets()`),
z pełnymi UV (`assignUvs`), normalnymi liczącymi się z windingu i materiami nazwanymi per część.

| Asset | Kategoria | Trójkąty | Opis |
|---|---|---|---|
| env-tree-broadleaf-a | tree | 904 | drzewo liściaste (pień + 3 gałęzie + 7 kęp korony) |
| env-tree-broadleaf-b | tree | 904 | wyższy wariant liściastego (×1,22) |
| env-tree-conifer | tree | 340 | drzewo iglaste (6 nieregularnych poziomów + igliwie) |
| env-tree-aether | tree | 1204 | fantastyczne drzewo Aether: złota korona, kryształy, pnącze |
| env-rock-formation | rock | 520 | formacja: 3 głazy + odłamki |
| env-rock-mossy | rock | 620 | jak wyżej + kępy mchu |
| env-bush-a | bush | 436 | krzew (4 kępy) + łodygi |
| env-bush-b | bush | 516 | krzew (5 kęp) |
| env-fern | fern | 240 | 10 wygiętych liści × 6 segmentów |
| env-flower-a | flower | 92 | kwiat (6 płatków) |
| env-flower-b | flower | 92 | kwiat z płatkami świecącymi (crystalGlow) |
| env-grass-tuft | grass | 168 | 14 wygiętych źdźbeł × 3 segmenty |
| env-roots | root | 620 | 5 łańcuchów korzeni + mech |

Materiały (`ENV_MATS`): bark, leafDark, leafLight, leafGold, stone, stoneDark, moss,
stem, petal, petalCore, crystalGlow.

## 2. Wspólne dane i warianty

- `scatter.json` zachowuje **pozycje** (seed 2701, 1521 elementów) i strefy wykluczenia.
- Wariant assetu per element wybierany deterministycznie z pozycji (`pickVariant`, hash).
  Rozkład: drzewa 25/30/21/36, skały 34/36, krzewy 69/71, trawa 900, kwiaty 51/69,
  paprocie 90, korzenie 89.
- Skala skał zmieniona na autorską w jednostkach świata (`0.55–1.6` zamiast promienia 22–58)
  po przejściu z mesha jednostkowego na formacje autorskie.

## 2.1 Źródła assetów i licencje

- Wszystkie 13 wariantów: **autorskie (project-original)**, wygenerowane proceduralnie
  przez `tools/spark/dressing-gen.mjs` - brak zewnętrznych assetów, brak nowych zależności,
  brak problemów licencyjnych (spójne z polityką `docs/ASSET_LICENSE_POLICY.md`).
- Nowe tekstury: brak (poza istniejącymi 5 warstwami terenu z D27.2).

## 2.2 Zmienione pliki

- `tools/spark/dressing-gen.mjs` - `buildEnvironmentAssets()` (13 wariantów), `ENV_MATS`, `quad()`,
  `buildAllModels` bez zmian.
- `tools/spark/environment-gen.mjs` - emisja 24 modeli, warianty w scatterze (`pickVariant`),
  skala skał w jednostkach świata.
- `public/environment/{scatter.json, environment.manifest.json}` i `Assets/Resources/Env/{...}` -
  zregenerowane (pozycje bez zmian; nowe pole `asset` wariantu).
- `public/assets/spark/imported/` - 13 nowych GLB; `Assets/Resources/Env/` - 13 nowych OBJ+MTL.
- `Assets/AetherGame/SliceArena.cs` - scatter per wariant assetu + fallback kategorii.
- `Arena.tsx`, `environment.ts` - webowa integracja GLB (`ScatterCards`, `loadScatterGltf`).
- `Assets/Tests/PlayMode/EnvironmentCapturePlayTests.cs` - wieloujęciowy capture D27.3.
- Klasyczne 11 modeli i istniejące tekstury/dane terenu - **nietknięte** (hashe zweryfikowane).

## 3. Integracja Unity (Built-in RP)

- `SliceArena.BuildScatter` grupuje elementy per `asset` i ładuje `Resources/Env/<asset>`
  (prefab instancjonowany raz na wariant); `AddPrefabBatch` instancjonuje
  `Graphics.DrawMeshInstanced` per submesh z macierzą instancji × macierzą względną części,
  wyrównaniem do normalnej terenu i rotacją/skalą z seeda.
- Kategorie bez assetu zachowują placeholder (`HasCategory` + ścieżka kart).
- Wszystkie 13 nowych modeli zaimportowane jako OBJ+MTL do `Assets/Resources/Env/`
  (klasyczne 11 assetów nietknięte bajtowo - zweryfikowane haszami).
- Zrzuty: render kamery w PlayMode z produkcyjnego `SliceArena` (`EnvironmentCapturePlayTests`,
  `docs/D27_3_Screenshots/unity-*`).
- LOD: **brak LODGroup** - meshe mają ≤1204 trójkątów (cały dressing 6,7k tri), więc LOD
  nie jest na tym etapie uzasadniony; odnotowane jako ograniczenie zamiast sztucznych poziomów.
- Cienie: kategorie bush/tree/rock rzucają cień (`ShadowCastingMode.On`), trawa/paprocie/kwiaty
  bez cienia (kontrola overdraw).

## 4. Integracja Three.js

- `environment.ts`: `loadScatterGltf(id)` — GLTFLoader z cache modułowym (błędy nie są
  cache'owane, kolejne wywołanie ponawia).
- `Arena.tsx`: `ScatterCards` ładuje warianty GLB dla bush/flower/fern/root, scala meshe
  per materiał (`mergeGeometries`) i renderuje `InstancedMesh` na współdzielonych pozycjach,
  wyrównanych do współdzielonego terenu; geometrie zwalniane przy demontażu.
- Drzewa i skały w webie: nadal proceduralne (cylinder/icosahedron instancjonowane na tych
  samych pozycjach scatteru) — podmiana na warianty GLB odnotowana jako pozostały zakres
  (PARTIAL). Trawa: istniejące skrzyżowane karty (bez zmian).
- Brak Drei; użyty istniejący loader `three/examples/jsm` i wzorzec z `Materials.ts`.

## 5. Materiały PBR

- Terrain: 5 proceduralnych, kafelkowych albedo warstw (grass/dirt/rock/sand/moss) 256²
  blendingowanych wagami splatu w obu silnikach (Unity surface shader, three.js
  `onBeforeCompile`) - bez zmian z D27.2.
- Modele dressingowe: materiały oparte o czynniki (Unity Standard z kolorami MTL, GLB
  `pbrMetallicRoughness` z `baseColorFactor`/`roughnessFactor`). **Nie dostarczono**
  dedykowanych map BaseColor/Normal/Roughness/AO dla kory, liści, mchu, kamienia itd. -
  to pozostały zakres (PARTIAL), wymagający mapowania UV per materiał i zestawów
  tekstur tilingowych.
- Alpha clipping liści/trawy: nie jest potrzebny - liście i źdźbła są geometrią (quady
  dwustronne, bez tekstur alpha).

## 6. LOD i optymalizacja

- Wszystkie warianty dressingowe: 92–1204 trójkątów (razem 6 656), instancjonowane
  (`DrawMeshInstanced` w Unity, `InstancedMesh` w webie).
- LODGroup: brak - przy tej liczbie trójkątów LOD nie jest uzasadniony; odnotowane.
- Draw calls: Unity - jeden batch per (wariant, submesh); web - jeden `InstancedMesh`
  per (wariant, materiał) dla bush/flower/fern/root.
- Kontrola overdraw: tylko drzewa/skały/krzewy rzucają cień; karty bez cienia.
- Profile jakości LOW/MEDIUM/HIGH istnieją po obu stronach; web LOW wyłącza trawę
  (cap 0) i cienie, Unity LOW wyłącza cienie kierunkowe.
- Pamięć GPU: GLB wariantów łącznie ~0,4 MB (bez animacji); tekstury warstw 5×256².

## 7. Wyniki testów

| # | Test | Wynik | Dowód |
|---|---|---|---|
| 1 | Walidacja nowych modeli | PASS | `validate.mjs --environment-dir` → **PASS, 214/214 kontroli** (24 modele OBJ+GLB, hashe plików) |
| 2 | Walidacja UV i normalnych | PASS | jw.: brak twarzy bez UV, brak degeneracji UV, normalne jednostkowe w GLB |
| 3 | Kontrola materiałów i tekstur | PASS | materiały per model w manifeście; 5 tekstur warstw zwalidowanych (sumy wag splatu) |
| 4 | Kontrola LOD | NIE DOTYCZY | brak LODGroup (uzasadnione niskim tri-count) |
| 5 | Import Unity | PASS | 13 nowych OBJ+MTL zaimportowane; PlayMode capture skompilował się i wykonał produkcyjny `Awake` |
| 6 | Render Unity | PASS | 8 renderów kamery w `docs/D27_3_Screenshots/unity-*` |
| 7 | Render Chrome | PASS | `web-arena-overview-high/low.png` (bez błędów konsoli) |
| 8 | Render Edge | PASS | `web-trees-closeup.png` (bez błędów konsoli) |
| 9 | Draw calls | PASS (opisowo) | dressing zinstancjonowany: Unity 1 batch/(wariant,submesh), web 1 InstancedMesh/(wariant,materiał) |
| 10 | FPS / pamięć GPU | NOT VERIFIED | brak stabilnego środowiska pomiarowego (softwarowy WebGL / brak Profilera w batchmode); liczby orientacyjne w §6 |
| 11 | Kolizje i przejezdność | PASS (bez zmian) | sim 2D po stronie serwera; pozycje scatteru bez zmian, strefy wykluczenia zachowane |
| 12 | Multiplayer | PASS | pełna regresja 33/33 (w tym ranked-live, multiplayer-combat, rejoin) |
| 13 | `npm test` | PASS | **33/33 SUITES PASSED** (w tym `aether-envgen`, `aether-envparity`) |
| 14 | `npm run lint` | PASS | exit 0 |
| 15 | `npm run build` | PASS | exit 0 (~33 s) |
| 16 | Unity EditMode/PlayMode | PASS | EditMode `EnvironmentDataTests` **4/4**; PlayMode capture **1/1** |

Platformy: PC zweryfikowany; **Android/iOS NOT VERIFIED** (brak urządzeń). LOW/HIGH przetestowane
w webie przez profile jakości; w Unity porównanie LOW/HIGH nie dało różnicy w ręcznym renderze
(§8).

## 8. Zrzuty ekranu

`docs/D27_3_Screenshots/`:

| Plik | Źródło | Zawartość |
|---|---|---|
| unity-arena-overview-high.png | Unity PlayMode | cała arena z lasem, skałami i roślinnością |
| unity-arena-overview-high2.png | Unity PlayMode | powtórka po powrocie do HIGH |
| unity-arena-overview-low.png | Unity PlayMode | po `QualityProfile.Apply(LOW)` - **bajtowo identyczny z HIGH** (przełącznik nie wpływa na ręczny render do RT; ograniczenie harnessu) |
| unity-trees-closeup.png | Unity PlayMode | zbliżenie na drzewa (korona, pień, paprocie, kwiaty) |
| unity-rocks-closeup.png | Unity PlayMode | zbliżenie na formacje skalne |
| unity-grass-closeup.png | Unity PlayMode | zbliżenie na trawę i drobną roślinność |
| unity-materials-pbr.png | Unity PlayMode | zbliżenie na materiał pnia/korony |
| unity-forest-view.png | Unity PlayMode | widok lasu z góry |
| web-arena-overview-high.png | Chrome | arena w trybie practice, HIGH |
| web-arena-overview-low.png | Chrome | arena LOW (bez trawy, bez cieni) |
| web-trees-closeup.png | Edge | zbliżenie po zoomie kółkiem myszy |

## 9. Ograniczenia

1. Modele są proceduralne (low-poly z prymitywów) - nie są to skanowane/fotorealistyczne assety;
   poprawiono sylwetki, wariantowość i pokrycie kategorii, ale styl pozostaje low-poly.
2. Brak map PBR dla modeli (tylko czynniki materiałów) - pozostały zakres.
3. Brak LOD (uzasadnione niskim tri-count, ale nie dostarczone jako LODGroup).
4. Web: drzewa i skały nadal proceduralne (nowe warianty GLB zintegrowane tylko częściowo:
   bush/flower/fern/root); trawa bez zmian.
5. Zrzuty Unity pochodzą z testu PlayMode (scena Slice ma stary format serializacji).
6. Unity LOW/HIGH nie różnią się w ręcznym renderze (ograniczenie harnessu).
7. Android/iOS: NOT VERIFIED (brak urządzeń).

## 10. Status

**PARTIAL** - znacząca część zakresu dostarczona i zweryfikowana (13 nowych wariantów modeli
współdzielonych przez oba klienty, integracja Unity dla wszystkich kategorii, integracja web
dla roślinności, brak regresji), ale pozostały: mapy PBR modeli, LODGroup, pełna podmiana
drzew/skał w webie oraz weryfikacja mobilna.
