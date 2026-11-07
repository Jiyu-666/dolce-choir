/**
 * 节拍器调度内核（纯逻辑、node 可测）。
 *
 * 语义与网页端 src/choir/transport.ts 一致，不另写简化算法：
 * - 音频时钟是唯一权威时间；定时器只负责「喂」调度，动画只呈现结果
 * - 40ms 轮询、200ms 前瞻，节拍按时基 base 换算成音频绝对时刻
 * - 预备拍：普通拍号每拍一次；复拍子（6/8、9/8、12/8）按三大拍计数
 * - 咔哒声强拍 1320Hz / 弱拍 880Hz（频率常量在 audio.js 中）
 *
 * plan 需提供：tempos[{t,bpm}]、durationBeats、durationSeconds、
 *              beatsPerMeasure、beatType、measures[]（可选）。
 */
const { beatsToSeconds } = require('./plan.js');

const FEED_INTERVAL_MS = 40;
const LOOKAHEAD_SECONDS = 0.2;
const BPM_MIN = 40;
const BPM_MAX = 208;

/** 拍号是否复拍子：8 分音符为单位、拍数 >3 且能被 3 整除。 */
function isCompound(beats, beatType) {
  return beatType === 8 && beats > 3 && beats % 3 === 0;
}

/**
 * 预备拍信息（移植 transport.ts::countIn）。
 * 返回 { count, step }：count 为预备拍数，step 为每拍秒数。
 * 注意 plan.tempos 已含速度倍率（有效 BPM），故此处不再除 speed。
 */
function countInInfo(plan, fromSeconds) {
  const measures = plan.measures || [];
  const measure = measures.find((m) => m.startSeconds <= fromSeconds && m.endSeconds > fromSeconds)
    || measures[0];
  const beats = measure ? (measure.beats || plan.beatsPerMeasure) : plan.beatsPerMeasure;
  const beatType = (measure && measure.beatType) || plan.beatType || 4;
  const compound = isCompound(beats, beatType);
  const count = compound ? beats / 3 : beats;
  let bpm = plan.tempos[0].bpm;
  const startBeat = measure ? measure.startBeat : 0;
  for (const t of plan.tempos) if (t.t <= startBeat) bpm = t.bpm;
  // 复拍子按附点四分（3 个八分）为一拍；普通拍按四分音符时值折算
  const step = (compound ? 1.5 : 4 / beatType) * 60 / bpm;
  return { count, step, bpm, beats, beatType, compound };
}

/** 生成整曲的节拍点。{ seconds, down, beat, measure }。 */
function buildClicks(plan) {
  // vendor compilePerformance 已产出权威 clicks（含反复遍次、复拍子强弱），优先复用
  if (Array.isArray(plan.clicks) && plan.clicks.length) {
    const per = plan.beatsPerMeasure || 4;
    return plan.clicks.map((c, i) => ({
      seconds: c.seconds,
      down: !!c.down,
      beat: i % per,
      measure: Math.floor(i / per) + 1,
    }));
  }
  const durationBeats = plan.durationBeats !== undefined
    ? plan.durationBeats
    : Math.ceil(plan.durationSeconds / (60 / plan.tempos[0].bpm));
  const per = plan.beatsPerMeasure || 4;
  const out = [];
  for (let beat = 0; beat < durationBeats; beat += 1) {
    const seconds = beatsToSeconds(beat, plan.tempos);
    if (seconds >= plan.durationSeconds + 1e-6) break;
    out.push({
      seconds,
      down: beat % per === 0,
      beat: beat % per,
      measure: Math.floor(beat / per) + 1,
    });
  }
  return out;
}

/** 把基准 BPM 换成速度倍率，并夹到 compilePerformance 允许的 [0.25, 3]。 */
function speedForBpm(bpmDefault, bpm) {
  if (!(bpmDefault > 0)) return 1;
  const speed = bpm / bpmDefault;
  return Math.max(0.25, Math.min(3, speed));
}

function clampBpm(bpm) {
  const n = Number(bpm);
  if (!Number.isFinite(n)) return 90;
  return Math.max(BPM_MIN, Math.min(BPM_MAX, Math.round(n)));
}

/**
 * 前瞻调度器：把「计划秒」换算成音频绝对时刻并按时喂给 emit。
 * emit(atSeconds, click) 由 wx 音频层提供；now() 必须返回音频时钟秒。
 */
class ClickFeed {
  constructor(clicks, options) {
    this.clicks = clicks;
    this.base = (options && options.base) || 0;
    this.now = (options && options.now) || (() => 0);
    this.emit = (options && options.emit) || (() => {});
    this.lookahead = (options && options.lookahead) || LOOKAHEAD_SECONDS;
    this.index = 0;
  }

  /** 从计划时间 fromSeconds 继续（暂停恢复时回到该处，不重放已过的拍）。 */
  reset(fromSeconds) {
    this.index = this.clicks.findIndex((c) => c.seconds >= fromSeconds - 1e-6);
    if (this.index < 0) this.index = this.clicks.length;
  }

  /** 每次定时器调用：调度所有落在 [now, now+lookahead) 的拍点。 */
  feed() {
    const horizon = this.now() + this.lookahead;
    let scheduled = 0;
    while (this.index < this.clicks.length) {
      const click = this.clicks[this.index];
      const at = this.base + click.seconds;
      if (at >= horizon) break;
      this.emit(at, click);
      this.index += 1;
      scheduled += 1;
    }
    return scheduled;
  }

  get done() { return this.index >= this.clicks.length; }
}

module.exports = {
  FEED_INTERVAL_MS,
  LOOKAHEAD_SECONDS,
  BPM_MIN,
  BPM_MAX,
  isCompound,
  countInInfo,
  buildClicks,
  speedForBpm,
  clampBpm,
  ClickFeed,
};
