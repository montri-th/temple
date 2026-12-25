/**
 * Subdistricts (ตำบล; แขวง in Bangkok) of an open district — who stands where, and the figures the map and the panel
 * read. Pure: no DOM, no map.
 *
 * The outlines and the official names are CityMETER · Administrative Area's, read by the shared module
 * (js/shell/subareas.js). Where a listing stands is in the data (data/p/<code>.json, built by scripts/build-data.py):
 *   sub    the official code of its subdistrict, '' when it stands in none
 *   subBy  how — `point`: its drawn point stands there · `name`: it has no point and the register's subdistrict text
 *          is exactly an official name of its own district · `conflict`: its point stands in another district than
 *          the register states · `outside`: its point stands in no outline · `label`: it has a point and writes a
 *          district the page cannot read · '': no point and no such name
 * The page hands that code to the family's own rule (assignSubareas checks it against the listing's district and the
 * outlines) and never works a place out by itself, so the figures on the page are the build's. A listing the data
 * cannot place stays counted in its district under “ไม่ระบุตำบล/แขวง”, with its reason.
 *
 * A subdistrict's figure is its area total, the same rule as a district's and a province's: a listing the register
 * flags as possibly the same place as another is shown in the lists and never added. The colours are the page's
 * count scale over the subdistricts of the district (js/scales.js, rank-41).
 */
import {assignSubareas} from './shell/subareas.js';
import {buildScale, classify} from './scales.js';
import {tally} from './model.js';

/** The words `subBy` may carry. */
export const SUB_BY = Object.freeze(['point', 'name', 'conflict', 'outside', 'label', '']);

/** The subdistrict code the data carries for a listing ('' while its province file is not here, or when it has none). */
export const subCodeOf = (row, detailOf) => detailOf(row)?.sub || '';

/**
 * The subdistricts of one district with the listings that stand in each.
 *   rows       the filtered listings of the district (every one of them, added into the total or not)
 *   store      the outlines (js/shell/subareas.js createSubareaStore), with the province read
 *   detailOf   row → its detail ({sub, subBy, …}), null while the province file is not here
 * Returns null while the outlines or the details are not here, else:
 *   {province, district, areas, rowsOf(code), n(code), listings(code), total, numbers, lostRows, lost,
 *    unplaced: {noPoint, outside, conflict}, classes, colorOf(code), stateOf(code), rank(code), held}
 * `n` and `total` are area totals; `lost` the listings of the total that stand in no subdistrict; `unplaced` the same
 * by reason, for the list; `lostRows` every listing of the district that stands in none.
 */
export function buildSubLevel(rows, store, {provinceAbbr = '', districtCode = '', detailOf = () => null} = {}) {
  const areas = store?.unitsOf?.(districtCode) || [];
  if (!areas.length || rows.some(r => !detailOf(r))) return null;
  const placed = assignSubareas(rows, store, {provinceOf: () => provinceAbbr, districtOf: () => districtCode, codeOf: r => subCodeOf(r, detailOf), pointOf: () => null});
  const byCode = placed.byCode, lostRows = [...placed.noPoint, ...placed.outside, ...placed.conflict, ...placed.unread];
  const added = list => list.reduce((n, r) => n + (r.inTotals ? 1 : 0), 0);
  const counts = new Map(areas.map(a => [a.code, added(byCode.get(a.code) || [])]));
  const reason = r => { const by = detailOf(r)?.subBy || ''; return by === 'conflict' || by === 'outside' ? by : 'noPoint'; };
  const unplaced = {noPoint: 0, outside: 0, conflict: 0};
  for (const r of lostRows) if (r.inTotals) unplaced[reason(r)]++;
  const classes = buildScale(areas.map(a => counts.get(a.code)), {metric: 'count'});
  const cls = code => classify(counts.get(code) || 0, classes);
  const ranked = [...areas].sort((a, b) => counts.get(b.code) - counts.get(a.code) || a.name.localeCompare(b.name, 'th'));
  const rank = new Map(ranked.map((a, i) => [a.code, i + 1]));
  const numbers = tally(rows);
  return {
    province: provinceAbbr, district: districtCode, areas,
    rowsOf: code => byCode.get(code) || [],
    n: code => counts.get(code) || 0,
    listings: code => (byCode.get(code) || []).length,
    total: numbers.total, numbers,
    lostRows, lost: unplaced.noPoint + unplaced.outside + unplaced.conflict, unplaced,
    classes, colorOf: code => cls(code).fill, stateOf: code => cls(code).state,
    rank: code => rank.get(code) || 0,
    held: areas.filter(a => counts.get(a.code) > 0).length,
  };
}

/**
 * The words that say how a listing came to stand in its subdistrict, or why it stands in none: [Thai, English].
 * `noun`: ตำบล or แขวง; `districtWord`: อำเภอ or เขต.
 */
export function placedWords(subBy, {noun = 'ตำบล', districtWord = 'อำเภอ'} = {}) {
  switch (subBy) {
    case 'point': return [`${noun}ตามจุดบนแผนที่ของรายการ`, 'Subdistrict by the listing’s point on the map'];
    case 'name': return [`${noun}ตามชื่อที่ทะเบียนวิจัยระบุ ซึ่งตรงกับชื่อทางการ`, 'Subdistrict by the name the research register states, an official name'];
    case 'conflict': return [`จุดบนแผนที่อยู่คนละ${districtWord}กับที่ทะเบียนวิจัยระบุ จึงนับไว้ที่${districtWord}`, 'The point stands in another district than the research register states: counted in its district'];
    case 'outside': return [`จุดบนแผนที่อยู่นอกขอบเขต${noun}ทุกแห่ง จึงนับไว้ที่${districtWord}`, 'The point stands outside every subdistrict outline: counted in its district'];
    case 'label': return [`ชื่อ${districtWord}ตามที่แหล่งเขียนไม่ตรงกับชื่อทางการ จุดบนแผนที่จึงไม่ถูกใช้จัด${districtWord}หรือ${noun}`, 'The district as its source writes it is no official name: the point is not used to place the listing'];
    default: return [`ไม่มีจุด และชื่อ${noun}ที่ทะเบียนวิจัยระบุไม่ตรงกับชื่อทางการ จึงนับไว้ที่${districtWord}`, 'No point, and the subdistrict the research register states is no official name: counted in its district'];
  }
}

/** The profile of one subdistrict for its panel: its listings (reading order is the caller's), numbers and rank. */
export function buildSubProfile(level, code) {
  const area = level?.areas.find(a => a.code === code);
  if (!area) return null;
  const rows = level.rowsOf(code);
  return {area, rows, numbers: tally(rows), n: level.n(code), total: level.total, rank: level.n(code) ? level.rank(code) : 0, of: level.areas.length};
}
