const app = getApp();
const { recognize, buildMusicXml } = require('../../utils/omr.js');
const { songFromMusicXml } = require('../../utils/songmodel.js');
const { putSong } = require('../../utils/songstore.js');

const MAX_WIDTH = 1200; // 控制真机 getImageData 内存

/** 识别结果的展示单元：保留原始置信度与原始坐标，供对照原图校对。 */
function viewCells(cells) {
  return cells.map((c, i) => ({
    index: i,
    digit: c.digit,
    confidence: Math.round(c.confidence * 100),
    lowConfidence: c.lowConfidence,
    dotsAbove: c.dotsAbove,
    dotsBelow: c.dotsBelow,
    beams: c.beams,
    x: c.x, y: c.y, w: c.w, h: c.h,
  }));
}

Page({
  data: {
    branding: null,
    imagePath: '',
    stage: '',
    busy: false,
    error: '',
    cells: [],
    warning: '',
    lowCount: 0,
    title: '识谱导入曲',
    role: 'S',
    roles: ['S', 'A', 'T', 'B'],
    canConfirm: false,
  },

  onLoad(options) {
    const opts = options || {};
    this.setData({ branding: app.globalData.branding || {} });
    // 从导入页跳转过来：PDF 提取的页图 + 曲名（来自 PDF 文件名）。解码等 onReady
    // 首帧渲染完成后再触发，保证 canvas 2d 节点已存在。
    if (opts.title) {
      try {
        const title = decodeURIComponent(opts.title);
        if (title) this.setData({ title });
      } catch (err) { /* 非法编码沿用默认曲名 */ }
    }
    if (opts.imagePath) {
      let p = opts.imagePath;
      try { p = decodeURIComponent(opts.imagePath); } catch (err) { /* 原样使用 */ }
      this.pendingImage = p;
    }
  },

  onReady() {
    if (this.pendingImage) {
      const path = this.pendingImage;
      this.pendingImage = null;
      this.setData({ imagePath: path, busy: true, error: '', warning: '', cells: [], canConfirm: false });
      this.decodeAndRecognize(path);
    }
  },

  fail(stage, err) {
    const text = (this.data.branding && this.data.branding.omrPage) || {};
    this.setData({
      busy: false,
      stage,
      error: (text.failedAt || '') + stage + (err ? '：' + (err.message || String(err)) : ''),
    });
  },

  handleChoose() {
    const text = (this.data.branding && this.data.branding.omrPage) || {};
    if (typeof wx.chooseMedia !== 'function') {
      this.setData({ error: text.imageUnsupported || '' });
      return;
    }
    this.setData({ busy: true, error: '', warning: '', cells: [], canConfirm: false, stage: text.choosing || '' });
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) { this.fail(text.choosing || '', new Error('未返回文件')); return; }
        this.setData({ imagePath: file.tempFilePath });
        this.decodeAndRecognize(file.tempFilePath);
      },
      fail: (err) => this.fail(text.choosing || '', err),
    });
  },

  /** canvas 2d 解码 → RGBA → 端上识别。任何阶段失败都保留原图并写明环节。 */
  decodeAndRecognize(path) {
    const text = (this.data.branding && this.data.branding.omrPage) || {};
    if (!wx.createSelectorQuery) { this.fail(text.decoding || '', new Error('缺少 createSelectorQuery')); return; }
    this.setData({ stage: text.decoding || '' });
    wx.createSelectorQuery().in(this).select('#omr-canvas').fields({ node: true, size: true }).exec((res) => {
      const item = res && res[0];
      if (!item || !item.node || typeof item.node.getContext !== 'function') {
        this.fail(text.decoding || '', new Error('canvas 2d 节点不可用'));
        return;
      }
      const canvas = item.node;
      const ctx = canvas.getContext('2d');
      if (!ctx || typeof canvas.createImage !== 'function' || typeof ctx.getImageData !== 'function') {
        this.fail(text.decoding || '', new Error('缺少 createImage/getImageData'));
        return;
      }
      const img = canvas.createImage();
      img.onload = () => {
        try {
          const w = Math.min(MAX_WIDTH, img.width || MAX_WIDTH);
          const h = Math.max(1, Math.round((img.height || 1) * w / (img.width || 1)));
          canvas.width = w; canvas.height = h;
          ctx.drawImage(img, 0, 0, w, h);
          const rgba = ctx.getImageData(0, 0, w, h).data;
          this.setData({ stage: text.recognizing || '' });
          const out = recognize(new Uint8ClampedArray(rgba), w, h, { maxWidth: 0 });
          const cells = viewCells(out.cells);
          this.setData({
            busy: false,
            stage: '',
            cells,
            warning: out.warning,
            lowCount: cells.filter((c) => c.lowConfidence).length,
            canConfirm: cells.length > 0,
            error: '',
          });
        } catch (err) {
          this.fail(text.recognizing || '', err);
        }
      };
      img.onerror = (err) => this.fail(text.decoding || '', err || new Error('图片加载失败'));
      img.src = path;
    });
  },

  /** 点按数字格循环 0–7；改动后清除该格的「待校对」标记。 */
  handleCycleDigit(e) {
    const i = Number(e.currentTarget.dataset.index);
    const cells = this.data.cells.slice();
    const cell = { ...cells[i] };
    cell.digit = (cell.digit + 1) % 8;
    cell.lowConfidence = false;
    cell.confidence = 100; // 人工确认
    cells[i] = cell;
    this.setData({ cells, lowCount: cells.filter((c) => c.lowConfidence).length });
  },

  handleAdjust(e) {
    const { index, field, delta } = e.currentTarget.dataset;
    const i = Number(index), d = Number(delta);
    const cells = this.data.cells.slice();
    const cell = { ...cells[i] };
    if (field === 'beams') cell.beams = Math.max(0, Math.min(2, cell.beams + d));
    if (field === 'dotsAbove') cell.dotsAbove = Math.max(0, Math.min(2, cell.dotsAbove + d));
    if (field === 'dotsBelow') cell.dotsBelow = Math.max(0, Math.min(2, cell.dotsBelow + d));
    cells[i] = cell;
    this.setData({ cells });
  },

  handleDelete(e) {
    const i = Number(e.currentTarget.dataset.index);
    const cells = this.data.cells.slice();
    cells.splice(i, 1);
    this.setData({
      cells: cells.map((c, k) => ({ ...c, index: k })),
      lowCount: cells.filter((c) => c.lowConfidence).length,
      canConfirm: cells.length > 0,
    });
  },

  handleRole(e) {
    this.setData({ role: e.currentTarget.dataset.role });
  },

  handleTitle(e) {
    this.setData({ title: e.detail.value || '识谱导入曲' });
  },

  handleConfirm() {
    const text = (this.data.branding && this.data.branding.omrPage) || {};
    if (!this.data.cells.length) return;
    try {
      const xml = buildMusicXml(this.data.cells, {
        role: this.data.role,
        title: this.data.title,
      });
      const model = songFromMusicXml(xml, { source: 'omr', fallbackTitle: this.data.title });
      putSong(model);
      wx.redirectTo({ url: '/pages/mapping/mapping?id=' + model.id });
    } catch (err) {
      this.fail(text.saving || '', err);
    }
  },

  handleSpike() {
    wx.navigateTo({ url: '/pages/spike/spike' });
  },
});
