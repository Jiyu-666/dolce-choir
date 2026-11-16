/**
 * sha256 / 内部歌曲模型 / 导入曲练唱视图 的纯逻辑测试。
 * 预期值手工列出：SHA-256 用公开测试向量；音高/度数按 satb.musicxml 手工读谱。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { readFileSync } = require('node:fs');

const ROOT = path.join(__dirname, '..', '..');
const FIXTURE = readFileSync(path.join(ROOT, 'tests', 'choir', 'fixtures', 'satb.musicxml'), 'utf8');

const { sha256Text } = require(path.join(ROOT, 'miniprogram', 'utils', 'sha256.js'));
const { songFromMusicXml, confirmMapping } = require(path.join(ROOT, 'miniprogram', 'utils', 'songmodel.js'));
const { buildImportedPlan } = require(path.join(ROOT, 'miniprogram', 'utils', 'songplan.js'));

test('sha256 公开测试向量', () => {
  assert.equal(
    sha256Text(''),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  );
  assert.equal(
    sha256Text('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
  assert.equal(
    sha256Text('石榴籽练唱器'),
    sha256Text('石榴籽练唱器'),
    '同一文本指纹稳定',
  );
});

test('songFromMusicXml：模型字段与 lanes', () => {
  const model = songFromMusicXml(FIXTURE, { fallbackTitle: 'x' });
  assert.equal(model.id, 'imp-' + model.revision.slice(0, 12));
  assert.equal(model.title, 'Choir test'); // work-title
  assert.equal(model.source, 'musicxml');
  assert.equal(model.revision.length, 64);
  assert.equal(model.lanes.length, 4);
  assert.equal(model.mapping, null);
  assert.deepEqual(
    { beats: model.meta.beats, beatType: model.meta.beatType },
    { beats: 4, beatType: 4 },
  );
  // 无 tempo 事件 → 缺省假定 90 BPM（与网页端一致）
  assert.equal(model.meta.bpmDefault, 90);
  assert.equal(model.meta.bpmAssumed, true);
});

test('confirmMapping：缺声部或非双份绑定被拒绝', () => {
  const model = songFromMusicXml(FIXTURE, {});
  const lanes = model.lanes;
  assert.throws(() => confirmMapping(model, []), /完整绑定/);
  const dup = [
    { role: 'S', ...lanes[0], name: 'S', confirmed: true },
    { role: 'S', ...lanes[1], name: 'S2', confirmed: true },
    { role: 'A', ...lanes[2], name: 'A', confirmed: true },
    { role: 'T', ...lanes[3], name: 'T', confirmed: true },
  ];
  assert.throws(() => confirmMapping(model, dup), /恰好绑定一次/);
});

test('buildImportedPlan：音高、度数、时值形状（手工预期）', () => {
  const model = songFromMusicXml(FIXTURE, {});
  const bindings = ['S', 'A', 'T', 'B'].map((role) => {
    const lane = model.lanes.find((l) => l.partId === role);
    return { ...lane, role, name: role, confirmed: true };
  });
  const confirmed = confirmMapping(model, bindings);

  const expectedPitch = { S: 72, A: 69, T: 64, B: 48 };
  for (const role of ['S', 'A', 'T', 'B']) {
    const view = buildImportedPlan(confirmed, role, 1);
    assert.equal(view.notes.length, 1, role);
    const n = view.notes[0];
    assert.equal(n.pitch, expectedPitch[role], role);
    assert.equal(n.measure, 1, role);
    assert.equal(n.beats, 4, role);
    // C 大调：C/A/E 均为自然音级；C=1、A=6、E=3
    const expectedDegree = { S: 1, A: 6, T: 3, B: 1 };
    assert.equal(n.degree.number, expectedDegree[role], role + ' degree');
    assert.equal(n.shape.sustains, 3, role + ' 全音符三条延时线');
    assert.equal(view.durationBeats, 4);
    // 假定 90 BPM：4 拍 × 60/90 = 8/3 秒
    assert.ok(Math.abs(view.durationSeconds - 8 / 3) < 1e-9, role);
    assert.equal(view.bpmDefault, 90);
    assert.equal(view.bpmAssumed, true);
  }
  // 高八度点：S 的 C5 → octaveShift 应为 +1
  const s = buildImportedPlan(confirmed, 'S', 1);
  assert.equal(s.notes[0].degree.octaveShift, 1);
  // B 的 C3 → octaveShift -1
  const b = buildImportedPlan(confirmed, 'B', 1);
  assert.equal(b.notes[0].degree.octaveShift, -1);
});

test('buildImportedPlan：speed 缩放时长（BPM 联动基础）', () => {
  const model = songFromMusicXml(FIXTURE, {});
  const bindings = ['S', 'A', 'T', 'B'].map((role) => {
    const lane = model.lanes.find((l) => l.partId === role);
    return { ...lane, role, name: role, confirmed: true };
  });
  const confirmed = confirmMapping(model, bindings);
  const slow = buildImportedPlan(confirmed, 'S', 0.5);
  assert.ok(Math.abs(slow.durationSeconds - 16 / 3) < 1e-9);
});

test('buildImportedPlan：未确认映射报错', () => {
  const model = songFromMusicXml(FIXTURE, {});
  assert.throws(() => buildImportedPlan(model, 'S', 1), /声部映射未确认/);
});

// ─── WX-01 缺陷 1：同一 XML 换分配后，练唱计划必须跟随新映射 ───

/** 按角色绑定指定来源 lane（satb 夹具 partId 恰为 S/A/T/B）。 */
function bindRole(model, role, partId) {
  const lane = model.lanes.find((l) => l.partId === partId);
  return { ...lane, role, name: role, confirmed: true };
}

