/**
 * 钢琴旋律播放（wx 适配层）。纯数学在 utils/piano-schedule.js，本文件只处理
 * AudioBuffer 解码与节点调度；不可用时明确报错，绝不静默改用合成音冒充采样。
 *
 * 采样为裁剪版 FluidR3（CC BY 3.0，署名见 piano/LICENSE.txt），
 * 由 scripts/trim-soundfont.mjs 从上游随包资源生成。
 */
const SAMPLES = require('../piano/samples.js');
const {
  RELEASE,
  noteWindow,
  gainPoints,
  chooseSampleKey,
  playbackRateFor,
  requiredSampleKeys,
  pianoDuration,
} = require('./piano-schedule.js');

const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
function midiOf(name) {
  const m = /^([A-G][b]?)(-?\d+)$/.exec(name);
  if (!m) return null;
  const semi = NAMES.indexOf(m[1]);
  return semi < 0 ? null : 12 * (Number(m[2]) + 1) + semi;
}

const SAMPLE_KEYS = Object.keys(SAMPLES).map(midiOf)
  .filter((m) => m !== null).sort((a, b) => a - b);
const BASE64_OF = new Map();
for (const name of Object.keys(SAMPLES)) {
  const midi = midiOf(name);
  if (midi !== null) BASE64_OF.set(midi, SAMPLES[name]);
}

function createPianoPlayer(engine) {
  const buffers = new Map();
  const nodes = new Set();

  /** 是否具备真实采样播放能力（WebAudio + decodeAudioData + base64ToArrayBuffer）。 */
  function supported() {
    return !!(engine && engine.available && engine.canDecodeSamples
      && typeof engine.decodeMp3Base64 === 'function');
  }

  /** 只解码本次演奏用到的键，逐个回调进度；失败原样抛出（含键名）。 */
  async function prepare(notes, onProgress) {
    if (!supported()) {
      const err = new Error('宿主不支持 MP3 采样解码，钢琴旋律不可用');
      err.code = 'PIANO_UNAVAILABLE';
      throw err;
    }
    const keys = requiredSampleKeys(notes || [], SAMPLE_KEYS);
    let done = 0;
    for (const key of keys) {
      if (!buffers.has(key)) {
        try {
          buffers.set(key, await engine.decodeMp3Base64(BASE64_OF.get(key)));
        } catch (err) {
          const wrapped = new Error('钢琴采样解码失败: MIDI ' + key + ' — ' + (err && err.message));
          wrapped.code = 'PIANO_DECODE_FAILED';
          throw wrapped;
        }
      }
      done += 1;
      if (onProgress) onProgress(done, keys.length);
    }
    return keys.length;
  }

  /** 调度单个音符。baseAt 为「计划 0 秒」对应的音频绝对时刻。 */
  function scheduleNote(note, baseAt) {
    const key = chooseSampleKey(note.pitch, SAMPLE_KEYS);
    const buffer = buffers.get(key);
    if (!buffer) return null;
    const win = noteWindow(note, note.startSeconds, note.endSeconds + RELEASE, buffer.duration);
    if (!win) return null;
    const points = gainPoints(win)
      .filter((p) => p.at <= win.playDuration + 1e-6)
      .map((p) => ({ ...p, at: Math.min(p.at, win.playDuration) }));
    const node = engine.scheduleBuffer(buffer, {
      at: baseAt + win.start,
      offset: win.age,
      duration: win.playDuration,
      rate: playbackRateFor(note.pitch, key),
      points,
    });
    if (node) nodes.add(node);
    return node;
  }

  /** 用真实采样给出 0.6 秒起音（与网页端 transport.start 一致）。 */
  function scheduleCue(midi, at) {
    return scheduleNote({ startSeconds: 0, endSeconds: 0.6, pitch: midi, velocity: 100 }, at);
  }

  /** 试听整段旋律：一次性把全部音符排到音频时钟上。 */
  function scheduleAll(notes, baseAt) {
    let count = 0;
    for (const note of notes) if (scheduleNote(note, baseAt)) count += 1;
    return count;
  }

  /** 取消所有已排程的采样源（切后台、暂停、退出页面）。 */
  function stopAll() {
    for (const node of nodes) engine.stopSource(node);
    nodes.clear();
  }

  return {
    supported,
    prepare,
    scheduleNote,
    scheduleCue,
    scheduleAll,
    stopAll,
    durationOf: pianoDuration,
    get sampleKeys() { return SAMPLE_KEYS.slice(); },
    get decodedCount() { return buffers.size; },
  };
}

module.exports = { createPianoPlayer, SAMPLE_KEYS, BASE64_OF, midiOf };
