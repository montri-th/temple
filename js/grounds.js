/**
 * The grounds of a place (0.2.0): the outline of its grounds as OpenStreetMap maps it.
 *
 *   data/geo/grounds-<n>.json   one file per first digit of the province code (data/places.json meta.grounds.files),
 *                               each with its licence line “© OpenStreetMap contributors (ODbL 1.0)”; rows
 *                               [key, osm element, square metres, MultiPolygon rings in lon/lat]. Read when a listing
 *                               with grounds is opened or stands in a close view, never at start.
 *
 * What the page does with an outline, and what it never does:
 *  - the open listing's grounds are drawn as a line (no fill: a filled colour would read as data), its size is said in
 *    ไร่ and square metres with the words “บริเวณตามแผนที่ OpenStreetMap ไม่ใช่เนื้อที่ตามเอกสารสิทธิ์”;
 *  - the grounds of the listings in view are drawn as a quiet line from the zoom where they are larger than a pin;
 *  - the buildings that stand in the grounds are found in the basemap's own building layer (one interior point each)
 *    and handed to the shared building finder as the place's listed points (js/shell/venue-campus.js
 *    installPlaceBuildings), so they light up as the place's buildings. Never by a name.
 * A size is the size of a mapped shape: context, never the area of a title deed and never a ranking of importance.
 * The outline is matched to a listing by a name and an area (scripts/build-data.py); nobody checked it place by place.
 *
 * An opened listing is seen from above (PLACE_VIEW, placeFrame, fitPlace): the grounds with a margin, or the building
 * at the pin with what stands round it.
 */
import {fetchJSON} from './geo-store.js';
import {explodeParts, interiorPoint, pointInRing, buildingWords} from './shell/venue-campus.js';
import {CAMERA, lensPadding, screenBounds} from './shell/camera.js';

export const GROUNDS_SCHEMA = 'citymeter-temple-grounds/1';
export const GROUNDS_LICENCE = '© OpenStreetMap contributors (ODbL 1.0)';
export const GROUNDS_LAYERS = Object.freeze({source: 'grounds', quiet: 'grounds-quiet', casing: 'grounds-open-casing', open: 'grounds-open'});
/** The quiet outlines start where the page's pins do. */
export const GROUNDS_MIN_ZOOM = 14;
/** A quiet outline is drawn when its grounds are at least this wide on screen: larger than a pin. */
export const GROUNDS_MIN_PX = 16;
/** At most this many quiet outlines at once (the largest on screen first). */
export const GROUNDS_MAX_QUIET = 120;
export const SQM_PER_RAI = 1600;
/** The family's rule for a GeoJSON source: its own geometry down to the closest view, never the library's default (18). */
const GEOJSON_MAXZOOM = 24;

const files = new Map(), settled = new Map(), failed = new Set();

/** One grounds file as Map(key → {key, osm, sqm, rings, bbox}). Throws for a file of another shape or without its licence line. Pure. */
export function readGroundsFile(json) {
  if (json?.schema !== GROUNDS_SCHEMA || json.licence !== GROUNDS_LICENCE || !Array.isArray(json.rows)) throw new Error('Invalid grounds file');
  const out = new Map();
  for (const [key, osm, sqm, rings] of json.rows) {
    if (typeof key !== 'string' || !Array.isArray(rings) || !rings.length || !(sqm > 0)) continue;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const polygon of rings) for (const [x, y] of polygon[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
    out.set(key, {key, osm: String(osm || ''), sqm, rings, bbox: [w, s, e, n]});
  }
  return out;
}

/** The grounds file of a province code ('data/geo/grounds-1.json'), '' when the data names none. */
export function groundsFileOf(meta, provinceCode) {
  const rel = meta?.grounds?.files?.[String(provinceCode || '').slice(0, 1)];
  return rel ? `data/${rel}` : '';
}

/** Fetch a grounds file once; a failure is remembered (the page says so once) and asked for again on the next call. */
export function ensureGrounds(file) {
  if (!file) return Promise.resolve(null);
  if (settled.has(file)) return Promise.resolve(settled.get(file));
  if (!files.has(file)) {
    failed.delete(file);
    files.set(file, fetchJSON(file).then(readGroundsFile).then(map => { settled.set(file, map); return map; })
      .catch(e => { files.delete(file); failed.add(file); throw e; }));
  }
  return files.get(file);
}
/** The grounds of a listing once its file is here: undefined while it is not, null when the file holds none for it. */
export function groundsNow(file, key) {
  const map = settled.get(file);
  return map ? map.get(key) || null : undefined;
}
export const groundsFailed = file => failed.has(file);
/** Every outline of the files read so far (the quiet outlines of a close view). */
export const groundsLoaded = file => settled.get(file) || null;

const NUMBER = {th: new Intl.NumberFormat('th-TH', {maximumFractionDigits: 0}), en: new Intl.NumberFormat('en-US', {maximumFractionDigits: 0})};
const fixed = (v, digits, lang) => new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'th-TH', {minimumFractionDigits: 0, maximumFractionDigits: digits}).format(v);

