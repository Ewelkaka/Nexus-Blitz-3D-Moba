# D28.1 — Character Art Bible

> **Projekt:** `C:\Users\eweli\Aether-Rift-Backups\pre-stitch` (gałąź `d27-environment`)
> **Etap:** wyłącznie dokumentowy. Nie utworzono modeli, nie zmieniono kodu ani assetów gry.
> **Podstawa:** `docs/D28_0_HERO_RACE_SYSTEM_AUDIT.md`, `game/types.ts`, `game/heroData.ts`,
> `game/abilityDefs.ts`, zasoby Valkyrie V2 (`public/assets/spark/imported/valkyrie-v2.glb`,
> `Assets/Resources/Heroes/Valkyrie/` — pakiet licencjonowany, gitignored).

---

## 1. Standard graficzny (wzorzec: Valkyrie V2)

Wszystkie postacie docelowe mają dorównywać jakościowo Valkyrie V2 — jedynemu modelowi
referencyjnemu w repo (59 303 trójkąty, 5 materiałów, 18 tekstur, 108 kości, stylizowane
fantasy 3D MOBA: szczegółowy pancerz płytowy, złoto i błękit zdobień, miecz i tarcza,
dopracowana twarz i sylwetka).

Zasady bezwzględne dla każdego wariantu:

- **Zakazane:** low-poly bryły i placeholdery jako modele docelowe, minimalistyczne uproszczenia,
  zwykły recolor jako „wariant rasowy", kopiowanie bohaterów z innych gier, styl Mantra,
  przypadkowe mieszanie stylów między bohaterami.
- **Wymagane:** bogate materiały i tekstury (mapy albedo/normal/specular lub metallic/roughness
  per część ciała), charakterystyczna sylwetka czytelna z dystansu MOBA, broń i wyposażenie
  dopracowane w tej samej skali detali co Valkyria.
- **Rasa ≠ recolor:** wariant rasowy zmienia anatomię (siatka głowy/sylwetki), cechy twarzy
  i skóry, ornamentykę pancerza i detale wyposażenia. Zmiana samego tintu jest skin'em
  (istniejący mechanizm), nie rasą.

## 2. Charakterystyka pięciu ras

Nazwy oficjalne (niezmienne): **Ludzie, Elfy, Krasnoludy, Orkowie, Astralni**.
Rasa jest niezależna od bohatera; zmienia wyłącznie wygląd (anatomia, twarz, skóra, pancerz,
ornamenty, detale wyposażenia). Nie zmienia: umiejętności QWER, statystyk, balansu, klasy,
`id` bohatera, hitboxów i colliderów.

### 2.1 Ludzie (human)

- **Anatomia/proporcje:** bazowy wzrost ~1,0 (jednostka normalizacji riggu); proporcje
  heroiczne lekko podwyższone (Valkyrie V2 jest wzorcem proporcji ludzkich).
- **Twarz/oczy/uszy/skóra/włosy:** ludzkie rysy, uszy normalne; skóra w naturalnych odcieniach
  (zakres tonów z tekstur Valkyrii: jasne do oliwkowych), włosy modelowane (jak włosy Valkyrii).
- **Pancerz i wyposażenie:** pełne zbroje zależne od klasy bohatera; ornamenty złote
  (`#c8aa6e` / `#f0e6d2`) i błękitne (`#00e5ff` akcenty) spójne z Valkyrią.
- **Broń:** broń bohatera w ludzkiej technologii (stal/zdobienia jak u Valkyrii).
- **Materiały:** skóra matowa, płyty metaliczne (metalness wg tabeli finish), tkaniny na ramionach/pelerynach.
- **Symbole:** ośmiokątny znak Rift (logo gry) jako motyw zdobniczy.
- **Paleta:** granat tła `#040e22`/`#081327`, złoto, błękit drużyny.
- **Rozpoznawalność:** „człowiek" = referencyjny punkt skali wszystkich ras.

### 2.2 Elfy (elf)

- **Anatomia/proporcje:** wzrost ~1,08; sylwetka smuklejsza, dłuższe kończyny, węższe ramiona.
- **Twarz/oczy/uszy/skóra/włosy:** wydłużone, spiczaste uszy; delikatniejsze rysy, węższa szczęka;
  skóra jaśniejsza i gładsza; włosy dłuższe, często zebrane (plecione/spływające).
- **Pancerz i wyposażenie:** smuklejsze, warstwowe płyty i łuski; ornament roślinny/lewitujący,
  akcenty turkusu `#0ac8b9` i złota `#f0e6d2`.
