/**
 * Reading panel views as HTML strings. Pure: no DOM access, no map.
 *
 * Every actionable element carries data-action (and data-id / data-value) and the app binds one delegated click
 * handler. Actions:
 *   select-area (data-level, data-index) · select-subarea (data-id: a subdistrict code) · select-district (data-id: a
 *   district code) · select-place · filter (data-field, data-value) · back · explore-top · clear-focus · open-charts ·
 *   open-table · clear-filter
 *
 * Copy is Thai, short and plain; the English page is translated from it (js/lang-en.js), so a number, a name and a
 * phrase each stand in their own element and a phrase never changes with the data. Units: รายการ = one listing in
 * the research register (never a verified place, never a place confirmed as open); ผ่านเกณฑ์นับ = passes the
 * register's count rule; รอตรวจ = waits for a check, with its reason. A listing that may repeat another is shown and
 * labelled, and is left out of an area total. Missing is never zero.
 * Tiles and section headings carry pictograms (js/navigation.js PICTOGRAM_CONTRACT); the text is the meaning.
 */
import {safeURL, withNoun, hasPoint, isUnverified, isNamedPoint, districtNoun, subdistrictNoun} from './model.js';

const NUMBER = new Intl.NumberFormat('th-TH', {maximumFractionDigits: 0});
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const num = n => (Number.isFinite(n) ? NUMBER.format(n) : '—');
/** A share in whole per cent; a share that is not zero and rounds to zero reads “<1%”, never “0%”. */
const pct = n => (n > 0 && n < 0.5 ? '<1%' : `${NUMBER.format(Math.round(n))}%`);
/** A number in its own element, a phrase in its own element: the pieces a sentence is made of. */
const N = (n, tag = 'strong') => `<${tag} class="data-number">${num(n)}</${tag}>`;
const T = text => `<span>${esc(text)}</span>`;

export function link(url, label, cls = 'source-link') {
  const u = safeURL(url);
  return u ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener">${esc(label)}</a>` : '';
}

export function thaiDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

/** Metric tile with a pictogram (decorative). */
export function metricTile(value, label, kind = '') {
  return `<div class="metric${kind ? ` metric-${kind}` : ' metric-plain'}"><i class="metric-symbol pictogram pic-${esc(kind || 'plain')}" aria-hidden="true"></i><strong class="data-number">${esc(num(value))}</strong><span>${esc(label)}</span></div>`;
}
/** Section heading with a pictogram. */
export const heading = (kind, text, id = '') => `<h3${id ? ` id="${esc(id)}"` : ''}><i class="pictogram pic-${esc(kind)}" aria-hidden="true"></i><span>${esc(text)}</span></h3>`;

const areaButton = (a, label = a.name) => `<button type="button" class="link-button" data-action="select-area" data-level="${esc(a.level)}" data-index="${a.index}">${esc(label)}</button>`;

/** The status of a listing as a pill: passes the count rule, or waits (with the short reason). `title` carries the full sentence. */
export function statusPill(status) {
  if (!status) return '';
  const counted = status.index === 0;
  return `<span class="status-pill tone-${counted ? 'listed' : 'pending'}" title="${esc(status.th)}">${counted ? T(status.shortTh) : `${T('รอตรวจ')} · ${T(status.shortTh)}`}</span>`;
}
/** A listing left out of an area total says so. */
const outPill = row => (row.inTotals ? '' : '<span class="status-pill tone-neutral" title="แสดงไว้ แต่ไม่นับรวมในยอดของพื้นที่ เพื่อไม่ให้นับแห่งเดียวกันสองครั้ง">ไม่นับรวมในยอดพื้นที่</span>');
/** A point nobody has checked says so wherever the listing is named: one the register records, or one found by a name on the map. */
const unverifiedPill = row => (isUnverified(row) ? `<span class="status-pill tone-neutral point-unverified" title="${isNamedPoint(row) ? 'จุดของสถานที่ชื่อเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง' : 'จุดที่ทะเบียนวิจัยบันทึกไว้และยังไม่ได้ตรวจ'}"><i class="point-mark is-unverified" aria-hidden="true"></i>ตำแหน่งยังไม่ยืนยัน</span>` : '');

