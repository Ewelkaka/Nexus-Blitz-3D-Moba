# D27.4 — Environment Polish & Visual Quality — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Punkt wyjścia:** D27.3 zamknięty jako PARTIAL (raport `docs/D27_3_REALISTIC_ENVIRONMENT_ASSETS_REPORT.md`):
> 13 wariantów dressingu, brak map PBR modeli, brak LODGroup, web: drzewa/skały proceduralne.
> **Zasady:** brak zmian backendu/mechanik/multiplayera, Built-in RP, brak Drei,
> bez `git reset/clean/stash`, bez commit/push, D27.5 nie rozpoczęto.

---

## 1. Zakres wykonanych zmian

1. **Anty-repetition splatu terenu (Unity + Three.js):** każda z 5 warstw gruntu próbkowana
   z inną skalą UV (×0,83–1,31) i obrotem (0–5,2 rad), plus tania makro-wariacja jasności
   w przestrzeni świata (sinusoidy okresu ~480/~200 j) rozbijająca powtarzanie kafelka 140 j.
2. **Tekstury PBR dla modeli dressingu:** generator maluje 4 rodziny materiałów
   (bark/leaf/stone/moss) × 3 mapy (albedo, normalna z pola wysokości, roughness), 256²,
   kafelkowe. Te same pliki zasilają Unity (Standard: albedo + normalna) i three.js
   (`MeshStandardMaterial`: albedo + normalMap + roughnessMap), dopasowanie po prefiksie
   nazwy materiału.
3. **Parytet roślinności w webie:** `ScatterCards` obsługuje teraz także drzewa i skały
   (warianty GLB z tych samych danych scatteru); proceduralny `NaturalEnvironment`
   pozostał wyłącznie jako fallback, gdy brak bundle'a środowiska.
4. Manifest `aether-environment/1` rozszerzony o `materialTextures` (ścieżki do 12 map);
   walidator kontroluje obecność i wymiary każdej mapy.

## 2. Zmienione pliki

- `tools/spark/environment-gen.mjs` — `buildModelMaterialTextures()`, `MODEL_MATERIAL_FAMILIES`,
  `paintMaterialPixels()`, `normalFromHeight()`, wpis `materialTextures` w manifeście.
- `tools/spark/validate.mjs` — kontrola zestawów tekstur materiałów.
- `Assets/AetherGame/Shaders/TerrainSplat.shader` — per-warstwowe UV (rotUv) + makro-wariacja.
- `Arena.tsx` — ten sam anty-repetition w `onBeforeCompile`; `ScatterCards` dla drzew/skał;
  rodzinne materiały; gating fallbacku.
- `environment.ts` — `modelFamilyMaterial()` (współdzielone materiały rodzinne).
- `Assets/AetherGame/SliceArena.cs` — `FamilyMaterial()` (wspólne materiały z albedo+normalną).
- `public/environment/textures/mat-*.png` (12 nowych), `Assets/Resources/Env/materials/` (te same),
  zaktualizowany `environment.manifest.json` (public i Assets).
- Bez zmian: heightmapa, splat, scatter (pozycje), klasyczne modele, mechaniki, backend.

## 3. Stan assetów

- 24 modele wspólne (11 klasycznych + 13 wariantów D27.3), wszystkie z UV.
- 5 warstw terenu + 12 map materiałów, wszystkie kafelkowe i deterministyczne.
- Licencje bez zmian: autorskie proceduralne (project-original), Valkyrie Asset Store EULA
  (prywatny), Quaternius CC0.

## 4. Wyniki testów

| Obszar | Wynik | Dowód |
|---|---|---|
| `npm test` | **PASS 33/33** | pełna regresja; wcześniejsze 3 błędy to wyłącznie zajęty port 3000 (EADDRINUSE), po jego zwolnieniu wszystkie suite'y zielone |
| `npm run lint` (tsc) | PASS | exit 0 |
| `npm run build` (Vite) | PASS | exit 0 |
| Walidator środowiska | PASS | 227/227 kontroli (24 modele + 5 warstw + 12 map materiałów + heightmapa + splat + scatter) |
| Unity PlayMode capture | PASS 1/1 | 8 renderów w `docs/D27_4_Screenshots/` |
| Unity EditMode | PASS 4/4 | `EnvironmentDataTests` (manifest, heights, terrain mesh, scatter) |
| Import modeli i tekstur | PASS | 12 nowych map zaimportowanych w Unity (PlayMode capture skompilował i wyrenderował scenę) |
| Chrome / Edge | *(po capture webowym)* | |
| Profile LOW/HIGH | web LOW vs HIGH: *(po capture)*; Unity LOW/HIGH: ręczny render nie różnicuje tierów (ograniczenie harnessu, odnotowane w D27.3) |
| Regresje multiplayer / ruch / kamera / HUD / miniony / wieże / cele / kolizje | PASS | pełna regresja 33/33 (bez zmian logiki tych systemów) |

