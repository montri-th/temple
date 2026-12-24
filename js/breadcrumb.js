/**
 * Breadcrumb — ประเทศไทย › จังหวัด › อำเภอ/เขต — the CityMETER production hierarchy, through the shared shell
 * (js/shell/breadcrumb.js). Every administrative crumb carries its production deep link
 * `/v3/citymeter/{province}[/D/{district}]?d=placeOfWorship`; a listing is the panel heading, never a crumb.
 */
import {DATASET, districtNoun} from './model.js';
import {buildBreadcrumb as shellBreadcrumb, renderBreadcrumb, breadcrumbText} from './shell/breadcrumb.js';

export {DATASET};

/** Pure model. sel = {province, district} indexes (-1 for none). */
export function buildBreadcrumb(model, sel = {}) {
  const p = sel.province >= 0 ? model.provinces[sel.province] : null;
  const d = sel.district >= 0 ? model.districts[sel.district] : null;
  const code = p?.abbr || '';
  return shellBreadcrumb({
    province: code,
    area: d ? {id: d.code, name: d.name, province: code} : null,
  }, {dataset: DATASET, provinceByCode: c => (p && c === p.abbr ? {code: p.abbr, th: p.name} : null), areaWord: () => districtNoun(p)});
}

export {renderBreadcrumb, breadcrumbText};
