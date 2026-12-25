/**
 * The data files the page ships, checked against the builder's own account (data/build-report.json): every listing
 * has its detail in its province file, a point lies where its listing's province is, a name carries no contact
 * detail, and nothing beyond the minimal facts of a listing is in the tree.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {realModel, readJSON, buildReport} from './helpers.js';
import {PICTOGRAM_CONTRACT, NAV_ICON_CONTRACT} from '../js/navigation.js';
import {hasPoint, NO_PROVINCE_FILE} from '../js/model.js';
import {readProvinceFile} from '../js/geo-store.js';

const m = realModel(), report = buildReport(), places = readJSON('data/places.json');
const sha = rel => crypto.createHash('sha256').update(fs.readFileSync(new URL(`../${rel}`, import.meta.url))).digest('hex');
const files = new Map();
const provinceFile = code => { if (!files.has(code)) files.set(code, readJSON(`data/p/${code}.json`)); return files.get(code); };

test('the files are the ones the builder wrote: every hash of the build report holds', () => {
  const listed = Object.entries(report.files);
  const grounds = Object.values(places.meta.grounds.files);
  assert.equal(listed.length, 3 + 77 + 1 + grounds.length, 'places, areas, province frames, 77 province files, the file of the listings with no province, and the grounds files');
  for (const rel of grounds) assert.ok(report.files[`data/${rel}`], `the report names ${rel}`);
  for (const [rel, f] of listed) {
    assert.equal(fs.statSync(new URL(`../${rel}`, import.meta.url)).size, f.bytes, rel);
    assert.equal(sha(rel), f.sha256, rel);
  }
  assert.equal(report.masterExportSha256, places.meta.master.exportSha256);
  assert.equal(report.masterReadOn, places.meta.readOn);
  assert.ok(report.builtOn >= report.masterReadOn, 'built on or after the day the master was read');
});

test('a row holds the minimal facts of a listing and nothing else', () => {
  assert.deepEqual(places.fields, ['key', 'g', 'k', 'name', 'p', 'd', 's', 'st', 'f', 'lon', 'lat']);
  assert.ok(places.rows.every(r => r.length === 9 || r.length === 11), 'a row without a point carries no coordinate');
  assert.deepEqual(Object.keys(places).sort(), ['fields', 'flags', 'groups', 'kinds', 'licences', 'meta', 'operation', 'points', 'rows', 'sources', 'status']);
  const text = JSON.stringify({...places, rows: []}) + JSON.stringify(report);
  assert.doesNotMatch(text, /monk|clergy|adherent|congregation|follower|พระสงฆ์จำนวน|จำนวนพระ|ศาสนิกชน|สมาชิก/i, 'no figure about clergy or adherents');
  assert.equal(places.meta.masterVerifiedSites, 0, 'the register accepts no listing as a verified site yet, and the data says so');
  assert.equal(places.meta.masterOperationVerified, 0);
});

test('statuses: the one that passes the count rule first, each reason a listing waits, and which ones an area total leaves out', () => {
  assert.deepEqual(places.status.map(s => s.id), ['counted', 'not_additive', 'event_notice_only', 'cancelled', 'held_anomaly', 'planned', 'not_fixed_premise', 'no_province']);
  for (const s of places.status) for (const k of ['th', 'en', 'shortTh', 'shortEn']) assert.ok(s[k], `${s.id}.${k}`);
  assert.deepEqual(places.status.filter(s => !s.inTotals).map(s => s.id), ['not_additive', 'cancelled']);
  assert.ok(places.status.slice(1).every(s => /^รอตรวจ/.test(s.th) && /^Waiting/.test(s.en)), 'a reason reads as “waiting: …”');
  assert.equal(places.status.reduce((a, s) => a + s.rows, 0), places.rows.length);
});

test('every listing has its detail in its province file, and the files hold every district outline', () => {
  const frames = readJSON('data/geo/provinces.json');
  assert.equal(frames.features.length, 77);
  assert.ok(frames.features.every(f => m.provinceByCode.has(String(f.id ?? f.properties?.k))));
  let seen = 0;
  for (const p of m.provinces) {
    const file = provinceFile(p.code), parsed = readProvinceFile(file);
    assert.equal(file.province, p.code);
    assert.deepEqual(file.detail.fields, ['subdistrict', 'districtLabel', 'url', 'pointRef', 'pointReadOn', 'sameAs', 'sub', 'subBy']);
    for (const di of m.districtsOf[p.index]) assert.ok(parsed.districts.has(m.districts[di].code), `${p.code} district ${m.districts[di].code}`);
    const own = m.rows.filter(r => r.p === p.index);
    assert.equal(parsed.detail.size, own.length, `${p.code}: one detail per listing`);
    for (const r of own) assert.ok(parsed.detail.has(r.key), r.key);
    seen += own.length;
  }
  const rest = readProvinceFile(provinceFile(NO_PROVINCE_FILE));
  const none = m.rows.filter(r => r.p < 0);
  assert.equal(rest.detail.size, none.length);
  assert.ok(none.every(r => rest.detail.has(r.key)));
  assert.equal(seen + none.length, m.rows.length);
});

test('links: https only, never a file-sharing or document link, never a person’s own page; a point link is OpenStreetMap’s', () => {
  const personal = /linkedin\.|facebook\.com\/(?:profile|people)|instagram\.com|tiktok\.com|x\.com\/|twitter\.com|line\.me|wa\.me|t\.me\//i;
  const shared = /docs\.google|drive\.google|sheets\.google|dropbox\.|onedrive|1drv\.ms|forms\.gle/i;
  let links = 0, pointLinks = 0;
  for (const p of [...m.provinces.map(x => x.code), NO_PROVINCE_FILE]) {
    const {detail} = readProvinceFile(provinceFile(p));
    for (const [key, d] of detail) {
      for (const u of [d.url, d.pointRef]) {
        if (!u) continue;
        assert.match(u, /^https:\/\/[a-z0-9.-]+\//i, `${key}: ${u.slice(0, 40)}`);
        assert.doesNotMatch(u, personal, key);
        assert.doesNotMatch(u, shared, key);
        assert.doesNotMatch(u, /@|%40/, `${key}: no address of a person in a link`);
      }
      if (d.url) links++;
      if (d.pointRef) { pointLinks++; assert.match(d.pointRef, /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/, key); }
      if (d.pointReadOn) assert.match(d.pointReadOn, /^\d{4}-\d{2}-\d{2}$/, key);
      if (d.sameAs) assert.ok(m.rowByKey.has(d.sameAs), `${key}: the listing it may repeat is in the data`);
    }
  }
  assert.ok(links > 3000, 'the listings of a directory with a page per place carry their own link');
  const none = m.rows.filter(r => !m.sources[r.s].url && !readProvinceFile(provinceFile(r.p >= 0 ? m.provinces[r.p].code : NO_PROVINCE_FILE)).detail.get(r.key).url);
  assert.ok(none.length <= 5, 'every other listing reads the page of its source; a listing without any link is rare');
  assert.equal(pointLinks, m.rows.filter(r => hasPoint(r) && m.points[r.point].licence === 'odbl').length, 'every OpenStreetMap point names its element');
  for (const s of places.sources) if (s.url) assert.match(s.url, /^https:\/\//);
});

test('a listing whose own page spells a street address links to the start page of its source only', () => {
  const lds = m.rows.filter(r => r.family === 'CHR-SOURCE-10');
  assert.equal(lds.length, report.summary.bySource['CHR-SOURCE-10']);
  const rest = readProvinceFile(provinceFile(NO_PROVINCE_FILE));
  const urls = new Set(lds.map(r => rest.detail.get(r.key)?.url ?? readProvinceFile(provinceFile(m.provinces[r.p].code)).detail.get(r.key).url));
  assert.equal(urls.size, 1, 'one address for all of them');
  assert.ok([...urls][0] === m.familyById.get('CHR-SOURCE-10').url || [...urls][0] === '', 'the source’s own start page');
  assert.equal(new Set(lds.map(r => r.name)).size, 1, 'the name is the organisation’s, with the address cut');
});

test('names and stated areas carry no telephone number, postcode, house number, e-mail address or link', () => {
  const phone = /(?:\+66|\b0)\d{1,2}[\s\-.]?\d{3}[\s\-.]?\d{3,4}(?!\d)/, postcode = /(?<!\d)\d{5}(?!\d)/, house = /\d+\s*\/\s*\d+/, mail = /@|https?:|www\./i;
  const check = (v, what) => {
    assert.doesNotMatch(v, phone, `${what}: telephone number`);
    assert.doesNotMatch(v, postcode, `${what}: postcode`);
    assert.doesNotMatch(v, house, `${what}: house number`);
    assert.doesNotMatch(v, mail, `${what}: e-mail or link`);
  };
  for (const r of m.rows) { assert.ok(r.name && r.name.trim() === r.name, r.key); check(r.name, r.key); }
  for (const p of [...m.provinces.map(x => x.code), NO_PROVINCE_FILE]) {
    for (const [key, d] of readProvinceFile(provinceFile(p)).detail) { check(d.subdistrict, `${key} subdistrict`); check(d.districtLabel, `${key} district label`); }
  }
  const after = m.rows.filter(r => r.name.includes(' — ')).map(r => r.name.split(' — ').at(-1));
  assert.ok(after.every(t => m.provinces.some(p => p.name === t)), 'the only thing after a dash in a name is the province its source wrote there');
});

test('a district read from the address the source wrote is flagged, lies in the listing’s province, and the address is nowhere in the data', () => {
  const fromAddress = m.rows.filter(r => r.districtFromAddress), a = report.districtReadFromAddress, sum = report.summary;
  assert.equal(fromAddress.length, sum.districtFromAddress);
  assert.equal(a.read, fromAddress.length);
  assert.ok(fromAddress.length > 3000, 'the mosque directory states its districts in the address only');
  assert.ok(fromAddress.every(r => r.d >= 0 && m.districts[r.d].p === r.p), 'an official district of the listing’s own province');
  assert.equal(a.rowsWithEmptyDistrictColumn, (a.read || 0) + (a.noAddress || 0) + (a.noWordForDistrict || 0) + (a.nameIsNoOfficialDistrict || 0) + (a.severalDistricts || 0),
    'every row with an empty district column has its outcome');
  assert.equal(sum.districtFromColumn + sum.districtFromAddress + sum.districtFromPoint, sum.withDistrict);
  assert.equal(sum.districtFromPoint, m.rows.filter(r => r.districtFromPoint).length, 'a district taken from a point is flagged (bit 7)');
  assert.ok(m.rows.filter(r => r.districtFromPoint).every(r => hasPoint(r) && r.d >= 0 && !r.districtFromAddress));
  assert.equal(sum.withDistrict, m.rows.filter(r => r.d >= 0).length);
  assert.equal(sum.withDistrict + sum.districtNotStated + sum.districtLabelNotOfficial, sum.withProvince);
  // The column is empty for these rows, so their detail carries no district label; and no file has an address field.
  for (const r of fromAddress.slice(0, 200)) {
    const d = readProvinceFile(provinceFile(m.provinces[r.p].code)).detail.get(r.key);
    assert.equal(d.districtLabel, '', r.key);
  }
  assert.doesNotMatch(JSON.stringify(places.fields) + JSON.stringify(provinceFile('94').detail.fields), /address/i, 'no field of a row or of its detail is an address');
  assert.match(places.flags.districtFromAddress, /^bit 6/);
  assert.match(places.flags.districtFromPoint, /^bit 7/);
  assert.match(places.flags.grounds, /^bit 8/);
});

test('a point lies inside the country and where its listing’s province is (0.02° at a border)', () => {
  const EDGE = 0.02;
  const placed = m.rows.filter(hasPoint);
  assert.equal(placed.length, report.points.drawn);
  for (const r of placed) {
    const [w, s, e, n] = m.provinces[r.p].bbox;
    assert.ok(r.lon >= w - EDGE && r.lon <= e + EDGE && r.lat >= s - EDGE && r.lat <= n + EDGE, `${r.key} lies outside ${m.provinces[r.p].name}`);
  }
  assert.ok(m.rows.every(r => hasPoint(r) || (r.lon == null && r.lat == null)), 'no half coordinate, no point outside the country box');
  assert.deepEqual(report.points.selectedNotDrawn, {otherProvince: [], outsideCountryBox: []});
  const kinds = Object.fromEntries(m.points.filter(Boolean).map((p, i) => [p.id, m.rows.filter(r => r.point === i + 1).length]));
  assert.deepEqual(kinds, report.points.drawnByKind);
  const open = placed.filter(r => !r.selectedPoint);
  assert.equal(new Set(open.map(r => `${r.lon},${r.lat}`)).size, open.length, 'an unchecked point belongs to one listing only');
  const c = report.points.candidateRows;
  assert.equal(c.rowsWithCandidateInProvince, c.drawn + c.rowAlreadyHasSelectedPoint + c.severalCandidatesForOneRow + c.oneGeometryForSeveralRows + c.outsideRowDistrict + c.religionTagNamesAnother,
    'every candidate the builder did not draw has its reason');
  assert.equal(report.points.candidatePairs.pairs, report.points.candidatePairs.outsideRowProvince + report.points.candidatePairs.inRowProvince + report.points.candidatePairs.adminConflict);
});

test('pictogram and nav-7 icon fonts are the files their contracts name', () => {
  for (const c of [PICTOGRAM_CONTRACT, NAV_ICON_CONTRACT]) {
    const bytes = fs.readFileSync(new URL(`../${c.file}`, import.meta.url));
    assert.equal(bytes.length, c.bytes, c.file);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), c.sha256, c.file);
  }
  const manifest = readJSON('assets/icons/material-pictogram-300.json');
  for (const [role, g] of Object.entries(manifest.glyphs)) assert.equal(PICTOGRAM_CONTRACT.glyphs[role].codePointAt(0).toString(16).toUpperCase(), g.codepoint.slice(2), role);
});

test('the asset manifest lists exactly the asset files of this repository, each with its bytes and SHA-256', () => {
  const manifest = readJSON('assets/manifest.json');
  assert.equal(manifest.lds, '0.9.7');
  const onDisk = [];
  const walk = rel => {
    for (const e of fs.readdirSync(new URL(`../${rel}`, import.meta.url), {withFileTypes: true})) {
      if (e.isDirectory()) walk(`${rel}${e.name}/`); else if (`${rel}${e.name}` !== 'assets/manifest.json') onDisk.push(`${rel}${e.name}`);
    }
  };
  walk('assets/');
  assert.deepEqual(manifest.files.map(f => f.path).sort(), onDisk.sort(), 'no file listed that is not here, none here that is not listed');
  for (const f of manifest.files) {
    assert.equal(fs.statSync(new URL(`../${f.path}`, import.meta.url)).size, f.bytes, f.path);
    assert.equal(sha(f.path), f.sha256, f.path);
  }
  assert.ok(!manifest.files.some(f => /logo/i.test(f.path)), 'this demo carries no brand or venue mark');
});

test('no private file link and no e-mail address is shipped (data, docs, handoff, code)', () => {
  const root = new URL('../', import.meta.url);
  const skip = new Set(['node_modules', '.git', 'dist', 'evidence', '.handoff-stage']);
  const list = [];
  const walk = rel => {
    for (const e of fs.readdirSync(new URL(rel, root), {withFileTypes: true})) {
      if (skip.has(e.name)) continue;
      const path = `${rel}${e.name}`;
      if (e.isDirectory()) walk(`${path}/`);
      else if (/\.(json|md|html|js|mjs|py|css|txt|webmanifest)$/.test(e.name)) list.push(path);
    }
  };
  walk('');
  assert.ok(list.length > 100);
  const privateLink = /https?:\/\/(docs\.google\.com\/(spreadsheets|document|file)|drive\.google\.com\/|drive\.usercontent\.google\.com\/|sheets\.google\.com\/)/i;
  const email = /[A-Za-z0-9._%+-]+@[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
  for (const f of list) {
    const text = fs.readFileSync(new URL(f, root), 'utf8');
    assert.doesNotMatch(text, privateLink, f);
    if (!f.startsWith('js/shell/') && f !== 'tests/shell.test.js' && !f.startsWith('assets/lds/')) assert.doesNotMatch(text, email, f);
  }
});
