# D28.0 — Hero & Race System Audit

> **Projekt lokalny:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Etap:** wyłącznie audyt. Nie zmieniono kodu ani assetów; jedynym zapisanym plikiem jest ten raport.
> **Status końcowy: PARTIAL** (audyt kompletny w zakresie kodu/danych; elementy oznaczone
> NOT VERIFIED tam, gdzie nie da się ich potwierdzić statycznie).

---

## 1. Pełny roster bohaterów

Źródła prawdy: `game/types.ts` (`HEROES`, `HeroClass`), `game/heroData.ts` (umiejętności, meta, skiny),
`game/abilityDefs.ts` (kontrakt animacji/VFX).

| ID | Klasa | Rola preferowana | Trudność | Q | W | E | R |
|---|---|---|---|---|---|---|---|
| `valkyrie` | Warrior | Top | 1 | Shield Dash (dash) | Iron Will (tarcza) | Rift Step (blink) | Valkyrie's Wrath (AoE knockup) |
| `ignis` | Mage | Mid | 2 | Fireball (skillshot) | Flame Shield (tarcza) | Blink | Inferno (AoE slow) |
| `shadow` | Assassin | Jungle | 3 | Shuriken Throw (spowolnienie) | Shadow Focus (mana/CD) | Shadow Dash | Assassinate (blink-strike) |
| `titan` | Tank | Support | 1 | Ground Slam (self-AoE) | Iron Skin (tarcza) | Charge (root) | Earthquake (stun AoE) |
| `hawk` | Ranger | ADC | 2 | Longshot (strzała) | Eagle Eye (buff) | Vault (backdash) | Rain of Arrows (AoE slow) |

Statystyki bazowe, koszty many i cooldowny: `HEROES` w `game/types.ts` (nie zmieniane przez rasy).
Umiejętności wykonawcze (executor) i ich kanały animacji/VFX: `game/abilityDefs.ts`
(`ABILITY_ANIM`: per bohater sloty `q/w/e/r`, np. valkyrie `valk-slash/shield-ring/valk-burst/valk-rune`).

## 2. Status modeli każdego bohatera

### 2.1 Web (Three.js) — `UnitModels.ChampionModel`

| Bohater | Model | Stan |
|---|---|---|
| Valkyrie | GLB rig | **Dostarczony** — domyślnie `public/models/valkyrie.glb` (Quaternius, 6 424 tri, 24 animacje, 0 tekstur); opcjonalny override `valkyrie-v2.glb` (RFA, patrz §3) tylko gdy manifest `validated` + opt-in `aether.spark=1` + sonda HEAD przejdzie |
| Ignis | — | **Placeholder**: dodecahedron klasy Mage (`UnitModels.tsx:375`) |
| Shadow | — | **Placeholder**: tetrahedron klasy Assassin (`UnitModels.tsx:381`) |
| Titan | — | **Placeholder**: cylinder klasy Tank (`UnitModels.tsx:386`) |
| Hawk | — | **Placeholder**: cone klasy Ranger (`UnitModels.tsx:391`) |

Skiny webowe: 3 per bohater to wyłącznie **tint RGB** (`heroSkins`), pola `modelUrl` są puste
(rezerwowane) — żadne warianty rasowe nie istnieją.

### 2.2 Unity — `EntityViews.cs`

| Bohater | Model | Stan |
|---|---|---|
| Valkyrie (lokalny gracz) | RFA FBX (`Heroes/Valkyrie/RFA_Model`) przez `HeroView.TrySpawn` | **Dostarczony** (tylko własna postać; gracze zdalni i reszta rosteru: kapsuła `PrimitiveType.Capsule`) |
| Ignis, Shadow, Titan, Hawk | — | **Placeholder**: kapsuły (`EntityViews.cs:143`) |
| Wszyscy (lokalni poza Valkyrią) | kapsuły | brak modeli bohaterów w kliencie natywnym |

Scena `HeroPresentation` (poza zakresem builda) pokazuje wyłącznie Valkyrię.

## 3. Status Valkyrie V2 (model referencyjny)

- **Źródło:** pakiet licencjonowany Asset Store #184801 „Female Warrior Assassin” (RetroStyle Games),
  licencja Standard EULA; w repo git katalog jest **gitignored** (prywatna instalacja przez
  `AetherRift-PrivateAssets/tools/install.ps1`) — czysto klon repo nie zawiera plików źródłowych.
- **GLB** (`public/assets/spark/imported/valkyrie-v2.glb`, 15,6 MB): 59 303 trójkąty, 5 materiałów,
  18 tekstur wbudowanych, status manifestu `validated`, checksum SHA-256 w manifeście.
