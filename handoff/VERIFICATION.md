# Verification record — release 0.2.12 (2027-01-01)

**Release 0.2.12 (2027-01-01, cache tag `20270101-r5`):** citymeter-shell 0.16.0. The menu lists Condo for Sale, Condo for Rent and House for Sale, a link to a condominium or an estate of theirs opens it, and the list of what opens, grows or closes near a place names the place itself “here”. Otherwise this page looks and works as before. This demo's own tests pass.

**Release 0.2.11 (2027-01-01, cache tag `20270101-r4`):** citymeter-shell 0.15.0. A map that cannot start says why in plain words, a part of the page whose files a site does not hold leaves itself out, the market section says where a register does not reach, and a new block in it lists what opens, grows or closes near the place, each row with its year and the page it was read from. Otherwise this page looks and works as before. This demo's own tests pass.

**Release 0.2.10 (2027-01-01, cache tag `20270101-r1`):** citymeter-shell 0.14.0. Where the page is published its register arrives in parts: the whole country at once, with every point to about a kilometre, and the exact point and the sources of a place when a reader looks at its province. A place opens on its exact point as before, and every count, name and link is the same. The line under the answer that says use is counted also names the page of terms of use of the data. This demo's own tests pass.

**Release 0.2.9 (2026-12-31, cache tag `20261231-r7`):** citymeter-shell 0.13.0. Shared code only: this page looks and works as before. This demo's own tests pass.

**Release 0.2.8 (2026-12-31, cache tag `20261231-r5`):** citymeter-shell 0.12.0: how much the page is used is counted in totals, without knowing who; a line under the answer says what is counted and turns it off. No data file changes. This demo's own tests pass.

**Release 0.2.7 (2026-12-31, cache tag `20261231-r1`):** citymeter-shell 0.11.0: a name typed opens what it means, every view has a short link to send, a place can be kept and set beside another, and the market section says its findings as cards with the people who live round a point. No data file changes. This demo's own tests pass.

**Release 0.2.6 (2026-12-26, cache tag `20261226-r1`):** citymeter-shell 0.10.1: the dataset picker lists Non-bank, in Location. No data file changes. This demo's own tests pass.

**Release 0.2.5 (2026-12-25, cache tag `20261225-r9`):** citymeter-shell 0.10.0: See whether the services keep up with the people: residents per place against the province and the country, the hours people are likely to come, and how the main age groups change by 2030; the national map keeps the colour of every province; a flat first map uses the room beside the key, so the area is drawn larger; when a source is waiting for its next round the page says so under its sources, with the date its data reaches; when the main source of an answer is two rounds late, the page keeps the figures and stops giving the answer and the ranking. The whole test suite passes on this release. The data files are those of release 0.2.4; everything below was recorded for that release unless it says otherwise.

**Release 0.2.4 (2026-12-25, cache tag `20261225-r8`):** no link to GitHub on the page or in the documents it opens. No data file changes; this demo's own tests pass. The record of release 0.2.3 follows.

**Release 0.2.3 (2026-12-25, cache tag `20261225-r7`):** citymeter-shell 0.9.0: the 3D scene has the look of its family (`js/look.js` → `js/shell/scene.js`): the opened place opaque and round-cornered among solid neighbours, a modelled height never above what a footprint of that size can have; the basemap's flat building footprints lie beneath the data colours, no longer above them; `js/shell/market.js` with `market.css` (reading the market) and `js/shell/freshness.js` (sources in their rounds) are in the shell, not used by this page yet. The whole test suite passes on this release. The data files are those of release 0.2.2; everything below was recorded for that release unless it says otherwise.

**Release 0.2.2 (2026-12-25, cache tag `20261225-r6`):** citymeter-shell 0.8.2: the dataset picker also lists Road Accessibility, in Living. No page module, data file or asset changes; this demo's own tests pass. The record of release 0.2.1 follows.

**Release 0.2.1 (2026-12-25, cache tag `20261225-r5`):** citymeter-shell 0.8.1: the dataset picker also lists Resident, in Living. No page module, data file or asset changes; this demo's own tests pass. The record of release 0.2.0 follows.

**Release 0.2.0 (2026-12-25, cache tag `20261225-r4`):** more places on the map, each labelled by how its point was found; the grounds and the buildings of an opened place, seen from above; districts and subdistricts. What is shown and what is counted are those of release 0.1.2. Everything in this section was run on the build machine on 2026-12-25; nothing of this release is published yet.

