# D27 — Audyt środowiska 3D Aether Rift

> **Typ:** wyłącznie audyt (read-only). Nie wykonano żadnych modyfikacji projektu,
> importów, zmian scen ani konfiguracji Unity. Jedynym zapisanym plikiem jest ten raport.
> **Repo:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch`
> **Data:** 2026-12-22
> **Metoda:** inwentaryzacja statyczna plików (struktura, sceny YAML, `.meta`, skrypty,
> liczenie trójkątów/UV w OBJ i GLB, nagłówki tekstur TGA/PNG). Bez uruchamiania sceny
> i bez capture z Profilera — obserwacje wizualne runtime nie były podstawą ocen.
> **Uwaga o drzewie git:** w chwili audytu repo miało 34 pliki zmodyfikowane i 44
> nieśledzone (stan zastany, niezwiązany z audytem). Nie wykonano commit/push.

---

## 1. Struktura projektu

Repozytorium jest **jednym folderem-mieszanką** trzech warstw:

| Warstwa | Ścieżki | Technologia |
|---|---|---|
| Klient Unity | `Assets/`, `ProjectSettings/`, `Packages/`, `*.csproj`, `pre-stitch.slnx` | Unity `6000.7.0f1`, C# |
| Klient web | `*.tsx`, `*.ts` w katalogu głównym, `components/`, `public/` | React + R3F/Three.js, Vite |
| Serwer/sim | `server.ts`, `game/`, `ranked/`, `contracts/` | Node + Socket.IO, symulacja 2D |

- Obok istnieje osobny, czysty klon Unity `C:\Users\eweli\AetherRiftClient` — poza
  zakresem tego audytu (audyt dotyczy wyłącznie repo `pre-stitch`).
- Rozmiary (bez wygenerowanych `Library/` 362 MB i `node_modules/` 240 MB):
  `Assets/` ≈ 123 MB, `public/` ≈ 19,4 MB, `tools/spark/out/` ≈ 2,8 MB (artefakty
  generowane, ignorowane przez git).
- `Packages/manifest.json`: tylko pakiety wbudowane (moduły Unity) + IDE
  (Rider/VS/VSCode), `test-framework`, `timeline`, `ugui`. **Brak pakietów
  renderowania** (`com.unity.render-pipelines.*`), brak pakietów graficznych
  (brak np. Terrain Tools, SpeedTree, Vegetation Studio).

### Pipeline renderowania (Unity) — Built-in Render Pipeline

Dowody z plików konfiguracyjnych:

- `ProjectSettings/GraphicsSettings.asset`: `m_CustomRenderPipeline: {fileID: 0}`
  (brak SRP assetu), `m_DefaultRenderingPath: 1` (Forward), brak global settings map.
- `Packages/manifest.json`: brak URP/HDRP (zgodne z `docs/BUILTIN_TO_URP_AUDIT.md`
  i nagłówkiem README: „Built-in RP — bez migracji do URP”, decyzja świadoma).
- Wszystkie materiały w repo używają wbudowanego shadera **Standard**
  (Valkyrie: `fileID: 45` + keywordy `_SPECULAR_SETUP`, `_SPECGLOSSMAP`,
  `_METALLICSPECGLOSSMAP`, `_NORMALMAP`, `_OCCLUSIONMAP` — workflow **specular**,
  nie metallic). W kodzie: `Shader.Find("Standard")` w `SliceArena.cs`,
  `EntityViews.cs`.
- **Zero własnych shaderów** w repo (brak `.shader`/`.shadergraph`/`.cginc`
  w `Assets/`, `public/`, `licensed/`, `unity/`). Nie ma też ani jednego prefaba
  (0 plików `.prefab`) — wszystko budowane jest z kodu (`Instantiate`/`CreatePrimitive`).
- Jakość: 6 poziomów `QualitySettings` (Very Low … Ultra) mapowanych na tiery
  LOW/MEDIUM/HIGH/ULTRA przez `QualityProfile.cs` (odpowiedniki tierów web).
  Uwaga krytyczna dla cieni: `shadowDistance` w jednostkach świata to zaledwie
  15/20/20/40/70/150 przy mapie 3000×2000 — praktycznie cienie działają tylko
  w wąskim pierścieniu wokół kamery (patrz §6).

Istnieje wcześniejszy audyt migracyjny `docs/BUILTIN_TO_URP_AUDIT.md` — wniosek:
migracja możliwa, paczka RFA ma warianty URP w Asset Workshop, ale nie wykonano jej
na głównym projekcie. **Decyzja Built-in vs URP jest warunkiem wstępnym prac nad
realistycznym terenem** — ten raport jej nie przesądza (patrz §11 pkt 1).

---

## 2. Scena areny i powiązane assety

### 2.1 Sceny w projekcie

| Scena | Rozmiar | Rola |
|---|---|---|
| `Assets/Scenes/Slice.unity` | 10,6 KB | **Jedyna scena w buildzie** (`EditorBuildSettings`). Bootstrap: tylko 7 GameObjectów — `Main Camera`, `Directional Light`, `NetRunner`, `Views`, `Arena`, `UI`, `Input` (1 kamera, 1 światło kierunkowe, 6 MonoBehaviourów). Arena NIE jest zbudowana w scenie — powstaje proceduralnie w kodzie. |
| `Assets/Scenes/HeroPresentation.unity` | 16,0 KB | Scena showcase postaci (3 światła: Key/Fill/Rim, kamera prezentacyjna). Poza buildem; jedyny w projekcie przykład „ustawionego” oświetlenia studiowego. |
| `Assets/InitTestScene*.unity` (×2), `Assets/_Recovery/0.unity` | 5,7 KB każdy | Artefakty testów/recovery Unity — śmieci do usunięcia w osobnym, świadomym kroku (poza zakresem audytu). |

### 2.2 Arena Unity = kod, nie scena (`Assets/AetherGame/SliceArena.cs`)

- **Ground:** ręcznie tworzony `Mesh` — pojedynczy quad 3000×2000 (**2 trójkąty**),
  UV 0..1 w światem mapowane, normalne +Y. Materiał `Standard` z teksturą
  `Resources/Env/ground-stageA.png` (bake z `tools/spark/ground-bake.mjs`:
  ciemny slate + szum ziarna, wstęgi lane, pady baz, pierścień boss pit).
  Fallback: płaski kolor `(0.07, 0.09, 0.14)`.
- **Dodatki prymitywne:** MidLine (prostopadłościan 4×0.5×2000 z emisją),
  4 ściany graniczne (boxy), 2 dyski baz (cylindry), 2 klastry „kryształów”
  (po 3 rotowane sześciany z emisją, bez colliderów).
- **Atmosfera ustawiana kodem** (`ConfigureAtmosphere`): mgła liniowa
  650→2800, kolor `#06101F`-zbliżony, ambient Trilight, pierwsze światło
  kierunkowe przemalowywane na ciepłe `(1, 0.88, 0.68)`, intensywność 1.15,
  cienie `Soft`, siła 0.72.