- **FBX (Unity):** `RFA_Model.fbx` (5,8 MB) + 19 klipów animacji (≈1,1–1,8 MB każdy, w tym 8 kierunków biegu);
  tekstury TGA 18 (głównie 1024², dwie 2048²); 5 materiałów na shaderze Standard (workflow specular).
- **Rig:** 108 kości (UE naming: `spine_01`, `Chest`, `Head`, `Wrist.R/L`, twisty ramion itd.);
  eksport GLB przez `unity/SparkExporter` (`SparkExport.cs`) remapuje kości na kontrakt Aether
  (`Wrist.R/L, LowerArm.*, Shoulder.*, LowerLeg.*, Chest, Head` — `validate.mjs REQUIRED_MOUNT_BONES`).
- **Animacje w GLB:** Idle_Sword, Walk, Run, Attack_Sword_Slash, Death, HitRecieve, Victory_Wave (7).
- **Unity Playables:** 6 stanów (Idle/Run/Attack/Death/Hit/Victory) mapowanych po tokenach nazw plików
  (`HeroView.PickClip`); priorytet death > attack > hit > run > idle lustrzany z webem.
- **Nienaruszona:** usunięcie/nadpisanie Valkyrie jest wyłączone decyzją projektową (ten audyt niczego nie rusza).
- **Wariacje rasowe:** brak — kredo „default” = oryginalny model; tinty skinów to tylko mnożniki koloru.

## 4. Braki w modelach, animacjach i teksturach

**Modele:** 4 z 5 bohaterów nie mają modeli w żadnym z klientów (Ignis, Shadow, Titan, Hawk —
placeholdery prymitywowe). Brak wariantów rasowych dla każdego bohatera.

**Animacje:** webowy `CharacterRig` wymaga zestawu ClipSet (idle/walk/run/attack/death/cast/hit/roll/victory)
z fallbackami po nazwach; dla nowych bohaterów klipy nie istnieją. Dla Valkyrii V2 brakuje formalnie
klipów `cast` i `roll` w eksporcie GLB (web podstawia fallbacki; Unity nie używa cast/roll).

**Tekstury/materiały:** Valkyrie V2 ma pełny zestaw TGA (base/normal/specular/AO). Pozostali bohaterowie:
brak tekstur. Materiały GLB są klasyfikowane regułami `glbFinish` (nazwy materiałów → roughness/metalness),
więc nowe modele muszą trzymać nazewnictwo materiałów zgodne z tą tabelą albo ją rozszerzyć.

**Rigging:** kontrakt kości mount (`validate.mjs`) jest wymogiem walidatora dla override'ów Spark;
grafty webowe (`CharacterRig`/`UnitModels`) są zaczepiane po nazwach kości (`Wrist.R`, `Chest`, `Head`…)
i zakładają obecność tych kości o tych nazwach.

## 5. Architektura pięciu ras — projekt

### 5.1 Model danych (propozycja, bez zmian kodu teraz)

```
Hero (id: valkyrie|ignis|shadow|titan|hawk) + Race (human|elf|dwarf|orc|astral)
  = Appearance { rig, modelGlb, textures, equipmentVariants, materials }
```

- `raceId` jako pole addytywne w draft/identify (`server.ts` ma już wzór `skinId/role`
  walidowany po stronie serwera) — **bez wpływu na gameplay**: hitbox, collider, zasięg i prędkość
  bez zmian (odchylenia sylwetki mieszczą się w obecnym colliderze; wzrost kości tylko wizualny).
- Wybór rasy jest opcjonalny i niezależny od skinów (tinty skinów pozostają warstwą kolorystyczną).

### 5.2 Rekomendowany wspólny system

- **Rig:** jeden szkielet humanoidalny na bohatera (108 kości Valkyrii jako wzorzec kontraktu)
  współdzielony przez 5 wariantów rasowych tego bohatera — te same animacje (retarget 1:1),
  te same grafty (miecz/tarcza na tych samych kościach). Różnice rasowe realizowane jako:
  osobne meshe głowy/twarzy/uszu, sylwetka (morfing kości/szkieletu w eksporcie), materiały i ornamenty.
- **GLB:** jeden asset per (bohater, rasa) w `public/assets/spark/imported/`
  (np. `valkyrie-elf.glb`), generowane eksportem `SparkExporter` z profilu RFA -
  bez nowych generatorów, zgodnie z istniejącym pipeline'em.
- **Materiały/tekstury:** rodziny materiałów per rasa (skóra, ornament złoty/cyan, tkaniny) jako
  osobne zestawy tekstur; wspólne zestawy pancerza bohatera dziedziczone z bazy, podmieniane
  tylko fragmenty rasowe (twarz, uszy, ramiona/hełm, płaszcz, dodatki).
