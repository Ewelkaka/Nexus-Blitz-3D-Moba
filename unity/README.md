# Unity CLI (batchmode) dla pipeline'u Spark

Ten katalog zawiera skrypty łączące lokalny Unity z pipelinem assetów
Aether Rift. Przepływ:

```
Unity Spark (przeglądarka, beta)
  -> eksport/otwarcie projektu Spark w Unity Editor
  -> prefabry w Assets/SparkExport/
  -> tools/spark/unity-export.ps1 (Unity -batchmode -> GLB)
  -> tools/spark/validate.mjs (walidacja -> imported/ + manifest)
  -> gra (opt-in "Unity Spark models", tylko status validated)
```

Nie ma tu automatycznego połączenia Spark-a-Muse: krok Spark -> Unity
wykonujesz ręcznie w przeglądarce/edytorze, reszta idzie z CLI.

## 1. Instalacja Unity (jednorazowo, po Twojej stronie)

1. Zainstaluj [Unity Hub](https://unity.com/download).
2. W Hub: Installs > Install Editor > **Unity 6.7 LTS** (6000.7.0f1).
   Żadnych modułów Build Support — do eksportu GLB nie są potrzebne
   (zweryfikowane: projekt, pakiety i kompilacja działają bez modułów).
3. Zaloguj się na Unity ID i aktywuj licencję (Personal jest darmowa).
4. Utwórz projekt z szablonu **3D (Built-in Render Pipeline)**,
   np. `C:\Users\eweli\AetherRiftAssets`. URP też działa, ale trzymaj
   materiały jako proste Lit; HDRP nie jest wspierane przez eksporter.

## 2. Pakiet UnityGLTF (jednorazowo)

1. Otwórz projekt w Unity.
2. Window > Package Manager > `+` > Add package from git URL:
   `https://github.com/KhronosGroup/UnityGLTF.git`
3. Poczekaj na import. W Project Settings > UnityGLTF NIE włączaj
   wtyczki KHR_animation_pointer (three.js jej nie czyta).

## 3. Skrypt eksportera (jednorazowo)

Skopiuj katalog `SparkExporter/` z tego repo do `Assets/` swojego
projektu Unity (ma zawierać `Editor/SparkExport.cs`). Unity skompiluje
go automatycznie. Błędy `CS0246` (brak `UnityGLTF`) = wróć do kroku 2.

## 4. Przygotowanie assetów

1. W Unity Spark wygeneruj/zbuduj postać (Walkiria V2: wymagania
   w `public/assets/spark/SPEC-WALKIRIA-V2.md`).
2. Przenieś projekt Spark do Unity (eksport/otwarcie w edytorze) i ułóż
   postać jako **prefab** w `Assets/SparkExport/`, np.
   `Assets/SparkExport/ValkyrieV2.prefab`.
3. Postać musi mieć:
   - Rig **Humanoid** (eksporter wypala animacje na rig) lub Generic,
   - **Animator** z kontrolerem, którego stany nazywają się jak klipy:
     `Idle`, `Walk`, `Run`, `Attack`, `Hit`, `Death`, `Victory`
     (nazwa klipu w GLB = nazwa stanu; speed stanów = 1),
   - kości o nazwach z kontraktu (`Wrist.R/L`, `LowerArm.L/R`,
     `Shoulder.L/R`, `LowerLeg.L/R`, `Chest`, `Head` — konwencja kropek),
   - Y w górę, metry, T-pose/A-pose w bind pose.
4. Broń/tarcza: osobne prefaby albo część hierarchii postaci.

## 5. Eksport z CLI

Z katalogu gry (`pre-stitch`):

```powershell
# Pełny przebieg: Unity -> GLB -> walidacja -> imported/ + manifest
powershell -File tools/spark/unity-export.ps1 -ProjectPath 'C:\Users\eweli\AetherRiftAssets'

# Tylko jeden prefab / filtr po nazwie
powershell -File tools/spark/unity-export.ps1 -ProjectPath 'C:\...' -ExportOne 'Assets/SparkExport/ValkyrieV2.prefab'
powershell -File tools/spark/unity-export.ps1 -ProjectPath 'C:\...' -ExportFilter 'Valkyrie'

# Suchy przebieg (nie wymaga Unity): pokazuje komendę
powershell -File tools/spark/unity-export.ps1 -ProjectPath 'C:\...' -DryRun

# Re-walidacja istniejących GLB bez odpalania Unity
powershell -File tools/spark/unity-export.ps1 -SkipUnity -CheckOnly
```

Wrapper używa oficjalnego `unity` CLI (`unity run`, edytor dobierany
z `ProjectVersion.txt`), gdy je znajdzie na PATH lub w
`%LOCALAPPDATA%\Unity\bin`; w przeciwnym razie spada do `Unity.exe`
batchmode. Wymuszenie backendu: `-UnityCli <ścieżka>` / `-UnityExe
<ścieżka>`. Podgląd wybranego backendu: `-DryRun`.

## 5b. Profil RFA (Female Warrior Assassin, Asset Store #184801, FREE)

Eksporter sam dopasowuje prefab do kontraktu gry (paczka RFA na dysku
nie jest modyfikowana): kości instancji są przemianowane (`hand_r` →
`Wrist.R` itd., pełna mapa w `SparkExport.cs`), a Animator jest
przebudowany na stany kontraktu z klipów w `Assets/RFA/Common/Animations`
(`RFA_CombatIdle` → `Idle_Sword`, `RFA_RunForward` → `Run` i zwolniony
`Walk`, `RFA_Attack` → `Attack_Sword_Slash`, `RFA_Death` → `Death`,
`RFA_TakingDamage` → `HitRecieve`, `RFA_Ability` → `Victory_Wave`).
Wystarczy prefab z komponentem Animator w `Assets/SparkExport/`.
Inne foldery klipów: `-ClipFolders 'a;b'`. Eksport bez remapu (assety
już na kontrakcie): `-NoRemap`.

Pierwsze uruchomienie Unity może trwać kilka minut (import projektu).
Log Unity: `%TEMP%\spark-unity-<data>.log`.

## 6. Licencje

- Assety generowane przez Spark i pobierane z Asset Store mają własne
  licencje — przed użyciem produkcyjnym sprawdź warunki i dopisz źródło
  do `public/audio/SOURCES.md`-podobnej ewidencji (załóż
  `public/assets/spark/SOURCES.md` przy pierwszym imporcie).
- Nie importuj do gry assetów o nieznanej licencji.

## 7. Rozwiązywanie problemów

- `Unity.exe not found` — zainstaluj krok 1 albo podaj `-UnityExe`.
- `Unable to connect to the Unity Licensing Client` — Unity odpalaj zawsze
  ze swojej sesji Windows (tej samej, w której zalogowany jest Hub).
- `error CS0246: UnityGLTF` w logu — brak pakietu (krok 2).
- `Folder missing: Assets/SparkExport` — utwórz katalog i dodaj prefaby.
- Eksport bez animacji — postać nie ma Animatora ze stanami (krok 4.3);
  walidator zgłosi brak klipów i odrzuci (`invalid`) lub da `partial`.
- `invalid` z walidatora — przeczytaj `issues` w JSON; popraw rig/klipy
  w Unity i uruchom wrapper ponownie (manifest nadpisuje wpis o tym id).
- Gra nie podmienia modelu — podmiana wymaga statusu `validated`
  ORAZ włączonej opcji "Unity Spark models" w ustawieniach sterowania.
