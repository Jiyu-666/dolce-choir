/**
 * 录音采集封装：RecorderManager → PCM 帧 → 1024 样本块。
 * 请求参数：PCM 格式、单声道、16000 Hz（微信支持的离散采样率之一）。
 * 实际格式/采样率/帧行为以 M01a 实测登记为准（docs/wechat/STATUS.md），
 * 若回调被证实为压缩音频，此处不得把字节当 PCM——当前按 PCM 契约实现并待实测。
 *
 * 隐私：音频仅经 onBlock 流入本机实时分析，不落盘、不上传；
 * stop() 返回后不再处理任何帧。
 *
 * 能力探测：预览环境/低版本基础库可能没有 wx.getRecorderManager。
 * 该情况下 createPcmRecorder 抛 RECORDER_UNAVAILABLE，由页面降级为「看谱＋起音」，
 * 不允许因缺少录音能力导致整个页面白屏。
 */

const { HOP, createPcmBlocker } = require('./pcm.js');

const REQUEST_SAMPLE_RATE = 16000;
const BLOCK_DURATION = HOP / REQUEST_SAMPLE_RATE;
const managerStates = new WeakMap();

function getManagerState(manager) {
  const existing = managerStates.get(manager);
  if (existing) return existing;
  const state = { owner: null, preparedOwner: null, flushingStop: null, pendingIntentionalStops: 0 };
  managerStates.set(manager, state);
  manager.onFrameRecorded((res) => {
    const owner = state.owner ?? state.flushingStop;
    if (owner?.running && res?.frameBuffer) owner.pushFrame(res.frameBuffer);
  });
  manager.onError((res) => {
    // RecorderManager can report an error before the prepared wrapper starts.
    const owner = state.owner ?? state.preparedOwner;
    if (!owner) return;
    state.owner = null;
    state.preparedOwner = null;
    owner.detach();
    owner.handlers.onError?.(res);
  });
  manager.onInterruptionBegin(() => {
    // 系统音频中断（来电等）：通知当前练唱页停止采集。
    state.owner?.handlers.onInterruption?.();
  });
  manager.onStop(() => {
    if (state.pendingIntentionalStops > 0) {
      state.pendingIntentionalStops -= 1;
      return;
    }
    const owner = state.owner;
    if (!owner?.running) return;
    state.owner = null;
    owner.detach();
    owner.handlers.onUnexpectedStop?.();
  });
  return state;
}

/** 当前宿主是否提供录音接口（真机/开发者工具为 true，部分预览环境为 false）。 */
function hasRecorder() {
  return typeof wx !== 'undefined'
    && typeof wx.getRecorderManager === 'function'
    && typeof wx.authorize === 'function';
}

/**
 * createPcmRecorder({ onBlock, onError, onInterruption, onUnexpectedStop, now })
 * now（可选）返回音频时钟秒数，用于检测回调丢帧。
 * 返回 { start, stop, running, sampleRate }
 * 缺少录音接口时抛出 Error('RECORDER_UNAVAILABLE')。
 */
function createPcmRecorder(handlers) {
  if (!hasRecorder()) {
    const err = new Error('RECORDER_UNAVAILABLE');
    err.code = 'RECORDER_UNAVAILABLE';
    throw err;
  }
  const manager = wx.getRecorderManager();
  const state = getManagerState(manager);
  let prevFrameTime;
  let prevChunkDuration = 0;
  const blocker = createPcmBlocker((block, firstFrame) => {
    if (wrapper.running) handlers.onBlock(block, firstFrame);
  });
  const wrapper = {
    handlers,
    running: false,
    detach() {
      this.running = false;
      blocker.reset();
    },
    pushFrame(buffer) {
      const time = handlers.now?.();
      const elapsed = time - prevFrameTime;
      if (Number.isFinite(time) && elapsed > prevChunkDuration + BLOCK_DURATION / 2) {
        blocker.skip(Math.round((elapsed - prevChunkDuration) * REQUEST_SAMPLE_RATE));
      }
      prevFrameTime = Number.isFinite(time) ? time : undefined;
      prevChunkDuration = buffer.byteLength / Int16Array.BYTES_PER_ELEMENT / REQUEST_SAMPLE_RATE;
      blocker.push(buffer);
    },
  };
  state.preparedOwner = wrapper;

  return {
    get running() { return wrapper.running; },
    get sampleRate() { return REQUEST_SAMPLE_RATE; },
    start() {
      state.owner?.detach();
      blocker.reset();
      prevFrameTime = undefined;
      state.preparedOwner = null;
      state.owner = wrapper;
      wrapper.running = true;
      try {
        manager.start({
          format: 'PCM',
          sampleRate: REQUEST_SAMPLE_RATE,
          numberOfChannels: 1,
          frameSize: 2, // KB：16bit 单声道下 2KB = 1024 样本，恰为一个分析步长
          duration: 600000,
        });
      } catch (err) {
        if (state.owner === wrapper) state.owner = null;
        wrapper.detach();
        throw err;
      }
    },
    stop() {
      if (state.preparedOwner === wrapper) state.preparedOwner = null;
      if (!wrapper.running || state.flushingStop === wrapper) return;
      const pendingBefore = state.pendingIntentionalStops;
      state.pendingIntentionalStops += 1;
      if (state.owner === wrapper) state.owner = null;
      state.flushingStop = wrapper;
      try {
        manager.stop();
      } catch (err) {
        if (state.pendingIntentionalStops > pendingBefore) state.pendingIntentionalStops -= 1;
        throw err;
      } finally {
        state.flushingStop = null;
        // 同步末帧可补齐分析块，剩余不足一步的样本不参与评分。
        wrapper.detach();
      }
    },
  };
}

/** 用户点击「开始练唱」后才申请麦克风权限。 */
function ensureRecordPermission() {
  return new Promise((resolve, reject) => {
    if (!hasRecorder()) {
      const err = new Error('RECORDER_UNAVAILABLE');
      err.code = 'RECORDER_UNAVAILABLE';
      reject(err);
      return;
    }
    wx.authorize({
      scope: 'scope.record',
      success: () => resolve(),
      fail: () => {
        const err = new Error('RECORD_PERMISSION_DENIED');
        err.code = 'RECORD_PERMISSION_DENIED';
        reject(err);
      },
    });
  });
}

module.exports = {
  createPcmRecorder,
  ensureRecordPermission,
  hasRecorder,
  REQUEST_SAMPLE_RATE,
};