/** One listing as a row of a list: its group colour, its name, its group and status in short. */
export function placeRow(model, r) {
  const status = model.status[r.st], group = model.groups[r.g];
  const marks = r.counted ? [group.shortTh, status.shortTh] : [group.shortTh, 'รอตรวจ', status.shortTh];
  if (!r.inTotals) marks.push('ไม่นับรวมในยอดพื้นที่');
  if (isUnverified(r)) marks.push('ตำแหน่งยังไม่ยืนยัน');
  return `<li><button type="button" class="place-row" data-action="select-place" data-id="${esc(r.key)}">
    <i class="category-swatch group-${esc(r.group)}${hasPoint(r) ? (r.selectedPoint ? '' : ' is-unverified') : ' is-unplaced'}" aria-hidden="true"></i>
    <span class="place-name"><strong>${esc(r.name)}</strong><small>${marks.map(m => `<span>${esc(m)}</span>`).join(' · ')}</small></span></button></li>`;
}

/** Bars of a mix (groups, statuses, sources); a row filters the page by its value. */
function mixBars(mix, {field, label, swatch = false, sub = null} = {}) {
  if (!mix.length) return '<p class="hint">ไม่มีรายการในตัวกรองนี้</p>';
  const max = Math.max(1, ...mix.map(m => m.count));
  return `<ul class="mix-list${sub ? ' has-sub' : ''}" aria-label="${esc(label)}">${mix.map(m => `
    <li><button type="button" class="mix-button" data-action="filter" data-field="${esc(field)}" data-value="${esc(m.id)}" aria-label="${esc(`${m.th} · ${num(m.count)} รายการ · กดเพื่อดูเฉพาะกลุ่มนี้`)}">
      <span class="mix-label">${swatch ? `<i class="category-swatch group-${esc(m.id)}" aria-hidden="true"></i>` : ''}<span class="mix-text"><span>${esc(m.short || m.th)}</span>${sub ? sub(m) : ''}</span></span>
      <span class="mix-track" aria-hidden="true"><span class="mix-fill${swatch ? ` group-${esc(m.id)}` : ' neutral-fill'}" style="width:${Math.max(2, Math.round((m.count / max) * 100))}%"></span></span>
      <span class="mix-value data-number" aria-hidden="true">${num(m.count)}<small>${pct(m.share * 100)}</small></span></button></li>`).join('')}</ul>`;
}

const sourceSub = m => `<small>${[m.asOf ? `<span>${esc(m.asOf)}</span>` : (m.dates > 1 ? '<span>วันที่ตามแต่ละรายการ</span>' : ''), m.licence ? `<span>${esc(m.licence.th)}</span>` : ''].filter(Boolean).join(' · ')}</small>`;

/**
 * The one provenance line of a view: dataset · source · date · boundary, then the source of the context file when shown.
 * `ctx.points`: {day} when the view reads points or grounds from OpenStreetMap (their data day); `ctx.boundary`: the
 * words of the subdistrict outlines when the view counts by subdistrict (js/shell/subareas.js boundaryText).
 */
function footLine(ctx) {
  const trendSource = ctx.trend?.html ? ` · <span class="foot-trend">${esc(ctx.trend.source)}</span>` : '';
  const points = ctx.points?.day ? ` · <span>จุดและบริเวณบนแผนที่: © ผู้ร่วมสร้าง OpenStreetMap (ODbL 1.0) ข้อมูล ณ</span> <span>${esc(thaiDate(ctx.points.day))}</span>` : '';
  const boundary = ctx.boundary ? ` · <span>ตำบลหรือแขวงตามจุดบนแผนที่ หรือตามชื่อที่ตรงกับชื่อทางการ</span> · <span data-i18n-skip>${esc(ctx.boundary)}</span>` : '';
  return `<p class="hint panel-foot"><span>CityMETER Temple</span> · <span>ทะเบียนวิจัยศาสนสถาน อ่านเมื่อ</span> <span>${esc(thaiDate(ctx.readOn))}</span> · <span>แหล่ง: ทะเบียนและทำเนียบของแต่ละแหล่ง วันที่ตามแต่ละแหล่ง</span> · <span>ขอบเขต: จังหวัดและอำเภอตามที่ทะเบียนวิจัยระบุ</span>${boundary}${points}${trendSource}</p>`;
}

/** The area's context over time (js/trend-view.js composes the reading); its heading says it is context, never a figure about the places. */
function trendSection(ctx) {
  return ctx.trend?.html ? `<section class="panel-section trend-section" id="ctx-trend" aria-labelledby="ctx-trend-title">
    <div class="section-heading">${heading('population', 'บริบทของพื้นที่', 'ctx-trend-title')}<span class="hint">คนในทะเบียนราษฎร ไม่ใช่จำนวนศาสนิกชน</span></div>${ctx.trend.html}</section>` : '';
}