- **Brak:** skyboxa (tło = kolor kamery `#050810`-pochodna), Terrain assetu,
  heightmapy (wszystko na `y=0`), wody, trawy, krzaków, sond refleksji,
  lightmap/GI, NavMesh (niepotrzebny — ruch liczy serwer 2D), occlusion culling.

### 2.3 Encje i ich widoki (`EntityViews.cs` + `*Art.cs`)

Każda encja sieciowa dostaje widok 3D; ładowanie przez `Resources.Load` przy
spawnie, niszczenie przy zniknięciu (brak poolingu obiektów — patrz §8):

| Typ encji | Widok Unity | Źródło mesha |
|---|---|---|
| Champion lokalny (Valkyrie) | Prawdziwy model RFA FBX + Playables | `HeroView.cs` |
| Champion zdalny / inny bohater | **Kapsuła** (prymityw) | fallback w `EntityViews` |
| MINION | autorski OBJ (melee/ranged) | `MinionArt.cs` → `Resources/Env/unit-minion-*` |
| TOWER / NEXUS / INHIBITOR | autorski OBJ, tint trim + emisja crystal per drużyna | `StructureArt.cs` |
| MONSTER / BOSS | autorski OBJ (3 warianty wg promienia + boss) | `MonsterArt.cs` |
| TERRAIN (drzewo/skała) | autorski OBJ; fallback: sześcian | `TerrainArt.cs` |
| PROJECTILE i inne | sfera/prymityw | fallback |

Serwer generuje TERRAIN dekoracyjny w `game/MapGenerator.ts`:
**40 encji** (2 obszary dżungli × 20 prób, typ losowy 50/50 ROCK/TREE,
pozycje z `Math.random()` — układ różni się przy każdym starcie serwera;
klienci w ramach meczu widzą ten sam układ, bo encje idą siecią).

### 2.4 Kamera

`SliceCamera.cs`: perspektywa, FOV 70, cel: pozycja lokalnego gracza,
offset `(0, 680·zoom, +510·zoom)` — odległość ≈850, zoom 0.65–1.5 (kółko),
wyplatanie lerp 0.1/klatkę, clamp do areny. W scenie: near 0.3, far 5000 —
przy skali świata 3000 i odległościach rzędu setek near 0.3 marnuje precyzję
głębi (rekomendacja: near ≈ 20–50 przed pierwszym dociekaniem jakości cieni).

---

## 3. Inwentarz assetów 3D

### 3.1 Modele środowiska i jednostek (OBJ+MTL, `Assets/Resources/Env/`)

Wszystkie meshe pochodzą z jednego generatora `tools/spark/dressing-gen.mjs`
(emit OBJ+MTL dla Unity oraz GLB dla weba — ta sama geometria, 1:1 jednostki świata).

| Model | Trójkąty | Vertices | UVs | Materiały (MTL `Kd` płaski kolor) |
|---|---|---|---|---|
| env-tree | 424 | 1272 | **0** | bark, leafDark, leafLight |
| env-rock | 240 | 720 | **0** | stone, stoneDark, moss |
| structure-tower | 272 | 816 | **0** | stone, darkmetal, trim, crystal |
| structure-nexus | 320 | 960 | **0** | stone, darkmetal, trim, crystal |
| structure-inhibitor | 140 | 420 | **0** | stone, darkmetal, trim, crystal |
| unit-minion-melee | 172 | 516 | **0** | armor, cloth, steel, trim |
| unit-minion-ranged | 108 | 324 | **0** | armor, cloth, steel, trim |
| unit-monster-small/large/elite | 216/216/228 | ~650 każdy | **0** | hide, dark, bone, glow |
| unit-boss | 236 | 708 | **0** | hide, dark, bone, glow |

