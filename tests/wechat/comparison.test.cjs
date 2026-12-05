/**
 * 音准/节奏统计测试（对应网页版 T09 的判定语义）：
 * A4=440、±50 音分、严格八度、覆盖率 <50% 不给整段结论。
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const { getDemoSongById } = require('../../miniprogram/data/songs.js');
const { buildImportedPlan } = require('../../miniprogram/utils/songplan.js');
const {
  frequencyOfMidi, pitchCents, centsStatus, liveComparison, PracticeComparison,
} = require('../../miniprogram/utils/comparison.js');

const SR = 16000;
const FRAME = 1024 / SR; // 帧名义时长 64ms

function pitchedFrame(freq, t) {
  return { audioTime: t, duration: FRAME, frequency: freq, rawFrequency: freq, clarity: 0.99, rms: 0.1, state: 'pitched' };
}
function silentFrame(t) {
  return { audioTime: t, duration: FRAME, frequency: null, rawFrequency: 0, clarity: 0, rms: 0.0001, state: 'silent' };
}

test('音分与状态：±50 音分、严格八度', () => {
  assert.ok(Math.abs(frequencyOfMidi(69) - 440) < 1e-9);
  assert.ok(Math.abs(pitchCents(440, 69)) < 1e-9);
  assert.equal(centsStatus(0), 'correct');
  assert.equal(centsStatus(49.9), 'correct');
  assert.equal(centsStatus(-49.9), 'correct');
  assert.equal(centsStatus(51), 'sharp');
  assert.equal(centsStatus(-51), 'flat');
  assert.equal(centsStatus(1200), 'octave-high');
  assert.equal(centsStatus(-1200), 'octave-low');
  assert.equal(centsStatus(700), 'sharp');
});

test('实时判定：唱准/高八度/静音/休止区', () => {
  const plan = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'S');
  const first = plan.notes[0]; // C5 = 72
  const mid = (first.startSeconds + first.endSeconds) / 2;
  assert.equal(liveComparison(plan, pitchedFrame(frequencyOfMidi(72), 0), mid, SR).state, 'correct');
  assert.equal(liveComparison(plan, pitchedFrame(frequencyOfMidi(84), 0), mid, SR).state, 'octave-high');
  assert.equal(liveComparison(plan, silentFrame(0), mid, SR).state, 'silent');
  // 全曲结束后的发声 = rest-voice（示例曲无休止符，用曲末之后验证）
  assert.equal(liveComparison(plan, pitchedFrame(440, 0), plan.durationSeconds + 1, SR).state, 'rest-voice');
});

test('统计：全程唱准 → 覆盖率与音准均接近 100%，无问题小节', () => {
  const plan = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'S');
  const cmp = new PracticeComparison(plan, 'demo', 1, SR, { seconds: 0, calibrated: false });
  for (let t = 0; t < plan.durationSeconds; t += FRAME) {
    const note = plan.notes.find((n) => n.startSeconds <= t && n.endSeconds > t);
    cmp.add(note ? pitchedFrame(frequencyOfMidi(note.pitch), t) : silentFrame(t), t, true);
  }
  const r = cmp.result();
  assert.ok(r.coverage > 0.98, `coverage ${r.coverage}`);
  assert.equal(r.pitchConclusion, 1);
  assert.deepEqual(r.problemMeasures, []);
  assert.equal(r.restVoicingSeconds, 0);
});

test('统计：整体高八度 → 音准 0%，且明确区分于唱准', () => {
  const plan = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'A');
  const cmp = new PracticeComparison(plan, 'demo', 1, SR, { seconds: 0, calibrated: false });
  for (let t = 0; t < plan.durationSeconds; t += FRAME) {
    const note = plan.notes.find((n) => n.startSeconds <= t && n.endSeconds > t);
    cmp.add(note ? pitchedFrame(2 * frequencyOfMidi(note.pitch), t) : silentFrame(t), t, true);
  }
  const r = cmp.result();
  assert.ok(r.coverage > 0.98);
  assert.equal(r.pitchConclusion, 0);
});

test('统计：只唱第一小节 → 覆盖率不足 50% 不给整段结论', () => {
  const plan = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'T');
  const cmp = new PracticeComparison(plan, 'demo', 1, SR, { seconds: 0, calibrated: false });
  const firstMeasureEnd = plan.measures[0].endSeconds;
  for (let t = 0; t < plan.durationSeconds; t += FRAME) {
    const note = plan.notes.find((n) => n.startSeconds <= t && n.endSeconds > t);
    const voiced = note && t < firstMeasureEnd;
    cmp.add(voiced ? pitchedFrame(frequencyOfMidi(note.pitch), t) : silentFrame(t), t, true);
  }
  const r = cmp.result();
  assert.ok(r.coverage < 0.5, `coverage ${r.coverage}`);
  assert.equal(r.pitchConclusion, null);
  assert.equal(r.pitchAccuracy, 1); // 唱过的部分仍然如实统计
});

test('统计：全程静音 → 覆盖率 0、无结论', () => {
  const plan = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'B');
  const cmp = new PracticeComparison(plan, 'demo', 1, SR, { seconds: 0, calibrated: false });
  for (let t = 0; t < plan.durationSeconds; t += FRAME) cmp.add(silentFrame(t), t, true);
  const r = cmp.result();
  assert.equal(r.coverage, 0);
  assert.equal(r.pitchConclusion, null);
});

test('统计：唱错一个音 → 对应小节进入问题小节', () => {
  const plan = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'S');
  const cmp = new PracticeComparison(plan, 'demo', 1, SR, { seconds: 0, calibrated: false });
  for (let t = 0; t < plan.durationSeconds; t += FRAME) {
    const note = plan.notes.find((n) => n.startSeconds <= t && n.endSeconds > t);
    let freq = note ? frequencyOfMidi(note.pitch) : 0;
    if (note && note.measure === 2) freq *= Math.pow(2, 300 / 1200); // 第 2 小节整体偏 300 音分
    cmp.add(note ? pitchedFrame(freq, t) : silentFrame(t), t, true);
  }
  const r = cmp.result();
  assert.ok(r.problemMeasures.includes(1), `problems ${r.problemMeasures}`); // measures 数组下标 1 = 第 2 小节
  assert.ok(!r.problemMeasures.includes(0) && !r.problemMeasures.includes(2) && !r.problemMeasures.includes(3));
});

test('节奏容差：变速倍率 speed=0.5 与 speed=1.5 下不重复乘以 plan.speed', () => {
  const { songFromMusicXml, confirmMapping } = require('../../miniprogram/utils/songmodel.js');
  const { enumerateLanes } = require('../../miniprogram/vendor/performance.js');

  // 1) demo.musicxml (m1-m2 90 BPM, m3-m4 72 BPM) at speed = 0.5 -> effective 45 / 36 BPM
  const planSlow = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'S', 0.5);
  const cmpSlow = new PracticeComparison(planSlow, 'demo-slow', 1, SR, { seconds: 0, calibrated: false });
  const slowRes0 = cmpSlow.result();
  assert.ok(Math.abs(slowRes0.notes[0].onsetToleranceSeconds - (0.2 * 60 / 45)) < 1e-6);
  assert.ok(Math.abs(slowRes0.notes[8].onsetToleranceSeconds - (0.2 * 60 / 36)) < 1e-6);

  // note[0] 偏移 0.25s (<= 0.2667s) 应在容差内；note[1] 偏移 0.30s (> 0.2667s，但在旧 bug 0.5333s 内) 必须判超限
  const cmpSlowOnset = new PracticeComparison(planSlow, 'demo-slow', 2, SR, { seconds: 0, calibrated: false });
  const n0 = planSlow.notes[0];
  const n1 = planSlow.notes[1];
  cmpSlowOnset.add(silentFrame(0), 0, true);
  cmpSlowOnset.add(pitchedFrame(frequencyOfMidi(n0.pitch), n0.startSeconds + 0.25), n0.startSeconds + 0.25, true);
  cmpSlowOnset.add(pitchedFrame(frequencyOfMidi(n0.pitch), n0.startSeconds + 0.25 + FRAME), n0.startSeconds + 0.25 + FRAME, true);
  cmpSlowOnset.add(silentFrame(n1.startSeconds), n1.startSeconds, true);
  cmpSlowOnset.add(pitchedFrame(frequencyOfMidi(n1.pitch), n1.startSeconds + 0.30), n1.startSeconds + 0.30, true);
  cmpSlowOnset.add(pitchedFrame(frequencyOfMidi(n1.pitch), n1.startSeconds + 0.30 + FRAME), n1.startSeconds + 0.30 + FRAME, true);
  const slowOnsetRes = cmpSlowOnset.result();
  assert.equal(slowOnsetRes.notes[0].onsetWithinTolerance, true, '0.25s <= 0.2667s should pass');
  assert.equal(slowOnsetRes.notes[1].onsetWithinTolerance, false, '0.30s > 0.2667s must fail');

  // 2) 60 BPM 谱面 at speed = 1.5 -> effective 90 BPM -> tolerance = 0.2 * 60 / 90 = 0.133333s (不被 0.12s 下限掩盖)
  const xml60 = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>60</per-minute></metronome></direction-type><sound tempo="60"/></direction>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><type>half</type></note>
    </measure>
  </part>
</score-partwise>`;
  const raw60 = songFromMusicXml(xml60, { source: 'musicxml', fallbackTitle: 'bpm60' });
  const lane = raw60.lanes[0];
  const model60 = confirmMapping(raw60, [
    { role: 'S', partId: lane.partId, staff: lane.staff, voice: lane.voice, name: 'S', confirmed: true, allowUnison: true },
    { role: 'A', partId: lane.partId, staff: lane.staff, voice: lane.voice, name: 'A', confirmed: true, allowUnison: true },
    { role: 'T', partId: lane.partId, staff: lane.staff, voice: lane.voice, name: 'T', confirmed: true, allowUnison: true },
    { role: 'B', partId: lane.partId, staff: lane.staff, voice: lane.voice, name: 'B', confirmed: true, allowUnison: true },
  ]);
  const planFast60 = buildImportedPlan(model60, 'S', 1.5);
  const cmpFast60 = new PracticeComparison(planFast60, 'bpm60-fast', 1, SR, { seconds: 0, calibrated: false });
  const f0 = planFast60.notes[0];
  const f1 = planFast60.notes[1];
  cmpFast60.add(silentFrame(0), 0, true);
  cmpFast60.add(pitchedFrame(frequencyOfMidi(f0.pitch), f0.startSeconds + 0.13), f0.startSeconds + 0.13, true);
  cmpFast60.add(pitchedFrame(frequencyOfMidi(f0.pitch), f0.startSeconds + 0.13 + FRAME), f0.startSeconds + 0.13 + FRAME, true);
  cmpFast60.add(silentFrame(f1.startSeconds), f1.startSeconds, true);
  cmpFast60.add(pitchedFrame(frequencyOfMidi(f1.pitch), f1.startSeconds + 0.14), f1.startSeconds + 0.14, true);
  cmpFast60.add(pitchedFrame(frequencyOfMidi(f1.pitch), f1.startSeconds + 0.14 + FRAME), f1.startSeconds + 0.14 + FRAME, true);
  const fast60Res = cmpFast60.result();
  assert.ok(Math.abs(fast60Res.notes[0].onsetToleranceSeconds - (0.2 * 60 / 90)) < 1e-6);
  assert.equal(fast60Res.notes[0].onsetWithinTolerance, true, '0.13s <= 0.1333s should pass');
  assert.equal(fast60Res.notes[1].onsetWithinTolerance, false, '0.14s > 0.1333s must fail');

  // 3) demo.musicxml at speed = 1.5 (effective 135 / 108 BPM) hits 0.12s floor cleanly
  const planFastDemo = buildImportedPlan(getDemoSongById('demo-satb-warmup'), 'S', 1.5);
  const fastDemoRes = new PracticeComparison(planFastDemo, 'demo-fast', 1, SR, { seconds: 0, calibrated: false }).result();
  assert.equal(fastDemoRes.notes[0].onsetToleranceSeconds, 0.12);
  assert.equal(fastDemoRes.notes[8].onsetToleranceSeconds, 0.12);
});
