# CityMETER · Resident — data method

Release 0.2.1 · 31 December 2026 · rule set `resident-rules/1`

The page answers one question: where in an area do its registered people live, and how many are round a point? The register gives people by subdistrict. This release shares the people of each subdistrict over the buildings of that subdistrict that should be homes.

## What the figures are

| Figure | Kind | How it reads on the page |
| --- | --- | --- |
| People of the country, a province, a district or a subdistrict | counted by the register | a plain number |
| People of a building, of a square or in a circle | modelled | “about” / «ราว» |
| Homes, buildings by use, land with people on it | modelled from evidence of use and size | a plain number, named as buildings counted as homes |

A person here is a name in a house register in November 2026: the register's total (`t_tot`), with non-Thai nationals, the central house register and people moving. It is not the number who actually live there. Tenants, students and workers who did not move their registration are missing. It is never customers, visitors or footfall.

## Sources

| Input | Source | Date | Terms |
| --- | --- | --- | --- |
| People of 7,436 subdistricts, 65,627,487 in all | Civil registration, Department of Provincial Administration, via CityMETER production | November 2026 | as published by CityMETER |
| Ages 0–14, 15–59, 60 and over by subdistrict | CityMETER · Population `data/subdistricts` @ `d2dd3a2` | November 2026 | as published there |
| 29,849,694 building footprints with floors | CityMETER Building V4 (3D-GloBFP, CC BY 4.0; Open Buildings v3; OpenStreetMap, ODbL 1.0; three sources, because none covers everything), production tiles at zoom 12 | read 25 December 2026 | attribution |
| Building types, land outlines and places | OpenStreetMap, Geofabrik extract `thailand-261224.osm.pbf`, SHA-256 `b35330c2…d580ed` | data to 24 December 2026 21:21 UTC | ODbL 1.0, © OpenStreetMap contributors |
| Places with a known use | 42 CityMETER demo datasets, pinned by commit in `data/method.json` | commits of 25 December 2026; the places that came since, to 31 December 2026 | as published there |
| Outlines on the map | Administrative Area (provinces), Pharmacy frames (districts, subdistricts) | read by relative address | for navigation, not legal boundaries |

The tiles hold 0.05 % fewer buildings than the production table counts. In 21 subdistricts the difference passes 0.5 % (3.6 % at most).

## The model

`people(building) = people(subdistrict) × weight(building) ÷ sum of the weights of the subdistrict`

- The subdistrict's own total is always used, so the people of its buildings add up to its register exactly. District totals are used in the test only.
- The weight of a home is the square root of its home floor area: a home four times larger gets twice the people.
- A registered condominium, or apartments of five floors or more, weighs 0.015 × floor area when that is more than the square root. A tower on a podium is drawn as one box, so above the 8th floor at most 1,500 m² a floor counts.
- Floors are capped by width, because the height model overstates narrow buildings: under 9 m wide 5 floors, under 12 m 8, under 15 m 12, under 20 m 20. Above the 30th floor six in ten floors count: registered condominiums whose box is 85 m or taller have about a fifth fewer floors than the data says, the tallest a third fewer.

Which buildings are homes — the first rule that applies decides:

| Order | Rule | Result |
| --- | --- | --- |
| 1 | A registered condominium stands here and the building has 4 floors or more | home |
| 2 | OpenStreetMap says what the building is | as it says |
| 3 | A place of a CityMETER dataset or OpenStreetMap stands on the building | not a home; in a row of shophouses one unit only |
| 4 | The building stands in the outline of a school, temple, factory, mall or government site | not a home |
| 5 | Right beside a school, temple or hospital whose outline nobody mapped (up to 60 m, by size) | not a home |
| 6 | 22 m wide or more and nothing says home | not a home |
| 7 | Footprint under 20 m² | not a home |
| 8 | Shops on the ground floor | 80 m² per shop comes off; a one-floor shop of up to 400 m² leaves altogether |

Of the buildings read, 27,270,596 count as homes and 2,578,134 do not. In the 24 subdistricts below nothing is said about single buildings.

## Four labels

Every building carries one of four labels: `labels` in `data/areas.json` and `data/subdistricts.json`, `labelOf` in `js/model.js`.

