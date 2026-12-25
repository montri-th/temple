/**
 * Pure view models for the reading panel: the mixes the overview shows, the district profile and the detail of one
 * listing. No DOM, no map. Every function works on the committed filtered rows the app passes in.
 *
 * Counting rules (shared with hierarchy.js and chart-model.js):
 * - รายการ = one listing in the research register; a mix counts every listing shown, with its status
 * - an area total leaves out the listings the register flags as possibly the same place as another (model.js tally)
 * - nothing here is a count of people, of adherents or of places that operate
 */
import {hasPoint, tally, districtNoun} from './model.js';

const share = (n, total) => (total ? n / total : 0);

/** Groups of places of worship among rows, in the page's order (groups with no listing are left out). */
export function groupMix(model, rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.g, (counts.get(r.g) || 0) + 1);
  return model.groups.map(g => ({id: g.id, index: g.index, th: g.th, short: g.shortTh, count: counts.get(g.index) || 0, share: share(counts.get(g.index) || 0, rows.length)}))
    .filter(g => g.count > 0);
}

/** Source registers and directories among rows, by listings: each with its licence class as the register records it. */
export function sourceMix(model, rows) {
  const counts = new Map(), counted = new Map();
  for (const r of rows) {
    counts.set(r.family, (counts.get(r.family) || 0) + 1);
    if (r.counted) counted.set(r.family, (counted.get(r.family) || 0) + 1);
  }
  return model.families.filter(f => counts.has(f.id)).map(f => {
    const entries = f.entries.map(i => model.sources[i]);
    const dates = [...new Set(entries.map(s => s.asOfTh))];
    return {family: f, id: f.id, th: f.th, count: counts.get(f.id), counted: counted.get(f.id) || 0, share: share(counts.get(f.id), rows.length),
      licence: model.licenceById.get(f.licence) || null, asOf: dates.length === 1 ? dates[0] : '', dates: dates.length};
  }).sort((a, b) => b.count - a.count || COLLATOR.compare(a.th, b.th));
}

/** The statuses among rows, in the register's order: the listings that pass the count rule, then each reason a listing waits. */
export function statusMix(model, rows) {
  const counts = new Map();
  for (const r of rows) counts.set(r.st, (counts.get(r.st) || 0) + 1);
  return model.status.map(s => ({id: s.id, index: s.index, th: s.th, short: s.shortTh, inTotals: s.inTotals, count: counts.get(s.index) || 0, share: share(counts.get(s.index) || 0, rows.length)}))
    .filter(s => s.count > 0);
}

const COLLATOR = new Intl.Collator('th');
const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
const RANKS = new WeakMap(); // model → Uint32Array: the place of every listing in the name order of the whole register
/** The name order of the whole register, collated once per model on first use (a long list then sorts by a number). */
function nameRank(model) {
  let rank = RANKS.get(model);
  if (!rank) {
    const rows = model.rows;
    const order = rows.map((_, i) => i).sort((a, b) => COLLATOR.compare(rows[a].name, rows[b].name) || byKey(rows[a], rows[b]));
    rank = new Uint32Array(order.length);
    order.forEach((rowIndex, at) => { rank[rowIndex] = at; });
    RANKS.set(model, rank);
  }
  return rank;
}
/** Lists longer than this take their order from the register's name order instead of collating again. */
export const LONG_LIST = 2000;

/** A stable reading order for a list of listings: the ones that pass the count rule first, then by name (Thai
 * collation), then by record key. */
export function listOrder(model, rows) {
  if (rows.length <= LONG_LIST) return [...rows].sort((a, b) => Number(b.counted) - Number(a.counted) || COLLATOR.compare(a.name, b.name) || byKey(a, b));
  const rank = nameRank(model);
  return [...rows].sort((a, b) => Number(b.counted) - Number(a.counted) || rank[a.index] - rank[b.index]);
}

/** The words that place a listing: district (with its noun) and province, or the label “province not stated”. */
export function placeLine(model, r) {
  if (r.p < 0) return ['ยังไม่ระบุจังหวัด'];
  const p = model.provinces[r.p];
  return r.d >= 0 ? [`${districtNoun(p)}${model.districts[r.d].name}`, p.name] : [p.name];
}

/** The listings of a subdistrict in reading order with their mixes, for its panel (js/subdistricts.js buildSubProfile gives the rest). */
export function subdistrictLists(model, rows) {
  return {rows: listOrder(model, rows), groupMix: groupMix(model, rows), sourceMix: sourceMix(model, rows), statusMix: statusMix(model, rows)};
}

/** Profile of one district: its numbers, its mixes and its listings. */
export function buildDistrictProfile(model, rows, districtIndex) {
  const district = model.districts[districtIndex];
  if (!district) return null;
  const province = model.provinces[district.p];
  const own = rows.filter(r => r.d === districtIndex);
  const siblings = model.districtsOf[district.p].map(i => ({index: i, total: 0}));
  const at = new Map(siblings.map(s => [s.index, s]));
  for (const r of rows) if (r.inTotals && at.has(r.d)) at.get(r.d).total++;
  const ranked = [...siblings].sort((a, b) => b.total - a.total || a.index - b.index);
  const mine = at.get(districtIndex).total;
  return {district, province, numbers: tally(own), rank: mine ? ranked.findIndex(s => s.index === districtIndex) + 1 : null, siblings: siblings.length,
    groupMix: groupMix(model, own), sourceMix: sourceMix(model, own), statusMix: statusMix(model, own), rows: listOrder(model, own)};
}

/**
 * Everything the panel says about one listing, from the row and (when its province file is here) its detail:
 * {row, group, kind, status, source, licence, operation, point, pointLicence, province, district, subdistrict,
 *  districtLabel, sub, subBy, url, pointRef, pointReadOn, sameAs, nearby}
 * `subdistrict` is the text its source writes; `sub` the official code of the subdistrict the data places it in and
 * `subBy` how (js/subdistricts.js) — both '' until the detail is here.
 */
export function buildPlaceDetail(model, row, rows, detail = null) {
  if (!row) return null;
  const source = model.sources[row.s];
  const point = hasPoint(row) ? model.points[row.point] : null;
  const province = row.p >= 0 ? model.provinces[row.p] : null;
  const district = row.d >= 0 ? model.districts[row.d] : null;
  const sameAs = detail?.sameAs ? model.rowByKey.get(detail.sameAs) || null : null;
  // Other listings of the same district (or, without one, of the same province), for moving on from here.
  const nearbyAll = district ? rows.filter(r => r.d === row.d && r.key !== row.key) : province ? rows.filter(r => r.p === row.p && r.d < 0 && r.key !== row.key) : [];
  return {
    row, group: model.groups[row.g], kind: model.kinds[row.k], status: model.status[row.st], source, family: model.families[source.family],
    licence: model.licenceById.get(source.licence) || null, operation: model.operation[row.operation] || null,
    point, pointLicence: point ? model.licenceById.get(point.licence) || null : null,
    province, district, subdistrict: detail?.subdistrict || '', districtLabel: detail?.districtLabel || '',
    sub: detail?.sub || '', subBy: detail?.subBy || '',
    url: detail?.url || source.url || '', pointRef: detail?.pointRef || '', pointReadOn: detail?.pointReadOn || '',
    sameAs, detailLoaded: Boolean(detail), nearby: listOrder(model, nearbyAll).slice(0, 10), nearbyCount: nearbyAll.length,
    nearbyScope: district ? 'district' : 'province',
  };
}