- `npm test`: 248 pass, 0 fail.
- `check-new-demo.mjs` of the demo hub (a copy that names citymeter-shell 0.8.0, `--family` a demo that carries it): all 11 checks pass — files, shell (27 files of citymeter-shell 0.8.0), discovery, languages, versions, identity, trend, trend-files, hygiene, campus, budget (191 of 250 files on the portal).
- Data: `scripts/build-data.py` run again from the same inputs writes the same bytes; run again on the last outlines of CityMETER · Administrative Area (commit `6319ec3`: the same outlines, 32 more English names) it changes nothing but that commit and its hash. Inputs: the export of the research register read on 2026-12-24 (SHA-256 `86dc558a3124aab55ababe0b874cc1aa41469a6ba6ed3e077d99b25d9a70419d`, 53,045 rows), the workbook of the points found by name (SHA-256 `aad41c1cac98975a7f68056457fda6ed276ec02ebf91061c56c0c6aac72161a3`, 6,546 rows) and the outlines cut from the OpenStreetMap extract of 2026-12-24 (SHA-256 `0b0dd8f07bb6ff15d49f5c93807f55293d686cb9e884f8deea7e869163367f0b`).
- Points: 6,486 listings have one, 1,801 before. 329 are the register's selected points, 1,472 are recorded by the register and not checked, 4,685 are new: the place of the same name in the same subdistrict (4,378) or district (307) on OpenStreetMap. No listing's earlier point moved.
- What the sample of 60 supports: the name and the area of a match, not its position (1 at the same place, 59 “a place of this name is in this subdistrict or district”, 0 wrong, 0 undecided). Every point found by name carries the cue “position not verified” on the map, in the list and on the panel.
- Grounds: 3,385 listings have an outline (9 files, 937,600 bytes, largest 256,234); 24 outlines of the workbook are left out, each with its reason in `data/build-report.json`. Sizes are measured from the map's outline and say so: they are not the area of a title deed.
- Areas: 52,785 of 53,045 listings stand in a district and 48,347 in a subdistrict (6,473 by their point, 41,874 by the exact official name the register states). For 333 listings the point stands in another subdistrict than the register's text names: the panel shows both.
- Rendered on 2026-12-25 in headless Chrome with MapLibre 5.6.2 (npm package). The basemap's tile host cannot be reached from the build machine: the pictures use buildings, roads and water cut from the same OpenStreetMap extract. Thirteen views: the country (light, dark), Chiang Mai, its city district, a subdistrict, a monastery with its grounds and its 44 buildings (light, dark), a point found by name inside grounds, a point beside a building, a place where the map draws no building; English at 393 × 740 for a monastery, a province and a subdistrict (dark). No page error, no sideways scroll, no clipped text, nothing under 12 px. The one request that failed in the opened-place views is Shopping Center's file of building units, which the harness does not serve; the page goes on without it.
- An opened place is seen from above: pitch 60 · bearing 28 · field of view 14, fitted to its grounds, or to its building with what stands round it; the opened buildings are opaque.
- Not checked: the live page of this release and the real basemap; the 4,685 positions found by name, one by one; touch gestures on a real phone; browsers other than Chromium; the English wording by a reviewer.

## Release 0.1.2 and before

**Release 0.1.2 (2026-12-25, cache tag `20261225-r3`):** citymeter-shell 0.7.8 (25 files; the picker lists 47 demos). `npm test`: 197 pass, 0 fail. The data files are those of release 0.1.1; everything below was recorded for that release unless it says otherwise.

Release 0.1.1 changes one rule: no map label for an area at zero (`js/hierarchy.js` `labelledAreas`). The data files are those of 0.1.0, byte for byte.

## Automated

- `npm test`: 190 pass, 0 fail (run 2026-12-25 on the files of this release; `tests/map-labels.test.js` is new).
- `check-new-demo.mjs` of the demo hub, with another family demo as `--family`: every check passes (files, shell 0.7.7, discovery, languages, versions, identity, trend, trend-files, hygiene, budget — 176 of 250 portal files).
- Data: built on 2026-12-25 from the export of the research register read on 2026-12-24 (SHA-256 `86dc558a3124aab55ababe0b874cc1aa41469a6ba6ed3e077d99b25d9a70419d`, 53,045 rows of `01_PLACES`). The default view of the page holds 53,045 listings, the rows of the export; 52,630 pass the register's count rule and 415 wait. A second build from the same export gave the same files (the hashes of `data/build-report.json`).
- `tests/show-all-rule.test.js` holds the rule of this release: every listing in the default view, a listing that may repeat another in no area total, a point the register has not selected only with the cue “position not verified”, nothing withheld by this master.

## Rendered locally

Rendered on 2026-12-25 from the files of this release in headless Chromium (Playwright, software GL) with the pinned MapLibre 5.6.2. The basemap's tile host cannot be reached from the build machine, so the base map was blank and only the page's own layers drew. The area context was read from a copy of CityMETER · Administrative Area standing beside the page, as on the family's site.

