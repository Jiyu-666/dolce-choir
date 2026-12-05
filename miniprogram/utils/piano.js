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
  envelope,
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
const contextSamples = new WeakMap();

function createPianoPlayer(engine) {
  const context = engine && engine.context;
  const emptyCache = () => ({ buffers: new Map(), pending: new Map(), queue: [], active: 0 });
  if (context && !contextSamples.has(context)) {
    contextSamples.set(context, emptyCache());
  }
  const cache = context ? contextSamples.get(context) : emptyCache();
  const { buffers, pending, queue } = cache;
  const nodes = new Set();
  let singleNote = null;

  /** 是否具备真实采样播放能力（WebAudio + decodeAudioData + base64ToArrayBuffer）。 */
  function supported() {
    return !!(engine && engine.available && engine.canDecodeSamples
      && typeof engine.decodeMp3Base64 === 'function');
  }

  function pumpDecodes() {
    while (cache.active < 4 && queue.length) {
      cache.active += 1;
      const { key, resolve, reject } = queue.shift();
      Promise.resolve().then(() => engine.decodeMp3Base64(BASE64_OF.get(key))).then((buffer) => {
        buffers.set(key, buffer);
        resolve();
      }, reject).finally(() => {
        pending.delete(key);
        cache.active -= 1;
        pumpDecodes();
      });
    }
  }

  /** 按需解码采样。省略 notes 时预加载全部琴键。 */
  async function ensureLoaded(notes, onProgress) {
    if (!supported()) {
      const err = new Error('宿主不支持 MP3 采样解码，钢琴旋律不可用');
      err.code = 'PIANO_UNAVAILABLE';
      throw err;
    }
    const keys = notes === undefined ? SAMPLE_KEYS : requiredSampleKeys(notes, SAMPLE_KEYS);
    let done = 0;
    // 同一上下文的播放者共用解码队列和未完成任务。
    await Promise.all(keys.map(async (key) => {
      if (!buffers.has(key)) {
        if (!pending.has(key)) {
          pending.set(key, new Promise((resolve, reject) => queue.push({ key, resolve, reject })));
        }
        pumpDecodes();
        try {
          await pending.get(key);
        } catch (err) {
          const wrapped = new Error('钢琴采样解码失败: MIDI ' + key + ' — ' + (err && err.message));
          wrapped.code = 'PIANO_DECODE_FAILED';
          throw wrapped;
        }
      }
      done += 1;
      if (onProgress) onProgress(done, keys.length);
    }));
    return keys.length;
  }

  /** 调度单个音符。baseAt 为「计划 0 秒」对应的音频绝对时刻。 */
  function scheduleNote(note, baseAt, gain = 1, fromSeconds = note.startSeconds, accompaniment = false, fadeOnStop = false, maxEndSeconds = note.endSeconds + RELEASE) {
    const schedule = accompaniment ? engine.scheduleAccompanimentBuffer : engine.scheduleBuffer;
    if (!schedule) return null;
    const key = chooseSampleKey(note.pitch, SAMPLE_KEYS);
    const buffer = buffers.get(key);
    if (!buffer) return null;
    const rate = playbackRateFor(note.pitch, key);
    const win = noteWindow(note, fromSeconds, maxEndSeconds, buffer.duration / rate);
    if (!win) return null;
    let automation = gainPoints(win);
    if (win.end === maxEndSeconds && maxEndSeconds < note.endSeconds + RELEASE - 1e-6) {
      const fadeAt = Math.max(0, win.playDuration - 0.005);
      automation = automation.filter((p) => p.at < fadeAt);
      automation.push(
        { at: fadeAt, value: envelope(win.age + fadeAt, win.duration) * win.gain, ramp: fadeAt > 0 ? 'linear' : 'set' },
        { at: win.playDuration, value: 0, ramp: 'linear' },
      );
    }
    const points = automation
      .filter((p) => p.at <= win.playDuration + 1e-6)
      .map((p) => ({ ...p, at: Math.min(p.at, win.playDuration), value: p.value * gain }));
    const node = schedule(buffer, {
      at: baseAt + win.start,
      offset: win.age * rate,
      duration: win.playDuration * rate,
      rate,
      points,
      fadeOnStop,
    });
    if (node) {
      nodes.add(node);
      const onended = node.onended;
      node.onended = () => {
        nodes.delete(node);
        if (singleNote === node) singleNote = null;
        if (typeof onended === 'function') onended();
      };
    }
    return node;
  }

  function scheduleAccompaniment(note, baseAt, fromSeconds = note.startSeconds, maxEndSeconds = note.endSeconds + RELEASE) {
    return scheduleNote(note, baseAt, 1, fromSeconds, true, false, maxEndSeconds);
  }

  /** 用真实采样给出 0.6 秒起音（与网页端 transport.start 一致）。 */
  function scheduleCue(midi, at) {
    return scheduleNote({ startSeconds: 0, endSeconds: 0.6, pitch: midi, velocity: 100 }, at);
  }

  function stopSingleNote(fadeSeconds = 0) {
    if (singleNote) engine.stopSource(singleNote, fadeSeconds);
    singleNote = null;
  }

  function playSingleNote(midi, durationSeconds = 0.85) {
    if (!Number.isFinite(midi) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
    stopSingleNote(0.025);
    const note = { pitch: midi, velocity: 100, startSeconds: 0, endSeconds: durationSeconds };
    singleNote = scheduleNote(note, engine.now(), 1, 0, false, true);
    return singleNote;
  }

  /** 试听整段旋律：一次性把全部音符排到音频时钟上。 */
  function scheduleAll(notes, baseAt, gain) {
    let count = 0;
    for (const note of notes) if (scheduleNote(note, baseAt, gain)) count += 1;
    return count;
  }

  function scheduleMixEvents(events, baseAt) {
    let count = 0;
    for (const { note, gain, fromSeconds, maxEndSeconds } of events) {
      if (scheduleNote(note, baseAt, gain, fromSeconds, false, false, maxEndSeconds)) count += 1;
    }
    return count;
  }

  /** 取消所有已排程的采样源（切后台、暂停、退出页面）。 */
  function stopAll() {
    for (const node of nodes) engine.stopSource(node);
    nodes.clear();
    singleNote = null;
  }

  return {
    supported,
    prepare: ensureLoaded,
    ensureLoaded,
    scheduleNote,
    scheduleAccompaniment,
    scheduleCue,
    playSingleNote,
    stopSingleNote,
    scheduleAll,
    scheduleMixEvents,
    stopAll,
    durationOf: pianoDuration,
    get sampleKeys() { return SAMPLE_KEYS.slice(); },
    get decodedCount() { return buffers.size; },
  };
}

/** Queue successive previews on the original audio-clock grid. */
function createMixLoop(engine, piano, mix, startAt, firstIteration = 1) {
  const { windowStartSeconds, windowDurationSeconds: duration } = mix.window;
  const lookahead = Math.min(0.12, duration / 2);
  let iteration = firstIteration;
  return {
    delayMs() {
      return Math.max(4, (startAt + iteration * duration - engine.now() - lookahead) * 1000);
    },
    queueNext() {
      const now = engine.now();
      iteration = Math.max(iteration, Math.floor((now - startAt) / duration));
      const at = startAt + iteration * duration;
      if (at - now > lookahead + 0.004) return;
      const fromSeconds = windowStartSeconds + Math.max(0, now - at);
      const events = now <= at ? mix.events : mix.events
        .filter(({ note }) => note.endSeconds > fromSeconds + 1e-6)
        .map((event) => ({ ...event, fromSeconds: Math.max(fromSeconds, event.fromSeconds) }));
      piano.scheduleMixEvents(events, at - windowStartSeconds);
      iteration += 1;
    },
  };
}

module.exports = { createPianoPlayer, createMixLoop, SAMPLE_KEYS, BASE64_OF, midiOf };
