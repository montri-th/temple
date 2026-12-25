import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMapStyle, basemapPalette, SOURCE_ID, DATA_FILL_BEFORE, MASSING_BEFORE, FIRST_LINE_LAYER, FIRST_LABEL_LAYER} from '../js/map-style.js';
import {presetFor, CAMERA, DEFAULT_FOV} from '../js/camera.js';
import {focusExpression, placeFeatures, groupColors, installPlacesLayer, PLACE_LAYERS, DOT_MIN_ZOOM, DOT_DETAIL_ZOOM, GROUP_VAR} from '../js/places-layer.js';
import {FILL_MAX_ZOOM, LABEL_MAX_ZOOM, AREA_LAYERS, bboxOfFeature} from '../js/area-layers.js';
import {realModel, buildReport, readText} from './helpers.js';
import {hasPoint} from '../js/model.js';

test('generated basemap is a well-formed MapLibre style with the anchor layers the app inserts before', () => {
  for (const theme of ['light', 'dark']) {
    const style = buildMapStyle(theme);
    assert.equal(style.version, 8);
    assert.ok(style.sources[SOURCE_ID]?.url, 'OpenFreeMap TileJSON source');
    assert.ok(style.glyphs.includes('{fontstack}'));
    const ids = style.layers.map(l => l.id);
    assert.equal(new Set(ids).size, ids.length, 'layer ids are unique');
    for (const l of style.layers) if (l.type !== 'background') { assert.equal(l.source, SOURCE_ID); assert.ok(l['source-layer'], `${l.id} names a source-layer`); }
    assert.ok(ids.includes(DATA_FILL_BEFORE) && ids.includes(MASSING_BEFORE));
    const firstLine = style.layers.find(l => l.type === 'line');
    assert.equal(firstLine.id, FIRST_LINE_LAYER, 'data fills sit beneath every line layer');
    const firstSymbol = style.layers.find(l => l.type === 'symbol');
    assert.equal(firstSymbol.id, FIRST_LABEL_LAYER, 'massing sits beneath every label');
    assert.ok(ids.indexOf('building') < ids.indexOf(FIRST_LINE_LAYER), 'the flat footprints lie beneath the data fill');
    assert.ok(style.sky && style.light, 'sky/fog quiets the distance; light shades the massing');
    assert.ok(!ids.some(id => /poi|housenumber|boundary/.test(id)), 'no POI, house numbers or admin boundaries');
  }
  const light = basemapPalette('light'), dark = basemapPalette('dark');
  assert.notEqual(light.ground, dark.ground);
  assert.equal(light.ground, '#EEF1EE', 'ground = LDS surface.alt (light)');
  assert.equal(dark.ground, '#11191D', 'ground = LDS surface.canvas (dark)');
});

test('points: one feature per listing with a point, focus swaps filters only, group colours are the LDS series', () => {
  const m = realModel(), report = buildReport();
  const fc = placeFeatures(m.rows);
  assert.equal(fc.features.length, report.points.drawn);
  assert.equal(fc.features.length, m.rows.filter(hasPoint).length);
  assert.equal(fc.features.filter(f => f.properties.v === 1).length, report.points.drawnSelected);
  assert.equal(fc.features.filter(f => f.properties.v === 0).length, report.points.drawnUnselected);
  assert.ok(fc.features.every(f => f.properties.p >= 0), 'a point belongs to a listing with a province');
  assert.deepEqual(focusExpression({level: 'all'}), ['all']);
  assert.deepEqual(focusExpression({level: 'none'}), ['any']);
  assert.deepEqual(focusExpression({level: 'province', ids: [0, 10]}), ['in', ['get', 'p'], ['literal', [0, 10]]]);
  assert.deepEqual(focusExpression({level: 'district', ids: [7]}), ['in', ['get', 'd'], ['literal', [7]]]);
  assert.deepEqual(Object.keys(groupColors()), m.groups.map(g => g.id));
  assert.deepEqual(Object.keys(GROUP_VAR), m.groups.map(g => g.id));
  assert.equal(DOT_MIN_ZOOM, 7, 'the country view reads as a choropleth first');
  assert.equal(DOT_DETAIL_ZOOM, 14, 'HTML pins take over at street level');
  // The colours of the groups are the theme's own categorical series, the same custom properties in light and dark.
  const css = readText('temple.css');
  for (const v of Object.values(GROUP_VAR)) assert.match(css, new RegExp(`${v}: var\\(--series-\\d+-fill\\);`), v);
});