- **Broń:** smuklejsza, bardziej zdobiona wersja broni bohatera (cieńsza klinga/łuk, inkrustacje).
- **Materiały:** skóra jedwabista (niska roughness), metal lekki (wysokie envMapIntensity), tkaniny zwiewne.
- **Symbole:** liść/łuk księżyca jako motyw; **Paleta:** turkus + jasne złoto na ciemniejszym granacie.
- **Rozpoznawalność:** uszy + smukłość + zwiewne warstwy.

### 2.3 Krasnoludy (dwarf)

- **Anatomia/proporcje:** wzrost ~0,78; masywna budowa: szerokie barki i klatka, krótkie, grube kończyny.
- **Twarz/oczy/uszy/skóra/włosy:** mocna szczęka, gęsta broda (siatka włosów, nie tekstura płaska),
  uszy lekko zaostrzone przy kościach policzkowych; skóra odporna, ciemniejsza/zaczerwieniona.
- **Pancerz i wyposażenie:** ciężkie, warstwowe płyty z nitami i pasami; symbole kowalskie/runiczne;
  złoto ciemniejsze (`#c8aa6e` matowe) + głęboki błękit.
- **Broń:** masywniejsza, krótsza wersja broni (grubsza klinga, duży młot/głownia u tanków).
- **Materiały:** metal kuty (wysoka roughness na krawędziach), skóra twarda, kamień w ornamentach.
- **Rozpoznawalność:** niska, szeroka sylwetka; broda i hełm charakterystyczne.

### 2.4 Orkowie (orc)

- **Anatomia/proporcje:** wzrost ~1,12; bardzo szerokie barki, długie ramiona, masywne przedramiona.
- **Twarz/oczy/uszy/skóra/włosy:** wystająca szczęka, kły dolne, zmarszczenia czoła; uszy małe;
  skóra zielonkawa/oliwkowa o różnym stopniu nasycenia; włosy krótkie/ogolone lub związane.
- **Pancerz i wyposażenie:** ciężkie płyty z kolcami i pasami wojennymi; symbole plemienne geometryczne;
  kość i ciemny metal z akcentami czerwieni `#e84057`.
- **Broń:** brutalniejsza wersja broni bohatera (szersza klinga, kolce, łańcuchy).
- **Materiały:** skóra szorstka (wysoka roughness), metal ciemny, kość matowa.
- **Rozpoznawalność:** szczęka + kły + masywne ramiona.

### 2.5 Astralni (astral)

- **Anatomia/proporcje:** wzrost ~1,05; sylwetka wydłużona, „eteryczna" — mniejsze obciążenie masy,
  lekko wydłużone kończyny, prostej, nienaturalnie spokojnej postawy (animacje te same, postawa bazowa inna).
- **Twarz/oczy/uszy/skóra/włosy:** gładkie, niemal jednolite rysy; oczy w pełni świecące
  (cyan `#00e5ff` — emisja), uszy długie i cienkie; skóra błękitnawa/księżycowa, włosy jak świetliste pasma
  lub ich brak (płynna materia) zależnie od bohatera.
- **Pancerz i wyposażenie:** ornamenty świetlne (runy cyan/turkus), elementy półprzezroczyste
  jedynie efektowo (bez zmiany hitboxa), ciemnogranatowe płyty `#081327`.
- **Broń:** ta sama broń bohatera z świetlnymi inkrustacjami (emisja cyan) — bez zmiany collidera.
- **Materiały:** skóra satynowa (niska roughness), metal ciemnoniebieski, emisja cyan umiarkowana
  (klasa emisji jak crystalGlow, nieprzesadzona).
- **Rozpoznawalność:** świecące oczy + błękitna skóra + świetlne ornamenty.

## 3. Karty pięciu bohaterów

Dane gameplayowe (nazwa/klasa/rola/stats) pochodzą wprost z `game/types.ts` i `game/heroData.ts`
— poniżej wyłącznie warstwa wizualna. **Żadna karta nie zmienia gameplayu.**

