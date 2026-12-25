/**
 * Dataset vocabulary and the in-memory model of CityMETER · Temple.
 *
 * Inputs (scripts/build-data.py):
 *   data/places.json — one row per listing of the research register, fields
 *                      [key, g, k, name, p, d, s, st, f, lon?, lat?]: the record key, the group (the register's label
 *                      of the place), the kind of listing, the name as its source writes it, the province (-1 when the
 *                      register states none), the district (-1 when it states none the page can place), the source,
 *                      the status (0 = passes the count rule, else the reason it waits), flags, and a reference point
 *                      of the listing: one the register selected, one it records and has not checked, or (0.2.0) a
 *                      place of the same name on OpenStreetMap found by a name and an area — never a checked position.
 *   data/areas.json  — country → 77 provinces → 928 districts (the family's frames: codes, names, label points).
 *
 * Every listing of the register is in the model, at the owner's request: the ones that pass the count rule and the
 * ones that wait for a check, each with its status. Nothing here mutates a row after the model is built; filters
 * return new arrays.
 * Counting unit: รายการ = one listing in the research register. Never a verified physical site, never a place
 * confirmed as open today, never a figure about the people of an area.
 */

/** Flags of a row (`f`): bits 0–2 the kind of point, bit 3 the operation status, bit 4 the register's own public count
 * view lists the record, bit 5 not added into an area total, bit 6 the district is read from the address the source
 * wrote (the register's district column is empty; the address itself is not in the data), bit 7 the district is the one
 * the listing's point stands in (the register states none at all), bit 8 the outline of the place's grounds is in the
 * grounds file of its province (data/geo/grounds-<n>.json). */
export const FLAG_POINT = 7;
export const FLAG_OPERATION = 8;
export const FLAG_PUBLIC_VIEW = 16;
export const FLAG_OUT_OF_TOTALS = 32;
export const FLAG_DISTRICT_FROM_ADDRESS = 64;
export const FLAG_DISTRICT_FROM_POINT = 128;
export const FLAG_GROUNDS = 256;
/** The page on CityMETER this dataset has; the breadcrumb's links go out to it, never in. */
export const DATASET = 'placeOfWorship';
/** The file that holds the detail of the listings without a province (data/p/00.json). */
export const NO_PROVINCE_FILE = '00';

const lower = v => String(v ?? '').toLocaleLowerCase('th');

function table(block) {
  const {fields, rows} = block;
  return rows.map(r => Object.fromEntries(fields.map((f, i) => [f, r[i]])));
}

/** Thai join of a word and an area noun: an abbreviation gets a space, a word does not ("ทุกอำเภอ"). */
export const withNoun = (word, noun) => (/\.$/.test(noun || '') ? `${word} ${noun}` : `${word}${noun}`);
/** District noun: เขต in Bangkok, อำเภอ elsewhere. */
export const districtNoun = province => (province?.code === '10' ? 'เขต' : 'อำเภอ');
/** Subdistrict noun: แขวง in Bangkok, ตำบล elsewhere. */
export const subdistrictNoun = province => (province?.code === '10' ? 'แขวง' : 'ตำบล');
/** A district with its noun: "เขตพระนคร", "อำเภอเมืองเชียงใหม่". */
export const districtName = (model, d) => (d ? `${districtNoun(model.provinces[d.p])}${d.name}` : '');

/**
 * Build the model. Returns plain objects with direct index links:
 * row.g/k/p/d/s/st are indexes into groups/kinds/provinces/districts/sources/status (p, d = -1: not stated).
 */
export function buildModel(places, areas) {
  const groups = places.groups.map((g, i) => ({...g, index: i}));
  const kinds = places.kinds.map((k, i) => ({...k, index: i}));
  const status = places.status.map((s, i) => ({...s, index: i}));
  const sources = places.sources.map((s, i) => ({...s, index: i}));
  const points = places.points || [];
  const provinces = table(areas.provinces).map((p, i) => ({...p, index: i, level: 'province'}));
  const districts = table(areas.districts).map((d, i) => ({...d, index: i, level: 'district'}));
  const districtsOf = provinces.map(() => []);
  for (const d of districts) districtsOf[d.p].push(d.index);
  // A source the register reads on several dates is one family here: its rows are counted together.
  const familyIndex = new Map(), families = [];
  for (const s of sources) {
    if (!familyIndex.has(s.id)) { familyIndex.set(s.id, families.length); families.push({id: s.id, th: s.th, en: s.en, licence: s.licence, url: s.url, rows: 0, counted: 0, entries: [], index: families.length}); }
    const f = families[familyIndex.get(s.id)];
    f.rows += s.rows; f.counted += s.counted; f.entries.push(s.index);
    if (f.url !== s.url) f.url = '';                      // several pages: the listing carries its own link
    s.family = f.index;
  }
  const rows = places.rows.map(([key, g, k, name, p, d, s, st, f = 0, lon = null, lat = null], i) => {
    const point = f & FLAG_POINT;
    return {
      key, id: key, index: i, g, k, name, p, d, s, st, f, lon, lat,
      group: groups[g].id, kind: kinds[k].id, status: status[st].id, family: families[sources[s].family].id,
      counted: st === 0, inTotals: !(f & FLAG_OUT_OF_TOTALS), point, selectedPoint: Boolean(point && points[point]?.selected),
      // found by a name and an area on OpenStreetMap (0.2.0): drawn like every point the register has not checked
      namedPoint: Boolean(point && points[point]?.byName),
      operation: f & FLAG_OPERATION ? 1 : 0, publicView: Boolean(f & FLAG_PUBLIC_VIEW), districtFromAddress: Boolean(f & FLAG_DISTRICT_FROM_ADDRESS),
      districtFromPoint: Boolean(f & FLAG_DISTRICT_FROM_POINT), hasGrounds: Boolean(f & FLAG_GROUNDS),
    };
  });
  const index = (list, key) => new Map(list.map(x => [x[key], x]));
  // Groups that hold at least one listing: only those are offered as filters and drawn in the key.
  const usedGroups = groups.filter(g => rows.some(r => r.g === g.index));
  const model = {meta: places.meta, groups, usedGroups, kinds, status, sources, families, licences: places.licences || [], operation: places.operation || [], points,
    rows, country: {...areas.country, level: 'country'}, provinces, districts, districtsOf, rowByKey: index(rows, 'key'),
    provinceByCode: index(provinces, 'code'), provinceByAbbr: index(provinces, 'abbr'), districtByCode: index(districts, 'code'),
    groupById: index(groups, 'id'), kindById: index(kinds, 'id'), statusById: index(status, 'id'), familyById: index(families, 'id'),
    licenceById: index(places.licences || [], 'id')};
  return model;
}