/**
 * A size for a reader: {rai, sqm} as text — “18.8 ไร่” and “30,086 ตร.ม.” (one decimal under 100 ไร่, two under one).
 * A size under a hundredth of a ไร่ reads “น้อยกว่า 0.01 ไร่”, never zero.
 */
export function sizeWords(sqm, lang = 'th') {
  if (!(sqm > 0)) return null;
  const rai = sqm / SQM_PER_RAI, en = lang === 'en';
  const n = rai < 0.01 ? (en ? 'under 0.01' : 'น้อยกว่า 0.01') : fixed(rai, rai < 1 ? 2 : rai < 100 ? 1 : 0, lang);
  return {rai: `${n} ${en ? 'rai' : 'ไร่'}`, sqm: `${NUMBER[en ? 'en' : 'th'].format(Math.round(sqm))} ${en ? 'm²' : 'ตร.ม.'}`};
}

/** Does a lon/lat point stand in the grounds (a MultiPolygon with holes)? */
export function inGrounds(point, rings) {
  return (rings || []).some(polygon => pointInRing(point, polygon[0]) && !polygon.slice(1).some(hole => pointInRing(point, hole)));
}

/** Every vertex of the outer rings, for a camera fit to the shape. */
export const groundsPoints = rings => (rings || []).flatMap(polygon => polygon[0].map(([x, y]) => [x, y]));

/**
 * One interior point per building of the basemap that stands in the grounds: the building's own interior point lies
 * in the outline. `features`: what the map gives for its building layer (querySourceFeatures). Sorted, so the same
 * buildings give the same list whatever order the tiles arrived in. Pure.
 */
