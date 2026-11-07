/**
 * 演奏计划构建：把内置曲目数据展开为带秒级时间线的计划。
 * 拍↔秒换算沿用网页版 TempoClock 的分段积分语义：
 * 速度事件给出四分音符 BPM，区间内秒长 = 拍数 × 60/BPM，跨段累加；
 * 不猜测渐慢/自由速度/延音时长（示例曲不含这些控制）。
 */

const STEP_SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteNameToMidi(name) {
  const step = name[0];
  const rest = name.slice(1);
  let semitone = STEP_SEMITONE[step];
  let octaveText = rest;
  if (rest[0] === '#') { semitone += 1; octaveText = rest.slice(1); }
  else if (rest[0] === 'b') { semitone -= 1; octaveText = rest.slice(1); }
  const octave = parseInt(octaveText, 10);
  if (!Number.isInteger(octave)) throw new Error('Bad note name: ' + name);
  return 12 * (octave + 1) + semitone;
}

/** 拍位置 → 秒（分段常速积分）。tempos: [{t, bpm}] 按 t 升序，区间 [t_i, t_{i+1}) 用 bpm_i。 */
function beatsToSeconds(beat, tempos) {
  let seconds = 0;
  let cursor = 0;
  let bpm = tempos[0].bpm;
  for (let i = 1; i < tempos.length; i++) {
    const segEnd = Math.min(beat, tempos[i].t);
    if (segEnd > cursor) seconds += (segEnd - cursor) * 60 / bpm;
    if (beat <= tempos[i].t) return seconds;
    cursor = tempos[i].t;
    bpm = tempos[i].bpm;
  }
  if (beat > cursor) seconds += (beat - cursor) * 60 / bpm;
  return seconds;
}

const JIANPU_DIGITS = ['1', '2', '3', '4', '5', '6', '7'];
const DIATONIC = [0, 2, 4, 5, 7, 9, 11];

/** C 大调简谱：C4=60 为中音 1；每高一个八度加一个上点，低一个八度加一个下点。 */
function midiToJianpu(midi) {
  const semitone = ((midi % 12) + 12) % 12;
  const degree = DIATONIC.indexOf(semitone);
  const octaveOffset = Math.floor(midi / 12) - 5; // C4(60) → 0
  return {
    digit: degree >= 0 ? JIANPU_DIGITS[degree] : '?',
    diatonic: degree >= 0,
    octave: octaveOffset, // >0 上点数，<0 下点数
  };
}

/**
 * 构建某声部的演奏计划。
 * @returns plan = {role, speed, octave, notes, rests, measures, tempos, durationSeconds}
 * notes: {key, pitch(midi), startBeat, beats, startSeconds, endSeconds, measure}
 */
function buildPlan(song, role, speed) {
  const entries = song.parts[role];
  if (!entries) throw new Error('Unknown role: ' + role);
  // 速度倍率：与网页端 compilePerformance 一致，等效于把所有 tempo 事件 BPM 同倍缩放
  const rate = speed === undefined ? 1 : speed;
  if (!(rate > 0)) throw new Error('Bad speed: ' + rate);
  const tempos = song.tempos.map((t) => ({ t: t.t, bpm: t.bpm * rate }));
  const notes = [];
  let beat = 0;
  entries.forEach((entry, index) => {
    const name = typeof entry === 'string' ? entry : entry.note;
    const beats = typeof entry === 'string' ? 1 : entry.beats;
    notes.push({
      key: role + ':' + index + ':0',
      pitch: noteNameToMidi(name),
      name,
      startBeat: beat,
      beats,
      startSeconds: 0,
      endSeconds: 0,
      measure: Math.floor(beat / song.beatsPerMeasure) + 1,
    });
    beat += beats;
  });
  const totalBeats = beat;
  for (const note of notes) {
    note.startSeconds = beatsToSeconds(note.startBeat, tempos);
    note.endSeconds = beatsToSeconds(note.startBeat + note.beats, tempos);
  }
  const measures = [];
  for (let m = 0; m < song.measureCount; m++) {
    const startBeat = m * song.beatsPerMeasure;
    measures.push({
      measure: m + 1,
      occurrence: 0,
      startBeat,
      endBeat: startBeat + song.beatsPerMeasure,
      beats: song.beatsPerMeasure,
      beatType: song.beatType || 4,
      startSeconds: beatsToSeconds(startBeat, tempos),
      endSeconds: beatsToSeconds(startBeat + song.beatsPerMeasure, tempos),
    });
  }
  return {
    role,
    speed: rate,
    octave: 0,
    notes,
    rests: [], // 示例曲无休止；接口保留与网页版一致
    measures,
    tempos,
    durationBeats: totalBeats,
    durationSeconds: beatsToSeconds(totalBeats, tempos),
    beatsPerMeasure: song.beatsPerMeasure,
    beatType: song.beatType || 4,
    bpmDefault: song.tempos[0].bpm,
    firstPitch: notes.length ? notes[0].pitch : null,
  };
}

/** 声部首音（起音用）。 */
function firstPitchOf(song, role) {
  const first = song.parts[role][0];
  return noteNameToMidi(typeof first === 'string' ? first : first.note);
}

module.exports = {
  noteNameToMidi,
  beatsToSeconds,
  midiToJianpu,
  buildPlan,
  firstPitchOf,
};
