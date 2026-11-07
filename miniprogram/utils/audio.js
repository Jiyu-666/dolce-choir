/**
 * 音频引擎：起音（cue）与节拍器的合成播放，以及统一时钟。
 * 优先使用 wx.createWebAudioContext（基础库 2.19.0+）；
 * 不可用时退化为 Date.now() 时钟 + 无声视觉预备（起音按钮提示不可用）。
 * 首版起音为合成的钢琴式衰减包络音（未分发采样，无署名义务）；
 * 后续 M04 导出钢琴 MP3 时再接入 FluidR3 采样并补署名。
 */

function frequencyOfMidi(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

function createAudioEngine() {
  let ctx = null;
  let available = false;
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
    osc.start(t);
    osc2.start(t);
    osc.stop(t + durationSeconds + 0.1);
    osc2.stop(t + durationSeconds + 0.1);
    return true;
  }

  /** 节拍器咔哒声：短促高频脉冲。accent 为强拍。 */
  function playClick(at, accent) {
    if (!ctx) return false;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = accent ? 1568 : 1046;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.4 : 0.25, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.1);
    return true;
  }

  function close() {
    if (ctx && ctx.close) {
      try { ctx.close(); } catch (err) { /* 已关闭 */ }
    }
    ctx = null;
    available = false;
  }

  return {
    get available() { return available; },
    now,
    playTone,
    playClick,
    close,
  };
}

module.exports = { createAudioEngine, frequencyOfMidi };
