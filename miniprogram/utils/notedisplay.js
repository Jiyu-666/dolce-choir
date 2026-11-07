/**
 * 音符 → 简谱显示要素（练唱页简谱行与四声部混排谱面共用，纯函数）。
 *
 * 导入曲的 degree 来自网页端 MusicXML 解析时按调号算好的结果，这里原样取用，
 * 不在小程序端重算；内置示例曲回落到 C 大调换算。
 */
const { midiToJianpu } = require('./plan.js');

const ACCIDENTAL_TEXT = {
  sharp: '#',
  flat: 'b',
  natural: '♮',
  'double-sharp': '##',
  'double-flat': 'bb',
};

function noteDisplay(note) {
  if (note.degree && note.degree.number) {
    return {
      digit: String(note.degree.number),
      accidental: ACCIDENTAL_TEXT[note.degree.accidental] || '',
      dotsAbove: Math.max(0, note.degree.octaveShift),
      dotsBelow: Math.max(0, -note.degree.octaveShift),
      dashes: note.shape ? note.shape.sustains : 0,
      beams: note.shape ? note.shape.beams : 0,
      augDot: !!(note.shape && note.shape.dots > 0),
    };
  }
  const jianpu = midiToJianpu(note.pitch);
  return {
    digit: jianpu.digit,
    accidental: jianpu.diatonic ? '' : '#',
    dotsAbove: Math.max(0, jianpu.octave),
    dotsBelow: Math.max(0, -jianpu.octave),
    dashes: note.beats > 1 ? Math.round(note.beats) - 1 : 0,
    beams: 0,
    augDot: false,
  };
}

module.exports = { ACCIDENTAL_TEXT, noteDisplay };
