// Shared fixtures: the real committed data files (tests run against what the page ships).
import fs from 'node:fs';
import {buildModel} from '../js/model.js';
export const readJSON = rel => JSON.parse(fs.readFileSync(new URL(`../${rel}`, import.meta.url)));
export const readText = rel => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
let cached = null;
/** The model the page builds from data/places.json and data/areas.json. */
export function realModel() {
  if (!cached) cached = buildModel(readJSON('data/places.json'), readJSON('data/areas.json'));
  return cached;
}
let report = null;
/** The builder's own account of the build (data/build-report.json). */
export function buildReport() {
  if (!report) report = readJSON('data/build-report.json');
  return report;
}
/** The detail of every listing of one province file (data/p/<code>.json), by record key. */
export function provinceDetail(code) {
  const file = readJSON(`data/p/${code}.json`);
  return file;
}
