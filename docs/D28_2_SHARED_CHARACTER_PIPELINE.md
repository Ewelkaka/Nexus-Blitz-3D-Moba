# D28.2 — Shared Character Pipeline — Raport

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Pilotaż:** wyłącznie Valkyrie V2 — oryginał nie został nadpisany ani zmodyfikowany.
> **Zasady:** bez zmian gameplayu/multiplayera/backendu, bez migracji Built-in → URP,
> bez Drei, bez commit/push, bez ciężkich benchmarków. D28.3 nie rozpoczęto.

---

## 1. Stan początkowy

- Resolver Spark (`game/sparkAssets.ts`): model bohatera tylko gdy manifest `validated`
  + opt-in `aether.spark=1` + sonda HEAD potwierdza GLB; inaczej model bazowy.
  Brak pojęcia rasy/wyglądu (`raceId`/`appearanceId` nie istniały).
- Draft (`game/draft.ts`): `PendingPick {heroId, role, skinId}`; skin = tint RGB, nie model.
- Unity: `HeroView.TrySpawn` ładował wyłącznie `Heroes/Valkyrie/RFA_Model` (+ klipy z tego folderu);
  `appearanceId` nie istniał.
- Manifest Spark (`public/assets/spark/manifest/manifest.json`): wpisy per asset z `heroId`,
  `rigCompat`, `checksum`, ale bez pól rasowych.
- Walidator (`tools/spark/validate.mjs`): kontrola GLB (mount bones, klipy bojowe, rozmiary)
  bez walidacji manifestu wyglądu.

Rozkład rozmiaru GLB Valkyrie V2 (14,89 MB pliku, 13,90 MB binarki): tekstury **10,17 MB**,
geometria (POS/NORMAL/UV/indeksy) **1,60 MB**, animacje **0,39 MB** — animacje to ~3% pliku,
tekstury ~73% przesyłanego rozmiaru. To kieruje strategią współdzielenia (patrz §10).

## 2. Architektura pipeline'u

```
heroId  — tożsamość bohatera (gameplay: umiejętności, statystyki, hitbox) — bez zmian
raceId  — wariant wizualny (anatomia/materiały/ornamenty) — human|elf|dwarf|orc|astral
skinId  — istniejący tint kolorystyczny (osobna warstwa, bez modelu)
appearanceId = `${heroId}-${raceId}` (np. valkyrie-elf)
```

- **Fallback:** wybrana rasa bez zwalidowanego assetu → wariant `human` bohatera →
  model bazowy klienta (web: `ChampionModel` proceduralny/GLB bazowy; Unity: ścieżka bazowa).
- **Kontrakty sieciowe:** bez zmian w tym etapie. `raceId` istnieje w stanie draftu UI
  i w encji klienta (opcjonalne pole addytywne w `Entity`), nie jest wysyłane przez protokół
  multiplayera (serwer ustawia `skinId/role`, rasa multiplayer zostanie zdefiniowana osobno).

## 3. Manifesty

Nowy manifest wyglądu (rozszerzenie istniejącego systemu, nie konkurencyjny):
`public/assets/spark/manifest/appearances.json` (`schemaVersion: 1`):

| Pole | Znaczenie |
|---|---|
| `appearanceId` | `${heroId}-${raceId}` |
| `heroId` / `raceId` | bohater / rasa |
| `status` | `validated` (istnieje asset) lub `planned` (slot bez assetu) |
| `glb` | ścieżka GLB albo `null` (planned) |
| `rigId` | identyfikator szkieletu (współdzielony per bohater) |
| `animationSetId` | zestaw klipów (współdzielony per bohater) |
| `materialSetId` | zestaw materiałów (per rasa) |
| `requiredTextures` | oczekiwana liczba tekstur GLB |
| `checksum` | SHA-256 GLB (jak w manifeście Spark) |

Pilotaż: `valkyrie-human` = istniejący `valkyrie-v2.glb` (validated, checksum zgodny
z manifestem Spark); pozostałe 4 rasy Valkyrii = `planned` z tym samym `rigId`/`animationSetId`.

## 4. Rigi i animacje

