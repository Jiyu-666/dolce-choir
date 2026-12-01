/**
 * 四声部混排谱面的数据装配（纯逻辑，node 可测）。
 *
 * 1) 既有简略视图数据 `buildScoreData`：内置示例和导入曲都使用 vendor/performance.js 的演奏计划。
 * 2) 全语义 ScoreDoc 数据 `buildFullScoreSource`：保留完整 ScoreDoc / projectChoir 派生谱，
 *    供双视图五线谱/混排排版（subpackages/score/layout.js）与离线 PDF 导出（scorepdf.js）共用。
 */
const { getDemoSong } = require('../data/songs.js');
const { noteDisplay } = require('./notedisplay.js');
const { buildImportedPlan, derivedDocOf } = require('./songplan.js');
const { getSong } = require('./songstore.js');
const { ROLES } = require('./scorelayout.js');
const branding = require('../config/branding.js');

function tagged(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/** 读取歌曲记录（内置示例曲或导入曲），未找到时抛 SCORE_NOT_FOUND。 */
function loadScoreRecord(songId) {
  const model = songId && songId.indexOf('imp-') === 0 ? getSong(songId) : getDemoSong();
  if (!model) throw tagged('SCORE_NOT_FOUND', '未找到这首导入曲，可能已被删除');
  return model;
}

/** 单个声部的练唱计划 → 谱面音符（把简谱显示要素摊平，供排版与渲染直接读）。 */
function scoreNotes(plan) {
  return plan.notes.map((n) => ({ ...n, ...noteDisplay(n) }));
}

function assertConfirmedScoreModel(model) {
  if (model.hasAmbiguity || (model.meta && model.meta.hasAmbiguity)) {
    throw tagged('SCORE_AMBIGUITY_REQUIRED', '这首导入曲仍存在未解决的声部/记谱歧义，请先完成校对确认');
  }
  if (!model.mapping) {
    throw tagged('SCORE_MAPPING_REQUIRED', '这首导入曲尚未确认声部分配');
  }
}

/**
 * @param songId 内置曲 id 或 'imp-' 前缀的导入曲 id；空则取第一首内置曲
 * @param options {speed} 速度倍率，四声部必须使用同一个值
 */
function buildScoreData(songId, options) {
  const rawSpeed = options && options.speed !== undefined ? Number(options.speed) : 1;
  if (!Number.isFinite(rawSpeed) || rawSpeed < 0.25 || rawSpeed > 3) {
    throw tagged('SCORE_INVALID_SPEED', '速度倍率必须在 0.25 至 3.0 之间');
  }
  const speed = rawSpeed;
  const model = loadScoreRecord(songId);
  assertConfirmedScoreModel(model);
  const plans = ROLES.map((role) => buildImportedPlan(model, role, speed));
  const parts = (branding.select && branding.select.parts) || [];
  const roles = ROLES.map((role, i) => {
    const meta = parts.find((p) => p.id === role);
    return {
      role,
      label: meta ? meta.name : role,
      notes: scoreNotes(plans[i]),
    };
  });
  const first = plans[0];
  return {
    songId: model.id,
    title: model.title,
    roles,
    speed,
    measureCount: first.measureCount || (first.measures || []).length,
    beatsPerMeasure: first.beatsPerMeasure,
    durationSeconds: first.durationSeconds,
  };
}

/**
 * 读取完整音乐语义 ScoreDoc（单曲唯一事实源 + projectChoir 派生谱），
 * 拒绝未确认声部或修订号失效的映射（SCORE_MAPPING_REQUIRED）。
 *
 * @param songId 内置曲或导入曲 id
 * @param options { partScope?: 'choir' | 'source' }
 */
function buildFullScoreSource(songId, options) {
  const opts = options || {};
  const model = loadScoreRecord(songId);
  assertConfirmedScoreModel(model);
  let projected;
  try {
    projected = derivedDocOf(model);
  } catch (err) {
    throw tagged('SCORE_MAPPING_REQUIRED', err && err.message ? err.message : '声部映射未确认或已失效');
  }
  const sourceDoc = projected.source;
  const derivedDoc = projected.derived;
  const partScope = opts.partScope === 'source' ? 'source' : 'choir';
  const activeDoc = partScope === 'source' ? sourceDoc : derivedDoc;
  const srcParts = (sourceDoc.songs[0] && sourceDoc.songs[0].parts) || [];
  const hasExtraParts = srcParts.length !== 4 || srcParts.some((p) => (p.staffCount || 1) > 1);
  return {
    songId: model.id,
    title: model.title,
    revision: model.revision,
    xml: model.xml,
    mapping: model.mapping,
    partScope,
    hasExtraParts,
    sourceDoc,
    derivedDoc,
    doc: activeDoc,
  };
}

/**
 * canvas 2d 不可用时的 WXML 文本兜底数据。
 * 把每个系统的四组简谱压成纯文本，保证预览宿主 / 老基础库里也不白屏。
 */
function buildFallbackSystems(layout) {
  return (layout.systems || []).map((sys) => ({
    index: sys.index + 1,
    rows: (sys.groups || []).map((g) => ({
      role: g.role,
      label: g.label,
      cells: (g.notes || []).map((n, i) => ({
        index: i,
        text: (n.accidental || '') + (n.digit || '0'),
        dotsAbove: '·'.repeat(Math.max(0, n.dotsAbove || 0)),
        dotsBelow: '·'.repeat(Math.max(0, n.dotsBelow || 0)),
        underlines: '='.repeat(Math.max(0, n.beams || 0)),
        dashes: '–'.repeat(Math.max(0, n.dashes || 0)),
      })),
    })),
  }));
}

module.exports = {
  buildScoreData,
  buildFullScoreSource,
  loadScoreRecord,
  scoreNotes,
  buildFallbackSystems,
};
