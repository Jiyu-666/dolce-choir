'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createWxHost } = require('./e2e/helpers/wx-runtime.cjs');
const scoreLayout = require('../../miniprogram/utils/scorelayout.js');

function openPractice(host, query = {}) {
  const page = host.loadPage('practice', { query });
  page.ready();
  return page;
}

const event = (dataset) => ({ currentTarget: { dataset } });
const parts = (page) => page.fullLayout.score.parts.map(({ pid }) => pid);

test('practice opens on the focused mixed score and locks layout controls during singing', (t) => {
  const host = createWxHost();
  t.after(() => host.cleanup());
  host.bootApp();
  const page = openPractice(host, { role: 'A' });
  t.after(() => page.unload());

  assert.equal(page.data.songTitle, '茉莉花');
  assert.equal(page.fullSource.songId, 'demo-jasmine-flower');
  assert.equal(page.data.scoreViewMode, 'mixed');
  assert.equal(page.data.solfegeMode, 'movable');
  assert.equal(page.data.mixedFallback, false);
  assert.equal(page.fullLayout.pageMode, 'scroll');
  assert.deepEqual(parts(page), ['choir-A']);
  assert.ok(page.fullLayout.noteHitTargets[0].some((hit) => hit.jpWPt > 0));
  assert.ok(host.canvasCalls.some(({ selector, m }) => selector === '#practice-score-canvas' && m === 'clearRect'));

  page.handleMixedSolfege(event({ mode: 'fixed' }));
  assert.equal(page.fullLayout.solfegeMode, 'fixed');
  page.handleMixedScope(event({ scope: 'all' }));
  assert.deepEqual(parts(page), ['choir-S', 'choir-A', 'choir-T', 'choir-B']);
  page.handleMixedPiano();
  assert.deepEqual(parts(page), ['choir-S', 'choir-A', 'choir-T', 'choir-B', 'Pno']);
  const layout = page.fullLayout;

  page.setData({ settingsLocked: true });
  page.handleMixedSolfege(event({ mode: 'movable' }));
  page.handleMixedScope(event({ scope: 'single' }));
  page.handleMixedPiano();
  page.handleScoreViewMode(event({ mode: 'jianpu' }));
  assert.equal(page.data.scoreViewMode, 'mixed');
  assert.equal(page.fullLayout, layout);

  page.setData({ settingsLocked: false });
  page.handleScoreViewMode(event({ mode: 'jianpu' }));
  assert.equal(page.data.scoreViewMode, 'jianpu');
  assert.equal(page.mixedCtx, null);
  assert.ok(page.data.scoreRows.length);
  page.handleScoreViewMode(event({ mode: 'mixed' }));
  assert.equal(page.data.scoreViewMode, 'mixed');
  assert.ok(page.mixedCtx);
  assert.equal(page.fullLayout.solfegeMode, 'fixed');
  page.handleMixedScope(event({ scope: 'single' }));
  assert.deepEqual(parts(page), ['choir-A', 'Pno']);
  page.handleMixedPiano();
  assert.deepEqual(parts(page), ['choir-A']);
});

test('scoreview passes solfege, scope and piano visibility into practice', (t) => {
  const host = createWxHost();
  t.after(() => host.cleanup());
  host.bootApp();
  const score = host.loadPage('scoreview', { query: { songId: 'demo-jasmine-flower', role: 'T' } });
  t.after(() => score.unload());
  score.handleDisplayScopeToggle();
  score.handleSolfegeChange(event({ mode: 'fixed' }));
  score.handlePractice();
  const query = Object.fromEntries(host.queryOf());
  assert.equal(query.solfegeMode, 'fixed');
  assert.equal(query.displayScope, 'single');
  assert.equal(query.includePiano, '1');

  const practice = openPractice(host, query);
  t.after(() => practice.unload());
  assert.equal(practice.data.scoreViewMode, 'mixed');
  assert.equal(practice.data.solfegeMode, 'fixed');
  assert.equal(practice.data.displayScope, 'single');
  assert.equal(practice.data.includePiano, true);
  assert.deepEqual(parts(practice), ['choir-T', 'Pno']);

  score.handlePianoToggle();
  score.handlePractice();
  assert.equal(host.queryOf().get('includePiano'), '0');
});

test('practice follows playback and loop jumps, drawing once per measure or scroll position', async (t) => {
  const host = createWxHost({ hasRecorder: false });
  t.after(() => host.cleanup());
  host.bootApp();
  const page = openPractice(host);
  t.after(() => page.unload());
  const draws = () => host.canvasCalls.filter(({ selector, m }) => selector === '#practice-score-canvas' && m === 'clearRect').length;
  const fills = [];
  const fillRect = page.mixedCtx.fillRect;
  page.mixedCtx.fillRect = function (...args) {
    fills.push({ color: this.fillStyle, args });
    return fillRect.apply(this, args);
  };
  const last = page.plan.measures.length - 1;
  const target = page.fullLayout.measureHitTargets[0].find((m) => m.measureIndex === last);
  const scale = page.mixedViewportWidth / page.fullLayout.pages[0].widthPt;
  const expectedTop = Math.min(page.data.mixedContentHeight - page.data.mixedViewportHeight, Math.round(target.yPt * scale - 24));

  const initial = draws();
  page.setStartMeasure(last);
  assert.equal(draws(), initial + 1);
  assert.ok(expectedTop > 0);
  assert.equal(page.data.mixedScrollTopPx, expectedTop);
  page.handleMixedScroll({ detail: { scrollTop: expectedTop } });
  assert.equal(page.mixedScrollTop, expectedTop);
  assert.equal(draws(), initial + 2);
  assert.ok(fills.some(({ color, args }) => color === 'rgba(192, 57, 43, 0.10)'
    && args[0] === target.xPt * scale && args[1] === target.yPt * scale));
  page.handleMixedScroll({ detail: { scrollTop: expectedTop } });
  page.setStartMeasure(last);
  assert.equal(draws(), initial + 2);

  page.updateLoop(2, last, true);
  assert.equal(draws(), initial + 3);
  assert.ok(fills.some(({ color, args }) => color === 'rgba(217, 119, 6, 0.08)'
    && args[0] === target.xPt * scale && args[1] === target.yPt * scale));
  await page.handleStart();
  assert.equal(page.data.activeMeasureIndex, 2);
  const at = page.planStartClock;
  host.audio.currentTime = at + page.plan.measures[last].startSeconds + 0.05;
  page.tick();
  assert.equal(page.data.activeMeasureIndex, last);
  const onLast = draws();
  host.audio.currentTime += 0.05;
  page.tick();
  assert.equal(draws(), onLast);
  host.audio.currentTime = at + page.plan.measures[last].endSeconds + 0.05;
  page.tick();
  assert.equal(page.data.activeMeasureIndex, 2);
  assert.equal(page.data.loopCount, 1);
  assert.equal(draws(), onLast + 1);
});

