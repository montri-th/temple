/**
 * The area's context over time (the demo hub's starter, §7): the population pack CityMETER · Administrative Area
 * publishes, read by relative URL with the shared trend module.
 *   file     the address of the page's selection (country, province, district) and the URL of its pack · a file that
 *            is not the contract or names another measure is refused
 *   view     the block with the module's pieces · no block for a place the file does not hold · the source for the one
 *            foot line, in Thai and in English
 *   page     the panel carries the section under a heading that calls it the area's context — people in the civil
 *            register, never a count of adherents — and one foot line
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CONTEXT_BASE, MEASURE, contextDoc, contextFile, provinceOf, trendAt, trendBlocks, trendSource, validTrend, defaultChip} from '../js/trend-view.js';
import {realModel} from './helpers.js';
import {overviewCtx} from './view-helpers.js';
import {renderOverview, renderDistrict} from '../js/panel.js';
import {buildDistrictProfile} from '../js/profile-model.js';
import {NO_SELECTION} from '../js/hierarchy.js';

const read = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ');
// A cut of the published pack: the country, one province and one of its districts (tests/fixtures/context-sample.json).
const sample = JSON.parse(read('tests/fixtures/context-sample.json'));
const doc = contextDoc(sample.json);
const m = realModel();
const nameOf = at => ({TH: 'ประเทศไทย', [sample.province]: sample.provinceTh, [sample.district]: sample.districtTh}[at] || at);

test('the address of a selection and the URL of its pack', () => {
  const bkk = m.provinceByAbbr.get('BKK'), d = m.districtByCode.get('1001');
  assert.equal(trendAt(m, NO_SELECTION), 'TH');
  assert.equal(trendAt(m, {province: bkk.index, district: -1}), 'BKK');
  assert.equal(trendAt(m, {province: bkk.index, district: d.index}), 'BKK/D/1001');
  assert.equal(CONTEXT_BASE, '../administrativearea/data/trend/population-pack/');
  assert.equal(contextFile('TH'), '../administrativearea/data/trend/population-pack/TH.json');
  assert.equal(contextFile('BKK'), '../administrativearea/data/trend/population-pack/BKK.json');
  assert.equal(contextFile('BKK/D/1001'), contextFile('BKK'), 'a district reads its province’s pack');
  assert.equal(provinceOf(''), 'TH');
  assert.equal(MEASURE.id, 'population');
  assert.ok(validTrend(doc), 'the sample is the contract and names the measure');
  assert.equal(validTrend({...doc, measure: {...doc.measure, id: 'another-measure'}}), false, 'another measure is refused');
  assert.equal(validTrend({...doc, schema: 'something-else/1'}), false, 'another schema is refused');
  assert.equal(validTrend(null), false);
});

test('the block: the module’s pieces for a place the file holds, nothing for one it does not', () => {
  for (const at of [sample.province, sample.district, 'TH']) {
    const html = trendBlocks(doc, at, {nameOf});
    assert.match(html, /class="trend"/, at);
    assert.match(html, /data-trend-chip=/, 'the range chips');
    assert.match(text(html), new RegExp(nameOf(at)));
    assert.doesNotMatch(text(html), /undefined|NaN|null/);
  }
  assert.match(trendBlocks(doc, sample.province, {nameOf, lang: 'en'}), /Show as a table/);
  assert.ok(['10y', 'all'].includes(defaultChip(doc, sample.province)));
  assert.equal(trendBlocks(doc, '', {nameOf}), '', 'no address, no section');
  assert.equal(trendBlocks(doc, 'ZZZ', {nameOf}), '', 'a place the file does not hold');
  assert.equal(trendBlocks({...doc, schema: 'x'}, sample.province, {nameOf}), '', 'a file that is not the contract draws nothing');
});

test('the source of the file for the one foot line, in both languages', () => {
  assert.ok(trendSource(doc).startsWith('คนในทะเบียนราษฎร: ทะเบียนราษฎร (CityMETER production) ผ่าน CityMETER Administrative Area อ่าน '));
  assert.ok(trendSource(doc, 'en').startsWith('People in the civil register: civil register (CityMETER production) via CityMETER Administrative Area, read '));
});

test('the panel carries the section as the area’s context, never as a figure about adherents, and one provenance line', () => {
  const trend = {html: trendBlocks(doc, 'TH', {nameOf}), source: trendSource(doc)};
  const html = renderOverview(overviewCtx(m, m.rows, NO_SELECTION, {trend}));
  assert.match(html, /id="ctx-trend"/);
  assert.match(html, /บริบทของพื้นที่/);
  assert.match(html, /คนในทะเบียนราษฎร ไม่ใช่จำนวนศาสนิกชน/);
  assert.equal((html.match(/class="hint panel-foot"/g) || []).length, 1, 'one foot line');
  assert.match(html, /class="foot-trend">คนในทะเบียนราษฎร: /, 'the foot line names the source of the context file');
  const without = renderOverview(overviewCtx(m, m.rows, NO_SELECTION));
  assert.doesNotMatch(without, /id="ctx-trend"/, 'no file, no section — never an empty one');
  assert.doesNotMatch(without, /foot-trend/);
  const d = m.districtByCode.get('1001');
  const district = renderDistrict(buildDistrictProfile(m, m.rows, d.index), {model: m, readOn: m.meta.readOn, trend: {html: trendBlocks(doc, sample.district, {nameOf}), source: trendSource(doc)}});
  assert.match(district, /id="ctx-trend"/);
  const app = read('js/app.js');
  assert.match(app, /trend: trendCtx\(\)/);
  assert.match(read('index.html'), /trend\.css\?v=/);
});
