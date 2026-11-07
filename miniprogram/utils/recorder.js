/**
 * 录音采集封装：RecorderManager → PCM 帧 → 1024 样本块。
 * 请求参数：PCM 格式、单声道、16000 Hz（微信支持的离散采样率之一）。
 * 实际格式/采样率/帧行为以 M01a 实测登记为准（docs/wechat/STATUS.md），
 * 若回调被证实为压缩音频，此处不得把字节当 PCM——当前按 PCM 契约实现并待实测。
 *
 * 隐私：音频仅经 onBlock 流入本机实时分析，不落盘、不上传；
 * stop() 后不再处理任何帧。
 */

const { createPcmBlocker } = require('./pcm.js');

const REQUEST_SAMPLE_RATE = 16000;

/**
 * createPcmRecorder({ onBlock, onError, onInterruption })
 * 返回 { start, stop, running, sampleRate }
 */
function createPcmRecorder(handlers) {
  const manager = wx.getRecorderManager();
  const blocker = createPcmBlocker((block, firstFrame) => {
    if (state.running) handlers.onBlock(block, firstFrame);
  });
  const state = { running: false, startedAt: 0 };

  manager.onFrameRecorded((res) => {
    if (!state.running || !res || !res.frameBuffer) return;
    blocker.push(res.frameBuffer);
  });
  manager.onError((res) => {
    state.running = false;
    if (handlers.onError) handlers.onError(res);
  });
  manager.onInterruptionBegin(() => {
    // 系统音频中断（来电等）：视为一次采集中断，通知上层暂停并保护资源
    if (handlers.onInterruption) handlers.onInterruption();
  });
  manager.onStop(() => {
    state.running = false;
  });

  return {
    get running() { return state.running; },
    get sampleRate() { return REQUEST_SAMPLE_RATE; },
    start() {
      blocker.reset();
      state.running = true;
      state.startedAt = Date.now();
      manager.start({
        format: 'PCM',
        sampleRate: REQUEST_SAMPLE_RATE,
        numberOfChannels: 1,
        frameSize: 2, // KB：16bit 单声道下 2KB = 1024 样本，恰为一个分析步长
        duration: 600000,
      });
    },
    stop() {
      if (!state.running) return;
      state.running = false;
      manager.stop();
    },
  };
}

/** 用户点击「开始练唱」后才申请麦克风权限。 */
function ensureRecordPermission() {
  return new Promise((resolve, reject) => {
    wx.authorize({
      scope: 'scope.record',
      success: () => resolve(),
      fail: () => reject(new Error('RECORD_PERMISSION_DENIED')),
    });
  });
}

module.exports = { createPcmRecorder, ensureRecordPermission, REQUEST_SAMPLE_RATE };
