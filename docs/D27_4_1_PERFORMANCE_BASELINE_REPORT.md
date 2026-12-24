# D27.4.1 — Performance Baseline & GPU Profiling — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Etap diagnostyczny** — bez optymalizacji, bez zmian backendu/multiplayera/mechanik,
> bez commit/push. D27.5 nie rozpoczęto.

---

## 1. Werdykt

**PARTIAL.**

Pomiary desktopowe wykonano i udokumentowano dla Unity (zsynchronizowany render, 3 profile)
oraz dla trzech przeglądarek w trybie diagnostycznym (Chrome/Edge, software WebGL,
SwiftShader). Brakuje natomiast wiarygodnych danych GPU: w Unity markery GPU nie są dostępne
w batchmode, a w przeglądarce sprzętowe WebGL (Microsoft Edge na GT 520 zostało potwierdzone
sondą renderera, ale **pomiar FPS na Edge nie został ukończony — na wyraźne polecenie
użytkowniczki nie był ponawiany, ponieważ obciążał komputer**). Android/iOS: NOT VERIFIED.
Zgodnie z kryteriami etapu brak pełnych pomiarów desktopowych (w szczególności GPU/VRAM
i Edge FPS) nie pozwala na PASS.

## 2. Specyfikacja sprzętu (zmierzona)

