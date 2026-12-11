# WALKIRIA — HERO CHARACTER V2 (specyfikacja dla Unity Spark)

Status: SPECYFIKACJA — model nie istnieje. Nie ma zastępczego modelu w kodzie;
gra używa dotychczasowej Walkirii do czasu dostarczenia i zwalidowania V2.

## 1. Styl i jakość

- Fantasy MOBA, stylizowany realizm (poziom obecnej gry, wyższy detal).
- Dopracowana twarz (oczy, brwi, usta jako geometria lub tekstura),
  włosy z volumenem (pasma, nie hełm).
- Szczegółowa zbroja: napierśnik, naramienniki, karwasze, nagolenniki,
  diadem; osobne materiały dla metalu, skóry i tkanin.
- Miecz jednoręczny + tarcza na przedramieniu (jako część modelu
  LUB osobne mounty — patrz §4; grafty kodu i tak zostaną).
- Materiały PBR: metalness/roughness per materiał; mile widziane mapy
  baseColor/normal (PNG, maks. 2048 px).
- Czytelna sylwetka z kamery izometrycznej MOBA (mocny kontur,
  akcent team-color na glace/pelerynie — kolor bazowy neutralny,
  gra dokłada tint zespołowy).

## 2. Szkielet (WYMAGANE — zgodność z CharacterRig)

- Pełny szkielet humanoidalny: Root/Hips → Spine → Chest → Neck → Head,
  ramiona (Shoulder/UpperArm/LowerArm/Wrist), dłonie z palcami, nogi
  (UpperLeg/LowerLeg/Foot).
- **Nazwy kości DOKŁADNIE** (konwencja z kropką, case-sensitive):
  `Wrist.R`, `Wrist.L`, `LowerArm.L`, `LowerArm.R`, `Shoulder.L`,
  `Shoulder.R`, `LowerLeg.L`, `LowerLeg.R`, `Chest`, `Head`.
  Grafty broni/zbroi montują się po tych nazwach; inna konwencja
  (np. `WristR`, `mixamorigRightHand`) = odrzucenie walidacji.
- Poza neutralna (A-pose), Y w górę, metry, wzrost 1.7–1.9u, stopy na y=0.
- Skinning bez rozрывów; broń NIE może być częścią siatki ciała, jeśli
  ma być wymienna (wtedy osobny mesh parentowany do `Wrist.R`).

## 3. Animacje (WYMAGANE, osobne klipy, loop gdzie oznaczono)

| Klip (fragment nazwy) | Typ   | Długość | Uwagi |
|---|---|---|---|
| Idle (`Idle`) | loop | 2–4 s | oddychanie, lekki ruch |
| Walk (`Walk`) | loop | ~1 s | krok bojowy, bez root-motion |
| Run (`Run`) | loop | ~0.7 s | sprint, bez root-motion |
| Attack (`Attack`/`Slash`) | once | 0.5–0.9 s | zamach od prawej, broń w dłoni |
| Hit (`Hit`/`RecieveHit`) | once | 0.4–0.7 s | odrzut tułowia |
| Death (`Death`) | once (clamp) | 1–1.5 s | upadek, końcowa poza na ziemi |
| Victory (`Victory`/`Wave`) | loop | ~2 s | triumfalny gest |

Wszystkie klipy in-place (bez przemieszczania roota). Długości orientacyjne.

## 4. Punkty mocowania (muszą działać z obecnymi graftami)

- Broń: `Wrist.R` (orientacja: oś +Y kości wzdłuż ostrza w górę w A-pose).
- Tarcza: `LowerArm.L` (zewnętrzna strona przedramienia).
- Naramienniki/karwasze/nagolenniki/diadem: jw. lista kości.
- Jeśli model zawiera własną broń/tarczę jako geometrię, grafty kodu
  można ukryć flagą (do ustalenia przy imporcie) — domyślnie grafty
  kodu pozostają aktywne.

## 5. Eksport

- Format: **GLB 2.0** (jeden plik), skóry + animacje + materiały w środku.
- Bez kamer i świateł. Tekstury osadzone (embedded).
- Docelowa waga: < 8 MB; twardy limit walidatora: 100 MB.
- Nazwa pliku: `valkyrie-v2.glb`, id importu: `valkyrie-v2`.

## 6. Procedura odbioru

1. Umieść plik w `public/assets/spark/characters/`.
2. `node tools/spark/validate.mjs <plik> --category=characters --id=valkyrie-v2 --check-only`
3. Oczekiwany wynik: `status: "validated"`, zero `issues`.
4. Import: to samo bez `--check-only` → wpis w manifeście.
5. Test w grze: ustawienia → włącz „Unity Spark models" → Practice Mode
   jako Walkiria → weryfikacja wizualna (idle/bieg/atak/trafienie/śmierć,
   położenie miecza i tarczy).
