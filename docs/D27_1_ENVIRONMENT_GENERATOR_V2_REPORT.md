# D27.1 — Environment Generator V2 — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch`
> **Status końcowy: PASS** (warunki §12 zadania spełnione w zakresie generatora — tabela §9).
> **Zakazane działania:** nie wykonano migracji URP, nie przywrócono Drei, nie zmieniono
> backendu/multiplayera/kontraktów/mechanik, nie wykonano commit/push, nie użyto
> `git reset/clean/stash`. D27.2 nie rozpoczęto.
> Wszystkie decyzje projektowe podjęto jako najmniejsze kompatybilne rozszerzenia
> istniejącego generatora (opcje domyślnie wyłączone), bez wymiany architektury.

---

## 1. Analiza stanu początkowego

| Element | Stan przed D27.1 |
|---|---|
| `tools/spark/dressing-gen.mjs` | 11 modeli low-poly z builderów (`buildTree`, `buildRock`, miniony, struktury, bestie, boss). Eksport OBJ+MTL (Unity) i GLB 2.0 (web) z tych samych danych. Geometria: triangle-soup (`flattenPart`), flat-shading, `emitObj` pisał `v`/`vn`/`f v//vn`, `emitGlb` POSITION+NORMAL+indeksy. **Brak UV wszędzie.** Wyłącznie seedowany RNG (`mulberry32`), bajt-deterministyczne wyjście. |
| `tools/spark/ground-bake.mjs` | Proceduralny bake gruntu 2048×1024 z lane'ów symulacji (`LANES` = kopia `MapGenerator.generateLanes()`, parytet pilnowany testem `aether-stageA-test.mts`). Własny encoder PNG (RGB, filter 0). |
| `tools/spark/validate.mjs` | Walidator per-plik (GLB/GLTF/FBX/PNG/JPG) dla pipeline'u Spark importu postaci: statusy `validated/partial/invalid/unverified`, manifest w `public/assets/spark/manifest/`. Brak trybu dla plików OBJ i brak kontroli UV/środowiska. |
| Modele OBJ (`Assets/Resources/Env/`) | 11 meshy, łącznie 2 572 trójkąty, **0 linii `vt`**, materiały tylko płaski `Kd`+`Ns` z MTL. Import Unity: `materialImportMode: 2` (z MTL), `generateMeshLods: 0`. |
| Import Unity | `Resources.Load<GameObject>("Env/...")` w `TerrainArt`/`MinionArt`/`StructureArt`/`MonsterArt`; tint per drużyna po nazwach materiałów (`trim`, `crystal`, `glow`). Built-in RP, shader Standard. |
| Import Three.js | `useGLTF` na plikach z `public/assets/spark/imported/*.glb` (te same meshe co OBJ) oraz `public/models/*.glb` (Quaternius). Brak pakietu glTF w Unity (osobna decyzja — poza D27.1). |
| Testy | `tests/aether-stageA/B/B2/B3-test.mts` pilnują determinizmu generatora, budżetów trójkątów, poprawności OBJ (parser toleruje tokeny `f` po pierwszym członie) i parytetu lane'ów. Runner `tests/run.mjs` odkrywa automatycznie wszystkie `*.mts`. |

Wniosek: jedynym brakującym fundamentem były UV + dane środowiska
(height/splat/scatter) w formacie konsumowalnym przez obu klientów.
Architektura „jeden generator → OBJ dla Unity, GLB dla weba" była zdrowa
i została zachowana bez zmian kontraktów.

---

## 2. Zmienione pliki

