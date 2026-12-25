/**
 * Breadcrumb — ประเทศไทย › จังหวัด › อำเภอ/เขต › ตำบล/แขวง — the CityMETER production hierarchy, through the shared
 * shell (js/shell/breadcrumb.js). Every administrative crumb carries its production deep link
 * `/v3/citymeter/{province}[/D/{district} | /S/{subdistrict}]?d=placeOfWorship`; a listing is the panel heading, never
 * a crumb. The subdistrict's name comes from the outlines the page reads (js/shell/subareas.js), so the caller hands
 * it in once they are here.
 */
import {DATASET, districtNoun, subdistrictNoun} from './model.js';
import {buildBreadcrumb as shellBreadcrumb, renderBreadcrumb, breadcrumbText} from './shell/breadcrumb.js';

export {DATASET};

/**
 * Pure model. sel = {province, district} indexes (-1 for none) and `sub`, the code of the open subdistrict; `subArea`:
 * that subdistrict as the outlines give it ({code, name}), or null while they are not read — the crumb then waits.
 */
export function buildBreadcrumb(model, sel = {}, subArea = null) {
  const p = sel.province >= 0 ? model.provinces[sel.province] : null;
  const d = sel.district >= 0 ? model.districts[sel.district] : null;
  const code = p?.abbr || '';
  const sub = d && subArea && sel.sub && subArea.code === sel.sub ? {id: subArea.code, name: subArea.name, province: code, district: d.code, districtName: d.name} : null;
  return shellBreadcrumb({
    province: code,
    area: d ? {id: d.code, name: d.name, province: code} : null,
    sub,
  }, {dataset: DATASET, provinceByCode: c => (p && c === p.abbr ? {code: p.abbr, th: p.name} : null), areaWord: () => districtNoun(p), subWord: () => subdistrictNoun(p)});
}

export {renderBreadcrumb, breadcrumbText};
