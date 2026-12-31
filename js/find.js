/**
 * CityMETER · Temple — the names a reader of this page may type (js/shell/finder.js lists them and opens what they name).
 * A temple, a church, a mosque or a shrine by its name; a group or a kind of them.
 */
import {buildModel} from './model.js';

export const SEARCH_KINDS = Object.freeze([{id: 'group', auto: true}, {id: 'place'}]);
export const SEARCH_HEADS = Object.freeze(['วัด', 'มัสยิด', 'โบสถ์', 'คริสตจักร', 'ศาลเจ้า', 'สำนักสงฆ์', 'ที่พักสงฆ์', 'wat']);
export const SEARCH_HINT = 'ลองชื่อวัด มัสยิด โบสถ์ ศาลเจ้า หรือพื้นที่';

export function* searchEntries(model) {
  const inProvince = model.provinces.map(p => [p.name, p.nameEn]), inDistrict = model.districts.map(d => [d.name, d.nameEn, ...inProvince[d.p]]);
  for (const g of model.groups) yield {id: g.id, kind: 'group', name: g.th || g.label || g.name, nameEn: g.en, aka: [g.shortTh].filter(Boolean)};
  for (const r of model.rows) yield {id: r.id, kind: 'place', name: r.name, nameEn: r.nameEn || undefined, within: r.d >= 0 ? inDistrict[r.d] : inProvince[r.p], province: model.provinces[r.p]?.abbr || '', row: r};
}

export function searchNote(entry, model) {
  if (entry.kind === 'group') return 'ศาสนา';
  const r = entry.row;
  return [model.groupById.get(r.group)?.shortTh, r.d >= 0 ? model.districts[r.d]?.name : '', model.provinces[r.p]?.name].filter(Boolean).join(' · ');
}

/** The address a name opens, in the shared grammar (js/shell/url.js). */
export const searchAddress = entry => (entry.kind === 'group' ? `f.group=${encodeURIComponent(entry.id)}` : `e=place:${encodeURIComponent(entry.id)}`);

/** The files the names come from, and how they are read, for the pictures and titles of shared links. */
export const SEARCH_FILES = Object.freeze({rows: 'data/places.json', areas: 'data/areas.json'});
export const searchContext = f => buildModel(f.rows, f.areas);