/** What the page counts, in two numbers side by side: every listing shown, and the ones that pass the count rule. */
function headline(numbers, {eyebrow = '', filtered = false} = {}) {
  // A view whose head already names the area (a subdistrict) passes no eyebrow: the line then says only “by the filters”.
  const over = [eyebrow ? esc(eyebrow) : '', filtered ? '<span>ตามตัวกรอง</span>' : ''].filter(Boolean).join(' · ');
  return `${over ? `<p class="eyebrow">${over}</p>` : ''}
    <h2><span class="aha-number data-number">${num(numbers.listings)}</span><span class="aha-headline">รายการในทะเบียนวิจัย</span></h2>
    <p class="aha-compare"><span class="pair">${N(numbers.counted)} ${T('ผ่านเกณฑ์นับของทะเบียนวิจัย')}</span><span class="pair is-short">${N(numbers.waiting)} ${T('รอตรวจ')}</span></p>
    <p class="aha-copy">${T('รายการคือสิ่งที่ทะเบียนหรือทำเนียบของแหล่งระบุ ยังไม่ใช่สถานที่ที่ตรวจหน้างาน และยังไม่ยืนยันว่าเปิดทำการวันนี้')}</p>`;
}

/* ---------- Overview (country · province) ---------- */

/**
 * ctx = {aha, focusMode ('auto'|'explicit'|'none'), focusNames, focusNumbers, numbers (model.js tally of the area),
 *        areaName, filtered, ranking [{area,index,level,name,count,listings,counted,waiting,fill,quiet}], nouns,
 *        groupMix, statusMix, sourceMix, unplaced (tally of the listings no child holds), level, readOn, trend}
 */
