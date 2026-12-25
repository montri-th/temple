/**
 * Pins at street level: one HTML marker per listing with a point in view, never aggregated (below zoom 14 the WebGL
 * dots of js/places-layer.js carry the points).
 *
 * The coordinates are projected every frame; co-located points receive a bounded screen-space slot near their own
 * anchor (separatePins) and a leader line joins the hovered or selected pin back to its point. A pin is a real
 * <button>: Tab reaches the tour, the arrow keys move along it, Enter opens the listing.
 * A point the research register has not checked is a hollow pin (.is-unverified) and says “ตำแหน่งยังไม่ยืนยัน” in its
 * name: the cue is the shape, the colour stays the group's.
 */
import {hasPoint} from './model.js';
import {projectPoint} from './camera.js';

/** Full-size pins only from this zoom: the 3D overview stays calm. */
export const PIN_MIN_ZOOM = 14;
/** At most this many HTML pins at once (the listings nearest the view centre). */
export const MAX_PINS = 450;
const intersects = (a, b, gap = 0) => a.left < b.right + gap && a.right > b.left - gap && a.top < b.bottom + gap && a.bottom > b.top - gap;
const inside = (p, b) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom;
const pointBox = (x, y, size) => ({left: x - size / 2, right: x + size / 2, top: y - size / 2, bottom: y + size / 2});

export const isSourceVisible = (point, bounds) => inside(point, bounds) && !(bounds.exclusions || []).some(b => inside(point, b));

/**
 * Compact display-only slots. A strict source-distance cap replaces any
 * viewport-wide fan. The caller supplies only unobscured source anchors.
 */
export function separatePins(points, bounds, spacing = 8, {minSpacing = 0.5, maxOffset = 36} = {}) {
  if (!points.length) return [];
  const sorted = [...points].sort((a, b) => a.id.localeCompare(b.id));
  for (let pitch = spacing; pitch >= minSpacing; pitch = pitch > 2 ? pitch - 1 : pitch / 2) {
    const offsets = [], used = new Map(), placed = [];
    const ring = Math.ceil(maxOffset / pitch);
    for (let dx = -ring; dx <= ring; dx++) for (let dy = -ring; dy <= ring; dy++) {
      const x = dx * pitch, y = dy * pitch, d = x * x + y * y;
      if (d <= maxOffset * maxOffset + 0.001) offsets.push({x, y, d});
    }
    offsets.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
    const collision = (x, y) => {
      const cx = Math.floor(x / pitch), cy = Math.floor(y / pitch);
      for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) {
        for (const q of used.get(`${a},${b}`) || []) if (Math.abs(x - q.x) < pitch - 0.001 && Math.abs(y - q.y) < pitch - 0.001) return true;
      }
      return false;
    };
    for (const p of sorted) {
      let found = null;
      for (const o of offsets) {
        const x = p.x + o.x, y = p.y + o.y, box = pointBox(x, y, pitch);
        if (box.left < bounds.left || box.right > bounds.right || box.top < bounds.top || box.bottom > bounds.bottom ||
            (bounds.exclusions || []).some(b => intersects(box, b)) || collision(x, y)) continue;
        found = {...p, x, y, anchorX: p.x, anchorY: p.y, spacing: pitch};
        break;
      }
      if (!found) break;
      placed.push(found);
      const key = `${Math.floor(found.x / pitch)},${Math.floor(found.y / pitch)}`;
      if (!used.has(key)) used.set(key, []);
      used.get(key).push(found);
    }
    if (placed.length === sorted.length) return placed;
  }
  throw new Error('Local viewport is too small for individual pins');
}

/**
 * Mount the pin overlay on a MapLibre map container.
 * options.reservedBottom(): px at the bottom of the map that overlays cover.
 * options.onSelect(row): called when a pin is activated.
 * options.onLayout(stats): visible pin counts after each layout.
 * options.describe(row): the pin's accessible name (the page supplies group and status words).
 * options.roofOf(row): [lon, lat, metres] when the listing's marker stands on the roof of the building its point is
 *   in (the open listing, 0.2.0), else null. Only the drawn marker moves: the listing keeps its own point.
 */
