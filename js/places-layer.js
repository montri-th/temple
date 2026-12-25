/**
 * Reference points — every filtered listing that has a point, as one WebGL circle (no aggregation, no clustering,
 * the coordinates as the research register records them).
 *
 *  - focus dots: listings of the focused part (the current area, its top-k children, the open district) in their
 *    group colour (temple.css --group-*, LDS categorical series), drawn up to zoom 14; from there the HTML pins of
 *    js/pins.js (keyboard tour, leader lines) take over for the listings in view;
 *  - context dots: every other filtered listing, small and quiet, at every zoom;
 *  - a selected ring for the open listing.
 * Two classes of point, told apart by shape, never by a second colour or by opacity:
 *    filled dot   the point the register selected for the listing (its province checked by the register);
 *    hollow ring  a point nobody has checked — “position not verified”: one the register records, or (0.2.0) a place
 *                 of the same name on OpenStreetMap found by a name and an area. The ring carries the group colour,
 *                 its inside is the page's surface.
 * Dots start at zoom 7 (a hard switch), so the country view reads as a choropleth first. Focus changes only swap
 * filter expressions (no data upload).
 */
export const PLACE_LAYERS = Object.freeze({source: 'places', context: 'places-context', contextOpen: 'places-context-unverified',
  focus: 'places-focus', focusOpen: 'places-focus-unverified', selected: 'places-selected'});
export const DOT_MIN_ZOOM = 7;
export const DOT_DETAIL_ZOOM = 14;
/** Group id → the custom property that holds its colour (temple.css). */
export const GROUP_VAR = Object.freeze({buddhist: '--group-buddhist', islam: '--group-islam', christian: '--group-christian', sikh: '--group-sikh', hindu: '--group-hindu', other: '--group-other'});
const GROUPS = Object.keys(GROUP_VAR);
const FALLBACK = {buddhist: '#49C0BC', islam: '#6196D1', christian: '#D88381', sikh: '#EAC578', hindu: '#E39B6E', other: '#8AA4AA'};

function cssVar(name, fallback) {
  const value = typeof getComputedStyle === 'function' && typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return value || fallback;
}

/** Resolve the group colours from CSS (var() chains resolve in computed style). */
export function groupColors() {
  return Object.fromEntries(GROUPS.map(g => [g, cssVar(GROUP_VAR[g], FALLBACK[g])]));
}

/** GeoJSON for the rows (only what the expressions need). `v` = 1 for a point the register selected, 0 for one it has not checked. */
export function placeFeatures(rows) {
  const features = [];
  for (const r of rows) {
    if (!Number.isFinite(r.lon) || !Number.isFinite(r.lat)) continue;
    features.push({type: 'Feature', geometry: {type: 'Point', coordinates: [r.lon, r.lat]},
      properties: {k: r.key, g: r.group, p: r.p, d: r.d, v: r.selectedPoint ? 1 : 0}});
  }
  return {type: 'FeatureCollection', features};
}

/**
 * Focus expression for the circle filters.
 * focus = {level: 'all'|'province'|'district'|'keys'|'none', ids: number[] | string[]}; `keys`: the listings themselves
 * (those of an open subdistrict), by record key.
 */
export function focusExpression(focus = {level: 'all'}) {
  const ids = ['literal', focus.ids || []];
  switch (focus.level) {
    case 'province': return ['in', ['get', 'p'], ids];
    case 'district': return ['in', ['get', 'd'], ids];
    case 'keys': return ['in', ['get', 'k'], ids];
    case 'none': return ['any'];
    default: return ['all'];
  }
}

const SELECTED = ['==', ['get', 'v'], 1];
const UNVERIFIED = ['==', ['get', 'v'], 0];