export function renderOverview(ctx) {
  const {aha, focusMode = 'auto', numbers, ranking = [], nouns} = ctx;
  let ahaHTML;
  if (!numbers.listings) {
    ahaHTML = `<section class="aha" aria-label="สิ่งที่หน้านี้นับ"><p class="eyebrow">${esc(ctx.areaName)}</p><h2><span class="aha-headline">ไม่พบรายการตามตัวกรองนี้</span></h2>
      <div class="aha-actions"><button type="button" data-action="clear-filter" data-id="all" class="btn">ล้างตัวกรอง</button></div></section>`;
  } else {
    let finding = '', actions = '';
    if (aha && aha.top.length) {
      const k = aha.top.length;
      const childThis = `${aha.nouns.child}นี้`;
      const names = aha.top.map(t => areaButton(t.area, t.name)).join(' · ');
      const toggle = focusMode === 'none'
        ? `<button type="button" data-action="explore-top" class="btn primary">${T('โฟกัส')} ${N(k, 'span')} ${T(aha.nouns.child)}</button>`
        : `<button type="button" data-action="clear-focus" class="btn">${esc(withNoun('ดูทุก', aha.nouns.child))}</button>`;
      actions = `<div class="aha-actions">${toggle}<button type="button" data-action="open-charts" class="btn quiet">${esc(withNoun('เปรียบเทียบ', aha.nouns.child))}</button></div>`;
      finding = focusMode === 'explicit'
        ? `<div class="aha-secondary"><p class="eyebrow">${T('กำลังสำรวจ')} ${N(ctx.focusNames.length, 'span')} ${T(aha.nouns.child)}</p>
            <p class="aha-names">${ctx.focusNames.map(a => areaButton(a.area, a.name)).join(' · ')}</p>
            <p class="aha-copy">${N(ctx.focusNumbers.listings)} ${T('รายการ')} · ${N(ctx.focusNumbers.counted)} ${T('ผ่านเกณฑ์นับ')}</p></div>`
        : `<div class="aha-secondary"><p class="eyebrow">ข้อค้นพบแรก</p>
            <p class="aha-finding"><strong class="data-number">${pct(aha.share)}</strong> ${T(`ของยอดรายการอยู่ใน${k > 1 ? ` ${num(k)} ` : ''}${childThis}`)}</p>
            <p class="aha-names">${names}</p>
            <p class="aha-copy">${N(aha.topCount)} ${T('จาก')} ${N(aha.total)} ${T('รายการ')}</p></div>`;
    }
    ahaHTML = `<section class="aha${focusMode === 'auto' ? ' is-auto' : focusMode === 'explicit' ? ' is-focused' : ''}" aria-label="สิ่งที่หน้านี้นับ">
      ${headline(numbers, {eyebrow: ctx.areaName, filtered: ctx.filtered})}${finding}${actions}</section>`;
  }
  const metrics = `<section class="metrics" aria-label="ตัวเลขของพื้นที่">
    ${metricTile(numbers.total, 'ยอดของพื้นที่', 'area')}
    ${metricTile(numbers.notAdded, 'อาจซ้ำ ไม่นับรวมในยอด')}
    ${metricTile(numbers.placed, 'มีจุดบนแผนที่', 'venue')}
    ${metricTile(numbers.unverified, 'ตำแหน่งยังไม่ยืนยัน')}
  </section>
  <p class="hint metrics-note">${T('ยอดของพื้นที่ใช้ทุกรายการ ยกเว้นรายการที่อาจเป็นแห่งเดียวกับรายการอื่น เพื่อไม่ให้นับแห่งเดียวกันสองครั้ง')}</p>${pointsNote(numbers)}`;
  // Only the children that hold a listing in view: a filter can leave most of them empty, and an empty one is no rank.
  const listed = ranking.filter(a => a.listings > 0);
  const top = listed.slice(0, 10);
  const max = Math.max(1, ...top.map(a => a.count));
  const unplacedText = ctx.level === 'country' ? 'รายการยังไม่ระบุจังหวัด' : `รายการที่ทะเบียนวิจัยไม่ระบุ${nouns.child}ที่จับคู่ได้`;
  const unplaced = ctx.unplaced?.listings ? `<p class="rank-rest"><button type="button" class="link-button" data-action="filter" data-field="place" data-value="${ctx.level === 'country' ? 'no-province' : 'no-district'}">${N(ctx.unplaced.listings, 'span')} ${T(unplacedText)}</button> · ${T('อยู่ในรายการและตาราง ไม่อยู่บนแผนที่ของพื้นที่ย่อย')}</p>` : '';
  const rankList = top.length ? `<section class="panel-section" aria-labelledby="rank-title">
    <div class="section-heading">${heading(nouns.childPictogram || 'area', `${nouns.child}ที่มีรายการมากที่สุด`, 'rank-title')}<span class="hint">${N(listed.length, 'span')} ${T(nouns.child)}</span></div>
    <ol class="rank-list">${top.map((a, i) => `<li><button type="button" class="rank-row${a.quiet ? ' is-quiet' : ''}" data-action="select-area" data-level="${esc(a.level)}" data-index="${a.index}"
        aria-label="${esc(`อันดับ ${i + 1} · ${a.name} · ${num(a.count)} รายการ`)}">
        <span class="rank-index data-number" aria-hidden="true">${i + 1}</span>
        <span class="rank-name"><span>${esc(a.name)}</span>${a.waiting ? `<small>${T('รอตรวจ')} ${N(a.waiting, 'span')}</small>` : ''}</span>
        <span class="rank-track" aria-hidden="true"><span class="rank-fill" style="width:${Math.max(3, Math.round((a.count / max) * 100))}%;background:${esc(a.fill || 'var(--scale-count-3)')}"></span></span>
        <span class="rank-value data-number" aria-hidden="true">${num(a.count)}</span></button></li>`).join('')}</ol>
    ${listed.length > top.length ? `<button type="button" class="btn quiet more" data-action="open-charts">${T('ดูทั้ง')} ${N(listed.length, 'span')} ${T(`${nouns.child}ในกราฟ`)}</button>` : ''}
    ${unplaced}
  </section>` : (unplaced ? `<section class="panel-section">${unplaced}</section>` : '');
  return `${ahaHTML}${metrics}${rankList}${mixSections(ctx)}${trendSection(ctx)}${footLine(ctx)}`;
}

/**
 * What the points of the listings in view are, in one line under the tiles: how many are found by a name on the map
 * (never a checked position), and how many listings carry the outline of their grounds. A row filters the page.
 */
function pointsNote(numbers) {
  if (!numbers.named && !numbers.grounds) return '';
  const named = numbers.named ? `<button type="button" class="link-button" data-action="filter" data-field="point" data-value="named">${N(numbers.named, 'span')} ${T('จุดพบจากชื่อเดียวกันบนแผนที่ OpenStreetMap ยังไม่ได้ตรวจตำแหน่ง')}</button>` : '';
  const grounds = numbers.grounds ? `<button type="button" class="link-button" data-action="filter" data-field="point" data-value="grounds">${N(numbers.grounds, 'span')} ${T('รายการมีขอบเขตบริเวณตามแผนที่')}</button>` : '';
  return `<p class="hint metrics-note points-note">${[named, grounds].filter(Boolean).join(' · ')}</p>`;
}

