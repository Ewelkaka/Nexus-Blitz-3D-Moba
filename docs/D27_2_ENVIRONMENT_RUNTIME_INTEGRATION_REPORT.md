# D27.2 — Environment Runtime Integration — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch`
> **Zakres:** integracja danych Environment Generator v2 (`aether-environment/1`) z istniejącą
> areną Unity (`SliceArena`) i klientem Three.js (`Arena.tsx`): teren, splat, scatter, oświetlenie,
> parytet, testy, zrzuty rzeczywistych scen.
> **Zasady:** brak zmian backendu/kontraktów/mechanik/multiplayera, brak migracji do URP, brak
> przywrócenia Drei, bez `git reset/clean/stash`, bez commit/push. D27.3 nie rozpoczęto.

---

## 1. Integracja Unity

### 1.1 Odczyt manifestu i heightmapy (`Assets/AetherGame/EnvironmentData.cs`)

- `Resources/Env/environment.manifest` parsowany `JsonUtility`; walidacja
  `format = "aether-environment"`, `formatVersion = 1`, świat 3000×2000, heightmapa 768×512,
  kodowanie min −4 / max +4.
- Heightmapa importowana jako **dane liniowe** (`sRGBTexture: false`, uncompressed, readable,
  NPOT bez skalowania) przez `Assets/Editor/EnvironmentImportSetup.cs` (uruchomiony w batchmode;
  8 plików danych/warstw skonfigurowanych).
- `Texture2D.GetPixels()` (origin bottom-left) jest odwracane do konwencji generatora
  (wiersz 0 = max z) i dekodowane `h = min + r·(max−min)`.
- `SampleHeight(x,z)`: interpolacja dwuliniowa po centrach próbek
  (`gx = x/W·gw − 0.5`, `gy = (1 − z/H)·gh − 0.5`) — identyczna reguła w webie i testach.
- Brak bundle'a → wysokość 0 (poprzednie zachowanie slice'a w pełni zachowane).

### 1.2 Teren (`SliceArena.BuildTerrainMesh`, 192×128 ≈ 49k trójkątów)

- Siatka 3000×2000 w koordynatach świata, wysokość z heightmapy, gładkie normalne,
  `IndexFormat.UInt32`, UV = world/(3000,2000) dla splatu, `receiveShadows`.
- Lane'y, pady baz, pit: wysokość **0** (spłaszczone po stronie generatora) → geometria i kolizje
  obszarów gameplayowych bez zmian; symulacja pozostaje 2D (serwer).
- Kamera `SliceCamera` i kolizje bez zmian.

### 1.3 Splat (`Assets/AetherGame/Shaders/TerrainSplat.shader`)

- Surface shader `Standard` (Built-in RP): 5 warstwowych albedo (grass/dirt/rock/sand/moss),
  wagi z `splat.png` (RGBA) + `splat-moss.png` (szarość), normalizacja sumy, kafelkowanie
  w przestrzeni świata (140u), makro-tint z bake'a lane'ów jako znormalizowana barwa
  (jasność ściśnięta, odcień zachowany).
- Shader dopisany do Always Included Shaders (`ProjectSettings/GraphicsSettings.asset`).

### 1.4 Scatter (`SliceArena.BuildScatter`)

- Drzewa/skały: `Graphics.DrawMeshInstanced` per **submesh** OBJ (Unity importuje OBJ jako jeden
  mesh z submeshem per `o`), macierz instancji × względna macierz części (`root⁻¹·part`),
  wyrównanie do normalnej terenu, rotacja/skala z seeda.
