/**
 * CityMETER · Temple — application orchestration.
 *
 * One committed selection drives everything:
 *   filters  — search · group · kind of listing · status · source · point · place (js/model.js filterRows)
 *   sel      — {province, district, sub}: ประเทศไทย › จังหวัด › อำเภอ/เขต › ตำบล/แขวง
 *   panel    — overview (country/province) | district | subdistrict | place (one listing), with a back stack
 *   focus    — auto (top-k children of the first finding), explicit (?focus=a,b,c) or none (?focus=all)
 *
 * Row scopes, named consistently:
 *   filtered  — every listing after the filters (the points layer draws them all; non-focus = quiet)
 *   scopeRows — filtered listings inside the selected area
 *   rows      — the focused part: scopeRows narrowed by the focus (pins, table, counters)
 *
 * Every listing of the research register is on the page, at the owner's request: the ones that pass the register's
 * count rule and the ones that wait for a check, each with its status; the first screen gives both numbers. An area
 * total, the map's colours and the first finding add every listing with a province except the ones the register
 * flags as possibly the same place as another (js/hierarchy.js). A listing is a row of a register or a directory,
 * never a field-verified place and never a place confirmed as open.
 *
 * Map: generated paper basemap (map-style.js) on OpenFreeMap tiles; area choropleth (area-layers.js) with the LDS
 * count family; every listing with a point a WebGL mark (places-layer.js: a filled dot for the point the register
 * selected, a hollow ring for a point nobody has checked — “position not verified”: one the register records, or a
 * place of the same name on OpenStreetMap), HTML pins from zoom 14 (pins.js); city massing in 3D as context
 * (massing.js); camera presets (camera.js).
 * Since 0.2.0 (citymeter-shell 0.8.0): the subdistricts of the open district (js/shell/subareas.js, outlines from
 * CityMETER · Administrative Area; who stands where is the data's, js/subdistricts.js); the open listing's building in
 * 3D (js/shell/venue-campus.js installPlaceBuildings: the building its point stands in, else the nearest within 25 m,
 * else none, said plainly); and the grounds of a place as OpenStreetMap maps them (js/grounds.js: the outline, its
 * size, and the buildings that stand in it lit as the place's buildings).
 *
 * URL state (own names, inside): search, group, kind, status, source, point, place, province, district, sub, areas, view,
 * item, view3d — written in the shared grammar d · at · e · f.* · focus · view · v3d by citymeter-shell
 * (js/shell/url.js), one browser history entry per level (the back button goes up a level), restored on load. Core
 * data first; the map (MapLibre from a CDN), province outlines and listing details are independent and retryable.
 */
import {LANG, registerDataNames, keepPlaceNames, keepStatedNames} from './lang.js';
import {buildModel, filterRows, hasPoint, hasGrounds, isUnverified, districtNoun, subdistrictNoun, withNoun, tally, DATASET, STATUS_FILTER, POINT_FILTER, PLACE_FILTER} from './model.js';
import {NO_SELECTION, normalizeSelection, levelOf, parentSelection, areaRows, childrenOf, summarizeChildren, rankChildren, buildAha, levelNouns, areaKey, unplacedRows, CHILD_LEVEL, labelledAreas} from './hierarchy.js';
import {buildSubLevel, buildSubProfile, placedWords, subCodeOf} from './subdistricts.js';
import {installGroundsLayer, ensureGrounds, groundsNow, groundsFailed, groundsLoaded, groundsFileOf, groundsInView, buildingPointsIn, sizeWords, buildingLine, placeFrame, fitPlace, GROUNDS_MIN_ZOOM} from './grounds.js';
import {buildScale, classify, METRICS} from './scales.js';
import {rampHTML} from './ramp-legend.js';
import {renderInsightChart} from './charts.js';
import {loadMapLibrary} from './vendors.js';
import {installPlacePins, PIN_MIN_ZOOM, MAX_PINS} from './pins.js';
import {installPlacesLayer, PLACE_LAYERS} from './places-layer.js';
import {installAreaLayers, installAreaLabels, firstLineLayerId, FILL_MAX_ZOOM, LABEL_MAX_ZOOM} from './area-layers.js';
import {groupMix, sourceMix, statusMix, buildDistrictProfile, buildPlaceDetail, placeLine, listOrder, subdistrictLists} from './profile-model.js';
import {renderOverview, renderDistrict, renderSubdistrict, renderPlace, groundsFact, renderFilterChips, statusPill, link, esc, num} from './panel.js';
import {buildMapStyle, basemapPalette, TILEJSON_URL, MASSING_BEFORE, SOURCE_ID} from './map-style.js';
import {installMassing} from './massing.js';
import {presetFor, applyPreset, fitPitched} from './camera.js';
import {buildBreadcrumb, renderBreadcrumb, breadcrumbText} from './breadcrumb.js';
import {createCodec, createNavigator, parseTime} from './shell/url.js';
import {createSubareaStore, installSubareaLayers, registerSubareaNames, provinceOfCode, areaName, areaBounds, areaPoints, boundaryText, subareaListHtml, subareaHead} from './shell/subareas.js';
import {openParts} from './shell/parts.js';
import {installPlaceBuildings} from './shell/venue-campus.js';
import {contextDoc, contextFile, trendAt, trendBlocks, trendSource, validTrend} from './trend-view.js';
import {guardRetainedTiles, mapBudget, budgetPixelRatio, reloadOnContextLoss} from './shell/maplibre-guard.js';
import {pageTitle} from './shell/title.js';
import {installFinder} from './shell/finder.js';
import {installLitPlaces} from './shell/lit-places.js';
import * as FIND from './find.js';
import {createMarket} from './shell/market.js';
import {pageFreshness} from './shell/fresh-line.js';
import {LOOK} from './look.js';
import {fetchJSON, ensureProvinceGeo, provinceGeoNow, detailNow} from './geo-store.js';

const freshness = pageFreshness();        // which source waits for its next round (data/freshness.json)

const $ = id => document.getElementById(id);
const THEME_KEY = 'citymeter-temple-theme';
const FIELDS = ['search', 'group', 'kind', 'status', 'source', 'point', 'place'];
const VIEWS = ['ranking', 'mix'];
const THAILAND = [97.34, 5.61, 105.64, 20.46];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobilePortrait = () => matchMedia('(max-width: 760px) and (orientation: portrait)').matches;
const animate = () => !reduced();
const announce = text => { $('announcement').textContent = text; };
const theme = () => document.documentElement.dataset.theme;

const state = {
  model: null, provinceGeo: null,
  filters: Object.fromEntries(FIELDS.map(k => [k, ''])), filtered: [], filterKey: null,
  sel: {...NO_SELECTION},
  focusKeys: [], autoFocus: true, focus: {level: 'all', ids: []},
  panel: {mode: 'overview', id: ''}, history: [],
  scopeRows: [], rows: [], aha: null, compare: null,
  view: 'ranking', page: 0, view3d: true, showAreas: true,
  map: null, loaded: false, mapTheme: '', tileTemplate: '', initialCameraDone: false, lastPreset: '',
  placeFit: null,           // the frame of the opened listing: {key, target: 'grounds' | 'building' | 'point', moved}
  pins: null, places: null, areas: null, labels: null, massing: null, popup: null,
  detailFailed: new Set(),
  // Subdistricts: the outlines (one province at a time), their layers, and the subdistricts of the open district with
  // who stands where (js/subdistricts.js buildSubLevel; null while the outlines or the details are not here).
  subareas: null, subLayers: null, subLevel: null,
  // The open listing's building (shared finder) and the grounds of places (js/grounds.js): the layer, the interior
  // points of the buildings found in the open listing's grounds, and whether the map library failed.
  buildings: null, groundsLayer: null, groundsAsked: new Set(), groundsPoints: [], groundsPointsFor: '', mapFailed: false,
  // The area's context over time: Administrative Area's population pack of the province, loaded the first time a view
  // shows it; the range chip the reader chose; `t`, the period the address names (Christian era).
  trend: {docs: new Map(), loading: new Set(), failed: new Set()}, trendChip: '', t: '',
};

/* ---------- small helpers ---------- */
const M = () => state.model;
const level = () => levelOf(state.sel);
const province = () => (state.sel.province >= 0 ? M().provinces[state.sel.province] : null);
const districtLabel = d => `${districtNoun(M().provinces[d.p])}${d.name}`;
const rowByKey = key => M().rowByKey.get(key) || null;
/** The detail of a listing once its province file is here (subdistrict code, links), else null. */
const detailOf = r => detailNow(r.p >= 0 ? M().provinces[r.p].code : '', r.key);
/** The official code of the subdistrict a listing stands in, as the data says; '' when it stands in none or is not read yet. */
const subOf = r => subCodeOf(r, detailOf);
/** The open subdistrict as the outlines give it ({code, name, nameEn, areaSqm, …}), or null. */
const openSub = () => (state.sel.sub ? state.subareas?.find(state.sel.sub) || null : null);
const unitWord = () => (LANG === 'en' ? 'listings' : 'รายการ');
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const bottomSpace = () => $('insights').getBoundingClientRect().height + 12;
const focusMode = () => (state.focusKeys.length ? 'explicit' : state.autoFocus ? 'auto' : 'none');
/** The area whose children the tray and the district layer compare: the province of an open district or subdistrict. */
const compareSelection = () => (state.sel.district >= 0 ? {province: state.sel.province, district: -1, sub: ''} : state.sel);
const filtered = () => FIELDS.some(k => state.filters[k]);
const cameraPreset = () => presetFor({view3d: state.view3d, mode: state.panel.mode === 'overview' ? 'overview' : 'detail', twoPoint: false});
/** The accessible name of a listing: its name, its group and, when its point is not checked, that. */
const describeRow = r => [r.name, M().groups[r.g].th, isUnverified(r) ? 'ตำแหน่งยังไม่ยืนยัน' : ''].filter(Boolean).join(' · ');

/* ---------- address (citymeter-shell, js/shell/url.js) ---------- */
// The page keeps its own parameter names inside (saveURL / restoreFromURL); the shell writes them in the shared
// grammar d · at · e · f.* · focus · view · v3d, and opening an area or a listing adds one browser history entry, so
// the back button goes up a level. `at` is the deepest level only: a province (CBI), a district (CBI/D/2001) or a
// subdistrict (CBI/S/200101); the levels above come back from the code. The `e` kind `place` is this dataset's
// listing: the record key of the research register (the 18 characters after TP-R-).
const nav = createNavigator(createCodec({
  dataset: DATASET, levels: ['P', 'D', 'S'], place: {province: 'province', D: 'district', S: 'sub'},
  items: {item: 'place'}, filters: FIELDS,
  rename: {areas: 'focus', view: 'view', view3d: 'v3d'},
  provinceOf: (code, kind) => (kind === 'D' || kind === 'S' ? provinceOfCode(code) : ''),
}), {onPop: restoreFromHistory});
function saveURL({replace = false} = {}) {
  const p = new URLSearchParams(), f = state.filters, m = M();
  for (const k of FIELDS) if (f[k]) p.set(k, f[k]);
  // Only the deepest level goes in the address (`at` is one production path); restoreFromURL rebuilds the parents.
  if (state.sel.sub) p.set('sub', state.sel.sub);
  else if (state.sel.district >= 0) p.set('district', m.districts[state.sel.district].code);
  else if (state.sel.province >= 0) p.set('province', m.provinces[state.sel.province].abbr);
  if (state.focusKeys.length) p.set('areas', state.focusKeys.join(','));
  else if (!state.autoFocus) p.set('areas', 'all');
  if (state.t) p.set('t', state.t);
  if (state.view !== 'ranking') p.set('view', state.view);
  if (state.panel.mode === 'place') p.set('item', state.panel.id);
  if (!state.view3d) p.set('view3d', '0');
  nav.commit(p, {replace});
}

