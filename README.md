# Aether Rift: Tactical Clash 3D

Gra MOBA 3D w Sparku: dwóch klientów (natywny Unity i przeglądarkowy
React + Three.js) na jednym autorytatywnym backendzie
Node.js + Socket.IO, spiętych wspólnymi wersjonowanymi kontraktami.

## Spis treści

- [Wizja](#wizja)
- [Architektura](#architektura)
- [Technologie](#technologie)
- [Klient Unity](#klient-unity)
- [Klient przeglądarkowy](#klient-przeglądarkowy)
- [Backend i multiplayer](#backend-i-multiplayer)
- [Funkcje gry](#funkcje-gry)
- [Bohaterowie, umiejętności, animacje](#bohaterowie-umiejętności-animacje)
- [Arena i środowisko](#arena-i-środowisko)
- [Struktura repozytorium](#struktura-repozytorium)
- [Instalacja i uruchomienie](#instalacja-i-uruchomienie)
- [Testy i walidacja](#testy-i-walidacja)
- [Status i ograniczenia](#status-i-ograniczenia)
- [Plan rozwoju](#plan-rozwoju)
- [Licencje i assety](#licencje-i-assety)
- [Wkład w rozwój](#wkład-w-rozwój)

## Wizja

Klasyczna rozgrywka MOBA (linie, miniony, wieże, Nexus, draft, sklep,
ranking) w świecie fantasy, grywalna w przeglądarce i natywnie na PC
(docelowo także Android/iOS). Jeden mecz, jeden serwer, dwa klienty —
oba widzą ten sam stan gry.

## Architektura

```text
                    +-------------------+
                    |  Backend (Node)   |
                    | Socket.IO, :3000  |
                    | symulacja + lobby |
                    | + draft + ranking |
                    +--------+----------+
                             | snapshoty / intencje
              +--------------+---------------+
              |                              |
   +------------------+            +------------------+
   | Klient Unity 6.7 |            | Klient web       |
   | C#, Built-in RP  |            | React + R3F      |
   | ./Assets ...     |            | ./App.tsx ...    |
   | (to repo, main)  |            | (to repo, main)  |
   +------------------+            +------------------+
              |                              |
              +--- kontrakty: contracts/v1 --+
                  (JSON Schema + złote wektory)
```

Obaj klienci implementują te same reguły; parzystość sprawdza wspólny
zestaw złotych wektorów (`contracts/v1/vectors`, lustro w Unity:
`Assets/Tests/Vectors`). Kontrakty opisuje
[SHARED_GAME_CORE.md](docs/SHARED_GAME_CORE.md), a protokół sieciowy —
[NETWORK_CONTRACTS.md](docs/NETWORK_CONTRACTS.md).
Przegląd całości: [AAA_ARCHITECTURE.md](docs/AAA_ARCHITECTURE.md).

## Technologie

| Warstwa | Technologie |
|---|---|
| Klient natywny | Unity 6000.7 (6.7), C#, Built-in Render Pipeline, Playables API, Unity Test Framework |
| Klient web | React 19, TypeScript 5.8, Three.js, React Three Fiber 9, Vite 6, Tailwind 4, Howler |
| Backend | Node.js, TypeScript (tsx), Socket.IO 4, Express, `node:sqlite` (ranking) |
| Kontrakty | JSON Schema (`contracts/v1`), złote wektory testowe |
| Assety | GLB (web), FBX/OBJ (Unity), walidator `tools/spark/validate.mjs` |

## Klient Unity

Natywny klient na silniku Unity 6.7 (Built-in RP — bez migracji do URP).
Żywy vertical slice: połączenie z backendem, lobby, draft 2 graczy,
mecz z ruchem/atakiem/Q/W/E/R, wygrana i przegrana.

- Wejście: scena `Assets/Scenes/Slice.unity` w tym repo.
  Szczegóły klienta: [UNITY_CLIENT_README.md](docs/UNITY_CLIENT_README.md)
  (wersja przeniesiona 1:1 z gałęzi `unity-client`).
  Repo: [Nexus-Blitz-3D-Moba](https://github.com/Ewelkaka/Nexus-Blitz-3D-Moba).
- Transport: własny klient Engine.IO v4 + Socket.IO w C# (bez
  zewnętrznych paczek sieciowych), DTO przez JsonUtility.
- Bohater: model Valkyrie (RFA) przez Playables API, 6 stanów animacji.
- Teren: współdzielone siatki drzewa/skały, teksturowany grunt z bake'u
  danych linii; miniony melee/ranged z trimem drużynowym.
- Reszta jednostek: programistyczne prymitywy (udokumentowane).
- UI: IMGUI (panel bohatera, Q/W/E/R z cooldownami, wynik, feed,
  minimapa, ekran śmierci/końca); uGUI dopiero w planie.
- Testy: EditMode 21/21, PlayMode 4/4 (w tym żywy mecz 2 graczy).

## Klient przeglądarkowy

Pełna gra w przeglądarce (to repozytorium, gałąź `master`).

- Arena 3000×2000 malowana proceduralnie (PBR: albedo/normal/roughness),
  3 linie, bazy, dżungla, obozy, boss, rzeka, roślinność instancjonowana.
- Bohaterowie GLB z rigami, graftami ekwipunku i klipami animacji;
  ValkyrieV2 za flagą opt-in (domyślnie OFF) z fallbackiem.
- Miniony melee/ranged jako rigowane GLB z animacjami.
- Pełny HUD MOBA: panel bohatera, Q/W/E/R + cooldowny, sklep, ekwipunek,
  tablica wyników (TAB), minimapa 2D na żywo, pingi, komunikaty.
- Champion Select z podglądem 3D, draft, role, skórki (architektura).
- Audio: Howler (SFX) + generatywna muzyka Web Audio + ambient strefowy.
- Sterowanie: WASD i click-to-move, attack-move, kamera izometryczna
  (lock/free, zoom, edge scroll), celowanie umiejętności.

## Backend i multiplayer

Jeden serwer autorytatywny dla obu klientów (`server.ts`, port 3000).

- Symulacja tickowa, snapshoty ze stance'owym filtrowaniem widoczności
  (`game/netfilter.ts`), walidacja intencji (ruch, atak, umiejętności,
  zakupy, ulepszenia).
- Lobby z kodami, draft, gotowość, start meczu, koniec (Nexus), rejoin
  po rozłączeniu (token), auto-rejoin.
- Ranking: MMR/LP, dywizje, sezony, historia meczów, leaderboard
  (SQLite przez `node:sqlite`).
- Udowodnione na żywo: mecz Unity + przeglądarka na wspólnym lobby,
  ruch, atak, umiejętności, reconnect.

## Funkcje gry

| System | Web | Unity |
|---|---|---|
| Mecz: fale, wieże, inhibitory, Nexus, Victory/Defeat | Tak | Tak (prymitywy) |
| Bohaterowie + poziomy/XP + punkty umiejętności | Tak | Poziomy z serwera |
| Q/W/E/R + cooldowny + mana | Tak | Tak (wejście + HUD) |
| Sklep, ekwipunek (6 slotów), receptury, itemy aktywne | Tak | Nie |
| Draft / Champion Select 3D | Tak | Wybór + gotowość |
| Dżungla, obozy, boss, buffy, wardy | Tak | Obozy w HUD/feed |
| Miniony melee/ranged | GLB + animacje | Siatki statyczne |
| VFX walki, liczby obrażeń | Tak | Nie |
| Audio (SFX, muzyka, ambient) | Tak | Nie |
| HUD, minimapa, pingi, TAB | Tak | IMGUI (częściowo) |
| Ranking, sezony, leaderboard | Tak | Nie (profil z serwera) |

## Bohaterowie, umiejętności, animacje

- Identyfikatory, statystyki i umiejętności Q/W/E/R definiują kontrakty
  (`contracts/v1`) i `game/heroData.ts`; limity: Q/W/E do 5, R do 3
  (poziomy 6/11/16).
- Web: `CharacterRig.tsx` (ładowanie GLB, AnimationMixer, grafty
  ekwipunku na kościach, fallback proceduralny).
- Unity: `HeroView` (Playables API, stany Idle/Run/Attack/Hit/Death/
  Victory), broń częścią modelu; tarcza tylko w web.
- ValkyrieV2: import przez Unity Asset Workshop, status `validated`,
  7 klipów, 10/10 graftów udowodnione headless.

## Arena i środowisko

- Dane źródłowe mapy: `game/MapGenerator.ts` (linie, teren, obozy) —
  grafika zawsze z nich baked, nie na odwrót.
- Web: grunt malowany z danych linii, krzewy, braziers, banery, ring
  bossa, instancjonowana trawa, cienie 2048.
- Wspólny pipeline assetów (Stage A/B1): jeden generator
  (`tools/spark/dressing-gen.mjs`) → OBJ+MTL dla Unity, GLB dla web;
  grunt → `tools/spark/ground-bake.mjs` (PNG 2048×1024).
  Plany: [ARENA_PRODUCTION_PLAN.md](docs/ARENA_PRODUCTION_PLAN.md),
  [CHARACTER_ASSET_PIPELINE.md](docs/CHARACTER_ASSET_PIPELINE.md),
  [UNITS_AND_STRUCTURES.md](docs/UNITS_AND_STRUCTURES.md).
- Wymagania i budżety: [PERFORMANCE_BUDGET.md](docs/PERFORMANCE_BUDGET.md).

## Struktura repozytorium

Gałęzie:

- `main` — kompletny projekt (ta gałąź): web + backend + Unity.
- `master` — linia web+backend (zachowana, nie ruszana po scaleniu).
- `unity-client` — linia klienta Unity (zachowana).
- Historia `main` sprzed scalenia: tag `premerge-main`.

Katalogi gałęzi `main` (web+backend jak w `master`, plus Unity):

```text
App.tsx, GameCanvas.tsx, HUD.tsx, ...  # klient web (React + R3F)
game/            # symulacja: silnik, AI, systemy, typy, kontrakty TS
server.ts        # backend Socket.IO + ranking
ranked/          # MMR/LP, sezony, leaderboard, persistence
contracts/v1/    # JSON Schema + złote wektory (obie platformy)
tests/           # 23 suity .mts + runner (npm test)
tools/spark/     # walidator, generatory assetów, wrapper Unity
unity/           # eksporter SparkExport.cs (Asset Workshop)
public/          # modele GLB, audio, importowane assety Spark
docs/            # architektura, audyty, plany, raporty etapów
components/ data/ dist/ node_modules/
Assets/          # klient Unity (AetherNet, AetherGame, RFA, sceny, testy)
Packages/ ProjectSettings/  # projekt Unity 6000.7 (Built-in RP)
src/             # legacy scaffold sprzed scalenia (martwy, zachowany)
```

## Instalacja i uruchomienie

Wymagania: Node.js (testowane na 26.x), npm. Klient Unity: Unity Hub +
Editor 6000.7.0f1.

```sh
git clone https://github.com/Ewelkaka/Nexus-Blitz-3D-Moba.git
cd Nexus-Blitz-3D-Moba
git checkout main
npm install
```

Gra (backend + klient web, `http://localhost:3000`):

```sh
npm run dev
```

Walidacja:

```sh
npm run lint     # tsc --noEmit
npm test         # 23 suity regresji
npm run build    # produkcyjny build Vite (dist/)
```

Klient Unity (ten sam checkout, ten sam folder):

1. Otwórz folder repo w Unity Hub (Editor 6000.7.0f1).
2. Wystartuj backend (`npm run dev`).
3. Otwórz `Assets/Scenes/Slice.unity`, Play → Connect.
4. Drugi gracz dołącza z przeglądarki kodem lobby.

Szczegóły: [UNITY_CLIENT_README.md](docs/UNITY_CLIENT_README.md),
testy: `unity test --mode EditMode|PlayMode <projekt>` (Unity CLI 1.3).

## Testy i walidacja

| Zestaw | Wynik (ostatni zweryfikowany) |
|---|---|
| Web: `npm run lint` | 0 błędów |
| Web: `npm test` (23 suity) | 23/23 (w tym live: handshake, ranked, rejoin) |
| Web: `npm run build` | build OK |
| Unity: EditMode | 21/21 (parzystość kontraktów + mapowania) |
| Unity: PlayMode | 4/4 (w tym żywy mecz 2 graczy z backendem) |
| GLB/OBJ z generatorów | `validated`, ładowanie prawdziwym GLTFLoader |
| Manifest Spark | wpisy tylko `validated` (broń/wyjątki jawne) |

Uwaga: pełne suity live wymagają bindowania portów (środowiska
sandbox bez sieci je blokują — to ograniczenie środowiska, nie regresja).
Znany rzadki flake: `aether-controls` przy pechowym losowym terenie
(przechodzi przy powtórce).

## Status i ograniczenia

- Web: grywalna pełna pętla MOBA (menu → draft → mecz → wynik →
  ranking). Struktury proceduralne/stylizowane, nie final art.
- Unity: działający slice z prawdziwym transportem i Valkyrie;
  jednostki/struktury w trakcie wymiany z prymitywów (teren i miniony
  gotowe); brak VFX, audio, uGUI, sklepu.
- Renderowanie weryfikowane headless (SwiftShader) + logika na Node:
  GT 520 (2 GB) jest poniżej progu Unity 6.7 — piksele potwierdza
  właścicielka na prawdziwym GPU.
  Szczegóły: [PLATFORM_COMPATIBILITY.md](docs/PLATFORM_COMPATIBILITY.md),
  [RISKS_AND_BLOCKERS.md](docs/RISKS_AND_BLOCKERS.md).
- URP: tylko audyt ([BUILTIN_TO_URP_AUDIT.md](docs/BUILTIN_TO_URP_AUDIT.md));
  gra działa na Built-in. Bez migracji do decyzji.
- Tożsamość rankingu: interim (klucz klienta, nie pełne auth).

## Plan rozwoju

Kolejność z [PHASE_4_ROADMAP.md](docs/PHASE_4_ROADMAP.md)
(szczegóły: [MIGRATION_ROADMAP.md](docs/MIGRATION_ROADMAP.md)):

1. ~~A. Arena i środowisko~~ — gotowe ([raport](docs/STAGE_A_REPORT.md)).
2. ~~B1. Miniony~~ — gotowe ([raport](docs/STAGE_B1_REPORT.md)).
3. B2. Wieże, Nexus, inhibitory (+ boss/potwory).
4. C. Kolejni bohaterowie tym samym pipelinem.
5. D. Unity uGUI (panelami, [plan](docs/UNITY_UI_PRODUCTION_PLAN.md)).
6. E/F. VFX i audio w Unity ([plan](docs/VFX_AUDIO_PIPELINE.md)).
7. G–I. Optymalizacja, integracja, testy jakościowe.

## Licencje i assety

- Valkyrie (Unity + GLB): Asset Store „Female Assassin" #184801,
  licencja FREE / Standard EULA; oryginalne GUID-y zachowane.
- Modele Stage A/B1 (drzewo, skała, miniony, grunt): wygenerowane
  oryginalnie w repo (`tools/spark/`), licencja projektu.
- Oryginalne tekstury/dźwięki obce nie są redystrybuowane:
  zdalne SFX (mixkit) są tylko zalogowane, nie shipped; docelowe
  stemy muzyczne — do pozyskania na licencji.
- Każdy importowany asset ma wpis w
  `public/assets/spark/manifest/manifest.json` ze statusem walidacji.

## Wkład w rozwój

Projekt rozwijany iteracyjnie z właścicielką. Zasady:

- Pracuj na `main` (kompletny projekt); `master` i `unity-client`
  to zachowane linie historyczne (tagi `premerge-*`).
- Nie scalaj gałęzi, nie zmieniaj historii, nie force-pushuj.
- Każdą zmianę reguł gry kryj złotym wektorem (obie platformy).
- Nowe assety tylko przez walidator (`validated`), z paragonem licencji.
- Testy przed commitem: `npm run lint`, `npm test`, `npm run build`
  oraz EditMode/PlayMode po stronie Unity.
- Publikacja (push) wyłącznie na polecenie właścicielki.
