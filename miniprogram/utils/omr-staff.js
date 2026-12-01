/**
 * 扫描版五线谱识别桥接与双语兜底文案（主包轻量层）：
 * - 通过 require.async（微信分包）或动态 require（Node 测试）加载 miniprogram/subpackages/omr/rasteromr.js，
 *   禁止在主包中使用静态字面量加载分包路径，避免微信开发者工具把分包打入主包。
 * - 将 pdfimage.js 的惰性按页解码接入 recognizeScannedPages + createOmrReviewSession。
 * - 提供 zh/en 兜底词典（不修改 M5 所有的 branding.js）。
 */

const { inspectPdfPages, decodePagePixels, extractPageImage } = require('./pdfimage.js');

const SUBPACKAGE_PATH = ['..', 'subpackages', 'omr', 'rasteromr.js'].join('/');
let cachedCorePromise = null;

function isEnglishLang() {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getAppBaseInfo === 'function') {
      const info = wx.getAppBaseInfo();
      return Boolean(info && info.language && /^en(?:$|[-_])/i.test(info.language));
    }
  } catch (err) { /* ignore */ }
  return false;
}

const FALLBACK_I18N = {
  zh: {
    importPage: {
      pdfAllStaffButton: '全本五线谱识别',
      pdfAllStaffHint: '纯本地离线按页识别扫描版五线谱，对照原谱校对并消除歧义后再进入声部分配。',
      pdfExtracting: '正在索引 PDF 页树…',
      pdfPageCountPrefix: '共 ',
      pdfPageCountSuffix: ' 页',
    },
    omrPage: {
      staffModeTitle: '五线谱识别与原谱校对',
      staffModeHint: '纯本机离线逐页识别，保留源页图与音符框。请逐项核对拍数、声部、速度与歌词，全部歧义处理完毕后才可确认。',
      progressPrefix: '正在识别第 ',
      progressMiddle: ' / ',
      progressSuffix: ' 页…',
      cancelButton: '取消识别',
      cancelledText: '已取消本次识别',
      pageLabel: '原谱第 ',
      pageUnit: ' 页',
      tabSystems: '系统与谱表',
      tabNotes: '小节与音符',
      tabMeta: '谱号/调拍/速度',
      tabLyrics: '歌词',
      tabAmbiguities: '歧义清单',
      ambiguityBlocked: '仍有未解决的识谱歧义，必须逐项处理或确认后才能生成谱面',
      addTempoButton: '添加/更新速度',
      splitDivisiButton: '拆分为声部 2（分部）',
      confirmStaffButton: '确认五线谱并进入声部分配',
      markResolvedButton: '确认已核对',
      pianoHintLabel: '钢琴/伴奏谱',
      vocalHintLabel: '人声谱',
      measureLabel: '第 ',
      measureUnit: ' 小节',
      tempoTip: '如：第 5 小节速度设为 69 BPM',
    },
    mapping: {
      excludedPianoHint: '已自动识别为钢琴/伴奏谱（保留在总谱中，不参与人声练唱）',
      polyphonyTitle: '声部分部 / 和弦音选择',
      polyphonyHint: '所选声部存在同拍多音。请为每一处显式指定演唱音高，或把另一音拆至声部 2（禁止默认取最高音）。',
      resolveChoiceLabel: '本声部唱此音',
      splitVoiceLabel: '拆至声部 2',
      ambiguityOmrBlocked: '该曲目仍有未解决的五线谱校对歧义或修订已过期，请返回校对页确认。',
      lanePickerTitle: '选择声部来源（全部轨道）',
      closePicker: '关闭',
      unassignedBlocked: '所选轨道存在未分配的和弦音符，请先处理分部或拆分声部 2。',
    },
  },
  en: {
    importPage: {
      pdfAllStaffButton: 'Recognize full staff PDF',
      pdfAllStaffHint: 'Pure offline page-by-page scanned staff OMR with source-box proofing before part mapping.',
      pdfExtracting: 'Indexing PDF pages…',
      pdfPageCountPrefix: '',
      pdfPageCountSuffix: ' pages',
    },
    omrPage: {
      staffModeTitle: 'Staff OMR & Source Proofing',
      staffModeHint: 'Offline page-by-page recognition retaining source page images and note boxes. Resolve all ambiguities before confirming.',
      progressPrefix: 'Recognizing page ',
      progressMiddle: ' of ',
      progressSuffix: '…',
      cancelButton: 'Cancel',
      cancelledText: 'Recognition cancelled',
      pageLabel: 'Page ',
      pageUnit: '',
      tabSystems: 'Systems & Staves',
      tabNotes: 'Measures & Notes',
      tabMeta: 'Clef / Key / Time / Tempo',
      tabLyrics: 'Lyrics',
      tabAmbiguities: 'Ambiguities',
      ambiguityBlocked: 'Unresolved OMR ambiguities remain. Review and resolve every item before confirming.',
      addTempoButton: 'Set / Update Tempo',
      splitDivisiButton: 'Split to Voice 2 (Divisi)',
      confirmStaffButton: 'Confirm Score & Map Parts',
      markResolvedButton: 'Mark Resolved',
      pianoHintLabel: 'Piano / Accompaniment',
      vocalHintLabel: 'Vocal',
      measureLabel: 'Measure ',
      measureUnit: '',
      tempoTip: 'e.g. Measure 5 = 69 BPM',
    },
    mapping: {
      excludedPianoHint: 'Detected as Piano/Accompaniment (retained in score, excluded from vocal lanes)',
      polyphonyTitle: 'Divisi / Polyphonic Chord Resolution',
      polyphonyHint: 'Selected lane contains simultaneous chord tones. Explicitly pick the note per chord or split to Voice 2.',
      resolveChoiceLabel: 'Sing this note',
      splitVoiceLabel: 'Split to Voice 2',
      ambiguityOmrBlocked: 'OMR provenance is unconfirmed, ambiguous, or stale for this score revision.',
      lanePickerTitle: 'Select Voice Source (All Lanes)',
      closePicker: 'Close',
      unassignedBlocked: 'Unassigned divisi chord notes remain in a selected lane. Resolve or split to Voice 2 first.',
    },
  },
};