function restoreFromURL() {
  const p = nav.read(), m = M();
  for (const k of FIELDS) if (p.has(k)) state.filters[k] = p.get(k) || '';
  const f = state.filters;
  if (f.group && !m.groupById.has(f.group)) f.group = '';
  if (f.kind && !m.kindById.has(f.kind)) f.kind = '';
  if (f.status && !STATUS_FILTER.includes(f.status) && !m.statusById.has(f.status)) f.status = '';
  if (f.source && !m.familyById.has(f.source)) f.source = '';
  if (f.point && !POINT_FILTER.includes(f.point)) f.point = '';
  if (f.place && !PLACE_FILTER.includes(f.place)) f.place = '';
  let sel = {...NO_SELECTION};
  const prov = m.provinceByAbbr.get((p.get('province') || '').toUpperCase()) || m.provinceByCode.get(p.get('province') || '');
  if (prov) sel.province = prov.index;
  const dist = m.districtByCode.get(p.get('district') || '');
  if (dist) sel.district = dist.index;
  // A subdistrict brings its district; whether its code names one is said when the outlines are read (update).
  if (/^\d{6}$/.test(p.get('sub') || '')) sel = {province: -1, district: -1, sub: p.get('sub')};
  state.sel = normalizeSelection(m, sel);
  state.t = p.get('t') && parseTime(p.get('t')) ? p.get('t') : '';
  if (VIEWS.includes(p.get('view'))) state.view = p.get('view');
  const areas = p.get('areas') || '';
  if (areas === 'all') { state.autoFocus = false; state.focusKeys = []; }
  else state.focusKeys = [...new Set(areas.split(',').filter(Boolean))].slice(0, 3);
  state.view3d = p.get('view3d') !== '0';
  const item = rowByKey(p.get('item') || '');
  // A listing is shown in its own area; the subdistrict of the address stays while it is one of the listing's district.
  if (item) { const own = placeSelection(item); state.panel = {mode: 'place', id: item.key}; state.sel = own.sub || own.district !== state.sel.district ? own : {...own, sub: state.sel.sub}; }
  else state.panel = areaPanel();
  for (const k of FIELDS) $(k).value = state.filters[k];
}

/* ---------- theme ---------- */
function applyTheme() {
  const value = $('theme').value;
  const next = value === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : value;
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, value); } catch {}
  if (state.map && next !== state.mapTheme) {
    state.loaded = false;
    state.places?.dispose(); state.places = null;
    state.areas?.dispose(); state.areas = null;
    state.massing?.dispose(); state.massing = null;
    state.subLayers?.dispose(); state.subLayers = null;
    state.buildings?.dispose(); state.buildings = null;
    state.groundsLayer?.dispose(); state.groundsLayer = null;
    state.mapTheme = next;
    state.map.setStyle(buildMapStyle(next), {diff: false});
  }
  if (state.model) drawChart();
}

/* ---------- selection ---------- */
/** The finest area of a listing: its subdistrict when the data places it in one and the outlines know it, else its
 * district, else its province, else the country. */
function placeSelection(r) {
  const sub = r.d >= 0 ? subOf(r) : '';
  return normalizeSelection(M(), r.d >= 0 ? {district: r.d, sub: sub && state.subareas?.find(sub) ? sub : ''} : r.p >= 0 ? {province: r.p} : {});
}

function computeFocus() {
  const lvl = level(), m = M();
  // An open subdistrict: its own listings carry the detail; an open district: the district.
  if (lvl === 'subdistrict') return {level: 'keys', ids: state.scopeRows.filter(hasPoint).map(r => r.key)};
  if (lvl === 'district') return {level: 'district', ids: [state.sel.district]};
  const childLevel = CHILD_LEVEL[lvl];
  const children = childrenOf(m, state.sel);
  if (state.focusKeys.length) {
    const ids = children.filter(c => state.focusKeys.includes(areaKey(c))).map(c => c.index);
    if (ids.length) return {level: childLevel, ids, mode: 'explicit'};
  }
  if (state.autoFocus && state.aha?.top.length) return {level: childLevel, ids: state.aha.top.map(t => t.index), mode: 'auto'};
  // No focus: the whole current area carries detail.
  if (lvl === 'country') return {level: 'all', ids: []};
  return {level: 'province', ids: [state.sel.province]};
}

function rowInFocus(r, focus) {
  switch (focus.level) {
    case 'province': return focus.ids.includes(r.p);
    case 'district': return focus.ids.includes(r.d);
    case 'keys': return focus.ids.includes(r.key);
    case 'none': return false;
    default: return true;
  }
}

// ---- the register arrives in parts (js/shell/parts.js): the exact points of a province come when it is looked into ----
/** The provinces of some records, and of what stands round them. */
const partsOf = rows => [...rows.map(r => (r && r.p >= 0 ? M().provinces[r.p].abbr : '')), ...state.parts.near(rows.map(r => [r?.lon, r?.lat]))];
/** A place opens with its exact point, and those round it: their parts are read first. True while they are on their way. */
function waitFor(rows, again) {
  if (!state.parts || state.parts.whole || state.parts.has(partsOf(rows))) return false;
  $('panel').setAttribute('aria-busy', 'true');
  state.parts.need(partsOf(rows)).then(() => { $('panel').removeAttribute('aria-busy'); again(); });
  return true;
}
/** What the view looks into: the open province. The map asks for what it shows by itself (parts.follow). */
const lookInto = () => (!state.parts || state.parts.whole ? null : state.parts.need([province()?.abbr]));
const openRows = () => (state.panel.mode === 'place' ? [rowByKey(state.panel.id)].filter(Boolean) : []);
/** Parts have come: the same listings say their points exactly now. The view, the panel and the camera stay as they are. */
function onParts([rows]) {
  for (const i of rows) { const v = state.raw.rows[i], r = M().rows[i]; r.lon = v[9] ?? null; r.lat = v[10] ?? null; }
  drawAgain();
}
function drawAgain() {
  if (!state.started || !state.loaded) return;
  updatePins();
  updateMapLayers();
}
/** The outlines of a province are read after its places are here in full, so its subdistricts are counted once and rightly. */
const outlineJSON = async (resource, options) => { await state.parts?.need([/([A-Z]{3})\.json$/.exec(resource)?.[1]]); return fetchJSON(resource, options); };
/** The longest the page waits, at its start, for the exact points of what it opens on. */
const PART_WAIT_MS = 2500;
const forParts = asked => Promise.race([asked, new Promise(resolve => setTimeout(resolve, PART_WAIT_MS))]);

function update({fit = false, replace = false} = {}) {
  const m = M();
  const fkey = JSON.stringify(state.filters);
  if (fkey !== state.filterKey) { state.filtered = filterRows(m, m.rows, state.filters); state.filterKey = fkey; state.placesDirty = true; }
  state.sel = normalizeSelection(m, state.sel);
  // The subdistricts of a province are read when it opens (a file that failed is asked for again). A code the
  // outlines do not know, or outlines that did not arrive, leave the page at the district.
  const p = province();
  if (p) {
    state.subareas.ensure(p.abbr);
    const outlines = state.subareas.stateOf(p.abbr);
    if (state.sel.sub && (outlines === 'failed' || (outlines === 'ready' && !state.subareas.find(state.sel.sub)))) state.sel = {...state.sel, sub: ''};
  }
  // An open listing is shown in its own subdistrict once the data says which (no new history entry for that).
  if (state.panel.mode === 'place') {
    const open = rowByKey(state.panel.id);
    if (open && open.d >= 0 && open.d === state.sel.district && detailOf(open) && state.subareas.stateOf(p.abbr) === 'ready') {
      const own = placeSelection(open);
      if (own.sub !== state.sel.sub) { state.sel = own; replace = true; }
    }
  }
  // A focus key list only applies at the level it was chosen for.
  const children = childrenOf(m, state.sel);
  if (state.focusKeys.length && !state.focusKeys.every(k => children.some(c => areaKey(c) === k))) state.focusKeys = [];
  // Who stands in which subdistrict of the open district, once its outlines and the details of its listings are here.
  state.subLevel = state.sel.district >= 0
    ? buildSubLevel(areaRows(state.filtered, {...state.sel, sub: ''}), state.subareas, {provinceAbbr: p.abbr, districtCode: m.districts[state.sel.district].code, detailOf})
    : null;
  state.scopeRows = areaRows(state.filtered, state.sel, subOf);
  state.aha = state.sel.district >= 0 ? null : buildAha(m, state.filtered, state.sel);
  state.focus = computeFocus();
  // The table and the counters read the whole area: a focus only says which areas the map colours first.
  state.rows = state.focus.mode === 'explicit' ? state.scopeRows.filter(r => rowInFocus(r, state.focus)) : state.scopeRows;
  state.page = 0;
  // Keep the panel honest: a listing that left the filtered scope falls back to the area.
  if (state.panel.mode === 'place' && !state.filtered.some(r => r.key === state.panel.id)) { state.panel = areaPanel(); state.history = []; }
  if (state.panel.mode !== 'place') state.panel = areaPanel();

  $('result-count').textContent = num(state.rows.length);
  const active = FIELDS.filter(k => state.filters[k]).length;
  $('filter-count').textContent = active ? String(active) : '';
  $('filter-chips').innerHTML = renderFilterChips(state.filters, filterLabels());
  syncAreaSelects();
  renderPanel();
  renderLegend();
  if (state.loaded) {
    updateMapLayers();
    if (fit) fitCurrent();
    state.lastPreset = cameraPreset();
  }
  drawChart();
  renderTable();
  lookInto();
  saveURL({replace});
  ensureGeometry();
  announce(`${breadcrumbText(currentCrumbs())} · ${num(state.scopeRows.length)} รายการ`);
}

/** The words of the filter values, for the chips. */
function filterLabels() {
  const m = M(), by = (list, text) => Object.fromEntries(list.map(x => [x.id, text(x)]));
  return {group: by(m.groups, g => g.th), kind: by(m.kinds, k => k.th), source: by(m.families, f => f.th),
    status: {counted: 'ผ่านเกณฑ์นับ', waiting: 'รอตรวจ ทุกเหตุผล', ...by(m.status, s => s.th)},
    point: POINT_LABELS,
    place: {'no-province': 'ยังไม่ระบุจังหวัด', 'no-district': 'ไม่ระบุอำเภอที่จับคู่ได้'}};
}
/** The words of the point filter: every listing with a point, then the three classes of point, the grounds, none. */
const POINT_LABELS = {with: 'มีจุดบนแผนที่', selected: 'จุดที่ทะเบียนวิจัยเลือก', unverified: 'ตำแหน่งยังไม่ยืนยัน', named: 'พบจากชื่อบนแผนที่ ยังไม่ได้ตรวจ',
  grounds: 'มีขอบเขตบริเวณตามแผนที่', without: 'ยังไม่มีจุด'};