/** Groups, statuses and sources of the listings in view; a row filters the page. */
function mixSections(ctx) {
  const groups = `<section class="panel-section"><div class="section-heading">${heading('type', 'กลุ่มศาสนสถาน')}<span class="hint">ตามที่ทะเบียนระบุ</span></div>${mixBars(ctx.groupMix, {field: 'group', label: 'กลุ่มศาสนสถาน', swatch: true})}</section>`;
  const status = `<section class="panel-section"><div class="section-heading">${heading('area', 'สถานะตามทะเบียนวิจัย')}<span class="hint">ผ่านเกณฑ์นับ หรือรอตรวจ</span></div>${mixBars(ctx.statusMix, {field: 'status', label: 'สถานะตามทะเบียนวิจัย'})}</section>`;
  const sources = ctx.sourceMix.length ? `<section class="panel-section"><div class="section-heading">${heading('district', 'ทะเบียนและแหล่ง')}<span class="hint">${N(ctx.sourceMix.length, 'span')} ${T('แหล่ง')}</span></div>${mixBars(ctx.sourceMix, {field: 'source', label: 'ทะเบียนและแหล่ง', sub: sourceSub})}</section>` : '';
  return `${groups}${status}${sources}`;
}

/* ---------- District (the leaf level) ---------- */

export function renderDistrict(p, ctx = {}) {
  if (!p) return '';
  const shown = p.rows.slice(0, 40);
  const list = p.rows.length ? `<section class="panel-section"><div class="section-heading">${heading('venue', 'รายการในพื้นที่นี้')}<span class="hint">${N(p.rows.length, 'span')} ${T('รายการ')}</span></div>
    <ul class="outlet-list">${shown.map(r => placeRow(ctx.model, r)).join('')}</ul>
    ${p.rows.length > shown.length ? `<button type="button" class="btn quiet more" data-action="open-table">${T('ดูทั้ง')} ${N(p.rows.length, 'span')} ${T('รายการในตาราง')}</button>` : ''}</section>`
    : '<section class="panel-section"><p class="hint">ไม่พบรายการตามตัวกรองนี้</p></section>';
  return `<section class="detail-head">
      <button type="button" class="btn quiet back" data-action="back">กลับ</button>
      <section class="aha" aria-label="สิ่งที่หน้านี้นับ">${headline(p.numbers, {eyebrow: ctx.districtLabel || p.district.name, filtered: ctx.filtered})}
        <p class="aha-copy">${areaButton(p.province)}${p.rank ? ` · ${T('อันดับ')} ${N(p.rank, 'span')} ${T('จาก')} ${N(p.siblings, 'span')} ${T(ctx.siblingNoun || 'อำเภอ')}` : ''}</p></section>
      <div class="metrics compact">${metricTile(p.numbers.total, 'ยอดของพื้นที่', 'area')}${metricTile(p.numbers.notAdded, 'อาจซ้ำ ไม่นับ')}${metricTile(p.numbers.placed, 'มีจุด', 'venue')}${metricTile(p.numbers.unverified, 'จุดยังไม่ยืนยัน')}</div>
      <div class="detail-actions"><button type="button" class="btn" data-action="open-table">ดูรายการในตาราง</button><button type="button" class="btn quiet" data-action="open-charts">${esc(`เปรียบเทียบใน${p.province.name}`)}</button></div>
    </section>
    ${subareaSection(ctx.subareas, subdistrictNoun(p.province))}${list}${mixSections({groupMix: p.groupMix, statusMix: p.statusMix, sourceMix: p.sourceMix})}${trendSection(ctx)}${footLine(ctx)}`;
}

/**
 * The subdistricts of the open district: the ranked list the shared module writes (js/shell/subareas.js
 * subareaListHtml, in the page's language, so the translator leaves it alone), and the rule in one line.
 * `subareas`: {html} once the outlines and the details are read · {state: 'loading' | 'failed'} before · null: not shown.
 */
function subareaSection(subareas, noun) {
  if (!subareas) return '';
  if (!subareas.html) {
    return `<section class="panel-section"><p class="hint">${esc(subareas.state === 'failed' ? `โหลดขอบเขต${noun}ไม่สำเร็จ รายการยังนับอยู่ที่ระดับนี้` : `กำลังโหลดขอบเขต${noun}…`)}</p></section>`;
  }
  return `<section class="panel-section subarea-section"><div data-i18n-skip>${subareas.html}</div>
    <p class="hint">${esc(`รายการอยู่ใน${noun}ตามจุดบนแผนที่ ถ้าไม่มีจุด ใช้ชื่อ${noun}ที่ทะเบียนวิจัยระบุเมื่อตรงกับชื่อทางการเท่านั้น`)}</p></section>`;
}