| | Valkyrie | Ignis | Shadow | Titan | Hawk |
|---|---|---|---|---|---|
| Klasa / rola | Warrior / Top | Mage / Mid | Assassin / Jungle | Tank / Support | Ranger / ADC |
| Kolor tożsamości | `#ef4444` | `#f97316` | `#8b5cf6` | `#64748b` | `#10b981` |
| Sylwetka bazowa | heroiczna, atletyczna (model V2) | smukła, lekka budowa maga | szczupła, zwinna | masywna, „żywa forteca" | lekka, zwinna łuczniczka/zwiadowczyni |
| Twarz | pełna, modelowana (V2) | do zaprojektowania: silny makijaż/znaki ognia | kaptur, częściowo zakryta | kamienna twarz o słabych rysach | bystre spojrzenie, akcenty sokole |
| Pancerz | złoto + błękit, tarcza z emblematem Rift | szaty ember, amulet płomienia | skórzany+materiałowy garnitur cienia | kamień + płyty, żywe pęknięcia | skóra zwiadowcy, peleryna |
| Broń | miecz + tarcza (grafty) | kostur/ognisty fokus | sztylety/shuriken | masywna pięść/młot | łuk |
| Animacje (VFX profile) | valk-slash/shield-ring/valk-burst/valk-rune | generic-burst + shield-ring | generic-burst (W: none) | generic-burst + shield-ring | generic-burst (W: none) |
| Rola wizualna | frontline fighter | burst mage | flank assassin | protective shield | sustained damage |

Elementy wspólne dla wszystkich bohaterów (niezależne od rasy): bronie klasy, sloty graftów
(kości: `Wrist.R/L`, `LowerArm.*`, `Chest`, `Head`, `Shoulder.*`, `LowerLeg.*`), schemat
umiejętności QWER i ich profile VFX/animacji, collider i zasięg ataku.

## 4. Macierz 25 wariantów (Hero × Race)

Legenda: **B** = bazowy wygląd bohatera; opis każdej komórki to różnice wizualne wyłącznie.
Wszystkie komórki: ten sam rig/animacje/sloty co bohater bazowy; różni się siatka głowy/sylwetki,
materiały i ornamenty.

### Valkyrie (Warrior)
- **Ludzie:** bazowa Valkyria V2 bez zmian (model referencyjny).
- **Elf:** smuklejsza sylwetka, długie uszy, zebrane włosy, lżejsze warstwy pancerza, turkusowe inkrustacje.
- **Krasnolud:** niższa i szersza, broda/hełm, cięższe płyty z nitami, krótszy masywny miecz.
- **Ork:** masywne ramiona, dolne kły, ciemna stal z kolcami, czerwone akcenty bojowe.
- **Astral:** błękitna skóra, świecące oczy cyan, świetlne runy na tarczy, ciemnogranatowe płyty.

### Ignis (Mage)
- **Ludzie:** emberowe szaty, amulet płomienia, kostur z ognisty fokus.
- **Elf:** zwiewne warstwy, ornament roślinny, smukły kostur z bursztynową kulą turkusu.
- **Krasnolud:** cięższa szata/napierśnik kowalski, grubszy kostur, runy kuźni.
- **Ork:** plemienne barwy skóry i futra, prymitywny topór-kostur, kościane paciorki.
- **Astral:** szata z żywym światłem ognia cyan, oczy świecące, fokus jako kryształ energii.

### Shadow (Assassin)
- **Ludzie:** kaptur i skóra, sztylety, fioletowy akcent cienia.
- **Elf:** smuklejszy kaptur, długie uszy nad kapturem, delikatniejsze sztylety z inkrustacją.
- **Krasnolud:** krótszy, masywniejszy, skórzany pancerz z nitami, szerokie ostrza.
- **Ork:** odkryte ramiona, kolczaste napierśniki, szerokie klingi wojenne.
- **Astral:** połyskująca skóra, kaptur półprzezroczysty efektowo, sztylety z cyan-glow krawędzią.

### Titan (Tank)
- **Ludzie:** kamienno-płytowa sylwetka „żywej fortecy", masywny młot.
- **Elf:** smuklejszy kamień/lżejsze płyty, długa broń drzewcowa zamiast młota (wizualnie).
- **Krasnolud:** najniższy i najszerszy, hełm kowalski, gigantyczny młot z runami.
- **Ork:** kościane napierśniki, kolce, młot toporowy.
- **Astral:** kamień z żyłami cyan światła, pięść energetyczna (glow), ciemnogranatowe płyty.

### Hawk (Ranger)
- **Ludzie:** skóra zwiadowcy, peleryna, długi łuk, sokole pióro.
- **Elf:** smuklejszy łucznik, długie uszy, warstwowa peleryna, łuk zdobiony liśćmi.
- **Krasnolud:** masywniejszy, krótszy łuk/siekiera, skórzany pancerz z futrem.
- **Ork:** plemienny łuk z kości, futrzany kołnierz, malowania twarzy.
- **Astral:** świetliste strzały (glow cyan), peleryna półprzezroczysta efektowo,
  oczy świecące, łuk z kryształowych segmentów.

