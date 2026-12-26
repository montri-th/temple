# CityMETER Temple — rules for whoever changes this repository

Started 2026-12-25 (release 0.1.0), at the owner's request for a demo web of every dataset that has a research master.

Release 0.1.1 (2026-12-25): no map label for an area at zero: a label only for an area that holds a listing under the current filters, or for the selected area.

Release 0.1.2 (2026-12-25): citymeter-shell 0.7.8: the dataset picker lists this demo and the six others that joined with it.

Release 0.2.0 (2026-12-25): more places on the map, each labelled by how its point was found: a listing without a point takes the point of the place of the same name on OpenStreetMap, as a position not verified; an opened listing shows its grounds and its buildings, seen from above; the page goes down to the subdistrict; counting is unchanged; citymeter-shell 0.8.0.

Release 0.2.1 (2026-12-25): citymeter-shell 0.8.1: the dataset picker also lists Resident, in Living.

Release 0.2.2 (2026-12-25): citymeter-shell 0.8.2: the dataset picker also lists Road Accessibility, in Living.

Release 0.2.3 (2026-12-25): citymeter-shell 0.9.0: the 3D scene has the look of its family (`js/look.js` → `js/shell/scene.js`): the opened place opaque and round-cornered among solid neighbours, a modelled height never above what a footprint of that size can have; the basemap's flat building footprints lie beneath the data colours, no longer above them; `js/shell/market.js` with `market.css` (reading the market) and `js/shell/freshness.js` (sources in their rounds) are in the shell, not used by this page yet.

Release 0.2.4 (2026-12-25): no link to GitHub on the page or in the documents it opens.

Release 0.2.5 (2026-12-25): citymeter-shell 0.10.0: See whether the services keep up with the people: residents per place against the province and the country, the hours people are likely to come, and how the main age groups change by 2030; the national map keeps the colour of every province; a flat first map uses the room beside the key, so the area is drawn larger; when a source is waiting for its next round the page says so under its sources, with the date its data reaches; when the main source of an answer is two rounds late, the page keeps the figures and stops giving the answer and the ranking.
Release 0.2.6 (2026-12-26): citymeter-shell 0.10.1: the dataset picker lists Non-bank, in Location; no data file changes.

This repository is the “many points” kind of the CityMETER demo family: the code of CityMETER · Grocery 0.5.2 (montri-th/grocery @ e83e5eb) carried to places of worship with the demo hub's recipe (montri-th/CityMETER `docs/new-demo/STARTER.md`): the same layout, camera, panels, map code and family rules. What belongs to this dataset is `scripts/build-data.py`, `data/`, `js/model.js`, `js/hierarchy.js`, `js/profile-model.js`, `js/chart-model.js`, `js/panel.js`, `js/places-layer.js`, `js/pins.js`, `js/grounds.js`, `js/subdistricts.js`, `js/lang-en.js`, `temple.css` and the documents.

## The rule of this release

At the owner's request the page shows the data as completely as the research register has it, and says of every listing what the register says. Never go back on any of these without a new decision:

- The default view holds every listing (53,045): the 52,630 that pass the register's count rule and the 415 that wait. No filter is set at the start; nothing sits behind a switch because the register has not finished checking it.
- The first screen gives both numbers side by side, with the unit “รายการในทะเบียนวิจัย / listings in the research register”. No headline, finding or description reads as “Thailand has N places of worship”. No listing is called open, verified or official.
- Every listing carries its status in Thai and in English (`data/places.json` `status`), and the reader can filter by it.
- An area total, the map colouring, the charts and the first finding add a listing once: a listing flagged as possibly the same place as another source's listing, a cancelled duplicate, and a notice-only row that resembles a listing already in the total are shown and labelled and never added (flag bit 5 of a row).
- A listing with no province is in the national list and the table, labelled “ยังไม่ระบุจังหวัด / province not stated”, and in no province's total.
- A point the register records and has not selected is drawn only with the cue “ตำแหน่งยังไม่ยืนยัน / position not verified”: a hollow mark of the group colour and the words — shape, never a second colour, never opacity on a data colour. Every point is a reference point, never an entrance.
- Still out, whatever else changes: telephone numbers, street addresses, personal names, researcher notes, clergy and adherent counts, rows from a source the register closes to outside use (this master marks none; the builder stops on a rights value it does not know).
- The licence paragraph of `DATA_METHOD.md` (section 4) states what the register records about each source's licence. Keep it exact; never soften it, never drop it, never present the page as a licence grant.

