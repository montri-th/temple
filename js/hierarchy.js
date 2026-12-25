/**
 * Area hierarchy and the first finding — ประเทศไทย › จังหวัด › อำเภอ/เขต › ตำบล/แขวง.
 *
 * A selection is {province, district, sub}: indexes for the province and the district (-1 = not chosen) and the
 * official code of the subdistrict ('' = not chosen). The current area's children are compared at every level:
 *   country     → 77 provinces
 *   province    → its districts (อำเภอ; เขต in Bangkok)
 *   district    → its subdistricts (ตำบล; แขวง in Bangkok), read by the page from CityMETER · Administrative Area
 *                 (js/subdistricts.js); the district panel lists them and its listings
 *   subdistrict → leaf: the panel lists its listings.
 *
 * Province and district are what the research register states: a listing's province is the register's province
 * label, its district the register's district label when that label is an official district name of the province
 * (or the district its address names). A listing whose district the page cannot place stays in its province and is
 * counted there under “no district stated”; a listing without a province is in the national list only. A subdistrict
 * (0.2.0) is where the listing's drawn point stands, or — without a point — the subdistrict its register text names
 * exactly; the data says which (data/p/<code>.json `sub`, `subBy`), and a listing it cannot place stays in its
 * district. No total of a province or of the country depends on a point.
 *
 * An area total (the map's colours, the ranking, the first finding) adds every listing of the area except the ones
 * the register flags as possibly the same place as another listing (row.inTotals): a place is counted once.
 *
 * The finding: the share of the area's total held by its top-k children (k = 3 when there are at least nine
 * children, 2 from four, else 1). A statement about listings in registers, never about places that operate.
 */
import {districtNoun, tally} from './model.js';

export const NO_SELECTION = Object.freeze({province: -1, district: -1, sub: ''});

/** The district code a subdistrict code begins with ('103902' → '1039'). */
export const districtCodeOf = sub => String(sub || '').slice(0, 4);

/**
 * Make a selection consistent: a subdistrict implies its district (by its code), a district its province. A
 * subdistrict code of another shape, or of another district than the one chosen, is dropped; whether the code names
 * a subdistrict is for the page to say once the outlines are read.
 */
export function normalizeSelection(model, sel = {}) {
  let {province = -1, district = -1, sub = ''} = sel;
  sub = /^\d{6}$/.test(String(sub || '')) ? String(sub) : '';
  if (sub && !(district >= 0 && model.districts[district])) district = model.districtByCode?.get(districtCodeOf(sub))?.index ?? -1;
  if (district >= 0 && model.districts[district]) province = model.districts[district].p;
  else district = -1;
  if (!(province >= 0 && model.provinces[province])) province = -1;
  if (province < 0) district = -1;
  if (district < 0 || districtCodeOf(sub) !== model.districts[district].code) sub = '';
  return {province, district, sub};
}

export function levelOf(sel) {
  if (sel.sub) return 'subdistrict';
  if (sel.district >= 0) return 'district';
  if (sel.province >= 0) return 'province';
  return 'country';
}

/** The level the model itself compares below a level; the subdistricts of a district come from the outlines the
 * page reads (js/subdistricts.js), not from the model. */
export const CHILD_LEVEL = Object.freeze({country: 'province', province: 'district', district: null, subdistrict: null});

export function currentArea(model, sel) {
  const level = levelOf(sel);
  if (level === 'district' || level === 'subdistrict') return model.districts[sel.district];
  if (level === 'province') return model.provinces[sel.province];
  return model.country;
}

/** One level up: a subdistrict → its district, a district → its province, a province → the country. */
export function parentSelection(sel) {
  const level = levelOf(sel);
  if (level === 'subdistrict') return {...sel, sub: ''};
  return level === 'district' ? {...sel, district: -1, sub: ''} : {...NO_SELECTION};
}

/**
 * Listings inside the selected area (the country holds every listing, the ones without a province too). For a
 * subdistrict the page says where each listing stands: `subOf(row)` gives the official code the data carries for it.
 */
export function areaRows(rows, sel, subOf = null) {
  if (sel.sub) return typeof subOf === 'function' ? rows.filter(r => r.d === sel.district && subOf(r) === sel.sub) : [];
  if (sel.district >= 0) return rows.filter(r => r.d === sel.district);
  if (sel.province >= 0) return rows.filter(r => r.p === sel.province);
  return rows;
}

/** Area objects of the child level (empty at district level). */
export function childrenOf(model, sel) {
  const level = levelOf(sel);
  if (level === 'country') return model.provinces;
  if (level === 'province') return model.districtsOf[sel.province].map(i => model.districts[i]);
  return [];
}

