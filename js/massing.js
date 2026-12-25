/**
 * City massing in two tiers — context everywhere, detail only where focused.
 *
 *  1. CITY (quiet): a MapLibre fill-extrusion layer straight from the basemap's
 *     OpenMapTiles `building` source-layer (OpenFreeMap tiles). Pale, no
 *     outline, vertical gradient only. Covers the whole city from zoom 13.
 *  2. FOCUS (detail): for the focused regions only (in this family of demos: the open
 *     local unit when its bbox is smaller than 0.08°), the same tile data is
 *     fetched again (same URLs, so the browser cache serves them), decoded with
 *     js/mvt.js and re-shaped with js/geometry.js — corners rounded and the
 *     footprint offset outward by a few metres so the rounded "model" fully
 *     encloses the original drawn by tier 1 (no z-fighting, no seams). This is
 *     the display answer to MapLibre's missing polygon corner radius
 *     (maplibre/maplibre-style-spec#1047); it changes nothing in the data.
 *
 * Selected raw building footprints use a separate map.activeLayer layer.
 * Their `hosts` rings exclude overlapping context buildings from the focus
 * tier and hide them in the city tier by feature id, avoiding duplicate surfaces.
 * A highlighted footprint is a spatial or named-venue reference, not tenancy proof.
 *
 * Heights are OpenMapTiles render_height / render_min_height (OSM tags where
 * present, otherwise the schema's default). They are context, never a claim.
 */
import {parseVectorTile, tileToLonLat, lonLatToTileUnits, tilesForBBox, metresPerTileUnit} from './mvt.js';
import {clipRingToBox, offsetRing, roundRing, isClockwise, ringsIntersect, cleanRing, signedArea, pointInRing, ringBBox} from './geometry.js';
import {LOOK} from './look.js';

export const CITY_LAYER = 'city-massing';
export const FOCUS_SOURCE = 'focus-massing';
export const FOCUS_LAYER = 'focus-massing-3d';
/** Focus-tier buildings that stand between the camera and the venue (see-through). */
export const OCCLUDER_LAYER = 'focus-massing-occluding';
/**
 * Scene opacities. `eye` is the venue-level two-point view of CityMETER Luxury
 * Brands (the surroundings go very quiet and anything that would hide the venue
 * becomes see-through). `ground` is an opened ground or market seen from above: its
 * neighbours stay solid, only the ones that hide it are see-through (hidersOf).
 */
const tiers = ({city, focus, between}) => ({city, focus, occluder: between});
export const SCENE = Object.freeze({default: tiers(LOOK.greys.rest), eye: tiers(LOOK.greys.open), ground: tiers(LOOK.greys.rest)});
/**
 * Distance fade of the city tier (owner decision 2026-10-22: buildings outside
 * the focus are almost transparent and fade out with distance). MapLibre has no
 * camera-distance expression, so each building's distance to the nearest focus
 * anchor (area centroid) is written to feature-state once; the colour then
 * interpolates from the quiet tone to the ground tone (= invisible).
 */
export const FADE_NEAR_M = LOOK.fadeM.near;
export const FADE_FAR_M = LOOK.fadeM.far;
export const TILE_ZOOM = LOOK.tiles.zoom;
export const MAX_TILES = LOOK.tiles.max;
export const HEIGHT_LIFT_M = LOOK.liftM;

/** Display radius (m) for corner rounding at a map zoom: ~4 px, kept within 3–12 m. */
export const roundingRadiusM = (zoom, latitude = 13.75) => LOOK.cornerM(zoom, latitude);

/** Outward offset (m) that keeps a fillet of radius r enclosing the original (see geometry.roundRing). */
export const encloseOffsetM = r => LOOK.offsetM(r);

function bboxOfRings(rings) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) { if (x < west) west = x; if (x > east) east = x; if (y < south) south = y; if (y > north) north = y; }
  return [west, south, east, north];
}

/** Outer rings of a Polygon/MultiPolygon feature in lon/lat. */
export function outerRings(feature) {
  const g = feature?.geometry;
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates[0]];
  if (g.type === 'MultiPolygon') return g.coordinates.map(p => p[0]);
  return [];
}

