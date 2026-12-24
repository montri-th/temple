/**
 * Area hierarchy and the first finding — ประเทศไทย › จังหวัด › อำเภอ/เขต.
 *
 * A selection is {province, district} (indexes, -1 = not chosen). The current area's children are compared at every
 * level:
 *   country  → 77 provinces
 *   province → its districts (อำเภอ; เขต in Bangkok)
 *   district → leaf: the district panel lists its listings.
 *
 * Membership is what the research register states, never a point in a polygon: a listing's province is the
 * register's province label, its district the register's district label when that label is an official district name
 * of the province. A listing whose district the page cannot place stays in its province and is counted there under
 * “no district stated”; a listing without a province is in the national list only.
 *
 * An area total (the map's colours, the ranking, the first finding) adds every listing of the area except the ones
 * the register flags as possibly the same place as another listing (row.inTotals): a place is counted once.
 *
 * The finding: the share of the area's total held by its top-k children (k = 3 when there are at least nine
 * children, 2 from four, else 1). A statement about listings in registers, never about places that operate.
 */
import {districtNoun, tally} from './model.js';

export const NO_SELECTION = Object.freeze({province: -1, district: -1});

/** Make a selection consistent: a district implies its province. */
export function normalizeSelection(model, sel = {}) {
  let {province = -1, district = -1} = sel;
  if (district >= 0 && model.districts[district]) province = model.districts[district].p;
  else district = -1;
  if (!(province >= 0 && model.provinces[province])) province = -1;
  if (province < 0) district = -1;
  return {province, district};
}

export function levelOf(sel) {
  if (sel.district >= 0) return 'district';
  if (sel.province >= 0) return 'province';
  return 'country';
}

export const CHILD_LEVEL = Object.freeze({country: 'province', province: 'district', district: null});

export function currentArea(model, sel) {
  const level = levelOf(sel);
  if (level === 'district') return model.districts[sel.district];
  if (level === 'province') return model.provinces[sel.province];
  return model.country;
}

export function parentSelection(sel) {
  return levelOf(sel) === 'district' ? {...sel, district: -1} : {...NO_SELECTION};
}

/** Listings inside the selected area (the country holds every listing, the ones without a province too). */
export function areaRows(rows, sel) {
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
