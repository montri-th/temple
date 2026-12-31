/**
 * Province → district → subdistrict (0.2.0).
 *
 * Where a listing stands below its district is the data's word (data/p/<code>.json `sub`, `subBy`), written by the
 * builder with one rule: a listing with a drawn point stands in the subdistrict its point is in; a listing without a
 * point stands in a subdistrict only when the register's subdistrict text is exactly an official subdistrict name of
 * its own district; every other listing stays counted in its district, with its reason. The page counts with the
 * family's rule (js/shell/subareas.js) and never works a place out itself. Rows are counted, never “temples”.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel, readJSON, readText, buildReport} from './helpers.js';
import {visibleTexts} from './view-helpers.js';
import {hasPoint, tally, subdistrictNoun, districtNoun} from '../js/model.js';
import {readProvinceFile} from '../js/geo-store.js';
import {buildSubLevel, buildSubProfile, placedWords, subCodeOf, SUB_BY} from '../js/subdistricts.js';
import {subdistrictLists, buildDistrictProfile, buildPlaceDetail} from '../js/profile-model.js';
import {renderDistrict, renderSubdistrict, renderPlace} from '../js/panel.js';
import {buildBreadcrumb, breadcrumbText} from '../js/breadcrumb.js';
import {subareaListHtml, subareaHead, boundaryText, provinceOfCode} from '../js/shell/subareas.js';

const m = realModel(), report = buildReport(), s = report.summary, sub = report.subdistricts;
const files = new Map();
const detailOf = r => {
  const code = r.p >= 0 ? m.provinces[r.p].code : '00';
  if (!files.has(code)) files.set(code, readProvinceFile(readJSON(`data/p/${code}.json`)).detail);
  return files.get(code).get(r.key);
};
const allDetails = () => m.rows.map(r => [r, detailOf(r)]);

/** Stand-in outlines for one district: the subdistricts the data itself names there, as the shared store hands them out. */
function fakeStore(provinceAbbr, districtCode, codes) {
  const areas = codes.map((code, i) => ({level: 'S', code, name: `ตำบลทดสอบ${i + 1}`, nameEn: `Test ${i + 1}`, areaSqm: 2_000_000 * (i + 1), label: [100, 15], province: provinceAbbr, district: districtCode, units: []}));
  const byCode = new Map(areas.map(a => [a.code, a]));
  return {get: code => (code === provinceAbbr ? {code} : null), find: code => byCode.get(String(code)) || null, unitsOf: d => (d === districtCode ? areas : []), stateOf: () => 'ready'};
}

test('the data says where every listing stands: a code with how, or no code with why', () => {
  const by = {point: 0, name: 0, conflict: 0, outside: 0, label: 0, '': 0};
  for (const [r, d] of allDetails()) {
    assert.ok(SUB_BY.includes(d.subBy), `${r.key}: ${d.subBy}`);
    by[d.subBy]++;
    if (d.sub) {
      assert.match(d.sub, /^\d{6}$/, r.key);
      assert.ok(r.d >= 0 && m.districts[r.d].code === d.sub.slice(0, 4), `${r.key}: its subdistrict lies in its own district`);
      assert.equal(provinceOfCode(d.sub), m.provinces[r.p].abbr, r.key);
      assert.ok(d.subBy === 'point' || d.subBy === 'name', r.key);
    } else assert.ok(d.subBy !== 'point' && d.subBy !== 'name', r.key);
    // a listing with a drawn point is placed by the point; a listing without one only by an exact name
    if (d.subBy === 'point' || d.subBy === 'conflict' || d.subBy === 'outside' || d.subBy === 'label') assert.ok(hasPoint(r), `${r.key}: ${d.subBy} needs a point`);
    if (d.subBy === 'name') assert.ok(!hasPoint(r) && d.subdistrict, `${r.key}: by name only without a point, and with the register’s text`);
    if (hasPoint(r)) assert.notEqual(d.subBy, 'name', `${r.key}: a point goes first`);
    if (hasPoint(r) && r.p >= 0) assert.notEqual(d.subBy, '', `${r.key}: a listing with a point says what its point did`);
    if (d.subBy === 'label') assert.ok(r.d < 0 && d.districtLabel, `${r.key}: a district label the page cannot read`);
    if (d.subBy === 'conflict') assert.ok(r.d >= 0, r.key);
  }
  assert.equal(by.point, sub.by.byPoint);
  assert.equal(by.name, sub.by.byExactName);
  assert.equal(by.conflict, sub.notInSubdistrict.pointInAnotherDistrict);
  assert.equal(by.outside, sub.notInSubdistrict.pointOutsideEveryOutline);
  assert.equal(by.label, sub.notInSubdistrict.pointButDistrictLabelIsNoOfficialName);
  assert.equal(by.point + by.name, sub.inSubdistrict);
  assert.equal(sub.inSubdistrict, s.inSubdistrict);
  assert.equal(s.inSubdistrict + s.notInSubdistrict, s.records, 'every listing is in a subdistrict or is named among the ones that are not');
  const not = sub.notInSubdistrict;
  assert.equal(not.pointInAnotherDistrict + not.pointOutsideEveryOutline + not.pointButDistrictLabelIsNoOfficialName + not.noPointNoSubdistrictText + not.noPointTextIsNoOfficialName + not.noPointNoDistrict + not.noProvince,
    s.notInSubdistrict, 'every reason is counted once');
});

