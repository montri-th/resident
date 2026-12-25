# CityMETER Resident

- Living demo. The question is where in an area its registered people live, down to each building, and how many are round a point.
- **The subdistrict's own total is always the start.** People are shared over the homes of their subdistrict only and add up to its register exactly. District totals appear in the test alone; wherever the test is explained, say first that the page itself uses subdistrict totals (at the owner's request, 25 December 2026).
- A person is a name in a house register (`t_tot`). Never call the figure residents who actually live there, customers, visitors or footfall. Modelled figures (a building, a square, a circle) carry “about” / «ราว»; the register's totals do not.
- Missing is never 0: a subdistrict without usable buildings shows “–” for homes and says why (`data/method.json#gaps`); a square without people has no record.
- `scripts/model/09_rules.py` and `js/model.js` hold the same rules and values. Change both, rebuild every file of `data/`, and run the tests: they compare the page with the national run building by building in แขวงสีลม and circle by circle at three places.
- A change of a rule or a value needs the test of `DATA_METHOD.md` again, on the 13 provinces it was set on and on the 64 others. Never tune by province. Keep the page honest about provinces where the method is no better.
- Scene family: area (`design-intent.json#sceneFamily`), the look of Commercial District: an open subdistrict is a frame, the camera is the family's architectural model (pitch 60, bearing 28, field of view 14), buildings in the frame are solid with the family's corners, lift and fade, everything outside is quiet. One difference, put to the owner as a proposal: the buildings take the data colour, because people per building is the data of this page. When the family's shared scene file arrives, read the numbers from it.
- Buildings: OpenStreetMap first, Building V4 where it has none (D35). People belong to Building V4 records; `js/buildings.js` hands them to the pieces drawn, and nobody may be lost on the way.
- Every bar in the panel is a button: it opens the areas it stands for, and each of them opens its area; in a subdistrict it outlines its buildings on the map. Limits stay in the help and the documents; on the screen the word “about”, the legend and the source line carry them. Credits stay small and never over the content.
- Colours: exact LDS 0.9.7 values, the same on both themes, all 41 samples, fixed national scales with marked ends. No opacity on a data colour. A building that is not a home has the neutral no-data tone.
- Outlines come from Administrative Area and Pharmacy by relative address, the monthly register from Administrative Area's packs. Keep the panel, the tray and the table usable when any of them, or the map, fails to load.
- Keep shell 0.7.8 and its shared files byte-identical to the family manifest. Update shared files only through a coordinated family release.
- Keep Thai and English complete, keyboard focus visible and reduced motion honoured. All views are noindex and nofollow. One version and one cache tag across the product (`scripts/build-pages.py --tag`).
- Stay within 250 files on the portal (`tests/data.test.js`). Keep credentials, private project references, sheet or Drive ids and raw exports out of the tree and pull requests.
- OpenStreetMap is part of the evidence: keep “© OpenStreetMap contributors (ODbL)” on the map and in the documents.
- The family's menus, the CityMETER Pages site and Yolk change only after the owner's approval.
