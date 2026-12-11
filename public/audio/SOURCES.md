# Aether Rift — źródła audio

## 1. Efekty sample'owane (zdalne, istniejące)

Wszystkie sample SFX pochodzą z **Mixkit Sound Effects**
(https://mixkit.co/free-sound-effects/) na licencji **Mixkit Sound Effects
License** (darmowa, łącznie z użyciem komercyjnym, atrybucja niewymagana).

Pliki NIE są przechowywane w repozytorium — ładowane są bezpośrednio z CDN
Mixkit i zdefiniowane w `game/SoundManager.ts` (`SOUND_URLS`):

| Klucz         | Plik Mixkit      | Zastosowanie            |
|---------------|------------------|-------------------------|
| attack        | sfx/2571         | atak podstawowy         |
| hit           | sfx/2570         | trafienie/kryt/blok     |
| minionSpawn   | sfx/2568         | fala minionów           |
| abilityQ      | sfx/2572         | umiejętności Q          |
| abilityW      | sfx/2573         | umiejętności W / tarcze |
| abilityE      | sfx/2574         | dash / unik             |
| abilityR      | sfx/2575         | ultimate / boss / combo |
| death         | sfx/2576         | śmierć jednostki        |
| respawn       | sfx/2577         | odrodzenie              |
| victory       | sfx/2578         | jingle zwycięstwa (rezerwa) |
| defeat        | sfx/2579         | jingle porażki (rezerwa) |
| levelUp       | sfx/2580         | awans / ogłoszenia      |
| buy / sell    | sfx/2581 / 2582  | sklep                   |

Uwaga: jingle victory/defeat są trzymane jako rezerwa — finał meczu gra
niezawodny, proceduralny motyw (offline), żeby nie zależeć od CDN w
kluczowym momencie.

Brak lokalnych plików w tym katalogu jest stanem zamierzonym: dopóki nie
zostaną pozyskane licencjonowane lokalne sample, gra używa powyższych
zdalnych (z bezpiecznym fallbackiem ciszy przy braku sieci).

## 2. Muzyka i ambient (oryginalne, proceduralne)

Cała ścieżka muzyczna (`menu`, `select`, `game`, `boss`) oraz łóżko
ambientowe są **syntezowane w runtime** przez Web Audio API
(`game/music.ts` — `GenerativeMusic`, `AmbientBed`). Zero plików, zero
obcych licencji, 100% oryginalnej kompozycji algorytmicznej.

Motywy zwycięstwa/porażki to również jednorazowe sekwencje proceduralne
(`motif('victory' | 'defeat')`).

## 3. Głosy umiejętności

Różnice między bohaterami uzyskiwane są przez zaprogramowane
przestrojenie (pitch/volume) powyższych sampli Mixkit
(`HERO_ABILITY_VOICE` w `game/SoundManager.ts`) — bez nowych plików.

## 4. Braki (do uzupełnienia w przyszłości)

- Lokalne kopie sampli SFX (uniezależnienie od CDN).
- Prawdziwe linie głosowe lektora (szyna `voice` jest gotowa).
- Osobne sample trafień dla potworów/bossa (obecnie współdzielone).
