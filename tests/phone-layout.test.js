// The key, the finding and the map's attribution on a phone: no card stands over the attribution while it is open,
// and the finding keeps clear of the key by the key's live height.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const root = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles.css', root), 'utf8');
const own = readFileSync(new URL('temple.css', root), 'utf8');
const app = readFileSync(new URL('js/app.js', root), 'utf8');

test('phone: the key and the finding stand above the attribution where they would cover it, by live heights', () => {
  assert.match(app, /function trackAttribution\(map\)/);
  assert.match(app, /state\.attribObserver = trackAttribution\(state\.map\);/);
  assert.match(app, /setProperty\('--attrib-height'/);
  assert.match(app, /setProperty\('--legend-height'/);
  const phone = css.slice(css.indexOf('@media (max-width: 760px) and (orientation: portrait)'));
  assert.match(app, /classList\.toggle\('is-key-lifted', lifted\)/);
  assert.match(app, /classList\.toggle\('is-crowded', /);
  assert.match(app, /new ResizeObserver\(schedule\)/, 'measured once a frame, not inside the observer callback');
  assert.match(phone, /\.map-panel\.is-key-lifted \.map-legend \{ bottom: calc\(var\(--bottom-panel-height\) \+ var\(--attrib-height, 40px\) \+ 14px\); \}/);
  assert.match(phone, /\.map-panel\.is-key-lifted \.map-aha \{ bottom: calc\(var\(--bottom-panel-height\) \+ var\(--attrib-height, 40px\) \+ var\(--legend-height, \d+px\) \+ 22px\); \}/);
  assert.match(phone, /\.map-panel\.is-crowded \.map-aha \{ display: none; \}/);
  assert.match(phone, /\n  \.map-aha \{ bottom: calc\(var\(--bottom-panel-height\) \+ var\(--legend-height, \d+px\) \+ 16px\); \}/);
});

test('phone: no later stylesheet gives the finding a fixed offset again', () => {
  for (const [name, text] of [['temple.css', own], ['navigation.css', readFileSync(new URL('navigation.css', root), 'utf8')]]) {
    assert.doesNotMatch(text, /\.map-aha \{ bottom:/, `${name}: the finding's place comes from styles.css`);
  }
});

test('no text of the page is set below 12 px, and no data colour is dimmed', () => {
  // styles.css is the family's base sheet; temple.css raises its few small captions.
  const small = [...css.matchAll(/([^{}]+)\{[^{}]*?font(?:-size)?:[^;{}]*?\b(8|9|10|11)(?:\.\d+)?px/g)].flatMap(m => m[1].trim().split(/\s*,\s*/));
  assert.ok(small.length > 0, 'the base sheet does have small captions');
  const start = own.indexOf('Nothing on this page is set below 12 px');
  const raise = own.slice(start, own.indexOf('}', start));
  assert.match(raise, /\{ font-size: 12px;\s*$/);
  for (const selector of small) assert.ok(raise.includes(selector), `temple.css raises “${selector}”`);
  assert.doesNotMatch(own, /font(?:-size)?:[^;{}]*?\b(8|9|10|11)(?:\.\d+)?px/, 'temple.css sets nothing below 12 px');
  for (const line of own.split('\n').filter(l => /group-|scale-count|mix-fill|rank-fill|category-swatch|pin-dot/.test(l))) assert.doesNotMatch(line, /opacity\s*:/, line.slice(0, 80));
});
