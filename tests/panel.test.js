/**
 * The reading panel says what is counted before anything else: every listing shown, how many pass the register's
 * count rule, how many wait — and every listing carries its status, whether it is added into an area total and
 * whether its point is one the register has checked. Nothing reads as “Thailand has N of these”.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, buildReport, readJSON, readText} from './helpers.js';
import {overviewCtx} from './view-helpers.js';
import {renderOverview, renderDistrict, renderPlace, renderFilterChips, placeRow, statusPill, num, thaiDate, link, esc} from '../js/panel.js';
import {buildDistrictProfile, buildPlaceDetail} from '../js/profile-model.js';
import {readProvinceFile} from '../js/geo-store.js';
import {NO_SELECTION} from '../js/hierarchy.js';
import {filterRows, hasPoint, isUnverified} from '../js/model.js';

const m = realModel(), report = buildReport(), s = report.summary;
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('the country overview gives both numbers side by side and names the unit', () => {
  const html = renderOverview(overviewCtx(m, m.rows, NO_SELECTION));
  const t = text(html);
  assert.ok(t.includes(`${num(s.records)} รายการในทะเบียนวิจัย`), 'every listing shown, with its unit');
  assert.ok(t.includes(`${num(s.counted)} ผ่านเกณฑ์นับของทะเบียนวิจัย`), 'the listings that pass the count rule');
  assert.ok(t.includes(`${num(s.waiting)} รอตรวจ`), 'the listings that wait');
  assert.ok(t.includes('ยังไม่ใช่สถานที่ที่ตรวจหน้างาน'), 'a listing is not a field-verified place');
  assert.ok(t.includes('ยังไม่ยืนยันว่าเปิดทำการวันนี้'), 'and not confirmed as operating');
  assert.ok(t.includes(`${num(s.records - s.outOfAreaTotals)} ยอดของพื้นที่`));
  assert.ok(t.includes(`${num(s.outOfAreaTotals)} อาจซ้ำ ไม่นับรวมในยอด`));
  assert.ok(t.includes(`${num(report.points.drawnUnselected)} ตำแหน่งยังไม่ยืนยัน`));
  assert.ok(t.includes(`${num(s.withoutProvince)} รายการยังไม่ระบุจังหวัด`), 'the listings with no province are named beside the ranking');
  assert.doesNotMatch(t, /ประเทศไทยมี(?:ศาสนสถาน|วัด)/, 'never “Thailand has N …”');
  assert.doesNotMatch(t, /ทั่วประเทศมี/);
  assert.match(html, /class="hint panel-foot"/);
  assert.equal((html.match(/panel-foot/g) || []).length, 1, 'one provenance line per view');
  assert.ok(t.includes(`อ่านเมื่อ ${thaiDate(m.meta.readOn)}`));
});

test('the first finding is a share of the area total, with its numerator and denominator', () => {
  const ctx = overviewCtx(m, m.rows, NO_SELECTION);
  const t = text(renderOverview(ctx));
  assert.ok(t.includes(`${num(ctx.aha.topCount)} จาก ${num(ctx.aha.total)} รายการ`));
  assert.ok(t.includes(`${Math.round(ctx.aha.share)}% ของยอดรายการอยู่ใน 3 จังหวัดนี้`));
  for (const top of ctx.aha.top) assert.ok(t.includes(top.name));
});

test('the ranking lists only the areas that hold a listing in view', () => {
  const waiting = filterRows(m, m.rows, {status: 'event_notice_only'});
  const html = renderOverview(overviewCtx(m, waiting, NO_SELECTION));
  const provinces = new Set(waiting.filter(r => r.p >= 0).map(r => r.p)).size;
  assert.ok(provinces > 0 && provinces < 77);
  assert.equal((html.match(/class="rank-row/g) || []).length, Math.min(10, provinces));
  assert.ok(text(html).includes(`${provinces} จังหวัด`));
  const all = renderOverview(overviewCtx(m, m.rows, NO_SELECTION));
  assert.equal((all.match(/class="rank-row/g) || []).length, 10);
  assert.ok(text(all).includes('77 จังหวัด'));
  const none = renderOverview(overviewCtx(m, filterRows(m, m.rows, {place: 'no-province'}), NO_SELECTION));
  assert.equal((none.match(/class="rank-row/g) || []).length, 0, 'listings with no province rank no province');
  assert.match(none, /รายการยังไม่ระบุจังหวัด/);
});

test('a filtered view with nothing in it says so and offers to clear the filters', () => {
  const html = renderOverview(overviewCtx(m, [], NO_SELECTION));
  assert.match(html, /ไม่พบรายการตามตัวกรองนี้/);
  assert.match(html, /data-action="clear-filter"/);
});

test('a district lists its listings, each with its group and status', () => {
  const d = m.districtByCode.get('1001');
  const p = buildDistrictProfile(m, m.rows, d.index);
  const html = renderDistrict(p, {model: m, readOn: m.meta.readOn, districtLabel: 'เขตพระนคร', siblingNoun: 'เขต'});
  const t = text(html);
  assert.ok(t.includes(`${num(p.numbers.listings)} รายการในทะเบียนวิจัย`));
  assert.equal((html.match(/class="place-row"/g) || []).length, Math.min(40, p.rows.length));
  assert.ok(t.includes('ผ่านเกณฑ์นับ'));
  assert.match(t, /อันดับ \d+ จาก 50 เขต/);
  assert.equal(renderDistrict(null), '');
});

test('a listing that waits says why; one left out of an area total says so; one with no province says so', () => {
  const waiting = m.rows.find(r => r.status === 'not_additive' && r.p >= 0);
  const row = placeRow(m, waiting);
  assert.match(row, /รอตรวจ/);
  assert.match(row, /อาจซ้ำกับแหล่งอื่น/);
  assert.match(row, /ไม่นับรวมในยอดพื้นที่/);
  const code = m.provinces[waiting.p].code;
  const detail = readProvinceFile(readJSON(`data/p/${code}.json`)).detail.get(waiting.key);
  const html = renderPlace(buildPlaceDetail(m, waiting, m.rows, detail), {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix});
  assert.match(html, /แสดงไว้ แต่ไม่นับรวมในยอดของพื้นที่/);
  assert.match(html, new RegExp(`TP-R-${waiting.key}`));
  assert.match(statusPill(m.status[waiting.st]), /tone-pending/);
  assert.match(statusPill(m.status[0]), /tone-listed/);
  const none = m.rows.find(r => r.p < 0);
  const noneDetail = readProvinceFile(readJSON('data/p/00.json')).detail.get(none.key);
  const noneHTML = renderPlace(buildPlaceDetail(m, none, m.rows, noneDetail), {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix});
  assert.match(noneHTML, /ยังไม่ระบุจังหวัด/);
  assert.match(noneHTML, /อยู่ในรายการของทั้งประเทศเท่านั้น/);
});

test('a district read from the address the source wrote says so on the listing', () => {
  const other = m.rows.find(r => r.d >= 0 && !r.districtFromAddress);
  const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
  const detail = r => readProvinceFile(readJSON(`data/p/${m.provinces[r.p].code}.json`)).detail.get(r.key);
  // Bangkok has เขต, the other provinces อำเภอ: the sentence follows the listing's province.
  const khet = m.rows.find(r => r.districtFromAddress && m.provinces[r.p].code === '10'), amphoe = m.rows.find(r => r.districtFromAddress && m.provinces[r.p].code !== '10');
  assert.match(renderPlace(buildPlaceDetail(m, khet, m.rows, detail(khet)), ctx), /เขตอ่านจากที่อยู่ที่แหล่งเขียน ทะเบียนวิจัยยังไม่ได้ลงช่องเขต/);
  assert.match(renderPlace(buildPlaceDetail(m, amphoe, m.rows, detail(amphoe)), ctx), /อำเภออ่านจากที่อยู่ที่แหล่งเขียน ทะเบียนวิจัยยังไม่ได้ลงช่องอำเภอ/);
  assert.match(renderPlace(buildPlaceDetail(m, amphoe, m.rows, detail(amphoe)), ctx), /รายการอื่นในอำเภอเดียวกัน/);
  assert.doesNotMatch(renderPlace(buildPlaceDetail(m, other, m.rows, detail(other)), ctx).split('<section class="panel-section">')[0], /อ่านจากที่อยู่/);
});

test('a point is a reference point, never an entrance; a point the register has not checked is labelled wherever the listing is named', () => {
  const file = readProvinceFile(readJSON('data/p/10.json'));
  const open = m.rows.find(r => r.p === 0 && isUnverified(r)), sel = m.rows.find(r => r.p === 0 && hasPoint(r) && r.selectedPoint);
  const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
  const openHTML = renderPlace(buildPlaceDetail(m, open, m.rows, file.detail.get(open.key)), ctx);
  assert.equal((openHTML.split('<section class="panel-section">')[0].match(/ตำแหน่งยังไม่ยืนยัน/g) || []).length, 2, 'under the name and beside the point');
  assert.match(openHTML, /point-mark is-unverified/);
  assert.match(openHTML, /จุดอ้างอิงของสถานที่ ไม่ใช่ทางเข้า/);
  assert.match(openHTML, /ODbL/);
  assert.match(placeRow(m, open), /category-swatch group-\w+ is-unverified/);
  assert.match(placeRow(m, open), /ตำแหน่งยังไม่ยืนยัน/);
  // The listing's own facts (the list of other listings of the district follows them and may name unchecked points).
  const selHTML = renderPlace(buildPlaceDetail(m, sel, m.rows, file.detail.get(sel.key)), ctx).split('<section class="panel-section">')[0];
  assert.doesNotMatch(selHTML, /ตำแหน่งยังไม่ยืนยัน/);
  assert.match(selHTML, /จุดอ้างอิงของสถานที่ ไม่ใช่ทางเข้า/);
  assert.doesNotMatch(placeRow(m, sel), /is-unverified/);
  const plain = m.rows.find(r => r.p === 0 && !hasPoint(r));
  assert.match(renderPlace(buildPlaceDetail(m, plain, m.rows, file.detail.get(plain.key)), ctx), /ทะเบียนวิจัยยังไม่มีจุดของรายการนี้/);
  assert.match(placeRow(m, plain), /is-unplaced/);
});

test('no listing is called open, verified or official by the page’s own words', () => {
  const file = readProvinceFile(readJSON('data/p/10.json'));
  const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
  const fixed = [renderOverview(overviewCtx(m, m.rows, NO_SELECTION)), readText('index.html').replace(/<script[\s\S]*?<\/script>/g, '')];
  for (const r of m.rows.filter(x => x.p === 0).slice(0, 60)) {
    const html = renderPlace(buildPlaceDetail(m, r, m.rows, file.detail.get(r.key)), ctx);
    fixed.push(html.replace(new RegExp(esc(r.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), ''));
  }
  for (const html of fixed) {
    const t = text(html);
    assert.doesNotMatch(t, /เปิดให้บริการ|เปิดทำการอยู่|ยืนยันแล้ว|ตรวจสอบแล้ว|เป็นทางการ/, t.slice(0, 80));
  }
  assert.deepEqual(m.operation.map(o => o.id), ['unknown', 'source_reports']);
  assert.ok(m.operation.every(o => /ยังไม่ได้ตรวจ/.test(o.th)), 'operation is never stated as confirmed');
});

test('links are https or absent; text from the data is escaped', () => {
  assert.equal(link('http://example.org', 'x'), '');
  assert.equal(link('', 'x'), '');
  assert.match(link('https://example.org/a?b=1&c=2', 'เปิด'), /href="https:\/\/example\.org\/a\?b=1&amp;c=2"[^>]*rel="noopener"/);
  const odd = {...m.rows[0], name: '<img src=x onerror=1>'};
  assert.ok(!placeRow(m, odd).includes('<img'));
});

test('filter chips name the filters in the page’s words and clear one by one', () => {
  const labels = {group: {islam: 'มัสยิดและสถานที่ละหมาด'}, status: {waiting: 'รอตรวจ ทุกเหตุผล'}, point: {unverified: 'ตำแหน่งยังไม่ยืนยัน'}};
  const html = renderFilterChips({search: 'นคร', group: 'islam', status: 'waiting', point: 'unverified'}, labels);
  assert.equal((html.match(/data-action="clear-filter"/g) || []).length, 5, 'four chips and “clear all”');
  assert.match(html, /translate="no">“นคร”/, 'the reader’s own words are not translated');
  assert.equal(renderFilterChips({}, labels), '');
  assert.equal(filterRows(m, m.rows, {group: 'islam', status: 'waiting'}).length, s.byGroup.islam - s.countedByGroup.islam);
});