test('a point the register has not checked is drawn as a hollow ring of its group colour: shape, never a second colour or opacity', () => {
  const layers = new Map(), calls = [];
  const map = {
    addSource: (id, def) => calls.push(['source', id, def]), getLayer: id => layers.get(id), addLayer: def => layers.set(def.id, def),
    on: () => {}, getCanvas: () => ({style: {}}), getSource: () => ({setData: () => {}}), setFilter: (id, f) => { layers.get(id).filter = f; },
    setPaintProperty: () => {}, queryRenderedFeatures: () => [],
  };
  installPlacesLayer(map, {});
  const solid = layers.get(PLACE_LAYERS.focus), ring = layers.get(PLACE_LAYERS.focusOpen);
  assert.deepEqual(solid.filter.at(-1), ['==', ['get', 'v'], 1], 'the filled dot is the point the register selected');
  assert.deepEqual(ring.filter.at(-1), ['==', ['get', 'v'], 0], 'the ring is the point it has not checked');
  assert.equal(solid.paint['circle-color'][0], 'match', 'filled with the group colour');
  assert.equal(typeof ring.paint['circle-color'], 'string', 'the inside of the ring is the page’s surface');
  assert.equal(ring.paint['circle-stroke-color'][0], 'match', 'the ring carries the group colour');
  assert.deepEqual(ring.paint['circle-stroke-color'].slice(0, 2), solid.paint['circle-color'].slice(0, 2));
  assert.deepEqual(ring.paint['circle-stroke-color'].slice(2), solid.paint['circle-color'].slice(2), 'the same colours for both kinds of point');
  for (const layer of layers.values()) {
    for (const key of Object.keys(layer.paint || {})) assert.ok(!/opacity/.test(key), `${layer.id}: no opacity on a data colour (${key})`);
  }
  assert.ok(layers.get(PLACE_LAYERS.contextOpen) && layers.get(PLACE_LAYERS.context), 'points out of focus keep the two shapes');
  // The key and the lists use the same vocabulary in CSS: a hollow swatch, the group colour on its outline.
  const css = readText('temple.css');
  const rule = css.split('\n').filter(l => l.includes('.is-unverified'));
  assert.ok(rule.length >= 3, 'pins, swatches and the key have the hollow form');
  assert.ok(rule.every(l => !/opacity/.test(l)), 'no opacity on the unverified cue');
});

test('area layers: fill zoom windows widen with each level and every layer has a hit layer', () => {
  assert.ok(FILL_MAX_ZOOM.province < FILL_MAX_ZOOM.district);
  for (const level of ['province', 'district']) {
    assert.ok(LABEL_MAX_ZOOM[level] > FILL_MAX_ZOOM[level]);
    assert.ok(AREA_LAYERS[level].hit && AREA_LAYERS[level].fill && AREA_LAYERS[level].selected);
  }
  assert.deepEqual(Object.keys(AREA_LAYERS), ['province', 'district'], 'this dataset stops at the district');
  assert.deepEqual(bboxOfFeature({geometry: {type: 'Polygon', coordinates: [[[100, 13], [101, 13], [101, 14], [100, 13]]]}}), [100, 13, 101, 14]);
});

test('camera presets: 2D plan, 3D city overview, upright-vertical model close-up and two-point option', () => {
  assert.equal(presetFor({view3d: false, mode: 'detail'}), 'plan');
  assert.equal(presetFor({view3d: true, mode: 'overview'}), 'city');
  assert.equal(presetFor({view3d: true, mode: 'detail'}), 'model');
  assert.equal(CAMERA.plan.pitch, 0);
  assert.ok(CAMERA.model.fov < DEFAULT_FOV / 2, 'narrow field of view ≈ axonometric');
});