| Label | What stands behind it | Buildings |
| --- | --- | ---: |
| Home, no other use found | nothing that was read gives it another use, and its size fits a home | 27,160,598 |
| Home over a shop | a shop, or a ground floor of trade, with homes above or behind it | 110,962 |
| Other use | OpenStreetMap, a place of a CityMETER dataset or the land it stands on says what it is | 1,059,414 |
| Not known | 22 m wide or more, or under 20 m², and nothing says what it is | 1,518,720 |

People are placed in the first two only; about 762,200 of them live over a shop. The four add up to the 29,849,694 buildings read. “No other use found” is what the sources leave, not a survey: a shop that nobody mapped still reads as a home.

## The test

Nobody has a true count of people by house, so the test uses the register one level up. The subdistrict totals are hidden, each way of sharing is given the district totals only, and its guess for every subdistrict is compared with the register. “Misplaced” is the share of people put in the wrong subdistrict.

| Way of sharing | 77 provinces | 13 provinces the values were set on | 64 provinces never used |
| --- | ---: | ---: | ---: |
| Land area of the subdistrict | 21.41 % | 22.25 % | 21.00 % |
| Floor area, every building | 13.23 % | 13.52 % | 13.10 % |
| Floor area, homes only | 11.07 % | 10.27 % | 11.46 % |
| Square root of floor area, every building | 7.79 % | 7.69 % | 7.83 % |
| Square root of floor area, homes only (this release) | 7.39 % | 6.96 % | 7.59 % |

- 7,429 subdistricts take part. Five have no building table and two are alone in their district.
- This release does better than plain floor area in 74 of 77 provinces. It does not in Nakhon Phanom, Narathiwat and Phuket.
- The square root does most of the work at this level. Leaving out other uses adds little between subdistricts and matters inside them: without it about 5.8 million people would still sit in buildings that are not homes (computation of 25 December 2026).
- The test reaches subdistricts. It says nothing about a single house.

## A round between two full computations

Release 0.2.0 is a round. `scripts/model/16_round.py` reads the published record of every building back, puts the places that came since on their buildings by the same matching and the same rules, and shares the people of every subdistrict again. 10,598 places were new to the model: 4,685 of Temple, 2,754 of Non-bank, 2,573 of Pharmacy, 363 of Hotel, 149 of Fitness, 38 of Luxury Brands, 33 of Playground, 2 of School and 1 of Hospital. 21 buildings turned out to have another use, 2,117 homes have a shop below, and 435 small shops left the homes. The test above gives the same result as before.

- Its own test: without a new place a round must give the published files. All area figures come out equal, and the files of 72 provinces byte for byte. In 33 subdistricts of Bangkok, Nonthaburi, Chon Buri, Chachoengsao and Phra Nakhon Si Ayutthaya the sum of weights comes out up to 0.42 % higher, because the record of some buildings names their shops where the whole ground floor had been taken.
- What it cannot do: take back a building whose place left its dataset (621 places), or look again at the land and the outlines of OpenStreetMap. The next full computation does both.

## Subdistricts without usable buildings

In 24 subdistricts (170,769 people) Building V4 has no buildings or almost none; five of them have no table at all. Their people are not placed in buildings. They are spread evenly over residential land of OpenStreetMap (15 subdistricts) or over the whole subdistrict (9), and `data/method.json#gaps` names each one. The page shows “–” for their homes, never 0.

## Files

| File | Holds |
| --- | --- |
| `data/areas.json`, `data/subdistricts.json` | people, homes, buildings, land with a home on it, the least land that holds half of the people, buildings left out by reason, ages, the people without a building, the four labels and the people of homes over a shop, for every area |
| `data/cells/<PROVINCE>.bin` (`RSC1`) | people by subdistrict and square of 3 arc-seconds (about 90 m), counted from 97°E 21°N, 10,800 columns; tenths of a person |
| `data/cells/TH.bin` (`RSN1`) | the country in squares of 60 arc-seconds (about 1.8 km) |
| `data/homes/<PROVINCE>.bin` (`RSH1`) | for every subdistrict its people, sum of weights, floor area and tile id, and the buildings whose use is known |
| `data/method.json` | parameters, test, gaps, pinned sources, and the size and SHA-256 of every file |
| `data/LICENSE.md` | the licence |

The address `e=building:<latitude>,<longitude>` opens one building of a subdistrict.