| Plik | Zmiana |
|---|---|
| `tools/spark/dressing-gen.mjs` | Dodano `assignUvs(flat)` (UV per trójkąt, §3); `emitObj(model, mtl, {uv})` i `emitGlb(model, name, {uv})` — **opcje wyłączone domyślnie**, klasyczne wyjście bajtowo bez zmian (potwierdzone: GLB-identyczne z kopiami sprzed zmiany); wydzielono rejestr `buildAllModels()` (11 modeli) współdzielony przez CLI i generator v2. |
| `tools/spark/environment-gen.mjs` | **Nowy.** Generator v2: modele z UV, heightmapa, splat (5 warstw), scatter, manifest `aether-environment/1` z hashami SHA-256. Zero nowych zależności (tylko moduły `node:*`). |
| `tools/spark/validate.mjs` | Dodano tryb `node tools/spark/validate.mjs --environment-dir=<dir>` → `{status: PASS\|FAIL\|WARNING, checks[]}` (104 kontrole na bundle'u v2) oraz eksportowane `analyzeObj()` i `decodePng8()`. Legacy tryb per-plik bez zmian zachowania i kodów wyjścia. |
| `tests/aether-envgen-test.mts` | **Nowa suite** (automatycznie w `npm test`): UV wszystkich 11 modeli, kompatybilność klasycznego wyjścia, heightfield/splat/scatter, pełna walidacja świeżego bundle'a w katalogu tymczasowym. |
| `Assets/Resources/Env/*.obj` (11 plików) | Promocja wygenerowanych v2: dodane linie `vt` i indeksy UV w `f`. Geometria, normalne, materiały, nazwy części bez zmian. Pliki `.mtl` **nietknięte**. Kopia zapasowa oryginałów: katalog tymczasowy `d27-backup-assets` poza repo + śledzone diffy git (odwracalne). |
| `public/assets/spark/imported/*.glb` (11 plików) | Promocja GLB v2 z `TEXCOORD_0` (V odwrócone względem OBJ). Rozmiary +~35% (np. env-tree 36 KB → 47,6 KB), trywialne wobec budżetów. |
| `docs/D27_1_Screenshots/` | 5 podglądów danych przed/po (§8). |
| `docs/D27_1_ENVIRONMENT_GENERATOR_V2_REPORT.md` | Ten raport. |

Artefakty generowane (ignorowane przez git, odtwarzalne poleceniem):
`tools/spark/out/environment-v2/` (37 plików: 11×OBJ/MTL/GLB, heightmap, splat×2,
scatter, manifest). Uruchomianie klasycznego generatora odświeżyło `tools/spark/out/`
(ignorowane) — bez wpływu na repo.

**Świadomie niezmienione:** backend, kontrakty sieciowe, mechaniki, sceny Unity,
`ProjectSettings`, pipeline renderowania (Built-in), istniejące materiały/tekstury
i wszystkie niezwiązane pliki. Dane height/splat/scatter nie są jeszcze
konsumowane przez sceny klientów — to zakres D27.2+.

---

## 3. Architektura generatora v2

```
tools/spark/
  dressing-gen.mjs      (v1, zachowany)  buildAllModels() -> 11 modeli (źródło prawdy geometrii)
      emitObj/emitGlb({uv})              klasyczne wyjście bez UV (domyślnie) | v2 z UV
  ground-bake.mjs       (v1, zachowany)  LANES/MAP_W/MAP_H (źródło prawdy lane'ów z symulacji)
  environment-gen.mjs   (v2, nowy)       importuje oba powyższe; emituje bundle:
      models/*.obj|mtl|glb               11 modeli z UV
      heightmap.png  splat.png  splat-moss.png   siatka 768x512
      scatter.json                       deterministyczne rozmieszczenie
      environment.manifest.json          format aether-environment/1 + sha256 każdego pliku
  validate.mjs          walidator per-plik (legacy) + --environment-dir (bundle)
tests/aether-envgen-test.mts             regresja v2 wpięta w npm test
```

Uruchomienie: `node tools/spark/environment-gen.mjs [--out=out/environment-v2]`
(ścieżka względna względem `tools/spark/`, jak w istniejących generatorach).
Czas generacji ≈ 2–5 s. Brak timestampów w wyjściach → ta sama seed = bajt-identyczne pliki.

---

## 4. Generowanie UV

Metoda (`assignUvs` w `dressing-gen.mjs`): **per-trójkąt rzutowanie dominant-plane
(box projection) znormalizowane do granic części mesha**.

- Dla każdego trójkąta wybierana jest płaszczyzna XYZ/XY/XZ/YZ o największej
  składowej normalnej cięcia; współrzędne UV to pozycje rzutowane na tę płaszczyznę,
  przeskalowane liniowo z granic części (bounding box) do zakresu [0,1].
- Deterministyczna (czysta funkcja geometrii), zero losowości.
- Geometria triangle-soup ma osobne wierzchołki per trójkąt, więc szwy UV wypadają
  na istniejących twardych krawędziach — pozycje/normalne/indeksy/objętość mesha
  **niezmienione** (ta sama liczba wierzchołków i trójkątów co wcześniej).
- OBJ: linie `vt` po `vn`, face'y `f v/vt/vn` (indeksy wyrównane: v=vt=vn count).
- GLB: atrybut `TEXCOORD_0` (VEC2/float), V odwrócone (konwencja glTF top-left
  vs OBJ bottom-left).
- Wyniki dla wszystkich 11 modeli: `vt == v`, UV skończone i w [0,1]²,
  **0 zdegenerowanych trójkątów UV** (pole UV > 1e-12 dla każdego trójkąta),
  indeksy w zakresie — potwierdzone niezależnie przez `analyzeObj` walidatora
  oraz test importu Unity (§7).

Ograniczenie (świadome): gęstość teksseli zależy od rozmiaru części mesha
(normalizacja per część), więc zestawy tekstur tilingowych należy dobierać
per rodzinę materiału, nie per skalę świata. Prawdziwy unwrap jest możliwy
później eksperymentalnie na wybranych mesach bez zmiany formatu.

---

## 5. Heightmapa i teren

`sampleHeight(x,z)` w `environment-gen.mjs` — analityczne, deterministyczne pole:

- Baza reliefu = port formuły webowego `terrainHeight` (`Arena.tsx`: sinusoidy
  ridge+basin, falloff przy krawędziach, clamp) — oba klienty mogą używać
  tego samego reliefu; walidator wysokości scatter oparty jest o tę samą siatkę.
- Dodatek dżunglowy: niskoczęstotliwościowy FBM (wartościowy szum wprost z seeda)
  maskowany odległością od lane'ów (start rampy 170u, pełny od 420u),
  amplituda ±1,2u.
- **Strefy płaskie (gameplay nietknięty):** mnożnik wygładzający
  `smoothstep` — lane'y (zerowa wysokość <70u od osi, pełny relief od 175u),
  pady baz (od 185→290u), boss pit (od 170→265u od środka). W punktach
  kontrolnych (1500,1000), (200,1000), (900,1000) wysokość = **dokładnie 0**
  (test w suite).
- Koryto rzeki: obniżenie do −1,15u w pasie przy `riverCenterX(z)`
  (ta sama krzywa co webowy strumień), płynne przejście 30→90u.
- Zakres końcowy clamp [−4, +4]u; zmierzono na siatce: **min −3,018, max +2,656,
  średnia −0,06**. Maks. skok między sąsiednimi próbkami siatki (768×512,
  próbka co ≈3,9u) walidowany jako kontrola nachyleń (§7, próg ostrzegawczy).
- Wyjście: `heightmap.png` 768×512, RGB szarościowe, kodowanie liniowe
  `height = min + (v/255)·(max−min)`, `min/max = −4/+4` zapisane w manifeście.
  Orientacja: wiersz 0 PNG = maks. z (konwencja bake'a Unity, v=1 na górze).
- Rozdzielczość siatki: 768×512 ≈ próbka co 3,9u — świadomy kompromis
  (gładkie przejścia przy amplitudzie ±3u; ostrzejsze krawędzie nie są potrzebne,
  bo strefy gameplay są spłaszczane setkami jednostek).

Wykorzystanie (następny etap): siatka terenu w Unity (Mesh generowany z siatki)
i wThree.js (ten sam plik zamiast runtime'owego `terrainHeight`) — w D27.1
celowo **bez** integracji ze scenami.

---

## 6. Splat mapping, scatter, format wspólny

### 6.1 Splat (5 warstw)

Wagi `[grass, dirt, rock, sand, moss]` liczone per próbka siatki 768×512:

- **grass:** bazowa + FBM; przygaszana przy rzece;
- **dirt:** wstęga lane'ów (opadanie 95→52u od osi) + ringi padów baz;
- **rock:** nachylenie terenu (gradient siatki) + płaty szumu w dżungli
  + pierścień boss pit (promień ≈162u);
- **sand:** koryto i brzegi rzeki (pasmo wg `riverCenterX`);
- **moss:** maska dżungli × FBM × (1 − udział skały) — wilgotne cienie lasu.

Wagi normalizowane do sumy 1 (łącznie z mossem); przejścia płynne przez
funkcje `smoothstep` na odległościach/nachyleniach — brak ostrych granic.
Zapis: `splat.png` RGBA (R=grass, G=dirt, B=rock, A=sand) + `splat-moss.png`
(szar.) jako piąty kanał — celowo, by trzymać standardowy 4-kanałowy format
w obu silnikach. Walidator sprawdza sumę pięciu wag per teksel
(maks. odchylenie zmierzone ≤ 0,03 po zaokrągleniu do 8 bitów).

### 6.2 Proceduralny scatter

`generateScatter(seed=2701)` — wyłącznie seedowane RNG (`mulberry32`), zero
`Math.random`. Kategorie i cele/pomiary:

| Kategoria | Cel | Umieszczono | Mesh | Min. odstęp | Prześwit od lane | Maks. nachylenie |
|---|---|---|---|---|---|---|
| tree | 112 | 112 | `env-tree` | 95u | 135u | 0,50 |
| rock | 70 | 70 | `env-rock` | 70u | 130u | 1,20 |
| bush | 140 | 140 | karta `bush-card`* | 45u | 115u | 0,60 |
| grass | 900 | 900 | karta `grass-tuft-card`* | 12u | 95u | 0,70 |
| flower | 120 | 120 | karta `flower-card`* | 35u | 110u | 0,45 |
| fern | 90 | 90 | karta `fern-card`* | 40u | 115u | 0,55 |
| root | — (z drzew) | 89 | karta `root-card`* | — | — | — (kotwiczone w drzewach) |

Łącznie **1521 elementów**. *Karty (bush/grass/flower/fern/root) są dziś
danymi (pozycja/rotacja/skala), nie meshami — ich geometria to etap D27.4+;
format to przewiduje polem `asset` i kategoriami w manifeście.

Wykluczenia (wszystkie kategorie): margines mapy 130u, lane'y wg
`laneClear` kategorii, pady baz r235u, boss pit r255u, obozy potworów
(pozycje z `MapGenerator.generateMonsterCamps`) r115u, pionowy pas rzeki.
Nachylenie odrzucane wg gradientu `sampleHeight` (próbkowanie ±12u).
Minimalne odstępy egzekwowane siatką przestrzenną per kategorię;
rooty kotwiczone są w zaakceptowanych pozycjach drzew z deterministycznym
offsetem pierścieniowym. Każdy element: `{id, c, x, z, y, r, s, asset}`
(`y` = wysokość terenu, `r` = rotacja Y, `s` = skala).

### 6.3 Format Unity ↔ Three.js (`aether-environment/1`)

`environment.manifest.json` + pliki towarzyszące. Manifest zawiera:
`format`, `formatVersion: 1`, `seed`, `generatedBy`, `world`
(wymiary 3000×2000, jednostki świata, oś up +Y, konwencja orientacji PNG),
`heightmap` (ścieżka, wymiary, kodowanie min/max, statystyki),
`splat` (kanały, ścieżki, lista warstw), `models[]` (ścieżki OBJ/MTL/GLB,
trójkąty/wierzchołki, statystyki UV, nazwy+kolory+roughness materiałów,
podpowiedzi LOD), `scatter` (ścieżka, kategorie, liczba elementów),
`lanes` (kopia danych symulacji do walidacji prześwitów) oraz `files`
— mapa `relPath → {bytes, sha256}` dla każdego wygenerowanego pliku
(sam manifest bez własnego hasza). Zasady:

- jeden generator, jeden seed; Unity i Three.js są niezależnymi konsumentami
  tych samych plików (żadnych drugich generatorów/backendów);
- format danych jest neutralny silnikowo — shadery/blendowanie warstw mogą
  różnić się per klient (specjalnie niespecyfikowane), liczą się tylko
  dane: geometria+UV, heightmapa, splat, scatter, nazewnictwo materiałów;
- wersjonowanie: zmiana łamiąca format = bump `formatVersion`;
  walidator odrzuca bundle o niezgodnej wersji.

Wydajność (założenia zapisane w manifeście, bez kosztownych efektów):
meshe env pozostają ≤424 tri (LOD0); scatter jest danymi instancjonowalnymi
(1 draw call per kategoria-mesh po stronie klienta w D27.4); tekstury
height/splat 768×512 ≈ ≤1,5 MB GPU po kompresji — znikomy udział pamięci;
limity per-tier (PC/mobile) należą do etapów klienckich, tu jedynie dane.

---

## 7. Walidacja i testy (wyniki rzeczywistych uruchomień)

### Walidator bundle'a — `node tools/spark/validate.mjs --environment-dir=tools/spark/out/environment-v2`

**PASS — 104/104 kontroli PASS, 0 FAIL, 0 WARNING** (exit 0). Zakres kontroli:
manifest (format/wersja/wymiary), hasze SHA-256 wszystkich plików,
per model: OBJ (UV obecne i wyrównane z `v`, skończone, w [0,1], brak twarzy
bez UV, indeksy `v/vt/vn` w zakresie, 0 degeneracji UV, geometria skończona),
GLB (każdy prymityw ma `TEXCOORD_0`, zgodności liczebności POSITION/NORMAL/UV,
maks. indeks < liczba wierzchołków, normalne jednostkowe),
heightmapa (wymiary, relief obecny, maks. skok sąsiadów, zgodność statystyk
z manifestem), splat (wymiary, moss, suma 5 wag = 1 per teksel),
scatter (format, granice świata, prześwit od lane'ów per kategoria,
minimalne odstępy, zgodność `y` z heightmapą).

Dodatkowo po promocji do assetów repo: `analyzeObj` na wszystkich 11 plikach
w `Assets/Resources/Env/` — **UV-OK 11/11**; legacy walidator per plik na
11 GLB w `public/assets/spark/imported/` (`--check-only`) — **11/11 PASS**.

### Testy automatyczne

| Test | Wynik |
|---|---|
| Nowa suite `tests/aether-envgen-test.mts` (UV 11 modeli, kompatybilność klasycznego wyjścia bez UV, OBJ/GLB z UV, heightfield: determinizm + zerowa wysokość na lane/padach/picie + ograniczoność, splat sum=1, scatter: determinizm/prześwity/kategorie, świeży bundle w temp → walidacja PASS) | **PASS** (wszystkie kontrole) |
| Pełna regresja `npm test` | **PASS — 32/32 suit** (uruchomiona dwukrotnie: przed i po promocji assetów; w tym istniejące stageA/B/B2/B3 i spark) |
| `npm run lint` (`tsc --noEmit`) | **PASS** (exit 0) |
| `npm run build` (Vite) | **PASS** (exit 0, 35,5 s; jedyne ostrzeżenie to pre-egzystujący rozmiar chunków >500 kB) |
| Deterministyczność generatora | dwa wygenerowania do osobnych katalogów: identyczne SHA-256 manifestu, scatter.json i splat.png |
| Klasyczne wyjście generatora (bez `{uv}`) | GLB bajt-identyczne z kopiami sprzed zmiany (zweryfikowano haszami); OBJ semantycznie identyczne (różnica wyłącznie CRLF w kopiach Assets — pre-egzystująca) |

### Test importu Unity (izolowany, poza repo)

Osobny projekt tymczasowy w Temp (kopie 2 meshy v2 + skrypt edytora liczący
UV po imporcie), Unity `6000.7.0f1` batchmode `-executeMethod`, exit **0**:

- `env-tree.obj`: 1087 wierzchołków po weldowaniu importera, `uvs=1087`, `zeroUv=0`, zakres UV [0,1];
- `env-rock.obj`: 692 wierzchołki, `uvs=692`, `zeroUv=0`, zakres [0,1].

(Projekt tymczasowy usunięto po teście; repo nie było nim dotykane.
Pierwsze dwie próby zakończyły się exit 1 z powodu BOM-a w tymczasowym
`manifest.json` harnessu — poprawiono harness, nie repo.)

---

## 8. Zrzuty przed/po

Katalog `docs/D27_1_Screenshots/` — **podglądy danych generatora**
(wizualizacje plików, nie rendery silnika: integracja ze scenami to D27.2+,
a zmiana scen była poza zakresem):

| Plik | Opis |
|---|---|
| `01-before-ground-bake.png` | Stan obecny: wypiek gruntu sprzed D27.1 (kopia `ground-stageA.png`, płaski quad w Unity). |
| `02-before-height-flat.png` | „Przed": pole wysokości Unity = płaskie zero w całej mapie. |
| `03-after-heightmap.png` | „Po": wygenerowana `heightmap.png` (768×512) — relief dżungli, spłaszczone lane'y/pady/pit, koryto rzeki. |
| `04-after-splat-preview.png` | Kompozyt wag splat: trawa (zieleń), ziemia/dir lane'y (brąz), skała (szarość), piasek (beż, rzeka), mech (ciemna zieleń). |
| `05-after-scatter-overlay.png` | Wszystkie 1521 elementów scatter naniesionych na bake gruntu, kolorami per kategoria (drzewa/skały/trawa/kwiaty/…): brak elementów na lane'ach, padach i w pit. |

---

## 9. Warunki zakończenia (§12) — ocena

| Warunek | Spełnienie | Dowód |
|---|---|---|
| Wszystkie 11 modeli ma poprawne UV | ✅ | `analyzeObj` 11/11 UV-OK w `Assets/Resources/Env/`; GLB `TEXCOORD_0` 11/11; import Unity (2 meshe reprezentatywne) |
| Generator tworzy poprawną heightmapę | ✅ | `heightmap.png` 768×512; statystyki min −3,018 / max +2,656; walidator (relief, nachylenia, statystyki) |
| Splat mapping przechodzi walidację | ✅ | suma 5 wag = 1 per teksel (⊆0,03), wymiary zgodne |
| Scatter deterministyczny | ✅ | dwa przebiegi = identyczne hasze; seed 2701; prześwity/odstępy zwalidowane |
| Format kompatybilny z obydwoma klientami | ✅ | `aether-environment/1`: OBJ+MTL (Unity), GLB (web), neutralne dane height/splat/scatter; modele zpromowane do obu ścieżek importu |
| Testy przechodzą | ✅ | 32/32 suit, lint, build, walidator bundle 104/104, import Unity exit 0 |
| Brak regresji istniejących funkcji | ✅ | klasyczne wyjście generatora bez zmian (GLB bajt-identyczne); pełna regresja zielona przed i po promocji |

**Werdykt: PASS.** Ewentualne zastrzeżenia nieblokujące dla D27.1 zebrano w §10.

---

## 10. Problemy i ograniczenia

1. **UV metodą box-projection per część** — gęstość teksseli zależna od rozmiaru
   części; na mesach o dużych, niejednorodnych częściach tekstury mogą się
   rozciągać. Akceptowalne dla obecnego low-poly dressingu; ewentualny unwrap
   ręczny to osobny etap artystyczny, nie zmiana formatu.
2. **Dane nie są jeszcze konsumowane przez klientów**: height/splat/scatter
   leżą w `tools/spark/out/environment-v2/` (ignorowane przez git — odtwarzalne
   poleceniem). Wpięcie w sceny Unity/Three (mesh terenu, splat shader,
   instancing) to D27.2+ i wymaga osobnej zgody; mesh'e z UV zostały już
   zpromowane do ścieżek importu obu klientów, więc są gotowe na tekstury.
3. **Karty roślinności bez meshy**: bush/grass/flower/fern/root to punkty
   danych; ich geometria (karty alpha) nie istnieje jeszcze w repo.
4. **Scatter vs encje sieciowe**: statyczny scatter celowo nie zastępuje
   40 encji TERRAIN z serwera (losowanych przy starcie meczu) — oba systemy
   współistnieją; docelowo warto rozważyć seedowanie TERRAINu serwera
   (poza zakresem D27.1, backend nietknięty).
5. **Screenshots są wizualizacjami danych**, nie zrzutami z silnika —
   scena Unity/Three świadomie pozostała bez zmian w tym etapie.
6. **Test importu Unity** objął 2 z 11 meshy w izolowanym projekcie
   (ta sama ścieżka importera i formatu dla wszystkich; pozostałe 9 pokryto
   walidatorem OBJ/GLB w Node). Pełny import w projekcie docelowym nastąpi
   przy pierwszej zmianie sceny (D27.2+).
7. Serwer dev pozostał bez zmian; jego watcher Vite zgłosił jednorazowy błąd
   `EBUSY` przy zapisie nowych plików w `docs/` podczas sesji (błędny alarm
   obserwatora plików, bez wpływu na artefakty; proces serwera zakończony).

---

*Koniec raportu D27.1. D27.2 nie rozpoczęto, commita ani pusha nie wykonano.*