/**
 * Pure: turn one decoded tile into focus features for the given regions.
 * regions/hosts are arrays of lon/lat rings. Returns {features, hiddenIds, kept, dropped}.
 */
export function shapeTile(tile, layer, {regions = [], hosts = [], radiusM, offsetM, segments = 3} = {}) {
  const extent = layer.extent || 4096;
  const mpu = metresPerTileUnit(tile, extent);
  const r = radiusM / mpu, d = offsetM / mpu;
  const box = {minX: 0, minY: 0, maxX: extent, maxY: extent};
  const toTile = ring => ring.map(([lon, lat]) => lonLatToTileUnits(lon, lat, tile, extent));
  const regionRings = regions.map(toTile), hostRings = hosts.map(toTile);
  const features = [], hiddenIds = new Set();
  let kept = 0, dropped = 0;
  for (const f of layer.features) {
    if (f.type !== 3 || f.properties.hide_3d === true) continue;
    const height = Number(f.properties.render_height);
    const base = Number(f.properties.render_min_height) || 0;
    if (!Number.isFinite(height) || height <= 0) continue;
    // Group rings into polygons: an outer ring followed by its holes (MVT order).
    const polygons = [];
    for (const raw of f.rings()) {
      const ring = cleanRing(raw);
      if (!ring) continue;
      if (isClockwise(ring)) polygons.push({outer: ring, holes: []});
      else if (polygons.length) polygons[polygons.length - 1].holes.push(ring);
    }
    for (const poly of polygons) {
      const outer = clipRingToBox(poly.outer, box);
      if (!outer) continue;
      if (Math.abs(signedArea(poly.outer)) * mpu * mpu < LOOK.tiles.minAreaM2) continue;      // a shrine, a kiosk: rounded, it would be a blob
      const inFocus = regionRings.some(region => ringsIntersect(outer, region));
      if (!inFocus) continue;
      if (hostRings.some(host => ringsIntersect(outer, host))) { if (f.id != null) hiddenIds.add(f.id); dropped++; continue; }
      // Outer rings are clockwise and holes counter-clockwise (MVT, y-down), so the
      // same normal sign pushes outers outward and holes inward: the model encloses.
      const shapedOuter = roundRing(offsetRing(outer, d, 1), r, segments, {encloseOffset: d});
      const shapedHoles = poly.holes.map(h => clipRingToBox(h, box)).filter(Boolean)
        .map(h => roundRing(offsetRing(h, d, 1), r, segments, {encloseOffset: d}))
        .filter(h => Math.abs(signedArea(h)) > 0);
      const coordinates = [shapedOuter, ...shapedHoles].map(ring => ring.map(([px, py]) => tileToLonLat(px, py, tile, extent)));
      features.push({type: 'Feature', id: f.id, geometry: {type: 'Polygon', coordinates}, properties: {osm_id: f.id ?? null, height: height + HEIGHT_LIFT_M, base, render_height: height}});
      kept++;
    }
  }
  return {features, hiddenIds, kept, dropped};
}

/** Tiles needed for a set of lon/lat regions (deduplicated, bounded by MAX_TILES). */
export function tilesForRegions(regions, z = TILE_ZOOM, max = MAX_TILES) {
  const keys = new Map();
  for (const ring of regions) for (const t of tilesForBBox(bboxOfRings([ring]), z)) keys.set(`${t.z}/${t.x}/${t.y}`, t);
  const tiles = [...keys.values()];
  return {tiles: tiles.slice(0, max), truncated: tiles.length > max, total: tiles.length};
}

/* ---------- a ground or a market seen from above: which buildings hide it ---------- */

const RAD = Math.PI / 180;
/**
 * How much of what is looked at a building may hide before it is drawn see-through: hardly anything when it is taller than
 * `tallM`; a low house at the edge stays a solid neighbour unless it hides a good part; a building that stands in the outline
 * of the ground belongs to it, unless the ground lies on its roof.
 */