- **Manifesty:** istniejący manifest Spark (`category: characters`, `heroId`, `assetVersion`,
  `checksum`) rozszerzony o pole `raceId`; walidator bez zmian kontraktu (dopisanie pola).

### 5.3 Warianty wyposażenia

Warianty rasowe zmieniają jedynie warstwę wizualną akcesoriów (zdobienia, hełmy, kaptury,
symbolika) — sloty mount (kości) te same, sloty broni/te same grafty co dziś. Bez nowych
przedmiotów gameplayowych.

## 6. Plan pięciu wariantów każdego bohatera

Dla każdego z 5 bohaterów (łącznie 25 kombinacji) definiować w manifeście:

| Wariant | Zmiana wizualna (definicja, nie kanon fabularny) | Współdzielone |
|---|---|---|
| Human | bazowa sylwetka i twarz bohatera | rig, animacje, sloty |
| Elf | smuklejsza sylwetka, długie uszy, delikatniejsze черты twarzy | rig, animacje, sloty |
| Dwarf | niższa, mocniejsza sylwetka, broda/hełm | rig, animacje, sloty |
| Orc | masywniejsza sylwetka, szczęka/kły | rig, animacje, sloty |
| Astral | eteryczne akcenty (emoji glow/ornamenty cyan), bez zmiany hitboxa | rig, animacje, sloty |

Kanon fabularny (historia, ojczyzna, kultura, heraldyka każdego ludu) **nie jest wymyślany
w D28.0** - §8 definiuje tylko szkielet dokumentacji.

## 7. Proponowany pipeline GLB

1. Model źródłowy bohatera (FBX/pakiet) w Unity → `SparkExporter` (profil RFA: remap kości
   na kontrakt, podmiana klipów, walidacja) → GLB do `public/assets/spark/imported/`.
2. Walidacja `tools/spark/validate.mjs` (mount bones, klipy bojowe, rozmiary, checksum).
3. Manifest Spark: wpis `category: characters`, `heroId`, dodane `raceId`, status `validated`.
4. Web: `sparkModelFor(heroId, manifest)` wybiera wariant po `raceId` (rozszerzenie
   istniejącego resolvera, wzór `<heroId>-<raceId>`); Unity: `Resources.Load` odpowiednika.
5. Bez nowych zależności (GLTFLoader z pakietu three, istniejący exporter).

## 8. Integracja Unity

- `HeroView.TrySpawn` ładuje dziś `Heroes/Valkyrie/RFA_Model` + klipy z `Heroes/Valkyrie`.
  Wariant rasowy = osobny prefabs/model pod `Heroes/<Hero>/<Race>/…`, wybierany po `raceId`
  z encji (pole do dodania w DTO - osobny etap, D28.1+).
- Pozostali bohaterowie: zastąpienie kapsuł modelami po dostarczeniu pakietów bohatera
  (każdy bohater osobno, zaczynając od jednego - pilota).
- Bez migracji RP; materiały Standard z mapami specular jak dziś lub metallic po konwersji
  (decyzja per pakiet, bez wymuszania).

## 9. Integracja Three.js

- `CharacterRig` (klon szkieletu, crossfade, grafty po kościach) jest gotowy na dowolny GLB
  o kontrakcie kości: warianty rasowe podmieniane przez URL modelu.
- `ChampionModel`/`useSparkModel` dziś rozróżniają tylko valkyrie; rozszerzenie o `raceId`
  w resolverze i przekazanie do encji - proponowane w D28.1+.
- Skiny tintowe pozostają osobną warstwą (nie zastępują ras).

## 10. Projekt ekranu wyboru rasy i bohatera

Propozycja układu (bez implementacji teraz), na bazie istniejącego `HeroSelect.tsx` (draft z rolami
i skinami):

```
[ Wybierz bohatera ]            [ Wybierz rasę ]
  Valkyrie  Ignis ...             Ludzie  Elfy  Krasnoludy  Orkowie  Astralni
        ↕ preview 3D (WYSIWYG: ten sam model co w meczu) ↕
[ Rola ] [ Skin (tint) ]
```

- Wybór rasy po wyborze bohatera, nad podglądem 3D bohatera (podgląd pokazuje wybrany wariant —
  spójnie z zasadą „select screen shows exactly the in-match model” z `UnitModels`).
- Rasa jest wyborem wizualnym/lore'owym: nie blokuje draftu, nie zależy od roli ani bohatera
  przeciwnika.
- Kontynuacja draftu netcode: pole `raceId` analogicznie do `skinId/role` (walidacja serwera).

## 11. Struktura przyszłego World Lore

Proponowany szkielet (bez treści kanonicznej):

