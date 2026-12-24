/** The mixes, the district profile and the detail of one listing: what the panel reads, with no DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, buildReport, readJSON} from './helpers.js';
import {groupMix, sourceMix, statusMix, listOrder, LONG_LIST, placeLine, buildDistrictProfile, buildPlaceDetail} from '../js/profile-model.js';
import {readProvinceFile} from '../js/geo-store.js';
import {hasPoint, isUnverified, tally} from '../js/model.js';

const m = realModel(), report = buildReport(), s = report.summary;

test('mixes count every listing shown, in the page’s order, and leave out what holds none', () => {
  const g = groupMix(m, m.rows);
  assert.deepEqual(Object.fromEntries(g.map(x => [x.id, x.count])), s.byGroup);
  assert.ok(Math.abs(g.reduce((a, x) => a + x.share, 0) - 1) < 1e-9);
  const st = statusMix(m, m.rows);
  assert.deepEqual(Object.fromEntries(st.map(x => [x.id, x.count])), s.byStatus);
  assert.equal(st[0].id, 'counted');
  const src = sourceMix(m, m.rows);
  assert.deepEqual(Object.fromEntries(src.map(x => [x.id, x.count])), s.bySource);
  assert.ok(src.every((x, i) => i === 0 || src[i - 1].count >= x.count), 'sources by listings');
  assert.ok(src.every(x => x.licence && x.licence.th && x.licence.en), 'every source says how the register records its licence');
  assert.deepEqual(groupMix(m, m.rows.filter(r => r.group === 'sikh')).map(x => x.id), ['sikh']);
  assert.deepEqual(statusMix(m, []), []);
});

test('the licence classes are the master’s own: one open roster, one register with no licence stated, the rest not assessed', () => {
  const by = Object.fromEntries(sourceMix(m, m.rows).map(x => [x.id, x.licence.id]));
  assert.equal(by['NOB-REG-2024'], 'not_specified');
  assert.equal(by['CHR-SOURCE-02'], 'open');
  assert.deepEqual([...new Set(Object.entries(by).filter(([id]) => !['NOB-REG-2024', 'CHR-SOURCE-02'].includes(id)).map(([, l]) => l))], ['not_assessed']);
  assert.equal(s.bySource['NOB-REG-2024'], Number(report.masterPublicView.registerRowsHeld));
  assert.equal(m.rows.filter(r => r.publicView).length, Number(report.masterPublicView.eligible));
});

test('a list reads the listings that pass the count rule first, then by name; a long list uses one collation of the register', () => {
  const some = m.rows.filter(r => r.p === m.provinceByAbbr.get('BKK').index);
  const ordered = listOrder(m, some);
  assert.equal(ordered.length, some.length);
  const firstWaiting = ordered.findIndex(r => !r.counted);
  assert.ok(firstWaiting > 0 && ordered.slice(firstWaiting).every(r => !r.counted), 'the listings that wait come after');
  const c = new Intl.Collator('th');
  const head = ordered.slice(0, firstWaiting);
  assert.ok(head.every((r, i) => i === 0 || c.compare(head[i - 1].name, r.name) <= 0));
  assert.ok(m.rows.length > LONG_LIST);
  const all = listOrder(m, m.rows), again = listOrder(m, m.rows);
  assert.equal(all.length, m.rows.length);
  assert.deepEqual(all.slice(0, 50).map(r => r.key), again.slice(0, 50).map(r => r.key), 'stable');
  const countedAll = all.filter(r => r.counted);
  for (let i = 1; i < 400; i++) assert.ok(c.compare(countedAll[i - 1].name, countedAll[i].name) <= 0);
  assert.notEqual(all, m.rows, 'never the model’s own array');
});

test('a district profile: its numbers, its rank among the province’s districts by area total, its listings', () => {
  const d = m.districtByCode.get('1001');
  const p = buildDistrictProfile(m, m.rows, d.index);
  const own = m.rows.filter(r => r.d === d.index);
  assert.deepEqual(p.numbers, tally(own));
  assert.equal(p.rows.length, own.length);
  assert.equal(p.siblings, 50);
  assert.ok(p.rank >= 1 && p.rank <= 50);
  assert.equal(p.province.abbr, 'BKK');
  assert.equal(buildDistrictProfile(m, m.rows, 99999), null);
  assert.equal(buildDistrictProfile(m, [], d.index).rank, null, 'no rank without a listing');
});

test('the detail of a listing: status, source with its licence class, point with its kind, and where it is', () => {
  const file = readProvinceFile(readJSON('data/p/10.json'));
  const selected = m.rows.find(r => r.p === 0 && hasPoint(r) && r.selectedPoint);
  const d1 = buildPlaceDetail(m, selected, m.rows, file.detail.get(selected.key));
  assert.equal(d1.point.selected, true);
  assert.equal(d1.status.id, selected.status);
  assert.ok(d1.licence && d1.pointLicence);
  assert.equal(d1.province.abbr, 'BKK');
  assert.equal(d1.detailLoaded, true);
  assert.ok(d1.nearby.length <= 10 && d1.nearby.every(r => r.d === selected.d && r.key !== selected.key));
  const open = m.rows.find(r => r.p === 0 && isUnverified(r));
  const d2 = buildPlaceDetail(m, open, m.rows, file.detail.get(open.key));
  assert.equal(d2.point.selected, false);
  assert.match(d2.point.th, /ยังไม่ได้ตรวจ/);
  assert.match(d2.pointRef, /^https:\/\/www\.openstreetmap\.org\//);
  const plain = m.rows.find(r => r.p === 0 && !hasPoint(r));
  assert.equal(buildPlaceDetail(m, plain, m.rows, null).point, null);
  assert.equal(buildPlaceDetail(m, plain, m.rows, null).detailLoaded, false);
  assert.equal(buildPlaceDetail(m, null, m.rows), null);
  assert.deepEqual(placeLine(m, plain).at(-1), 'กรุงเทพมหานคร');
});

test('a listing with no province is placed nowhere and says so; a listing that may repeat another names it when the register does', () => {
  const none = m.rows.find(r => r.p < 0);
  assert.deepEqual(placeLine(m, none), ['ยังไม่ระบุจังหวัด']);
  const file = readProvinceFile(readJSON('data/p/00.json'));
  const d = buildPlaceDetail(m, none, m.rows, file.detail.get(none.key));
  assert.equal(d.province, null);
  assert.equal(d.district, null);
  assert.equal(d.nearbyCount, 0);
  // The two notice rows the register's review tab pairs with a listing in the totals.
  for (const id of report.outOfAreaTotals.resemblesListingInTotals) {
    const row = m.rowByKey.get(id.replace(/^TP-R-/, ''));
    assert.ok(row && !row.inTotals, id);
    const code = row.p >= 0 ? m.provinces[row.p].code : '00';
    const detail = readProvinceFile(readJSON(`data/p/${code}.json`)).detail.get(row.key);
    const full = buildPlaceDetail(m, row, m.rows, detail);
    assert.ok(full.sameAs && full.sameAs.inTotals, `${id} names the listing it resembles, and that listing is in the totals`);
  }
});