/** The panel for the current area (used when a listing falls out of scope). */
function areaPanel() {
  if (state.sel.sub) return {mode: 'subdistrict', id: state.sel.sub};
  return state.sel.district >= 0 ? {mode: 'district', id: state.sel.district} : {mode: 'overview', id: ''};
}

/* ---------- geometry and details on demand ---------- */
/** The file of the open province: its district outlines and the detail of its listings. */
function ensureGeometry() {
  const p = province();
  if (!p || provinceGeoNow(p.code)) return;
  ensureProvinceGeo(p.code).then(file => {
    keepStatedNames(file);
    // Inside a district the details say who stands in which subdistrict: the whole view is worked out again.
    if (state.sel.district >= 0 && province()?.code === p.code) update();
    else if (state.loaded) updateMapLayers();
    if (state.pendingFit) { state.pendingFit = false; fitCurrent(); }
    if (state.panel.mode === 'place') renderPanel();
  }).catch(e => { state.detailFailed.add(p.code); console.warn('Province file unavailable', e); $('map-status').textContent = 'โหลดขอบเขตอำเภอไม่สำเร็จ'; if (state.sel.district >= 0) renderPanel(); });
}

/** The outlines of a province arrived: its names are given to an English page, and the view is worked out again. */
function onOutlines(code, read) {
  if (LANG === 'en') registerSubareaNames(read);
  if (code !== province()?.abbr) return;
  update();
  if (state.pendingFit) { state.pendingFit = false; fitCurrent(); }
}
/** They did not arrive: said once, and the page stays at the district. */
function onOutlinesFailed(code, error) {
  console.warn('Subdistrict outlines unavailable', code, error?.message || error);
  partial('subareas');
  if (code === province()?.abbr) update();
}

/** The detail of a listing: its province file (or the file of the listings without a province). */
function placeDetail(r) {
  const code = r.p >= 0 ? M().provinces[r.p].code : '';
  const now = detailNow(code, r.key);
  if (now || state.detailFailed.has(code)) return now;
  ensureProvinceGeo(code).then(file => {
    keepStatedNames(file);
    if (state.panel.mode === 'place' && state.panel.id === r.key) { if (r.d >= 0) update(); else renderPanel(); }
    else if (state.loaded) updateMapLayers();
  }).catch(e => { state.detailFailed.add(code); console.warn('Listing detail unavailable', e); if (state.panel.mode === 'place' && state.panel.id === r.key) renderPanel(); });
  return null;
}

/* ---------- breadcrumb ---------- */
function currentCrumbs() { return buildBreadcrumb(M(), state.sel, openSub()); }
function renderCrumbs() {
  const crumbs = currentCrumbs();
  $('crumbs').innerHTML = renderBreadcrumb(crumbs);
  // Tab title: what the view shows, then the product, ≤ 60 characters (LDS FAVICON-01, js/shell/title.js).
  const r = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  document.title = pageTitle(r ? r.name : `ศาสนสถาน ${crumbs[crumbs.length - 1].label}`);
  return crumbs;
}

/* ---------- panel ---------- */
/** Children of the compared area with their 41-sample colours and focus flags (map, labels, panel ranking). */
function comparisonModel() {
  const m = M(), cmpSel = compareSelection();
  const summary = summarizeChildren(m, state.filtered, cmpSel);
  const classes = buildScale(summary.map(c => c.count), {metric: 'count'});
  const childLevel = CHILD_LEVEL[levelOf(cmpSel)];
  const focusIds = new Set(childLevel === 'district' && state.sel.district >= 0 ? [state.sel.district] : state.focus.level === childLevel ? state.focus.ids : []);
  const anyFocus = focusIds.size > 0;
  const everyArea = state.focus.mode !== 'explicit' && state.sel.district < 0;
  const ranked = rankChildren(summary);
  const rank = new Map(ranked.map((c, i) => [c.index, i + 1]));
  const items = summary.map(c => {
    const cls = classify(c.count, classes);
    const focused = !anyFocus || focusIds.has(c.index);
    const coloured = focused || everyArea;      // the areas a page picks itself get a strong outline, never the only colour
    return {...c, cls, fill: cls.fill, state: cls.state, rank: rank.get(c.index), focused, coloured, quiet: !focused, selected: c.level === 'district' && c.index === state.sel.district};
  });
  const byIndex = new Map(items.map(i => [i.index, i]));
  return {cmpSel, childLevel, classes, items, ranked: ranked.map(c => byIndex.get(c.index)), anyFocus};
}

/* ---------- the area's context over time ---------- */
/** The name a trend file's area reads under: ประเทศไทย, the province, อำเภอ/เขต and the district. */
function trendName(at) {
  const m = M(), en = LANG === 'en';
  if (at === 'TH') return en ? 'Thailand' : 'ประเทศไทย';
  const [code, , district] = at.split('/');
  if (!district) { const p = m.provinceByAbbr.get(code); return p ? (en ? p.nameEn || p.name : p.name) : code; }
  const d = m.districtByCode.get(district);
  return d ? (en && d.nameEn ? `${d.nameEn} District` : districtLabel(d)) : at;
}
/**
 * The reading for the country, a province or a district, with the source for the panel's foot line: the area's people
 * whatever the filters, because the file counts people in the register, never places of worship. Starts the load it
 * still needs.
 */
function trendCtx() {
  const at = trendAt(M(), state.sel);
  if (!at) return null;
  const file = contextFile(at);
  const doc = state.trend.docs.get(file);
  if (!doc) { loadTrend(file); return null; }
  const html = trendBlocks(doc, at, {chip: state.trendChip, t: state.t, nameOf: trendName, lang: LANG});
  // The block is written in the page's language by the shared module: on an English page the translator leaves it
  // alone, so a district whose source gives no English name reads in Thai inside it without being reported.
  return html ? {html: LANG === 'en' ? html.replace('<div class="trend"', '<div class="trend" data-i18n-skip') : html, source: trendSource(doc, LANG)} : null;
}
/** Fetch one file once; a failure is said once (`trend`) and the views go on without the section. */
function loadTrend(file) {
  const t = state.trend;
  if (t.docs.has(file) || t.loading.has(file) || t.failed.has(file)) return;
  t.loading.add(file);
  fetchJSON(file, {timeout: 90000})
    .then(json => {
      const doc = contextDoc(json);
      if (!validTrend(doc)) throw new Error(`Invalid trend file ${file}`);
      t.docs.set(file, doc);
      if (state.model) renderPanel();
    })
    // A 404 is a site that does not carry the shared file (a site that publishes only some of the demos): the section is
    // not offered there, nothing is missing. Any other failure is said once.
    .catch(e => { t.failed.add(file); if (e?.status !== 404) partial('trend'); console.warn('trend', e); })
    .finally(() => t.loading.delete(file));
}
/** A range chip: redraw the reading with that range and keep the keyboard on the chip pressed. */
function setTrendChip(chip) {
  state.trendChip = chip;
  renderPanel();
  document.querySelector(`#panel-view [data-trend-chip="${CSS.escape(chip)}"]`)?.focus({preventScroll: true});
}

/* ---------- subdistricts in the panel ---------- */
/** The words of the outlines for the foot line of a view that counts by subdistrict, in the page's language. */
function boundaryWords() {
  const p = province(), district = state.sel.district >= 0 ? state.subareas.find(M().districts[state.sel.district].code) : null;
  const area = openSub() || district;
  return area ? boundaryText(area, {district: area.level === 'S' ? district : null, provinceName: LANG === 'en' ? p.nameEn || p.name : p.name, lang: LANG}) : '';
}
/** The subdistricts of the open district as the panel shows them: the shared list, or what is still being read. */
function subareasCtx() {
  const level = state.subLevel, p = province();
  if (!level) return {state: state.subareas.stateOf(p.abbr) === 'failed' || state.detailFailed.has(p.code) ? 'failed' : 'loading'};
  return {html: subareaListHtml({areas: level.areas, countOf: level.n, total: level.total, unplaced: level.unplaced, colorOf: level.colorOf, unit: unitWord(), lang: LANG,
    action: 'select-subarea', selected: state.sel.sub})};
}
/** The panel of the open subdistrict; while its outlines or the details of its listings are on their way, one line. */
function subdistrictPanel(common) {
  const m = M(), p = province(), level = state.subLevel, area = openSub(), noun = subdistrictNoun(p);
  const profile = level && area ? buildSubProfile(level, area.code) : null;
  if (!profile) {
    return `<section class="detail-head"><button type="button" class="btn quiet back" data-action="back">กลับ</button><p class="hint">${esc(`กำลังโหลดขอบเขต${noun}…`)}</p></section>`;
  }
  const district = state.subareas.find(level.district);
  const head = subareaHead({area, district, provinceName: LANG === 'en' ? p.nameEn || p.name : p.name, n: profile.n, total: profile.total, unit: unitWord(), lang: LANG,
    districtAction: 'select-district', rank: profile.rank, of: profile.of});
  return renderSubdistrict({...profile, ...subdistrictLists(m, profile.rows)}, {...common, head, subLabel: `${noun}${area.name}`, boundary: boundaryWords(), points: pointsCtx(profile.rows)});
}
/** The day of the OpenStreetMap data, for the foot line of a view whose listings stand on points from it. */
const pointsCtx = rows => (rows.some(r => r.namedPoint || r.hasGrounds) ? {day: M().meta.namePoints?.osmDataDate || ''} : null);

/* ---------- the open listing: its subdistrict, its grounds, its building ---------- */
/** Where the open listing stands below its district, for its area fact (js/panel.js): the official subdistrict and how. */
function subCtx(r) {
  const detail = detailOf(r);
  if (!detail || r.d < 0) return null;
  const p = M().provinces[r.p], noun = subdistrictNoun(p), words = placedWords(detail.subBy, {noun, districtWord: districtNoun(p)})[0];
  const area = detail.sub ? state.subareas?.find(detail.sub) : null;
  return area ? {code: area.code, name: area.name, label: `${noun}${area.name}`, words} : detail.sub ? null : {words};
}
/** The grounds of a listing as the panel says them: null when the data has none, else what is read so far. */
function groundsCtx(r) {
  if (!hasGrounds(r)) return null;
  const file = groundsFile(r), g = groundsNow(file, r.key);
  if (g) { const size = sizeWords(g.sqm, LANG); return {state: 'ready', rai: size.rai, sqm: size.sqm, url: `https://www.openstreetmap.org/${g.osm}`}; }
  return {state: g === null || groundsFailed(file) ? 'failed' : 'loading'};
}
/** The grounds file of a listing's province ('' when the data names none). */
const groundsFile = r => groundsFileOf(M().meta, r.p >= 0 ? M().provinces[r.p].code : '');
/** Ask for a grounds file once. When it arrives the open listing's lines, its outline and its frame follow; a file
 * that does not arrive is said once (`grounds`) and the page goes on without the outlines. */
