/**
 * 五线谱／混排双视图谱面页（M3 / R3）。
 *
 * 复用同一份 ScoreDoc（scoredata.buildFullScoreSource），经 subpackages/score/layout.js
 * 实现五线谱与简谱+五线谱混排双视图切换、窄屏重排、连续滚动/逐页分页与离线 PDF 导出；
 * 能力缺失（无 canvas 2d 或分包未就绪）时自动降级到 WXML 文本谱面，绝不白屏。
 */
const app = getApp();
const { buildScoreData, buildFullScoreSource, buildFallbackSystems } = require('../../utils/scoredata.js');
const {
  layoutScore,
  getScoreCoreSync,
  loadScoreCore,
  layoutFullScore,
} = require('../../utils/scorelayout.js');
const { renderVisible, renderVisibleFull } = require('../../utils/scorerender.js');
const { exportScorePdf } = require('../../utils/scorepdf.js');

const FONT_MIN = 20;
const FONT_MAX = 48;
const FONT_STEP = 4;

const ZH_UI = {
  viewModeLabel: '视图',
  viewStaff: '五线谱',
  viewMixed: '混排',
  pageModeLabel: '分页',
  scrollModeLabel: '长谱',
  prevPage: '上一页',
  nextPage: '下一页',
  pageInfoPrefix: '第 ',
  pageInfoSep: ' / ',
  pageInfoSuffix: ' 页',
  exportPdf: '导出 PDF',
  exportingPdf: '正在生成 PDF…',
  exportSuccess: 'PDF 已导出：',
  exportOpened: '已打开导出的 PDF',
  exportShared: '已打开转发面板',
  exportNoFs: '当前环境不支持文件系统，无法保存 PDF',
  exportFailed: 'PDF 导出失败：',
  openPdf: '打开 PDF',
  sharePdf: '转发 PDF',
  partScopeChoir: '合唱四部',
  partScopeSource: '原谱全声部',
  ambiguityBlocked: '这首导入曲仍存在未解决的声部/记谱歧义，请先完成校对确认',
  layoutFallbackWarning: '五线谱全量排版异常，已临时降级为简略视图',
  fallbackRowPrefix: '第 ',
  fallbackRowSuffix: ' 行',
};

const EN_UI = {
  viewModeLabel: 'View',
  viewStaff: 'Staff',
  viewMixed: 'Mixed',
  pageModeLabel: 'Pages',
  scrollModeLabel: 'Scroll',
  prevPage: 'Prev',
  nextPage: 'Next',
  pageInfoPrefix: 'Page ',
  pageInfoSep: ' / ',
  pageInfoSuffix: '',
  exportPdf: 'Export PDF',
  exportingPdf: 'Exporting PDF…',
  exportSuccess: 'PDF saved: ',
  exportOpened: 'PDF opened',
  exportShared: 'Share sheet opened',
  exportNoFs: 'File system unavailable; cannot save PDF',
  exportFailed: 'PDF export failed: ',
  openPdf: 'Open PDF',
  sharePdf: 'Share PDF',
  partScopeChoir: 'SATB',
  partScopeSource: 'Full Score',
  ambiguityBlocked: 'Unresolved score ambiguities remain; please complete proofing first.',
  layoutFallbackWarning: 'Full staff layout failed; degraded to fallback view',
  fallbackRowPrefix: 'Row ',
  fallbackRowSuffix: '',
};

function isEnglishBranding(branding) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getAppBaseInfo === 'function') {
      const info = wx.getAppBaseInfo();
      if (info && /^en(?:$|[-_])/i.test(info.language || '')) return true;
    }
  } catch (err) { /* ignore */ }
  return !!(branding && branding.home && branding.home.startButton === 'Choose a song');
}

