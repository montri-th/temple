/**
 * Lazy data for one province (data/p/<code>.json, built by scripts/build-data.py): the district outlines and the
 * detail of the province's listings — the subdistrict and the district label as the research register states them,
 * the listing's own source link, the link and the date of its reference point, a listing the register says it
 * may repeat, and (0.2.0) the official code of the subdistrict the listing stands in with how it came to stand
 * there (`sub`, `subBy`: js/subdistricts.js). data/p/00.json holds the detail of the listings without a province. Each file is fetched once and
 * cached; a failed fetch is retried on the next request and never blocks the rest of the page.
 */
import {NO_PROVINCE_FILE} from './model.js';

const files = new Map();

// citymeter-shell 0.7.1 (2026-12-13): right after a release a large file can take tens of seconds to arrive, so each
// data file may take at least 90 s before the page gives up on it; the launch card then reloads the page once.
const DATA_WAIT_MS = 90000;
export async function fetchJSON(resource, {timeout = 15000} = {}) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), Math.max(timeout, DATA_WAIT_MS));
  try {
    const r = await fetch(resource, {signal: controller.signal, cache: 'no-cache'});
    if (!r.ok) { const e = new Error('โหลดข้อมูลไม่สำเร็จ'); e.status = r.status; throw e; }
    return await r.json();
  } catch (e) { e.resource = resource; e.phase = e.phase || 'data'; throw e; }
  finally { clearTimeout(timer); }
}

/** One province file as {districts: Map(code → Feature), detail: Map(key → {subdistrict, districtLabel, url, pointRef, pointReadOn, sameAs, sub, subBy})}. Pure. */
export function readProvinceFile(json) {
  const districts = new Map();
  for (const f of json?.districts || []) if (f?.properties?.k && f.geometry) districts.set(f.properties.k, f);
  const fields = json?.detail?.fields || [];
  const detail = new Map(Object.entries(json?.detail?.rows || {}).map(([key, values]) => [key, Object.fromEntries(fields.map((f, i) => [f, values[i] ?? '']))]));
  return {districts, detail};
}

function load(code) {
  if (!files.has(code)) {
    const task = fetchJSON(`data/p/${encodeURIComponent(code)}.json`).then(readProvinceFile).catch(e => { files.delete(code); throw e; });
    files.set(code, task);
  }
  return files.get(code);
}

const settled = new Map();
/** Synchronous peek (null until loaded). */
export function provinceGeoNow(code) { return settled.get(code) || null; }
/** The file of a province code ("10" …), or of the listings without a province (code ''). */
export async function ensureProvinceGeo(code) {
  const key = code || NO_PROVINCE_FILE;
  const value = await load(key);
  settled.set(key, value);
  return value;
}
/** The detail of one listing, once its province file is here (null until then). */
export function detailNow(code, key) { return settled.get(code || NO_PROVINCE_FILE)?.detail.get(key) || null; }