function mergePageText(branding, section) {
  const lang = isEnglishLang() ? 'en' : 'zh';
  const fallback = (FALLBACK_I18N[lang] && FALLBACK_I18N[lang][section]) || FALLBACK_I18N.zh[section] || {};
  const existing = (branding && branding[section]) || {};
  return { ...fallback, ...existing };
}

function yieldTick() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function loadOmrCore(opts) {
  if (opts && opts.core) return Promise.resolve(opts.core);
  if (cachedCorePromise) return cachedCorePromise;

  cachedCorePromise = (async () => {
    if (typeof wx !== 'undefined' && typeof wx.loadSubpackage === 'function') {
      try {
        await new Promise((resolve) => {
          wx.loadSubpackage({
            name: 'omr',
            success: () => resolve(),
            fail: () => resolve(),
          });
        });
      } catch (err) { /* ignore */ }
    }
    if (typeof require !== 'undefined' && typeof require.async === 'function') {
      return require.async('../subpackages/omr/rasteromr.js');
    }
    return require(SUBPACKAGE_PATH);
  })();

  return cachedCorePromise.catch((err) => {
    cachedCorePromise = null;
    throw err;
  });
}

function resetOmrCoreCache() {
  cachedCorePromise = null;
}

/**
 * 识别整份扫描版五线谱 PDF（纯离线按页惰性解码，逐页释放像素）。
 */
async function recognizeScannedPdf(pdfBytes, opts) {
  const options = opts || {};
  const buf = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes);
  const info = inspectPdfPages(buf);
  const core = await loadOmrCore(options);

  const providers = info.pages.map((desc) => ({
    pageIndex: desc.pageIndex,
    pageNumber: desc.pageNumber,
    width: desc.width,
    height: desc.height,
    pageWidth: desc.pageWidth,
    pageHeight: desc.pageHeight,
    view: desc.view,
    rotate: desc.rotate,
    ctm: desc.ctm,
    async loadPixels() {
      const decoded = decodePagePixels(buf, desc);
      if (decoded.kind === 'jpeg') {
        if (typeof options.decodeJpeg !== 'function') {
          const err = new Error('需要图片解码器以处理 JPEG 扫描页');
          err.code = 'JPEG_DECODER_REQUIRED';
          throw err;
        }
        const rgba = await options.decodeJpeg(decoded.bytes, desc);
        return {
          width: rgba.width || desc.width,
          height: rgba.height || desc.height,
          data: rgba.data,
        };
      }
      return {
        width: decoded.width,
        height: decoded.height,
        data: decoded.data,
      };
    },
  }));

  const result = await core.recognizeScannedPages(providers, {
    title: options.title,
    noteIds: true,
    cancelled: options.cancelled,
    onPage: async (done, total) => {
      if (options.yieldBetweenPages !== false) await yieldTick();
      if (typeof options.onPage === 'function') await options.onPage(done, total);
    },
  });

  const session = core.createOmrReviewSession(result, { title: options.title });
  return {
    info,
    pages: info.pages,
    skipped: info.skipped,
    result,
    session,
  };
}

/**
 * 单张五线谱图片识别（用于从相册/单页传入进入五线谱模式）。
 */
async function recognizeSingleStaffPixels(pixels, opts) {
  const options = opts || {};
  const core = await loadOmrCore(options);
  const w = pixels.width;
  const h = pixels.height;
  const pageWidth = options.pageWidth || 595;
  const pageHeight = options.pageHeight || Math.round((pageWidth * h) / Math.max(1, w));
  const result = await core.recognizeScannedPages(
    [
      {
        pageIndex: 0,
        pageNumber: 1,
        width: w,
        height: h,
        pageWidth,
        pageHeight,
        loadPixels: () => ({ width: w, height: h, data: pixels.data }),
      },
    ],
    {
      title: options.title,
      noteIds: true,
      cancelled: options.cancelled,
      onPage: options.onPage,
    },
  );
  const session = core.createOmrReviewSession(result, { title: options.title });
  return {
    pages: [{ pageIndex: 0, pageNumber: 1, width: w, height: h, pageWidth, pageHeight }],
    skipped: [],
    result,
    session,
  };
}

async function reserializeScoreDoc(doc, opts) {
  const core = await loadOmrCore(opts);
  return core.scoreDocToMusicXml(doc);
}

module.exports = {
  loadOmrCore,
  resetOmrCoreCache,
  recognizeScannedPdf,
  recognizeSingleStaffPixels,
  reserializeScoreDoc,
  inspectPdfPages,
  extractPageImage,
  mergePageText,
  FALLBACK_I18N,
};
