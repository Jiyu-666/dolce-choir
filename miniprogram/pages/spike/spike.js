/**
 * M-A1 平台能力探测页。每项分别记录「接口存在 / 接口调用成功 / 功能达标」，
 * 不做推测：能真实调用的（WebAudio 解码、canvas getImageData）就实际调用，
 * 只能在真机验证的（录音帧、WXWebAssembly 外部路径、字体、分包）如实标「待实测」。
 * 结果可复制填入 docs/wechat/SPIKE-RESULTS.md，连同设备信息一起留档。
 */
const TINY_WAV = 'UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const YES = '✓', NO = '✗', PENDING = '待实测';

function probe(name, exists, callable, meets, note) {
  return { name, exists, callable, meets, note };
}

Page({
  data: {
    running: false,
    results: [],
    device: '',
    summary: '',
  },

  onLoad() {
    let info = {};
    try {
      const dev = typeof wx.getDeviceInfo === 'function' ? wx.getDeviceInfo() : null;
      const appBase = typeof wx.getAppBaseInfo === 'function' ? wx.getAppBaseInfo() : null;
      if (dev || appBase) {
        info = Object.assign({}, dev || {}, appBase || {});
      } else if (typeof wx.getSystemInfoSync === 'function') {
        info = wx.getSystemInfoSync();
      }
    } catch (err) { /* 忽略 */ }
    this.setData({
      device: [info.brand, info.model, info.system, '微信基础库 ' + (info.SDKVersion || '未知')].filter(Boolean).join(' / '),
    });
    this.run();
  },

  async run() {
    this.setData({ running: true });
    const results = [];

    // 1. 录音：接口存在性与可调用性可查；能否连续取得 PCM 帧必须真机实测
    const hasRecorder = typeof wx.getRecorderManager === 'function';
    let recorderCallable = NO;
    if (hasRecorder) {
      try {
        const r = wx.getRecorderManager();
        recorderCallable = r && typeof r.onFrameRecorded === 'function' ? YES : NO;
      } catch (err) { recorderCallable = NO; }
    }
    results.push(probe('录音 PCM 帧', hasRecorder ? YES : NO, recorderCallable, PENDING,
      '需在真机记录实际格式/采样率/每帧样本数，压缩帧不得当 PCM'));

    // 2. WebAudio：真实创建上下文并解码一段静音 WAV
    const hasWebAudio = typeof wx.createWebAudioContext === 'function';
    let webAudioCallable = NO, webAudioMeets = NO, webAudioNote = '';
    if (hasWebAudio) {
      try {
        const ctx = wx.createWebAudioContext();
        webAudioCallable = ctx && typeof ctx.decodeAudioData === 'function' ? YES : NO;
        if (webAudioCallable === YES) {
          const decoded = await this.decodeWav(ctx);
          webAudioMeets = decoded ? YES : NO;
          webAudioNote = decoded ? '静音 WAV 解码成功' : 'decodeAudioData 未返回 AudioBuffer';
        }
        try { if (ctx.close) ctx.close(); } catch (err) { /* 忽略 */ }
      } catch (err) {
        webAudioNote = err && err.message ? err.message : String(err);
      }
    }
    results.push(probe('WebAudio 解码', hasWebAudio ? YES : NO, webAudioCallable, webAudioMeets,
      webAudioNote + '；MP3 采样解码另需在真机验证'));
    results.push(probe('base64ToArrayBuffer', typeof wx.base64ToArrayBuffer === 'function' ? YES : NO,
      typeof wx.base64ToArrayBuffer === 'function' ? YES : NO,
      typeof wx.base64ToArrayBuffer === 'function' ? YES : NO, '钢琴采样解码依赖此接口'));

    // 3. canvas 2d：真实 drawImage 的等价操作（填充矩形 + getImageData 校验像素）
    const canvasResult = await this.probeCanvas();
    results.push(canvasResult);

    // 4. 字体 / 分包 / 下载：接口存在可查，实际加载外部资源需真机与合法域名
    results.push(probe('wx.loadFontFace', typeof wx.loadFontFace === 'function' ? YES : NO, PENDING, PENDING,
      '五线谱 Bravura 字体；需实测本地路径/网络 URL 与 measureText'));
    results.push(probe('WXWebAssembly', typeof WXWebAssembly !== 'undefined' ? YES : NO, PENDING, PENDING,
      '生死项：instantiate 能否加载 USER_DATA_PATH 内已下载的 .wasm（文档仅写包内路径）'));
    results.push(probe('分包加载（subpackages）', typeof wx.loadSubpackage === 'function' ? YES : PENDING,
      PENDING, PENDING, '小程序按 app.json subpackages 自动分包（wx.loadSubpackage 仅小游戏）；主包 ≤2MB，单分包 ≤2MB，合计 ≤30MB'));
    results.push(probe('文件下载 wx.downloadFile', typeof wx.downloadFile === 'function' ? YES : NO,
      PENDING, PENDING, '模型/wasm 需 HTTPS + 生产备案域名'));
    results.push(probe('文件选择 wx.chooseMessageFile', typeof wx.chooseMessageFile === 'function' ? YES : NO,
      typeof wx.chooseMessageFile === 'function' ? YES : NO, PENDING, 'MusicXML 导入'));
    results.push(probe('图片选择 wx.chooseMedia', typeof wx.chooseMedia === 'function' ? YES : NO,
      typeof wx.chooseMedia === 'function' ? YES : NO, PENDING, '识谱图片只在本机处理'));
    results.push(probe('FileSystemManager / USER_DATA_PATH',
      typeof wx.getFileSystemManager === 'function' && !!(wx.env && wx.env.USER_DATA_PATH) ? YES : NO,
      typeof wx.getFileSystemManager === 'function' ? YES : NO, PENDING, '模型与工程缓存'));

    const ok = results.filter((r) => r.meets === YES).length;
    this.setData({
      running: false,
      results,
      summary: '共 ' + results.length + ' 项，实测达标 ' + ok + ' 项；其余按「待实测」留档，不得记为通过。',
    });
  },

  decodeWav(ctx) {
    return new Promise((resolve) => {
      try {
        const buf = wx.base64ToArrayBuffer(TINY_WAV);
        let settled = false;
        const done = (value) => { if (!settled) { settled = true; resolve(value); } };
        const ret = ctx.decodeAudioData(buf, (b) => done(!!b), () => done(false));
        if (ret && typeof ret.then === 'function') ret.then((b) => done(!!b), () => done(false));
        setTimeout(() => done(false), 3000);
      } catch (err) { resolve(false); }
    });
  },

  probeCanvas() {
    return new Promise((resolve) => {
      if (!wx.createSelectorQuery) {
        resolve(probe('canvas 2d getImageData', NO, NO, NO, '缺少 createSelectorQuery'));
        return;
      }
      wx.createSelectorQuery().in(this).select('#spike-canvas').fields({ node: true, size: true }).exec((res) => {
        const item = res && res[0];
        if (!item || !item.node) {
          resolve(probe('canvas 2d getImageData', NO, NO, NO, '未取得 canvas 节点'));
          return;
        }
        try {
          const canvas = item.node, ctx = canvas.getContext('2d');
          canvas.width = 8; canvas.height = 8;
          ctx.fillStyle = '#ff0000';
          ctx.fillRect(0, 0, 8, 8);
          const d = ctx.getImageData(0, 0, 8, 8).data;
          const good = d[0] > 200 && d[1] < 60 && d[2] < 60;
          resolve(probe('canvas 2d getImageData', YES, YES, good ? YES : NO,
            good ? '像素读取正确' : '像素值与预期不符'));
        } catch (err) {
          resolve(probe('canvas 2d getImageData', YES, NO, NO, err && err.message ? err.message : String(err)));
        }
      });
    });
  },

  handleCopy() {
    const lines = [
      '# M-A1 平台能力探测结果（本文件由 spike 页复制回填）',
      '',
      '设备：' + this.data.device,
      '日期：' + new Date().toISOString().slice(0, 10),
      '',
      '| 能力 | 接口存在 | 调用成功 | 功能达标 | 备注 |',
      '|---|---|---|---|---|',
      ...this.data.results.map((r) => `| ${r.name} | ${r.exists} | ${r.callable} | ${r.meets} | ${r.note} |`),
      '',
      this.data.summary,
    ];
    wx.setClipboardData({ data: lines.join('\n') });
  },

  handleRerun() { this.run(); },
});
