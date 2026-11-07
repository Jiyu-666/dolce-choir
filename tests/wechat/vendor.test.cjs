/**
 * vendor bundles 冒烟与对版测试：
 * 用 tests/choir/fixtures/satb.musicxml 跑通 loadScoreDoc → projectChoir → compilePerformance，
 * 数值断言与网页端 tests/choir/performance.test.ts 完全一致（B 声部 octave+1 speed×0.5 →
 * pitch [60]、durationSeconds 16/3），证明小程序端跑的是同一份实现而非简化重写。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { readFileSync } = require('node:fs');

const ROOT = path.join(__dirname, '..', '..');
const FIXTURE = readFileSync(path.join(ROOT, 'tests', 'choir', 'fixtures', 'satb.musicxml'), 'utf8');

const score = require(path.join(ROOT, 'miniprogram', 'vendor', 'score.js'));
const perf = require(path.join(ROOT, 'miniprogram', 'vendor', 'performance.js'));

test('vendor/score.js：loadScoreDoc 解析 satb 夹具', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  assert.equal(doc.songs.length, 1);
  assert.equal(doc.songs[0].parts.length, 4);
  assert.deepEqual(doc.songs[0].parts.map((p) => p.id), ['S', 'A', 'T', 'B']);
  assert.equal(doc.sourceFormat, 'musicxml');
});

test('vendor/performance.js：enumerateLanes 找到四条声部线', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  const lanes = perf.enumerateLanes(doc);
  assert.equal(lanes.length, 4);
  for (const id of ['S', 'A', 'T', 'B']) {
    assert.ok(lanes.some((l) => l.partId === id && l.voice === 1), `lane ${id}`);
  }
});

test('vendor/performance.js：与网页端相同的数值预期（对版）', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  // 与 tests/choir/performance.test.ts 第一条用例完全相同的断言
  const plan = perf.compilePerformance(doc, 'revision', { role: 'B', octave: 1, speed: 0.5 });
  assert.deepEqual(plan.notes.map((n) => n.pitch), [60]);
  assert.ok(Math.abs(plan.durationSeconds - 16 / 3) < 1e-9);
  assert.equal(plan.revision, 'revision');
});

test('vendor/performance.js：四声部音高各自正确（手工预期）', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  const expected = { S: 72, A: 69, T: 64, B: 48 }; // C5 A4 E4 C3（C4=60 约定，与网页端一致）
  for (const role of ['S', 'A', 'T', 'B']) {
    const plan = perf.compilePerformance(doc, 'r', { role });
    assert.deepEqual(plan.notes.map((n) => n.pitch), [expected[role]], `role ${role}`);
    assert.equal(plan.durationBeats, 4);
    assert.equal(plan.assumedInitialTempo, true);
  }
});

test('projectChoir：全确认映射产出规范化四声部 doc', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  const lanes = perf.enumerateLanes(doc);
  const names = { S: '女高', A: '女低', T: '男高', B: '男低' };
  const mapping = {
    version: 1,
    revision: 'r',
    bindings: ['S', 'A', 'T', 'B'].map((role) => {
      const lane = lanes.find((l) => l.partId === role);
      return { ...lane, role, name: names[role], confirmed: true };
    }),
  };
  const proj = perf.projectChoir(doc, mapping, 'r');
  assert.deepEqual(proj.issues, []);
  assert.ok(proj.doc);
  assert.equal(proj.doc.songs[0].parts.length, 4);
  assert.equal(proj.doc.songs[0].parts[0].id, 'choir-S');
  // 投影结果可直接喂 compilePerformance
  const plan = perf.compilePerformance(proj.doc, 'r', { role: 'S' });
  assert.deepEqual(plan.notes.map((n) => n.pitch), [72]);
});

test('projectChoir：未确认映射报告 unconfirmed issue', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  const lanes = perf.enumerateLanes(doc);
  const mapping = {
    version: 1,
    revision: 'r',
    bindings: ['S', 'A', 'T', 'B'].map((role) => {
      const lane = lanes.find((l) => l.partId === role);
      return { ...lane, role, name: role, confirmed: false };
    }),
  };
  const proj = perf.projectChoir(doc, mapping, 'r');
  assert.equal(proj.issues.filter((i) => i.code === 'unconfirmed').length, 4);
});

test('selectPerformance：裁切第二遍小节（与网页端语义一致）', () => {
  const doc = score.loadScoreDoc(FIXTURE);
  for (const p of doc.songs[0].parts) {
    const m = structuredClone(p.measures[0]);
    m.elements[0].onset = 1;
    m.elements[0].duration.divisions = 2;
    m.duration = 4;
    p.measures.push(m);
  }
  const plan = perf.compilePerformance(doc, 'r', { role: 'S', fromOccurrence: 1, toOccurrence: 1 });
  assert.equal(plan.notes[0].startBeat, 1);
  assert.equal(plan.notes[0].endBeat, 3);
  assert.equal(plan.rests.length, 2);
});