```
docs/lore/HEROES.md            (rejestry bohaterów - generowane z danych gry)
docs/lore/RACES.md             (spis ras)
docs/lore/races/ludzie.md      (historia, ojczyzna, kultura, architektura, heraldyka, wydarzenia)
docs/lore/races/elfy.md
docs/lore/races/krasnoludy.md
docs/lore/races/orkowie.md
docs/lore/races/astralni.md
docs/lore/timeline.md          (oś czasu)
```

Każdy plik rasy: te same nagłówki sekcji (historia, ojczyzna i mapa, kultura i tradycje,
architektura, symbole i heraldyka, ważne wydarzenia). Treści uzupełniane osobno, nie w D28.x
jako kod.

## 12. Plan realizacji D28.1–D28.6

| Etap | Zakres |
|---|---|
| D28.1 | Kontrakt: `raceId` w draft/encjach (web+serwer+Unity DTO), resolver manifestu per rasa; bez nowych modeli (fallback do bazowych GLB) |
| D28.2 | Pilotaż: pełny zestaw rasowy dla Valkyrii (5 wariantów GLB z jednego riggu) + walidacja i pomiary |
| D28.3 | Pozostali bohaterowie: modele bazowe Ignis/Shadow/Titan/Hawk w stylu Valkyrii (każdy osobno, z rigami kontraktowymi) |
| D28.4 | Warianty rasowe pozostałych bohaterów (4×5) wg receptury z pilotażu |
| D28.5 | Ekran wyboru bohatera + rasy (web i Unity), World Lore (szkielety treści) |
| D28.6 | Optymalizacja i regresja: LOD/kompresja/Draco (jeśli potrzebne), czasy ładowania, limity draw calls; domykanie paritetu |

## 13. Ryzyka wydajnościowe i optymalizacji

- **Rozmiar:** Valkyrie V2 = 15,6 MB GLB + ~100 MB surowych TGA w Unity. 25 wariantów naiwnie
  kopiowanych = rząd 390 MB GLB — niedopuszczalne. Wymaga dzielenia riggu/animacji i tekstur
  (warianty różnią się tylko siatkami głowy/wyposażenia i mapami), ewentualnie Draco/KTX2
  (decyzja osobna, z walidacją wsparcia w obu klientach). Obecny manifest i Spark nie kompresują.
- **Draw calls:** każdy wariant to osobny materiał/siatka; instancjonowanie draftu/meczu 1:1
  z encjami (bez zmian) — ryzyko umiarkowane przy 1 widoku na gracza.
- **Pamięć GPU:** tekstury 1024²/2048² per wariant (skóra/pancerz) — wspólne zestawy per bohater
  ograniczają VRAM; race-only mapy małe.
- **Ładowanie:** preload w `useSparkModel` + sonda HEAD — przy 25 assetach potrzebne leniwe
  ładowanie tylko wybranego wariantu (nie wszystkich).
- **LOD:** brak obecnie; dla modeli 60k tri rozważyć LOD1 dla widoków oddalonych
  (draft preview jest bliski, mecz jest oddalony MOBA-wise).

## 14. Zbadane pliki

`game/types.ts`, `game/heroData.ts`, `game/abilityDefs.ts`, `game/sparkAssets.ts`,
`game/materials.ts`; `UnitModels.tsx`, `CharacterRig.tsx`, `HeroSelect.tsx`,
`components/three-compat/GLTF.ts`; `public/models/SOURCES.md`,
`public/assets/spark/manifest/manifest.json`, `public/assets/spark/SOURCES.md`;
`Assets/AetherGame/HeroView.cs`, `EntityViews.cs`, `ShopCatalog.cs`,
`HeroPresentationRig.cs`, `HeroPresentationPreview.cs`;
`tools/spark/validate.mjs`, `unity/SparkExporter/Editor/SparkExport.cs`, `server.ts` (draft);
GLB introspekcja: valkyrie.glb, valkyrie-v2.glb, melee.glb, ranged.glb, boss.glb.
Stan repo w chwili audytu: gałąź `d27-environment`, 40 M / 66 ?? (Twoje niezatwierdzone zmiany
zachowane; audyt ich nie dotknął) - repozytorium **nie zostało zmodyfikowane** poza tym raportem.

## 15. Status końcowy

**PARTIAL.** Audyt rosteru, modeli, animacji, rigów, materiałów i pipeline'u został wykonany
w całości na rzeczywistych plikach; rekomendacje (architektura ras, pipeline GLB, ekran wyboru,
World Lore, plan D28.1–D28.6) są udokumentowane powyżej. Elementy oznaczone NOT VERIFIED:
brakujące modele 4 bohaterów (nie istnieją — placeholdery), kanon fabularny ras (celowo pusty).
Żaden model ani kod nie został zmieniony.