test('a listing without a point is placed by an exact official name only: one text, one subdistrict, never a near spelling', () => {
  // Inside one district a text either names an official subdistrict (always the same one) or names none.
  const named = new Map(), unnamed = new Set();
  for (const [r, d] of allDetails()) {
    if (hasPoint(r) || r.d < 0 || !d.subdistrict) continue;
    const key = `${m.districts[r.d].code}\t${d.subdistrict}`;
    if (d.subBy === 'name') { if (!named.has(key)) named.set(key, d.sub); assert.equal(named.get(key), d.sub, `${key}: one text names one subdistrict`); }
    else unnamed.add(key);
  }
  assert.ok(named.size > 5000, 'most register texts are official names');
  for (const key of unnamed) assert.ok(!named.has(key), `${key}: the same text is never placed in one row and left in another`);
  // The same subdistrict of a district is never reached by two different texts (no alias, no near spelling).
  const textOf = new Map();
  for (const [key, code] of named) { const text = key.split('\t')[1]; if (!textOf.has(code)) textOf.set(code, text); assert.equal(textOf.get(code), text, `${code}: one official name`); }
  // A text with a word for subdistrict in front, or a near spelling, is no official name: such rows stay in their district.
  assert.equal(unnamed.size > 0, true);
  assert.equal(sub.notInSubdistrict.noPointTextIsNoOfficialName, [...allDetails()].filter(([r, d]) => !hasPoint(r) && r.d >= 0 && d.subdistrict && !d.sub).length);
  const builder = readText('scripts/build-data.py');
  assert.match(builder, /code = province\['names'\]\[districts\[r\['d'\]\]\['code'\]\]\.get\(r\['subdistrict'\]\)/, 'the builder looks the text up as it is: an exact official name of the row’s own district');
  assert.match(builder, /elif r\['d'\] is None and r\['districtLabel'\]:\s+r\['subBy'\] = 'label'/, 'a point never speaks against a district label the page cannot read');
});

test('a district is what the register states, as in 0.1.2: a point gives one only to a listing that states none at all', () => {
  const fromPoint = m.rows.filter(r => r.districtFromPoint);
  assert.equal(fromPoint.length, s.districtFromPoint);
  assert.deepEqual(sub.districtFromPoint.map(id => id.slice(5)).sort(), fromPoint.map(r => r.key).sort());
  for (const r of fromPoint) { const d = detailOf(r); assert.ok(hasPoint(r) && d.subBy === 'point' && !d.districtLabel, r.key); }
  // The listings with a point and a district label the page cannot read stay in their province, and are named.
  const unread = sub.pointButDistrictLabelIsNoOfficialName;
  assert.equal(unread.length, sub.notInSubdistrict.pointButDistrictLabelIsNoOfficialName);
  for (const u of unread) { const r = m.rowByKey.get(u.id.slice(5)); assert.ok(r && r.d < 0 && hasPoint(r), u.id); assert.match(u.pointStandsInDistrict, /^\d{4}$/); }
  assert.equal(sub.inDistrict, s.withDistrict);
  assert.equal(sub.inDistrict + sub.notInDistrict, s.records);
});