/* ---------- Subdistrict (the leaf level, 0.2.0) ---------- */

/**
 * One subdistrict. p = js/subdistricts.js buildSubProfile (+ rows in reading order, the mixes); ctx.head: the head
 * block the shared module writes (its name, its size, its rows with their share and density), in the page's language.
 */
export function renderSubdistrict(p, ctx = {}) {
  if (!p) return '';
  const shown = p.rows.slice(0, 40);
  const list = p.rows.length ? `<section class="panel-section"><div class="section-heading">${heading('venue', 'รายการในพื้นที่นี้')}<span class="hint">${N(p.rows.length, 'span')} ${T('รายการ')}</span></div>
    <ul class="outlet-list">${shown.map(r => placeRow(ctx.model, r)).join('')}</ul>
    ${p.rows.length > shown.length ? `<button type="button" class="btn quiet more" data-action="open-table">${T('ดูทั้ง')} ${N(p.rows.length, 'span')} ${T('รายการในตาราง')}</button>` : ''}</section>`
    : '<section class="panel-section"><p class="hint">ไม่พบรายการตามตัวกรองนี้</p></section>';
  return `<section class="detail-head">
      <button type="button" class="btn quiet back" data-action="back">กลับ</button>
      <div data-i18n-skip>${ctx.head || ''}</div>
      <section class="aha" aria-label="สิ่งที่หน้านี้นับ">${headline(p.numbers, {filtered: ctx.filtered})}</section>
      <div class="metrics compact">${metricTile(p.numbers.total, 'ยอดของพื้นที่', 'area')}${metricTile(p.numbers.notAdded, 'อาจซ้ำ ไม่นับ')}${metricTile(p.numbers.placed, 'มีจุด', 'venue')}${metricTile(p.numbers.unverified, 'จุดยังไม่ยืนยัน')}</div>
      <div class="detail-actions"><button type="button" class="btn" data-action="open-table">ดูรายการในตาราง</button></div>
    </section>
    ${list}${mixSections({groupMix: p.groupMix, statusMix: p.statusMix, sourceMix: p.sourceMix})}${footLine(ctx)}`;
}

/* ---------- One listing ---------- */

/**
 * The grounds of a listing as one fact. `grounds`: null — the listing has none in the data · {state: 'loading' |
 * 'failed'} · {state: 'ready', rai, sqm, url}: the size of the shape OpenStreetMap maps, in ไร่ and square metres,
 * already in the page's language (js/grounds.js sizeWords). The words say what the size is not: the area of a title deed.
 */
export function groundsFact(grounds) {
  if (!grounds) return '<span>ข้อมูลของรายการนี้ยังไม่มีขอบเขตบริเวณ</span>';
  if (grounds.state === 'failed') return '<span>โหลดขอบเขตบริเวณไม่สำเร็จ</span>';
  if (grounds.state !== 'ready') return '<span>กำลังโหลดขอบเขตบริเวณ…</span>';
  return `<span class="pair" data-i18n-skip><span class="data-number">${esc(grounds.rai)}</span> <span class="data-number">(${esc(grounds.sqm)})</span></span><br><span class="hint">บริเวณตามแผนที่ OpenStreetMap ไม่ใช่เนื้อที่ตามเอกสารสิทธิ์</span><br><span class="hint">${[
    '<span>ขอบเขตจับคู่กับรายการจากชื่อและพื้นที่ ยังไม่ได้ตรวจทีละแห่ง</span>', '<span>© ผู้ร่วมสร้าง OpenStreetMap · ODbL 1.0</span>', link(grounds.url, 'ดูขอบเขตใน OpenStreetMap')].filter(Boolean).join(' · ')}</span>`;
}

/**
 * Where a listing stands below its district, for the area fact: the official subdistrict as a button when the data
 * places the listing in one, with how; else the subdistrict as its source writes it, with why it is counted in its
 * district. `sub`: {code, label, words, stated} from the app (the official name comes from the outlines), or null.
 */