function askGrounds(file) {
  if (!file || groundsLoaded(file) || state.groundsAsked.has(file)) return;
  state.groundsAsked.add(file);
  ensureGrounds(file).then(() => {
    const open = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
    syncPlaceLines();
    if (!state.loaded) return;
    updateMapLayers();
    if (open && hasGrounds(open) && groundsFile(open) === file) fitCurrent();
  }).catch(e => { partial('grounds'); console.warn('Grounds unavailable', e); syncPlaceLines(); });
}
/** The grounds of the open listing once their file is here (asks for the file), else null. */
function openGrounds() {
  const r = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  if (!r || !hasGrounds(r)) return null;
  const file = groundsFile(r);
  askGrounds(file);
  return groundsNow(file, r.key) || null;
}
/** Which building on the map is the open listing's, in the page's language (js/grounds.js buildingLine). */
function buildingText(r) {
  if (!r || !hasPoint(r)) return '';
  return buildingLine(state.buildings?.stateOf(r.key), {lang: LANG, grounds: Boolean(openGrounds()), unverified: isUnverified(r), mapFailed: state.mapFailed,
    far: Boolean(state.map) && state.map.getZoom() < GROUNDS_MIN_ZOOM});
}
/** The two lines of the open listing that change while the map reads: its grounds and its building. */
function syncPlaceLines() {
  const r = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  if (!r) return;
  const grounds = $('place-grounds'), building = $('place-building');
  if (grounds) { const html = groundsFact(groundsCtx(r)); if (grounds.innerHTML !== html) grounds.innerHTML = html; }
  if (building) { const text = buildingText(r); if (building.textContent !== text) building.textContent = text; }
}

// Reading the market (shared shell, js/shell/market.js): the area on screen, or the whole country without one, or the place of worship that is open.
const market = createMarket({fetchJSON, dataset: 'temple'});
function marketView() {
  const {mode, id} = state.panel, m = M(), r = mode === 'place' && rowByKey(id);
  if (r) {
    const province = m.provinces[r.p]?.abbr || '', district = m.districts[r.d]?.code || '', subdistrict = subOf(r) || '';
    return hasPoint(r) ? {lon: r.lon, lat: r.lat, province, district, subdistrict} : {code: subdistrict ? `${province}/S/${subdistrict}` : district ? `${province}/D/${district}` : province};
  }
  return {code: mode === 'subdistrict' && state.sel.sub ? `${m.provinces[state.sel.province].abbr}/S/${state.sel.sub}` : trendAt(m, state.sel)};
}

function renderPanel() {
  const view = $('panel-view'), m = M(), mode = state.panel.mode;
  renderCrumbs();
  state.compare = comparisonModel();
  const common = {model: m, readOn: m.meta.readOn, idPrefix: m.meta.idPrefix, filtered: filtered()};
  let html = '';
  if (mode === 'place') {
    const r = rowByKey(state.panel.id);
    const code = r && r.p >= 0 ? m.provinces[r.p].code : '';
    const d = buildPlaceDetail(m, r, state.filtered, r ? placeDetail(r) : null);
    if (d) {
      openGrounds();
      html = renderPlace(d, {...common, districtLabel: d.district ? districtLabel(d.district) : '', detailError: state.detailFailed.has(code),
        sub: subCtx(r), grounds: groundsCtx(r), building: buildingText(r)});
    }
  } else if (mode === 'subdistrict') {
    html = subdistrictPanel(common);
  } else if (mode === 'district') {
    const p = buildDistrictProfile(m, state.filtered, state.panel.id);
    if (p) html = renderDistrict(p, {...common, districtLabel: districtLabel(p.district), siblingNoun: districtNoun(p.province), trend: trendCtx(), subareas: subareasCtx(),
      boundary: state.subLevel ? boundaryWords() : '', points: pointsCtx(p.rows)});
  }
  if (!html) {
    const nouns = levelNouns(m, state.sel);
    const focusNames = state.focus.mode === 'explicit' ? state.compare.items.filter(i => state.focus.ids.includes(i.index)).map(i => ({area: i.area, name: i.name})) : [];
    html = renderOverview({
      ...common, aha: state.aha, focusMode: focusMode(), focusNames, focusNumbers: tally(state.rows),
      numbers: tally(state.scopeRows), areaName: nouns.areaName, level: level(),
      ranking: state.compare.ranked, nouns: {...nouns, childPictogram: {province: 'province', district: 'district'}[state.compare.childLevel] || 'area'},
      groupMix: groupMix(m, state.scopeRows), statusMix: statusMix(m, state.scopeRows), sourceMix: sourceMix(m, state.scopeRows),
      unplaced: tally(unplacedRows(state.filtered, state.sel)),
      trend: trendCtx(),
    });
    renderMapAha();
  } else {
    $('map-aha').hidden = true;
  }
  view.innerHTML = html;
  market.mount(view, marketView(), {fold: '#ctx-trend'});
  view.dataset.mode = mode;
  const key = `${mode}:${state.panel.id}:${state.sel.province}:${state.sel.district}:${state.sel.sub}`;
  if (key !== renderPanel.lastKey) $('panel').scrollTop = 0;
  renderPanel.lastKey = key;
}

/** The card over the map on a phone: what the page counts, then the first finding. */
function renderMapAha() {
  const el = $('map-aha'), a = state.aha, n = tally(state.scopeRows);
  if (!n.listings) { el.hidden = true; return; }
  el.hidden = $('panel').classList.contains('is-open');
  const crumb = `<p class="map-aha-crumb">${esc(breadcrumbText(currentCrumbs()))}</p>`;
  const counts = `<h2><span class="data-number">${num(n.listings)}</span> <span>รายการในทะเบียนวิจัย</span></h2>
    <p><span class="pair"><span class="data-number">${num(n.counted)}</span> <span>ผ่านเกณฑ์นับ</span></span> · <span class="pair"><span class="data-number">${num(n.waiting)}</span> <span>รอตรวจ</span></span></p>`;
  const child = a?.nouns.child || '';
  const finding = a && a.top.length && focusMode() !== 'explicit'
    ? `<p class="map-aha-finding"><span class="data-number">${num(Math.round(a.share))}%</span> <span>${esc(`ของยอดรายการอยู่ใน${a.top.length > 1 ? ` ${num(a.top.length)} ` : ''}${child}นี้`)}</span></p>` : '';
  const button = !a || !a.top.length ? '' : focusMode() === 'none'
    ? '<button type="button" class="btn primary" data-action="explore-top">โฟกัส</button>'
    : `<button type="button" class="btn" data-action="clear-focus">${esc(withNoun('ดูทุก', child))}</button>`;
  el.innerHTML = `<div>${crumb}${counts}${finding}</div>${button}`;
}

/* ---------- navigation ---------- */
function pushHistory() { state.history.push({panel: {...state.panel}, sel: {...state.sel}, focusKeys: [...state.focusKeys], autoFocus: state.autoFocus}); if (state.history.length > 30) state.history.shift(); }

function goBack() {
  // Every level change is a browser history entry (citymeter-shell): go up the way the browser's button does.
  if (nav.canGoBack()) { nav.back(); return; }
  const previous = state.history.pop();
  if (!previous) { selectArea(state.panel.mode === 'place' ? state.sel : parentSelection(state.sel), {push: false}); return; }
  if (previous.sel.sub === undefined) previous.sel.sub = '';
  state.panel = previous.panel; state.sel = previous.sel; state.focusKeys = previous.focusKeys; state.autoFocus = previous.autoFocus;
  state.popup?.remove(); state.popup = null;
  update({fit: true});
}

/** Drill to an area selection (country/province/district/subdistrict). */
function selectArea(sel, {push = true, fromMap = false} = {}) {
  const next = normalizeSelection(M(), sel);
  if (push) pushHistory();
  state.sel = next;
  state.focusKeys = [];
  state.autoFocus = true;
  state.panel = areaPanel();
  state.popup?.remove(); state.popup = null;
  // A subdistrict is framed by its outline: when that is still on its way, the fit waits for it.
  if (next.sub && !state.subareas.find(next.sub)) state.pendingFit = true;
  update({fit: true});
  if (!fromMap && next.district >= 0) openMobilePanel();
}

function selectAreaByLevel(lvl, index, opts) {
  if (lvl === 'province') selectArea({province: index}, opts);
  else if (lvl === 'district') selectArea({district: index}, opts);
}
/** Open a subdistrict by its official code (a press on the map, a chip, the list, a crumb). */
function selectSub(code, opts) {
  const d = M().districtByCode.get(String(code || '').slice(0, 4));
  if (d) selectArea({district: d.index, sub: String(code)}, opts);
}

function selectPlace(key, {fly = true, showPopup = false, fromPin = false} = {}) {
  const r = rowByKey(key);
  if (!r) return;
  if (waitFor([r], () => selectPlace(key, {fly, showPopup, fromPin}))) return;
  if (!(state.panel.mode === 'place' && state.panel.id === key)) pushHistory();
  state.panel = {mode: 'place', id: key};
  state.sel = placeSelection(r);
  state.focusKeys = [];
  update();
  if (state.loaded) {
    if (hasPoint(r)) {
      // An opened listing is framed from above, wherever it was opened from (a pin, a list, a link): its grounds, or
      // its building with what stands round it (js/grounds.js PLACE_VIEW).
      fitCurrent();
      state.popup?.remove(); state.popup = null;
      if (showPopup && !mobilePortrait()) {
        const wrap = document.createElement('div'), h = document.createElement('h3'), p = document.createElement('p');
        h.textContent = r.name;
        p.textContent = [M().groups[r.g].th, isUnverified(r) ? 'ตำแหน่งยังไม่ยืนยัน' : ''].filter(Boolean).join(' · ');
        wrap.append(h, p);
        state.popup = new maplibregl.Popup({maxWidth: '280px', offset: 14, closeButton: true}).setLngLat([r.lon, r.lat]).setDOMContent(wrap).addTo(state.map);
      }
    } else if (fly) fitCurrent();      // no point: the listing is shown by its area
    state.lastPreset = cameraPreset();
  }
  if (!fromPin || mobilePortrait()) openMobilePanel();
  announce(`เลือก · ${r.name}`);
}

function exploreTop() { state.autoFocus = true; state.focusKeys = []; update({fit: true}); closeMobilePanel(); }
function clearFocus() { state.autoFocus = false; state.focusKeys = []; update({fit: true}); }

function clearFilter(key) {
  if (key === 'all') { for (const k of FIELDS) { state.filters[k] = ''; $(k).value = ''; } }
  else { state.filters[key] = ''; $(key).value = ''; }
  if (state.panel.mode === 'place') state.panel = areaPanel();
  update({fit: false});
}

function setFilter(key, value) {
  if (!FIELDS.includes(key)) return;
  state.filters[key] = state.filters[key] === value ? '' : value;
  $(key).value = state.filters[key];
  if (state.panel.mode === 'place') { state.panel = areaPanel(); state.history = []; }
  update({fit: false});
}

function onPanelAction(event) {
  const chip = event.target.closest('[data-trend-chip]');
  if (chip) { setTrendChip(chip.dataset.trendChip); return; }
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const {action, id, value, field, level: lvl, index} = target.dataset;
  switch (action) {
    case 'select-area': selectAreaByLevel(lvl, Number(index)); break;
    case 'select-subarea': case 'crumb-sub': selectSub(id); break;
    case 'select-district': { const d = M().districtByCode.get(id); if (d) selectArea({district: d.index}); break; }
    case 'select-place': selectPlace(id); break;
    case 'filter': setFilter(field, value); break;
    case 'back': goBack(); break;
    case 'explore-top': exploreTop(); break;
    case 'clear-focus': clearFocus(); break;
    case 'open-charts': openInsights(true); closeMobilePanel(); break;
    case 'open-table': $('results').hidden = false; renderTable(); closeMobilePanel(); $('toggle-table').focus({preventScroll: true}); break;
    case 'clear-filter': clearFilter(id); break;
    case 'crumb-country': selectArea({...NO_SELECTION}); break;
    case 'crumb-province': { const p = M().provinceByAbbr.get(id); if (p) selectArea({province: p.index}); break; }
    case 'crumb-area': { const d = M().districtByCode.get(id); if (d) selectArea({district: d.index}); break; }
    case 'crumb-expand': { const ol = target.closest('.crumbs'); ol.classList.add('is-expanded'); target.setAttribute('aria-expanded', 'true'); ol.querySelector('.crumb:not(.crumb-more)')?.focus({preventScroll: true}); break; }
    default: break;
  }
}

