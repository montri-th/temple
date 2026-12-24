/**
 * Area charts rendered as plain HTML — no chart vendor.
 *
 * Two views share the committed selection (chart-model.js):
 *  - ranking : the compared areas by their total of listings, each with its share of the compared area. Bars read
 *              the map's 41-sample colours.
 *  - mix     : areas × the groups of places of worship (totals, numeric heat table)
 *
 * Colour: bars and cells use the LDS count family of the map (dusty cyan → navy; same HEX on both themes) with all
 * 41 samples (js/scales.js rank-41). A matrix number whose sample reaches 4.5:1 with neither ink sits on a neutral
 * backplate. Every mark is a real <button>, so keyboard and screen-reader users get the same drill-down as pointer
 * users; every click emits {type: 'area', level, index}.
 */
import {buildRankingModel, buildMatrixModel} from './chart-model.js';
import {buildScale, classify, STEPS} from './scales.js';
import {rampHTML} from './ramp-legend.js';

const NUMBER = new Intl.NumberFormat('th-TH', {maximumFractionDigits: 0});
const PCT = new Intl.NumberFormat('th-TH', {maximumFractionDigits: 1, minimumFractionDigits: 1});
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = n => NUMBER.format(n);
const pct = n => `${PCT.format(n)}%`;
const LEVEL_NOUN = {province: 'จังหวัด', district: 'อำเภอ'};

function empty(element, message) {
  element.innerHTML = `<div class="chart-empty"><p>${esc(message)}</p></div>`;
}

function ranking(element, m, ctx, select) {
  const classes = buildScale(m.children.map(c => c.count), {metric: 'count'});
  const list = m.children.filter(c => c.count > 0);
  const noun = ctx.childNoun || LEVEL_NOUN[m.level] || 'พื้นที่';
  const max = Math.max(1, ...list.map(c => c.count));
  const rest = m.unplaced.listings ? `<p class="chart-caption chart-rest"><span class="data-number">${num(m.unplaced.listings)}</span> <span>${esc(ctx.unplacedLabel || 'รายการที่ไม่อยู่ในพื้นที่ย่อยใด')}</span></p>` : '';
  element.innerHTML = `<p class="chart-caption"><span class="data-number">${num(m.withListings)}</span> <span>${esc(noun)}ที่มีรายการ</span> · <span>ยอดของพื้นที่ไม่นับรายการที่อาจซ้ำ</span> · <span>สีเดียวกับแผนที่</span></p>
    <ol class="chart-bars">${list.map(c => {
      const cls = classify(c.count, classes);
      const pressed = c.index === ctx.selectedIndex;
      return `<li><button type="button" class="bar-row${pressed ? ' is-selected' : ''}" data-level="${esc(c.level)}" data-index="${c.index}" aria-pressed="${pressed}"
        aria-label="${esc(`อันดับ ${c.rank} · ${c.name} · ${num(c.count)} รายการ · ${pct(c.share)}`)}">
        <span class="bar-rank data-number" aria-hidden="true">${c.rank}</span>
        <span class="bar-label">${esc(c.name)}</span>
        <span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${Math.max(2, Math.round((c.count / max) * 100))}%;background:${cls.fill}"></span></span>
        <span class="bar-value" aria-hidden="true"><b class="data-number">${num(c.count)}</b><small class="data-number">${pct(c.share)}</small></span>
      </button></li>`;
    }).join('')}</ol>${rest}`;
  element.querySelectorAll('[data-index]').forEach(b => b.addEventListener('click', () => select({type: 'area', level: b.dataset.level, index: Number(b.dataset.index)})));
}