> Macierz jest **projektowa**: żaden wariant poza bazową Valkyrią nie istnieje jako asset
> (NOT VERIFIED dla wyprodukowania — patrz §10).

## 5. Standard modeli 3D

- Format międzyklientowy: **GLB** (web native; Unity importuje GLB/FBX — decyzja per pakiet bohatera,
  preferowany eksport GLB z profilu RFA, jak dziś dla Valkyrii).
- **Rig:** jeden szkielet per bohater, kontrakt kości `validate.mjs` (`Wrist.R/L, LowerArm.L/R,
  Shoulder.L/R, LowerLeg.L/R, Chest, Head`) — warianty rasowe dziedziczą rig i animacje 1:1
  (retarget przez eksport, bez nowych klipów).
- **Animacje:** wspólny zestaw per bohater (idle/walk/run/attack/death/cast/hit/roll/victory
  wg `CharacterRig.ClipSet`); warianty rasowe nie dostają osobnych klipów w pierwszym etapie.
- **Siatki:** osobne dla różnic anatomicznych (głowa/twarz/uszy, sylwetka, dłonie/stopy),
  wspólne dla korpusu/pancerza bazowego, ile się da.
- **UV/PBR:** UV w [0,1] (anat. parts), tangent-space normalne; zestawy albedo/normal/roughness
  (Unity specular workflow lub konwersja do metallic — decyzja per pakiet, patrz §12).
- **LOD:** brak obecnie; wymagany próg ponownej oceny >5k tri/model (D28.6).
- **Walidacja:** `validate.mjs` (mount bones, klipy bojowe, checksum, status `validated`)
  oraz manifest Spark z polem `raceId` (propozycja w D28.0 §5.2).

## 6. Rigi i animacje

- Kontrakt mount kości jak wyżej; grafty zaczepiane po nazwach (`Wrist.R` = broń, `LowerArm.L` = tarcza,
  `Chest` = napierśnik itd.) — warianty rasowe zachowują nazwy i sloty.
- Skala wysokości: normalizacja do docelowej wysokości bohatera w obu klientach
  (jak dziś: web normalizuje feet-at-0, Unity skaluje do czytelnej wysokości MOBA).
- Proporcje rasowe realizowane jako osobne siatki/szkielety eksportowane wariantowo,
  animacje współdzielone (przenoszone 1:1, bez retargetu runtime).

## 7. Materiały i tekstury

- Rodziny materiałów per rasa: skóra (odcień + roughness), ornament metaliczny
  (złoto `#c8aa6e` / jasne złoto `#f0e6d2` dla Ludzi i Elfów; ciemne żelazo i kość dla Orków;
  matowe złoto kowalskie dla Krasnoludów; ciemnogranatowy metal + emisja cyan `#00e5ff`
  i turkus `#0ac8b9` dla Astralnych), tkaniny neutralne.
- Czerwień `#e84057` jako akcent bojowy (Orkowie; drużynowe elementy poza rasą).
- Współdzielenie: tekstury pancerza bazowego bohatera wspólne dla ras (podmieniane tylko mapy
  skóry/twarzy i ornamentów) — warunek ekonomii rozmiaru (§9).

## 8. Integracja Unity i Three.js

- Unity: `HeroView`-style loader per (bohater, rasa) z `Resources`, ten sam rig,
  materiały Standard (Built-in RP). Wybór wariantu po `raceId` z encji (pole addytywne DTO).
- Web: `sparkModelFor(heroId, manifest, raceId)` wybiera GLB `<heroId>-<raceId>`;
  fallback do bazowego GLB bohatera; grafty i tinty skinów bez zmian.
- Kontrakty sieciowe: `raceId` analogicznie do istniejącego, walidowanego `skinId/role`
  (rozszerzenie addytywne, bez wpływu na gameplay) — szczegóły w D28.1 decyzji §12.

## 9. Optymalizacja

- **Ryzyko rozmiaru:** naiwne 25× GLB Valkyrii ≈ 390 MB — niedopuszczalne. Wymagane:
  współdzielenie riggu/animacji/tekstur bazowych, osobne tylko siatki i mapy rasowe,
  docelowo kompresja (Draco/KTX2 — decyzja w D28.6, z walidacją wsparcia w obu klientach).
- Budżet na wariant docelowy: ≤ ~20 MB GLB (łącznie ~500 MB dla 25 — nadal dużo;
  realistyczny cel po kompresji i współdzieleniu: ≤ 150 MB wszystkich wariantów).