/* ---------- selects (filter panel) ---------- */
function fillSelect(id, items, placeholder) {
  const s = $(id);
  s.replaceChildren();
  const o = document.createElement('option'); o.value = ''; o.textContent = placeholder; s.append(o);
  for (const [value, label] of items) { const x = document.createElement('option'); x.value = value; x.textContent = label; s.append(x); }
}
/** Areas in the reading order of the page's language (the option text stays the Thai name: the shell reads its English). */
const byName = (a, b) => (LANG === 'en' ? (a.nameEn || a.name).localeCompare(b.nameEn || b.name, 'en') : a.name.localeCompare(b.name, 'th'));
function syncAreaSelects() {
  const m = M(), p = province();
  $('province').value = p ? p.abbr : '';
  const dKey = `${state.sel.province}`;
  if ($('district').dataset.for !== dKey) {
    fillSelect('district', p ? m.districtsOf[p.index].map(i => m.districts[i]).sort(byName).map(d => [d.code, d.name]) : [], p ? `ทุก${districtNoun(p)}` : 'เลือกจังหวัดก่อน');
    $('district').dataset.for = dKey;
  }
  $('district').disabled = !p;
  $('district').value = state.sel.district >= 0 ? m.districts[state.sel.district].code : '';
  $('district-label').textContent = p ? districtNoun(p) : 'อำเภอ / เขต';
}

/* ---------- legend ---------- */
function renderLegend() {
  const c = state.compare, sub = state.subLevel;
  const steps = $('legend-steps');
  // Inside a district the map colours its subdistricts: the key reads their scale, and says “not known yet” with the
  // hatch where a subdistrict holds no listing while some listings of the district stand in none.
  const noun = sub ? subdistrictNoun(province()) : {province: 'จังหวัด', district: districtNoun(province())}[c?.childLevel] || 'พื้นที่';
  const classes = sub ? sub.classes : c?.classes;
  $('legend-title').textContent = `${noun} · ${METRICS.count.legend}`;      // “จังหวัด · ยอดรายการของพื้นที่”
  if (!classes || !classes.classes.length) steps.innerHTML = `<span class="hint">${esc(`ไม่มี${noun}ที่มีรายการในตัวกรองนี้`)}</span>`;
  else {
    const zero = !classes.zeroCount ? '' : sub?.lost
      ? `<span class="legend-step" title="${esc(`${noun}ที่ยังไม่พบรายการ ขณะที่บางรายการยังระบุ${noun}ไม่ได้`)}"><i class="legend-unknown" aria-hidden="true"></i><span>ยังไม่ทราบ</span></span>`
      : `<span class="legend-step" title="${esc(`${noun}ที่ไม่พบรายการในตัวกรองนี้`)}"><i class="legend-zero" aria-hidden="true"></i><span>0</span></span>`;
    steps.innerHTML = rampHTML(classes, {unit: 'รายการ', what: noun}) + zero;
    $('legend-areas').title = 'ยอดของพื้นที่ ไล่สี 41 ขั้นของ LDS ตามลำดับค่า สีเดียวกันทั้งสองธีม ไม่นับรายการที่อาจซ้ำ';
  }
  document.querySelector('.map-panel').classList.toggle('is-3d', state.view3d);
}

/* ---------- charts ---------- */
let chartDispose = null;
function drawChart() {
  if (!state.model) return;
  chartDispose?.(); chartDispose = null;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-selected', String(b.dataset.view === state.view));
  $('chart').setAttribute('aria-labelledby', 'tab-' + state.view);
  const c = state.compare || comparisonModel();
  const noun = {province: 'จังหวัด', district: districtNoun(province())}[c.childLevel] || 'พื้นที่';
  $('insight-title').textContent = `เปรียบเทียบ${noun}`;
  $('chart-scope').innerHTML = `<span class="data-number">${num(tally(areaRows(state.filtered, c.cmpSel)).total)}</span> <span>${esc(`รายการใน${levelNouns(M(), c.cmpSel).areaName}`)}</span>`;
  if ($('insight-content').hidden) return;
  chartDispose = renderInsightChart({elementId: 'chart', view: state.view, theme: theme(), model: M(), rows: state.filtered, compareSel: c.cmpSel,
    selectedIndex: state.sel.district >= 0 ? state.sel.district : -1, childNoun: noun,
    unplacedLabel: levelOf(c.cmpSel) === 'country' ? 'รายการยังไม่ระบุจังหวัด' : `รายการที่ทะเบียนวิจัยไม่ระบุ${noun}ที่จับคู่ได้`}, selection => {
    if (selection.type === 'area') selectAreaByLevel(selection.level, selection.index, {fromMap: true});
  });
}

function openInsights(open) {
  $('insight-content').hidden = !open;
  $('insights').classList.toggle('is-collapsed', !open);
  $('toggle-insights').setAttribute('aria-expanded', String(open));
  $('toggle-insights').textContent = open ? 'ย่อกราฟ' : 'เปิดกราฟ';
  requestAnimationFrame(() => { syncBottomPanel(); drawChart(); });
}

function syncBottomPanel() {
  document.documentElement.style.setProperty('--bottom-panel-height', `${$('insights').getBoundingClientRect().height}px`);
  state.pins?.layout();
  state.labels?.layout();
}

/* ---------- table ---------- */
/** The table of listings. It is drawn only while it is open: ordering the whole register by name is work a reader
 * who never opens the table should not wait for. */
function renderTable() {
  if ($('results').hidden) return;
  const m = M(), pageSize = 25, start = state.page * pageSize;
  const ordered = renderTable.source === state.rows ? renderTable.ordered : (renderTable.ordered = listOrder(m, state.rows));
  renderTable.source = state.rows;
  const rs = ordered.slice(start, start + pageSize);
  $('result-rows').innerHTML = rs.map(r => {
    const src = m.sources[r.s], point = hasPoint(r) ? m.points[r.point] : null;
    const where = placeLine(m, r);
    return `<tr><td><button type="button" class="row-name" data-id="${esc(r.key)}">${esc(r.name)}</button><small>${esc(m.kinds[r.k].th)}</small></td>
      <td title="${esc(m.groups[r.g].th)}"><i class="category-swatch group-${esc(r.group)}" aria-hidden="true"></i> <span>${esc(m.groups[r.g].shortTh)}</span></td>
      <td>${where.map(w => `<span>${esc(w)}</span>`).join(' · ')}</td>
      <td>${statusPill(m.status[r.st])}${r.inTotals ? '' : '<br><small>ไม่นับรวมในยอดพื้นที่</small>'}</td>
      <td>${point ? `<small>${esc(point.selected ? 'จุดที่ทะเบียนวิจัยเลือก' : 'ตำแหน่งยังไม่ยืนยัน')}</small>${point.byName ? '<br><small>พบจากชื่อบนแผนที่</small>' : ''}` : '<small>ยังไม่มีจุด</small>'}</td>
      <td class="links"><span>${esc(src.th)}</span><small>${esc(src.asOfTh)}</small></td></tr>`;
  }).join('') || '<tr><td colspan="6">ไม่พบรายการตามตัวกรอง</td></tr>';
  $('page-label').textContent = state.rows.length ? `${num(start + 1)}–${num(Math.min(start + pageSize, state.rows.length))} / ${num(state.rows.length)}` : '0';
  $('prev-page').disabled = state.page === 0;
  $('next-page').disabled = start + pageSize >= state.rows.length;
  for (const b of $('result-rows').querySelectorAll('[data-id]')) b.onclick = () => { selectPlace(b.dataset.id); $('panel').scrollTop = 0; };
}

/* ---------- map ---------- */
function cameraPadding({sheet = $('panel').classList.contains('is-open')} = {}) {
  const height = $('map').clientHeight, panel = $('insights').getBoundingClientRect().height;
  const edge = Math.min(48, Math.max(12, (height - panel) / 6));
  const mapTop = $('map').getBoundingClientRect().top, toolbar = document.querySelector('.map-toolbar').getBoundingClientRect();
  const aha = $('map-aha'), legend = $('map-legend');
  const chromeTop = !aha.hidden && aha.offsetHeight ? aha.getBoundingClientRect().top : legend.offsetHeight ? legend.getBoundingClientRect().top : null;
  let bottom = chromeTop != null ? height - (chromeTop - mapTop) + 12 : panel + edge;
  if (mobilePortrait() && sheet) bottom = Math.max(bottom, Math.round(window.innerHeight * 0.64) - (window.innerHeight - height - mapTop) + 8);
  return {top: Math.max(edge, toolbar.bottom - mapTop + 12), left: edge, right: edge, bottom: Math.min(height * 0.7, bottom)};
}
function pitchedPadding() {
  const mapTop = $('map').getBoundingClientRect().top, toolbar = document.querySelector('.map-toolbar').getBoundingClientRect();
  return {top: Math.round(toolbar.bottom - mapTop + 12), bottom: Math.round($('insights').getBoundingClientRect().height + 40), left: 24, right: 24};
}

/** Bounding box of the current area: subdistrict, district, province, or the country. */
function currentBBox() {
  const m = M(), lvl = level(), sub = openSub();
  if (sub) { const b = areaBounds(sub); if (b) return [b[0][0], b[0][1], b[1][0], b[1][1]]; }
  if (lvl === 'district' || lvl === 'subdistrict') return m.districts[state.sel.district].bbox;
  if (lvl === 'province') return m.provinces[state.sel.province].bbox;
  return THAILAND;
}

/** At most 400 of a list of points, evenly taken. */
const thin = pts => { const step = Math.max(1, Math.ceil(pts.length / 400)); return pts.filter((_, i) => i % step === 0); };
/** Outline vertices of the open subdistrict or district (thinned to ≤ 400), so a pitched fit frames the shape, not its bounding box. */
function currentOutline() {
  const sub = openSub();
  if (sub) return thin(areaPoints(sub));
  if (state.sel.district < 0) return null;
  const f = provinceGeoNow(province().code)?.districts.get(M().districts[state.sel.district].code);
  if (!f?.geometry) return null;
  const pts = [];
  const walk = v => { if (typeof v[0] === 'number') pts.push([v[0], v[1]]); else v.forEach(walk); };
  walk(f.geometry.coordinates);
  return thin(pts);
}

function fitBBox(bbox, {instant = false, points = null, maxZoom = 16} = {}) {
  if (!state.loaded || !bbox) return;
  const wide = bbox[2] - bbox[0] > 0.3 || bbox[3] - bbox[1] > 0.3;
  // An area on a phone is read in plan.
  const preset = wide || mobilePortrait() ? 'plan' : cameraPreset();
  const pitched = preset !== 'plan';
  const b = new maplibregl.LngLatBounds([bbox[0], bbox[1]], [bbox[2], bbox[3]]);
  fitPitched(state.map, b, {preset, padding: pitched ? pitchedPadding() : cameraPadding(), maxZoom, minZoom: 4, animate: animate() && !instant,
    shift: mobilePortrait() ? -0.08 : null, points: pitched && points?.length ? points : null});
}