export const HIDES = LOOK.open.hides;

/** Where the camera of a pitched view stands over flat ground, {at: [lon, lat], heightM}: behind the centre of the view, as far as its field of view asks. */
export function eyeOf(map) {
  const {lng, lat} = map.getCenter(), pitch = map.getPitch() * RAD, bearing = map.getBearing() * RAD;
  const metresPerPixel = (78271.51696 * Math.cos(lat * RAD)) / 2 ** map.getZoom();
  const away = (map.getContainer().clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * RAD) / 2)) * metresPerPixel, back = away * Math.sin(pitch);
  return {at: [lng - (back * Math.sin(bearing)) / (111320 * Math.cos(lat * RAD)), lat - (back * Math.cos(bearing)) / 110574], heightM: away * Math.cos(pitch)};
}

/**
 * The buildings that hide what is looked at from above, as their ids: sight lines from the eye to it pass through them.
 * `subject`: [{ring, height, own}] in lon/lat (height 0: open ground; a lit building is looked at by its roof; `own`: the
 * outline of a ground, whose buildings belong to it); `buildings`: [{id, ring, height}]; `eye`: eyeOf(map). A building
 * mapped in parts that stand on one another is see-through as a whole. Pure.
 */
export function hidersOf(subject, buildings, eye, {samples = 600} = {}) {
  const ky = 110574, kx = 111320 * Math.cos(eye.at[1] * RAD), all = subject.flatMap(t => t.ring);
  if (!all.length) return [];
  // The ground as the eye sees it: v metres ahead of it towards the subject, u metres to the side. A sight line is u = s · v.
  const mean = all.reduce((m, [x, y]) => [m[0] + ((x - eye.at[0]) * kx) / all.length, m[1] + ((y - eye.at[1]) * ky) / all.length], [0, 0]);
  const away = Math.hypot(...mean), fx = mean[0] / away, fy = mean[1] / away;
  const seen = ([lon, lat]) => { const x = (lon - eye.at[0]) * kx, y = (lat - eye.at[1]) * ky; return [x * fy - y * fx, x * fx + y * fy]; };
  const parts = subject.map(t => ({ring: t.ring.map(seen), z: t.height || 0, own: Boolean(t.own)})), points = [];
  const step = Math.sqrt(parts.reduce((sum, p) => sum + Math.abs(signedArea(p.ring)), 0) / samples);
  if (!(step > 0)) return [];
  for (const {ring, z} of parts) {
    const b = ringBBox(ring);
    for (let u = b.minX + step / 2; u < b.maxX; u += step) for (let v = b.minY + step / 2; v < b.maxY; v += step) if (v > 1 && pointInRing([u, v], ring)) points.push({s: u / v, v, z});
  }
  const drawn = [], hiders = new Set();
  for (const b of buildings) {
    const ring = b.ring.map(seen), mid = [0, 0];
    let from = Infinity, to = -Infinity, near = Infinity, hidden = 0;
    for (const [u, v] of ring) { if (v < near) near = v; if (u / v < from) from = u / v; if (u / v > to) to = u / v; mid[0] += u / ring.length; mid[1] += v / ring.length; }
    if (near <= 1) continue;
    for (const p of points) {
      if (p.s < from || p.s > to || p.v < near) continue;
      // The sight line sinks from the eye to the point: over this footprint it is lowest where it leaves it, or at the point itself.
      let leaves = 0, inside = false;
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = ring[i][0] - p.s * ring[i][1], c = ring[i + 1][0] - p.s * ring[i + 1][1];
        if (a > 0 === c > 0) continue;
        const v = ring[i][1] + ((ring[i + 1][1] - ring[i][1]) * a) / (a - c);
        if (v < p.v) { inside = !inside; if (v > leaves) leaves = v; }
      }
      if (inside) leaves = p.v;
      if (leaves && eye.heightM + ((p.z - eye.heightM) * leaves) / p.v < b.height) hidden++;
    }
    const own = parts.some(p => p.own && pointInRing(mid, p.ring)), one = {id: b.id, ring, mid, own};
    drawn.push(one);
    if (hidden > points.length * (own ? HIDES.own : b.height > HIDES.tallM ? HIDES.tall : HIDES.low)) hiders.add(one);
  }
  // A Set gives what is added while it is walked: a tower on a hiding podium, then what stands on that tower.
  for (const h of hiders) for (const b of drawn) if (!b.own && !hiders.has(b) && (pointInRing(b.mid, h.ring) || pointInRing(h.mid, b.ring))) hiders.add(b);
  return [...hiders].map(h => h.id);
}

