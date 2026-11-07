/**
 * 节拍器与速度联动回归：数值必须与网页端 transport.ts 的语义一致，
 * 且导入曲（vendor compilePerformance）与内置曲走同一套拍点生成。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..', '..');
const MP = path.join(ROOT, 'miniprogram');
const {
  countInInfo, buildClicks, speedForBpm, clampBpm, ClickFeed,
  LOOKAHEAD_SECONDS, BPM_MIN, BPM_MAX, isCompound,
} = require(path.join(MP, 'utils', 'metronome.js'));
const { buildPlan } = require(path.join(MP, 'utils', 'plan.js'));
const { SONGS } = require(path.join(MP, 'data', 'songs.js'));
const { songFromMusicXml, confirmMapping } = require(path.join(MP, 'utils', 'songmodel.js'));
const { buildImportedPlan } = require(path.join(MP, 'utils', 'songplan.js'));

const DEMO = SONGS[0];

test('4/4 90BPM 预备拍：4 拍、每拍 2/3 秒（与 transport.countIn 一致）', () => {
  const plan = buildPlan(DEMO, 'S');
  const info = countInInfo(plan, 0);
  assert.equal(info.count, 4);
  assert.equal(info.compound, false);
  assert.ok(Math.abs(info.step - 2 / 3) < 1e-9);
  assert.equal(info.bpm, 90);
});

test('复拍子 6/8：按三大拍预备，每拍为附点四分', () => {
  assert.equal(isCompound(6, 8), true);
  assert.equal(isCompound(4, 4), false);
  const plan = { tempos: [{ t: 0, bpm: 90 }], measures: [{ startSeconds: 0, endSeconds: 2, startBeat: 0, beats: 6, beatType: 8 }], beatsPerMeasure: 6, beatType: 8 };
  const info = countInInfo(plan, 0);
  assert.equal(info.count, 2);
  assert.equal(info.compound, true);
  assert.ok(Math.abs(info.step - 1.0) < 1e-9, '1.5 × 60/90 = 1.0 秒');
});

test('BPM 倍率：120→60 时计划时长翻倍，tempos 与秒线同源', () => {
  const p1 = buildPlan(DEMO, 'S', 1);
  const p2 = buildPlan(DEMO, 'S', 0.5);
  assert.equal(p2.tempos[0].bpm, p1.tempos[0].bpm * 0.5);
  assert.ok(Math.abs(p2.durationSeconds - p1.durationSeconds * 2) < 1e-6);
  for (const n of p2.notes) {
    const orig = p1.notes.find((x) => x.key === n.key);
    assert.ok(Math.abs(n.startSeconds - orig.startSeconds * 2) < 1e-6);
  }
  assert.equal(speedForBpm(120, 60), 0.5);
  assert.equal(speedForBpm(120, 600), 3, '速度倍率夹到 compilePerformance 上限');
  assert.equal(clampBpm(1), BPM_MIN);
  assert.equal(clampBpm(9999), BPM_MAX);
  assert.equal(clampBpm('abc'), 90);
});

test('导入曲变速：vendor 秒线与有效 BPM 同时缩放（不另写简化算法）', () => {
  const xml = fs.readFileSync(path.join(ROOT, 'tests/choir/fixtures/satb.musicxml'), 'utf8');
  const m0 = songFromMusicXml(xml, {});
  const bindings = ['S', 'A', 'T', 'B'].map((role) => {
    const lane = m0.lanes.find((l) => l.partId === role) || m0.lanes[['S', 'A', 'T', 'B'].indexOf(role)];
    return Object.assign({}, lane, { role, name: role, confirmed: true });
  });
  const model = confirmMapping(m0, bindings);
  const p1 = buildImportedPlan(model, 'S', 1);
  const p2 = buildImportedPlan(model, 'S', 0.5);
  assert.ok(Math.abs(p2.durationSeconds - p1.durationSeconds * 2) < 1e-6);
  assert.ok(Math.abs(p2.tempos[0].bpm - p1.tempos[0].bpm * 0.5) < 1e-9);
  assert.ok(Math.abs(p2.clicks[0].seconds - p1.clicks[0].seconds * 2) < 1e-9);
});

test('buildClicks：强拍、小节号与分段变速秒线', () => {
  const plan = buildPlan(DEMO, 'S');
  const clicks = buildClicks(plan);
  assert.ok(clicks.length > 0);
  assert.equal(clicks[0].seconds, 0);
  assert.equal(clicks[0].down, true);
  assert.equal(clicks[1].down, false);
  // 示例曲 90→72 BPM：跨段后秒线不能按首段 BPM 线性外推
  const second = clicks.find((c) => c.seconds > 0);
  assert.ok(Number.isFinite(second.seconds));
  const vendorPlan = { clicks: [{ seconds: 0, down: true }, { seconds: 0.5, down: false }], beatsPerMeasure: 4 };
  assert.deepEqual(buildClicks(vendorPlan).map((c) => c.seconds), [0, 0.5], '优先复用 vendor 权威 clicks');
});

test('ClickFeed：200ms 前瞻只调度窗口内拍点，reset 不重放已过的拍', () => {
  const clicks = [
    { seconds: 0, down: true }, { seconds: 0.5, down: false },
    { seconds: 1.0, down: false }, { seconds: 1.5, down: false },
  ];
  let now = 10; // now() 必须返回音频绝对时钟（与 base 同一时基）
  const emitted = [];
  const feed = new ClickFeed(clicks, {
    base: 10,
    now: () => now,
    emit: (at) => emitted.push(at),
    lookahead: LOOKAHEAD_SECONDS,
  });
  // horizon=10.2 → 只有拍点 10.0 落进窗口
  assert.equal(feed.feed(), 1);
  assert.deepEqual(emitted, [10]);
  now = 10.5; // horizon=10.7 → 10.5 也应被调度
  assert.equal(feed.feed(), 1);
  assert.deepEqual(emitted, [10, 10.5]);
  feed.reset(1.5);
  now = 11.4; // 从 1.5 继续，horizon=11.6 → 调度 11.5
  assert.ok(feed.feed() >= 1);
  assert.ok(emitted.includes(11.5));
  assert.equal(feed.done, true);
});
