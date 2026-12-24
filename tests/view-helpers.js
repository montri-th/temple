// The contexts the app hands to js/panel.js, rebuilt for tests from the same pure functions (js/app.js renderPanel).
import {tally} from '../js/model.js';
import {levelOf, levelNouns, buildAha, summarizeChildren, rankChildren, unplacedRows, areaRows, CHILD_LEVEL} from '../js/hierarchy.js';
import {groupMix, statusMix, sourceMix} from '../js/profile-model.js';

/** The overview of an area (country or province) over `rows` (already filtered). */
export function overviewCtx(model, rows, sel, extra = {}) {
  const scope = areaRows(rows, sel), nouns = levelNouns(model, sel), level = levelOf(sel);
  const ranking = rankChildren(summarizeChildren(model, rows, sel));
  return {model, readOn: model.meta.readOn, idPrefix: model.meta.idPrefix, filtered: false,
    aha: buildAha(model, rows, sel), focusMode: 'auto', focusNames: [], focusNumbers: tally(scope), numbers: tally(scope),
    areaName: nouns.areaName, level, ranking, nouns: {...nouns, childPictogram: CHILD_LEVEL[level] || 'area'},
    groupMix: groupMix(model, scope), statusMix: statusMix(model, scope), sourceMix: sourceMix(model, scope),
    unplaced: tally(unplacedRows(rows, sel)), trend: null, ...extra};
}

/** The text a reader sees in a piece of HTML: its text nodes and the attributes a screen reader or a pointer shows.
 * Elements marked translate="no" or data-i18n-skip, scripts and styles are left out, as the page's translator does. */
export function visibleTexts(html) {
  let s = String(html).replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, ' ');
  for (let i = 0; i < 4; i++) s = s.replace(/<([a-z0-9]+)\b[^>]*\b(?:translate="no"|data-i18n-skip)[^>]*>(?:(?!<\1\b)[\s\S])*?<\/\1>/gi, ' ');
  const decode = t => t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const out = [];
  for (const m of s.matchAll(/\b(?:aria-label|title|placeholder|alt)="([^"]*)"/g)) out.push(decode(m[1]));
  for (const t of s.split(/<[^>]*>/)) out.push(decode(t));
  return out.map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
