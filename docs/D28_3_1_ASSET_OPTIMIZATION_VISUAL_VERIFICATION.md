# D28.3.1 — Asset Optimization & Visual Verification — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Zakres:** optymalizacja i weryfikacja pięciu wariantów Valkyrii z D28.3. Bez produkcji
> pozostałych bohaterów, bez commit/push, bez ciężkich benchmarków/WebGL na komputerze użytkowniczki.

---

## 1. Stan początkowy

- 5 GLB Valkyrii po 14,88–14,89 MB (oryginał + 4 warianty), każdy z **bajtowo identycznym**
  zestawem 18 tekstur (10,17 MB) — zweryfikowane hashami SHA-256 per obraz.
- Rozkład rozmiaru (oryginał): tekstury 10,17 MB, geometria 1,60 MB, animacje 0,39 MB.
- Unity: brak importera glTF w projekcie (brak pakietu glTFast w `Packages/manifest.json`);
  Blender niedostępny na maszynie (brak binarki) — ścieżki FBX nie zweryfikowano narzędziowo.
- Kopia bezpieczeństwa wariantów sprzed eksternalizacji: `%TEMP%\opencode\d2831-backup`
  (oryginalny `valkyrie-v2.glb` nigdy nie był modyfikowany).

## 2. Weryfikacja pięciu modeli (statyczna, offline)

Rig/animacje (wszystkie warianty): 108 odrębnych kości, komplet mount bones, te same
7 klipów (`Idle_Sword, Walk, Run, Attack_Sword_Slash, Death, HitRecieve, Victory_Wave`),
wszystkie kanały animacji celują w istniejące węzły, 8 meshy (7 bazowych + 1 rasowy dodatek).

Proporcje z akcesorów POSITION (bind pose, jednostki świata):

| Wariant | Szer. (X) | Wys. (Y) | Głęb. (Z) | Dodatek rasowy | Materiał rasowy |
|---|---:|---:|---:|---|---|
| Human (oryginał) | 1,33 | 1,81 | 0,47 | — | baza |
| Elf | 1,18 | 1,90 | 0,42 | uszy-stożki przy głowie | baza |
| Dwarf | 1,73 | 1,49 | 0,60 | broda-stożek pod szczęką | matowy pancerz |
| Orc | 1,64 | 1,89 | 0,57 | kły przy szczęce | zielonkawa skóra |
| Astral | 1,29 | 1,94 | 0,46 | 3 kryształy (Head/Chest) | emisja cyan na pancerzu |

Wizualizacja statyczna: `docs/D28_3_1_Screenshots/bindpose-{human,elf,dwarf,orc,astral}.png`
(własny rasterizer bind-pose, czysty Python — **nie jest to render silnika**).
Widoczne różnice sylwetek i dodatków; twarz pozostaje twarzą modelu bazowego
(deformacje proporcji, nie rzeźba od zera — granica pilotażu D28.3).

**NOT VERIFIED:** wygląd w ruchu (animowane deformacje, grafty w boju), render
w przeglądarce/Unity dla wariantów (patrz §6), kontakt stóp przy skrajnych proporcjach.

## 3. Analiza tekstur

Wszystkie 18 obrazów jest **bajtowo identycznych** we wszystkich 5 GLB (hashe per obraz
porównane z oryginałem). Tekstury rasowe jako osobne pliki nie istnieją — różnice rasowe
niosą geometria i czynniki materiałów, nie mapy. To czyni eksternalizację bezpieczną:
jeden współdzielony zestaw plików w `public/assets/spark/imported/textures/valkyrie/`
(obsługiwany przez glTF `images[].uri`).

## 4. Wdrożone optymalizacje

**Eksternalizacja tekstur wariantów** (`tools/spark/externalize-textures.mjs`, nowy, powtarzalny):
4 GLB wariantów przepisane na zewnętrzne `textures/valkyrie/valkyrie-tex-<hash>.png`
(18 plików, dedup po SHA-256). Oryginał `valkyrie-v2.glb` zostaje self-contained zgodnie
z zakazem nadpisywania. Geometria/rig/animacje/materiały bez zmian poza usunięciem
widoków obrazów z binarki i nowymi offsetami.

## 5. Rozwiązanie importu Unity

Stan faktyczny: Unity 6.7 bez pakietu glTF nie importuje GLB. Opcje (bez wdrażania w D28.3.1):