## The rules of release 0.2.0

At the owner's request the page shows more of what the register holds — a point for a listing found under the same name on OpenStreetMap, the grounds of a place, its buildings, the subdistrict — and labels each by how it was found. Never go back on any of these without a new decision:

- Counting is what release 0.1.2 counted. A point only places a listing on the map and, with it, in a subdistrict: it never changes what is shown, what is counted, an area total, a status or the first finding (`tests/name-points-grounds.test.js` against `tests/fixtures/release-0.1.2.json`).
- A listing that has a point keeps it. A listing without one may take the point of the place of the same name on OpenStreetMap from the register's tab `25_OSM_NAME_POINTS`, under the builder's guards, as a class of its own (point kinds 6 and 7 of `data/places.json`). It is drawn as every point nobody has checked — the hollow mark and “ตำแหน่งยังไม่ยืนยัน / position not verified” — and its panel says how it was found, in the words of its own area (ตำบล/อำเภอ, แขวง/เขต in Bangkok).
- Never call such a point verified, checked or confirmed. The sample check supports the name and the area of a match, not the position (`DATA_METHOD.md` section 12, to be kept exact); its evidence links and its row verdicts are never published.
- The builder never matches a name or a distance itself. It reads the tab and stops on a value it does not know (`NAME_METHODS`, `NAME_USE`, `NAME_CHECK`): when the register marks a row as checked, read the words of the page again before widening the vocabulary.
- Grounds are outlines from OpenStreetMap in files of their own (`data/geo/grounds-<n>.json`: the line “© OpenStreetMap contributors (ODbL 1.0)” inside, at most 400,000 bytes a file, coordinates of 6 decimals at most). They are drawn as lines only — no fill, no data colour. A size is said in ไร่ and square metres with the words “บริเวณตามแผนที่ OpenStreetMap ไม่ใช่เนื้อที่ตามเอกสารสิทธิ์”: context from a map, never a ranking, never a capacity; nothing on the page is ordered by it. A raw OpenStreetMap working file is never committed (`tests/publication-hygiene.test.js`).
- The building of an open listing comes from the shared finder (`js/shell/venue-campus.js` `installPlaceBuildings`, `locateSites: false`), never from a name: the buildings that stand in its grounds, else the building its point stands in, else the nearest within 25 m with the shared words, else none — said plainly.
- An opened listing is seen from above: the shared camera's `model` preset (pitch 60°, bearing 28°, a 14° field of view), fitted to its grounds with a margin, else to the building at its pin with what stands round it at zoom 16.5 at most; never the eye-level view. The buildings the page colours as the listing's own are opaque (`js/grounds.js` `PLACE_VIEW`, `placeFrame`, `fitPlace`).
- Province → district → subdistrict with the shared module (`js/shell/subareas.js`; outlines and official names read from CityMETER · Administrative Area). Where a listing stands is the build's word (`data/p/<code>.json` `sub`, `subBy`): by its drawn point, else by a subdistrict text that is exactly an official name of its own district — never a near spelling, never a distance. What cannot be placed stays counted one level up and is named in one line with its number; a subdistrict at zero in a district that holds such listings reads “ยังไม่ทราบ / not known”, never zero. A point never moves a listing to another district than the register states.
- Rows are counted, never “temples”. No count of people, no income, no footfall.

## Family rules

