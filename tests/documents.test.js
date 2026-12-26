/**
 * The documents say what the data says: both numbers of the first screen, the rule for an area total, the points,
 * and the licence situation exactly as the research register records it — with the sentence that showing every
 * listing is at the owner's request, and never as a licence grant. Version, tag and dates agree across the tree.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {buildReport, readJSON, readText} from './helpers.js';

const report = buildReport(), s = report.summary, places = readJSON('data/places.json');
const n = v => new Intl.NumberFormat('en-US').format(v);
const docs = Object.fromEntries(['DATA_METHOD.md', 'PRODUCT_STATEMENT.md', 'README.md', 'AGENTS.md', 'llms.txt', 'handoff/README.md', 'handoff/VERIFICATION.md'].map(f => [f, readText(f)]));
const brief = readJSON('handoff/product-brief.json'), pkg = readJSON('package.json'), intent = readJSON('design-intent.json');
const rights = places.meta.rights.recordsByRights;

test('every document is plain Markdown or text: no byte-order mark, no trailing space, one final newline', () => {
  for (const [name, text] of Object.entries(docs)) {
    assert.ok(!text.startsWith('\uFEFF'), `${name}: no BOM`);
    assert.ok(text.endsWith('\n') && !text.endsWith('\n\n'), `${name}: one final newline`);
    for (const [i, line] of text.split('\n').entries()) assert.ok(!/[ \t]$/.test(line), `${name}:${i + 1} trailing space`);
    assert.ok(!/\\[*_#`]/.test(text), `${name}: raw Markdown, nothing escaped`);
  }
  assert.ok(!existsSync(new URL('../DATA_METHOD.md.txt', import.meta.url)));
});

test('the method, the statement and the README give both numbers and say why every listing is shown', () => {
  for (const name of ['DATA_METHOD.md', 'PRODUCT_STATEMENT.md', 'README.md']) {
    const t = docs[name];
    assert.ok(t.includes(n(s.records)), `${name}: every listing (${n(s.records)})`);
    assert.ok(t.includes(n(s.counted)), `${name}: the listings that pass the count rule (${n(s.counted)})`);
    assert.ok(t.includes(n(s.waiting)), `${name}: the listings that wait (${n(s.waiting)})`);
    assert.match(t, /ตามที่เจ้าของขอ/, `${name}: at the owner’s request`);
    assert.match(t, /ตำแหน่ง(?:ที่)?ยังไม่ยืนยัน/, `${name}: positions the register has not verified`);
    assert.match(t, /เกณฑ์นับของทะเบียนวิจัย/, `${name}: the register’s count rule`);
    assert.doesNotMatch(t, /ประเทศไทยมี(?:ศาสนสถาน|วัด)|ทั่วประเทศมี/, `${name}: never a count of the country’s places`);
  }
  assert.ok(docs['DATA_METHOD.md'].includes(places.meta.countRuleTh), 'the method quotes the count rule the data carries');
  assert.ok(docs['README.md'].includes(places.meta.countRuleTh));
  assert.ok(docs['AGENTS.md'].includes(places.meta.countRule));
  assert.ok(docs['llms.txt'].includes(places.meta.countRule));
});

test('the licence paragraph of the method is exact: which register states no licence, which roster is releasable, the counts and the date', () => {
  const t = docs['DATA_METHOD.md'];
  const section = t.slice(t.indexOf('## 4.'), t.indexOf('## 5.'));
  assert.match(section, /ทะเบียนวัด สำนักงานพระพุทธศาสนาแห่งชาติ ลงวันที่ 1 ก\.ค\. 2567 — แหล่ง\*\*ไม่ระบุสัญญาอนุญาต\*\*/);
  assert.ok(section.includes(`| ${n(rights.not_specified)} |`), 'the register’s rows');
  assert.match(section, /ทะเบียนวัดคาทอลิกตามกฎหมาย กรมการศาสนา ชุดข้อมูล พ\.ศ\. 2567 — ชุดเดียวที่ทะเบียนวิจัยบันทึกว่า\*\*เผยแพร่ได้\*\*/);
  assert.ok(section.includes(`| ${n(rights.open)} |`), 'the roster’s rows');
  assert.ok(section.includes(`| ${n(rights.not_assessed)} |`), 'every other source');
  assert.equal(rights.not_specified + rights.open + rights.not_assessed, s.records);
  assert.match(section, /ไม่ใช่การอนุญาตให้นำไปใช้ต่อ/);
  assert.match(section, /\*\*หน้าเว็บนี้แสดงทุกรายการ ไม่ว่ามาจากทะเบียนหรือทำเนียบใด ตามที่เจ้าของขอ\*\*/);
  assert.match(section, /ไม่ใช่การได้รับสัญญาอนุญาตจากแหล่งใด/, 'never a licence grant');
  assert.match(section, /`public_deployment_status` = `not_deployed`/);
  assert.doesNotMatch(t, /ได้รับอนุญาตแล้ว|อนุญาตให้เผยแพร่ทั้งหมด|เจ้าของอนุมัติ|อนุมัติแล้ว/, 'the request is never written as a permission');
  // The same facts, shorter, where a reader meets the page first.
  for (const name of ['README.md', 'PRODUCT_STATEMENT.md', 'llms.txt']) {
    assert.ok(docs[name].includes(n(rights.not_specified)) && docs[name].includes(n(rights.open)), `${name}: the two counts`);
    assert.match(docs[name], /ไม่ใช่การได้รับสัญญาอนุญาตจากแหล่ง|not a licence grant/, name);
  }
});