/** The footprints of the building(s) the map ties to a listing (js/shell/venue-campus.js features()); [] while none is read. */
function buildingRingsOf(r) {
  return (state.buildings?.features?.() || []).filter(f => (f.properties?.place_ids || []).includes(r.key)).map(f => f.geometry?.coordinates?.[0]).filter(Boolean);
}
/** The free box of the map for an opened listing; on a phone the strip above the reading sheet, open or about to open. */
const placePadding = () => (mobilePortrait() || !state.view3d ? cameraPadding({sheet: true}) : pitchedPadding());
/**
 * The camera of an opened listing with a point (at the owner's request): seen from above with the family camera's
 * `model` preset, fitted to its grounds with a margin, else to the building at its pin with what stands round it, never
 * closer than zoom 16.5 (js/grounds.js PLACE_VIEW, placeFrame). Never the eye-level view.
 */
function fitOpenPlace(r, {instant = false} = {}) {
  const grounds = openGrounds();
  const frame = placeFrame({point: [r.lon, r.lat], grounds, rings: grounds ? [] : buildingRingsOf(r)});
  if (!frame) return;
  fitPlace(state.map, frame, {view3d: state.view3d, padding: placePadding(), animate: animate() && !instant});
  state.placeFit = {key: r.key, target: frame.target, moved: false};
}
/**
 * The building of the opened listing is read after the camera has gone to its point. The camera moves a second time
 * only when a part of that building stands outside the free box (a building larger than the view), and never after
 * the reader has moved the map.
 */
function refitToBuilding() {
  const fit = state.placeFit, r = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  if (!fit || !r || fit.key !== r.key || fit.target !== 'point' || fit.moved || !state.loaded) return;
  if (state.map.isMoving()) { state.map.once('moveend', refitToBuilding); return; }
  const rings = buildingRingsOf(r);
  if (!rings.length) return;
  fit.target = 'building';
  const pad = placePadding(), box = $('map').getBoundingClientRect();
  const inView = rings.every(ring => ring.every(p => { const q = state.map.project(p); return q.x >= pad.left && q.x <= box.width - pad.right && q.y >= pad.top && q.y <= box.height - pad.bottom; }));
  if (!inView) fitOpenPlace(r);
}

function fitCurrent({instant = false} = {}) {
  if (state.panel.mode === 'place') {
    const r = rowByKey(state.panel.id);
    // A listing with a point is seen from above: its grounds, or its building. One without is shown by the area the register states.
    if (r && hasPoint(r)) { fitOpenPlace(r, {instant}); return; }
  }
  state.placeFit = null;
  if (state.sel.district >= 0 && !provinceGeoNow(province().code)) state.pendingFit = true;
  if (state.sel.sub && !openSub()) state.pendingFit = true;
  fitBBox(currentBBox(), {instant, points: currentOutline()});
}

/** Area features for the two choropleth layers at the current selection. */
function areaLayerModel() {
  const m = M(), lvl = level(), c = state.compare, show = state.showAreas;
  const byChild = new Map(c.items.map(i => [i.index, i]));
  const g = province() ? provinceGeoNow(province().code) : null;
  const provinces = (state.provinceGeo?.features || []).map(f => {
    const p = m.provinceByCode.get(f.id || f.properties.code);
    if (!p) return null;
    const item = c.childLevel === 'province' ? byChild.get(p.index) : null;
    return {feature: f, index: p.index, key: p.code, name: p.name,
      fill: item?.fill, filled: show && item ? item.coloured : false, zero: item?.state === 'measured_zero',
      quiet: item ? item.quiet : true, selected: p.index === state.sel.province, outlined: true};
  }).filter(Boolean);
  const districts = g && lvl !== 'country' ? m.districtsOf[state.sel.province].map(i => {
    const d = m.districts[i], f = g.districts.get(d.code);
    if (!f) return null;
    const item = c.childLevel === 'district' ? byChild.get(i) : null;
    // The open district gives way to its subdistricts once they are drawn: two colours never lie on one place.
    const yields = i === state.sel.district && Boolean(state.subLevel);
    return {feature: f, index: i, key: d.code, name: d.name, fill: item?.fill, filled: !yields && show && item ? item.coloured : false, zero: !yields && item?.state === 'measured_zero',
      quiet: item ? item.quiet : i !== state.sel.district, selected: i === state.sel.district, outlined: true};
  }).filter(Boolean) : [];
  return {province: provinces, district: districts};
}

/** The labels of the map: only the areas that hold a listing under the filters, and the selected area (hierarchy.js
 * labelledAreas). An area at zero keeps its colour on the map and gets no label. */
function labelModel() {
  const c = state.compare;
  // Inside a district the chips of its subdistricts carry the names and the figures (js/shell/subareas.js).
  if (state.subLevel) return [];
  return labelledAreas(c.items).map(i => ({index: i.index, level: i.level, key: i.key, name: i.name, center: i.area.label, valueLabel: num(i.count),
    aria: `${i.name} · ${num(i.count)} รายการ · กดเพื่อดูพื้นที่นี้`, state: i.state, quiet: i.quiet, selected: i.selected, rank: i.rank}));
}

function updatePins() {
  if (!state.pins || !state.map) return;
  const map = state.map;
  if (map.getZoom() < PIN_MIN_ZOOM) { state.pins.update([]); return; }
  const b = map.getBounds(), padX = (b.getEast() - b.getWest()) * 0.15, padY = (b.getNorth() - b.getSouth()) * 0.15;
  const w = b.getWest() - padX, e = b.getEast() + padX, s = b.getSouth() - padY, n = b.getNorth() + padY;
  const c = map.getCenter();
  let inView = state.filtered.filter(r => hasPoint(r) && r.lon >= w && r.lon <= e && r.lat >= s && r.lat <= n);
  if (inView.length > MAX_PINS) inView = inView.map(r => [r, (r.lon - c.lng) ** 2 + (r.lat - c.lat) ** 2]).sort((a, z) => a[1] - z[1]).slice(0, MAX_PINS).map(x => x[0]);
  const selected = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  if (selected && hasPoint(selected) && !inView.includes(selected)) inView.push(selected);
  state.pins.update(inView);
  state.pins.select(selected?.key || '');
}

/* ---------- the open listing's building and the grounds (js/shell/venue-campus.js, js/grounds.js) ---------- */
/**
 * The open listing as the shared finder reads it: its point, and — when it has grounds — one interior point per
 * building of the basemap that stands in them, so those light up as the place's buildings (no nearest building is
 * guessed for a place with grounds). A listing without grounds: the building its point stands in, else the nearest
 * within the shared reach, else none.
 */
function openPlaceForBuildings() {
  const r = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  if (!r || !hasPoint(r)) return [];
  const grounds = openGrounds();
  const place = {id: r.key, lon: r.lon, lat: r.lat, province: M().provinces[r.p]?.abbr || '', rowIds: [r.key], label: r.name};
  if (!grounds) return [place];
  if (state.groundsPointsFor !== r.key) { state.groundsPointsFor = r.key; state.groundsPoints = []; }
  let features = [];
  try { if (state.map.getZoom() >= GROUNDS_MIN_ZOOM) features = state.map.querySourceFeatures(SOURCE_ID, {sourceLayer: 'building'}) || []; } catch { /* the style is changing */ }
  const found = buildingPointsIn(grounds, features);
  // Tiles leave the view as the camera settles: the buildings already found stay found.
  if (found.length >= state.groundsPoints.length) state.groundsPoints = found;
  return [{...place, reachM: 0, ...(state.groundsPoints.length ? {points: state.groundsPoints, how: 'grounds'} : {})}];
}
/** The marker of the open listing stands on the roof of the building its point is in; elsewhere it keeps its point. */
function roofOf(r) {
  if (state.panel.mode !== 'place' || state.panel.id !== r.key || !state.view3d || !state.buildings) return null;
  const s = state.buildings.stateOf(r.key);
  return s?.how === 'inside' ? state.buildings.anchorOf(r.key) : null;
}
/** The ring round the open listing's point lies on the ground: not drawn while its marker stands on the roof. */
function syncRing() {
  const open = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  state.places?.select(open && hasPoint(open) && !roofOf(open) ? open.key : '');
}
/** The finder found, lost or finished a building: the line of the panel and the marker follow. */
function onBuildings() {
  syncPlaceLines();
  syncRing();
  updateMassing();
  state.pins?.layout();
  refitToBuilding();
}
/** The quiet outlines: the grounds of the listings in view, from the zoom where they are larger than a pin. */
function updateGrounds() {
  if (!state.groundsLayer || !state.map) return;
  const map = state.map, zoom = map.getZoom(), open = openGrounds();
  document.querySelector('.map-panel').classList.toggle('is-grounds-zoom', zoom >= GROUNDS_MIN_ZOOM);
  let quiet = [];
  if (zoom >= GROUNDS_MIN_ZOOM) {
    const b = map.getBounds(), box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const inView = state.filtered.filter(r => r.hasGrounds && r.lon >= box[0] && r.lon <= box[2] && r.lat >= box[1] && r.lat <= box[3]);
    const list = [];
    for (const file of new Set(inView.map(groundsFile))) askGrounds(file);
    for (const r of inView) { const g = groundsNow(groundsFile(r), r.key); if (g) list.push(g); }
    quiet = groundsInView(list, box, zoom);
  }
  state.groundsLayer.update({open, quiet});
}

/** The places whose buildings are coloured: those that pass the filters, while none is open. The grey buildings leave them out. */
const litPlaces = v => (state.panel.mode === 'place' ? [] : state.filtered.filter(r => r.lon >= v.west && r.lon <= v.east && r.lat >= v.south && r.lat <= v.north && hasPoint(r)).map(r => ({id: r.key, lon: r.lon, lat: r.lat, province: M().provinces[r.p]?.abbr || ''})));
const litRings = () => state.lit?.rings() || [];
function updateMapLayers() {
  if (!state.loaded) return;
  state.lit?.update();
  if (state.placesDirty) { state.places?.update(state.filtered); state.placesDirty = false; }
  state.places?.setFocus(state.focus);
  const open = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null;
  state.areas?.update(areaLayerModel());
  // The subdistricts of the open district: filled by their area totals; with a subdistrict open only that one keeps
  // its colour; with a listing open only the outlines stay, so its building and its grounds read.
  const sub = state.subLevel;
  state.subLayers?.update(sub && state.showAreas ? {areas: sub.areas, countOf: sub.n, colorOf: sub.colorOf, unplaced: sub.lost, selected: state.sel.sub,
    fill: open ? false : state.sel.sub ? code => code === state.sel.sub : true, chips: !open, frame: false, unit: unitWord()} : {areas: []});
  const childLevel = state.compare.childLevel;
  state.labels?.update(state.showAreas ? labelModel() : [], {minZoom: 0, maxZoom: LABEL_MAX_ZOOM[childLevel] ?? 16, detailZoom: FILL_MAX_ZOOM[childLevel] ?? 14.5});
  updatePins();
  // The open listing's building: the one its point stands in, the nearest within reach, or the buildings of its
  // grounds; `none` is said plainly in the panel. The finder leaves the listing's own point where it is.
  state.buildings?.update({places: openPlaceForBuildings()});
  syncRing();
  updateGrounds();
  syncPlaceLines();
  updateMassing();
}
/**
 * The grey buildings: context, nothing here says a listing occupies one. The neighbours of an opened listing, its grounds
 * included, are solid and rounded like its own buildings (js/look.js), which are left out of them.
 */
