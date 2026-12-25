/**
 * Temple · page language (citymeter-shell, js/shell/i18n.js). js/app.js imports this module first, so an English
 * page is translated before anything renders. Thai is the source text; the fixed words are in js/lang-en.js, and the
 * words the data carries in both languages (groups, kinds of listing, statuses, sources, licences) are registered
 * from the data itself. Names are never translated here: a province or a district reads the English its own source
 * carries (data/areas.json nameEn); a listing's name, a subdistrict and a district label a source wrote stay as their
 * sources write them.
 */
import {LANG, registerDictionary, registerNames, keepThai, startTranslation} from './shell/i18n.js';
import DEMO_EN from './lang-en.js';
import {placedWords, SUB_BY} from './subdistricts.js';

export {LANG};

/**
 * The words that say how a listing stands in its subdistrict (js/subdistricts.js placedWords), in both languages and
 * with the nouns of Bangkok and of the other provinces: [Thai, English] pairs for the dictionary.
 */
export function placedPairs() {
  const pairs = [];
  for (const [noun, districtWord] of [['ตำบล', 'อำเภอ'], ['แขวง', 'เขต']]) for (const by of SUB_BY) pairs.push(placedWords(by, {noun, districtWord}));
  return pairs;
}

if (LANG === 'en') {
  registerDictionary(DEMO_EN);
  registerDictionary({exact: Object.fromEntries(placedPairs())});
  startTranslation();
  // The English is a draft until reviewed: the help dialog says so.
  const note = () => {
    const intro = document.querySelector('.usage-dialog .help-intro');
    if (!intro || document.getElementById('draft-english-note')) return;
    const p = document.createElement('p');
    p.id = 'draft-english-note';
    p.className = 'help-intro';
    p.textContent = 'English is a draft translation from the Thai. A listing’s name, a subdistrict and a district label stay as their sources write them. The product statement and the data method are in Thai.';
    intro.after(p);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', note, {once: true}); else note();
}

/** The pairs of words the data carries in Thai and in English: every label with `th` and `en` (and the short forms). */
export function dataWords(model) {
  const pairs = [];
  const add = (th, en) => { if (th && en) pairs.push([th, en]); };
  for (const list of [model.groups, model.kinds, model.status, model.sources, model.licences, model.operation, model.points.filter(Boolean)]) {
    // `thBangkok`: the words of a point found by a name, with Bangkok's nouns (แขวง, เขต) — the same English.
    for (const x of list) { add(x.th, x.en); add(x.thBangkok, x.en); add(x.shortTh, x.shortEn); add(x.asOfTh, x.asOfEn); }
  }
  return pairs;
}

/** The names of the areas: every province, and every district alone and with its noun (อำเภอ, เขต). A district the
 * family index gives no English name is returned in `thai` and stays Thai. */
export function areaNames(model) {
  const english = [], thai = [];
  for (const p of model.provinces) (p.nameEn ? english : thai).push(p.nameEn ? [p.name, p.nameEn] : p.name);
  for (const d of model.districts) {
    const noun = model.provinces[d.p].code === '10' ? 'เขต' : 'อำเภอ';
    if (d.nameEn) english.push([d.name, d.nameEn], [`${noun}${d.name}`, `${d.nameEn} District`]);
    else thai.push(d.name, `${noun}${d.name}`);
  }
  return {english, thai};
}

/**
 * Register what the data carries (English page only): the words with an English of their own, the names of the
 * areas, and the names that stay Thai.
 */
export function registerDataNames(model) {
  if (LANG !== 'en' || !model) return;
  registerDictionary({exact: Object.fromEntries(dataWords(model))});
  const {english, thai} = areaNames(model);
  registerNames(english);
  keepThai(thai);
}

/** A listing's name stays as its source writes it: it counts as done on the English page. */
export function keepPlaceNames(model) {
  if (LANG !== 'en' || !model) return;
  keepThai(model.rows.map(r => r.name));
}

/** The subdistricts and the district labels of a province file stay as their sources write them. */
export function keepStatedNames(file) {
  if (LANG !== 'en' || !file?.detail) return;
  const names = [];
  for (const d of file.detail.values()) { if (d.subdistrict) names.push(d.subdistrict); if (d.districtLabel) names.push(d.districtLabel); }
  keepThai(names);
}