test('totals, places and points in the method are the build report’s', () => {
  const t = docs['DATA_METHOD.md'], p = report.points;
  for (const v of [s.outOfAreaTotals, s.records - s.outOfAreaTotals, s.inAreaTotals, s.withoutProvince, s.withDistrict, s.districtNotStated, s.districtLabelNotOfficial,
    p.drawn, p.drawnSelected, p.drawnUnselected, p.candidatePairs.pairs, p.candidatePairs.adminConflict, p.candidatePairs.outsideRowProvince, p.candidateRows.drawn]) {
    assert.ok(t.includes(n(v)), `DATA_METHOD.md states ${n(v)}`);
  }
  for (const [id, count] of Object.entries(s.byStatus)) if (id !== 'counted') assert.ok(t.includes(`| ${n(count)} |`), `${id}: ${count}`);
  for (const g of places.groups) assert.ok(t.includes(`| ${g.th} | ${n(s.byGroup[g.id])} | ${n(s.countedByGroup[g.id] ?? 0)} |`), g.id);
  for (const [id, count] of Object.entries(s.bySource)) assert.ok(t.includes(`| ${n(count)} | ${n(s.countedBySource[id] ?? 0)} |`), id);
  assert.ok(t.includes(report.masterExportSha256), 'the export is named by its SHA-256');
  assert.match(t, /คนในทะเบียนราษฎร/);
  assert.match(t, /ไม่ใช่จำนวนศาสนิกชน/);
});