Łącznie geometria env: **2 572 trójkąty / 11 modeli**. Kluczowe ograniczenia:

- **`vt` = 0 wszędzie** — meshe nie mają UV, więc żadna tekstura PBR nie może
  zostać na nie nałożona bez przebudowy generatora (planar/box UV) albo ręcznego
  unwrapu. Obecne wykończenie to wyłącznie płaskie kolory `Kd` + `Ns 10` z MTL,
  importowane jako materiały Standard.
- Brak LOD: w `env-tree.obj.meta` `generateMeshLods: 0`, `meshCompression: 0`,
  `addColliders: 0` (typowe dla pozostałych OBJ).
- Struktura jest „flat-shaded soup”: liczba wierzchołków = 3× liczba ścian.

### 3.2 Postać Valkyrie (RFA, prywatny asset licencjonowany)

`Assets/Resources/Heroes/Valkyrie/` — katalog **gitignored** (Asset Store #184801,
licencja Standard EULA; instalowany skryptem z `AetherRift-PrivateAssets`):

- 1 meshe + szkielet: `RFA_Model.fbx` (5,8 MB; odpowiednik GLB `valkyrie-v2.glb`
  w webie: **59 303 trójkąty**, 5 materiałów, 18 tekstur wbudowanych, 108 kości).
- 19 klipów animacji FBX (≈1,1–1,8 MB każdy, w tym 8 kierunków biegu).
- 18 tekstur TGA: głównie 1024² (BaseColor/Normal/Specular/AO per część:
  Armour, Clothes, Hair, Head, Weapon), dwie 2048² (`Clothes_BaseColor`,
  `Head_Specular`). Surowo ≈4 MB/szt. (nieskompresowane TGA) — łącznie
  katalog Valkyrie to zdecydowana większość 123 MB `Assets/`.
- 5 materiałów `.mat` (Armour/Clothes/Hair/Head/Weapon) na shaderze Standard
  w trybie specular (`_SpecGlossMap` + `_BumpMap` + `_OcclusionMap`); brak mapy
  metallic — konwersja na workflow metallic/roughness (URP) wymagałaby
  przetworzenia map specular na ORM/metallic+roughness.
- `.meta` tekstur mają minimalny, legacy format pakietu (tylko `textureType`) —
  Unity przy imporcie stosuje ustawienia domyślne; brak jawnych override'ów
  per-platforma w tych metadanych. (Pliki `.meta` w kopii istnieją — mają
  atrybut Hidden w systemie plików.)

### 3.3 Grunt

- Unity: `ground-stageA.png` 2048×1024 (2,1 MB), meta: mipmaps ON, sRGB ON,
  maxSize 2048, kompresja jakości 50, anizotropia **1** (słabo przy ukośnej
  kamerze MAPY — rekomendacja: 4–8 na PC), wrap Repeat, brak override'ów platform.
  Rozdzielczość względem mapy: 2048px/3000u ≈ **0,68 px na jednostkę świata**
  — przy kamerze 850u od celu ziemia będzie wyraźnie miękka.
- Bake jest **proceduralny z danych symulacji** (lane'e z `MapGenerator`,
  parytet pilnowany testem `tests/aether-stageA-test.mts`): ciemny slate,
  ziarno, wstęgi lane, pady baz, pierścień pity boss'a. Brak: normal/roughness/
  AO map gruntu w Unity, brak detali tilingowych — gładkość zależy wyłącznie
  od kontrastu bake'a.

### 3.4 Klient web (Three.js) — dla porównania i współdzielenia

`public/` zawiera 16 plików GLB:

| Plik | Trójkąty (zmierzone z GLB) | Rozmiar | Uwagi |
|---|---|---|---|
| `assets/spark/imported/valkyrie-v2.glb` | 59 303 | 15,6 MB | ten sam RFA co FBX w Unity; 18 tekstur w GLB |
| `assets/spark/imported/env-tree.glb` | 424 | 37 KB | bliźniak `env-tree.obj` (0 tekstur) |
| `assets/spark/imported/env-rock.glb` | 240 | 21 KB | bliźniak OBJ |
| `assets/spark/imported/structure-*.glb` (×3) | 140–320 | 13–28 KB | bliźniaki OBJ |
| `assets/spark/imported/unit-*.glb` (×6) | 108–236 | 11–21 KB | bliźniaki OBJ |
| `models/valkyrie.glb` (Quaternius CC0) | 6 424 | 1,53 MB | postać web — **nieobecna w Unity** (tam kapsuła) |
| `models/melee.glb` | 7 276 | 1,60 MB | minion web (animowany); Unity używa OBJ-prymitywu stylizowanego |
| `models/ranged.glb` | 6 050 | 0,66 MB | jw. |
| `models/boss.glb` | 2 116 | 0,69 MB | boss web; Unity używa `unit-boss.obj` |

Web dodatkowo generuje środowisko w kodzie (`Arena.tsx`, `Materials.ts`):

- **Teren z wysokością:** `PlaneGeometry(W,H,96,64)` + funkcja `terrainHeight`
  (sinusoidalna relief ±3,2u, clamp, falloff przy krawędziach) — wyłącznie
  wizualna; symulacja pozostaje 2D. `computeVertexNormals`.