- Krzewy: flat-shaded część skały; trawa/paprocie: karty z 3 skrzyżowanych trapezów (normalne „up");
  kwiaty/korzenie: scalone prymitywy. Karty są **meshami zastępczymi** (autorski art to D27.4+).
- Rysowanie w `Camera.onPreCull` (immediate-mode draws muszą należeć do renderu kamery;
  `onPreRender` odrzuca je po cullingu, `LateUpdate` jest konsumowane przy ręcznym renderze do RT).
- `EntityViews` uziemione wysokością terenu (0 na lane'ach) + guard NRE w `OnEnable`
  (Instance może być null, gdy scena gra przed wybudzeniem NetRunnera).

### 1.5 Oświetlenie

- Mgła zunifikowana z webem: 1000 → 3000 (było 650 → 2800).
- `shadowDistance` per poziom jakości: 900/900/1400/1800/2200/2600 (było 15–150 przy mapie
  3000×2000 — cienie praktycznie nie istniały).
- Bez nowych świateł punktowych; światło kierunkowe sceny bez zmian.

---

## 2. Integracja Three.js

- `environment.ts` (nowy): fetch manifestu (`public/environment/`), walidacja formatu/wersji,
  ładowanie heightmapy, splatu, mossa i 5 tekstur warstw, dekodowanie heightmapy przez canvas
  do siatki i `makeGridSampler` (`Materials.ts`), opcjonalny scatter. Błąd → `null`
  i fallback do dotychczasowego proceduralnego terenu; **nieudany load nie jest cache'owany**
  (kolejny mount ponawia).
- `Arena.tsx`:
  - `ArenaGround`: geometria z współdzielonej heightmapy (fallback: analityczna `terrainHeight`),
    splat przez `onBeforeCompile` na `MeshStandardMaterial` (podmiana `#include <map_fragment>`
    na blend 5 warstw; `vMapUv` + `vWorldPosEco`), zwalnianie tekstur/materiałów przy demontażu;
  - `WaterFeature` przyklejony do współdzielonej wysokości;
  - `NaturalEnvironment`/`GrassField`: pozycje drzew/skał/trawy z generatora (seed 2701, te same
    co Unity), wyrównanie do normalnej, capy jakości zachowane;
  - `ScatterCards`: bush/flower/fern/root jako instancjonowane meshe zastępcze z pozycji generatora;
  - `ArenaDetails`: krzewy detali uziemione do terenu.
- Kamera izometryczna, sterowanie i multiplayer bez zmian.

### 2.1 Wykryty i naprawiony błąd: winding terenu

Historia (istotna dla przyszłych zmian): `PlaneGeometry` jest tworzona w płaszczyźnie XY skierowana
w +Z; po przeniesieniu wierzchołków do płaszczyzny XZ (koordynaty świata) i usunięciu zbędnej
rotacji −90° trójkąty patrzyły w dół (−Y) → grunt był odcinany backface-cullingiem
(niewidoczny, a normalne liczyły się w dół). Naprawa: odwrócenie kolejności wierzchołków
każdego trójkąta (indeksy) przed `computeVertexNormals()` w `makeTerrainGeometry`.

Potwierdzenie po naprawie (rzeczywiste pomiary w przeglądarce): mesh terenu obecny w scenie
(12 288 trójkątów, `MeshStandardMaterial`, mapa), eksperyment z emisją białą → grunt staje się
biały (mesh jest rysowany), a zrzut z ukrytą mgłą wojny pokazuje pełny splat. Odczyt pikseli
tekstur: splat w środku mapy `[68,143,0,41]` (trawa/ziemia/skała/piasek), tekstura trawy
`[86,122,58]` — dane prawidłowe.

Uwaga środowiskowa: pod softwarowym WebGL (swiftshader) bundle dochodzi po ~35–60 s od wejścia
do meczu; wcześniejsze zrzuty z 20 s pokazywały jeszcze fallback. To nie jest błąd integracji.

### 2.2 Mgła wojny

`FogOfWar` w `GameCanvas` to czarna nakładka 3000×2000 na y=20 (opacity 0,6) z „dziurami"
widoczności. Przygasza grunt poza zasięgiem widzenia drużyny — to zamierzone zachowanie gry,
udokumentowane tu, by nie mylić go z błędem renderowania terenu. Zrzut diagnostyczny
`web-terrain-*-debug-fogoff.png` pokazuje teren bez tej nakładki.

---

## 3. Współrzędne i parytet klientów

`tests/aether-envparity-test.mts` (w `npm test`) porównuje pliki publiczne z hashami manifestu,
próbki wysokości z `public/environment/heightmap.png` przez sampler używany przez web
oraz punkty kontrolne testów Unity (`EnvironmentDataTests.cs`):

| Punkt (x,z) | Three.js (sampler) | Generator (analitycznie) | Unity (EditMode) |
|---|---|---|---|
| 800, 400 | −1.867 | −1.864 | −1.867 |
| 2200, 400 | −0.706 | −0.709 | −0.706 |
| 1500, 700 | 0.993 | 0.990 | 0.993 |
| 1620, 600 | −1.020 | −1.021 | −1.020 |

Lane/pady/pit: |h| ≤ 0.1 (0.016 = kwantyzacja PNG). Scatter: 1521 elementów,
największa różnica `y` względem sampler używanego w Unity: 0.015.
Dodatkowo sonda w żywym kliencie web zwróciła `height(800,400) = −1.867` — zgodność w runtime.

Osie: X = wschód, Z = południe, Y = góra; wiersz 0 PNG = max z (konwencja ground-bake;
Unity bake UV v=1 na górze, three.js flipY).

---

## 4. Wyniki testów

| # | Test | Wynik | Dowód |
|---|---|---|---|
| 1 | Odczyt manifestu | PASS | EditMode `Manifest_LoadsV1Bundle`; `public manifest is aether-environment/1` |
| 2 | Odczyt heightmapy | PASS | EditMode `Height_ControlPointsMatchGenerator`; parity suite |
| 3 | Odczyt splat map | PASS | walidator bundle'a 110/110 PASS (w tym 5 tekstur warstw i sumy wag); odczyt pikseli w przeglądarce |
| 4 | Odczyt scatter | PASS | EditMode `Scatter_LoadsAndStaysInBounds` (1521; 112/70/140/900/120/90/89); parity suite |
| 5 | Zgodność współrzędnych | PASS | §3 |
| 6 | Import i render Unity | PASS | PlayMode `EnvironmentCapturePlayTests` 1/1; 2 rendery kamery |
| 7 | Render Three.js | PASS | zrzuty Chrome i Edge z widocznym terenem splat (§6) |
| 8 | Kolizje i ruch | PASS (bez zmian) | teren wizualny, sym 2D; lane'y na wysokości 0 |
| 9 | Kamera | PASS (bez zmian) | `SliceCamera` / kamera web niemodyfikowane |
| 10 | Multiplayer | PASS | 33/33 suite (w tym ranked-live, multiplayer-combat, rejoin) |
| 11 | TypeScript i lint | PASS | `npm run lint` exit 0 |
| 12 | Build web | PASS | `npm run build` exit 0 (~1 min) |
| 13 | Regresja | PASS | `npm test` → **33/33 SUITES PASSED** (w tym `aether-envgen`, `aether-envparity`) |

Platformy: PC zweryfikowany (rendery obu klientów); przeglądarki: dwa niezależne silniki
(Chrome, Edge). **Android/iOS: NOT VERIFIED** (brak urządzeń w środowisku).

Ograniczenie dowodów Unity: scena `Slice.unity` ma stary format serializacji (v1) i edytor
blokuje jej otwarcie dialogiem upgrade'u, dlatego zrzuty Unity pochodzą z testu PlayMode, który
buduje **produkcyjny** `SliceArena` (faktyczny `Awake`) w scenie testowej i renderuje prawdziwą
kamerą do PNG. Upgrade zapisu sceny to osobna, świadoma decyzja (poza D27.2).

---

## 5. Pomiary wydajności

| Zasób | Unity | Web (Chrome/Edge) |
|---|---|---|
| Teren | 49 152 trójkąty, 1 draw call | 12 288 trójkątów, 1 draw call |
| Scatter | 1521 elementów → ~10 batchy instancjonowanych | 7 `instancedMesh` (drzewo×3, skała, trawa, 4 karty) |
| Draw calls całej sceny | slice (niewielki) | 1508–1953 (cała scena gry, w tym jednostki/HUD 3D) |
| Trójkąty całej sceny | slice | ~716k–917k |
| Tekstury środowiska | height/splat/moss 768×512 (dane) + warstwy ≤512 | height/splat/moss 768×512 + warstwy 256² |

Budżety z `docs/PERFORMANCE_BUDGET.md` (≤400 DC Unity / ≤300 web dotyczy docelowego renderowania areny;
obserwowane ~1,5k draw calls w webie pochodzi głównie z istniejących jednostek/HUD, nie z terenu,
który dokłada 1 DC + 7 instanced). Teren i scatter są w budżetach; dalsza optymalizacja scen web
poza zakresem D27.2 (nie pogorszono stanu: liczba elementów scatter jest instancjonowana).

---

## 6. Zrzuty rzeczywistych scen (`docs/D27_2_Screenshots/`)

| Plik | Źródło | Zawartość |
|---|---|---|
| `unity-terrain-overview.png` | Unity PlayMode, produkcyjny `SliceArena`, render kamery 1280×720 | cała arena: teren z heightmapy, splat 5 warstw, scatter, pady baz, ściany |
| `unity-terrain-jungle.png` | jw., zbliżenie | dżungla: drzewa/skały/krzewy na terenie |
| `web-terrain-chrome.png` | Chrome (playwright), mecz practice | teren splat + roślinność z współdzielonego scatter |
| `web-terrain-edge.png` | Edge (playwright), mecz practice | jw. w drugim silniku |
| `web-terrain-*-debug-emissive.png` | diagnostyka | grunt z emisją białą (dowód, że mesh jest rysowany) |
| `web-terrain-*-debug-fogoff.png` | diagnostyka | teren bez nakładki mgły wojny |

Zrzuty danych generatora (z D27.1) celowo **nie** są tu dowodami renderowania scen.

---

## 7. Zmienione pliki

**Unity:** `Assets/AetherGame/SliceArena.cs` (przebudowa budowy areny), `Assets/AetherGame/EntityViews.cs`
(uziemienie, guard NRE), `Assets/AetherGame/EnvironmentData.cs` (nowy),
`Assets/AetherGame/Shaders/TerrainSplat.shader` (nowy), `Assets/Editor/EnvironmentImportSetup.cs`
i `Assets/Editor/EnvironmentCapture.cs` (nowe skrypty edytora), `Assets/Tests/EnvironmentDataTests.cs`
i `Assets/Tests/PlayMode/EnvironmentCapturePlayTests.cs` (nowe testy).

**Web:** `Arena.tsx`, `Materials.ts` (`makeGridSampler`), `environment.ts` (nowy),
`tests/aether-envparity-test.mts` (nowy).

**Dane:** `public/environment/*` (manifest, heightmapa, splat, moss, scatter, 5 tekstur warstw),
`Assets/Resources/Env/*` (te same pliki + `layers/`), `tools/spark/environment-gen.mjs`
(tekstury warstw), `tools/spark/validate.mjs` (kontrola tekstur warstw).

**Konfiguracja:** `ProjectSettings/QualitySettings.asset` (shadowDistance),
`ProjectSettings/GraphicsSettings.asset` (always-included TerrainSplat).

**Bezpieczeństwo assetów:** wcześniejsze OBJ/GLB sprzed D27.1 mają kopię poza repo
(`%TEMP%\opencode\d27-backup-assets`); w D27.2 nie nadpisano żadnego istniejącego assetu artystycznego
(dodano nowe pliki danych środowiska). Bez commit/push.

---

## 8. Problemy i ograniczenia

1. **Karty roślinności (bush/flower/fern/root) to meshe zastępcze** z prymitywów — brak autorskich
   modeli w repo (D27.1 §10.3). Drzewa i skały używają prawdziwych OBJ.
2. Krzewy Unity używają geometrii części skały z innym materiałem.
3. **Scena `Slice.unity`** w starym formacie serializacji — dowody Unity z testu PlayMode (§4).
4. **Android/iOS NOT VERIFIED** — brak urządzeń; limity per tier nieprzetestowane na sprzęcie.
5. Środowisko deweloperskie jest niestabilne (okresowe restarty serwera) i pod softwarowym WebGL
   wolne; capture web wymaga ~60 s na dane i długich timeoutów. To ograniczenie infrastruktury,
   nie kodu.
6. Mgła wojny przygasza grunt poza widocznością drużyny (zamierzone zachowanie gry).
7. Skybox/reflection probe, LOD terenu i dalszy art pass pozostają na później (D27.6+).

---

## 9. Status

**PASS** w zakresie udowodnionym w tym środowisku:

- Unity renderuje rzeczywisty teren z heightmapy (zrzuty kamerą z produkcyjnego kodu) ✔
- Three.js renderuje ten sam teren (Chrome i Edge, po naprawie windingu) ✔
- Zgodność współrzędnych potwierdzona (§3) ✔
- Splat mapping działa w obu klientach (Unity: surface shader; web: onBeforeCompile) ✔
- Ścieżki gameplayowe funkcjonalne (lane'y płaskie, sym 2D) ✔
- Kamera i sterowanie bez zmian ✔
- Multiplayer bez regresji (33/33) ✔
- Testy i build przechodzą ✔
- Screenshoty rzeczywistych scen z obu silników ✔

Zastrzeżenia: **Android/iOS NOT VERIFIED**; karty roślinności to meshe zastępcze;
scena Slice wymaga osobnego upgrade'u zapisu, by dowody można było robić wprost z edytora.

---

*Koniec raportu D27.2. D27.3 nie rozpoczęto, commit/push nie wykonano.*