test('preview uses the shared practice cursor and releases its timer on stop', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const host = createWxHost();
  t.after(() => host.cleanup());
  host.bootApp();
  const page = openPractice(host);
  t.after(() => page.unload());
  await page.handlePreview();
  assert.equal(page.data.previewing, true);
  host.audio.currentTime = 0.1 + page.plan.measures[5].startSeconds + 0.1;
  t.mock.timers.tick(100);
  assert.equal(page.data.activeMeasureIndex, 5);
  page.stopPreview();
  assert.equal(page.previewFollowTimer, null);
});

test('practice falls back to Jianpu on missing canvas or a failed layout', (t) => {
  const host = createWxHost({ hasCanvas2d: false });
  t.after(() => host.cleanup());
  host.bootApp();
  const page = openPractice(host);
  t.after(() => page.unload());
  assert.equal(page.data.mixedFallback, true);
  assert.equal(page.mixedCtx, null);
  assert.ok(page.data.scoreRows.length);

  t.mock.method(scoreLayout, 'layoutFullScore', () => { throw new Error('layout failed'); });
  const failed = openPractice(host);
  t.after(() => failed.unload());
  assert.equal(failed.data.mixedFallback, true);
  assert.equal(failed.fullLayout, null);
  assert.deepEqual(failed.data.scoreRows, page.data.scoreRows);
});

test('practice redraws after the score subpackage becomes ready', async (t) => {
  const host = createWxHost();
  t.after(() => host.cleanup());
  host.bootApp();
  const getCore = scoreLayout.getScoreCoreSync;
  let ready = false;
  let finish;
  t.mock.method(scoreLayout, 'getScoreCoreSync', () => ready ? getCore() : null);
  t.mock.method(scoreLayout, 'loadScoreCore', () => new Promise((resolve) => { finish = resolve; }));

  const page = openPractice(host);
  t.after(() => page.unload());
  assert.equal(page.data.mixedFallback, true);
  const pending = page._mixedCoreLoad;
  ready = true;
  finish();
  await pending;
  assert.equal(page.data.mixedFallback, false);
  assert.ok(page.fullLayout);
  assert.ok(page.mixedCtx);
});

test('a mixed score tap chooses the printed bar and identifies a pitched note', async (t) => {
  const host = createWxHost();
  t.after(() => host.cleanup());
  host.bootApp();
  const page = openPractice(host);
  t.after(() => page.unload());
  const width = page.mixedViewportWidth;
  const height = page.data.mixedViewportHeight;
  const rect = { left: 16, top: 140, width: width - 20, height };
  host.stub.createSelectorQuery = () => {
    const query = {
      in: () => query,
      select(id) { assert.equal(id, '#practice-score-canvas'); return query; },
      fields(args) { assert.deepEqual(args, { rect: true, size: true }); return query; },
      exec(cb) { cb([rect]); },
    };
    return query;
  };
  const scale = width / page.fullLayout.pages[0].widthPt;
  const tap = (xPt, yPt) => page.handleMixedScoreTap({ changedTouches: [{
    clientX: rect.left + xPt * scale * rect.width / width,
    clientY: rect.top + yPt * scale - page.mixedScrollTop,
  }] });
  const rest = page.fullLayout.measureHitTargets[0].find((m) => m.measureIndex === 1);
  await tap(rest.xPt + rest.wPt / 2, rest.yPt + Math.min(4, rest.hPt / 2));
  assert.equal(page.data.startMeasureIndex, 1);
  assert.equal(page.data.tappedNoteHint, '');

  const note = page.fullLayout.noteHitTargets[0].find((hit) => hit.measureIndex === 2 && hit.midi === 69);
  assert.ok(note?.jpWPt);
  page.handleMixedScroll({ detail: { scrollTop: Math.max(0, note.jpYPt * scale - 80) } });
  const tones = host.audio.tones.length;
  const tapNote = () => tap(note.jpXPt + note.jpWPt / 2, note.jpYPt + note.jpHPt / 2);
  await tapNote();
  assert.equal(page.data.startMeasureIndex, 2);
  assert.equal(page.data.tappedNoteHint, 'A4 · 首调 3 (Mi) / 固定调 6 (La)');
  assert.ok(host.audio.tones.length > tones);
  page.clearTappedNoteHint();
  assert.equal(page.data.tappedNoteHint, '');
  const after = host.audio.tones.length;
  page.setData({ audioAvailable: false });
  await tapNote();
  assert.ok(page.data.tappedNoteHint);
  assert.equal(host.audio.tones.length, after);
});