test('the subdistricts of a district: every listing in one or named as unplaced, totals by the page’s rule, zero only when it is one', () => {
  const district = m.districtByCode.get('5001'), province = m.provinces[district.p];
  const rows = m.rows.filter(r => r.d === district.index);
  const codes = [...new Set(rows.map(r => detailOf(r).sub).filter(Boolean))].sort();
  const store = fakeStore(province.abbr, district.code, [...codes, '500199']);          // one more subdistrict without a listing
  const level = buildSubLevel(rows, store, {provinceAbbr: province.abbr, districtCode: district.code, detailOf});
  assert.ok(level, 'the outlines and the details are here');
  assert.equal(level.areas.length, codes.length + 1);
  const placed = level.areas.reduce((n, a) => n + level.listings(a.code), 0);
  assert.equal(placed + level.lostRows.length, rows.length, 'every listing of the district is in exactly one place');
  assert.equal(level.areas.reduce((n, a) => n + level.n(a.code), 0) + level.lost, tally(rows).total, 'the subdistricts and the unplaced add up to the district’s total');
  assert.equal(level.total, tally(rows).total);
  assert.equal(level.lost, level.unplaced.noPoint + level.unplaced.outside + level.unplaced.conflict);
  for (const a of level.areas) {
    assert.equal(level.n(a.code), level.rowsOf(a.code).filter(r => r.inTotals).length, 'a listing that may repeat another is listed and never added');
    assert.ok(level.rowsOf(a.code).every(r => subCodeOf(r, detailOf) === a.code));
  }
  assert.equal(level.n('500199'), 0);
  assert.equal(level.stateOf('500199'), 'measured_zero', 'the scale reads a subdistrict without a listing as a zero, never as a level');
  assert.match(level.colorOf(codes[0]), /^#[0-9A-F]{6}$/i, 'the page’s own count colours');
  const top = [...level.areas].sort((a, b) => level.n(b.code) - level.n(a.code))[0];
  assert.equal(level.rank(top.code), 1);
  assert.equal(level.held, level.areas.filter(a => level.n(a.code) > 0).length);
  // While the details or the outlines are not here nothing is said.
  assert.equal(buildSubLevel(rows, store, {provinceAbbr: province.abbr, districtCode: district.code, detailOf: () => null}), null);
  assert.equal(buildSubLevel(rows, {unitsOf: () => []}, {provinceAbbr: province.abbr, districtCode: district.code, detailOf}), null);
  // A code the outlines do not know places nothing: the listing stays counted in its district.
  const few = fakeStore(province.abbr, district.code, codes.slice(1));
  const fewer = buildSubLevel(rows, few, {provinceAbbr: province.abbr, districtCode: district.code, detailOf});
  assert.equal(fewer.areas.reduce((n, a) => n + fewer.listings(a.code), 0) + fewer.lostRows.length, rows.length);
  assert.ok(fewer.lostRows.length > level.lostRows.length);
});

test('the reasons a listing stands in no subdistrict are the data’s: point in another district, point outside, no point and no exact name', () => {
  const reasons = {noPoint: 0, outside: 0, conflict: 0};
  let districts = 0;
  for (const code of ['5001', '1001', '9401', '3001']) {
    const district = m.districtByCode.get(code), province = m.provinces[district.p];
    const rows = m.rows.filter(r => r.d === district.index);
    const codes = [...new Set(rows.map(r => detailOf(r).sub).filter(Boolean))].sort();
    const level = buildSubLevel(rows, fakeStore(province.abbr, code, codes), {provinceAbbr: province.abbr, districtCode: code, detailOf});
    for (const k of Object.keys(reasons)) reasons[k] += level.unplaced[k];
    const want = {noPoint: 0, outside: 0, conflict: 0};
    for (const r of rows) { const d = detailOf(r); if (!d.sub && r.inTotals) want[d.subBy === 'conflict' || d.subBy === 'outside' ? d.subBy : 'noPoint']++; }
    assert.deepEqual(level.unplaced, want, code);
    districts++;
  }
  assert.equal(districts, 4);
  assert.ok(reasons.noPoint > 0, 'a mosque directory states no subdistrict: its listings stay in their district');
});

test('the words of a placing, for Bangkok and for the other provinces, in both languages', () => {
  for (const by of SUB_BY) {
    const [th, en] = placedWords(by), [bkk] = placedWords(by, {noun: 'แขวง', districtWord: 'เขต'});
    assert.ok(th && en && bkk, by);
    assert.doesNotMatch(en, /[\u0E01-\u0E3A\u0E40-\u0E4E]/, by);
    assert.doesNotMatch(bkk, /ตำบล|อำเภอ/, `${by}: Bangkok has แขวง and เขต`);
    assert.doesNotMatch(th.replace(/ขอบเขต/g, ''), /แขวง|เขต/, `${by}: the other provinces have ตำบล and อำเภอ`);
  }
  assert.match(placedWords('point')[0], /^ตำบลตามจุดบนแผนที่/);
  assert.match(placedWords('name')[0], /ตรงกับชื่อทางการ/);
  assert.match(placedWords('conflict')[0], /คนละอำเภอ.+จึงนับไว้ที่อำเภอ/);
  assert.match(placedWords('')[0], /ไม่มีจุด.+จึงนับไว้ที่อำเภอ/);
  assert.equal(subdistrictNoun(m.provinceByCode.get('10')), 'แขวง');
  assert.equal(subdistrictNoun(m.provinceByCode.get('50')), 'ตำบล');
  assert.equal(districtNoun(m.provinceByCode.get('10')), 'เขต');
});

test('the panel of a district lists its subdistricts, the panel of a subdistrict its listings, and both keep the two numbers', () => {
  const district = m.districtByCode.get('5001'), province = m.provinces[district.p];
  const rows = m.rows.filter(r => r.d === district.index);
  const codes = [...new Set(rows.map(r => detailOf(r).sub).filter(Boolean))].sort();
  const store = fakeStore(province.abbr, district.code, codes);
  const level = buildSubLevel(rows, store, {provinceAbbr: province.abbr, districtCode: district.code, detailOf});
  const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
  const list = subareaListHtml({areas: level.areas, countOf: level.n, total: level.total, unplaced: level.unplaced, colorOf: level.colorOf, unit: 'รายการ', lang: 'th', action: 'select-subarea'});
  const html = renderDistrict(buildDistrictProfile(m, m.rows, district.index), {...ctx, districtLabel: 'อำเภอเมืองเชียงใหม่', siblingNoun: 'อำเภอ', subareas: {html: list},
    boundary: boundaryText({level: 'D', code: '5001', name: 'เมืองเชียงใหม่', province: 'CMI'}, {provinceName: 'เชียงใหม่'}), points: {day: '2026-12-24'}});
  assert.match(html, /data-action="select-subarea" data-id="\d{6}"/, 'a row of the list opens its subdistrict');
  assert.match(html, /รายการอยู่ในตำบลตามจุดบนแผนที่ ถ้าไม่มีจุด ใช้ชื่อตำบลที่ทะเบียนวิจัยระบุเมื่อตรงกับชื่อทางการเท่านั้น/, 'the rule in one line');
  if (level.lost) assert.match(html, /ไม่ระบุตำบล/, 'what cannot be placed is named in one line with its number');
  assert.equal((html.match(/class="hint panel-foot"/g) || []).length, 1, 'one provenance line');
  assert.match(html, /ขอบเขตอำเภอ: เมืองเชียงใหม่ เชียงใหม่, CityMETER/, 'the boundary of the level on view');
  assert.match(html, /© ผู้ร่วมสร้าง OpenStreetMap \(ODbL 1\.0\) ข้อมูล ณ<\/span> <span>24 ธ\.ค\. 2569/, 'the source and the day of the points and the grounds');
  assert.match(renderDistrict(buildDistrictProfile(m, m.rows, district.index), {...ctx, subareas: {state: 'loading'}}), /กำลังโหลดขอบเขตตำบล…/);
  assert.match(renderDistrict(buildDistrictProfile(m, m.rows, district.index), {...ctx, subareas: {state: 'failed'}}), /โหลดขอบเขตตำบลไม่สำเร็จ รายการยังนับอยู่ที่ระดับนี้/);
  assert.doesNotMatch(renderDistrict(buildDistrictProfile(m, m.rows, district.index), ctx), /subarea/, 'without the outlines the district reads as before');
  // one subdistrict
  const code = [...codes].sort((a, b) => level.n(b) - level.n(a))[0], area = store.find(code);
  const profile = buildSubProfile(level, code);
  assert.equal(profile.rows.length, level.listings(code));
  assert.equal(profile.rank, 1);
  assert.equal(buildSubProfile(level, '999999'), null);
  const head = subareaHead({area, district: {level: 'D', code: '5001', name: 'เมืองเชียงใหม่', province: 'CMI'}, provinceName: 'เชียงใหม่', n: profile.n, total: profile.total, unit: 'รายการ', lang: 'th', districtAction: 'select-district', rank: profile.rank, of: profile.of});
  const page = renderSubdistrict({...profile, ...subdistrictLists(m, profile.rows)}, {...ctx, head, boundary: boundaryText(area, {provinceName: 'เชียงใหม่'})});
  assert.match(page, /data-action="back"/);
  assert.match(page, /data-action="select-district" data-id="5001"/, 'the head goes up to the district');
  assert.match(page, /รายการในทะเบียนวิจัย/);
  assert.match(page, /ผ่านเกณฑ์นับของทะเบียนวิจัย/);
  assert.equal((page.match(/data-action="select-place"/g) || []).length, Math.min(40, profile.rows.length), 'its listings, each one opens');
  assert.equal((page.match(/class="hint panel-foot"/g) || []).length, 1);
  assert.match(page, /ขอบเขตตำบล: /);
  assert.doesNotMatch(visibleTexts(page).join(' '), /เปิดทำการแล้ว|ยืนยันแล้ว/, 'a listing is never called open or verified');
  assert.equal(renderSubdistrict(null), '');
});

test('a listing says where it stands below its district, and how; the register’s own text stays beside it when it differs', () => {
  const ctx = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix};
  const pick = by => m.rows.find(r => r.p >= 0 && detailOf(r).subBy === by && (by !== 'point' || detailOf(r).subdistrict));
  const page = (r, sub) => renderPlace(buildPlaceDetail(m, r, m.rows, detailOf(r)), {...ctx, districtLabel: r.d >= 0 ? 'อำเภอทดสอบ' : '', sub});
  const byPoint = pick('point'), d = detailOf(byPoint);
  const placed = page(byPoint, {code: d.sub, name: 'ชื่อทางการ', label: 'ตำบลชื่อทางการ', words: placedWords('point')[0]});
  assert.match(placed, new RegExp(`data-action="select-subarea" data-id="${d.sub}">ตำบลชื่อทางการ</button>`));
  assert.match(placed, /ตำบลตามจุดบนแผนที่ของรายการ/);
  assert.match(placed, /ทะเบียนวิจัยเขียนว่า<\/span> <span class="as-stated"/, 'the register’s text differs from the official name: it stays on the page');
  const same = page(byPoint, {code: d.sub, name: d.subdistrict, label: `ตำบล${d.subdistrict}`, words: placedWords('point')[0]});
  assert.doesNotMatch(same, /ทะเบียนวิจัยเขียนว่า/, 'the same name is said once');
  const byName = pick('name');
  assert.match(page(byName, {code: detailOf(byName).sub, name: detailOf(byName).subdistrict, label: `ตำบล${detailOf(byName).subdistrict}`, words: placedWords('name')[0]}), /ตามชื่อที่ทะเบียนวิจัยระบุ ซึ่งตรงกับชื่อทางการ/);
  const conflict = pick('conflict');
  if (conflict) assert.match(page(conflict, {words: placedWords('conflict')[0]}), /จุดบนแผนที่อยู่คนละอำเภอกับที่ทะเบียนวิจัยระบุ จึงนับไว้ที่อำเภอ/);
  const none = m.rows.find(r => r.d >= 0 && !hasPoint(r) && detailOf(r).subBy === '' && detailOf(r).subdistrict);
  const left = page(none, {words: placedWords('')[0]});
  assert.match(left, /class="as-stated" title="ตำบลหรือแขวงตามที่แหล่งเขียน"/, 'the text as its source writes it');
  assert.match(left, /ไม่มีจุด และชื่อตำบลที่ทะเบียนวิจัยระบุไม่ตรงกับชื่อทางการ จึงนับไว้ที่อำเภอ/);
  assert.doesNotMatch(left, /select-subarea/);
  // Before the outlines are read the listing reads as in 0.1.2: the text its source writes.
  assert.doesNotMatch(page(byPoint, null), /select-subarea/);
});