export function installPlacesLayer(map, {onSelect, beforeId} = {}) {
  const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  map.addSource(PLACE_LAYERS.source, {type: 'geojson', data: {type: 'FeatureCollection', features: []}, promoteId: 'k'});
  let focusExpr = focusExpression({level: 'all'}), selectedKey = '';
  const groupColor = colors => ['match', ['get', 'g'], ...GROUPS.flatMap(g => [g, colors[g]]), cssVar('--text-muted', '#7B877D')];
  const surface = () => cssVar('--surface-card', '#FCFCFA');
  const quiet = () => cssVar('--text-disabled', '#A7B3A9');
  map.addLayer({
    id: PLACE_LAYERS.context, type: 'circle', source: PLACE_LAYERS.source, minzoom: DOT_MIN_ZOOM, filter: ['all', ['!', focusExpr], SELECTED],
    paint: {'circle-color': quiet(), 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 1.2, 10, 1.6, 13, 2.2, 16, 2.8]},
  }, before);
  map.addLayer({
    id: PLACE_LAYERS.contextOpen, type: 'circle', source: PLACE_LAYERS.source, minzoom: DOT_MIN_ZOOM, filter: ['all', ['!', focusExpr], UNVERIFIED],
    paint: {'circle-color': surface(), 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 1, 10, 1.4, 13, 2, 16, 2.6],
      'circle-stroke-color': quiet(), 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 0.8, 13, 1.2]},
  }, before);
  map.addLayer({
    id: PLACE_LAYERS.focus, type: 'circle', source: PLACE_LAYERS.source, minzoom: DOT_MIN_ZOOM, maxzoom: DOT_DETAIL_ZOOM, filter: ['all', focusExpr, SELECTED],
    paint: {
      'circle-color': groupColor(groupColors()),
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 2, 9, 2.6, 11, 3.2, 13, 3.8, 14, 4.2],
      'circle-stroke-color': cssVar('--map-marker-stroke', '#182327'),
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 0.4, 10, 0.6, 13, 0.9],
    },
  }, before);
  map.addLayer({
    id: PLACE_LAYERS.focusOpen, type: 'circle', source: PLACE_LAYERS.source, minzoom: DOT_MIN_ZOOM, maxzoom: DOT_DETAIL_ZOOM, filter: ['all', focusExpr, UNVERIFIED],
    paint: {
      'circle-color': surface(),
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 1.4, 9, 2, 11, 2.5, 13, 3, 14, 3.4],
      'circle-stroke-color': groupColor(groupColors()),
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 1.2, 10, 1.6, 13, 2],
    },
  }, before);
  map.addLayer({
    id: PLACE_LAYERS.selected, type: 'circle', source: PLACE_LAYERS.source, filter: ['==', ['get', 'k'], ''],
    paint: {
      'circle-color': 'transparent', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 5, 14, 9],
      'circle-stroke-color': cssVar('--map-selected-stroke', '#176B82'), 'circle-stroke-width': 2.5,
    },
  });
  const clickable = [PLACE_LAYERS.focus, PLACE_LAYERS.focusOpen, PLACE_LAYERS.context, PLACE_LAYERS.contextOpen];
  const onClick = e => {
    if (e.originalEvent?.__citymeterHandled) return;
    const f = map.queryRenderedFeatures(e.point, {layers: clickable.filter(id => map.getLayer(id))})[0];
    if (!f) return;
    if (e.originalEvent) e.originalEvent.__citymeterHandled = true;
    onSelect?.(f.properties.k);
  };
  // Registered before the area click so a dot wins over the area under it.
  map.on('click', onClick);
  const onMove = e => {
    const over = map.getZoom() >= DOT_MIN_ZOOM && map.queryRenderedFeatures(e.point, {layers: clickable.filter(id => map.getLayer(id))}).length > 0;
    map.__citymeterPointer = over;
    map.getCanvas().style.cursor = over ? 'pointer' : (map.getCanvas().style.cursor === 'pointer' ? '' : map.getCanvas().style.cursor);
  };
  map.on('mousemove', onMove);

  function update(rows) { map.getSource(PLACE_LAYERS.source)?.setData(placeFeatures(rows)); }
  function setFocus(focus) {
    focusExpr = focusExpression(focus);
    const set = (id, filter) => { if (map.getLayer(id)) map.setFilter(id, filter); };
    set(PLACE_LAYERS.focus, ['all', focusExpr, SELECTED]);
    set(PLACE_LAYERS.focusOpen, ['all', focusExpr, UNVERIFIED]);
    set(PLACE_LAYERS.context, ['all', ['!', focusExpr], SELECTED]);
    set(PLACE_LAYERS.contextOpen, ['all', ['!', focusExpr], UNVERIFIED]);
  }
  function select(key = '') {
    selectedKey = key || '';
    if (map.getLayer(PLACE_LAYERS.selected)) map.setFilter(PLACE_LAYERS.selected, ['==', ['get', 'k'], selectedKey]);
  }
  function dispose() {
    map.off('click', onClick); map.off('mousemove', onMove);
    for (const id of [PLACE_LAYERS.selected, PLACE_LAYERS.focusOpen, PLACE_LAYERS.focus, PLACE_LAYERS.contextOpen, PLACE_LAYERS.context]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(PLACE_LAYERS.source)) map.removeSource(PLACE_LAYERS.source);
  }
  return {update, setFocus, select, dispose, selected: () => selectedKey};
}
