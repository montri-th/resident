# Resident review

**Release 0.2.5 (2027-01-01, cache tag `20270101-r5`):** citymeter-shell 0.16.0. The menu lists Condo for Sale, Condo for Rent and House for Sale, a link to a condominium or an estate of theirs opens it, and the list of what opens, grows or closes near a place names the place itself “here”. Otherwise this page looks and works as before. This demo's own tests pass.

**Release 0.2.4 (2027-01-01, cache tag `20270101-r4`):** citymeter-shell 0.15.0. A map that cannot start says why in plain words, a part of the page whose files a site does not hold leaves itself out, the market section says where a register does not reach, and a new block in it lists what opens, grows or closes near the place, each row with its year and the page it was read from. Otherwise this page looks and works as before. This demo's own tests pass.

**Release 0.2.3 (2027-01-01, cache tag `20270101-r1`):** citymeter-shell 0.14.0. The line under the answer that says use is counted also names the page of terms of use of the data. Otherwise shared code only: this page looks and works as before. This demo's own tests pass.

**Release 0.2.2 (2026-12-31, cache tag `20261231-r7`):** citymeter-shell 0.13.0. Shared code only: this page looks and works as before. This demo's own tests pass.

**Release 0.2.1 (2026-12-31, cache tag `20261231-r5`):** citymeter-shell 0.12.0: how much the page is used is counted in totals, without knowing who; a line under the answer says what is counted and turns it off. No file of `data/` changes; the point pack for services is built again from them as `2026-11-r2` (its own checks: 11 of 11 and 78 of 78). This demo's own tests pass.

**Release 0.2.0 (2026-12-31, cache tag `20261231-r1`):** citymeter-shell 0.11.0: a name typed opens what it means, every view has a short link to send, a place can be kept and set beside another, and the market section says its findings as cards with the people who live round a point. Every building has one of four labels, and the homes, the squares and the figures of every area are built again with the places that came since 25 December. This demo's own tests pass.

What was checked, with what, and what was not.

## 0.2.0 · cache tag 20261231-r1 · 2026-12-31

- **Four labels** for 29,849,694 buildings: 27,160,598 homes with no other use found, 110,962 homes over a shop, 1,059,414 with another use, 1,518,720 not known. They add up in every subdistrict, district and province.
- **The round.** 10,598 places new to the model, by the matching and the rules of the full computation. 21 buildings became another use, 2,117 homes got a shop below, 435 small shops left the homes. Every subdistrict still adds up to its register.
- **The round against the published files.** Without a new place all area figures are equal; the files of 72 provinces are equal byte for byte; in 33 subdistricts of five provinces the sum of weights is up to 0.42 % higher (reason in `DATA_METHOD.md`).
- **The test of the method** gives the same share of people in the wrong subdistrict: 7.39 %.
- **Not tested.** The label of any single building against a visit. 621 places that left their datasets still mark their buildings until the next full computation.

## 0.1.0 · cache tag 20261225-r1 · 2026-12-25

- **The register.** 7,436 subdistricts equal the register of November 2026 one by one, in the squares and in the files of the buildings: 65,627,487 people, the total CityMETER · Population shows, at every level.
- **The buildings read.** 29,849,694 in 7,431 subdistricts, 0.05 % fewer than the production table counts; floor area by subdistrict, median ratio 1.000. Five subdistricts have no building table and keep their people as a whole.
- **The test.** Subdistrict totals hidden, district totals given: 7.39 % of people misplaced against 13.23 % by every building's floor area; 6.96 % against 13.52 % in the 13 provinces the values were set on, 7.59 % against 13.10 % in the 64 others. No better in Nakhon Phanom, Narathiwat and Phuket.
- **The page repeats the national run.** แขวงสีลม from zoom 14 tiles: 96 % of 1,878 paired buildings within 20 %, 99 % counted alike, the total within 3 %, nobody lost between the buildings read and the pieces drawn. Circles at CentralWorld, Fashion Island and Central Khon Kaen agree with the buildings added one by one: within 2 % at 1 km and 0.5 % at 3 and 5 km.
- **Tests.** `npm test` 102 passed, the family's 72 shell tests among them. The hub's new-demo checker passed all eleven checks with 246 of 250 published files.
- **Layout** (Chromium, a local copy with OpenStreetMap buildings from the same extract in place of the public base map): nine states in both languages at 360, 393, 820, 1024, 1440 and 1920 px, light and dark. No side scroll, no clipped text, no box of the map over another, no Thai left on the English page but names without an English form.
- **Scene family** (area; reference page Commercial District): pitch 60, bearing 28, field of view 14; buildings in the frame solid, outside 0.22, corners, lift and fade equal to the reference.
- **Not tested.** Any single building against a true count of its people (none exists), screen readers, real phones, Safari and Firefox.

## 0.1.4 · cache tag 20261225-r5 · 2026-12-25

- The data is under the ODbL 1.0 (`data/LICENSE.md`). The help says how the page counts in three short lines, the credit among them; the rest is in the method tab and `DATA_METHOD.md`. The page and `llms.txt` offer no file to download. No data file or shared file changes, and the point pack keeps its bytes.
- Every building has a link: in Chromium on a local copy the link opens the building, clearing it and going back work, and a link to a spot without a building opens the subdistrict only. In ตำบลศิลา (17,900 homes) seven of seven known buildings 2.2 to 5.3 km from where the page opens came up by their link; an eighth record, whose building is not in the map tiles, opened the subdistrict only.
- The rule of the area family for coloured buildings is recorded as approved.
- `npm test` 128 passed. The hub's new-demo checker: all eleven checks, 249 of 250 files.

## 0.1.3 · cache tag 20261225-r4 · 2026-12-25

- citymeter-shell 0.8.2: the dataset picker of every demo lists Road Accessibility, in Living. Nothing else changes.

## 0.1.2 · cache tag 20261225-r3 · 2026-12-25

- citymeter-shell 0.8.1: the dataset picker of every demo lists Resident, in Living. Nothing else changes.

## 0.1.1 · cache tag 20261225-r2 · 2026-12-25

- The family's shell 0.8.0, byte for byte; nothing of it that is new is used on this page yet. The note about subdistricts without enough buildings shows only where they hold 5 % of an area's people or more. Help says that a circle across the border counts the Thai side only.
- `npm test` 126 passed. The hub's new-demo checker: all eleven checks, 248 of 250 files.

## On the public address · 2026-12-25

- **Bytes.** `node scripts/verify-live.mjs` after the first publication (14:37, commit `6bd9249`): every published file equal to the commit, 244 of 244.
- **A walk in Chrome with the real base map and its detailed towers.** The country; แขวงสีลม, nobody lost between the buildings read and the pieces drawn; the tallest tower of Bangkok pressed (about 539 people, about 79 floors counted); แขวงลาดยาว, 38,629 of 38,646 people on the map; ตำบลศิลา in English, no text left untranslated, the buildings drawn again after panning 4 km; three states at 393 px without side scroll. Coloured buildings 1.65 s after opening with a warm cache.
- **The model's scripts.** Those of the first commit were older than the data they describe (the count of floors above the 30th, the five subdistricts without a building table, the lived land). Replaced on the same day by the ones that made the data; the data files did not change.
- **The point pack.** `scripts/point-pack` built twice gives the same bytes: 75 squares, 7,436 subdistricts, 65,627,487 people. 11 of 11 checks of the pack and 78 of 78 of its reader pass; a damaged byte and a circle 1 % too wide both fail them.