function subdistrictParts(d, sub) {
  const stated = d.subdistrict ? `<span class="as-stated" title="ตำบลหรือแขวงตามที่แหล่งเขียน">${esc(d.subdistrict)}</span>` : '';
  if (sub?.code) {
    const differs = d.subdistrict && d.subdistrict !== sub.name ? `<br><span class="hint"><span>ทะเบียนวิจัยเขียนว่า</span> ${stated}</span>` : '';
    return {crumb: `<button type="button" class="link-button" data-action="select-subarea" data-id="${esc(sub.code)}">${esc(sub.label)}</button>`,
      note: `<br><span class="hint">${esc(sub.words)}</span>${differs}`};
  }
  return {crumb: stated, note: sub?.words ? `<br><span class="hint">${esc(sub.words)}</span>` : ''};
}

export function renderPlace(d, ctx = {}) {
  if (!d) return '';
  const r = d.row;
  const area = [];
  // Bangkok has เขต where the other provinces have อำเภอ: the words of the listing follow its province.
  const noun = districtNoun(d.province), bangkok = d.province?.code === '10';
  const sub = subdistrictParts(d, ctx.sub);
  if (sub.crumb) area.push(sub.crumb);
  if (d.district) area.push(areaButton(d.district, ctx.districtLabel || d.district.name));
  else if (d.districtLabel) area.push(`<span class="as-stated" title="${noun}ตามที่แหล่งเขียน ซึ่งไม่ตรงกับชื่อ${noun}ทางการของจังหวัดนี้">${esc(d.districtLabel)}</span>`);
  if (d.province) area.push(areaButton(d.province));
  const areaFact = d.province ? area.join(' · ') : '<span class="status-pill tone-neutral">ยังไม่ระบุจังหวัด</span>';
  const areaNote = d.district && r.districtFromAddress ? `<br><span class="hint">${noun}อ่านจากที่อยู่ที่แหล่งเขียน ทะเบียนวิจัยยังไม่ได้ลงช่อง${noun}</span>`
    : d.district && r.districtFromPoint ? `<br><span class="hint">${noun}ตามจุดบนแผนที่ของรายการ ทะเบียนวิจัยไม่ระบุ${noun}</span>`
    : d.province && !d.district ? `<br><span class="hint">${esc(d.districtLabel ? `ชื่อ${noun}ตามที่แหล่งเขียนไม่ตรงกับชื่อทางการ จึงนับไว้ที่จังหวัด` : `ทะเบียนวิจัยไม่ระบุ${noun} จึงนับไว้ที่จังหวัด`)}</span>`
    : !d.province ? '<br><span class="hint">ทะเบียนวิจัยไม่ระบุจังหวัดของรายการนี้ จึงอยู่ในรายการของทั้งประเทศเท่านั้น</span>' : '';
  // A point found by a name says so in the words of its own area (ตำบล/อำเภอ, or แขวง/เขต in Bangkok), and gives the day of the map data.
  const pointWords = d.point ? (bangkok && d.point.thBangkok) || d.point.th : '';
  const pointDay = d.pointReadOn ? `<span>${d.point?.byName ? 'ข้อมูล OpenStreetMap ณ' : 'อ่านเมื่อ'}</span> <span>${esc(thaiDate(d.pointReadOn))}</span>` : '';
  const pointFact = d.point
    ? `<span>${esc(pointWords)}</span>${unverifiedPill(r) ? `<br>${unverifiedPill(r)}` : ''}<br><span class="hint">${[d.pointLicence ? `<span>${esc(d.pointLicence.th)}</span>` : '', pointDay, link(d.pointRef, 'ดูใน OpenStreetMap')].filter(Boolean).join(' · ')}</span><br><span class="hint">จุดอ้างอิงของสถานที่ ไม่ใช่ทางเข้า</span>`
    : `<span>ทะเบียนวิจัยยังไม่มีจุดของรายการนี้</span>${d.province ? `<br><span class="hint">${r.inTotals ? 'รายการยังอยู่ในยอดและรายการของพื้นที่ตามที่ทะเบียนระบุ' : 'รายการยังอยู่ในรายการของพื้นที่ตามที่ทะเบียนระบุ'}</span>` : ''}`;
  // The grounds and the building of a listing with a point: what the map draws round it, each with its words.
  const groundsRow = d.point ? `<dt>บริเวณ</dt><dd id="place-grounds">${groundsFact(ctx.grounds)}</dd>` : '';
  const buildingRow = d.point ? `<dt>อาคารบนแผนที่</dt><dd><span id="place-building" data-i18n-skip aria-live="polite">${esc(ctx.building || '')}</span><br><span class="hint">อาคารจากแผนที่ฐาน ความสูงเป็นบริบท ไม่ใช่ค่าที่วัด</span></dd>` : '';
  const statusFact = `<span>${esc(d.status.th)}</span>${r.inTotals ? '' : '<br><span class="hint">แสดงไว้ แต่ไม่นับรวมในยอดของพื้นที่ เพื่อไม่ให้นับแห่งเดียวกันสองครั้ง</span>'}${d.sameAs
    ? `<br><span class="hint"><span>ทะเบียนวิจัยระบุว่าอาจเป็นแห่งเดียวกับ</span> <button type="button" class="link-button" data-action="select-place" data-id="${esc(d.sameAs.key)}">${esc(d.sameAs.name)}</button></span>` : ''}`;
  const sourceFact = `<span>${esc(d.source.th)}</span><br><span class="hint"><span>${esc(d.source.asOfTh)}</span>${d.licence ? ` · <span>${esc(d.licence.th)}</span>` : ''}</span>${r.publicView
    ? '<br><span class="hint">ทะเบียนวิจัยจัดรายการนี้ไว้ในชุดนับที่แหล่งระบุสัญญาอนุญาตแบบเปิด</span>' : ''}`;
  const nearbyTitle = d.nearbyScope === 'district' ? `รายการอื่นใน${noun}เดียวกัน` : `รายการอื่นของจังหวัดที่ไม่ระบุ${noun}`;
  const nearby = d.nearbyCount ? `<section class="panel-section"><div class="section-heading">${heading('venue', nearbyTitle)}<span class="hint">${N(d.nearbyCount, 'span')} ${T('รายการ')}</span></div>
      <ul class="outlet-list">${d.nearby.map(s => placeRow(ctx.model, s)).join('')}</ul></section>` : '';
  return `<section class="detail-head place">
      <button type="button" class="btn quiet back" data-action="back">กลับ</button>
      <p class="eyebrow"><i class="category-swatch group-${esc(r.group)}" aria-hidden="true"></i> <span>${esc(d.group.th)}</span> · <span>${esc(d.kind.th)}</span></p>
      <h2>${esc(r.name)}</h2>
      <p class="store-status">${statusPill(d.status)}${outPill(r)}${unverifiedPill(r)}</p>
      <dl class="facts">
        <dt>สถานะ</dt><dd>${statusFact}</dd>
        <dt>พื้นที่</dt><dd>${areaFact}${areaNote}${sub.note}${ctx.detailError ? '<br><span class="hint">โหลดรายละเอียดของรายการไม่สำเร็จ</span>' : d.detailLoaded ? '' : '<br><span class="hint">กำลังโหลดรายละเอียด…</span>'}</dd>
        <dt>การเปิดทำการ</dt><dd>${esc(d.operation?.th || '')}</dd>
        <dt>จุดบนแผนที่</dt><dd>${pointFact}</dd>
        ${groundsRow}${buildingRow}
        <dt>แหล่งข้อมูล</dt><dd>${sourceFact}</dd>
        <dt>รหัสรายการ</dt><dd><span class="data-number id-text">${esc(`${ctx.idPrefix || ''}${r.key}`)}</span></dd>
      </dl>
      <p class="links">${link(d.url, 'เปิดแหล่งข้อมูล')}</p>
    </section>
    ${nearby}${footLine(ctx)}`;
}

/* ---------- Active filter chips ---------- */

export function renderFilterChips(values, labels) {
  const chips = [];
  const push = (key, text) => chips.push(`<li><button type="button" class="filter-chip" data-action="clear-filter" data-id="${esc(key)}" aria-label="${esc(`ล้างตัวกรอง · ${text}`)}"><span>${esc(text)}</span><i aria-hidden="true">×</i></button></li>`);
  if (values.search) chips.push(`<li><button type="button" class="filter-chip" data-action="clear-filter" data-id="search" aria-label="ล้างคำค้นหา"><span>ค้นหา</span> <span class="keep-thai" translate="no">“${esc(values.search)}”</span><i aria-hidden="true">×</i></button></li>`);
  for (const key of ['group', 'kind', 'status', 'source', 'point', 'place']) if (values[key]) push(key, labels[key]?.[values[key]] || values[key]);
  return chips.length ? `<ul class="filter-chips" aria-label="ตัวกรองที่ใช้อยู่">${chips.join('')}<li><button type="button" class="filter-chip clear-all" data-action="clear-filter" data-id="all">ล้างทั้งหมด</button></li></ul>` : '';
}
