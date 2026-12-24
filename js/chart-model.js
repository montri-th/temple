/**
 * Chart models for the bottom tray — the children of the compared area (77 provinces, a province's districts; at
 * district level the district's siblings). Pure: no DOM.
 *
 *  ranking — per child: its area total and its share of the compared area's total, with the listings that wait;
 *  matrix  — children × groups of places of worship (area totals).
 * Totals use the same counting as the first finding (hierarchy.js): a listing the register flags as possibly the same
 * place as another is shown in the lists but not added here.
 */
import {summarizeChildren, rankChildren, areaRows, unplacedRows, CHILD_LEVEL, levelOf} from './hierarchy.js';
import {tally} from './model.js';

export function buildRankingModel(model, rows, compareSel) {
  const summary = summarizeChildren(model, rows, compareSel);
  const total = tally(areaRows(rows, compareSel)).total;
  const children = rankChildren(summary).map((c, i) => ({...c, rank: i + 1, share: total ? (c.count / total) * 100 : 0}));
  return {level: CHILD_LEVEL[levelOf(compareSel)], children, total, withListings: children.filter(c => c.count > 0).length,
    unplaced: tally(unplacedRows(rows, compareSel))};
}

/** children × groups matrix of area totals: the groups that hold a listing in the compared area, in the page's order. */
export function buildMatrixModel(model, rows, compareSel, {areaLimit = 12} = {}) {
  const level = CHILD_LEVEL[levelOf(compareSel)];
  const scoped = areaRows(rows, compareSel).filter(r => r.inTotals);
  const ranked = rankChildren(summarizeChildren(model, rows, compareSel)).filter(c => c.count > 0);
  const areas = ranked.slice(0, areaLimit);
  const ids = new Set(areas.map(a => a.index));
  const cols = model.groups.map(g => ({id: g.id, index: g.index, name: g.th, short: g.shortTh, count: scoped.filter(r => r.g === g.index).length})).filter(c => c.count > 0);
  const childOf = r => (level === 'province' ? r.p : r.d);
  const cell = new Map();
  for (const r of scoped) {
    const ci = childOf(r);
    if (!ids.has(ci)) continue;
    const k = `${ci}|${r.group}`;
    cell.set(k, (cell.get(k) || 0) + 1);
  }
  const cells = areas.flatMap(a => cols.map(c => ({areaIndex: a.index, areaName: a.name, columnId: c.id, columnName: c.name, count: cell.get(`${a.index}|${c.id}`) || 0})));
  return {level, areas, cols, cells, totalAreas: ranked.length, unplaced: tally(unplacedRows(rows, compareSel))};
}