- Leniwe ładowanie: klient ładuje tylko wybrany wariant bohatera (nie wszystkie 25);
  podgląd draftu i mecz to ten sam asset (WYSIWYG już dziś).
- Limity z `PERFORMANCE_BUDGET.md` bez zmian; draw calls per postać jak dziś
  (`CharacterRig` + grafty).

## 10. Struktura World Lore

Proponowana (nie utworzona w tym etapie - wyłącznie dokumentowa decyzja §12):

```
docs/lore/HEROES.md            (rejestr bohaterów, generowany z danych gry)
docs/lore/RACES.md             (spis ras i nawigacja)
docs/lore/races/ludzie.md      (historia, ojczyzna i mapa, kultura i tradycje,
docs/lore/races/elfy.md         architektura, symbole i heraldyka, ważne wydarzenia)
docs/lore/races/krasnoludy.md
docs/lore/races/orkowie.md
docs/lore/races/astralni.md
docs/lore/timeline.md          (oś czasu świata)
```

W D28.1 nie utworzono plików lore ani kanonu fabularnego (zakaz w zadaniu).

## 11. Kryteria akceptacji modeli

Model/wariant jest akceptowany, gdy wszystkie warunki są spełnione (sprawdzalne):

1. GLB przechodzi `validate.mjs` ze statusem `validated` (mount bones kompletne,
   klipy bojowe obecne, checksum zgodny).
2. Wizualnie dorównuje Valkyrii V2 (brak brył/placeholderów, dopracowana twarz,
   pancerz, broń i materiały) — ocena na zrzucie z rzeczywistego renderu.
3. Różnice rasowe coś zmieniają anatomicznie (sylwetka/twarz/detale), nie tylko kolor.
4. Ten sam asset renderuje się w Unity (Built-in) i Three.js bez błędów konsoli/WebGL.
5. Animacje działają na współdzielonym riggu bohatera (idle/walk/run/attack/death/hit).
6. Rozmiar i liczba trójkątów zgodne z budżetem etapu (§9).

## 12. Ryzyka i nierozstrzygnięte decyzje

- **Rozmiar 25 wariantów** (największe ryzyko): wymaga współdzielenia tekstur/animacji
  i prawdopodobnie kompresji; bez tego warianty są nie do dostarczenia w rozsądnym rozmiarze.
- **Licencje:** nowe modele bohaterów (Ignis/Shadow/Titan/Hawk) wymagają pakietów o jakości
  Valkyrii — źródła i licencje do zweryfikowania przed zakupem/dostawą (NOT VERIFIED).
- **Decyzja o formacie eksportu per pakiet** (GLB vs FBX) i workflow materiałowym
  (specular Unity vs metallic web) — do podjęcia w D28.2 na jednym pakiecie pilotażowym.
- **`raceId` w protokole:** zakres zmian kontraktu (serwer/web/Unity) do zaprojektowania
  w D28.1 (kontrakt) — ten dokument jej nie wdraża.
- **Animacje rasowe:** warianty dzielą klipy bohatera; ewentualne klipy rasowe (np. inny idle
  Astralnych) odłożone do decyzji po pilotażu.
- Historia/fragmenty lore celowo puste (NOT VERIFIED jako kanon — nie wymyślono).

## 13. Plan D28.2–D28.6

| Etap | Zakres |
|---|---|
| D28.2 | Pilotaż Valkyrii: 5 wariantów rasowych z jednego riggu, walidacja, pomiary rozmiaru |
| D28.3 | Modele bazowe Ignis/Shadow/Titan/Hawk w standardzie Valkyrii (po jednym pakiecie) |
| D28.4 | Warianty rasowe pozostałych bohaterów wg receptury z pilotażu |
| D28.5 | Ekran wyboru bohatera + rasy (web + Unity) i szkielety World Lore |
| D28.6 | Optymalizacja: kompresja/współdzielenie, LOD, czasy ładowania, regresja |

## 14. Werdykt

**PASS** dla zakresu dokumentowego D28.1: bible zawiera standard graficzny, charakterystyki
5 ras, karty 5 bohaterów, pełną macierz 25 wariantów, standard modeli, rig/animacje,
materiały, integrację obu klientów, optymalizację, strukturę World Lore, kryteria akceptacji
oraz ryzyka i plan. Żaden model nie powstał i żaden kod nie został zmieniony — zgodnie z zadaniem.
Elementy oznaczone NOT VERIFIED powyżej dotyczą przyszłych assetów, których nie oceniano.