| Element | Wartość | Źródło |
|---|---|---|
| CPU | Intel Core i3-3220 @ 3,30 GHz — 2 rdzenie / 4 wątki | `Win32_Processor` |
| GPU | NVIDIA GeForce GT 520 (2011), VRAM 2048 MB | `Win32_VideoController` |
| Sterownik GPU | 23.21.13.9135 | jw. |
| Dodatkowy „GPU" | Meta Virtual Monitor (0 MB) | jw. |
| RAM | 13,9 GB | `Win32_ComputerSystem` |
| System | Windows 10 Pro 10.0.19045 | `Win32_OperatingSystem` |
| Ekran | 1280×1024 | jw. |
| Unity | 6000.7.0f1 (Built-in RP) | `ProjectVersion.txt` |
| Three.js | 0.183.2 | `node_modules/three/package.json` |
| Chrome / Edge | 159.0.8154.113 / 159.0.4402.78 | wersje plików exe |
| Rendering Unity | Built-in RP, Forward | `GraphicsSettings.asset` |
| Rendering web | WebGL 2 (headless Chrome, GPU softwarowy „swiftshader") | harness |

Uwaga: GT 520 to sprzęt klasy minimum/wsparcia dewelopmentowego (projekt to deklaruje
w `docs/PERFORMANCE_BUDGET.md`); wyniki nie reprezentują docelowego komputera gracza.

## 3. Środowisko testowe i metodologia

- **Unity:** PlayMode test w projekcie (`-batchmode`, bez `-nographics`, rzeczywisty render
  D3D11 na GT 520). W batchmode pętla gry nie jest ograniczana przez GPU (zmierzono >900 fps
  bez markerów renderu), więc podstawową metryką jest **zsynchronizowany render do
  RenderTexture 1280×720 + odczyt piksela** (wymusza zakończenie GPU przed kolejną próbką),
  mierzony `Stopwatch`; 60 próbek na scenariusz po warm-upie. Pamięć: `ProfilerRecorder`
  (oficjalne liczniki Profilera: Total Used Memory, Texture Memory, GC Reserved Memory).
- **Web:** rzeczywisty mecz w Chrome (headless), frame time z `requestAnimationFrame`,
  draw calls/trójkąty/tekstury/programy z **instrumentacji WebGL po stronie harnessu**
  (opakowanie metod kontekstu; kod aplikacji nietknięty), okna 60 s. Profile przez własny
  mechanizm aplikacji (`localStorage` `aether-quality`).
- Nie mierzono FPS z v-sync (zablokowałby wyniki na 60); podano czasy klatek.
- Wyniki surowe: `docs/D27_4_1_Screenshots/unity-perf-*.json`, `web-perf-*.json`.

## 4. Wyniki Unity

Zsynchronizowany render (1280×720, RT + readback), 60 próbek/scenariusz, Editor PlayMode na GT 520:

| Profil | Scenariusz | Śr. FPS | Frame mean | p95 | p99 | Pamięć ogółem | Tekstury |
|---|---|---:|---:|---:|---:|---:|---:|
| LOW | A-idle | 26,53 | 37,69 ms | 30,56 ms | 38,80 ms | 594 MB | 54 MB |
| LOW | D-dense | 35,59 | 28,10 ms | 31,87 ms | 37,21 ms | 594 MB | 54 MB |
| MEDIUM | A-idle | 13,47 | 74,27 ms | 56,18 ms | 59,58 ms | 594 MB | 54 MB |
| MEDIUM | D-dense | 22,21 | 45,03 ms | 49,89 ms | 51,34 ms | 594 MB | 54 MB |
| HIGH | A-idle | 16,65 | 60,05 ms | 72,86 ms | 74,33 ms | 594 MB | 54 MB |
| HIGH | D-dense | 18,28 | 54,72 ms | 62,19 ms | 63,82 ms | 594 MB | 54 MB |

Wnioski:
- **Profile jakości działają**: LOW (bez cieni) jest 1,5–2,6× szybszy niż MEDIUM/HIGH
  (cienie). Wcześniejsza obserwacja z D27.3 o braku różnicy dotyczyła ręcznego renderu do RT
  w teście capture, nie rzeczywistej pętli renderu.
- MEDIUM/HIGH są zbliżone (różnice w granicach szumu na 2-rdzeniowym CPU); ogony klatek
  50–75 ms (p95/p99).
- Rozdzielenie CPU vs GPU: markery GPU niedostępne w batchmode → **NOT VERIFIED**.

Uwaga metodologiczna: wcześniejsze pomiary samej pętli gracza (bez zsynchronizowanego
renderu) dały >900 fps i są niereprezentatywne (pliki `unity-perf-LOW-A-idle.json`,
`unity-perf-LOW-B-camera.json` z pierwszego przebiegu); nie użyto ich w analizie.

## 5. Wyniki Three.js

### 5.1 Pomiary ukończone (Chrome headless, SwiftShader — renderer programowy)

Pełny mecz practice; każde okno pomiaru 60 s; draw calls/trójkąty z instrumentacji WebGL
po stronie harnessu (kod aplikacji bez zmian):

| Profil | Scenariusz | FPS | Frame mean | Draw calls/klatkę | Trójkąty/klatkę |
|---|---|---:|---:|---:|---:|
| LOW | A-idle (60 s) | 0,23 | 4 400 ms | 1 719 | 890 628 |
| LOW | B-camera (zoom) | 0,17 | 5 913 ms | 5 635 | 3 160 406 |
| LOW | D-dense (close-up) | 0,14 | 6 983 ms | 11 717 | 6 499 816 |
| HIGH | A-idle | 0,18 | 5 587 ms | 1 690 | 792 289 |
| HIGH | B-camera (zoom) | 0,10 | 10 449 ms | 10 284 | 5 089 513 |
| HIGH | D-dense (close-up) | 0,08 | 12 517 ms | 27 638 | 14 177 373 |

**Interpretacja (wiążąca):** liczby pochodzą z **softwarowego rasteryzatora (SwiftShader)**
i są nieużyteczne jako dowód wydajności na GPU sprzętowym. Pokazują tylko trend obciążenia
sceny (draw calls rosną z ~1,7k przy idle do ~11–28k przy zbliżeniu wraz z narastaniem meczu).
Nie wolno ich przedstawiać jako FPS docelowej gry.

### 5.2 Microsoft Edge (korekta D27.4.2) — NOT VERIFIED (FPS)

- Sonda renderera (widoczne okno Edge, bez wymuszania SwiftShader):
  `ANGLE (NVIDIA, NVIDIA GeForce GT 520 (0x00001040) Direct3D11 vs_5_0 ps_5_0, D3D11)`,
  WebGL 2.0, maksymalna tekstura 16384 — **sprzętowy WebGL jest dostępny**.
- Pomiar FPS/FPS na Edge **nie został ukończony**: dwie próby sesji LOW zostały przerwane
  restartami środowiska, a kolejnej nie podjęto na wyraźne polecenie użytkowniczki
  (obciążenie komputera). Wpisy Edge w tabeli porównawczej (§6) oznaczono NOT VERIFIED —
  nie wypełniono ich liczbami ze SwiftShadera.

## 6. Profile LOW / MEDIUM / HIGH

Rzeczywiste ustawienia odczytane w runtime (Unity, `QualitySettings` po `QualityProfile.Apply`):

| Profil | Poziom | Cienie | shadowDistance | pixelLightCount | AA | lodBias |
|---|---|---|---:|---:|---:|---:|
| LOW | Low | Disable | 900 | 0 | 0 | 0.4 |
| MEDIUM | Medium | Hard only | 1400 | 1 | 0 | 0.7 |
| HIGH | High | Soft | 1800 | 2 | 0 | 1.0 |

Po stronie web profile ustawiają: cienie (0/1024/2048), DPR cap 1–2,5, trawę
(0/300/700/1100), gęstość FX i postprocessing (LOW/MEDIUM bez, HIGH/ULTRA z)
w `game/qualityProfiles.ts`; ich wpływ na zmierzone FPS opisano w §5.

## 7. Analiza wąskich gardeł

- **Cienie (P1):** LOW bez cieni = 26–36 fps, HIGH z cieniami = 16–18 fps na GT 520 →
  cienie to największy pojedynczy koszt. Dowód: §4. Rozwiązanie w osobnym etapie: cień tylko
  w stożku kamery, mniejsza rozdzielczość mapy cieni, wyłączenie cieni kart roślinności.
- **Draw calls w webie (P1 do zweryfikowania na GPU):** przy zbliżeniu 11–28k wywołań/klatkę
  (fragment areny); liczba ta rosła wraz z upływem meczu (fale minionów kumulują jednostki).
  Na SwiftShaderze to główne wąskie gardło; na GPU sprzętowym wymaga ponownego pomiaru
  (Edge NOT VERIFIED).
- **CPU (P2):** p95/p99 60–75 ms przy średniej 55–60 ms wskazuje na szpile (GC/kompilacje
  shaderów w edytorze); nie rozdzielono od GPU (NOT VERIFIED).
- **Brak LOD (P3):** przy ≤1204 tri/model nie jest dziś głównym kosztem; próg do ponownej oceny:
  >5k tri/model lub >500 instancji.
- **Brak cullingu instancji (P3):** scatter jest instancjonowany, ale draw instancjonowane
  nie są per-instancja odcinane; przy 1521 elementach koszt jest pomijalny.

## 8. Pamięć

- **Unity (zmierzone, `ProfilerRecorder`):** Total Used Memory 594 MB (edytor),
  Texture Memory 54 MB, GC Reserved 97 MB. Stałe między profilami i scenariuszami
  (ta sama scena; profile zmieniają tylko ustawienia renderu).
- **VRAM:** NOT VERIFIED — brak wiarygodnego API w edytorze batchmode dla GT 520.
- **Web:** JS heap z `performance.memory` (w sekcji długiej sesji); `renderer.info.memory`
  nie jest eksponowane w harnessie i nie jest utożsamiane z VRAM.
  GPU memory w przeglądarce: NOT VERIFIED.

## 9. Test długotrwały

**Three.js (Chrome, SwiftShader, HIGH, 5 min):** FPS/min: 0,07 → 0,05 (stabilnie nisko,
softwarowy raster); sterta JS: 144,2 MB → 229,0 MB (+85 MB w 5 min przy trwającym meczu —
częściowo akumulacja stanu meczu, częściowo obciążenie maszyny; bez ponownego pomiaru na GPU
nie wolno tego nazywać wyciekiem).

**Unity:** 10-minutowa sesja LONG (scenariusz E w teście perf) nie została ukończona —
pierwszy przebieg testu przekroczył domyślny limit czasu testu (180 s), poprawiony przebieg
zsynchronizowany nie obejmował już okna 600 s (2-minutowy wariant). Oznaczono jako NOT VERIFIED
dla Unity; wynik webowy powyżej jest jedyną długą sesją z tego raportu.

## 10. Android / iOS

ANDROID — NOT VERIFIED (brak urządzenia).
IOS — NOT VERIFIED (brak urządzenia).

## 11. Ograniczenia i niewykonane testy

- Brak markerów GPU w batchmode (Unity) → CPU vs GPU NOT VERIFIED; VRAM NOT VERIFIED.
- Render Unity mierzony w Editorze (nie w Development/Release Build) — wyniki edytora nie są
  utożsamiane z buildem.
- Cała scena gameplay (jednostki, HUD) nie była mierzona w Unity bez serwera; pomiar obejmuje
  teren, splat, scatter i obiekty areny.
- Web mierzony wyłącznie na softwarowym WebGL (SwiftShader); liczby FPS nie reprezentują GPU
  sprzętowego. Pomiar na Edge (sprzętowy GT 520) nie został ukończony i **nie zostanie ponawiany
  bez wyraźnej zgody** (obciążenie komputera).
- Brak urządzeń mobilnych.
- W środowisku występowały okresowe restarty, przez co część pomiarów wymagała ponowień
  i część (sesja długa Unity, Edge FPS) oznaczono NOT VERIFIED zamiast szacować.

## 12. Rekomendacje do kolejnych etapów

1. Pomiar na prawdziwym GPU docelowym (PC) w osobnej sesji — dopiero wtedy można mówić
   o FPS gry; obecne liczby to baseline z GT 520 / SwiftShader.
2. Pomiar Edge tylko za zgodą użytkownika i w krótkiej, przerywalnej sesji
   (osobna instancja, bez obciążania maszyny).
3. Optymalizacja cieni (stożek kamery, rozdzielczość mapy) — największy zmierzony koszt Unity.
4. Redukcja draw calls w webie przy zbliżeniu (agregacja jednostek deklaratywnych poza D27.4.1).
5. Pomiary VRAM narzędziami spoza przeglądarki/edytora (np. Nsight/PIX) na sprzęcie docelowym.
