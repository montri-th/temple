// The demo stays out of search engines, its group label follows the dataset registry, and no line of the page reads
// as a count of the country's places of worship.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the page asks search engines not to index it, with no signal that contradicts it', () => {
  assert.equal((html.match(/<meta name="robots" content="noindex, nofollow">/g) || []).length, 1);
  assert.doesNotMatch(html, /<link rel="canonical"[^>]*landometer\.com/);
  assert.ok(!existsSync(new URL('../sitemap.xml', import.meta.url)), 'a noindex demo has no sitemap');
});

test('the group label follows the dataset registry: LIVING', () => {
  assert.deepEqual(html.match(/CITYMETER · (LAND|LOCATION|LIVING)</g), ['CITYMETER · LIVING<']);
});

test('the page is in Thai and in English, and names itself Temple', () => {
  assert.match(html, /<meta name="citymeter:languages" content="th en">/);
  assert.match(html, /<html lang="th"/);
  assert.match(html, /<title>Temple · CityMETER<\/title>/);
  assert.match(html, /<h1 id="dataset-title"[^>]*>Temple<\/h1>/);
  assert.match(html, /data-public="https:\/\/montri-th\.github\.io\/temple\/"/);
});

test('no description of the page reads as “Thailand has N places of worship”', () => {
  const descriptions = [...html.matchAll(/<meta (?:name|property)="(?:description|og:description|twitter:description)" content="([^"]*)"/g)].map(m => m[1]);
  assert.ok(descriptions.length >= 2);
  for (const d of descriptions) {
    assert.match(d, /รายการ/, 'the unit is a listing');
    assert.match(d, /ทะเบียนวิจัย/);
    assert.doesNotMatch(d, /\d{2},\d{3}\s*(?:แห่ง|วัด|ศาสนสถาน)/, 'no count of places');
    assert.doesNotMatch(d, /ประเทศไทยมี|ทั่วประเทศมี/);
  }
});
