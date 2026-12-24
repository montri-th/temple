# Verification record — release 0.1.2 (2026-12-25)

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
