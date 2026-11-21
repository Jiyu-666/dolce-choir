/**
 * 演奏计划与简谱映射测试：手工预期值，不由被测解析器生成答案。
 * 预期来源：public/choir/demo.musicxml 的手工读谱（90→72 BPM 全长 12 秒）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const { getDemoSong } = require('../../miniprogram/data/songs.js');
const { buildImportedPlan } = require('../../miniprogram/utils/songplan.js');
const { midiToJianpu } = require('../../miniprogram/utils/notedisplay.js');
const { midiPitch, TempoClock } = require('../../miniprogram/vendor/performance.js');

test('音名→MIDI：手工预期（C4=60 为中音 do）', () => {
  assert.equal(midiPitch({ step: 'C', octave: 5, alter: 0 }), 72);
  assert.equal(midiPitch({ step: 'G', octave: 4, alter: 0 }), 67);
  assert.equal(midiPitch({ step: 'E', octave: 4, alter: 0 }), 64);
  assert.equal(midiPitch({ step: 'B', octave: 3, alter: 0 }), 59);
  assert.equal(midiPitch({ step: 'C', octave: 3, alter: 0 }), 48);
  assert.equal(midiPitch({ step: 'G', octave: 2, alter: 0 }), 43);
});

test('小程序内置谱与网页使用同一份 MusicXML', () => {
  const publicXml = readFileSync(path.join(__dirname, '../../public/choir/demo.musicxml'), 'utf8');
  assert.equal(getDemoSong().xml, publicXml);
});

test('拍→秒：90→72 BPM 分段积分，全长 12 秒', () => {
  for (const role of ['S', 'A', 'T', 'B']) {
    const plan = buildImportedPlan(getDemoSong(), role);
    const clock = new TempoClock(plan.tempos);
    assert.ok(Math.abs(clock.secondsAt(8) - 8 * 60 / 90) < 1e-9);
    assert.ok(Math.abs(clock.secondsAt(16) - (8 * 60 / 90 + 8 * 60 / 72)) < 1e-9);
    assert.ok(Math.abs(plan.durationSeconds - 12) < 1e-9, `${role} duration ${plan.durationSeconds}`);
    assert.equal(plan.notes.length, 13); // 12 个四分 + 1 个全音符
    assert.equal(plan.notes[12].beats, 4);
  }
});

test('四声部旋律与手工读谱一致', () => {
  const expected = {
    S: [72, 74, 76, 79, 77, 76, 74, 72, 74, 76, 77, 74, 72],
    A: [67, 69, 72, 72, 69, 67, 67, 64, 65, 67, 69, 65, 64],
    T: [64, 65, 67, 64, 60, 60, 59, 60, 57, 60, 62, 59, 55],
    B: [48, 53, 48, 48, 53, 48, 43, 48, 50, 48, 50, 43, 48],
  };
  for (const role of ['S', 'A', 'T', 'B']) {
    const plan = buildImportedPlan(getDemoSong(), role);
    assert.deepEqual(plan.notes.map((n) => n.pitch), expected[role]);
    assert.equal(plan.firstPitch, expected[role][0]);
  }
});

test('简谱数字与八度点（C 大调，C4 为中音 1）', () => {
  assert.deepEqual(midiToJianpu(60), { digit: '1', diatonic: true, octave: 0 });
  assert.deepEqual(midiToJianpu(72), { digit: '1', diatonic: true, octave: 1 });
  assert.deepEqual(midiToJianpu(48), { digit: '1', diatonic: true, octave: -1 });
  assert.deepEqual(midiToJianpu(59), { digit: '7', diatonic: true, octave: -1 }); // B3 低于 C4，按 C 划八度带下点
  assert.deepEqual(midiToJianpu(43), { digit: '5', diatonic: true, octave: -2 });
  assert.deepEqual(midiToJianpu(67), { digit: '5', diatonic: true, octave: 0 });
});

test('小节界线：变速点落在第 3 小节开头', () => {
  const plan = buildImportedPlan(getDemoSong(), 'S');
  assert.equal(plan.measures.length, 4);
  assert.ok(Math.abs(plan.measures[2].startSeconds - 8 * 60 / 90) < 1e-9);
  assert.ok(Math.abs(plan.measures[3].endSeconds - 12) < 1e-9);
});