function updateMassing() {
  if (!state.massing || !state.map) return;
  const open = state.panel.mode === 'place' ? rowByKey(state.panel.id) : null, at = open && hasPoint(open) ? [[open.lon, open.lat]] : [], [w, s, e, n] = (at.length && openGrounds()?.bbox) || [];
  const round = LOOK.around(Number.isFinite(w) ? [...at, [w, s], [e, n]] : at);
  // Seen from above: what hides the grounds, or the building of a listing without them, is see-through (js/massing.js hidersOf).
  const grounds = at.length ? openGrounds() : null, seen = grounds ? grounds.rings.map(polygon => ({ring: polygon[0], height: 0, own: true}))
    : at.length ? (state.buildings?.features() || []).map(f => ({ring: f.geometry.coordinates[0], height: f.properties.display_height_m})) : [];
  state.massing.setScene(seen.length && state.view3d ? 'ground' : 'default', seen);
  state.massing.update({regions: round ? [round] : [], hosts: round ? state.buildings?.rings() || [] : [], anchors: at, enabled: true, city: state.view3d, zoom: state.map.getZoom(), latitude: state.map.getCenter().lat})?.catch(e => console.warn('Massing', e));
}

function installMapLayers() {
  const map = state.map;
  state.loaded = true;
  state.parts.follow(state.map);
  // MapLibre 5.6.2 can throw in its tile cover when a pitched camera zooms out through 13–14 (js/shell/maplibre-guard.js).
  guardRetainedTiles(map, maplibregl.getVersion?.());
  const palette = basemapPalette(theme());
  // Points first: their click handler must win over the area under a dot.
  state.places = installPlacesLayer(map, {onSelect: key => selectPlace(key, {fly: false, showPopup: true, fromPin: true})});
  // While nothing is open, the places of a close view stand in their buildings (js/shell/lit-places.js).
  try { state.lit = installLitPlaces(map, {places: litPlaces, fetchJSON, scene: LOOK, beforeId: MASSING_BEFORE, onChange: () => updateMapLayers(), onSelect: ({id}) => selectPlace(id, {fly: false, showPopup: true, fromPin: true}), legend: document.querySelector('#map-legend .legend-marks')}); }
  catch (e) { state.lit = null; console.warn('Place buildings unavailable', e); }
  // Then the subdistricts of the open district (js/shell/subareas.js): a press on one wins over the district under
  // it, never over a dot. Their fills lie under the roads, their outlines under the points.
  state.subLayers = installSubareaLayers(map, {beforeId: firstLineLayerId(map), lineBeforeId: PLACE_LAYERS.context, container: $('map'), lang: LANG,
    accept: event => !event.originalEvent?.__citymeterHandled,
    onPick: (code, event) => { if (event?.originalEvent) event.originalEvent.__citymeterHandled = true; selectSub(code, {fromMap: true}); }});
  // The open listing's building in the map's active colour (js/shell/venue-campus.js). No mall sites are read: a
  // place of worship beside a mall is not the mall. Drawn before the grey buildings: a see-through one writes its depth, so
  // what is drawn after it and stands behind it would be lost (js/shell/scene.js).
  state.buildings = installPlaceBuildings(map, {fetchJSON, beforeId: MASSING_BEFORE, scene: LOOK, locateSites: false, onChange: onBuildings,
    onError: e => console.warn('Buildings unavailable', e?.message || e),
    colors: () => ({fill: cssVar('--map-active-layer'), near: cssVar('--map-selected-stroke')})});
  state.groundsLayer = installGroundsLayer(map, {beforeId: PLACE_LAYERS.context});
  state.massing = installMassing(map, {
    beforeId: MASSING_BEFORE, colors: {quiet: palette.massingQuiet, focus: palette.massingFocus, ground: palette.ground},
    tileUrl: t => (state.tileTemplate ? state.tileTemplate.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y) : ''),
    onResult: result => { $('map-status').dataset.massing = `${result.features || 0}`; },
  });
  state.areas = installAreaLayers(map, {linesBefore: PLACE_LAYERS.context, onSelect: (lvl, index) => selectAreaByLevel(lvl, index, {fromMap: true})});
  state.placesDirty = true;
  updateMapLayers();
  if (!state.initialCameraDone) { state.initialCameraDone = true; fitCurrent({instant: true}); }
}

/**
 * The map's attribution (OpenStreetMap, OpenMapTiles) must stay readable on a phone, as in the other demos of the
 * family:
 * - the live heights of the attribution and of the key are --attrib-height and --legend-height on .map-panel;
 * - where the key would stand over the attribution — open on load until the map is first moved, or folded to its
 *   button on a narrow screen — the key and the finding stand above it (.is-key-lifted);
 * - where the strip of map between the toolbar and the tray cannot hold the finding, the key and the attribution
 *   together (the chart open), the finding gives way (.is-crowded): the panel states it too.
 * Measured once a frame, outside the observer's own callback: hiding the finding changes a size it observes.
 */
function trackAttribution(map) {
  const panel = map.getContainer().closest('.map-panel');
  if (!panel || typeof ResizeObserver !== 'function') return null;
  const attribution = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
  const legend = $('map-legend'), aha = $('map-aha'), tray = $('insights'), toolbar = panel.querySelector('.map-toolbar');
  let ahaHeight = 0, frame = 0;
  const set = () => {
    frame = 0;
    const phone = mobilePortrait();
    const a = attribution?.getClientRects().length ? attribution.getBoundingClientRect() : null;
    const k = legend?.getClientRects().length ? legend.getBoundingClientRect() : null;
    const attribHeight = a ? Math.ceil(a.height) : 0, legendHeight = k ? Math.ceil(k.height) : 0;
    panel.style.setProperty('--attrib-height', `${attribHeight}px`);
    panel.style.setProperty('--legend-height', `${legendHeight}px`);
    const lifted = phone && Boolean(a && k) && k.right > a.left - 4;        // side by side they need no lift
    panel.classList.toggle('is-key-lifted', lifted);
    if (!aha || !tray || !toolbar) return;
    if (aha.offsetHeight) ahaHeight = aha.offsetHeight;                      // kept while the finding is out of the way
    const room = tray.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom;
    const need = 8 + ahaHeight + 8 + legendHeight + (lifted ? attribHeight + 14 : 8);
    panel.classList.toggle('is-crowded', phone && ahaHeight > 0 && need > room);
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(set); };
  const observer = new ResizeObserver(schedule);
  for (const element of [attribution, legend, aha, tray, toolbar]) if (element) observer.observe(element);
  window.addEventListener('resize', schedule);
  set();
  return observer;
}

function mapStatus() {
  const n = tally(state.filtered);
  $('map-status').innerHTML = `<span class="data-number">${num(n.placed)}</span> <span>รายการมีจุดบนแผนที่</span> · <span class="data-number">${num(n.listings)}</span> <span>รายการที่ตรงตัวกรอง</span>`;
}

function initMap() {
  if (!window.maplibregl) throw new Error('Map library is unavailable');
  try {
    state.mapTheme = theme();
    state.map = new maplibregl.Map({container: 'map', pixelRatio: budgetPixelRatio(mapBudget()), maxTileCacheZoomLevels: mapBudget().cacheZoomLevels, bounds: THAILAND, fitBoundsOptions: {padding: 24}, pitch: 0, maxPitch: 85, attributionControl: {compact: true}, style: buildMapStyle(state.mapTheme)});
    state.map.addControl(new maplibregl.NavigationControl({showCompass: true, visualizePitch: true}), 'top-right');
    state.attribObserver = trackAttribution(state.map);
    state.labels = installAreaLabels(state.map, $('map'), {onSelect: (lvl, index) => selectAreaByLevel(lvl, index, {fromMap: true}), reservedBottom: bottomSpace});
    state.pins = installPlacePins(state.map, $('map'), {
      reservedBottom: bottomSpace, describe: describeRow, roofOf,
      onSelect: r => selectPlace(r.key, {fly: false, showPopup: true, fromPin: true}),
      onLayout: mapStatus,
    });
    let pinTimer = 0;
    state.map.on('moveend', () => { clearTimeout(pinTimer); pinTimer = setTimeout(() => { updatePins(); if (state.loaded) { updateMassingOnMove(); updateGrounds(); lookAgainAtGrounds(); syncPlaceLines(); } }, 80); });
    // The buildings of an open listing's grounds are read from the basemap's tiles: when more of them arrive, look again.
    state.map.on('idle', () => { if (state.loaded) lookAgainAtGrounds(); });
    state.map.on('movestart', e => { if (e.originalEvent && state.placeFit) state.placeFit.moved = true; });
    state.map.on('style.load', installMapLayers);
    state.map.on('error', e => console.warn('Map resource', e.error?.message || e));
    // A lost WebGL context (a phone under memory pressure): say so and reload once, lean (js/shell/maplibre-guard.js).
    reloadOnContextLoss(state.map);
    // The same TileJSON MapLibre reads gives the tile template for the focus massing decoder.
    fetch(TILEJSON_URL).then(r => r.json()).then(j => { state.tileTemplate = j.tiles?.[0] || ''; if (state.loaded) updateMapLayers(); }).catch(e => { partial('basemap'); console.warn('TileJSON', e); });
  } catch (e) {
    state.loaded = false; state.initialCameraDone = false;
    for (const cleanup of [() => state.pins?.dispose(), () => state.labels?.dispose(), () => state.places?.dispose(), () => state.areas?.dispose(), () => state.massing?.dispose(),
      () => state.subLayers?.dispose(), () => state.buildings?.dispose(), () => state.groundsLayer?.dispose(), () => state.map?.remove()]) { try { cleanup(); } catch (err) { console.warn('Map cleanup', err); } }
    state.map = null; state.pins = null; state.labels = null; state.places = null; state.areas = null; state.massing = null; state.subLayers = null; state.buildings = null; state.groundsLayer = null;
    throw e;
  }
}
function updateMassingOnMove() {
  state.massing?.update({zoom: state.map.getZoom(), latitude: state.map.getCenter().lat})?.catch(() => {});
}
/** More of the basemap is here: the buildings in the open listing's grounds are counted again (the same list changes nothing). */
function lookAgainAtGrounds() {
  if (state.panel.mode !== 'place' || !state.buildings || !openGrounds()) return;
  const before = state.groundsPoints.length;
  const places = openPlaceForBuildings();
  if (state.groundsPoints.length !== before) { state.buildings.update({places}); syncPlaceLines(); }
}

async function startMap() {
  const el = $('map-failure');
  // The places in view are drawn on their exact points: they come while the map's own code does.
  const near = lookInto();
  try { await loadMapLibrary(); await forParts(near); el.hidden = true; state.mapFailed = false; initMap(); }
  catch (e) {
    state.mapFailed = true;
    syncPlaceLines();
    el.hidden = false;
    el.innerHTML = `<p>โหลดแผนที่ไม่สำเร็จ ข้อมูล ตาราง และกราฟยังใช้งานได้</p><p class="hint" translate="no">${esc(e.message || '')}</p><button type="button" class="btn">ลองโหลดแผนที่ใหม่</button>`;
    el.querySelector('button').onclick = event => { event.target.disabled = true; startMap(); };
    console.warn(e);
  }
}