test('the crumbs go down to the subdistrict once its outline gives the name', () => {
  const d = m.districtByCode.get('1039') || m.districtByCode.get('1001');
  const sel = {province: d.p, district: d.index, sub: `${d.code}02`};
  const crumbs = buildBreadcrumb(m, sel, {code: `${d.code}02`, name: 'ชื่อแขวง'});
  assert.deepEqual(crumbs.map(c => c.level), ['country', 'province', 'area', 'sub']);
  assert.equal(crumbs.at(-1).label, 'แขวงชื่อแขวง');
  assert.equal(crumbs.at(-1).action, 'crumb-sub');
  assert.match(crumbs.at(-1).href, new RegExp(`/BKK/S/${d.code}02\\?d=placeOfWorship$`), 'the production path of the same place');
  assert.match(breadcrumbText(crumbs), /^ประเทศไทย › กรุงเทพมหานคร › เขต.+ › แขวงชื่อแขวง$/);
  assert.deepEqual(buildBreadcrumb(m, sel, null).map(c => c.level), ['country', 'province', 'area'], 'while the outlines are on their way the crumb waits');
  assert.deepEqual(buildBreadcrumb(m, sel, {code: '999999', name: 'อื่น'}).map(c => c.level), ['country', 'province', 'area'], 'never the name of another subdistrict');
  const cmi = m.districtByCode.get('5001');
  assert.equal(buildBreadcrumb(m, {province: cmi.p, district: cmi.index, sub: '500101'}, {code: '500101', name: 'ศรีภูมิ'}).at(-1).label, 'ตำบลศรีภูมิ');
});

