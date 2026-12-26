# CityMETER Resident · 0.1.8

Where registered people live, down to each building of Thailand: 65,627,487 people of 7,436 subdistricts (November 2026) shared over the buildings that should be homes, with the reason for every building, a test on the register itself, and people counted round any point. One page in Thai; `?lang=en` reads it in English.

- [Product statement](PRODUCT_STATEMENT.md): the question, who it is for and what the page must do
- [Data method](DATA_METHOD.md): sources, rules, the test, files and limits
- [Rules for changes](AGENTS.md) and [the review record](handoff/VERIFICATION.md)

Every building has a link: `?at=BKK/S/100402&e=building:13.72350,100.52824`.

Figures by building, square and circle are modelled. They are registered people, not the number who actually live there, and not customers.

## Preview and check

Serve the demo's **parent directory** over HTTP and open `/resident/`. The page reads sibling demos by relative address: `administrativearea/` (province outlines, monthly register) and `pharmacy/` (district and subdistrict outlines).

```sh
npm test
python3 scripts/build-pages.py                       # after adding a module, or with --tag for a release
node scripts/verify-live.mjs                         # the published files against this commit
node /path/to/CityMETER/scripts/check-new-demo.mjs . --family /path/to/administrativearea
```

## Where things are

| File | What it does |
| --- | --- |
| `js/app.js` | state, loading, the map, the controls |
| `js/model.js` | the rules for one building, the readers of the data files, the circle (pure) |
| `js/buildings.js`, `js/massing.js` | people of the Building V4 records handed to the 3D buildings drawn |
| `js/grid.js`, `js/scales.js` | the squares with people, and the colours |
| `js/panel.js`, `js/tray.js`, `js/trend-view.js` | the panel, the three views under the map, the register by month |
| `js/shell/` | the family's shared code, byte for byte |
| `scripts/model/` | the national computation, in order |
| `scripts/point-pack/` | the files a service needs to say how many people live round any point, with their reader and checks |

## Licence of the data and credits

The data is under the [ODbL 1.0](data/LICENSE.md).

Civil registration, Department of Provincial Administration, via CityMETER · CityMETER Building V4 (3D-GloBFP, CC BY 4.0; Open Buildings v3; OpenStreetMap, ODbL 1.0) · © OpenStreetMap contributors (ODbL 1.0) · base map OpenFreeMap © OpenMapTiles.