test('0.2.0 · the method states the points found by a name, the grounds and the subdistricts as the build report has them', () => {
  const t = docs['DATA_METHOD.md'], name = report.namePoints, g = report.grounds, sub = report.subdistricts, p = report.points;
  const section = (from, to) => t.slice(t.indexOf(`## ${from}.`), to ? t.indexOf(`## ${to}.`) : undefined);
  assert.match(t, /^CityMETER · Temple รุ่น 0\.2\.0 /m);
  // 6 · the points, by class
  const s6 = section(6, 7);
  for (const v of [p.before.drawn, p.drawn, p.drawnSelected, p.drawnUnselected, p.drawnByClass.recordedByTheRegisterNotChecked, p.drawnByClass.foundByNameNotChecked, s.records - p.drawn]) assert.ok(s6.includes(n(v)), `section 6 states ${n(v)}`);
  for (const kind of places.points.filter(k => k?.byName)) assert.ok(s6.includes(`| ${kind.th} (ข้อ 11) | ${n(s.placedByKind[kind.id])} | วงกลวง · “ตำแหน่งยังไม่ยืนยัน” |`), kind.id);
  // 11 · found by a name
  const s11 = section(11, 12), notDrawn = Object.values(name.notDrawn).reduce((a, b) => a + b, 0);
  assert.ok(s11.includes(name.workbook.sha256), 'the workbook of the tabs is named by its SHA-256');
  assert.ok(s11.includes(`| รวม | ${n(name.workbook.rows)} | ${n(name.rowsThatKeepTheirPoint)} | ${n(name.drawn)} | ${n(notDrawn)} |`), 'every row of the tab: kept its point, drawn, not drawn');
  for (const [method, rows] of Object.entries(name.byMethod)) assert.match(s11, new RegExp(`\\| \`${method}\` [^|]+ \\| ${n(rows)} \\| [\\d,]+ \\| ${n(name.drawnByMethod[method])} \\|`), method);
  assert.match(s11, /`not_checked_place_by_place`/);
  const a = name.agreementWithPointsTheRowsKeep.statedByTheTab;
  assert.ok(s11.includes(`ค่ากลาง ${a.medianM} ม. · ไม่เกิน 100 ม. ${n(a.within100M)} แถว (${(a.shareWithin100M * 100).toFixed(2)}%) · ไม่เกิน 500 ม. ${n(a.within500M)} แถว (${Math.round(a.shareWithin500M * 100)}%) · ไกลที่สุด ${a.maxM} ม.`), 'how far the tab’s point lies from the point a listing keeps');
  assert.match(s11, /ไม่ใช่หลักฐานอิสระ/);
  assert.match(s11, /\*\*รายการที่มีจุดอยู่แล้วคงจุดเดิม\*\*/);
  assert.ok(s11.includes(`ไม่วาด ${n(notDrawn)} แถว: ${n(name.notDrawn.notMarkedForTheWeb)} แถวที่แท็บยังไม่ให้ใช้บนเว็บ และ ${n(name.notDrawn.religionTagNamesAnother)} แถวที่ป้ายศาสนาของรูปทรงเป็นศาสนาอื่น`));
  for (const [, province, was, now] of p.largestChanges) assert.ok(s11.includes(`| ${province} | ${n(was)} | ${n(now)} |`), province);
  // 12 · the sample, exactly
  const s12 = section(12, 13), c = name.sampleCheck, v = c.verdicts;
  assert.ok(s12.includes(`**${v.same_place} แถวยืนยันได้ว่าอยู่ที่เดียวกัน · ${v.name_in_area} แถวยืนยันได้เพียงว่า “มีสถานที่ชื่อนี้อยู่ในตำบลหรืออำเภอนี้” · ${v.wrong_place} แถวพบว่าผิดที่ · ${v.undecided} แถวตัดสินไม่ได้**`), 'the four numbers of the sample check');
  assert.match(s12, /สนับสนุน\*\*ชื่อและพื้นที่\*\*ของการจับคู่ ไม่ได้สนับสนุน\*\*ตำแหน่ง\*\*ของจุด/, 'the name and the area, not the position');
  assert.match(s12, /ไม่เรียกจุดชั้นนี้ว่าตรวจแล้วหรือยืนยันแล้ว/);
  assert.ok(s12.includes(`ตัวอย่าง ${c.rows} แถว`) && s12.includes('25 ธ.ค. 2569'));
  assert.match(s12, /ลิงก์หลักฐาน 60 รายการและผลรายแถวไม่ถูกเผยแพร่/);
  assert.doesNotMatch(s11 + s12, /https?:\/\//, 'no evidence link');
  // 13 · grounds, buildings, the view from above
  const s13 = section(13, 14), sizes = Object.values(g.files);
  for (const x of [g.rowsNamingGrounds, g.published, g.publishedOnRowsThatKeepTheirPoint, g.publishedOnRowsDrawnByName, g.sqm.smallest, g.sqm.median, g.sqm.largest, sizes.reduce((x1, x2) => x1 + x2, 0), Math.max(...sizes)]) assert.ok(s13.includes(n(x)), `section 13 states ${n(x)}`);
  assert.ok(s13.includes(`${sizes.length} ไฟล์`));
  assert.ok(s13.includes('“© OpenStreetMap contributors (ODbL 1.0)”'));
  assert.ok(s13.includes('“บริเวณตามแผนที่ OpenStreetMap ไม่ใช่เนื้อที่ตามเอกสารสิทธิ์”'));
  assert.match(s13, /ไม่ใช้จัดอันดับ/);
  assert.match(s13, /ภายใน 25 ม\./);
  assert.match(s13, /“ยังไม่พบอาคารในแผนที่ตรงจุดนี้”/);
  assert.match(s13, /มองจากด้านบน ใช้กล้องแบบ `model` ของชุดกลาง \(ก้ม 60 องศา หัน 28 องศา มุมรับภาพ 14 องศา\) ไม่ใช้มุมระดับสายตา/);
  assert.match(s13, /ซูมไม่เกิน 16\.5/);
  // 14 · subdistricts
  const s14 = section(14, 15), no = sub.notInSubdistrict, lost = Object.values(no).reduce((x1, x2) => x1 + x2, 0);
  for (const x of [sub.subdistricts, sub.subdistrictsWithListing, sub.inSubdistrict, sub.by.byPoint, sub.by.byExactName, lost, sub.inDistrict, sub.notInDistrict, ...Object.values(sub.whatTheTextSaysOfRowsAPointPlaces)]) assert.ok(s14.includes(n(x)), `section 14 states ${n(x)}`);
  for (const x of Object.values(no)) assert.ok(s14.includes(`| ${n(x)} |`), `a row of the table for ${n(x)}`);
  assert.equal(sub.inSubdistrict + lost, s.records);
  assert.match(s14, /ไม่เดาจากตัวสะกดที่ใกล้เคียง/);
  assert.match(s14, /จุดไม่ย้ายรายการข้ามอำเภอ/);
  // the limits name the new things, and no document calls a point found by a name verified
  const s10 = section(10, 11);
  for (const x of [p.drawnUnselected, name.drawn, lost]) assert.ok(s10.includes(n(x)), `the limits state ${n(x)}`);
  for (const [file, text] of Object.entries(docs)) assert.doesNotMatch(text, /พบจากชื่อ[^\n.]{0,40}(?:ยืนยันแล้ว|ตรวจแล้ว)|found (?:by|under) [^\n.]{0,60}(?:is|are) verified/, `${file}: a point found by a name is never called verified`);
  // the same numbers where a reader meets the page first
  for (const file of ['README.md', 'PRODUCT_STATEMENT.md', 'llms.txt']) for (const x of [p.drawn, p.drawnUnselected, name.drawn, g.published, sub.inSubdistrict, lost]) assert.ok(docs[file].includes(n(x)), `${file} states ${n(x)}`);
  assert.match(docs['AGENTS.md'], /^## The rules of release 0\.2\.0$/m);
  assert.match(docs['AGENTS.md'], /Never call such a point verified, checked or confirmed\./);
  assert.match(docs['AGENTS.md'], /An opened listing is seen from above: the shared camera's `model` preset \(pitch 60°, bearing 28°, a 14° field of view\)/);
  // the machine brief
  const d = brief.data;
  assert.equal(d.namePoints.drawn, name.drawn);
  assert.equal(d.namePoints.rowsThatKeepTheirPoint, name.rowsThatKeepTheirPoint);
  assert.deepEqual(d.namePoints.notDrawn, name.notDrawn);
  assert.deepEqual({same_place: d.namePoints.sampleCheck.same_place, name_in_area: d.namePoints.sampleCheck.name_in_area, wrong_place: d.namePoints.sampleCheck.wrong_place, undecided: d.namePoints.sampleCheck.undecided}, v);
  assert.equal(d.namePoints.sampleCheck.reading, c.reading);
  assert.equal(d.grounds.published, g.published);
  assert.equal(d.grounds.files.count, sizes.length);
  assert.equal(d.subdistricts.listingsInASubdistrict, sub.inSubdistrict);
  assert.equal(d.subdistricts.listingsInNoSubdistrict, lost);
  assert.equal(d.counts.points.foundByNameNotChecked, name.drawn);
  assert.equal(d.counts.points.drawnInRelease012, p.before.drawn);
  assert.deepEqual(d.counts.points.byKind, s.placedByKind);
  assert.equal(d.counts.withGrounds, s.withGrounds);
});

test('the rule for map labels is written where a reader and a maintainer look', () => {
  assert.match(docs['DATA_METHOD.md'], /ป้ายชื่อพื้นที่บนแผนที่ขึ้นเฉพาะพื้นที่ที่มีรายการอยู่ในยอดตามตัวกรองขณะนั้น[^\n]*พื้นที่ที่เป็นศูนย์ยังคงสีของค่าศูนย์บนแผนที่[^\n]*ไม่มีป้าย/);
  assert.match(docs['AGENTS.md'], /Map labels \(0\.1\.1\): [^\n]*an area gets a label only when a listing is added into its total, or when it is the selected area/);
});

test('one version, one tag, one release day and one read day across the tree', () => {
  const html = readText('index.html');
  const tags = [...new Set([...html.matchAll(/\?v=([0-9]{8}-r[0-9]+)/g)].map(m => m[1]))];
  assert.equal(tags.length, 1);
  assert.match(pkg.version, /^0\.2\.\d+$/);
  assert.equal(brief.releases.at(-1).version, pkg.version, 'the newest release of the brief is the version of the package');
  assert.equal(brief.releases.at(-1).date, brief.updatedOn);
  assert.equal(brief.releases[0].version, '0.1.0');
  assert.equal(pkg.name, 'citymeter-temple');
  assert.equal(brief.productVersion, pkg.version);
  assert.equal(intent.productVersion, pkg.version);
  assert.equal(brief.productId, pkg.name);
  assert.equal(brief.releaseTag, tags[0]);
  assert.equal(brief.delivery.cacheTag, `?v=${tags[0]}`);
  assert.equal(brief.updatedOn.replace(/-/g, ''), tags[0].slice(0, 8), 'the tag is the release day');
  assert.ok(report.builtOn <= brief.updatedOn, 'the data was built on the release day or before it');
  assert.equal(intent.updatedOn, brief.updatedOn);
  assert.equal(brief.data.masterReadOn, places.meta.readOn);
  assert.equal(brief.data.master.exportSha256, report.masterExportSha256);
  assert.equal(brief.repository, 'https://github.com/montri-th/temple');
  assert.equal(brief.liveUrl, 'https://montri-th.github.io/temple/');
  assert.equal(brief.shell.version, readJSON('js/shell/manifest.json').version);
  assert.match(docs['handoff/VERIFICATION.md'], new RegExp(`release ${pkg.version.replace(/\./g, '\\.')} \\(${brief.updatedOn}\\)`));
  assert.match(docs['AGENTS.md'], /^Started 2026-12-25 \(release 0\.1\.0\)/m, 'the day the repository started does not move with a release');
  for (const r of brief.releases.slice(1)) assert.ok(docs['AGENTS.md'].includes(`Release ${r.version} (${r.date}): ${r.note}.`), `AGENTS.md names release ${r.version}`);
});

test('the machine brief carries the same counts as the data, and its fixtures are the data’s', () => {
  const c = brief.data.counts;
  assert.equal(c.listings, s.records);
  assert.equal(c.passCountRule, s.counted);
  assert.equal(c.waiting, s.waiting);
  assert.equal(c.outOfAreaTotals, s.outOfAreaTotals);
  assert.equal(c.nationalTotal, s.records - s.outOfAreaTotals);
  assert.equal(c.points.drawn, report.points.drawn);
  assert.equal(c.points.positionNotVerified, report.points.drawnUnselected);
  assert.equal(c.withheld, 0);
  assert.deepEqual(brief.data.rights.asTheRegisterRecords, rights);
  const f = brief.firstFinding.fixtures;
  assert.equal(f.total, c.nationalTotal);
  assert.equal(f.sharePercent, Math.round((f.count / f.total) * 100));
  for (const [rel, hash] of Object.entries(brief.data.files)) assert.equal(hash, report.files[rel].sha256, rel);
  // What is live is recorded in one place, the verification record (its live section is written after a publish).
  assert.equal(brief.publication.record, 'handoff/VERIFICATION.md');
  assert.equal(brief.publication.status, undefined, 'the brief does not say what is live');
  assert.match(docs['handoff/VERIFICATION.md'], /^## Live$/m, 'the verification record has its live section');
});