test('buildImportedPlan：同一 revision 换分配后按新映射投影（WX-01 缺陷 1）', () => {
  const model = songFromMusicXml(FIXTURE, {});
  const first = confirmMapping(model, ['S', 'A', 'T', 'B'].map((r) => bindRole(model, r, r)));
  assert.equal(buildImportedPlan(first, 'S', 1).notes[0].pitch, 72, '原分配女高唱 C5=72');

  // 同一进程、同一 XML、同一 revision，仅互换 S/A 来源后再次确认
  const swapped = confirmMapping(model, [
    bindRole(model, 'S', 'A'),
    bindRole(model, 'A', 'S'),
    bindRole(model, 'T', 'T'),
    bindRole(model, 'B', 'B'),
  ]);
  assert.equal(swapped.revision, first.revision, 'XML 未变，revision 不变');
  assert.equal(buildImportedPlan(swapped, 'S', 1).notes[0].pitch, 69, '换分配后女高应唱 A4=69');
  assert.equal(buildImportedPlan(swapped, 'A', 1).notes[0].pitch, 72, '换分配后女低应唱 C5=72');
});

test('buildImportedPlan：已生成有效派生谱后，未确认/无效映射仍被拒绝（WX-01 缺陷 1）', () => {
  const model = songFromMusicXml(FIXTURE, {});
  const ok = confirmMapping(model, ['S', 'A', 'T', 'B'].map((r) => bindRole(model, r, r)));
  assert.equal(buildImportedPlan(ok, 'S', 1).notes[0].pitch, 72, '先让缓存里存在一份有效派生谱');

  assert.throws(() => buildImportedPlan(model, 'S', 1), /声部映射未确认/,
    '映射被清空后不得借旧派生谱通过');
  const wrongRevision = { ...ok, mapping: { ...ok.mapping, revision: 'f'.repeat(64) } };
  assert.throws(() => buildImportedPlan(wrongRevision, 'S', 1), /声部映射无效/,
    '映射 revision 对不上时必须重新校验并拒绝');
});
