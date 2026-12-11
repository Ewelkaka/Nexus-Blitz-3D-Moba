# Testy Aether Rift

Uruchomienie: `npm test` (skrypt `tests/run.mjs`).

- Każdy plik `tests/*.mts` to samodzielna suita odpalana przez `tsx`,
  z katalogiem roboczym `tests/` (importy względne `../game`, `../ranked`).
- Suita przechodzi, gdy proces kończy się kodem 0 **i** wypisze
  `ALL CHECKS PASSED`.
- `aether-ranked-live-test` stawia prawdziwy serwer na porcie 3000
  i używa izolowanej bazy przez `RANKED_DB` (runner ustawia ją na plik
  w katalogu tymczasowym). Nie dotyka deweloperskiego `data/ranked.db`.
- `aether-contracts-test` egzekwuje `contracts/v1` (schematy JSON +
  złote wektory) na prawdziwych danych i kodzie gry.

Dodawanie suity: nowy plik `tests/aether-<nazwa>-test.mts` jest
wykrywany automatycznie (sortowanie alfabetyczne, wykonanie sekwencyjne).
