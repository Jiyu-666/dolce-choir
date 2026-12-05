/**
 * 音频引擎：起音（cue）、节拍器、钢琴采样播放，以及统一时钟。
 * 优先使用 wx.createWebAudioContext（基础库 2.19.0+）；
 * 不可用时退化为 Date.now() 时钟 + 无声视觉预备（起音按钮提示不可用）。
 *
 * 起音/预备拍为合成短音；「钢琴旋律跟唱 / 试听」使用随包分发的裁剪版
 * FluidR3 采样（CC BY 3.0，署名见 piano/LICENSE.txt），经 decodeAudioData
 * 解码为 AudioBuffer 后用 AudioBufferSourceNode 精确调度。
 * 采样不可用时不假装成功：由上层给出明确的能力提示（utils/piano.js）。
 */

const { ACCOMPANIMENT_GAIN } = require('./piano-schedule.js');

function frequencyOfMidi(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

function createAudioEngine() {
  let ctx = null;
  let available = false;
  let lifecycleGen = 0;
  let resuming;
  let suspending;
  let accompanimentBus;
  const tones = new Set();
  const fadeGains = new WeakMap();
  if (typeof wx !== 'undefined' && typeof wx.setInnerAudioOption === 'function') {
    try {
      wx.setInnerAudioOption({ obeyMuteSwitch: false })?.catch?.(() => {});
    } catch (_) { /* 旧基础库可继续使用默认音频选项。 */ }
  }
  try {
    if (typeof wx !== 'undefined' && wx.createWebAudioContext) {
      ctx = wx.createWebAudioContext();
      available = true;
    }
  } catch (err) {
    ctx = null;
    available = false;
  }
  const startWallClock = Date.now();

  function ensureReady() {
    const gen = lifecycleGen;
    if (suspending) return suspending.then(() => gen === lifecycleGen ? ensureReady() : false);
    if (!resuming && ctx?.state === 'suspended' && typeof ctx.resume === 'function') {
      resuming = Promise.resolve(ctx.resume()).finally(() => { resuming = null; });
    }
    if (!resuming) return;
    return resuming.then(() => gen === lifecycleGen, (error) => {
      if (gen !== lifecycleGen) return false;
      throw error;
    });
  }

  function trackTone(node) {
    tones.add(node);
    node.onended = () => tones.delete(node);
  }

  function pause() {
    lifecycleGen++;
    for (const node of tones) stopSource(node);
    tones.clear();
    if (suspending) return suspending;
    if (ctx && typeof ctx.suspend === 'function' && typeof ctx.resume === 'function') {
      const context = ctx;
      suspending = (async () => {
        if (resuming) await resuming.catch(() => {});
        if (ctx === context) await context.suspend();
      })().catch(close).finally(() => { suspending = null; });
      return suspending;
    }
    close();
  }

  /** 统一时钟（秒）。WebAudio 用 currentTime，否则用墙钟。 */
  function now() {
    if (ctx) return ctx.currentTime;
    return (Date.now() - startWallClock) / 1000;
  }

  /**
   * 播放一个钢琴式衰减音。
   * @param midi 音高；durationSeconds 名义时长；at 起始时钟（缺省立即）
   */
  function playTone(midi, durationSeconds, at) {
    if (!ctx) return false;
    const t = at === undefined ? ctx.currentTime : at;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = frequencyOfMidi(midi);
    osc.type = 'triangle';
    osc.frequency.value = freq;
    osc2.type = 'sine';
    osc2.frequency.value = freq * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.25;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.6, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.2, durationSeconds));
    osc.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(ctx.destination);
    trackTone(osc);
    trackTone(osc2);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + durationSeconds + 0.1);
    osc2.stop(t + durationSeconds + 0.1);
    return true;
  }

  /** 节拍器咔哒声：短促高频脉冲。accent 为强拍。 */
  function playClick(at, accent, maxEndAt) {
    const limit = Number.isFinite(maxEndAt) ? maxEndAt : Infinity;
    if (!ctx || limit <= at) return false;
    const endAt = Math.min(at + 0.06, limit);
    const attackAt = Math.min(at + 0.005, at + (endAt - at) / 2);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = accent ? 1320 : 880; // 与网页端 transport.ts::click 一致
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.4 : 0.25, attackAt);
    gain.gain.exponentialRampToValueAtTime(0.0001, endAt);
    osc.connect(gain);
    gain.connect(ctx.destination);
    trackTone(osc);
    osc.start(at);
    osc.stop(Math.min(at + 0.1, limit));
    return true;
  }

  /**
   * 把纯 base64 的 MP3 采样解码为 AudioBuffer。
   * 兼容 decodeAudioData 的「回调式」与「Promise 式」两种宿主实现。
   */
  function decodeMp3Base64(base64) {
    return new Promise((resolve, reject) => {
      if (!ctx) { reject(new Error('WebAudio 不可用')); return; }
      let buffer;
      try {
        buffer = wx.base64ToArrayBuffer(base64);
      } catch (err) {
        reject(new Error('MP3 base64 解码失败: ' + (err && err.message)));
        return;
      }
      try {
        const ret = ctx.decodeAudioData(buffer, resolve, reject);
        if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * 精确调度一个采样片段。
   * spec: { at, offset, duration, rate, points:[{at,value,ramp}] }
   * 返回 AudioBufferSourceNode（可供取消）；ctx 不可用时返回 null。
   */
  function scheduleBuffer(buffer, spec, output) {
    if (!ctx || !buffer) return null;
    const src = ctx.createBufferSource();
    const amp = ctx.createGain();
    src.buffer = buffer;
    if (spec.rate && src.playbackRate) src.playbackRate.value = spec.rate;
    src.connect(amp);
    const destination = output || ctx.destination;
    const fade = spec.fadeOnStop ? ctx.createGain() : null;
    amp.connect(fade || destination);
    if (fade) {
      fade.connect(destination);
      fadeGains.set(src, fade);
    }
    const points = spec.points && spec.points.length
      ? spec.points
      : [{ at: 0, value: 1, ramp: 'set' }];
    for (const p of points) {
      const t = spec.at + p.at;
      if (p.ramp === 'linear') amp.gain.linearRampToValueAtTime(p.value, t);
      else amp.gain.setValueAtTime(p.value, t);
    }
    src.onended = () => {
      if (typeof src.disconnect === 'function') src.disconnect();
      if (typeof amp.disconnect === 'function') amp.disconnect();
      fade?.disconnect?.();
      fadeGains.delete(src);
    };
    try {
      src.start(spec.at, spec.offset || 0, spec.duration);
    } catch (error) {
      src.onended = null;
      fadeGains.delete(src);
      for (const node of [src, amp, fade]) {
        try { node?.disconnect?.(); } catch (_) { /* 保留 start 的原始错误并清理其余节点 */ }
      }
      throw error;
    }
    return src;
  }

  function scheduleAccompanimentBuffer(buffer, spec) {
    if (!ctx) return null;
    if (!accompanimentBus) {
      accompanimentBus = ctx.createGain();
      accompanimentBus.gain.value = ACCOMPANIMENT_GAIN;
      accompanimentBus.connect(ctx.destination);
    }
    return scheduleBuffer(buffer, spec, accompanimentBus);
  }

  function stopSource(node, fadeSeconds) {
    if (!node || typeof node.stop !== 'function') return;
    const fade = fadeSeconds > 0 && fadeGains.get(node);
    try {
      if (fade && ctx) {
        const at = ctx.currentTime;
        fade.gain.setValueAtTime(1, at);
        fade.gain.linearRampToValueAtTime(0, at + fadeSeconds);
        node.stop(at + fadeSeconds);
        return;
      }
    } catch (err) { /* 宿主不支持淡出时直接停止。 */ }
    try { node.stop(); } catch (err) { /* 已结束 */ }
  }

  function close() {
    lifecycleGen++;
    if (ctx && ctx.close) {
      try { ctx.close(); } catch (err) { /* 已关闭 */ }
    }
    ctx = null;
    accompanimentBus = null;
    available = false;
    tones.clear();
  }

  /** 支持解码 MP3 采样需要 decodeAudioData + base64ToArrayBuffer 两个接口。 */
  function canDecodeSamples() {
    return !!(ctx && typeof ctx.decodeAudioData === 'function'
      && typeof wx !== 'undefined' && typeof wx.base64ToArrayBuffer === 'function');
  }

  return {
    get available() { return available; },
    get canDecodeSamples() { return canDecodeSamples(); },
    get context() { return ctx; },
    ensureReady,
    pause,
    now,
    playTone,
    playClick,
    decodeMp3Base64,
    scheduleBuffer,
    scheduleAccompanimentBuffer,
    stopSource,
    close,
  };
}

module.exports = { createAudioEngine, frequencyOfMidi };