- LDS 0.9.7 (v0.9.7-owner.1, standalone-0.9.7-r1, color-srgb-10, SHA-256 d3085cbc…5432d96) and the map-first CityMETER layout. Colours come only from `assets/theme.css` and `js/scales.js`; never approximate a value by eye.
- Colour scales always use all 41 LDS samples (`js/scales.js`, rank-41). The same HEX on both themes; no opacity on a data colour; zero is a measured fact, never a level; missing is never zero.
- Aha first: the first paint says what is counted, then the share of the area total held by its top children, with numerator and denominator. Snapshot numbers in the handoff are fixtures, never UI constants.
- Focus + quiet: detail only for the focused part; the rest stays visible but quiet.
- One mark is one listing; never aggregate points.
- Secondary items (credits, labels, counters, badges, the legend) never cover or pull attention from the content.
- Every page is bilingual TH/EN (`<meta name="citymeter:languages" content="th en">`, `js/lang.js`, `js/lang-en.js`). Province and district names come from the data's own English; a listing's name, a subdistrict and a district label a source wrote stay as their sources write them. Before a release, walk the English page and read `window.__citymeterI18n.missing`; `tests/language.test.js` reads the same dictionaries.
- Discovery: every page carries `<meta name="robots" content="noindex, nofollow">`; no robots.txt block, no sitemap, no canonical to landometer.com (`tests/discovery-and-group.test.js`).
- Copy: short, natural Thai; a number, a name and a phrase each stand in their own element so the English page can translate them; limits live behind “วิธีจัดทำข้อมูล” (`DATA_METHOD.md`).
- Every figure carries dataset · source · date · boundary: every view ends with exactly one provenance line (`js/panel.js`), which also names the source of the area context when it shows, the day of the OpenStreetMap data when the view stands on points or grounds from it, and the outlines of the subdistricts when it counts by them.
- No text below 12 px. No decorative brackets or coloured left rails. Visible focus everywhere.
- Map labels (0.1.1): under the current filters, the search included, an area gets a label only when a listing is added into its total, or when it is the selected area. An area at zero keeps its zero colour on the map and its place in the key and the charts; it gets no label (`js/hierarchy.js` `labelledAreas`, `tests/map-labels.test.js`).
- Review actual Thai and English at desktop and 393 px in light and dark before claiming a change is done; local renders are not proof of a live release.
- Anything that needs editing in the research register is done there by the research team, then re-exported and rebuilt with `scripts/build-data.py`; never patch `data/` by hand.
- Public files, commits and pull requests never quote the owner (write “at the owner's request”), never carry a sheet or Drive id, a production API address, a credential or a person's data (`tests/publication-hygiene.test.js`).

## This dataset

- Data: `data/places.json` from the research master (CityMETER Temple Thailand — Research Master, registry `research.TH.temple`, tab `01_PLACES`), built by `scripts/build-data.py`. The export itself stays outside the repository; its SHA-256 is in `data/build-report.json` and `handoff/product-brief.json`.
- Count rule: A listing passes the count rule when a source register or directory lists it, the research register keeps it in its active scope, it has a province, and it is not flagged as possibly the same place as another source’s listing. Cancelled rows, held rows, places under construction, programmes without a fixed premise and places known from a notice only wait for a check. The research register has not confirmed any listing as operating today.
- Groups (six, the categorical series): the register's religion label of the place. A group is never a statement about the people of an area; the page has no per-resident measure for that reason.
- Areas: the province and district the register states, matched to the official names by exact spelling only — never a near spelling, never a distance. A district label that is not an official name of the province keeps the listing at its province and is shown as its source writes it. Where the register's district column is empty, the district is read from the address the source wrote only when that address names exactly one official district of the province after อำเภอ / อ. / เขต (flag bit 6 of a row; the listing says so); the address itself is never published. Below the district a listing stands in a subdistrict by its drawn point or by an exact official name (the rules of release 0.2.0, `DATA_METHOD.md` section 14).
- Points: the register's selected points (statuses `osm_element_matched`, `published_point_cited`), its recorded candidates, drawn only when unambiguous (`DATA_METHOD.md` section 6), and since 0.2.0 the points its tab `25_OSM_NAME_POINTS` finds under the same name for listings without a point (section 11). Never add a point by matching a name or a distance here: the matching is the register's, the builder only applies its guards.
- Sources: one entry per source and date (`data/places.json` `sources`), each with the licence class the register records. A listing links to its source's page; where a listing's own page spells a street address in its link, it links to the source's start page (`ADDRESS_NAMED_PAGES` in the builder).
- Area context (`js/trend-view.js`, STARTER §7): the panel shows “คนในทะเบียนราษฎร” of the country, the province or the district, read by relative URL from CityMETER · Administrative Area. It is context for the area — never a number of adherents, never a figure about a place of worship. This dataset has no series of its own yet: the register's place-history tab is not published in this release, and no history is invented for records without dates.
- The table is drawn only while it is open, and a long list takes its order from one collation of the register (`js/profile-model.js`): keep both, the register has 53,045 rows.

## Shared shell

- `js/shell/` is citymeter-shell (`js/shell/manifest.json` names the version, 0.8.0), the same bytes as in every other demo. Never edit it in one repository: change it in every repository that carries it and rebuild `js/shell/manifest.json` from the bytes (`tests/shell.test.js`, the same file everywhere, checks each hash). `navigation.css`, `trend.css`, `subareas.css` and the control font are shared bytes too.
- Every optional file has an entry in `PARTIAL` (`js/app.js`) and its failure calls `partial(key)`: the subdistrict outlines (`subareas`) and a grounds file (`grounds`) too.
- On the CityMETER Pages site the modules are also served from a versioned path with a one-year cache: never give a module an address relative to the page; keep data fetches relative (`data/…`, `../administrativearea/data/trend/…`, `../administrativearea/data/subdistricts/…`). That site sends a Content-Security-Policy: a new outside host must be added there first.

## Release

- One cache tag `?v=YYYYMMDD-rN` on every entry of `index.html` (and through its import map on every module), together with `package.json` version, `design-intent.json` and `handoff/product-brief.json` (`productVersion`, `releaseTag`, `delivery.cacheTag`). A new module must be added to the import map (`tests/module-imports.test.js`).
- `npm test`, then `node <hub>/scripts/check-new-demo.mjs . --family <another demo>` (files, shell, discovery, languages, versions, identity, trend, trend-files, hygiene, budget).
- The portal's file budget is 250 files for this demo (`assets/`, `js/` and root `.css` count twice): the data stays in one file per province, and the grounds in one file per first digit of the province code (nine files).
- A merge into `main` publishes: it needs the owner's approval each time.
- Since release 0.1.2 (citymeter-shell 0.7.8, 2026-12-25, at the owner's request) the dataset picker of every demo lists this one and the six others that joined with it — Land: Condominium, Shophouse for Rent, Shophouse for Sale; Location: Market and Food Court; Living: Arts and Edutainment, Park, Temple — and the shell carries `js/shell/venue-campus.js` (a mall's whole campus in 3D). This page draws no mall campus: only the shell files change.
- Since release 0.2.0 (citymeter-shell 0.8.0, 2026-12-25) the page uses the shell's subdistricts (`js/shell/subareas.js`, `subareas.css`) and its building finder for places that are no shops (`js/shell/venue-campus.js` `installPlaceBuildings` with `locateSites: false`). This page still draws no mall campus.
- Since release 0.2.1 (citymeter-shell 0.8.1, 2026-12-25, at the owner's request) the dataset picker also lists Resident, in Living.
- Since release 0.2.2 (citymeter-shell 0.8.2, 2026-12-25, at the owner's request) the dataset picker also lists Road Accessibility, in Living.
- Since release 0.2.3 (citymeter-shell 0.9.0, 2026-12-25): the 3D scene has the look of its family (`js/look.js` → `js/shell/scene.js`): the opened place opaque and round-cornered among solid neighbours, a modelled height never above what a footprint of that size can have; the basemap's flat building footprints lie beneath the data colours, no longer above them; `js/shell/market.js` with `market.css` (reading the market) and `js/shell/freshness.js` (sources in their rounds) are in the shell, not used by this page yet.
- Since release 0.2.5 (citymeter-shell 0.10.0, 2026-12-25): See whether the services keep up with the people: residents per place against the province and the country, the hours people are likely to come, and how the main age groups change by 2030; the national map keeps the colour of every province; a flat first map uses the room beside the key, so the area is drawn larger; when a source is waiting for its next round the page says so under its sources, with the date its data reaches; when the main source of an answer is two rounds late, the page keeps the figures and stops giving the answer and the ranking.
- Since release 0.2.4 (2026-12-25, at the owner's request) the page and the documents it opens have no link to GitHub: a source kept there is named in words, `safeURL` refuses its address, and `tests/no-github-link.test.js` keeps it so.
