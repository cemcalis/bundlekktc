# Kelime word lists: sources and licences

Files: `apps/api/data/games/valid.json` (guess list, 25,160 five-letter words) and `answers.json` (724 curated answers).
Rebuild: `apps/api/data/games/build/build-wordlists.py` (inputs below), then the answer list is hand-pruned from `build/answers-raw.txt`.

| Input | Source | Licence | Use |
|---|---|---|---|
| `tr_TR.dic` + `tr_TR.aff` v1.1.1 | tdd-ai/hunspell-tr, as packaged in `LibreOffice/dictionaries/tr_TR` | **MPL-2.0** | stems and expanded suffix forms, filtered to exactly five Turkish letters (`abcçdefgğhıijklmnoöprsştuüvyz`), lowercase entries only (proper nouns dropped). Every affix rule in this dictionary is a plain suffix with condition ".", so expansion is exact. This is the valid-guess list. |
| `tr_50k.txt` (FrequencyWords 2018, OpenSubtitles based) | hermitdave/FrequencyWords | content CC-BY-SA-4.0 | **selection aid only**: ranks which five-letter lemmas are common (rank < 30,000) so a human can curate answers. The ranking file is not shipped; single words are facts, no text of the list is redistributed. Credit kept here. |

Answer curation rules: common everyday nouns/adjectives/verb lemmas, no proper names, no vulgar or violent words (removed: ceset, bomba, mermi, terör, tüfek, kumar, alkol, şarap, domuz, ...), no inflected-only forms. The list is large enough for about two years; every pass over it uses a fresh seeded permutation (no repeats inside a pass; `ADA_GAMES_SEED` re-rolls everything).
MPL-2.0 file-level copyleft applies to the dictionary files themselves, which are not copied into the repo; only a derived word list (a set of facts) is. If counsel prefers, replace the build input with an own list; the pipeline is the same.
Known limits: the hunspell data lacks some modern/loan words and contains a few odd entries, so the guess list may accept or reject a rare word. Report via docs/REQUESTS.md; add words to `valid.json` and rerun nothing else.
Turkish casing rule (tested): I -> ı and İ -> i only (`toLocaleLowerCase("tr-TR")`), tiles display with `toUpperTr`; ı/i, ş/s etc. are different letters and never folded.