export function buildingPointsIn(grounds, features) {
  if (!grounds?.rings?.length) return [];
  const [w, s, e, n] = grounds.bbox, seen = new Set(), out = [];
  for (const part of explodeParts(features)) {
    if (part.hide3d || part.bbox[2] < w || part.bbox[0] > e || part.bbox[3] < s || part.bbox[1] > n) continue;
    const p = interiorPoint(part);
    if (!inGrounds(p, grounds.rings)) continue;
    const key = `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
    if (!seen.has(key)) { seen.add(key); out.push([Number(p[0].toFixed(7)), Number(p[1].toFixed(7))]); }
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/**
 * The line that says which building on the map is the open listing's, in the page's language. Pure.
 *   state       what the shared finder knows of the listing (stateOf); undefined while the map's tiles are not read
 *   grounds     the listing carries the outline of its grounds: its buildings are the ones that stand in them
 *   unverified  the listing's point is one nobody has checked
 *   far         the map is not close enough to read buildings · mapFailed: the map library did not load
 * A building that is only the nearest one, and no building at all, are said in the shared words (buildingWords).
 */
export function buildingLine(state, {lang = 'th', grounds = false, unverified = false, far = false, mapFailed = false} = {}) {
  const en = lang === 'en';
  if (mapFailed) return en ? 'The map did not load' : 'โหลดแผนที่ไม่สำเร็จ';
  if (!state) return far ? (en ? 'Zoom in to read the buildings of the map' : 'ซูมเข้าใกล้เพื่ออ่านอาคารจากแผนที่') : en ? 'Reading the buildings of the map…' : 'กำลังอ่านอาคารจากแผนที่…';
  const n = NUMBER[en ? 'en' : 'th'].format(state.buildings || 0);
  let words;
  if (grounds && state.how === 'listed') words = en ? (state.buildings === 1 ? '1 building in the grounds on the map' : `${n} buildings in the grounds on the map`) : `อาคารในบริเวณตามแผนที่ ${n} หลัง`;
  else if (grounds && state.how === 'none') words = en ? 'No building found in these grounds on the map yet' : 'ยังไม่พบอาคารในบริเวณนี้บนแผนที่';
  else words = buildingWords(state, {lang});
  const more = state.complete === false ? (en ? ' · reading more of the map' : ' · กำลังอ่านแผนที่เพิ่ม') : '';
  const note = unverified && state.how !== 'none' ? (en ? ' · the pin’s position is not verified' : ' · ตำแหน่งหมุดยังไม่ยืนยัน') : '';
  return `${words}${more}${note}`;
}

/* ---------- the camera of an opened listing ---------- */

/**
 * An opened listing is seen from above (0.2.0, at the owner's request): the family camera's `model` preset
 * (js/shell/camera.js — pitch 60°, bearing 28°, a 14° field of view), never its eye-level view.
 *   with grounds     the outline, with a margin of `margin` of its own extent on every side; never closer than
 *                    `groundsMaxZoom`, so that small grounds keep the buildings round them in view
 *   without grounds  the building the map ties to the listing (its point, while no building is read) with `aroundM`
 *                    metres of what stands round it; never closer than `maxZoom`
 * With the 3D switch off the same frame is read in plan.
 */
export const PLACE_VIEW = Object.freeze({preset: 'model', maxZoom: 16.5, groundsMaxZoom: 18, margin: 0.15, aroundM: 60, maxPoints: 400});

const METRES_PER_DEGREE = 111320;
const corners = ([w, s, e, n]) => [[w, s], [e, s], [e, n], [w, n]];

/**
 * What the camera frames for an opened listing. Pure.
 *   point    the listing's point [lon, lat]
 *   grounds  its grounds ({bbox, rings}), when the data carries them and their file is read
 *   rings    the footprints of the building(s) the map ties to the listing, when read (ignored with grounds)
 * Returns {target: 'grounds' | 'building' | 'point', bbox: [west, south, east, north], points, maxZoom}, or null
 * without anything to frame. `points` are what must stay in view: the outline grown by the margin (thinned to
 * `maxPoints`), or the corners of the box round the building.
 */
export function placeFrame({point = null, grounds = null, rings = []} = {}, view = PLACE_VIEW) {
  if (grounds?.rings?.length && grounds.bbox) {
    const [w, s, e, n] = grounds.bbox, cx = (w + e) / 2, cy = (s + n) / 2, k = 1 + 2 * view.margin;
    const grow = ([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k];
    const outline = groundsPoints(grounds.rings), step = Math.max(1, Math.ceil(outline.length / view.maxPoints));
    return {target: 'grounds', bbox: [...grow([w, s]), ...grow([e, n])], points: outline.filter((_, i) => i % step === 0).map(grow), maxZoom: view.groundsMaxZoom};
  }
  const isPoint = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const footprint = (rings || []).flatMap(ring => (Array.isArray(ring) ? ring.filter(isPoint) : []));
  const of = footprint.length ? footprint : isPoint(point) ? [point] : [];
  if (!of.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [x, y] of of) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  const dy = view.aroundM / METRES_PER_DEGREE, dx = dy / Math.cos((((s + n) / 2) * Math.PI) / 180);
  const bbox = [w - dx, s - dy, e + dx, n + dy];
  return {target: footprint.length ? 'building' : 'point', bbox, points: corners(bbox), maxZoom: view.maxZoom};
}

/**
 * Move the camera to a frame of placeFrame: the `model` preset, the frame's points inside the free box of the map
 * (`padding` round it), never closer than the frame allows; in plan when the 3D switch is off.
 * The principal point goes to the middle of the free box (the shared lens, js/shell/camera.js lensPadding), so the
 * place is looked at straight on every screen — also on a phone, where the free strip lies above the reading sheet
 * and a fit round the middle of the canvas does not converge. Returns the camera used ({center, zoom, pitch, bearing,
 * padding}), or null without a map or a frame.
 */
export function fitPlace(map, frame, {view3d = true, padding = {top: 24, bottom: 24, left: 24, right: 24}, animate = true, duration = 650, minZoom = 4} = {}) {
  if (!map || !frame) return null;
  const preset = view3d && CAMERA[PLACE_VIEW.preset] ? PLACE_VIEW.preset : 'plan', p = CAMERA[preset];
  const c = map.getContainer(), W = c.clientWidth, H = c.clientHeight;
  let box = {left: padding.left, top: padding.top, right: W - padding.right, bottom: H - padding.bottom};
  if (!(box.right - box.left >= 48 && box.bottom - box.top >= 48)) box = {left: 12, top: 12, right: W - 12, bottom: H - 12};   // no free box to speak of: the canvas
  const start = {center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), padding: map.getPadding()};
  if (typeof map.setVerticalFieldOfView === 'function' && Math.abs((map.getVerticalFieldOfView?.() ?? p.fov) - p.fov) > 0.01) map.setVerticalFieldOfView(p.fov);
  const lens = lensPadding(map, box), [w, s, e, n] = frame.bbox, points = frame.points?.length ? frame.points : corners(frame.bbox);
  const held = () => points.every(q => { const at = map.project(q); return at.x >= box.left - 0.5 && at.x <= box.right + 0.5 && at.y >= box.top - 0.5 && at.y <= box.bottom + 0.5; });
  /** Put the middle of the frame's box on screen in the middle of the free box. */
  const centre = () => {
    for (let i = 0; i < 3; i++) {
      const b = screenBounds(map, points);
      if (!b) return;
      const dx = (b.minX + b.maxX) / 2 - (box.left + box.right) / 2, dy = (b.minY + b.maxY) / 2 - (box.top + box.bottom) / 2;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      const at = map.project(map.getCenter());
      map.jumpTo({center: map.unproject([at.x + dx, at.y + dy])});
    }
  };
  let zoom = frame.maxZoom, guard = 0;
  map.jumpTo({center: [(w + e) / 2, (s + n) / 2], zoom, pitch: p.pitch, bearing: p.bearing, padding: lens});
  centre();
  // Stand back until every point of the frame is inside the free box.
  while (!held() && zoom > minZoom && guard++ < 200) { zoom = Math.round((zoom - 0.1) * 100) / 100; map.jumpTo({zoom}); centre(); }
  const target = {center: map.getCenter(), zoom, pitch: p.pitch, bearing: p.bearing, padding: lens};
  if (animate) { map.jumpTo(start); map.easeTo({...target, duration}); } else map.jumpTo(target);
  return target;
}

/** Metres a pixel shows at a zoom and a latitude (512 px tiles, as the map library draws them). */
export const metresPerPixel = (zoom, latitude) => (78271.51696 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;

/**
 * The grounds to draw quietly in a view: those of `list` ({key, sqm, bbox, rings}) that meet the view's box
 * [west, south, east, north] and are at least `minPx` wide on screen at `zoom`, the largest first, at most `max`. Pure.
 */
export function groundsInView(list, box, zoom, {minPx = GROUNDS_MIN_PX, max = GROUNDS_MAX_QUIET, minZoom = GROUNDS_MIN_ZOOM} = {}) {
  if (!(zoom >= minZoom) || !box) return [];
  const mpp = metresPerPixel(zoom, (box[1] + box[3]) / 2);
  return list.filter(g => g.bbox[0] <= box[2] && g.bbox[2] >= box[0] && g.bbox[1] <= box[3] && g.bbox[3] >= box[1] && Math.sqrt(g.sqm) / mpp >= minPx)
    .sort((a, b) => b.sqm - a.sqm || (a.key < b.key ? -1 : 1)).slice(0, max);
}

function cssVar(name, fallback) {
  const value = typeof getComputedStyle === 'function' && typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return value || fallback;
}

/**
 * The outlines on the map: lines only. `beforeId`: the layer they lie under (the points stay on top).
 *   layer.update({open: grounds | null, quiet: [grounds, …]})
 * The open outline takes the page's selected stroke over a casing of the page's surface, so it reads on any ground;
 * the quiet ones take the emphasis border. No fill, no data colour.
 */
export function installGroundsLayer(map, {beforeId} = {}) {
  const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined, L = GROUNDS_LAYERS;
  // No credit of its own on the map: the basemap's line already names the OpenStreetMap contributors, and the panel and the
  // files carry the licence. A longer credit line would stand over the map's own status line.
  map.addSource(L.source, {type: 'geojson', data: {type: 'FeatureCollection', features: []}, maxzoom: GEOJSON_MAXZOOM});
  map.addLayer({id: L.quiet, type: 'line', source: L.source, minzoom: GROUNDS_MIN_ZOOM, filter: ['==', ['get', 'role'], 'quiet'],
    paint: {'line-color': cssVar('--border-emphasis', '#7D877F'), 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.9, 17, 1.6]}}, before);
  map.addLayer({id: L.casing, type: 'line', source: L.source, filter: ['==', ['get', 'role'], 'open'],
    paint: {'line-color': cssVar('--surface-card', '#FCFCFA'), 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3.5, 17, 6]}}, before);
  map.addLayer({id: L.open, type: 'line', source: L.source, filter: ['==', ['get', 'role'], 'open'],
    paint: {'line-color': cssVar('--map-selected-stroke', '#176B82'), 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.8, 17, 3]}}, before);
  let sign = '';
  const feature = (g, role) => ({type: 'Feature', properties: {k: g.key, role}, geometry: {type: 'MultiPolygon', coordinates: g.rings}});
  function update({open = null, quiet = []} = {}) {
    const next = `${open?.key || ''}|${quiet.map(g => g.key).join()}`;
    if (next === sign) return;
    sign = next;
    map.getSource(L.source)?.setData({type: 'FeatureCollection', features: [...quiet.filter(g => g.key !== open?.key).map(g => feature(g, 'quiet')), ...(open ? [feature(open, 'open')] : [])]});
  }
  function dispose() {
    try { for (const id of [L.open, L.casing, L.quiet]) if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(L.source)) map.removeSource(L.source); } catch { /* the style is already gone */ }
  }
  return {update, dispose, drawn: () => sign};
}
