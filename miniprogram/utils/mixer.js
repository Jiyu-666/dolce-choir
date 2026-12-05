/** Mix and slice existing PerformancePlans on their shared clock. */
const { RELEASE, ACCOMPANIMENT_GAIN } = require('./piano-schedule.js');

const MIX_MODES = Object.freeze(['solo', 'lead', 'full', 'piano']);
const MIX_GAINS = Object.freeze({
  solo: Object.freeze({ lead: 1, voice: 0, piano: 0 }),
  lead: Object.freeze({ lead: 1, voice: 0.28, piano: 0.32 }),
  full: Object.freeze({ lead: 0.62, voice: 0.62, piano: 0.42 }),
  piano: Object.freeze({ lead: 0, voice: 0, piano: 0.85 }),
});
const CHANNEL_ORDER = { lead: 0, voice: 1, piano: 2 };
const EPSILON = 1e-6;

function normalizeMixMode(mode, hasPiano, fallback = 'lead') {
  const available = (value) => MIX_MODES.includes(value) && (value !== 'piano' || hasPiano);
  if (available(mode)) return mode;
  return available(fallback) ? fallback : 'lead';
}

function clampIndex(value, count) {
  return Math.max(0, Math.min(count - 1, Number.isNaN(Number(value)) ? 0 : Math.trunc(Number(value))));
}

function normalizeLoopRange(measureCount, startIndex, endIndex, enabled) {
  const start = clampIndex(startIndex, measureCount);
  const end = clampIndex(endIndex ?? start, measureCount);
  return {
    enabled: Boolean(enabled && measureCount > 0),
    startIndex: Math.min(start, end),
    endIndex: Math.max(start, end),
    startMeasure: measureCount > 0 ? Math.min(start, end) + 1 : null,
    endMeasure: measureCount > 0 ? Math.max(start, end) + 1 : null,
  };
}

function resolvePlaybackWindow(measures, options = {}) {
  const loop = normalizeLoopRange(measures.length, options.loop?.startIndex, options.loop?.endIndex, options.loop?.enabled);
  const startIndex = loop.enabled ? loop.startIndex : clampIndex(options.startMeasureIndex, measures.length);
  const endIndex = loop.enabled ? loop.endIndex : measures.length - 1;
  const start = measures[startIndex];
  const end = measures[endIndex];
  const duration = options.durationSeconds ?? options.totalDurationSeconds;
  const windowStartSeconds = start?.startSeconds ?? 0;
  const windowEndSeconds = loop.enabled ? end.endSeconds
    : Math.max(end?.endSeconds ?? 0, Number.isFinite(duration) ? duration : 0);
  return {
    startIndex, endIndex,
    startMeasure: start?.measure ?? null, endMeasure: end?.measure ?? null,
    windowStartSeconds, windowEndSeconds,
    windowDurationSeconds: Math.max(0, windowEndSeconds - windowStartSeconds),
    looping: loop.enabled,
  };
}

function buildMixSchedule({
  rolePlans, accompanimentPlan, activeRole, mixMode, soloAccompaniment = false, measures = [], startMeasureIndex, loop, totalDurationSeconds,
}) {
  const accompaniment = accompanimentPlan?.notes || [];
  const hasPiano = accompaniment.length > 0;
  // Keep an explicit piano-only request visible when there is no piano to play.
  const mode = mixMode === 'piano' ? mixMode : normalizeMixMode(mixMode, hasPiano);
  const gains = MIX_GAINS[mode];
  const window = resolvePlaybackWindow(measures, { startMeasureIndex, loop, durationSeconds: totalDurationSeconds });
  const { windowStartSeconds, windowEndSeconds, looping } = window;
  const events = [];
  function addNotes(notes, channel, role) {
    const gain = channel === 'piano' && mode === 'solo' && soloAccompaniment
      ? ACCOMPANIMENT_GAIN : gains[channel];
    if (!(gain > 0) || window.windowDurationSeconds <= 0) return;
    for (const note of notes) {
      if (!note || note.rest || !Number.isFinite(note.pitch) ||
          !(note.endSeconds > windowStartSeconds + EPSILON) ||
          !(note.startSeconds < windowEndSeconds - EPSILON)) continue;
      events.push({
        note, gain, channel, role,
        fromSeconds: Math.max(windowStartSeconds, note.startSeconds),
        maxEndSeconds: looping ? windowEndSeconds : note.endSeconds + RELEASE,
      });
    }
  }
  const plans = Array.isArray(rolePlans) ? rolePlans.map((plan) => [plan.role, plan]) : Object.entries(rolePlans || {});
  for (const [role, plan] of plans) {
    addNotes(plan?.notes || [], role === activeRole ? 'lead' : 'voice', role);
  }
  addNotes(accompaniment, 'piano', null);
  events.sort((a, b) => a.fromSeconds - b.fromSeconds ||
    CHANNEL_ORDER[a.channel] - CHANNEL_ORDER[b.channel] || a.note.pitch - b.note.pitch);
  return { mixMode: mode, activeRole, window, events, hasPlayableNotes: events.length > 0, hasPiano, pianoUnavailable: mode === 'piano' && !hasPiano };
}

function findMeasureIndexAtSeconds(measures, seconds) {
  let first = 0;
  let last = measures.length - 1;
  if (last < 0) return -1;
  while (first < last) {
    const middle = Math.floor((first + last + 1) / 2);
    if (measures[middle].startSeconds <= seconds + 1e-9) first = middle;
    else last = middle - 1;
  }
  return first;
}

module.exports = { MIX_MODES, MIX_GAINS, normalizeMixMode, normalizeLoopRange, resolvePlaybackWindow, buildMixSchedule, findMeasureIndexAtSeconds };
