/**
 * 四声部混排谱面页（M-A6）。
 *
 * 版面计算与绘制都在 utils/ 纯函数里，页面只负责：取数、字号控件、canvas 适配、
 * 滚动位置传递。能力缺失（预览宿主没有 canvas 2d）时切到 WXML 文本谱面，
 * 绝不出现整页白屏（这是首版实际踩过的缺陷）。
 */
const app = getApp();
const { buildScoreData, buildFallbackSystems } = require('../../utils/scoredata.js');
const { layoutScore } = require('../../utils/scorelayout.js');
const { renderVisible } = require('../../utils/scorerender.js');

const FONT_MIN = 20;
const FONT_MAX = 48;
const FONT_STEP = 4;

function readViewport() {
  let info = null;
  try {
    if (typeof wx.getWindowInfo === 'function') info = wx.getWindowInfo();
    else if (typeof wx.getSystemInfoSync === 'function') info = wx.getSystemInfoSync();
  } catch (err) {
    info = null;
  }
  return {
    width: Math.max(280, Math.round((info && info.windowWidth) || 360)),
    height: Math.max(320, Math.round((info && info.windowHeight) || 720) - 150),
    pixelRatio: Math.min(3, Math.max(1, (info && info.pixelRatio) || 1)),
  };
}

Page({
  data: {
    branding: null,
    songId: '',
    title: '',
    measureCount: 0,
    practiceParts: [],
    practicePartIndex: 0,
    fromPractice: false,
    fontSize: 28,
    fontMin: FONT_MIN,
    fontMax: FONT_MAX,
    viewportWidth: 360,
    viewportHeight: 520,
    contentHeight: 0,
    systemCount: 0,
    columnCount: 0,
    violations: 0,
    fallback: false,
    fallbackSystems: [],
    notice: '',
    layoutNotice: '',
    visibleInfo: '',
  },

  onLoad(options) {
    // 渲染数据必须最先落地：任何能力探测或数据失败都不能导致整页 wx:if 为空
    const branding = app.globalData.branding || {};
    const opts = options || {};
    const vp = readViewport();
    this.ctx = null;
    this.scrollTop = 0;
    this.canvasNotice = '';
    this.pixelRatio = vp.pixelRatio;
    this.setData({
      branding,
      songId: opts.songId || '',
      fromPractice: opts.fromPractice === '1',
      viewportWidth: vp.width,
      viewportHeight: vp.height,
    });
    // 页面标题同样走可配置文案（json 里只留缺省值）
    try {
      wx.setNavigationBarTitle({ title: (branding.scorePage || {}).title || '四声部混排谱面' });
    } catch (err) { /* 宿主无该接口时忽略 */ }

    const text = branding.scorePage || {};
    let data;
    try {
      data = buildScoreData(opts.songId);
    } catch (err) {
      const detail = err && err.code === 'SCORE_MAPPING_REQUIRED'
        ? text.pendingMapping
        : (text.scoreUnavailable || '') + (err ? err.message || String(err) : '');
      this.setData({ fallback: true, title: opts.songId || '', layoutNotice: detail });
      this.refreshNotice();
      return;
    }
    this.scoreData = data;
    const practiceParts = data.roles.filter((part) => part.notes.length)
      .map(({ role, label }) => ({ role, label }));
    const practicePartIndex = Math.max(0, practiceParts.findIndex((part) => part.role === opts.role));
    this.highlightRole = practiceParts[practicePartIndex]?.role || '';
    this.setData({ title: data.title, measureCount: data.measureCount, practiceParts, practicePartIndex });
    this.relayout();
    this.initCanvas();
  },

  refreshNotice() {
    const parts = [];
    if (this.canvasNotice) parts.push(this.canvasNotice);
    if (this.data.layoutNotice) parts.push(this.data.layoutNotice);
    this.setData({ notice: parts.join('；') });
  },

  /** 字号变化必须整体重排：从数据重新算列宽、系统拆分与四组间距，不做局部缩放。 */
  relayout() {
    if (!this.scoreData) return;
    const text = this.data.branding.scorePage || {};
    const layout = layoutScore(this.scoreData.roles, {
      fontSize: this.data.fontSize,
      viewportWidth: this.data.viewportWidth,
    });
    this.layout = layout;
    const layoutNotice = layout.violations.length
      ? (text.overlapWarning || '')
      : (layout.columns.length ? '' : (text.empty || ''));
    this.setData({
      contentHeight: Math.ceil(layout.contentHeight),
      systemCount: layout.systems.length,
      columnCount: layout.columns.length,
      violations: layout.violations.length,
      fallbackSystems: buildFallbackSystems(layout),
      layoutNotice,
    });
    this.refreshNotice();
    this.draw();
  },

  initCanvas() {
    const text = this.data.branding.scorePage || {};
    if (typeof wx.createSelectorQuery !== 'function') {
      this.setFallback(text.canvasFallback || '');
      return;
    }
    try {
      wx.createSelectorQuery().in(this).select('#score-canvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          const item = res && res[0];
          if (!item || !item.node || typeof item.node.getContext !== 'function') {
            this.setFallback((text.canvasFallback || '') + '（canvas 节点不可用）');
            return;
          }
          const canvas = item.node;
          const ctx = canvas.getContext('2d');
          if (!ctx || typeof ctx.scale !== 'function') {
            this.setFallback((text.canvasFallback || '') + '（2d 上下文不可用）');
            return;
          }
          canvas.width = Math.round(this.data.viewportWidth * this.pixelRatio);
          canvas.height = Math.round(this.data.viewportHeight * this.pixelRatio);
          ctx.scale(this.pixelRatio, this.pixelRatio);
          this.ctx = ctx;
          this.canvasNotice = '';
          this.setData({ fallback: false });
          this.refreshNotice();
          this.draw();
        });
    } catch (err) {
      this.setFallback((text.canvasFallback || '') + (err ? '：' + (err.message || String(err)) : ''));
    }
  },

  setFallback(reason) {
    this.ctx = null;
    this.canvasNotice = reason;
    this.setData({ fallback: true, visibleInfo: '' });
    this.refreshNotice();
  },

  /** 只画可视区 ±1 屏；canvas 固定覆盖视口，滚动由 scroll-view 的占位高度驱动。 */
  draw() {
    if (!this.ctx || !this.layout) return;
    try {
      const stat = renderVisible(
        this.ctx,
        this.layout,
        this.scrollTop,
        this.data.viewportHeight,
        { width: this.data.viewportWidth, highlightRole: this.highlightRole }
      );
      this.setData({ visibleInfo: stat.drawn + '/' + this.layout.systems.length });
    } catch (err) {
      const text = this.data.branding.scorePage || {};
      this.setFallback((text.canvasFallback || '') + '（绘制失败：' + (err.message || String(err)) + '）');
    }
  },

  handleScroll(event) {
    const detail = (event && event.detail) || {};
    this.scrollTop = Number(detail.scrollTop) || 0;
    this.draw();
  },

  handleFontStep(event) {
    const delta = Number((event.currentTarget.dataset || {}).delta) || 0;
    const next = Math.min(FONT_MAX, Math.max(FONT_MIN, this.data.fontSize + delta));
    if (next === this.data.fontSize) return;
    this.setData({ fontSize: next });
    this.relayout();
  },

  handleRoleChange(event) {
    const index = Number(event.detail.value);
    const part = this.data.practiceParts[index];
    if (!part) return;
    this.highlightRole = part.role;
    this.setData({ practicePartIndex: index });
    this.draw();
  },

  handlePractice() {
    if (this.data.fromPractice) {
      wx.navigateBack();
      return;
    }
    const part = this.data.practiceParts[this.data.practicePartIndex];
    if (!part || !this.scoreData) return;
    wx.navigateTo({ url: '/pages/practice/practice?songId=' + this.scoreData.songId + '&role=' + part.role });
  },
});
