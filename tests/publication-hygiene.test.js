/**
 * Publication hygiene: the research register stays internal. No sheet, document, deck or Drive file id may stand in the
 * tree, in a link or bare, and no spreadsheet file either; the master is named by its title, tab, export date and
 * SHA-256 (data/places.json `meta.master`). The repository's own files (the shared shell apart, which is the family's)
 * name no production API address and none of the words kept for internal work.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['.git', 'node_modules', 'evidence', 'dist', '.handoff-stage', '.cache']);
const LINK = /(?:docs\.google\.com\/(?:spreadsheets|document|presentation)\/d\/|drive\.google\.com\/(?:file\/d\/|drive\/folders\/|open\?id=))[A-Za-z0-9_-]{20,}/;
const bareId = text => [...text.matchAll(/['"`](1[A-Za-z0-9_-]{32,43})['"`]/g)].some(m => /[A-Z]/.test(m[1]) && /[a-z]/.test(m[1]));
// Built from pieces so this file does not hold the words it looks for.
const WORDS = ['lando' + 'meter\\.com/api', 'city' + 'meter-pages-deploy', 'sso-city' + 'meter', 'yo' + 'lk'];
const INTERNAL = new RegExp([...WORDS, 'mon' + 'tri(?!-th)'].join('|'), 'i');
// A source's own words (the name of a place, a link) may hold a name that is also a person's: the rows are checked for the other words only.
const INTERNAL_IN_ROWS = new RegExp(WORDS.join('|'), 'i');
const isRows = rel => rel === 'data/places.json' || /^data\/p\/\d\d\.json$/.test(rel);
// A production area id is a UUID; none belongs in a new repository.
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/i;

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out); else out.push(p);
  }
  return out;
}
const TEXT = /\.(js|mjs|json|geojson|md|html|css|py|txt|webmanifest)$/;
const shared = rel => rel.startsWith('js/shell/') || rel === 'tests/shell.test.js' || rel.startsWith('assets/lds/');   // the family's shared bytes

test('no sheet, document or Drive file id and no spreadsheet file in the tree', () => {
  for (const p of files(ROOT)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    assert.ok(!/\.(xlsx|xls|ods|csv)$/i.test(rel), `${rel}: no spreadsheet file`);
    if (!TEXT.test(rel) || statSync(p).size > 20e6) continue;
    const text = readFileSync(p, 'utf8');
    assert.ok(!LINK.test(text), `${rel}: a link with a Google file id`);
    assert.ok(!bareId(text), `${rel}: a bare Google file id`);
  }
});

test('the patterns catch an id and pass a placeholder or a hash', () => {
  // The sample addresses are put together here, so that no file of the tree holds such a link as text.
  const docs = ['docs', 'google', 'com'].join('.'), drive = ['drive', 'google', 'com'].join('.');
  assert.ok(LINK.test(`https://${docs}/spreadsheets/d/1${'aB_'.repeat(14)}/edit`));
  assert.ok(!LINK.test(`https://${drive}/file/d/private/view`));
  assert.ok(bareId(`'1${'aB_'.repeat(14)}x'`));
  assert.ok(!bareId(`'${'0f'.repeat(32)}'`));
  assert.ok(UUID.test(['0b5c2d1e', '7a3f', '4c9b', '8e21', '5d6f7a8b9c0d'].join('-')));
  assert.ok(!UUID.test('86dc558a3124aab55ababe0b874cc1aa41469a6ba6ed3e077d99b25d9a70419d'));
});

test('the repository’s own files name no production API address, no production area id and no internal word', () => {
  for (const p of files(ROOT)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    if (shared(rel)) continue;
    if (!TEXT.test(rel) || statSync(p).size > 20e6) continue;
    const text = readFileSync(p, 'utf8');
    const hit = text.match(isRows(rel) ? INTERNAL_IN_ROWS : INTERNAL);
    assert.ok(!hit, `${rel}: ${hit?.[0]}`);
    const id = text.match(UUID);
    assert.ok(!id, `${rel}: a UUID (${id?.[0].slice(0, 8)}…)`);
  }
});

test('the data names its master without a link', () => {
  const {meta} = JSON.parse(readFileSync(join(ROOT, 'data/places.json'), 'utf8'));
  assert.equal(meta.master.url, undefined);
  for (const k of ['title', 'tab', 'exportSha256', 'exportedOn', 'rows']) assert.ok(meta.master[k], k);
});

test('nothing of the research register beyond the minimal facts of a listing is in the tree', () => {
  // Tabs the builder reads but does not publish: place history, abandoned-temple land, review notes, geocoding logs.
  const report = JSON.parse(readFileSync(join(ROOT, 'data/build-report.json'), 'utf8'));
  assert.ok(Array.isArray(report.notInThisRelease) ? report.notInThisRelease.length >= 2 : Object.keys(report.notInThisRelease).length >= 2);
  for (const p of files(join(ROOT, 'data'))) {
    const rel = relative(ROOT, p).split('\\').join('/');
    const text = readFileSync(p, 'utf8');
    assert.doesNotMatch(text, /researcher|reviewer_note|review_note|หมายเหตุผู้วิจัย/i, `${rel}: no researcher note`);
  }
  // The detail of a listing has eight fields and no other (tests/data.test.js checks every value of them): the six of
  // 0.1.x, and since 0.2.0 the official code of the subdistrict the listing stands in and how it came to stand there.
  const one = JSON.parse(readFileSync(join(ROOT, 'data/p/10.json'), 'utf8'));
  assert.deepEqual(Object.keys(one).sort(), ['detail', 'districts', 'province']);
  assert.deepEqual(one.detail.fields, ['subdistrict', 'districtLabel', 'url', 'pointRef', 'pointReadOn', 'sameAs', 'sub', 'subBy']);
});

test('no raw working file of the map data is in the tree: no extract, no line-delimited outlines, no workbook', () => {
  // The rings the page reads are in data/geo/grounds-<n>.json, each with its licence line (tests/name-points-grounds.test.js).
  for (const p of files(ROOT)) {
    const rel = relative(ROOT, p).split('\\').join('/');
    // (tests/fixtures/mvt-sample.pbf is the family's sample vector tile for the tile reader, no extract.)
    assert.ok(!/\.(osm\.pbf|osm|o5m|jsonl|ndjson|gz|zip|xlsx|pkl|sqlite|gpkg)$/i.test(rel), `${rel}: a raw working file`);
  }
  // The sample check is named by its numbers only: none of its evidence links is published.
  const report = JSON.parse(readFileSync(join(ROOT, 'data/build-report.json'), 'utf8'));
  assert.doesNotMatch(JSON.stringify(report.namePoints.sampleCheck), /https?:/, 'no evidence link of the sample');
  assert.match(report.namePoints.sampleCheck.verdictsFrom, /evidence links are not published/);
});
