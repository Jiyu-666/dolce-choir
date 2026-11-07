/**
 * 导入曲 → 练唱视图模型：把 vendor 的 PerformancePlan 适配成练唱页所需结构。
 * 纯逻辑、node 可测。
 *
 * 时间线、反复、变速、拍秒换算全部来自网页端 compilePerformance（vendor），
 * 本文件只做「视图层取值」：measure 归属、简谱度数（网页端解析时已按调号填好
 * degree，这里原样取用，不在小程序端重算）、简谱时值形状（jianpuShape）。
 *
 * 输出结构（与内置示例曲 buildPlan 的产物对齐，外加 degree/jianpu 字段）：
 * {
 *   role, speed, bpmDefault, bpmAssumed, beatsPerMeasure, measureCount,
 *   tempos: [{t, bpm}], durationSeconds, firstPitch,
 *   measures: [{measure, startBeat, endBeat, startSeconds, endSeconds, beats}],
 *   notes: [{key, pitch, startBeat, beats, startSeconds, endSeconds, measure,
 *            degree: {number, octaveShift, accidental?} | null,
 *            shape: {beams, dots, sustains}}]
 * }
 */

const { loadScoreDoc } = require('../vendor/score.js');
const {
  compilePerformance,
  projectChoir,
  midiPitch,
  jianpuShape,
  nominalQuarters,
  ROLES,
} = require('../vendor/performance.js');

const docCache = new Map(); // revision -> { source, derived }

function derivedDocOf(model) {
  if (!model.mapping) throw new Error('声部映射未确认');
  let cached = docCache.get(model.revision);
  if (!cached) {
    const source = loadScoreDoc(model.xml);
    cached = { source, derived: null };
    docCache.set(model.revision, cached);
  }
  if (!cached.derived) {
    const proj = projectChoir(cached.source, model.mapping, model.revision);
    if (!proj.doc) {
      const codes = proj.issues.map((i) => i.code).join(', ');
      throw new Error('声部映射无效：' + codes);
    }
    cached.derived = proj.doc;
    cached.issues = proj.issues;
  }
  return cached;
}

/** 元素 id → chord 索引（指定角色声部）。 */
function chordIndex(derived, role) {
  const partIndex = ROLES.indexOf(role);
  const part = derived.songs[0].parts[partIndex];
  const map = new Map();
  let divisions = 1;
  for (const m of part.measures) {
    if (m.attrs && m.attrs.divisions) divisions = m.attrs.divisions;
    for (const e of m.elements) {
      if (e.kind === 'chord' && e.id !== undefined) {
        map.set(e.id, { chord: e, divisions });
      }
    }
  }
  return map;
}

/**
 * 构建某角色的练唱视图模型。
 * @param model 内部歌曲模型（mapping 已确认）
 * @param role 'S'|'A'|'T'|'B'
 * @param speed 速度倍率（= 用户 BPM / 谱面基准 BPM），默认 1
 */
function buildImportedPlan(model, role, speed) {
  const { derived } = derivedDocOf(model);
  const plan = compilePerformance(derived, model.revision, { role, speed: speed || 1 });
  const chords = chordIndex(derived, role);

  // plan.measures[].measure 是 0 起内部序号；视图统一为 1 起显示号（与内置示例曲一致）
  const measureOf = (beat) => {
    for (const m of plan.measures) {
      if (beat >= m.startBeat && beat < m.endBeat) return m.measure + 1;
    }
    return plan.measures.length ? plan.measures[plan.measures.length - 1].measure + 1 : 1;
  };

  const notes = plan.notes.map((n) => {
    let degree = null;
    let shape = { beams: 0, dots: 0, sustains: Math.max(0, Math.round(n.endBeat - n.startBeat) - 1) };
    const hit = n.elementId !== undefined ? chords.get(n.elementId) : null;
    if (hit) {
      const target = hit.chord.notes.find((note) => note.pitch && midiPitch(note.pitch) === n.pitch);
      if (target && target.degree) degree = target.degree;
      const quarters = nominalQuarters(hit.chord, hit.divisions);
      shape = jianpuShape(quarters);
    }
    return {
      key: n.key,
      pitch: n.pitch,
      startBeat: n.startBeat,
      beats: n.endBeat - n.startBeat,
      startSeconds: n.startSeconds,
      endSeconds: n.endSeconds,
      measure: measureOf(n.startBeat),
      degree,
      shape,
    };
  });

  const firstMeasure = plan.measures[0];
  // 统一约定：tempos[].bpm 为「有效 BPM」（已含速度倍率），与内置曲 buildPlan 一致。
  // vendor compilePerformance 的 tempos 是名义 BPM、秒线由 TempoClock(speed) 缩放，
  // 故此处补齐倍率；clicks 已是缩放后的秒线，直接使用。
  return {
    role,
    speed: plan.speed,
    bpmDefault: model.meta.bpmDefault,
    bpmAssumed: model.meta.bpmAssumed,
    beatsPerMeasure: firstMeasure ? firstMeasure.time.beats : model.meta.beats,
    beatType: firstMeasure ? firstMeasure.time.beatType : model.meta.beatType,
    measureCount: model.meta.measureCount,
    tempos: plan.tempos.map((t) => ({ t: t.t, bpm: t.bpm * plan.speed })),
    clicks: plan.clicks,
    durationSeconds: plan.durationSeconds,
    durationBeats: plan.durationBeats,
    rests: plan.rests,
    firstPitch: notes.length ? notes[0].pitch : null,
    assumedInitialTempo: plan.assumedInitialTempo,
    measures: plan.measures.map((m) => ({
      measure: m.measure + 1,
      startBeat: m.startBeat,
      endBeat: m.endBeat,
      startSeconds: m.startSeconds,
      endSeconds: m.endSeconds,
      beats: m.time.beats,
      beatType: m.time.beatType,
    })),
    notes,
  };
}

module.exports = { buildImportedPlan, derivedDocOf };
