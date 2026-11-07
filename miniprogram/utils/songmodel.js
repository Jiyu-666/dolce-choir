/**
 * 内部歌曲模型（导入曲）：MusicXML/识谱产物的统一载体。
 * 纯逻辑、node 可测；wx 持久化层在 songstore.js。
 *
 * 模型字段：
 *   id        'imp-' + revision 前 12 位
 *   title     曲名（work-title / movement-title，缺省用文件名）
 *   source    'musicxml' | 'omr'
 *   createdAt ISO 时间
 *   xml       原始 MusicXML 文本（识谱产物同样序列化为 XML，保证唯一事实源）
 *   revision  sha256(xml)，与网页端 sourceRevision 语义一致
 *   lanes     enumerateLanes 缓存（打开时也会重算校验）
 *   mapping   ChoirMapping | null（确认后写入）
 *   meta      { measureCount, beats, beatType, bpmDefault, partCount }
 */

const { loadScoreDoc } = require('../vendor/score.js');
const { enumerateLanes, ROLES } = require('../vendor/performance.js');
const { sha256Text } = require('./sha256.js');

const DEFAULT_ASSUMED_BPM = 90; // 与网页端 playTempo 的缺省假定一致（assumedInitialTempo）

/** 从 ScoreDoc 提取标题（work-title 在 song.work.title）。 */
function titleOfDoc(doc, fallback) {
  const song = doc.songs[0];
  const work = (song && song.work) || {};
  return work.title || (song && song.title) || fallback || '未命名谱';
}

/** 首个 tempo 事件的 BPM；无 tempo 时返回缺省假定值（并标记 assumed）。 */
function initialBpm(doc) {
  const song = doc.songs[0];
  for (const part of (song ? song.parts : [])) {
    for (const m of part.measures) {
      for (const d of (m.directions || [])) {
        if (d.tempo && d.tempo.bpm) return { bpm: d.tempo.bpm, assumed: false };
      }
    }
  }
  return { bpm: DEFAULT_ASSUMED_BPM, assumed: true };
}

/**
 * 解析 MusicXML 文本为内部歌曲模型（mapping 待确认）。
 * 解析失败原样抛出 loadScoreDoc 的错误（含具体阶段信息），由页面展示。
 */
function songFromMusicXml(xmlText, options) {
  const opts = options || {};
  const doc = loadScoreDoc(xmlText);
  const song = doc.songs[0];
  if (!song) throw new Error('谱面为空：没有找到任何声部');
  const revision = sha256Text(xmlText);
  const lanes = enumerateLanes(doc);
  const time = song.time || { beats: 4, beatType: 4 };
  const { bpm, assumed } = initialBpm(doc);
  const measureCount = Math.max(0, ...song.parts.map((p) => p.measures.length));
  return {
    id: 'imp-' + revision.slice(0, 12),
    title: titleOfDoc(doc, opts.fallbackTitle),
    source: opts.source || 'musicxml',
    createdAt: new Date().toISOString(),
    xml: xmlText,
    revision,
    lanes,
    mapping: null,
    meta: {
      measureCount,
      beats: time.beats,
      beatType: time.beatType,
      bpmDefault: bpm,
      bpmAssumed: assumed,
      partCount: song.parts.length,
    },
  };
}

/**
 * 确认映射：把页面选择的 bindings 写入模型。
 * bindings: [{role, partId, staff, voice, name, confirmed:true, allowUnison?}]
 * 返回新模型对象（不改入参）。
 */
function confirmMapping(model, bindings) {
  if (!model || !model.revision) throw new Error('歌曲模型缺少 revision');
  if (!Array.isArray(bindings) || bindings.length !== ROLES.length) {
    throw new Error('需要四个声部的完整绑定');
  }
  for (const role of ROLES) {
    if (bindings.filter((b) => b.role === role).length !== 1) {
      throw new Error('声部 ' + role + ' 必须恰好绑定一次');
    }
  }
  const mapping = { version: 1, revision: model.revision, bindings };
  return { ...model, mapping };
}

module.exports = { songFromMusicXml, confirmMapping, titleOfDoc, initialBpm, DEFAULT_ASSUMED_BPM };