test('the page wires the shared subdistrict module as the family does', () => {
  const app = readText('js/app.js'), html = readText('index.html');
  assert.match(html, /<link rel="stylesheet" href="subareas\.css\?v=/);
  assert.match(html, /"\.\/js\/shell\/subareas\.js": "\.\/js\/shell\/subareas\.js\?v=/);
  assert.match(html, /aria-label="เส้นทางพื้นที่: ประเทศไทย › จังหวัด › อำเภอ\/เขต › ตำบล\/แขวง"/);
  assert.match(app, /createSubareaStore\(\{fetchJSON: outlineJSON, onLoad: onOutlines, onError: onOutlinesFailed\}\)/);
  assert.match(app, /installSubareaLayers\(map, \{beforeId: firstLineLayerId\(map\)/);
  assert.match(app, /codeOf|buildSubLevel\(/, 'who stands where comes from js/subdistricts.js');
  assert.match(app, /state\.subLayers\?\.dispose\(\); state\.subLayers = null;/, 'the layers go before a new style');
  assert.match(app, /partial\('subareas'\)/, 'outlines that do not arrive are said on the page');
  assert.match(app, /'subareas': \['ขอบเขตตำบลและแขวง'/);
  assert.match(app, /const yields = i === state\.sel\.district && Boolean\(state\.subLevel\);/, 'the open district gives way to its subdistricts: two colours never lie on one place');
  assert.match(app, /if \(state\.subLevel\) return \[\];/, 'and its label gives way to their chips');
  assert.match(app, /unplaced: sub\.lost/, 'zero is said only when no listing of the district is left unplaced');
  assert.match(readText('temple.css'), /\.legend-step \.legend-unknown \{ background: repeating-linear-gradient\(135deg, var\(--data-no-data\)/, 'the key has the hatch of “not known yet”');
  assert.doesNotMatch(readText('js/subdistricts.js'), /store\.at\(|pointOf: r =>/, 'the page never places a listing by its point itself: the data did');
});