/** Key used in URLs and geometry ids: province abbr, district code. */
export const areaKey = area => (area ? (area.level === 'province' ? area.abbr : area.code) : '');

/** Nouns for copy at the current level: what the children are called and what the area is called. */
export function levelNouns(model, sel) {
  const level = levelOf(sel);
  const province = sel.province >= 0 ? model.provinces[sel.province] : null;
  if (level === 'country') return {child: 'จังหวัด', area: 'ประเทศ', areaName: 'ประเทศไทย'};
  if (level === 'province') return {child: districtNoun(province), area: 'จังหวัด', areaName: province.name};
  const d = model.districts[sel.district];
  return {child: '', area: districtNoun(province), areaName: `${districtNoun(province)}${d.name}`};
}

/**
 * Per-child summary of `rows` (already filtered; any area). Every child is returned, including measured zeros.
 * `count` is the child's area total (listings added once); `listings` every listing stated there; `counted` the ones
 * that pass the count rule.
 */
export function summarizeChildren(model, rows, sel) {
  const level = levelOf(sel), childLevel = CHILD_LEVEL[level];
  const children = childrenOf(model, sel);
  if (!childLevel) return [];
  const acc = new Map(children.map(c => [c.index, {listings: 0, count: 0, counted: 0, placed: 0}]));
  for (const r of areaRows(rows, sel)) {
    const a = acc.get(childLevel === 'province' ? r.p : r.d);
    if (!a) continue;
    a.listings++;
    if (r.inTotals) a.count++;
    if (r.counted) a.counted++;
    if (r.lon != null) a.placed++;
  }
  return children.map(c => {
    const a = acc.get(c.index);
    return {area: c, index: c.index, level: childLevel, key: areaKey(c), name: c.name, count: a.count, listings: a.listings, counted: a.counted,
      waiting: a.listings - a.counted, placed: a.placed};
  });
}

/**
 * The listings of the area that no child holds: at the country, the listings without a province; in a province, the
 * listings whose district the register does not state in a way the page can place. Shown beside the comparison so
 * the children and the remainder add up to the area.
 */
export function unplacedRows(rows, sel) {
  const level = levelOf(sel);
  if (level === 'country') return rows.filter(r => r.p < 0);
  if (level === 'province') return rows.filter(r => r.p === sel.province && r.d < 0);
  return [];
}

/** Ranking by the area total; ties by name. */
export function rankChildren(summary) {
  return [...summary].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'th') || String(a.key).localeCompare(String(b.key)));
}

/**
 * The areas that get a label on the map, out of the compared areas (`count` = the area total under the current
 * filters, the search included): an area with a listing added into its total, and the selected area whatever its
 * value. An area at zero gets no label — it keeps its zero colour on the map and its place in the comparison, the
 * key and the charts. Order: the selected area first, then by value (ties by rank, then by name).
 */
export function labelledAreas(items) {
  return items.filter(i => i.count > 0 || i.selected)
    .sort((a, b) => Number(Boolean(b.selected)) - Number(Boolean(a.selected)) || b.count - a.count || (a.rank ?? 1e9) - (b.rank ?? 1e9) || String(a.name).localeCompare(String(b.name), 'th'));
}

/** How many top children the finding names: 3 with ≥ 9 children, 2 with ≥ 4, else 1. */
export const ahaSize = n => (n >= 9 ? 3 : n >= 4 ? 2 : 1);

/**
 * The finding for the current area. Returns null at district level.
 * {level, childLevel, area, nouns, total (the area total), children (by total), top, k, topCount, share, unplaced}
 */
export function buildAha(model, rows, sel) {
  const level = levelOf(sel), childLevel = CHILD_LEVEL[level];
  if (!childLevel) return null;
  const scoped = areaRows(rows, sel);
  const children = rankChildren(summarizeChildren(model, rows, sel));
  const withListings = children.filter(c => c.count > 0);
  const k = Math.min(ahaSize(children.length), withListings.length);
  const top = withListings.slice(0, k);
  const topCount = top.reduce((s, c) => s + c.count, 0);
  const numbers = tally(scoped);
  // The denominator is the area total of every listing of the area, the ones no child holds included.
  const total = numbers.total;
  return {level, childLevel, area: currentArea(model, sel), nouns: levelNouns(model, sel), total, numbers,
    children, top, k, topCount, share: total ? (topCount / total) * 100 : 0, unplaced: tally(unplacedRows(rows, sel))};
}