- **Grunt PBR proceduralny (canvas):** albedo 2048×1366 (NPOT — OK w WebGL2)
  + normal z wysokości (Sobel) + roughness, malowane w koordynatach świata
  (lane'y, pady, pity, campmarki), anizotropia 8.
- **Dressing instancjonowany (poza encjami sieciowymi):** do 112 drzew
  (pnie+2 warstwy koron, InstancedMesh ×3), do 150 skał (dodecahedron
  z jitterem), trawa-instancje do 700 kępek (cap ×tier: 0/300/700/1100 —
  przy czym alokacja `GRASS_MAX=700` ogranicza ULTRA do 700), strumienie wody,
  point-lighty dekoracyjne, `Sky` + `Stars`, mgła `#0f172a` 1000→3000,
  `RoomEnvironment` PMREM (envMapIntensity 0.35), post-processing
  Bloom+Noise na HIGH/ULTRA, mniej światła kierunkowe z mapą cieni
  1024/2048 obejmujące kamerą ±1500u.
- **Materiały proceduralne** (`Materials.ts`): canvas-bake'owane zestawy
  stone/metal/cloth/wood/bark/skin/grass-blade + współdzielone singletony
  materiałów i geometrii (vertex-colors + detail noise). Jakościowo web jest
  dziś **bogatszy wizualnie od Unity slice'a** — ważna asymetria przy planowaniu.

### 3.5 Katalogi puste / porządek

- `licensed/` zawiera wyłącznie README (inbox na niezweryfikowane assety).
- `public/assets/spark/{animations,armor,characters,environments,materials,
  textures,weapons}/` — tylko `.gitkeep` (szkielet katalogów pipeline'u Spark).
- `tools/spark/out/` — wygenerowane OBJ/GLB/PNG (2,8 MB), ignorowane; źródłem
  prawdy jest generator, nie artefakty.
- `unity/SparkExporter/Editor/SparkExport.cs` — eksporter FBX→GLB po stronie
  Unity (Asset Workshop), używany do `valkyrie-v2.glb`.

---

## 4. Ocena jakości: teren, roślinność, oświetlenie, otoczenie

### Teren
- Unity: płaski quad, zero reliefu, zero splat/detail. Jedyny detal to bake
  2048×1024 na całą mapę (≈0,68 px/u). Płaskość jest zamierzona („Real art
  comes with the art pass" — komentarz w `SliceArena.cs`), ale dziś wygląda
  jak debug-ground z nadrukowanymi lane'ami.
- Web pokazuje kierunek: relief ±3,2u + normal/rough z bake'a łapie światło
  i przełamuje płaszczyznę. Teren Unity jest względem weba **o generację niżej**.

### Roślinność
- Unity: wyłącznie 40 encji TERRAIN z serwera (1 wariant drzewa 424 tri,
  1 skały 240 tri), spawn `Instantiate` per encja, brak trawy/krzaków/kwiatów,
  brak wariantów i rotacji/skalowania losowego po stronie klienta.
- Web: dressing instancjonowany jest znacznie bogatszy (patrz §3.4), ale
  **rozjeżdża się ze światem Unity** (inne drzewa/skały, inna trawa/piętno wody)
  — to samo pole bitwy wygląda inaczej na dwóch klientach.

### Oświetlenie i atmosfera
- Unity: 1× directional (ciepłe, soft shadows) + Trilight ambient + mgła
  liniowa ustawiane w kodzie; brak skyboxa, brak sond refleksji (Standard
  z `_EnvironmentReflections` bez żadnego źródła poza ambientem), brak
  lightmap, brak świateł punktowych (kryształy świecą tylko emisją materiału).
  Cienie: `shadowDistance` per quality level to 15–150u przy mapie 3000u —
  na Ultra cień jest tylko w promieniu ~150u od kamery; reszta mapy bez cieni.
  Do tego kamera patrzy ukośnie z ~850u — efektywny obszar ostrego cienia
  jest mały względem drzewa (84u wysokości) i struktur.
- Web: hemisphere+ambient+2 directional+pointy, PMREM RoomEnvironment,
  Sky+Stars, fog, bloom — bliżej „docelowej” atmosfery, ale niespójnej z Unity.

### Ogólna ocena wizualna (stan faktyczny)
Unity slice jest **czytelnym, funkcjonalnym programmer-art** (plane + kolorowe
prymitywy + low-poly OBJ z płaskimi kolorami + jedna prawdziwa postać), web —
**proceduralnie dopracowanym stylizowanym low-poly z PBR-canvas i dressingiem**.
Żaden z klientów nie ma dziś: realistycznego terenu, teksturowanych meshy
środowiska (OBJ bez UV), roślinności Unity, ani spójnego między klientami HDR.
To jest dokładnie punkt wejścia dla D27 — infrastruktura generatorów
(`dressing-gen`, `ground-bake`) jest mocną stroną projektu i powinna zostać
rozbudowana, a nie wymieniana.

---

## 5. Największe problemy (priorytetyzacja)

**P0 — blokują realistyczny teren/tekstury:**
1. **OBJ-e środowiska nie mają UV** (`vt = 0` we wszystkich 11 mesach).
   Bez UV nie da się nałożyć żadnej tekstury PBR. Naprawialne tylko w
   generatorze (planar/box-UV per część) — patrz §6.2.
2. **Brak heightfield/terrain assetu w Unity** oraz brak funkcji wysokości
   po stronie Unity (wszystkie spawny `y=0`). Web ma `terrainHeight` tylko
   wizualnie; symulacja 2D — relief musi pozostać visual-only (§6.1).
3. **Rozjazd parytetu web↔Unity**: wysokość terenu, trawa, dressing dżungli,
   woda, niebo, post-processing istnieją tylko w webie. Każdy „realistyczny”
   krok w jednym kliencie pogłębi rozjazd, jeśli nie uzgodni się wspólnych
   assetów/danych (§7).

**P1 — jakość i utrzymanie:**
4. Rozdzielczość bake'a gruntu (0,68 px/u) i anizotropia 1 w mecie —
   ziemia miękka i myląca z bliska przy kamerze 850u.
5. Tekstury Valkyrie: nieskompresowane TGA/legacy metas (domyślne ustawienia
   importu, workflow specular) — VRAM i wygląd po migracji, oraz brak
   override'ów per-platforma (Android/iOS/WebGL ten sam maxSize 2048).
6. Pipeline decyzyjny Built-in vs URP nierozstrzygnięty pod nowe assety
   (istniejący audyt `BUILTIN_TO_URP_AUDIT.md`); tekstury/tonemapping pod
   Built-in Standard trzeba będzie przepisać przy ewentualnej migracji.
7. Niespójne parametry atmosfery: mgła Unity 650→2800 vs web 1000→3000,
   inne kolory ambientu/nieba, kamera-cienie z `shadowDistance` zaniżone
   o rząd wielkości względem skali świata.
8. Losowość generowania TERRAINu na serwerze (`Math.random`) — układ
   dekoracji nie jest odtwarzalny/seedowany, utrudnia bake'owanie statycznego
   dressingu współdzielonego między klientami (encyklopedycznie odwrotnie niż
   bake gruntu, który jest deterministyczny i testowany).

**P2 — porządek i drobiazgi:**
9. Artefakty `InitTestScene*` ×2 i `_Recovery/0.unity`; `HeroPresentation`
   poza buildem (świadomie — showcase).
10. Katalogi `.gitkeep` w `public/assets/spark/*`; katalog `licensed/` pusty
    poza README.
11. Kamera near 0.3 / far 5000 przy skali 3000u — precyzja głębi.
12. Kryształy z rotowanych sześcianów + emisja bez świateł punktowych —
    budżet świateł nie jest dziś testowany.

---

## 6. Propozycje docelowe (bez implementacji)

### 6.1 Realistyczny teren

Założenie twarde: **symulacja i kolizje pozostają 2D po stronie serwera**
(`engine.ts` jawnie pomija TERRAIN w kolizjach/celowaniu). Teren 3D jest
wyłącznie wizualny, o małej amplitudzie (±3–6u), spłaszczony pod lane'ami,
bazami, pitami i stopami struktur.

Rekomendowany wariant (zgodny z istniejącą filozofią generatorów):

- Rozbudować `tools/spark/ground-bake.mjs` do generatora **v2**, który z danych
  symulacji (lane'y, pady, pit, strefy dżungli) emituje współdzielone artefakty:
  1. **Heightmapę** (EPNG16/EXR, np. 512×341 lub 256×170 siatka próbek):
     relief inspirowany webowym `terrainHeight`, z maskami spłaszczania
     (lane ±62–78u jak dziś, pady r170, pit, obwód mapy z falloffem);
  2. **Maskę splat** (4 kanały: trawa/ziemia, kamień ścieżki, skała/klif,
     ciemny slate baz) — używana i w Unity, i w webie;
  3. **Makro-bake albedo** podniesionej rozdzielczości: 4096×2048 (PC) /
     2048×1024 (mobile), z zachowaniem parytetu testowego lane'ów.
- W Unity: **generowany siatkowy Mesh** (np. 192×128 segmentów ≈ 24,5k trójkątów,
  UV = world/3000) dzielony na 4–6 chunków (culling + ewentualny streaming),
  zamiast `UnityEngine.Terrain` — powody: (a) deterministyczna parzystość
  z geometrią generowaną w webie, (b) brak niespodzianek gameplayowych
  (TerrainCollider), (c) ten sam generator zasila oba klienty. Alternatywa
  (TerrainData) zostaje opcją, jeśli wybrany zostanie URP i editor-painting
  okaże się potrzebne artystom — koszt: osobna ścieżka danych dla weba.
- Krawędź mapy: pierścień klifowy/szczelinowy + ciemna płaszczyzna podspodnia
  (web już ją ma), rzeka jako pas obniżony w `splat` + osobny materiał wody
  (web ma `WaterFeature`; w Unity dziś brak — dodać prosty animowany plane
  z normal scroll w etapie atmosfery).
- Skala świata (3000×2000u) zostaje — przeskalowanie do 1u=1m byłoby osobnym,
  dużym refaktorem wszystkich spawnów/kamery; zamiast tego: jawnie udokumentować
  skalę i dostroić do niej fog/cień/kamerę (near ≈ 20–50, far ≈ 4000–5000).

### 6.2 Tekstury PBR

- **Najpierw UV w generatorze**: `dressing-gen` v2 dopisuje planar/box UV
  per część (proste, deterministyczne; top-down kamera wybacza). Bez tego
  żaden krok teksturowy nie ruszy.
- **Zestawy tilingowe per typ materiału** (nazwy slotów już istnieją w MTL:
  `stone`, `darkmetal`, `trim`, `crystal`, `bark`, `leaf*`, `moss`, `hide`…):
  PC 2048² / mobile 1024², mapy: BaseColor (sRGB), Normal (tangent, linear),
  ORM (AO+roughness+metalness upakowane — jeden fetch), opcjonalnie Height
  tylko pod bake. Współdzielone zestawy: 1× stone (towers/rocks/nexus),
  1× bark+leaf (drzewa), 1× darkmetal/trim (struktury), 1× hide/bone (bestie).
- **Grunt**: tiling detail (ziemia/trawa, kamień lane, slate) mnożony przez
  splat z §6.1. W Built-in Standard dostępne jest DetailMap; w URP wymaga to
  albo przebudowy na własny Lit-shader z 4 warstwami, albo trzymania makro-
  bake'a jako albedo i nakładanie detailu przez secondary mapy. Decyzja
  zależy od §11 pkt 1 (pipeline).
- **Postać**: konwersja specular→metallic/roughness map Valkyrii offline
  (jeden raz, do prywatnego katalogu instalowanego ze skryptem), z zachowaniem
  plików źródłowych. Nowe meta z override'ami: Standalone BC7 max 2048,
  Android ASTC 6×6 max 1024–2048, WebGL BC/etc. + `androidETC2Fallback`.
- **Import hygiene**: anizotropia gruntu 4–8, mipmaps zawsze ON dla terrain/
  env, `isReadable: 0` poza potrzebami edytora, streaming mipmaps dla
  największych zestawów (dziś `streamingMipmapsActive: 0` we wszystkich
  poziomach jakości).

### 6.3 Roślinność

- Dwie rozdzielne warstwy (jak w webie, ale współdzielone danymi):
  1. **Encje sieciowe TERRAIN** (40 pozycji z serwera) — pojedyncze drzewa/
     skały, gameplay-visible, ewentualne LOD;
  2. **Statyczny dressing** — pozycje generowane seedowanie w generatorze
     (JSON scatter współdzielony Unity↔web), instancjonowane po stronie
     klienta. Dzięki temu oba klienty widzą ten sam las.
- W Unity: `Graphics.DrawMeshInstanced`/`InstancedMesh` dla: trawy (cross-quady
  z alphaTest, tekstura analogiczna do webowej `grassBladeTex`), krzaków
  (karty alpha), pni i koron (2–3 warianty drzewa × LOD). Limity per tier
  przenieść z webowych profili (`grass: 0/300/700/1100`, drzewa ×tier) —
  w Unity dziś nie ma żadnego odpowiednika.
- Warianty: generator produkuje 2–3 sylwetki drzewa i skały (seed jitter
  wierzchołków jak webowy `displaced`), kołysanie koron tylko na HIGH/ULTRA
  (vertex shader / `MaterialPropertyBlock` — dziśzerowe użycie MPB).
- Kolizje: brak (zgodnie z sim) — roślinność wyłącznie wizualna, bez
  NavMesh/occlusion; zasięg widoczny ograniczony jest kamerą MOBA.

### 6.4 Oświetlenie i atmosfera

- Docelowo (niezależnie od wyboru pipeline'u): **jedno światło kierunkowe**
  z cieniem kaskadowym liczonym dla stożka kamery (≈850–1300u szerokości
  widoku), nie dla całej mapy — mapę cieni 2048 (PC) / 1024 (mobile) ustawić
  wg `shadowDistance` ≈ 1500–2000u. Dziś wartości 15–150u to artefakt
  domyślnych poziomów jakości — poprawka jest tania i niezależna od reszty.
- Niebo: gradientowy skybox (Built-in) lub panorama 360° generowana
  z palety projektu; odbicia środowiska z jednego ReflectionProbe w centrum
  mapy (dziś brak) + ambient z nieba. Ujednolić parametry mgły między
  klientami (kolor + start/koniec) — dziś Unity 650→2800 vs web 1000→3000.
- Światła akcentowe: kryształy/pit bez cieni, tylko na HIGH+ (limit ≤4
  point-lightów dekoracyjnych), emisja materiału robi resztę.
- Opcjonalnie później: baked lightmapy statycznego dressingu + LightProbeGroup
  dla ruchomych jednostek; na tym etapie niepotrzebne (scena w większości
  dynamiczna, kamera wysoko).
- Post (jeśli URP): ACES tonemapping + Bloom na HIGH/ULTRA jako parytet
  webowego EffectComposer (Bloom+Noise); Built-in nie ma wbudowanego post —
  to argument za decyzją URP przed teksturami, nie po.

---

## 7. Współdzielenie assetów z klientem Three.js

| Obszar | Stan dziś | Rekomendacja |
|---|---|---|
| Meshe env/jednostek low-poly | **Współdzielone**: `dressing-gen.mjs` → OBJ+MTL (Unity) i GLB (web), te same nazwy materiałów, ta sama skala 1:1 | Rozbudować generator (UV, warianty, LOD, height/splat/scatter) jako jedyne źródło prawdy |
| Grunt | Rozjeżdżone: Unity = baked PNG 2048×1024 (POT); web = canvas runtime 2048×1366 + normal/rough z wysokości | Jeden bake v2 (albedo+normal+roughness+splat+height) konsumowany przez oba klienty |
| Postać Valkyrie | Współdzielona: FBX (Unity) ↔ `valkyrie-v2.glb` przez `SparkExport` (18 tekstur, 59k tri) | Zachować kontrakt; migracja specular→metallic po obu stronach naraz |
| Quaternius GLB (valkyrie/melee/ranged/boss) | Tylko web; Unity: kapsuły/prymitywy dla nie-lokalnych postaci | Albo GLB→Unity import (FBX niepotrzebny: Unity 6 importuje glTF przez pakiet — dziś brak w manifest!), albo świadoma decyzja „tylko Valkyrie jest prawdziwa" |
| Materiały proceduralne canvas (web) | Tylko web (`Materials.ts`) | Eksportować PNG-i (stone/metal/cloth/bark/grass) jako współdzielone tekstury — taniej niż odtwarzanie w Unity |
| Dressing instancjonowany (web) | Pozycje liczone w `Arena.tsx` (seed RNG) | Eksport JSON scatter z generatora; Unity instancjuje te same pozycje |
| Licencje | Valkyrie: Asset Store EULA, gitignore + installer. Quaternius: CC0 (część metadanych CC-BY). Generowane: project-original | Bez zmian; nowe tekstury PBR = własne/proceduralne ⇒ bezpieczne dla obu klientów |

Pominięty, wart odnotowania fakt: w Unity **nie ma pakietu importerów glTF**,
więc dzisiejsze GLB-e (w tym Quaterniusa) nie mogą wejść do projektu Unity
bez dodania `com.unity.cloud.gltfast` (osobna decyzja pakietowa).

---

## 8. Wydajność i optymalizacja

### Budżety obowiązujące (z `docs/PERFORMANCE_BUDGET.md`)
Draw calls ≤400 (Unity) / ≤300 (web), trójkąty ≤800k/≤500k, tekstury ≤768/512 MB,
1 mapa cieni 2048, ≤12 mixerów animacji. Stan dzisiejszy mieści się w budżetach
z dużym zapasem (env: 2,6k tri; grunt: 2 tri) — zapas jest efektem braku
jakiejkolwiek grafiki środowiskowej, a nie optymalizacji.

### Obserwacje wydajnościowe (statyczne)
- **Brak LOD/Instancingu/Poolingu w Unity**: `EntityViews` robi
  `Instantiate`/`Destroy` per encja i `Resources.Load` przy każdym spawnie;
  `StructureArt`/`MinionArt`/`MonsterArt` klonują materiały przez `.materials`
  (alokacja per spawn). Przy falach minionów to zbędne alokacje GC.
  Rekomendowane: pooling widoków + `MaterialPropertyBlock` na tint drużyny
  zamiast klonowania materiałów.
- **Środowisko jest tanie, bo go nie ma**: dodanie heightfielda (≈25k tri),
  dressingu instancjonowanego (≤10 draw calls) i trawy (1 draw) nie zagrozi
  budżetom; zagrożeniem jest raczej **nadmiar draw calli per-encja**
  (40 TERRAIN + fale minionów + pociski jako osobne renderery).
- **Cienie**: pełnomapowa mapa cieni w webie (±1500u na 2048px ≈ 1,5px/u)
  jest miękka; Unity z `shadowDistance` 150u nie cieni prawie nic.
  Docelowo: stożek kamery + kaskady (URP) albo jeden orthograficzny frustum
  podążający za celem kamery (Built-in).
- **Pamięć tekstur**: surowe TGA Valkyrii ≈100 MB przed kompresją importu;
  po skompresowaniu BC7 1024² ≈0,7 MB/szt. — mieści się, ale brak override'ów
  per-platforma oznacza tę samą rozdzielczość na mobile.
- **Tiery jakości istnieją po obu stronach** (Unity `QualityProfile` ↔ web
  `qualityProfiles.ts`, identyczne ID) — mechanizm jest dobry; brakuje tylko
  podpięcia pod nie środowiska: liczby dressingu, trawy, cieni, rozdzielczości
  (web: DPR cap 1–2.5, cienie 0/1024/2048; Unity: poziomy jakości).

### Proponowane limity środowiskowe dla D27 (do akceptacji)
| Zasób | PC (HIGH/ULTRA) | Mobile (LOW/MEDIUM) |
|---|---|---|
| Teren | 1 mesh ~25k tri, 6 chunków | ten sam mesh, tekstury 1024 |
| Dressing drzew/skał (statyczny) | ≤250 instancji, ≤6 draw calls, LOD1 od ~600u | ≤100 instancji, bez LOD1 koron |
| Trawa | 700–1100 kępek, 1 draw, fade odległości | 0–300 |
| Tekstury env (VRAM) | ≤256 MB | ≤96 MB (ASTC, streaming mipmaps) |
| Cienie | 2048, stożek kamery | 1024 lub OFF (LOW: OFF — jak dziś) |
| Światła punktowe dekoracyjne | ≤4 bez cieni | 0 |

Mobilne uwagi: dzisiejszy `docs/PERFORMANCE_BUDGET.md` deklaruje „mobile
browsers out of scope" dla weba, a tiery Unity mają wykrywanie GPU mobilnych
(`DeviceCapabilities.MobilePatterns`) — limity powyżej należy traktować jako
startowe, do zweryfikowania na prawdziwym sprzęcie (bramki profilowania
z PERFORMANCE_BUDGET §5: brak capture = etap niezamknięty).

---

## 9. Plan implementacji w kolejnych etapach (propozycja, bez startu)

Każdy etap = osobna zgoda, własny raport, testy parytetu; żaden nie rusza
mechanik/multiplayera.

1. **D27.1 — Decyzje i higiena (bez nowych assetów).**
   Decyzja Built-in vs URP (na bazie `BUILTIN_TO_URP_AUDIT.md`); decyzja
   o glTF w Unity; poprawka `shadowDistance`/near-far kamery do skali mapy;
   sprzątnięcie `InitTestScene*`/`_Recovery` (osobna zgoda);
   ujednolicenie parametrów mgły między klientami.
   *Akceptacja:* decyzje zapisane, scena Slice bez zmian wizualnych poza cieniami.
2. **D27.2 — Generator v2: UV + height/splat/scatter.**
   `dressing-gen` dopisuje planar/box UV do wszystkich meshy, ground-bake v2
   emituje heightmapę, splat i scatter JSON (seedowane pozycje dressingu);
   walidator `tools/spark/validate.mjs` rozszerzony o asercje UV/artefaktów.
   *Akceptacja:* obecny wygląd bez regresji (testy Stage-A/B w zieleni),
   nowe artefakty w `tools/spark/out/` odtwarzalne poleceniem.
3. **D27.3 — Teren w Unity (slice).**
   Siatkowy mesh terenu z heightmapy (chunkowany), materiały splat
   (ziemia/kamień lane/slate/trawa) wg decyzji z D27.1, makro-bake 4096².
   *Akceptacja:* screenshot Slice z identyczną kamerą przed/po; lane'y/pady
   wyrównane z bake'em i pozycjami serwera; <10 draw calli terenu.
4. **D27.4 — Roślinność i dressing.**
   Instancjonowana trawa + statyczny las/skały z scatter JSON (oba klienty
   z tych samych pozycji), 2–3 warianty drzewa/skały z generatora, limity per tier.
   *Akceptacja:* parytet pozycji dressing↔web (ten sam seed), instancing ≤6 draw calls.
5. **D27.5 — Tekstury PBR meshy.**
   Zestawy stone/bark/metal/hide (PC+mobile warianty metas), konwersja
   Valkyrii specular→metallic/roughness, override'y per-platforma.
   *Akceptacja:* brak płaskich `Kd`-only materiałów env; VRAM env ≤ budżet §8.
6. **D27.6 — Oświetlenie, niebo, post.**
   Skybox/panorama, reflection probe, stożek cieni kamery, punktowe akcenty,
   tonemapping/bloom wg pipeline'u z D27.1; parametry mgły identyczne w obu klientach.
   *Akceptacja:* capture Unity Profiler + web performance na docelowym sprzęcie.
7. **D27.7 — Optymalizacja i parytet weba.**
   Pooling widoków + MPB zamiast klonów materiałów, LOD dressingu, web konsumuje
   te same bake'y/scatter zamiast canvas-runtime gruntu (albo świadomy dualizm).
   *Akceptacja:* budżety z §8 potwierdzone profilerem; testy kontraktów bez zmian.

---

## 10. Ograniczenia audytu

- Oceny wizualne oparto o pliki (geometria, materiały, parametry), nie o oglądanie
  uruchomionej sceny — przed D27.3 warto zrobić bazowe screenshoty Slice
  z ustalonej kamery jako punkt odniesienia.
- Liczby trójkątów FBX nie były liczone z binariów; dla Valkyrii użyto zweryfikowanej
  liczby z bliźniaczego GLB-a (59 303).
- Nie wykonano pomiarów FPS/VRAM; §8 opiera się o budżety projektu i analizę kodu.
- Nie oceniano scen poza buildem (`HeroPresentation`) ani klienta web pod kątem
  błędów runtime.

---

## 11. Rekomendowana kolejność prac

1. **Decyzja pipeline'u (Built-in vs URP)** + glTF w Unity — najtańsza teraz,
   najdroższa później; wszystkie tekstury/materiały/tonemapping od tego zależą.
2. **Szybkie korekty skali** (`shadowDistance`, near/far kamery, mgła) —
   niezależne od reszty, natychmiast poprawiają czytelność cieni.
3. **Generator v2 (UV → height/splat/scatter)** — odblokowuje tekstury PBR;
   jedyny punkt, w którym UV i dane terenu powstają raz dla obu klientów.
4. **Teren Unity** (siatka + splat + nowy makro-bake) — największy skok wizualny.
5. **Roślinność/dressing instancjonowany** z danych współdzielonych z webem.
6. **Zestawy PBR meshy** (+ konwersja Valkyrii) — dopiero na mesach z UV.
7. **Oświetlenie/niebo/post** i ujednolicenie atmosfery między klientami.
8. **Optymalizacja**: pooling/MPB, LOD, limity mobilne, bramki profilowania.

*Koniec audytu D27. Implementacji nie rozpoczęto.*
