/**
 * The 3D scene of an opened ground or market (js/look.js, js/shell/scene.js): the numbers of its family, and which grey
 * buildings may stand between the camera and what was opened (js/massing.js hidersOf).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {LOOK} from '../js/look.js';
import {SCENE, hidersOf, eyeOf} from '../js/massing.js';

const LON = 100.54, LAT = 13.745, KX = 111320 * Math.cos((LAT * Math.PI) / 180), KY = 110574;
const at = (x, y) => [LON + x / KX, LAT + y / KY];
const box = (x, y, w, d) => [at(x, y), at(x + w, y), at(x + w, y + d), at(x, y + d), at(x, y)];

test('the scene is the one of its family: from above, among solid neighbours, the opened place opaque', () => {
  assert.equal(LOOK.family, 'ground');
  assert.equal(LOOK.cameraOnOpen('point'), 'model');
  assert.equal(LOOK.place.opacity, 1);
  assert.deepEqual(SCENE.ground, {city: LOOK.greys.rest.city, focus: LOOK.greys.rest.focus, occluder: LOOK.greys.rest.between});
  assert.equal(SCENE.ground.focus, 1, 'the neighbours are solid');
});

test('the eye stands behind the centre of the view, along the pitch, as far as its field of view asks', () => {
  const map = {getCenter: () => ({lng: LON, lat: LAT}), getPitch: () => 60, getBearing: () => 0, getZoom: () => 17, getVerticalFieldOfView: () => 14, getContainer: () => ({clientHeight: 700})};
  const eye = eyeOf(map), back = (LAT - eye.at[1]) * KY;
  assert.ok(Math.abs(eye.at[0] - LON) < 1e-9, 'looking north, it stands due south');
  assert.ok(Math.abs(back / eye.heightM - Math.tan(Math.PI / 3)) < 1e-6, 'pitch 60');
  assert.ok(back > 1200 && back < 1700, `${Math.round(back)} m`);
});

test('a tower between the camera and an opened ground is see-through; houses at its edge, what stands in it, beside it or behind it stay solid', () => {
  const eye = {at: at(0, -1400), heightM: 1400 / Math.tan(Math.PI / 3)}, ground = [{ring: box(-100, 0, 200, 120), height: 0, own: true}];
  const buildings = [
    {id: 'tower', ring: box(-20, -60, 40, 30), height: 150}, {id: 'its podium', ring: box(-60, -70, 120, 50), height: 6}, {id: 'house', ring: box(70, -20, 15, 12), height: 8},
    {id: 'hall in the ground', ring: box(-10, 40, 20, 20), height: 30}, {id: 'beside', ring: box(170, -60, 40, 30), height: 150}, {id: 'behind', ring: box(-20, 140, 40, 30), height: 150},
  ];
  assert.deepEqual(hidersOf(ground, buildings, eye), ['tower', 'its podium'], 'a building mapped in parts is see-through as a whole');
  assert.deepEqual(hidersOf(ground, buildings.slice(1), eye), []);
  // A roof over the whole ground: the ground lies on that building.
  assert.deepEqual(hidersOf(ground, [{id: 'under it', ring: box(-110, -10, 220, 140), height: 20}], eye), ['under it']);
  // A circle or a spot is no outline: what stands on it hides it.
  assert.deepEqual(hidersOf([{...ground[0], own: false}], [{id: 'on it', ring: box(-40, 20, 80, 60), height: 30}], eye), ['on it']);
  // A lit building is looked at by its roof: a lower neighbour in front of it stays, a higher one gives way.
  const lit = [{ring: box(-30, 0, 60, 40), height: 25}], front = height => [{id: height, ring: box(-30, -30, 60, 20), height}];
  assert.deepEqual([hidersOf(lit, front(20), eye), hidersOf(lit, front(60), eye)], [[], [60]]);
  assert.deepEqual(hidersOf([], buildings, eye), []);
});