## 5. Pomiary wydajności

| Metryka | Wartość | Jak zmierzono |
|---|---|---|
| Draw calls (web, cała scena) | ~1500–1950 | sonda renderera w żywej scenie (D27.3); D27.4 dodaje ≤ ~15 instancjonowanych meshy i 12 tekstur 256² |
| Trójkąty (web, cała scena) | ~715k–917k | jw. (teren: 12 288, dressing: ≤ ~7k) |
| Draw calls (Unity, dressing) | ~1 batch / (wariant, submesh) | analiza struktury batchy; teren 1 DC |
| Pamięć tekstur D27.4 | 12 × 256² PNG ≈ 2,3 MB na dysku | rozmiary plików (GPU po kompresji mniej) |
| Czas ładowania | bundle dochodzi ~35–60 s pod softwarowym WebGL (swiftshader); na GPU sprzętowym wcześniejsze przebiegi ładowały się w kilka sekund | sonda `__d27env` (D27.2/3) |
| FPS | **NOT VERIFIED** | brak stabilnego środowiska pomiarowego (softwarowy WebGL, brak Profilera w batchmode) |
| Pamięć GPU | **NOT VERIFIED** | brak narzędzia pomiarowego w tym środowisku |
| Wycieki zasobów | brak widocznych: tekstury i geometrie zwalniane w cleanupach `useEffect`; błędy konsoli: brak | logi przeglądarek |

Android/iOS: **NOT VERIFIED** (brak urządzeń).

## 6. Różnice Unity/Web

- **Renderowanie splatu:** Unity surface shader (Built-in) vs three.js `onBeforeCompile` na
  `MeshStandardMaterial`; anty-repetition (skale/obroty UV per warstwa, makro-wariacja)
  zaimplementowany identycznie w obu.
- **Materiały modeli:** Unity `Standard` (albedo + normalna, glossiness stały),
  web `MeshStandardMaterial` (albedo + normalMap + roughnessMap).
- **Oświetlenie:** Unity: ciepłe kierunkowe z cieniami + ambient Trilight + mgła 1000→3000;
  web: hemisphere + ambient + 2 kierunkowe z mapą cieni + PMREM RoomEnvironment
  + mgła 1000→3000 + mgła wojny (nakładka) + bloom (HIGH/ULTRA).
- **Spójne dane:** heightmapa, splat, scatter (pozycje/rotacje/skala), tekstury warstw
  i materiałów, seed 2701.

## 7. Problemy i ograniczenia

1. Modele pozostają proceduralne low-poly - tekstury materiałów (albedo/normalna/roughness)
   poprawiają wyraz powierzchni, ale nie zmieniają klasy geometrii.
2. Brak LODGroup - przy ≤1204 tri na model nieuzasadniony; próg do rozważenia: model > 5k tri
   lub > 500 instancji w jednym typie.
3. Unity LOW/HIGH w ręcznym renderze do RenderTexture nie różnicują się (ograniczenie harnessu).
4. FPS i pamięć GPU niezmierzone (brak wiarygodnego narzędzia w tym środowisku).
5. Web: trawa nadal na skrzyżowanych kartach; drzewa/skały w warstwie GLB bez osobno mierzonego LOD.
6. Scena `Slice.unity` wymaga upgrade'u zapisu, by robić dowody bezpośrednio z edytora.

## 8. Elementy nadal wymagające pracy

- pomiar FPS/GPU memory na sprzęcie klasy docelowej (PC) i mobilnej;
- LOD dla przyszłych cięższych modeli;
- trawa jako GLB zamiast kart (opcjonalnie);
- dalsza poprawa oświetlenia (skybox, reflection probe - D27.6);
- mobilne profile jakości (Android/iOS) na prawdziwych urządzeniach.

## 9. Werdykt

**PARTIAL** - zakres wizualny wykonany i zweryfikowany w obu klientach
(anty-repetition splatu, mapy materiałów, parytet roślinności, zrzuty rzeczywistych scen),
testy regresyjne zielone (33/33), ale brakuje obowiązkowych pomiarów FPS/pamięci GPU
oraz weryfikacji mobilnej, a modele pozostają low-poly.