/** A reference point the register records for the listing, inside Thailand's bounding box. */
export const hasPoint = r => Number.isFinite(r.lat) && Number.isFinite(r.lon) && r.lat >= 5 && r.lat <= 21 && r.lon >= 97 && r.lon <= 106;
/** The point is one the register has not checked: drawn with the cue “position not verified”. */
export const isUnverified = r => hasPoint(r) && !r.selectedPoint;
/** The point is a place of the same name on OpenStreetMap, found by a name and an area: one of the unverified points. */
export const isNamedPoint = r => hasPoint(r) && Boolean(r.namedPoint);
/** The outline of the place's grounds as OpenStreetMap maps it is published for the listing (it has a point then). */
export const hasGrounds = r => hasPoint(r) && Boolean(r.hasGrounds);

/** The values of the status filter that are not a reason: every listing that passes, every listing that waits. */
export const STATUS_FILTER = Object.freeze(['counted', 'waiting']);
/** The values of the point filter. */
export const POINT_FILTER = Object.freeze(['with', 'selected', 'unverified', 'named', 'grounds', 'without']);
/** The values of the place filter: the listings no child area holds. */
export const PLACE_FILTER = Object.freeze(['no-province', 'no-district']);

/** The words a search reads for a row: its name, group, kind, district and province, in Thai and in English. Built on first use. */
export function searchText(model, r) {
  if (r.text === undefined) {
    const d = r.d >= 0 ? model.districts[r.d] : null, p = r.p >= 0 ? model.provinces[r.p] : null, g = model.groups[r.g], k = model.kinds[r.k];
    r.text = lower([r.name, g.th, g.en, k.th, k.en, d?.name || '', d?.nameEn || '', p?.name || '', p?.nameEn || ''].join(' '));
  }
  return r.text;
}

/**
 * Shared non-geographic filter used by the map, counters, charts, panel and table.
 * f.search (name, group, kind, district, province) · f.group (group id) · f.kind (kind id) · f.status ('counted',
 * 'waiting' or the id of a reason) · f.source (source family id) · f.point ('with' | 'selected' | 'unverified' | 'named':
 * found by a name on OpenStreetMap | 'grounds': with the outline of its grounds | 'without') ·
 * f.place ('no-province': the register states no province · 'no-district': a province, and no district the page can place).
 */
export function filterRows(model, rows, f = {}) {
  const q = lower(f.search || '').trim();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];
  return rows.filter(r => {
    if (f.group && r.group !== f.group) return false;
    if (f.kind && r.kind !== f.kind) return false;
    if (f.status === 'counted' ? !r.counted : f.status === 'waiting' ? r.counted : f.status && r.status !== f.status) return false;
    if (f.source && r.family !== f.source) return false;
    if (f.point === 'with' && !hasPoint(r)) return false;
    if (f.point === 'selected' && !(hasPoint(r) && r.selectedPoint)) return false;
    if (f.point === 'unverified' && !isUnverified(r)) return false;
    if (f.point === 'named' && !isNamedPoint(r)) return false;
    if (f.point === 'grounds' && !hasGrounds(r)) return false;
    if (f.point === 'without' && hasPoint(r)) return false;
    if (f.place === 'no-province' && r.p >= 0) return false;
    if (f.place === 'no-district' && !(r.p >= 0 && r.d < 0)) return false;
    if (!terms.length) return true;
    const text = searchText(model, r);
    return terms.every(t => text.includes(t));
  });
}

/**
 * The numbers of a set of listings: every listing, the ones that pass the count rule, the ones that wait, the ones an
 * area total adds (a listing that may repeat another is shown but not added), the ones with a point (of them: not
 * checked by the register, and found by a name on OpenStreetMap), and the ones with the outline of their grounds.
 */
export function tally(rows) {
  let counted = 0, total = 0, placed = 0, unverified = 0, named = 0, grounds = 0;
  for (const r of rows) {
    if (r.counted) counted++;
    if (r.inTotals) total++;
    if (hasPoint(r)) { placed++; if (!r.selectedPoint) unverified++; if (r.namedPoint) named++; if (r.hasGrounds) grounds++; }
  }
  return {listings: rows.length, counted, waiting: rows.length - counted, total, notAdded: rows.length - total, placed, unverified, named, grounds};
}

export const safeURL = value => {
  try { const u = new URL(value); return u.protocol === 'https:' && !/(^|\.)github(usercontent)?\.com$/.test(u.hostname) ? u.href : ''; }
  catch { return ''; }
};