Weryfikacja na pliku (nie założenia):

- 137 węzłów, 7 skinów, **108 odrębnych kości**; wszystkie wymagane kości mount obecne:
  `Wrist.R/L, LowerArm.L/R, Shoulder.L/R, LowerLeg.L/R, Chest, Head`.
- Klipy (7): `Idle_Sword, Walk, Run, Attack_Sword_Slash, Death, HitRecieve, Victory_Wave`;
  każdy kanał animacji celuje w istniejący węzeł (test).
- Żaden węzeł nie ma nieskalowanej transformacji ≠ 1 — warianty rasowe o innych proporcjach
  wymagałyby albo przeskalowania translacji kości w eksporcie wariantu (ten sam szkielet
  nazw/hierarchia, inne długości segmentów), albo osobnych siatek na wspólnym szkielecie.
  **Wniosek:** jeden szkielet na bohatera wystarcza dla różnic twarzy/ornamentów/materiałów;
  różnice proporcji (Krasnoludy/Orkowie) wymagają wariantowych translacji/skal kości
  w eksporcie GLB przy zachowanej hierarchii i nazwach — animacje przenoszą się bez zmian,
  bo celują w nazwy węzłów. Nie założono, że jeden szkielet obsłuży wszystko: proporcje
  wymagają pracy w eksporcie, nie w runtime.

## 5. Materiały i tekstury

- Valkyrie V2: 5 materiałów, 18 tekstur wbudowanych (10,17 MB) — dominujący koszt rozmiaru.
- Strategia współdzielenia: tekstury pancerza bazowego bohatera wspólne dla ras;
  per rasa wymieniane wyłącznie mapy skóry/twarzy i ornamentów. Animacje (0,39 MB)
  współdzielone w całości (ten sam `animationSetId`).
- Bez kompresji w tym etapie (Draco/KTX2 = decyzja D28.6 po sprawdzeniu wsparcia w obu klientach).

## 6. Integracja Three.js