/** A turn for input and frames between tiles of one update (Phase 0, 2026-11-11): resolves in a new task. */
const SLICE_MS = 12;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const breathe = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * Install both tiers on a loaded style. `sourceId` is the basemap vector source
 * (OpenMapTiles schema). `tileUrl(tile)` returns the URL of one tile; the app
 * reads it from the same TileJSON MapLibre uses.
 */
export function installMassing(map, {sourceId = 'openmaptiles', beforeId, colors, tileUrl, fetchImpl = (...a) => fetch(...a), onResult = null} = {}) {
  const palette = {quiet: '#ECEBE5', focus: '#E6E3DA', ground: '#EEF1EE', ...colors};
  const cityColor = () => ['interpolate', ['linear'], ['coalesce', ['feature-state', 'fade'], 1], 0, palette.quiet, 1, palette.ground];
  let enabled = true, hiddenIds = [], disposed = false, token = 0, lastKey = '', lastBucket = -1;
  let lastInput = {regions: [], hosts: [], latitude: 13.75};
  const cache = new Map();

  const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  if (map.getSource(sourceId) && !map.getLayer(CITY_LAYER)) {
    map.addLayer({
      id: CITY_LAYER, type: 'fill-extrusion', source: sourceId, 'source-layer': 'building', minzoom: LOOK.tiles.quietMinZoom,
      filter: cityFilter(),
      paint: {
        'fill-extrusion-color': cityColor(),
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 0],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': SCENE.default.city,
        'fill-extrusion-vertical-gradient': true,
      },
    }, before);
  }
  map.addSource(FOCUS_SOURCE, {type: 'geojson', data: {type: 'FeatureCollection', features: []}});
  let occluderIds = [], scene = 'default', targets = [];
  map.addLayer({
    id: FOCUS_LAYER, type: 'fill-extrusion', source: FOCUS_SOURCE, minzoom: 13,
    filter: ['!', ['in', ['id'], ['literal', occluderIds]]],
    paint: {
      'fill-extrusion-color': palette.focus,
      'fill-extrusion-height': ['get', 'height'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-opacity': SCENE.default.focus,
      'fill-extrusion-vertical-gradient': true,
    },
  }, map.getLayer(CITY_LAYER) ? CITY_LAYER : before);
  map.addLayer({
    id: OCCLUDER_LAYER, type: 'fill-extrusion', source: FOCUS_SOURCE, minzoom: 13,
    filter: ['in', ['id'], ['literal', occluderIds]],
    paint: {
      'fill-extrusion-color': palette.focus,
      'fill-extrusion-height': ['get', 'height'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-opacity': SCENE.default.occluder,
      'fill-extrusion-vertical-gradient': false,
    },
  }, before);

  function cityFilter() {
    return ['all', ['!=', ['get', 'hide_3d'], true], ['!', ['in', ['id'], ['literal', hiddenIds]]]];
  }
  function setHidden(ids) {
    hiddenIds = [...ids];
    if (map.getLayer(CITY_LAYER)) map.setFilter(CITY_LAYER, cityFilter());
  }
  async function loadTile(tile) {
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    if (cache.has(key)) return cache.get(key);
    const task = (async () => {
      const r = await fetchImpl(tileUrl(tile));
      if (!r.ok) throw new Error(`tile ${key} ${r.status}`);
      const parsed = parseVectorTile(await r.arrayBuffer(), {only: ['building']});
      return parsed.layers.building || {extent: 4096, features: []};
    })();
    cache.set(key, task);
    task.catch(() => cache.delete(key));
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    return task;
  }

  /**
   * regions: lon/lat outer rings of the focused area; hosts: rings of host
   * buildings drawn as data (none on this page); zoom: current map zoom.
   */
  async function update({regions = lastInput.regions, hosts = lastInput.hosts, zoom = map.getZoom(), enabled: on = enabled, city = enabled, latitude = lastInput.latitude, anchors: nextAnchors = null} = {}) {
    enabled = on;
    lastInput = {regions, hosts, latitude};
    if (nextAnchors) setAnchors(nextAnchors);
    // In plan view (pitch 0) the focus tier still draws as flat rounded footprints; the city tier is hidden.
    if (map.getLayer(CITY_LAYER)) map.setLayoutProperty(CITY_LAYER, 'visibility', enabled && city ? 'visible' : 'none');
    for (const id of [FOCUS_LAYER, OCCLUDER_LAYER]) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', enabled ? 'visible' : 'none');
    const bucket = Math.floor(zoom);
    const {tiles, truncated} = tilesForRegions(regions);
    const ready = typeof tileUrl === 'function' && tiles.length > 0 && tiles.every(t => Boolean(tileUrl(t)));
    const key = `${enabled}|${ready}|${bucket}|${regions.length}:${regions.map(r => r.length + ':' + r[0]?.join(',')).join('|')}|${hosts.map(r => r.map(p => p.join(',')).join(';')).join('|')}`;
    if (key === lastKey) return {features: 0, tiles: 0, cached: true};
    lastKey = key; lastBucket = bucket;
    const my = ++token;
    if (!enabled || !regions.length || !ready) {
      map.getSource(FOCUS_SOURCE)?.setData({type: 'FeatureCollection', features: []}); setHidden([]);
      currentFeatures = []; setOccluders([]);
      const empty = {features: 0, tiles: 0, ready};
      if (typeof onResult === 'function') { try { onResult(empty); } catch (e) { console.warn('Massing onResult', e); } }
      return empty;
    }
    const radiusM = roundingRadiusM(Math.max(zoom, 14.5), latitude), offsetM = encloseOffsetM(radiusM);
    const layers = await Promise.all(tiles.map(t => loadTile(t).catch(e => { console.warn('Massing tile unavailable', e.message || e); return null; })));
    if (my !== token || disposed) return {features: 0, tiles: 0, stale: true};
    const features = [], hidden = new Set();
    let kept = 0, dropped = 0;
    // One tile per task (Phase 0, 2026-11-11): shaping is main-thread work, so input and frames get a turn between
    // tiles once a slice has run for SLICE_MS ms; a newer update still supersedes this one.
    let sliceStart = now();
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer) continue;
      const shaped = shapeTile(tiles[i], layer, {regions, hosts, radiusM, offsetM});
      features.push(...shaped.features); shaped.hiddenIds.forEach(id => hidden.add(id)); kept += shaped.kept; dropped += shaped.dropped;
      if (now() - sliceStart > SLICE_MS) {
        await breathe();
        if (my !== token || disposed) return {features: 0, tiles: 0, stale: true};
        // A camera move that began meanwhile has the map's frames first; shaping goes on when it ends, if still current.
        if (typeof map.isMoving === 'function' && map.isMoving()) {
          await new Promise(resolve => map.once('moveend', resolve));
          if (my !== token || disposed) return {features: 0, tiles: 0, stale: true};
        }
        sliceStart = now();
      }
    }
    // Unique feature ids (OpenFreeMap merges same-height buildings under one OSM id); osm_id stays in properties.
    features.forEach((f, i) => { f.id = i + 1; });
    currentFeatures = features;
    map.getSource(FOCUS_SOURCE)?.setData({type: 'FeatureCollection', features});
    setHidden(hidden);
    updateOcclusion();
    const result = {features: kept, droppedForHosts: dropped, tiles: tiles.length, truncated, radiusM, offsetM, occluders: occluderIds.length};
    // Every applied result (including zoom-triggered rebuilds) reaches the host app through onResult,
    // so a caller whose own update was superseded still sees the figures that are on screen.
    if (typeof onResult === 'function') { try { onResult(result); } catch (e) { console.warn('Massing onResult', e); } }
    return result;
  }

  function retheme(next = {}) {
    Object.assign(palette, next);
    if (map.getLayer(CITY_LAYER)) map.setPaintProperty(CITY_LAYER, 'fill-extrusion-color', cityColor());
    for (const id of [FOCUS_LAYER, OCCLUDER_LAYER]) if (map.getLayer(id)) map.setPaintProperty(id, 'fill-extrusion-color', palette.focus);
  }

  /* ---------- distance fade of the city tier ---------- */
  let anchors = [], anchorKey = '';
  const stated = new Map(); // feature id → fade already written
  const metresBetween = (a, b) => { const kx = 111320 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), ky = 110574; return Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * ky); };
  const firstCoordinate = g => { let v = g?.coordinates; while (Array.isArray(v) && Array.isArray(v[0])) v = v[0]; return Array.isArray(v) && v.length >= 2 ? v : null; };
  function fadeFor(point) {
    if (!anchors.length) return 0;
    let d = Infinity;
    for (const a of anchors) d = Math.min(d, metresBetween(point, a));
    return Math.min(1, Math.max(0, (d - FADE_NEAR_M) / (FADE_FAR_M - FADE_NEAR_M)));
  }
  /** Write fade for buildings in the loaded tiles that have not been stated yet (cheap, incremental). */
  function updateFade() {
    if (disposed || !map.getLayer(CITY_LAYER) || !map.getSource(sourceId)) return 0;
    let features;
    try { features = map.querySourceFeatures(sourceId, {sourceLayer: 'building'}); } catch { return 0; }
    let n = 0;
    for (const f of features) {
      if (f.id == null || stated.has(f.id)) continue;
      const p = firstCoordinate(f.geometry);
      if (!p) continue;
      const fade = Math.round(fadeFor(p) * 20) / 20;
      try { map.setFeatureState({source: sourceId, sourceLayer: 'building', id: f.id}, {fade}); } catch { continue; }
      stated.set(f.id, fade); n++;
    }
    return n;
  }
  /** New anchors (focus centroids) invalidate every stated value. */
  function setAnchors(next = []) {
    const key = next.map(a => a.map(v => +v.toFixed(5)).join(',')).join('|');
    if (key === anchorKey) return;
    anchorKey = key; anchors = next.filter(a => Array.isArray(a) && a.length >= 2);
    stated.clear();
    try { map.removeFeatureState({source: sourceId, sourceLayer: 'building'}); } catch {}
    updateFade();
  }
  let fadeTimer = 0;
  const scheduleFade = () => { clearTimeout(fadeTimer); fadeTimer = setTimeout(updateFade, 120); };
  const onSourceData = e => { if (e.sourceId === sourceId && e.isSourceLoaded) scheduleFade(); };
  map.on('sourcedata', onSourceData);
  map.on('moveend', scheduleFade);

  /* ---------- scene (venue-level two-point view) and occlusion ---------- */
  let currentFeatures = [];
  function setOccluders(ids) {
    const next = [...ids];
    if (next.length === occluderIds.length && next.every((v, i) => v === occluderIds[i])) return;
    occluderIds = next;
    if (map.getLayer(FOCUS_LAYER)) map.setFilter(FOCUS_LAYER, ['!', ['in', ['id'], ['literal', occluderIds]]]);
    if (map.getLayer(OCCLUDER_LAYER)) map.setFilter(OCCLUDER_LAYER, ['in', ['id'], ['literal', occluderIds]]);
  }
  /**
   * Screen-space box of a building: ground vertices plus their tops, where a
   * vertex's top is lifted by height × local pixels-per-metre × sin(pitch).
   * MapLibre projects ground points only, so this is the standard approximation.
   * Also returns the mean ground y (larger = nearer the camera in a pitched view).
   */
  function screenBox(ring, height) {
    const sinPitch = Math.sin(map.getPitch() * Math.PI / 180);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, sumY = 0, n = 0;
    for (const [lon, lat] of ring) {
      const p = map.project([lon, lat]);
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const q = map.project([lon + 1e-5, lat]);
      const metres = 1.11320 * Math.cos(lat * Math.PI / 180); // 1e-5° of longitude in metres
      const ppm = Math.hypot(q.x - p.x, q.y - p.y) / metres;
      const top = p.y - height * ppm * sinPitch;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, top, p.y); maxY = Math.max(maxY, p.y);
      sumY += p.y; n++;
    }
    return n ? {minX, minY, maxX, maxY, groundY: sumY / n} : null;
  }
  const overlaps = (a, b) => a && b && a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
  /** Focus buildings whose screen box overlaps a target and whose ground is nearer the camera → see-through. */
  function updateOcclusion() {
    if (scene === 'default' || !targets.length || !currentFeatures.length || map.getPitch() < 30) { setOccluders([]); return; }
    if (scene === 'ground') { setOccluders(hidersOf(targets, currentFeatures.map(f => ({id: f.id, ring: f.geometry.coordinates[0], height: f.properties.height})), eyeOf(map))); return; }
    const boxes = targets.map(t => screenBox(t.ring, t.height)).filter(Boolean);
    if (!boxes.length) { setOccluders([]); return; }
    const ids = [];
    for (const f of currentFeatures) {
      const box = screenBox(f.geometry.coordinates[0], f.properties.height);
      if (box && boxes.some(t => overlaps(box, t) && box.groundY > t.groundY + 1)) ids.push(f.id);
    }
    setOccluders(ids);
  }
  /**
   * scene: 'default' | 'eye' | 'ground'. targets: [{ring: [[lon,lat]…], height}] — the venue's
   * host building rings (data layer) the camera is looking at; for `ground` also the outline of the ground, at height 0.
   */
  function setScene(next = 'default', nextTargets = []) {
    scene = SCENE[next] ? next : 'default';
    targets = Array.isArray(nextTargets) ? nextTargets.filter(t => Array.isArray(t?.ring) && t.ring.length >= 4) : [];
    const o = SCENE[scene];
    if (map.getLayer(CITY_LAYER)) map.setPaintProperty(CITY_LAYER, 'fill-extrusion-opacity', o.city);
    if (map.getLayer(FOCUS_LAYER)) map.setPaintProperty(FOCUS_LAYER, 'fill-extrusion-opacity', o.focus);
    if (map.getLayer(OCCLUDER_LAYER)) map.setPaintProperty(OCCLUDER_LAYER, 'fill-extrusion-opacity', o.occluder);
    updateOcclusion();
    return {scene, targets: targets.length, occluders: occluderIds.length};
  }
  const onMoveEnd = () => { if (scene !== 'default' && targets.length) updateOcclusion(); };
  map.on('moveend', onMoveEnd);
  const onZoomEnd = () => { if (enabled && lastInput.regions.length && Math.floor(map.getZoom()) !== lastBucket) update({zoom: map.getZoom()}); };
  map.on('zoomend', onZoomEnd);

  function dispose() {
    disposed = true;
    clearTimeout(fadeTimer);
    map.off('zoomend', onZoomEnd);
    map.off('moveend', onMoveEnd);
    map.off('moveend', scheduleFade);
    map.off('sourcedata', onSourceData);
    try { map.removeFeatureState({source: sourceId, sourceLayer: 'building'}); } catch {}
    for (const id of [OCCLUDER_LAYER, FOCUS_LAYER, CITY_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(FOCUS_SOURCE)) map.removeSource(FOCUS_SOURCE);
  }
  return {update, retheme, setScene, setAnchors, updateFade, dispose, layerIds: {city: CITY_LAYER, focus: FOCUS_LAYER, occluder: OCCLUDER_LAYER}, get occluders() { return occluderIds.slice(); }, get faded() { return stated.size; }};
}