export function installPlacePins(map, container, {onSelect, onLayout, reservedBottom = () => 90, describe = row => row.name, roofOf = () => null} = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'store-pin-overlay';
  overlay.setAttribute('aria-label', 'หมุดรายการ ใช้ลูกศรเลือกหมุดถัดไป');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('pin-leaders');
  svg.setAttribute('aria-hidden', 'true');
  const leader = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  const anchor = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  anchor.setAttribute('r', '3');
  svg.append(leader, anchor);
  overlay.append(svg);
  container.append(overlay);

  let entries = [], frame = 0, activeId = '', selectedId = '', hoveredId = '';
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); };

  function layout() {
    const width = container.clientWidth, height = container.clientHeight;
    const panel = container.closest('.map-panel'), rect = container.getBoundingClientRect();
    panel.classList.toggle('is-tight', height < 480);
    const obstacle = e => { const b = e.getBoundingClientRect(); return {left: b.left - rect.left - 3, right: b.right - rect.left + 3, top: b.top - rect.top - 3, bottom: b.bottom - rect.top + 3}; };
    const blockers = [...panel.querySelectorAll('.map-toolbar button, .area-label:not([hidden]), .map-legend, .map-status, .map-aha, .maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left')]
      .filter(e => e.offsetWidth && e.offsetHeight).map(obstacle);
    const bounds = {left: 5, right: width - 5, top: 5, bottom: Math.max(6, height - reservedBottom()), exclusions: blockers};
    const zoom = map.getZoom();
    overlay.classList.toggle('is-overview', zoom < 12);
    overlay.classList.toggle('is-midzoom', zoom >= 12 && zoom < 14);
    const projected = [];
    for (const e of entries) {
      const roof = roofOf(e.row);
      const p = roof ? projectPoint(map, roof) : map.project([e.row.lon, e.row.lat]);
      const visible = Number.isFinite(p.x) && Number.isFinite(p.y) && isSourceVisible(p, bounds);
      e.button.hidden = !visible;
      if (visible) projected.push({id: e.row.key, x: p.x, y: p.y, entry: e});
    }
    const pitch = zoom >= 13 ? 9 : zoom >= 11 ? 5 : zoom >= 8 ? 3 : 1.5;
    const maxOffset = zoom >= 13 ? 40 : zoom >= 11 ? 24 : zoom >= 8 ? 14 : 8;
    let placed;
    try { placed = separatePins(projected, bounds, pitch, {minSpacing: 0.125, maxOffset}); }
    catch { placed = projected.map(p => ({...p, anchorX: p.x, anchorY: p.y, spacing: 1})); }
    const ids = placed.map(p => p.id);
    if (!ids.includes(activeId)) activeId = ids[0] || '';
    for (const p of placed) {
      const {button} = p.entry;
      button.style.left = `${p.x}px`;
      button.style.top = `${p.y}px`;
      button.style.setProperty('--pin-size', `${Math.max(0.5, Math.min(9, p.spacing - 0.75))}px`);
      button.tabIndex = p.id === activeId ? 0 : -1;
      button.dataset.displaced = String(Math.hypot(p.x - p.anchorX, p.y - p.anchorY) > 2);
    }
    const focus = placed.find(p => p.id === (hoveredId || selectedId));
    svg.style.display = focus ? '' : 'none';
    if (focus) {
      for (const [k, v] of Object.entries({x1: focus.anchorX, y1: focus.anchorY, x2: focus.x, y2: focus.y})) leader.setAttribute(k, v);
      anchor.setAttribute('cx', focus.anchorX);
      anchor.setAttribute('cy', focus.anchorY);
    }
    overlay.dataset.visiblePins = String(placed.length);
    onLayout?.({visiblePins: placed.length, zoom});
  }

  /** rows = the listings with a point to show as pins (the page passes the ones in view, nearest the centre first). */
  function update(rows) {
    for (const e of entries) e.button.remove();
    entries = [];
    for (const row of rows.filter(hasPoint)) {
      const button = document.createElement('button'), dot = document.createElement('span');
      button.type = 'button';
      button.className = `store-pin${row.selectedPoint ? '' : ' is-unverified'}`;
      button.dataset.placeId = row.key;
      button.dataset.group = row.group;
      const text = describe(row);
      button.setAttribute('aria-label', text);
      button.title = text;
      dot.className = 'pin-dot';
      dot.setAttribute('aria-hidden', 'true');
      button.append(dot);
      overlay.append(button);
      button.classList.toggle('is-selected', selectedId === row.key);
      button.onclick = () => { select(row.key); onSelect?.(row); };
      button.onmouseenter = () => { hoveredId = row.key; schedule(); };
      button.onmouseleave = () => { hoveredId = ''; schedule(); };
      button.onfocus = () => { activeId = row.key; hoveredId = row.key; for (const e of entries) e.button.tabIndex = e.row.key === activeId ? 0 : -1; schedule(); };
      button.onblur = () => { hoveredId = ''; schedule(); };
      button.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const visible = entries.filter(e => !e.button.hidden), i = visible.findIndex(e => e.row.key === row.key);
        const j = event.key === 'Home' ? 0 : event.key === 'End' ? visible.length - 1 : (i + (['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : -1) + visible.length) % visible.length;
        visible[j]?.button.focus();
      };
      entries.push({row, button});
    }
    schedule();
  }

  function select(id) {
    selectedId = id;
    for (const e of entries) e.button.classList.toggle('is-selected', e.row.key === id);
    schedule();
  }

  map.on('move', schedule);
  map.on('resize', schedule);
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  resize?.observe(container);
  return {
    update, select, layout: schedule,
    dispose() { cancelAnimationFrame(frame); map.off('move', schedule); map.off('resize', schedule); resize?.disconnect(); overlay.remove(); },
  };
}