function matrix(element, m, ctx, select) {
  if (!m.areas.length) { empty(element, 'ไม่มีพื้นที่ที่มีรายการในตัวกรองนี้'); return; }
  const classes = buildScale(m.cells.map(c => c.count), {metric: 'count'});
  const head = m.cols.map(c => `<th scope="col" title="${esc(c.name)}"><span class="matrix-col"><i class="category-swatch group-${esc(c.id)}" aria-hidden="true"></i><span>${esc(c.short)}</span></span></th>`).join('');
  const body = m.areas.map(a => {
    const pressed = a.index === ctx.selectedIndex;
    const cells = m.cols.map(c => {
      const count = m.cells.find(x => x.areaIndex === a.index && x.columnId === c.id)?.count || 0;
      const cls = classify(count, classes);
      const style = cls.state === 'measured_zero' ? `background:${cls.fill};color:${cls.ink};box-shadow:inset 0 0 0 2px ${cls.outline}` : `background:${cls.fill};color:${cls.ink}`;
      const label = `${a.name} · ${c.name} · ${num(count)} รายการ`;
      return `<td><button type="button" class="matrix-cell is-${cls.state}" data-level="${esc(a.level)}" data-index="${a.index}" style="${style}"
        aria-label="${esc(label)}" title="${esc(label)}"><span class="data-number${cls.plate ? ' has-plate' : ''}">${num(count)}</span></button></td>`;
    }).join('');
    return `<tr${pressed ? ' class="is-selected"' : ''}><th scope="row"><button type="button" class="matrix-row" data-level="${esc(a.level)}" data-index="${a.index}" aria-pressed="${pressed}"><span>${esc(a.name)}</span><small class="data-number">${num(a.count)}</small></button></th>${cells}</tr>`;
  }).join('');
  const columns = `<colgroup><col class="matrix-head-col">${m.cols.map(() => '<col class="matrix-cell-col">').join('')}</colgroup>`;
  const rest = m.unplaced?.listings ? `<p class="chart-caption chart-rest"><span class="data-number">${num(m.unplaced.listings)}</span> <span>${esc(ctx.unplacedLabel || 'รายการที่ไม่อยู่ในพื้นที่ย่อยใด')}</span></p>` : '';
  const noun = ctx.childNoun || LEVEL_NOUN[m.level] || 'พื้นที่';
  element.innerHTML = `<p class="chart-caption"><span class="data-number">${num(m.areas.length)}/${num(m.totalAreas)}</span> <span>${esc(noun)}</span> × <span class="data-number">${num(m.cols.length)}</span> <span>กลุ่มศาสนสถาน</span> · <span>ตัวเลขคือจำนวนรายการ</span> · <span>สีเข้มคือมากกว่า</span></p>
    <div class="matrix-scroll"><table class="matrix" style="--matrix-columns:${m.cols.length}">${columns}<thead><tr><th scope="col" class="matrix-corner"><span>${esc(noun)}</span></th>${head}</tr></thead><tbody>${body}</tbody></table></div>
    <p class="chart-legend"><span class="legend-title">ระดับสีของจำนวนรายการในช่อง</span>${rampHTML(classes, {unit: 'รายการ', what: 'ช่อง'})}<span class="legend-step"><i class="legend-zero" aria-hidden="true"></i><span>0</span></span></p>${rest}`;
  element.querySelectorAll('[data-index]').forEach(b => b.addEventListener('click', () => select({type: 'area', level: b.dataset.level, index: Number(b.dataset.index)})));
}

/**
 * Render one view into #elementId. Returns an idempotent disposer.
 * ctx = {model, rows, compareSel, selectedIndex, childNoun, unplacedLabel}
 */
export function renderInsightChart({elementId, view = 'ranking', theme, ...ctx} = {}, onSelect = () => {}) {
  const element = document.getElementById(elementId);
  if (!element) return () => {};
  const select = typeof onSelect === 'function' ? onSelect : () => {};
  element.replaceChildren();
  if (theme) element.dataset.chartTheme = theme;
  const labels = {ranking: 'พื้นที่เรียงตามจำนวนรายการ', mix: 'กลุ่มศาสนสถานในแต่ละพื้นที่'};
  element.setAttribute('aria-label', labels[view] || labels.ranking);
  if (!ctx.rows?.length) { empty(element, 'ไม่พบรายการตามตัวกรอง'); return () => element.replaceChildren(); }
  try {
    if (view === 'mix') matrix(element, buildMatrixModel(ctx.model, ctx.rows, ctx.compareSel), ctx, select);
    else {
      const m = buildRankingModel(ctx.model, ctx.rows, ctx.compareSel);
      if (!m.children.length) empty(element, 'ไม่มีพื้นที่ย่อยให้เปรียบเทียบ');
      else ranking(element, m, ctx, select);
    }
  } catch (error) {
    console.error('CityMETER insight chart could not render:', error);
    empty(element, 'แสดงกราฟไม่ได้ในขณะนี้ โปรดดูข้อมูลเดียวกันในตาราง');
  }
  return () => element.replaceChildren();
}
export {STEPS};
