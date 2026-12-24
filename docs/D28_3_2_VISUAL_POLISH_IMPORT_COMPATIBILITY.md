# D28.3.2 — Visual Polish & Import Compatibility — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Zakres:** poprawka kryształów Astral, weryfikacja współdzielonych tekstur, analiza ścieżki
> importu Unity 6.7. Bez produkcji pozostałych bohaterów, bez commit/push.

---

## 1. Poprawki Astralnych (kryształy)

Problem z D28.3.1: trzy kryształy Astral były liczone od pozycji kości (joint binds)
i w widoku przednim wystawały przy stopach / były przycięte sylwetką.

Poprawka (`tools/spark/race-variants.mjs`, sekcja `crystals`): pozycje liczone teraz
z **deformowanej geometrii** (landmarki z mesha głowy i baterii tułowia):

- duży kryształ: ciasno za górną częścią pleców (offset w tył 0,15 j., wysokość ~około ramion),
  przechylony w tył o ~27°;
- dwa małe kryształy: za głową po bokach (offset w tył 0,85 promienia głowy, ±0,9 promienia w bok),
  widoczne przy sylwetce głowy, nie zasłaniają twarzy;
- rozmiary zmniejszone o ~30% względem poprzedniej wersji.

Oryginalny wariant zachowano jako kopię bezpieczeństwa
(`%TEMP%\opencode\d2832-backup\valkyrie-astral.glb`); pozostałe warianty bez zmian
(zregenerowane identycznie — deformacje deterministyczne).

Weryfikacja wizualna: `docs/D28_3_2_Screenshots/bindpose-astral-front.png` i
`bindpose-astral-side.png` (statyczny rasterizer bind-pose, czysty Python — nie render silnika).
Z przodu kryształy są przy ramionach/głowie; z boku główny kryształ jest za plecami
i lekko unosi się za sylwetką (czytany jako unoszący się odłamek — decyzja stylistyczna,
do akceptacji artystycznej), nie zasłania twarzy ani broni. Animowanego kontaktu
z animacją nie weryfikowano (NOT VERIFIED — wymaga uruchomienia silnika).

## 2. Kontrola współdzielonych tekstur

- Katalog `public/assets/spark/imported/textures/valkyrie/`: 18 plików, nazwy niosą
  prefiks SHA-256 treści (`valkyrie-tex-<hash12>.png`) — dedup z D28.3.1.
- Wszystkie 4 warianty GLB odwołują się wyłącznie przez `images[].uri`
  (brak `bufferView` obrazów) — sprawdzone testem
  (`valkyrie-<rasa> external textures resolve` ×4 PASS).
- Manifest wyglądu: checksumy zaktualizowane po przepisaniu Astral
  (pozostałe bez zmian), walidator `--appearances` **PASS**.

## 3. Rozwiązanie importu Unity

Stan faktyczny (sprawdzony): `Packages/manifest.json` nie zawiera pakietu glTF;
na maszynie brak Blendera i assimp. Dostępny jest wyłącznie wbudowany importer FBX.

| Opcja | Zalety | Ryzyka |
|---|---|---|
| **A. glTFast (nowy pakiet)** | natywny import GLB w Unity 6.7, ten sam pipeline co web; lekki | nowa zależność (kod stron trzecich): wymaga weryfikacji licencji (MIT), zgodności z 6000.7, testu importu na kopii projektu, przeglądu ustawień importu per wariant |
| **B. GLB→FBX Blenderem** | zero nowych zależności w projekcie; FBX już działa | Blender niedostępny; ryzyko utraty jakości skinnigu/klipów przy konwersji; wymaga walidacji każdej konwersji |
| **C. Pakiety źródłowe FBX per wariant** | najwyższa zgodność z istniejącym pipeline'em Valkyrii | brak źródeł dla wariantów rasowych — niedostępne dziś |

**Rekomendacja:** opcja A jako osobny, jawnie zatwierdzony krok (najpierw próba na kopii
projektu + walidacja importu wszystkich 5 GLB: rig 108 kości, 7 klipów, materiały Standard),
z zachowaniem fallbacku do bazowego FBX. W D28.3.2 **nie zainstalowano** żadnej zależności
i nie zmieniono pipeline'u renderowania (Built-in RP bez zmian).

## 4. Wyniki walidacji

| Obszar | Wynik |
|---|---|
| Pięć modeli (struktura GLB) | PASS — walidator postaci exit 0 dla każdego wariantu |
| Rig (108 kości, mount bones) | PASS — test wyglądu (wszystkie warianty) |
| Siedem animacji | PASS — identyczne zestawy we wszystkich wariantach |
| Tekstury (referencje, checksumy) | PASS — sekcja testu „external textures resolve" ×4 |
| Manifest appearances (checksum Astral po poprawce) | PASS |
| Resolver / fallback | PASS — test wyglądu (opt-in off → null; planned → fallback human) |
| Lint (`tsc --noEmit`) | PASS |
| Render w silniku (warianty) | **NOT VERIFIED** — celowo nie uruchamiano ciężkiego WebGL/Unity; dowody statyczne w §5 |

## 5. Zrzuty

`docs/D28_3_2_Screenshots/bindpose-astral-front.png`, `bindpose-astral-side.png` —
statyczny raster bind-pose (nie render silnika), wygenerowany lokalnym narzędziem
(`%TEMP%\opencode\d2832-raster.py`, czysty Python). Służą wyłącznie kontroli sylwetki
i pozycji kryształów.

## 6. Lista zmian

- `tools/spark/race-variants.mjs` — pozycjonowanie kryształów Astral z landmarków geometrii.
- `public/assets/spark/imported/valkyrie-astral.glb` — zregenerowany + zeksternalizowany (4,71 MB).
- `public/assets/spark/manifest/appearances.json` — nowy checksum Astral.
- `tests/aether-appearance-test.mts` — sekcja kontroli zewnętrznych tekstur wariantów.
- `docs/D28_3_2_Screenshots/bindpose-astral-{front,side}.png` — nowe widoki statyczne.
- `docs/D28_3_1_Screenshots/bindpose-astral.png` — odtworzony z kopii zapasowej
  (przypadkowe nadpisanie w trakcie prac przywrócono do zgodności z raportem D28.3.1).
- Bez zmian: oryginał Valkyrii, pozostałe warianty, backend, gameplay, multiplayer.

## 7. Nierozwiązane problemy

1. **Import Unity dla GLB wymaga decyzji** o glTFast (opcja A) albo instalacji Blendera (B) —
   żadna nie została wdrożona; Unity nadal pokazuje bazową Valkyrię FBX dla wszystkich ras.
2. Weryfikacja w ruchu (animacje/kontakt/grafty) — NOT VERIFIED (brak uruchomienia silnika
   w tym etapie, zgodnie z poleceniem).
3. Kryształ główny Astral celowo „unosi się" za plecami; akceptacja artystyczna do potwierdzenia.
4. Twarze wariantów pozostają deformacjami twarzy bazowej (granica pilotażu D28.3).

## 8. Werdykt

**PARTIAL.** Poprawka Astral wdrożona i zweryfikowana statycznie, tekstury w pełni
zweryfikowane end-to-end (referencje, hashe, manifest), walidatory i testy zielone.
PARTIAL z powodu: braku importu Unity dla GLB (decyzja o importerze odroczona) oraz
braku weryfikacji w ruchu (NOT VERIFIED). Bez commit/push; D28.4 nie rozpoczęto.