| Opcja | Ocena |
|---|---|
| glTFast (`com.unity.cloud.gltfast`) | wymaga weryfikacji licencji/zaufania i zgodności z 6000.7; nowa zależność — decyzja osobna |
| Konwersja GLB→FBX Blenderem | Blender niedostępny na maszynie deweloperskiej; wymagałaby instalacji i kontroli jakości eksportu (skinning/animacje) |
| FBX z pakietów źródłowych (jak dziś Valkyria) | wymaga pakietów źródłowych per wariant - brak |

Rekomendacja: zweryfikować glTFast (licencja MIT, utrzymywany przez Unity) jako osobny,
jawny krok wdrożeniowy z testem importu na kopii projektu; do tego czasu Unity używa
bazowej Valkyrii FBX (fallback poprawny, bez zmian w kodzie).

## 6. Wyniki testów

| Test | Wynik |
|---|---|
| Walidator manifestu wyglądu (5 validated) | **PASS** (exit 0; checksumy po eksternalizacji zaktualizowane) |
| Walidator postaci per GLB (elf/dwarf/orc/astral) | PASS (exit 0 każdy) |
| `tests/aether-appearance-test.mts` | PASS (resolver, rig, klipy, proporcje, identyczność animacji) |
| `npm run lint` | PASS |
| Render w przeglądarce (warianty) | **NOT VERIFIED** — nie uruchamiano ciężkiego WebGL zgodnie z poleceniem z D28.3 |
| Render/import Unity dla GLB | **NOT VERIFIED / BLOCKED** — brak importera glTF (patrz §5) |

## 7. Rozmiary przed i po optymalizacji

| Zestaw | Przed | Po |
|---|---:|---:|
| 5 GLB (74,45 MB) | 74,45 MB | 14,89 + 4×4,71 = 33,73 MB |
| Współdzielone tekstury (18 plików) | — (w każdym GLB) | 10,17 MB |
| **Razem** | **74,45 MB** | **43,90 MB** |
| **Oszczędność** | | **30,55 MB (−41%)** |

Geometria/animacje bez zmian (1,60 + 0,39 MB na plik). Dalsze oszczędności wymagają kompresji
tekstur (ETC2/ASTC/KTX2) albo eksternalizacji także oryginału — decyzje osobne.

## 8. Zmodyfikowane pliki

- `tools/spark/externalize-textures.mjs` (nowy) — eksternalizacja obrazów GLB z dedupem haszowym.
- `public/assets/spark/imported/valkyrie-{elf,dwarf,orc,astral}.glb` — przepisane na tekstury zewnętrzne.
- `public/assets/spark/imported/textures/valkyrie/*.png` (18 nowych plików współdzielonych).
- `public/assets/spark/manifest/appearances.json` — nowe checksumy wariantów + pole `externalTextures`.
- `tests/aether-appearance-test.mts` — oczekiwania po promocji wariantów (D28.3) + kontrole proporcji/animacji.
- `docs/D28_3_1_Screenshots/bindpose-*.png` (5 widoków statycznych bind-pose).
- Ten raport.
- Bez zmian: `valkyrie-v2.glb`, FBX Valkyrii, kod gry, backend, multiplayer.

## 9. Nierozwiązane problemy

1. Unity nie importuje GLB (brak importera) — warianty są dziś dostępne tylko w kliencie web;
   decyzja o glTFast/FBX odroczona.
2. Tekstury nadal duplikowane w oryginale (self-contained) — eksternalizacja oryginału
   wymagałaby zmiany pliku referencyjnego (zakaz w tym etapie) i osobnej analizy ryzyka.
3. Brak weryfikacji wizualnej w ruchu (animacje/grafty) — wymaga uruchomienia silnika,
   pominiętego na wyraźne polecenie użytkowniczki.
4. Kryształy Astral w bind pose wystają zza sylwetki od frontu (widoczne u stóp w widoku
   przednim rastera) — do poprawki pozycjonowania w etapie produkcyjnym.
5. Twarze wariantów to deformacje twarzy bazowej, nie osobne rzeźby (granica pilotażu).

## 10. Status

**PARTIAL.** Optymalizacja tekstur wdrożona i zmierzona (−41% rozmiaru zestawu),
weryfikacja statyczna pięciu wariantów kompletna (rig, klipy, proporcje, dodatki),
testy zielone. PASS blokują: brak importu Unity dla GLB (decyzja o importerze),
brak weryfikacji renderu w przeglądarce/Unity w ruchu (NOT VERIFIED - celowo nie obciążano
maszyny) oraz twarze jako deformacje zamiast osobnych rzeźb.
