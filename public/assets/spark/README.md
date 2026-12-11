# Unity Spark → Aether Rift: przepływ assetów

Unity Spark jest **zewnętrznym** środowiskiem generowania grafiki.
Nie istnieje automatyczne połączenie między Unity Spark a Muse ani z grą —
wymiana odbywa się przez eksport plików i procedurę importu opisaną poniżej.
Silnik gry (React + Three.js + R3F) pozostaje niezmieniony.

## Struktura

```
public/assets/spark/
  characters/    robocze eksporty postaci (przed walidacją)
  weapons/       robocze eksporty broni
  armor/         robocze eksporty pancerzy
  animations/    osobne klipy animacji (jeśli eksportowane oddzielnie)
  textures/      tekstury PBR (PNG/JPG)
  materials/     notatki o materiałach (docelowo definicje)
  environments/  elementy otoczenia
  imported/      TYLKO pliki przyjęte przez walidator
  manifest/      manifest.json — jedyne źródło prawdy dla gry
```

## Procedura importu (krok po kroku)

1. Wyeksportuj asset z Unity Spark: **GLB zalecany** (glTF/FBX/PNG/JPG
   obsługiwane z ograniczeniami — patrz niżej). Umieść plik w odpowiednim
   katalogu roboczym, np. `characters/`.
2. Uruchom walidator (suchy przebieg, nic nie zapisuje):
   `node tools/spark/validate.mjs public/assets/spark/characters/walkiria-v2.glb --category=characters --id=valkyrie-v2 --check-only`
3. Przeczytaj raport JSON:
   - `validated` — gotowe do gry (spełnia kontrakt CharacterRig),
   - `partial` — działa z fallbackami (brakujące klipy/ostrzeżenia w `issues`),
   - `invalid` — odrzucone (powód w `issues`), popraw eksport,
   - `unverified` — tylko FBX: sprawdzona integralność nagłówka i rozmiar,
     wnętrze niezweryfikowane (brak parsera FBX) — wyeksportuj GLB.
4. Import właściwy (bez `--check-only`): kopiuje plik do `imported/`
   i dopisuje wpis do `manifest/manifest.json`.
5. Gra podmienia model **dopiero gdy**: wpis ma status `validated`
   **ORAZ** gracz włączy opcję „Unity Spark models" w ustawieniach
   sterowania (domyślnie WYŁĄCZONA). Działająca Walkiria nigdy nie
   znika automatycznie.

## Co sprawdza walidator

- Format i integralność pliku (magiczne liczby, parsowanie JSON/chunków).
- Rozmiar (błąd > 100 MB, ostrzeżenie > 15 MB).
- GLB/glTF: liczba materiałów, obecność szkieletu i stawów, listę
  animacji z czasami, tekstury, przybliżony wzrost (ostrzeżenie poza
  1.0–3.2u; rig i tak normalizuje skalę).
- Postacie: wymagane kości mocowania (`Wrist.R/L`, `LowerArm.L/R`,
  `Shoulder.L/R`, `LowerLeg.L/R`, `Chest`, `Head`) — DOKŁADNIE te nazwy,
  zgodnie z konwencją kropek; minimalny zestaw klipów bojowych
  (idle/attack/death, dopasowanie bez względu na wielkość liter).
- Tekstury: wymiary z nagłówka, limit 4096 px.
- FBX: tylko nagłówek + rozmiar (bez parsera nie da się rzetelnie
  sprawdzić rigów — dlatego status to `unverified`, nigdy `validated`).

## Kontrakt CharacterRig (co musi spełnić model, by działać w grze)

- Szkielet humanoidalny z nazwanymi kośćmi jak wyżej (grafty broni
  i zbroi montują się po nazwach; brak = brak wyposażenia + warning).
- Klipy wykrywane po fragmencie nazwy (case-insensitive), np.
  `Idle_Sword`, `Sword_Slash`, `HitRecieve`, `Wave` — pełna lista
  w specyfikacji assetu.
- Brakujące klipy opcjonalne: rig używa fallbacku (np. chód zamiast
  biegu, idle zamiast trafienia). Brak klipów bojowych = `invalid`.
- Skala/orientacja: Y w górę, metry, postać stojąca; rig normalizuje
  wysokość, ale eksport spoza zakresu daje ostrzeżenie.

## Eksport z Unity przez CLI (batchmode)

Zamiast ręcznie przenosić pliki możesz jechać pełnym łańcuchem jednym
poleceniem (szczegóły instalacji: `unity/README.md`):

`powershell -File tools/spark/unity-export.ps1 -ProjectPath 'C:\...\AetherRiftAssets'`

Wrapper odpala Unity headless (`SparkExporter.Export.Run` z pakietem
UnityGLTF), eksportuje prefaby z `Assets/SparkExport/` do GLB, a potem
przepuszcza każdy przez walidator (import do `imported/` + manifest).
Przydatne flagi: `-ExportFilter`, `-ExportOne`, `-DryRun` (podgląd
komendy), `-SkipUnity` (re-walidacja bez Unity), `-CheckOnly` (pełna próba:
eksport do katalogu tymczasowego + walidacja, zero zapisów w repo).

## Manifest

`manifest/manifest.json`: `{ version, updatedAt, assets[] }`, gdzie wpis
zawiera id, nazwę, kategorię, ścieżkę, format, bajty, materiały, szkielet,
animacje, tekstury, status, listę problemów i ocenę `rigCompat`.
Gra czyta manifest w runtime (fetch, cache na sesję); wpisów nie wolno
edytować ręcznie — generuje je walidator.
