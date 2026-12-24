import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/*
 * A module loaded under two addresses is loaded twice, and right after a release the copy without a cache tag can come
 * from the browser cache while the tagged copy is fresh — a missing export then stops the whole page. So: every import
 * inside js/ is a bare relative specifier, and index.html's import map gives every module its one tagged address.
 */
const root = new URL('../', import.meta.url);
const html = fs.readFileSync(new URL('index.html', root), 'utf8');
const own = fs.readdirSync(new URL('js/', root)).filter(n => n.endsWith('.js'));
const shell = fs.readdirSync(new URL('js/shell/', root)).filter(n => n.endsWith('.js'));

test('every import inside js/ is a relative specifier without a cache tag', () => {
  for (const [dir, list] of [['js/', own], ['js/shell/', shell]]) {
    for (const f of list) {
      const src = fs.readFileSync(new URL(`${dir}${f}`, root), 'utf8');
      for (const m of src.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+'([^']+)'/gm)) {
        assert.match(m[1], /^\.{1,2}\/[A-Za-z0-9_./-]+\.js$/, `${dir}${f}: ${m[1]}`);
        assert.ok(fs.existsSync(new URL(m[1], new URL(`${dir}${f}`, root))), `${dir}${f} imports a file that exists: ${m[1]}`);
      }
      for (const m of src.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)) assert.doesNotMatch(m[1], /\?v=/, `${dir}${f}: dynamic import without a tag`);
    }
  }
});

test('the import map gives every module of the page its one tagged address, and the page carries one cache tag', () => {
  const map = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const tags = new Set([...html.matchAll(/\?v=([0-9]{8}-r[0-9]+)/g)].map(m => m[1]));
  assert.equal(tags.size, 1, `one cache tag in index.html: ${[...tags].join(', ')}`);
  const [tag] = tags;
  for (const f of own) assert.equal(map[`./js/${f}`], `./js/${f}?v=${tag}`, `js/${f}`);
  // launch.js is the one classic script of the shell: it is loaded by its own tag, before any module.
  for (const f of shell.filter(n => n !== 'launch.js')) assert.equal(map[`./js/shell/${f}`], `./js/shell/${f}?v=${tag}`, `js/shell/${f}`);
  assert.match(html, new RegExp(`<script src="js/shell/launch\\.js\\?v=${tag}"`));
  assert.equal(map['./js/shell/launch.js'], undefined);
  for (const [from, to] of Object.entries(map)) {
    assert.ok(fs.existsSync(new URL(from, root)), `${from} exists`);
    assert.equal(to, `${from}?v=${tag}`);
  }
  for (const m of html.matchAll(/(?:href|src)="((?!https?:|#|data:)[^"?]+\.(?:css|js))(\?v=[^"]*)?"/g)) assert.equal(m[2], `?v=${tag}`, `${m[1]} carries the tag`);
});

test('no module of the sibling this page was copied from is left behind', () => {
  for (const gone of ['stores-layer.js', 'brand-logos.js', 'venue-level.js', 'spatial-layer.js', 'spatial-store.js', 'venue-xray.js']) assert.ok(!own.includes(gone), gone);
  assert.ok(!fs.existsSync(new URL('grocery.css', root)));
  assert.match(html, /<link rel="stylesheet" href="temple\.css\?v=/);
});
