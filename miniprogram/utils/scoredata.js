/**
 * 四声部混排谱面的数据装配（纯逻辑，node 可测）。
 *
 * 不在小程序端另写演奏计划：内置示例曲走 utils/plan.js，导入曲走
 * vendor/performance.js 的 compilePerformance（经 utils/songplan.js）。
 * 四个声部用同一个 speed 构建，保证同拍共用横坐标列。
 */
const { SONGS } = require('../data/songs.js');
const { buildPlan } = require('./plan.js');
const { noteDisplay } = require('./notedisplay.js');
const { buildImportedPlan } = require('./songplan.js');
const { getSong } = require('./songstore.js');
const { ROLES } = require('./scorelayout.js');
const branding = require('../config/branding.js');

function tagged(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/** 单个声部的练唱计划 → 谱面音符（把简谱显示要素摊平，供排版与渲染直接读）。 */
function scoreNotes(plan) {
  return plan.notes.map((n) => ({ ...n, ...noteDisplay(n) }));
}

/**
 * @param songId 内置曲 id 或 'imp-' 前缀的导入曲 id；空则取第一首内置曲
 * @param options {speed} 速度倍率，四声部必须使用同一个值
 */
function buildScoreData(songId, options) {
  const speed = (options && options.speed) || 1;
  const id = songId || (SONGS[0] && SONGS[0].id);
  let title;
  let plans;
  if (id && id.indexOf('imp-') === 0) {
    const model = getSong(id);
    if (!model) throw tagged('SCORE_NOT_FOUND', '未找到这首导入曲，可能已被删除');
    if (!model.mapping) throw tagged('SCORE_MAPPING_REQUIRED', '这首导入曲尚未确认声部分配');
    title = model.title;
    plans = ROLES.map((role) => buildImportedPlan(model, role, speed));
  } else {
    const song = SONGS.find((s) => s.id === id) || SONGS[0];
    if (!song) throw tagged('SCORE_NOT_FOUND', '没有可显示的曲目');
    title = song.title;
    plans = ROLES.map((role) => buildPlan(song, role, speed));
  }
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
    songId: id,
    title,
    roles,
    speed,
    measureCount: first.measureCount || (first.measures || []).length,
    beatsPerMeasure: first.beatsPerMeasure,
    durationSeconds: first.durationSeconds,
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

module.exports = { buildScoreData, scoreNotes, buildFallbackSystems };
