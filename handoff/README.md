# Handoff — CityMETER · Temple

Read in this order: `../AGENTS.md` (rules, and the rule of this release) → `../PRODUCT_STATEMENT.md` (who and what) → `../DATA_METHOD.md` (how each figure is made, and the licence situation as the research register records it) → `product-brief.json` (the same facts for a machine) → `VERIFICATION.md` (what was checked, and what was not).

- `npm test` before any change; one task at a time; keep the family rules of `../AGENTS.md`.
- What belongs to this dataset: `../scripts/build-data.py`, `../data/`, `../js/model.js`, `../js/hierarchy.js`, `../js/profile-model.js`, `../js/chart-model.js`, `../js/panel.js`, `../js/places-layer.js`, `../js/pins.js`, `../js/grounds.js`, `../js/subdistricts.js`, `../js/lang-en.js`, `../temple.css`. The rest of `../js/` is the map code of the demo kind and `../js/shell/` is the shared shell (never edited here).
- Data changes are made in the research register, then rebuilt with `../scripts/build-data.py`; `../data/build-report.json` is the builder's own account of a build.
- Release 0.2.0: points found under the same name on OpenStreetMap, grounds, buildings and subdistricts. Read “The rules of release 0.2.0” in `../AGENTS.md` and sections 11–14 of `../DATA_METHOD.md` first. The inputs of a build stay outside the repository: the export of the research master, the workbook of the register's tabs 25–27, the outlines of the grounds and a checkout of CityMETER · Administrative Area; their SHA-256 and commit are in `../data/build-report.json` (`inputs`).
