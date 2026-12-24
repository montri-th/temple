/**
 * Temple · the area's context over time (docs/new-demo/STARTER.md §7 of the demo hub): the population files
 * CityMETER · Administrative Area publishes on the same Pages site, read with the shared trend module
 * (citymeter-shell, js/shell/trend.js) the way every demo reads a series. Context for the area, never a figure about
 * a place of worship, its adherents or the people who attend it: the files count people in the civil register. No
 * file is read from production.
 *
 * One pack per province (`<CODE>.json`, citymeter-trend-pack/1) holding the country, the province and its districts
 * (`TH.json` holds the country alone); of its five measures this view reads `population`, people in the register by
 * month. Shown on the country, a province and a district, each against the area above it, under a heading that names
 * it the area's context. The panel's foot line names the file's source (`trendSource`).
 */
import {summaryText, chartHtml, badgeHtml, tableHtml, chipsHtml, chipsOf, direction, dateLabel, isMeasured, trendFromPack, TREND_SCHEMA} from './shell/trend.js';

/**
 * Where Administrative Area publishes the population files, relative to this page as every data fetch is: the demos
 * stand side by side on the CityMETER Pages site and on GitHub Pages.
 */
export const CONTEXT_BASE = '../administrativearea/data/trend/population-pack/';
/** The series this view reads, with the words of the section and of the foot line. */
export const MEASURE = Object.freeze({id: 'population', th: 'คนในทะเบียนราษฎร', en: 'People in the civil register',
  sourceTh: 'ทะเบียนราษฎร (CityMETER production)', sourceEn: 'civil register (CityMETER production)'});

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

/**
 * The trend address of a selection (`sel` = {province, district} indexes, -1 when not chosen): TH, the province
 * code, or a district `KKN/D/4001`.
 */
export function trendAt(model, sel = {}) {
  if (sel.district >= 0) {
    const d = model.districts[sel.district];
    return d ? `${model.provinces[d.p].abbr}/D/${d.code}` : '';
  }
  if (sel.province >= 0) return model.provinces[sel.province]?.abbr || '';
  return 'TH';
}

/** The province file a place reads from (the country reads TH). */
export const provinceOf = at => (!at || at === 'TH' ? 'TH' : String(at).split('/')[0]);
/** The URL of the file for a place. */
export const contextFile = at => `${CONTEXT_BASE}${provinceOf(at)}.json`;
/** The pack of a place holds five population measures; this view takes its measure out of it. */
export const contextDoc = json => trendFromPack(json, MEASURE.id);

/** A file is usable when it is the contract and names the measure this view expects. */
export const validTrend = (doc, id = MEASURE.id) => doc?.schema === TREND_SCHEMA && doc.measure?.id === id && Boolean(doc.areas) && typeof doc.areas === 'object';

/** Ten years where the area's latest definition holds ten, else every month. */
export function defaultChip(doc, at) {
  return chipsOf(doc, at).includes('10y') ? '10y' : 'all';
}
const chipFor = (doc, at, chip) => (chip && chipsOf(doc, at).includes(chip) ? chip : defaultChip(doc, at));

/**
 * The reading of one place: the line with the module's pieces. Empty when the file holds no measured month for the
 * place (the section is then left out, never drawn empty).
 */
export function trendBlocks(doc, at, {chip = '', t = '', nameOf = a => a, lang = 'th'} = {}) {
  if (!at || !validTrend(doc) || !(doc.areas[at] || []).some(p => isMeasured(p[2]))) return '';
  const e = lang === 'en';
  const c = chipFor(doc, at, chip);
  const question = e ? doc.display?.questionEn : doc.display?.question;
  return `<div class="trend" data-schema="${TREND_SCHEMA}" data-measure="${esc(doc.measure.id)}" data-scale="${esc(doc.display?.scale || 'landometer-series-10-v8')}">`
    + (question ? `<p class="trend-question">${esc(question)}</p>` : '')
    + `<p class="trend-summary">${esc(summaryText(doc, at, {chip: c, lang, nameOf}))}</p>`
    + chartHtml(doc, at, {chip: c, lang, nameOf, t})
    + badgeHtml(direction(doc, at, {chip: c}), {lang})
    + `<details class="trend-table-fold"><summary>${e ? 'Show as a table' : 'ดูเป็นตาราง'}</summary>${tableHtml(doc, at, {chip: c, lang, nameOf})}</details>`
    + chipsHtml(doc, at, {chip: c, lang})
    + '</div>';
}

/** The file's source as one part of the panel's foot line, in the page's language (with the date it was read). */
export function trendSource(doc, lang = 'th') {
  const read = dateLabel(doc.source.retrievedAt, lang);
  return lang === 'en'
    ? `${MEASURE.en}: ${MEASURE.sourceEn} via CityMETER Administrative Area, read ${read}`
    : `${MEASURE.th}: ${MEASURE.sourceTh} ผ่าน CityMETER Administrative Area อ่าน ${read}`;
}