A square without people has no record: it is not a zero. The page reads the buildings of an open subdistrict from production tiles, judges each with the same rules (`js/model.js`) and the records of `data/homes`, and shares the people with the published sum of weights. In แขวงสีลม 96 % of the buildings come out within 20 % of the national run and the total within 3 %.

A circle counts each square by quarters: a quarter is in when its centre is. Against buildings added one by one round 496 retail places, half of the 1 km circles are within 0.4 % and nine in ten within 1.2 %; at 3 km 0.1 % and 0.3 %; at 400 m 1.5 % and 3.6 %. Ages in a circle follow the mix of each subdistrict it touches, so they cannot say which home has children or older people. A circle across the border counts the Thai side only.

## Limits

- A figure for one building is an estimate. Read areas, or circles of 500 m and more.
- Where OpenStreetMap is thin, buildings without evidence count as homes by their size.
- Second homes and empty homes get people like any other home.
- Heights come from a model and are wrong for single buildings.
- Building V4, the register and the evidence have different dates.

## Colours

`density.area` for people per km² (100 to 30,000 in squares; 3 to 10,000 for the country), `count` for people in a building (1 to 100) and `density.household` for people per home (1.5 to 8). Each scale is fixed for the whole country, logarithmic, with all 41 LDS 0.9.7 samples, the same HEX on both themes and ends marked ≤ and ≥.

## Rebuild

The scripts are in `scripts/model`, numbered in order. They need the production tables and tiles, the OpenStreetMap extract and the pinned datasets in a working folder outside this repository (`RES_WORK`), a clone of Population (`RES_POPULATION`), Python with numpy, scipy, shapely and osmium, and a C compiler for `mvtfast.c`. 16, 17 and 18 make a round from the published files, the tiles and a list of new places. `tests/data.test.js` checks what they wrote.

`node scripts/point-pack/build.mjs --population <clone of Population> --out <folder>` turns the published files into the point pack: the same squares, one file a degree square, with the ages and the five-year change of every subdistrict. Its circles equal the page's; its bytes must equal `scripts/point-pack/SHA256SUMS`. The pack of release 0.2.1 is `resident-point-pack-2026-11-r2`: the format, the reader and the total of every subdistrict are those of `r1`; only the share of each building moved with the round of 31 December 2026 (at most 22 people, 0.2 %, in the twelve test places at six distances). The market sections of the other pages count the same people from coarser squares (`data/market/homes` of Administrative Area, about 180 m): within 1 km the two differ by about 1 %, so a figure is only ever compared at the same point.

## Terms of the data in this repository

The data is under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), because part of the footprints and the evidence that decides which buildings count as homes come from OpenStreetMap. © OpenStreetMap contributors. The notice is [data/LICENSE.md](data/LICENSE.md).

Only data that may be published under the ODbL goes into `data/`.

## Names, links and people round a point (release 0.2.0)

- **A name typed.** The list under the search box is made in the browser from the data of this page (`js/find.js`) and from the names of provinces, districts and subdistricts of CityMETER · Administrative Area (`data/market/names.json`). A name written another way, on the other keyboard layout or with a word one or two keys off is still found; a guess stands apart under its own heading. A press opens the view the name means, and nothing in the data changes.
- **People round a point.** About how many people live within a distance of a point comes from CityMETER · Resident: the registered people of November 2026, shared over the buildings that should be homes, in squares of about 180 m. It is an estimate, rounded to two figures. It says nothing about who passes by, who buys, or tenants and workers registered elsewhere.
- **Kept places.** A place kept with «เก็บ» stays in the reader's own browser; which place it is, is never sent.

## Counting the use of the page (release 0.2.1)

When the page is left, one line of numbers goes to citymeter.pages.dev itself: which page, its language, a small or a wide screen, opened from another page of the site, by a link or by itself, first time, again or often, the seconds it was on screen, and how many times something was opened, found by typing, shared, kept, compared or followed (`js/shell/tally.js` holds the whole list). There is no name of a place in it, no words typed, no address, no code for a reader or a device, and no cookie; nothing ties one line to another. The lines are kept for up to three months, and totals after that. A line under the answer says so and turns it off for that browser; a browser that asks not to be tracked is not counted, and neither is a copy of the page on another site.