function buildUiStrings(branding) {
  const base = isEnglishBranding(branding) ? EN_UI : ZH_UI;
  return { ...base, ...((branding && branding.scorePage) || {}) };
}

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
    ui: ZH_UI,
    songId: '',
    title: '',
    measureCount: 0,
    practiceParts: [],
    practicePartIndex: 0,
    fromPractice: false,
    view: 'mixed',
    pageMode: 'scroll',
    partScope: 'choir',
    hasExtraParts: false,
    pageIndex: 0,
    pageCount: 1,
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
    exporting: false,
    exportedPdfPath: '',
    exportNotice: '',
  },

  onLoad(options) {
    // 渲染数据必须最先落地：任何能力探测或数据失败都不能导致整页 wx:if 为空
    const branding = app.globalData.branding || {};
    const ui = buildUiStrings(branding);
    const opts = options || {};
    const vp = readViewport();
    this.ctx = null;
    this.scrollTop = 0;
    this.canvasNotice = '';
    this.pixelRatio = vp.pixelRatio;
    this.fullSource = null;
    this.fullLayout = null;
    this.legacyLayout = null;
    this.lastExportedPdfPath = '';
    const parsedBpm = opts.bpm !== undefined && opts.bpm !== '' ? Number(opts.bpm) : NaN;
    this.bpm = Number.isFinite(parsedBpm) && parsedBpm > 0 ? parsedBpm : null;
    const initialView = opts.view === 'staff' ? 'staff' : 'mixed';
    const initialPageMode = opts.pageMode === 'paged' ? 'paged' : 'scroll';

    this.setData({
      branding,
      ui,
      songId: opts.songId || '',
      fromPractice: opts.fromPractice === '1',
      view: initialView,
      pageMode: initialPageMode,
      viewportWidth: vp.width,
      viewportHeight: vp.height,
    });
    // 页面标题同样走可配置文案（json 里只留缺省值）
    try {
      wx.setNavigationBarTitle({ title: ui.title || '四声部混排谱面' });
    } catch (err) { /* 宿主无该接口时忽略 */ }

    let data;
    try {
      data = buildScoreData(opts.songId);
    } catch (err) {
      const detail = err && err.code === 'SCORE_MAPPING_REQUIRED'
        ? ui.pendingMapping
        : err && err.code === 'SCORE_AMBIGUITY_REQUIRED'
          ? (ui.ambiguityBlocked || err.message)
          : (ui.scoreUnavailable || '') + (err ? err.message || String(err) : '');
      this.setData({ fallback: true, title: opts.songId || '', layoutNotice: detail });
      this.refreshNotice();
      return;
    }
    this.scoreData = data;
    try {
      this.fullSource = buildFullScoreSource(opts.songId, { partScope: this.data.partScope });
    } catch (err) {
      this.fullSource = null;
    }
    const practiceParts = data.roles.filter((part) => part.notes.length)
      .map(({ role, label }) => ({ role, label }));
    const practicePartIndex = Math.max(0, practiceParts.findIndex((part) => part.role === opts.role));
    this.highlightRole = practiceParts[practicePartIndex]?.role || '';
    this.setData({
      title: data.title,
      measureCount: data.measureCount,
      practiceParts,
      practicePartIndex,
      hasExtraParts: !!(this.fullSource && this.fullSource.hasExtraParts),
    });

    this.relayout();
    this.initCanvas();

    if (this.fullSource && !getScoreCoreSync()) {
      loadScoreCore().then(() => {
        if (this.fullSource) this.relayout();
      }).catch(() => { /* 保留既有简略画布或文本兜底 */ });
    }
  },

  refreshNotice() {
    const parts = [];
    if (this.canvasNotice) parts.push(this.canvasNotice);
    if (this.data.layoutNotice) parts.push(this.data.layoutNotice);
    this.setData({ notice: parts.join('；') });
  },

  /** 视图/分页/字号变化必须整体重排：从 ScoreDoc 重新排版，不做局部缩放。 */
  relayout() {
    if (!this.scoreData) return;
    const ui = this.data.ui || (this.data.branding && this.data.branding.scorePage) || {};
    const legacy = layoutScore(this.scoreData.roles, {
      fontSize: this.data.fontSize,
      viewportWidth: this.data.viewportWidth,
    });
    this.legacyLayout = legacy;
    this.fullLayout = null;

    let contentHeight = Math.ceil(legacy.contentHeight);
    let systemCount = legacy.systems.length;
    let pageCount = 1;
    let pageIndex = 0;
    let violations = legacy.violations.length;
    let fullLayoutError = '';

    const core = getScoreCoreSync();
    if (core && this.fullSource) {
      try {
        const full = layoutFullScore(this.fullSource, {
          view: this.data.view,
          fontSize: this.data.fontSize,
          viewportWidth: this.data.viewportWidth,
          pageMode: this.data.pageMode,
          pageHeightPt: this.data.viewportHeight,
        });
        this.fullLayout = full;
        contentHeight = Math.ceil(full.contentHeight);
        systemCount = full.placed.length;
        pageCount = Math.max(1, full.pageCount);
        pageIndex = Math.max(0, Math.min(pageCount - 1, this.data.pageIndex || 0));
        violations = (full.violations || []).length;
      } catch (err) {
        this.fullLayout = null;
        fullLayoutError = (ui.layoutFallbackWarning || '五线谱全量排版异常，已临时降级为简略视图')
          + (err && err.message ? '：' + err.message : '');
      }
    }

    const layoutNotice = fullLayoutError
      || (violations
        ? (ui.overlapWarning || '')
        : (legacy.columns.length ? '' : (ui.empty || '')));
    this.setData({
      contentHeight,
      systemCount,
      columnCount: legacy.columns.length,
      pageCount,
      pageIndex,
      violations,
      fallbackSystems: buildFallbackSystems(legacy),
      layoutNotice,
    });
    this.refreshNotice();
    this.draw();
  },

  initCanvas() {
    const ui = this.data.ui || (this.data.branding && this.data.branding.scorePage) || {};
    if (typeof wx.createSelectorQuery !== 'function') {
      this.setFallback(ui.canvasFallback || '');
      return;
    }
    try {
      wx.createSelectorQuery().in(this).select('#score-canvas')
        .fields({ node: true, size: true })
        .exec((res) => {
          const item = res && res[0];
          if (!item || !item.node || typeof item.node.getContext !== 'function') {
            this.setFallback((ui.canvasFallback || '') + '（canvas 节点不可用）');
            return;
          }
          const canvas = item.node;
          const ctx = canvas.getContext('2d');
          if (!ctx || typeof ctx.scale !== 'function') {
            this.setFallback((ui.canvasFallback || '') + '（2d 上下文不可用）');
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
      this.setFallback((ui.canvasFallback || '') + (err ? '：' + (err.message || String(err)) : ''));
    }
  },

  setFallback(reason) {
    this.ctx = null;
    this.canvasNotice = reason;
    this.setData({ fallback: true, visibleInfo: '' });
    this.refreshNotice();
  },

  /** 只画可视区 ±1 屏（或当前页）；canvas 固定覆盖视口，滚动由 scroll-view 驱动。 */
  draw() {
    if (!this.ctx || (!this.fullLayout && !this.legacyLayout)) return;
    try {
      if (this.fullLayout) {
        const stat = renderVisibleFull(
          this.ctx,
          this.fullLayout,
          this.scrollTop,
          this.data.viewportHeight,
          {
            width: this.data.viewportWidth,
            pageIndex: this.data.pageIndex,
            highlightRole: this.highlightRole,
          },
        );
        this.setData({
          visibleInfo: `${stat.pageNo}/${stat.pageCount} · ${stat.systemsDrawn || this.data.systemCount}`,
        });
        return;
      }
      const stat = renderVisible(
        this.ctx,
        this.legacyLayout,
        this.scrollTop,
        this.data.viewportHeight,
        { width: this.data.viewportWidth, highlightRole: this.highlightRole },
      );
      this.setData({ visibleInfo: stat.drawn + '/' + this.legacyLayout.systems.length });
    } catch (err) {
      const ui = this.data.ui || (this.data.branding && this.data.branding.scorePage) || {};
      this.setFallback((ui.canvasFallback || '') + '（绘制失败：' + (err.message || String(err)) + '）');
    }
  },

  handleScroll(event) {
    const detail = (event && event.detail) || {};
    this.scrollTop = Number(detail.scrollTop) || 0;
    this.draw();
  },

  handleViewChange(event) {
    const next = (event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.view) === 'staff'
      ? 'staff'
      : 'mixed';
    if (next === this.data.view) return;
    this.scrollTop = 0;
    this.setData({ view: next, pageIndex: 0 });
    this.relayout();
  },

  handlePageModeToggle() {
    const next = this.data.pageMode === 'paged' ? 'scroll' : 'paged';
    this.scrollTop = 0;
    this.setData({ pageMode: next, pageIndex: 0 });
    this.relayout();
  },

  handlePageStep(event) {
    const delta = Number((event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.delta) || 0);
    const maxIdx = Math.max(0, (this.data.pageCount || 1) - 1);
    const next = Math.max(0, Math.min(maxIdx, (this.data.pageIndex || 0) + delta));
    if (next === this.data.pageIndex) return;
    this.scrollTop = 0;
    this.setData({ pageIndex: next });
    this.draw();
  },

  handlePartScopeToggle() {
    if (!this.fullSource) return;
    const next = this.data.partScope === 'source' ? 'choir' : 'source';
    try {
      this.fullSource = buildFullScoreSource(this.data.songId, { partScope: next });
      this.scrollTop = 0;
      this.setData({ partScope: next, pageIndex: 0 });
      this.relayout();
    } catch (err) { /* ignore */ }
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

  async handleExportPdf() {
    if (this.data.exporting) return null;
    const ui = this.data.ui || ZH_UI;
    if (!this.fullSource) {
      this.setData({ exportNotice: (ui.exportFailed || '') + (ui.pendingMapping || '无法读取谱面') });
      return null;
    }
    this.setData({ exporting: true, exportNotice: ui.exportingPdf || '正在生成 PDF…' });
    try {
      const res = await exportScorePdf(this.fullSource, {
        view: this.data.view,
        fontSize: this.data.fontSize,
        saveToFile: true,
      });
      this.lastExportedPdfPath = res.filePath || '';
      this.setData({
        exporting: false,
        exportedPdfPath: this.lastExportedPdfPath,
        exportNotice: `${ui.exportSuccess || ''}${this.lastExportedPdfPath} (${res.pageCount})`,
      });
      return res;
    } catch (err) {
      const msg = err && err.code === 'SCORE_PDF_NO_FS'
        ? (ui.exportNoFs || err.message)
        : (ui.exportFailed || '') + (err ? err.message || String(err) : '');
      this.setData({ exporting: false, exportNotice: msg });
      return null;
    }
  },

  handleOpenPdf() {
    const ui = this.data.ui || ZH_UI;
    const filePath = this.lastExportedPdfPath || this.data.exportedPdfPath;
    if (!filePath) return;
    if (typeof wx !== 'undefined' && typeof wx.openDocument === 'function') {
      wx.openDocument({
        filePath,
        fileType: 'pdf',
        showMenu: true,
        success: () => { this.setData({ exportNotice: ui.exportOpened || filePath }); },
        fail: (err) => { this.setData({ exportNotice: (ui.exportFailed || '') + (err && err.errMsg ? err.errMsg : '') }); },
      });
    } else {
      this.setData({ exportNotice: `${ui.exportSuccess || ''}${filePath}` });
    }
  },

  handleSharePdf() {
    const ui = this.data.ui || ZH_UI;
    const filePath = this.lastExportedPdfPath || this.data.exportedPdfPath;
    if (!filePath) return;
    if (typeof wx !== 'undefined' && typeof wx.shareFileMessage === 'function') {
      wx.shareFileMessage({
        filePath,
        success: () => { this.setData({ exportNotice: ui.exportShared || filePath }); },
        fail: (err) => { this.setData({ exportNotice: (ui.exportFailed || '') + (err && err.errMsg ? err.errMsg : '') }); },
      });
    } else {
      this.handleOpenPdf();
    }
  },

  handlePractice() {
    if (this.data.fromPractice) {
      wx.navigateBack();
      return;
    }
    const part = this.data.practiceParts[this.data.practicePartIndex];
    if (!part || !this.scoreData) return;
    let url = '/pages/practice/practice?songId=' + this.scoreData.songId + '&role=' + part.role;
    if (this.bpm !== null) {
      url += '&bpm=' + encodeURIComponent(String(this.bpm));
    }
    wx.navigateTo({ url });
  },
});