| View | Ready after |
|---|---|
| Thai, light theme, 1440 × 900 | 4.4 s |
| English, dark theme, 1440 × 900 | 3.1 s |
| Thai, light theme, 393 × 740 | 2.3 s |
| English, dark theme, 393 × 740 | 1.1 s |
| English, Bangkok opened by its address (`?at=BKK`), 1440 × 900 | 1.5 s |
| Thai, a district opened by its address (`?at=BKK/D/1001`), 393 × 740 | 1.1 s |
| English, a listing whose position is not verified, opened by its address, 393 × 740 | 1.0 s |
| English, a listing whose district is read from its source's address, 1440 × 900 | 1.1 s |
| English, Bangkok with the groups chart and the table open, 1440 × 900 | 1.0 s |
| Thai, 393 × 740, processor slowed four times | 3.5 s |
| English, dark, 393 × 740, processor slowed four times | 2.8 s |

- In all eleven views the page became ready with no console error, no failed request for one of its own files, no sideways scroll, no clipped text, no text smaller than 12 px and no notice of a missing file; the map canvas was on the page, and the area context chart was in every view of an area.
- The build machine was shared with other work, so the times moved from run to run: over the runs of the night the four main views were ready in 1.0 to 5.1 s, and the 393 px views with the processor slowed four times in 2.8 to 12.1 s. All of it is local: a file took no network time. `data/places.json` is 4.6 MB (1.2 MB compressed) and the largest province file 0.3 MB.
- English pages: `window.__citymeterI18n.missing` was empty in every English view. A listing's name, a subdistrict and a district label stay as their sources write them; the language link reads “ไทย”.
- The first screen of the Thai overview read: “ประเทศไทย 53,045 รายการในทะเบียนวิจัย 52,630 ผ่านเกณฑ์นับของทะเบียนวิจัย 415 รอตรวจ รายการคือสิ่งที่ทะเบียนหรือทำเนียบของแหล่งระบุ ยังไม่ใช่สถานที่ที่ตรวจหน้างาน และยังไม่ยืนยันว่าเปิดทำการวันนี้ ข้อค้นพบแรก 13% ของยอดรายการอยู่ใน 3 จังหวัดนี้ เชียงใหม่ · นครราชสีมา · อุบลราชธานี 6,713 จาก 52,651 รายการ”.
- Its one provenance line read: “CityMETER Temple · ทะเบียนวิจัยศาสนสถาน อ่านเมื่อ 24 ธ.ค. 2569 · แหล่ง: ทะเบียนและทำเนียบของแต่ละแหล่ง วันที่ตามแต่ละแหล่ง · ขอบเขต: จังหวัดและอำเภอตามที่ทะเบียนวิจัยระบุ · คนในทะเบียนราษฎร: ทะเบียนราษฎร (CityMETER production) ผ่าน CityMETER Administrative Area อ่าน 13 ธ.ค. 2569”.
- Looked at in the screenshots: the country, a province, a district, a listing with a selected point, a listing with an unverified position (hollow mark and the words, on the map, in the list and in the detail), a listing with no province, the ranking chart, the groups matrix, the table, the help dialog and the phone sheet, in Thai and in English.
- Release 0.1.1, rendered again in the same harness: a search that leaves one listing (Thai, light theme, 1440 × 900) shows one label, “กรุงเทพมหานคร 1”, and no label at zero; before the change the same view carried labels at zero. The English phone view was rendered again too. In both: no console error, no failed request, nothing clipped, nothing below 12 px. The table above and the two paragraphs after it are the record of 0.1.0; those views were not rendered again.
- Not covered by this local render: the base map, 3D buildings and map labels (they need the tile host), touch gestures, and browsers other than Chromium.

## Live

- Release 0.1.0 was published on GitHub Pages on 2026-12-25 (commit `fe3f959`): 206 of 206 served files equal the repository byte for byte (01:29, Asia/Bangkok). Looked at in Chrome: the page loads with the base map, 53,045 · 52,630 · 415 show, no English text missing. A search that left one listing showed 15 province labels at zero; that is what release 0.1.1 changes.
- Release 0.1.1: the byte check and the walk of the live page are recorded with the next change of this file, because a file cannot record the check of its own commit.

## Not checked

- Whether a listing is a real place, or operates today: no field visit, and the research register itself accepts no listing as a verified site.
- The licence of any source. The page shows every listing at the owner's request; `DATA_METHOD.md` section 4 states what the research register records about each source's licence, and nothing here is a licence grant.
- The 3,807 districts read from a source's address, against a second source: the rule is an exact official district name of the listing's province, and no sample was compared with another record.
- The 1,472 positions the register has not verified, beyond one comparison: where a listing has both a selected point and a single recorded candidate (120 listings), the candidate lies within 139 m of the selected point.
- Real phones and a real network; a screen reader; colour-vision simulation.
- The English wording by a reviewer (it is a draft translation from the Thai).
