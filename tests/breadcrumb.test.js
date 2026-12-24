import test from 'node:test';
import assert from 'node:assert/strict';
import {realModel} from './helpers.js';
import {buildBreadcrumb, renderBreadcrumb, breadcrumbText, DATASET} from '../js/breadcrumb.js';
import {normalizeSelection, NO_SELECTION} from '../js/hierarchy.js';

const m = realModel();

test('crumbs follow ประเทศไทย › จังหวัด › อำเภอ/เขต, each with its CityMETER address for this dataset', () => {
  assert.equal(DATASET, 'placeOfWorship');
  assert.equal(breadcrumbText(buildBreadcrumb(m, NO_SELECTION)), 'ประเทศไทย');
  const cmi = buildBreadcrumb(m, normalizeSelection(m, {province: m.provinceByAbbr.get('CMI').index}));
  assert.equal(breadcrumbText(cmi), 'ประเทศไทย › เชียงใหม่');
  assert.equal(cmi.at(-1).href, 'https://landometer.com/v3/citymeter/CMI?d=placeOfWorship');
  assert.equal(cmi.at(-1).current, true);
  const bkk = buildBreadcrumb(m, normalizeSelection(m, {district: m.districtByCode.get('1001').index}));
  assert.equal(breadcrumbText(bkk), 'ประเทศไทย › กรุงเทพมหานคร › เขตพระนคร');
  assert.deepEqual(bkk.map(c => c.action), ['crumb-country', 'crumb-province', 'crumb-area']);
  assert.equal(bkk[2].href, 'https://landometer.com/v3/citymeter/BKK/D/1001?d=placeOfWorship');
  assert.equal(bkk[1].id, 'BKK');
  const amphoe = buildBreadcrumb(m, normalizeSelection(m, {district: m.districtByCode.get('5001').index}));
  assert.equal(amphoe[2].label, 'อำเภอเมืองเชียงใหม่');
});

test('rendered crumbs: the current level is aria-current, three levels never fold', () => {
  const html = renderBreadcrumb(buildBreadcrumb(m, normalizeSelection(m, {district: m.districtByCode.get('1001').index})));
  assert.match(html, /aria-current="location">เขตพระนคร</);
  assert.match(html, /data-action="crumb-province" data-id="BKK"/);
  assert.ok(!html.includes('crumb-more'));
});