function toggle3d() {
  state.view3d = !state.view3d;
  $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
  renderLegend();
  updateMapLayers();
  if (state.map) {
    applyPreset(state.map, state.view3d && state.map.getZoom() >= 11 ? cameraPreset() : 'plan', {animate: animate()});
    state.lastPreset = cameraPreset();
  }
  saveURL();
}

/* ---------- mobile sheet ---------- */
function openMobilePanel() {
  if (!mobilePortrait()) return;
  $('panel').classList.add('is-open');
  $('mobile-panel').setAttribute('aria-expanded', 'true');
  $('map-aha').hidden = true;
}
function closeMobilePanel() {
  const wasOpen = $('panel').classList.contains('is-open');
  $('panel').classList.remove('is-open');
  $('mobile-panel').setAttribute('aria-expanded', 'false');
  if (mobilePortrait()) {
    $('mobile-panel').focus({preventScroll: true});
    if (state.panel.mode === 'overview') renderPanel();
    if (wasOpen && state.loaded) fitCurrent();
    updateMapLayers();
  }
}

/* ---------- data loading ---------- */
function validProvinceFrames(value) {
  if (value?.type !== 'FeatureCollection' || !Array.isArray(value.features)) return false;
  return value.features.every(f => f?.type === 'Feature' && (f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon') && M().provinceByCode.has(f.id || f.properties?.code));
}

/** Browser back / forward (citymeter-shell): show the level the restored address names. */
function restoreFromHistory() {
  for (const k of FIELDS) state.filters[k] = '';
  Object.assign(state, {sel: {...NO_SELECTION}, view: 'ranking', focusKeys: [], autoFocus: true, panel: {mode: 'overview', id: ''}, history: [], t: ''});
  restoreFromURL();
  if (waitFor(openRows(), restoreFromHistory)) return;
  state.popup?.remove(); state.popup = null;
  $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
  update({fit: true});
}

function wireEvents() {
  let timer;
  for (const f of FIELDS) $(f).addEventListener(f === 'search' ? 'input' : 'change', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.filters[f] = $(f).value.trim ? $(f).value.trim() : $(f).value;
      if (state.panel.mode === 'place') { state.panel = areaPanel(); state.history = []; }
      update({fit: false});
    }, f === 'search' ? 200 : 0);
  });
  $('province').addEventListener('change', () => { const p = M().provinceByAbbr.get($('province').value); selectArea(p ? {province: p.index} : {...NO_SELECTION}); });
  $('district').addEventListener('change', () => { const d = M().districtByCode.get($('district').value); selectArea(d ? {district: d.index} : {province: state.sel.province}); });
  $('filters').addEventListener('reset', () => setTimeout(() => { for (const k of FIELDS) state.filters[k] = ''; selectArea({...NO_SELECTION}); }, 0));
  $('filters').addEventListener('submit', e => e.preventDefault());
  for (const id of ['panel-view', 'filter-chips', 'map-aha', 'crumbs']) $(id).addEventListener('click', onPanelAction);

  const tabs = [...document.querySelectorAll('[data-view]')];
  tabs.forEach((b, i) => {
    b.onclick = () => { state.view = b.dataset.view; drawChart(); saveURL(); };
    b.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      const j = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[j].focus(); tabs[j].click();
    });
  });

  $('fit-map').onclick = () => fitCurrent();
  $('country-map').onclick = () => selectArea({...NO_SELECTION});
  $('bangkok-map').onclick = () => { const p = M().provinceByCode.get('10'); selectArea({province: p.index}); };
  $('toggle-3d').onclick = toggle3d;
  $('toggle-areas').onclick = () => { state.showAreas = !state.showAreas; $('toggle-areas').setAttribute('aria-pressed', String(state.showAreas)); updateMapLayers(); };
  $('mobile-panel').onclick = () => { $('panel').classList.contains('is-open') ? closeMobilePanel() : openMobilePanel(); };
  $('close-mobile-panel').onclick = closeMobilePanel;
  document.querySelector('.skip').onclick = () => { openMobilePanel(); $('dataset-title').focus(); };
  $('toggle-insights').onclick = () => openInsights($('insight-content').hidden);
  if (typeof ResizeObserver === 'function') new ResizeObserver(syncBottomPanel).observe($('insights')); else window.addEventListener('resize', syncBottomPanel);
  $('open-table').onclick = () => { $('results').hidden = false; renderTable(); closeMobilePanel(); $('toggle-table').focus(); };
  $('toggle-table').onclick = () => { $('results').hidden = true; $('open-table').focus(); };
  $('prev-page').onclick = () => { state.page--; renderTable(); };
  $('next-page').onclick = () => { state.page++; renderTable(); };
  $('theme').onchange = applyTheme;
  const colorMedia = matchMedia('(prefers-color-scheme: dark)');
  const onColorChange = () => { if ($('theme').value === 'auto') applyTheme(); };
  if (colorMedia.addEventListener) colorMedia.addEventListener('change', onColorChange); else colorMedia.addListener(onColorChange);
  matchMedia('(max-width: 760px) and (orientation: portrait)').addEventListener?.('change', () => { if (!mobilePortrait()) $('panel').classList.remove('is-open'); renderPanel(); });
}

/**
 * A part of the data that did not load is said on the page (citymeter-shell, js/shell/launch.js `citymeter:partial`):
 * what is missing and what that does to the result on screen, with a reload that keeps the address. The words live
 * here, by file: [Thai name, Thai effect, English name, English effect].
 */
const PARTIAL = {
  'parts': ['จุดละเอียดของบางจังหวัด', 'จุดของจังหวัดนั้นอาจคลาดได้ราวหนึ่งกิโลเมตร ชื่อและจำนวนยังใช้ได้', 'Exact points of some provinces', 'Points there may be off by about a kilometre; names and counts still hold'],
  'data/geo/provinces.json': ['กรอบจังหวัด', 'แผนที่ไม่แสดงขอบจังหวัด ตัวเลขในแผงและตารางยังครบ', 'Province outlines', 'The map shows no province outlines; the panel and the table are complete'],
  'basemap': ['แผนที่ฐาน', 'ถนน แหล่งน้ำ และอาคารพื้นหลังอาจไม่แสดง ข้อมูลในแผงและตารางยังใช้ได้', 'Basemap', 'Roads, water and background buildings may be missing; the panel and the table still work'],
  'trend': ['กราฟบริบทของพื้นที่', 'ไม่แสดงกราฟบริบทของพื้นที่ ตัวเลขรายการและแผนที่ยังใช้ได้', 'Area context chart', 'The area context chart is not shown; the listing figures and the map still work'],
  'subareas': ['ขอบเขตตำบลและแขวง', 'หน้านี้แสดงได้ถึงระดับอำเภอหรือเขต ตัวเลขของอำเภอและจังหวัดยังครบ', 'Subdistrict outlines', 'The page goes down to the district only; the figures of districts and provinces are complete'],
  'grounds': ['ขอบเขตบริเวณของสถานที่', 'แผนที่ไม่แสดงขอบเขตบริเวณและขนาด จุดและรายการยังใช้ได้', 'Outlines of grounds', 'The map shows no grounds and no sizes; the points and the listings still work'],
};
function partial(key) {
  const words = PARTIAL[key];
  if (!words || typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('citymeter:partial', {detail: {id: key, label: words[0], effect: words[1], labelEn: words[2], effectEn: words[3]}}));
}

async function init() {
  try {
    const resources = ['data/places.json', 'data/areas.json', 'data/geo/provinces.json'];
    const results = await Promise.allSettled(resources.map(r => fetchJSON(r)));
    for (const i of [0, 1]) if (results[i].status === 'rejected') throw results[i].reason;
    // A file that did not load is said on the page.
    resources.forEach((r, i) => { if (results[i].status === 'rejected') partial(r); });
    [state.raw, state.rawAreas] = [results[0].value, results[1].value];
    state.parts = openParts(state.raw, {fetchJSON, onChange: onParts, onError: e => { partial('parts'); console.warn('Part of the register unavailable', e?.message || e); }});
    state.model = buildModel(results[0].value, results[1].value);
    // The subdistricts of a province are read from CityMETER · Administrative Area when the province opens.
    state.subareas = createSubareaStore({fetchJSON: outlineJSON, onLoad: onOutlines, onError: onOutlinesFailed});
    if (results[2].status === 'fulfilled' && validProvinceFrames(results[2].value)) state.provinceGeo = results[2].value;
    else { state.provinceGeo = {type: 'FeatureCollection', features: []}; console.warn('Province frames unavailable', results[2].reason || 'invalid'); }

    const m = state.model;
    registerDataNames(m);
    keepPlaceNames(m);
    const waiting = m.status.filter(s => s.index > 0 && s.rows > 0);
    fillSelect('group', m.usedGroups.map(g => [g.id, g.th]), 'ทุกกลุ่ม');
    fillSelect('kind', m.kinds.map(k => [k.id, k.th]), 'ทุกชนิดรายการ');
    fillSelect('status', [['counted', 'ผ่านเกณฑ์นับ'], ['waiting', 'รอตรวจ ทุกเหตุผล'], ...waiting.map(s => [s.id, s.th])], 'ทุกสถานะ');
    fillSelect('source', m.families.map(f => [f.id, f.th]), 'ทุกทะเบียนและแหล่ง');
    fillSelect('point', POINT_FILTER.map(id => [id, POINT_LABELS[id]]), 'ทุกรายการ');
    fillSelect('place', [['no-province', 'ยังไม่ระบุจังหวัด'], ['no-district', 'ไม่ระบุอำเภอที่จับคู่ได้']], 'ทุกรายการ');
    fillSelect('province', [...m.provinces].sort(byName).map(p => [p.abbr, p.name]), 'ทุกจังหวัด');
    $('category-items').innerHTML = m.usedGroups.map(g => `<span><i class="category-swatch group-${esc(g.id)}" aria-hidden="true"></i><span>${esc(g.th)}</span></span>`).join('');

    restoreFromURL();
    // A link to a place opens on its exact point: its part is waited for a moment, never longer.
    if (openRows().length) await forParts(state.parts.need(partsOf(openRows())));
    $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
    try { $('theme').value = localStorage.getItem(THEME_KEY) || 'auto'; } catch {}
    applyTheme();
    wireEvents();
    // A name typed opens what it names (js/shell/finder.js; the names of this page: js/find.js).
    state.finder = installFinder({register: FIND, context: () => state.model});
    update();
    if (state.panel.mode !== 'overview') openMobilePanel();
    state.started = true;
    window.dispatchEvent(new CustomEvent('citymeter:ready'));
    startMap();
  } catch (e) {
    window.dispatchEvent(new CustomEvent('citymeter:load-error', {detail: {message: LANG === 'en' ? 'The listings did not load. Please try again.' : 'โหลดข้อมูลรายการไม่สำเร็จ กรุณาลองอีกครั้ง', resource: e.resource, status: e.status, phase: e.phase || 'startup', diagnostic: e.message}}));
    console.error(e);
  }
}

// Developer hook for live tuning in a browser console (not an API; may change without notice).
window.__citymeter = {state, get map() { return state.map; }, update, fitCurrent, updateMapLayers, applyPreset: (name, opts) => state.map && applyPreset(state.map, name, opts), fitPitched: (b, opts) => state.map && fitPitched(state.map, b, opts), cameraPadding, buildMapStyle, selectArea, selectPlace};

init();