- `game/sparkAssets.ts`: `normalizeRace()`, `resolveAppearance()`, `sparkModelForRace()`
  (wymaga opt-in `aether.spark`, jak dotychczas), `loadAppearanceManifest()` (cache sesyjny,
  bez cache'owania porażek).
- `UnitModels.tsx`: `useSparkModel(heroId, raceId)` + `ChampionModel` przyjmuje opcjonalny
  prop `raceId`; brak `raceId` = dotychczasowe zachowanie.
- `game/draft.ts`: `raceId` w `PendingPick`/`DraftResult` (domyślnie `human`),
  `setPendingRace()` z normalizacją; AI pick ustawia `human`.
- `HeroSelect.tsx`: selektor rasy (Ludzie/Elfy/Krasnoludy/Orkowie/Astralni) obok skinu;
  podgląd 3D przekazuje rasę do `ChampionModel` (WYSIWYG). Uwaga UI: warianty poza ludzkim
  pokazują dziś model ludzki (fallback) — selektor jest infrastrukturą, nie obietnicą assetów.
- `App.tsx`/`GameCanvas.tsx`: `raceId` z draftu trafia do encji lokalnego gracza (practice)
  i do `ChampionModel` w meczu. Multiplayer: rasa nie jest wysyłana (kontrakt bez zmian).

## 7. Integracja Unity

- `Assets/AetherGame/AppearanceResolver.cs`: czysta logika ścieżek per rasa
  (wariant → baza), normalizacja rasy lustrzana z webem.
- `HeroView.TrySpawn(e, raceId)`: próbuje ścieżki w kolejności resolvers;
  dotychczasowy `TrySpawn(e)` bez zmian zachowania (wywołania istniejące działają identycznie).
- Bez migracji RP; rig/animacje Unity bez zmian (Playables z klipów RFA współdzielonych).

## 8. Walidator

`node tools/spark/validate.mjs --appearances=public/assets/spark/manifest/appearances.json`
→ **PASS (11 kontroli)**: format/schemat, kompletna lista ras, unikalność `appearanceId`,
poprawność `heroId`/`raceId`, dla wpisów validated: istnienie GLB, zgodność SHA-256,
kompletność mount bones, klipy bojowe, liczba tekstur. Statusy PASS/WARNING/FAIL jak w walidatorze bundle'a.

## 9. Wyniki testów

| Test | Wynik |
|---|---|
| `tests/aether-appearance-test.mts` (resolver, fallbacki, walidator manifestu, rig/klipy z GLB) | PASS (15 kontroli) |
| `tests/aether-draft-test.mts` | PASS |
| `npm run lint` | PASS |
| Unity EditMode `AppearanceResolverTests` | **PASS 4/4** |

## 10. Analiza rozmiaru assetów

| Element (Valkyrie V2) | MB |
|---|---:|
| Tekstury wbudowane | 10,17 |
| Geometria (POS+NORMAL+UV+indeksy) | 1,60 |
| Animacje (7 klipów) | 0,39 |
| Reszta binarki/JSON | ~1,7 |

Wnioski dla 25 wariantów: naiwne kopiowanie = ~390 MB. Przy współdzieleniu animacji (te same
klipy, 0,39 MB raz na bohatera zamiast per wariant) i tekstur bazowych oszczędność dotyczy
głównie tekstur: wariant rasowy powinien wnosić tylko własne mapy skóry/twarzy/ornamentów
(szacunkowo 2–4 MB) + własne siatki głowy/sylwetki (~1–2 MB) → rząd 75–150 MB łącznie
dla 25 wariantów. Dokładny budżet do zweryfikowania na pilocie w D28.3; kompresja (Draco/KTX2)
osobną decyzją z walidacją wsparcia.

## 11. Zmodyfikowane pliki

- `game/sparkAssets.ts` — resolver rasowy + loader manifestu wyglądu.
- `game/draft.ts` — `raceId` w stanie draftu (`setPendingRace`, AI = human).
- `game/types.ts` — opcjonalne `Entity.raceId` (addytywne, bez wpływu na protokół).
- `HeroSelect.tsx` — selektor rasy + przekazanie do podglądu.
- `UnitModels.tsx` — `ChampionModel`/`useSparkModel` z `raceId`.
- `GameCanvas.tsx`, `App.tsx` — przekazanie `raceId` encji lokalnego gracza (practice).
- `tools/spark/validate.mjs` — walidacja manifestów wyglądu (`--appearances`).
- `public/assets/spark/manifest/appearances.json` — pilotażowy manifest (1 validated, 4 planned).
- `Assets/AetherGame/AppearanceResolver.cs`, `HeroView.cs` — resolver ścieżek Unity.
- `tests/aether-appearance-test.mts`, `Assets/Tests/AppearanceResolverTests.cs` — testy.
- Bez zmian: modele Valkyrii, backend, gameplay, pozostałe assety.

## 12. Ryzyka i ograniczenia

- Warianty rasowe poza ludzkim **nie istnieją jako assety** (sloty `planned`) — resolver
  celowo cofa się do człowieka; nie prezentowano ich jako gotowych.
- Proporcje rasowe wymagają wariantowych transformacji kości w eksporcie (nie samego recoloru)
  — do zweryfikowania na pilocie D28.3: czy współdzielone klipy zachowują kontakt stóp
  przy przeskalowanych segmentach.
- Rozmiar tekstur dominuje; bez współdzielenia/kompresji 25 wariantów jest nieosiągalne.
- Multiplayer: `raceId` nie jest częścią kontraktu sieciowego w tym etapie (tylko practice/local);
  synchronizacja rasy między graczami wymaga osobnego addytywnego pola protokołu (decyzja później).

## 13. Status

**PARTIAL.** Pipeline pilotażowy działa end-to-end dla Valkyrii (manifest → walidator →
resolver web/Unity → wybór w drafcie i podglądzie), a jedyny istniejący asset
(`valkyrie-human`) przechodzi pełną walidację; testy automatyczne zielone
(web 15 kontroli, draft PASS, lint PASS, Unity EditMode 4/4). Brakuje jeszcze:
assetów pozostałych ras (świadomie poza zakresem), synchronizacji `raceId` w multiplayerze
oraz decyzji o kompresji — dlatego nie PASS.
