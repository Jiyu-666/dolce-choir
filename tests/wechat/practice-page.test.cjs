/**
 * 练唱页生命周期回归：宿主缺少 wx.getRecorderManager / wx.createWebAudioContext 时
 * 页面必须仍然渲染（branding 落地、简谱可见），并把能力缺失如实降级为提示，
 * 而不是在 onLoad 抛异常导致整页白屏。
 *
 * 该用例来自实际缺陷：预览环境无 getRecorderManager，onLoad 内联创建录音器抛错，
 * setData 未执行 → 页面空白。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const MINIPROGRAM = path.join(__dirname, '..', '..', 'miniprogram');
const PRACTICE_PAGE = path.join(MINIPROGRAM, 'pages', 'practice', 'practice.js');
const branding = require(path.join(MINIPROGRAM, 'config', 'branding.js'));

/** 构造一个最小宿主：只提供页面渲染必需的接口，故意不提供录音与音频接口。 */
function loadPracticePage(wxStub) {
  let captured = null;
  const calls = [];

  global.wx = new Proxy(wxStub, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return undefined;
    },
  });
  global.getApp = () => ({
    globalData: { branding, lastPractice: null },
  });
  global.Page = (config) => { captured = config; };

  delete require.cache[require.resolve(PRACTICE_PAGE)];
  require(PRACTICE_PAGE);

  // 模拟小程序页面实例：setData 合并到 data
  const page = Object.create(captured);
  page.data = JSON.parse(JSON.stringify(captured.data));
  page.setData = function setData(patch) {
    Object.assign(this.data, patch);
    calls.push(patch);
  };
  return { page, calls };
}

test('缺少录音接口时 onLoad 不抛异常，且页面数据完整', () => {
  const { page } = loadPracticePage({});
  assert.doesNotThrow(() => page.onLoad({ songId: 'demo', role: 'S' }));

  assert.ok(page.data.branding, 'branding 必须落地，否则整页 wx:if 渲染为空');
  assert.equal(page.data.songTitle.length > 0, true);
  assert.ok(page.data.scoreRows.length > 0, '简谱行必须生成');
  assert.equal(page.data.roleName, '女高音 S');
  assert.equal(page.data.micSupported, false);
  assert.ok(page.data.notice.length > 0, '能力缺失必须给出可见提示');
});

test('缺少录音接口时页面不创建录音器，也不阻塞看谱', () => {
  const { page } = loadPracticePage({});
  page.onLoad({ songId: 'demo', role: 'B' });
  assert.equal(page.recorder, null, '录音器必须懒创建');
  assert.equal(page.role, 'B');
  // 低音声部首音低于 C4，应带下点
  const first = page.data.scoreRows[0].notes[0];
  assert.equal(first.dotsBelow >= 1, true);
});

test('无录音接口时点击开始进入跟谱演示：走时间线但不采集、不评分', async () => {
  const redirects = [];
  const { page } = loadPracticePage({ redirectTo: ({ url }) => redirects.push(url) });
  page.onLoad({ songId: 'demo', role: 'S' });
  await page.handleStart();

  assert.equal(page.data.phase, 'leadin');
  assert.equal(page.data.demoMode, true);
  assert.equal(page.recorder, null, '演示模式不得尝试创建录音器');
  assert.equal(page.comparison, null, '演示模式不得生成评分对象');

  page.handleStop();
  assert.equal(redirects.length, 0, '演示结束不得跳转到总结页（无成绩可信）');
  assert.equal(page.data.phase, 'ready');
  assert.ok(page.data.notice.length > 0);
});

test('宿主提供录音接口时进入预备态并调度起音', async () => {
  const started = [];
  const stops = [];
  const redirects = [];
  const handlers = {};
  const manager = {
    onFrameRecorded(fn) { handlers.frame = fn; },
    onError(fn) { handlers.error = fn; },
    onInterruptionBegin(fn) { handlers.interrupt = fn; },
    onStop(fn) { handlers.stop = fn; },
    start(options) { started.push(options); },
    stop() { stops.push(1); },
  };
  const wxStub = {
    getRecorderManager: () => manager,
    authorize: ({ success }) => success && success(),
    setNavigationBarTitle: () => {},
    openSetting: () => {},
    redirectTo: ({ url }) => redirects.push(url),
  };
  const { page } = loadPracticePage(wxStub);
  page.onLoad({ songId: 'demo', role: 'S' });
  assert.equal(page.data.micSupported, true);

  await page.handleStart();
  assert.equal(page.data.phase, 'leadin');
  assert.equal(started.length, 1);
  // 请求参数必须是未压缩 PCM 单声道，且 frameSize 对应 1024 样本
  assert.equal(started[0].format, 'PCM');
  assert.equal(started[0].sampleRate, 16000);
  assert.equal(started[0].numberOfChannels, 1);
  assert.equal(started[0].frameSize, 2);

  // 结束练习：无分析数据时覆盖率 0，进入总结页且不产生音准结论
  page.handleStop();
  assert.equal(stops.length, 1);
  assert.equal(redirects.length, 1);
  assert.equal(redirects[0], '/pages/result/result');
});

test('关闭音准反馈后保持跟谱练唱，且不请求麦克风', async () => {
  const { page } = loadPracticePage({
    getRecorderManager: () => assert.fail('关闭反馈时不得创建录音器'),
    authorize: () => assert.fail('关闭反馈时不得请求录音权限'),
  });
  page.onLoad({ role: 'A' });
  page.toggleFeedback({ detail: { value: false } });
  await page.handleStart();
  assert.equal(page.data.phase, 'leadin');
  assert.equal(page.recorder, null);
  assert.equal(page.comparison, null);
  page.handleStop();
  page.toggleFeedback({ detail: { value: true } });
  assert.equal(page.data.demoMode, false);
});

test('导入曲走 vendor 计划：起音、预备拍、结束均不依赖内置 this.song', async () => {
  const fs = require('node:fs');
  const { songFromMusicXml, confirmMapping } = require(path.join(MINIPROGRAM, 'utils', 'songmodel.js'));
  const xml = fs.readFileSync(
    path.join(__dirname, '..', '..', 'tests', 'choir', 'fixtures', 'satb.musicxml'), 'utf8',
  );
  const model0 = songFromMusicXml(xml, {});
  const bindings = ['S', 'A', 'T', 'B'].map((role) => {
    const lane = model0.lanes.find((l) => l.partId === role)
      || model0.lanes[['S', 'A', 'T', 'B'].indexOf(role)];
    return Object.assign({}, lane, { role, name: role, confirmed: true });
  });
  const model = confirmMapping(model0, bindings);

  const redirects = [];
  const { page } = loadPracticePage({
    getStorageSync: (key) => (key === 'song:' + model.id ? { fileBacked: false, model } : null),
    setNavigationBarTitle: () => {},
    redirectTo: ({ url }) => redirects.push(url),
    openSetting: () => {},
  });

  assert.doesNotThrow(() => page.onLoad({ songId: model.id, role: 'S' }));
  assert.equal(page.model.xml, model.xml);
  assert.equal(page.songId, model.id);
  assert.equal(page.data.songTitle, model.title);
  assert.ok(page.data.scoreRows.length > 0, '导入曲必须生成简谱行');
  assert.equal(typeof page.firstPitch, 'number');

  // 注入可用的假音频引擎，直接捕获起音与预备拍，覆盖原先 this.song 崩溃点
  const tones = [];
  const clicks = [];
  page.engine = {
    available: true,
    now: () => 0,
    playTone: (midi) => tones.push(midi),
    playClick: () => clicks.push(1),
    close: () => {},
  };
  assert.doesNotThrow(() => page.handleCue());
  assert.deepEqual(tones, [page.firstPitch]);

  await page.handleStart(); // 无录音接口 → 演示态，仍走起音/预备拍调度
  assert.equal(page.data.phase, 'leadin');
  assert.equal(tones[1], page.firstPitch, '预备起音必须取导入曲首音');
  assert.equal(clicks.length, page.beatsPerMeasure, '预备拍数 = 每小节拍数');

  assert.doesNotThrow(() => page.handleStop());
  assert.equal(redirects.length, 0, '演示态不得产出成绩');
  assert.equal(page.data.phase, 'ready');
});

test('BPM 联动重建计划、两个开关独立、开始后设置冻结', async () => {
  const { page } = loadPracticePage({
    setNavigationBarTitle: () => {},
    redirectTo: () => {},
    openSetting: () => {},
  });
  page.onLoad({ songId: 'demo', role: 'S' });
  const baseDuration = page.plan.durationSeconds;
  const baseClicks = page.clicks.length;

  // 速度翻倍 → 秒线减半，谱面与节拍点仍存在
  page.handleBpmInput({ detail: { value: 180 } });
  assert.equal(page.data.bpm, 180);
  assert.ok(Math.abs(page.plan.durationSeconds - baseDuration / 2) < 1e-6);
  assert.ok(page.data.scoreRows.length > 0);
  assert.equal(page.clicks.length, baseClicks, '节拍点数由拍数决定，不随速度改变');
  // 示例曲首段 90 BPM ×2 = 180 BPM，第二拍应落在 1/3 秒
  assert.ok(Math.abs(page.clicks[1].seconds - 1 / 3) < 1e-6, '拍点秒线必须随速度缩放');

  page.toggleMetronome();
  assert.equal(page.data.metronomeOn, true);
  assert.equal(page.data.pianoOn, false, '节拍器与钢琴跟唱相互独立');
  page.togglePiano();
  assert.equal(page.data.pianoOn, false, '采样不可用时不得静默开启');
  assert.ok(page.data.notice.length > 0);

  await page.handleStart();
  assert.equal(page.data.settingsLocked, true);
  const lockedBpm = page.data.bpm;
  page.handleBpmInput({ detail: { value: 90 } });
  assert.equal(page.data.bpm, lockedBpm, '本次尝试期间计划必须冻结');

  page.handleStop();
  assert.equal(page.data.settingsLocked, false);
});

test('练唱页「四声部总谱」入口带上当前曲目与声部', () => {
  const urls = [];
  const { page } = loadPracticePage({ navigateTo: ({ url }) => urls.push(url) });
  page.onLoad({ songId: 'demo', role: 'T' });
  page.handleScore();
  assert.equal(urls.length, 1);
  assert.ok(urls[0].indexOf('/pages/scoreview/scoreview?songId=demo') === 0);
  assert.ok(urls[0].indexOf('role=T') > 0, '应高亮当前声部');
});

test('录音器 onError 回调降级为权限提示', () => {
  const handlers = {};
  const manager = {
    onFrameRecorded(fn) { handlers.frame = fn; },
    onError(fn) { handlers.error = fn; },
    onInterruptionBegin(fn) { handlers.interrupt = fn; },
    onStop(fn) { handlers.stop = fn; },
    start() {},
    stop() {},
  };
  const { page } = loadPracticePage({
    getRecorderManager: () => manager,
    authorize: ({ success }) => success && success(),
    setNavigationBarTitle: () => {},
    openSetting: () => {},
  });
  page.onLoad({ songId: 'demo', role: 'S' });
  page.ensureRecorder();
  handlers.error({ errMsg: 'operateRecorder:fail auth denied' });
  assert.equal(page.data.phase, 'denied');
  assert.ok(page.data.phaseText.length > 0);
});

test('导入曲谱首 tempo=60：界面 BPM、调度倍率与总谱用同一份校正计划（WX-01 缺陷 2）', () => {
  const fs = require('node:fs');
  const { songFromMusicXml, confirmMapping } = require(path.join(MINIPROGRAM, 'utils', 'songmodel.js'));
  const xml = fs.readFileSync(
    path.join(__dirname, '..', '..', 'tests', 'choir', 'fixtures', 'satb.musicxml'), 'utf8',
  ).replace('</attributes>', '</attributes><sound tempo="60"/>');
  const model0 = songFromMusicXml(xml, {});
  const bindings = ['S', 'A', 'T', 'B'].map((role) => {
    const lane = model0.lanes.find((l) => l.partId === role);
    return Object.assign({}, lane, { role, name: role, confirmed: true });
  });
  const confirmed = confirmMapping(model0, bindings);
  // 模拟旧版缺陷写入的错误 meta（90 且假定）已保存在库里
  const stale = Object.assign({}, confirmed, {
    meta: Object.assign({}, confirmed.meta, { bpmDefault: 90, bpmAssumed: true }),
  });
  const storage = new Map([['song:' + stale.id, { fileBacked: false, model: stale }]]);

  const { page } = loadPracticePage({
    getStorageSync: (key) => (storage.has(key) ? storage.get(key) : null),
    setStorageSync: (key, value) => storage.set(key, value),
    setNavigationBarTitle: () => {},
    redirectTo: () => {},
    openSetting: () => {},
  });
  page.onLoad({ songId: stale.id, role: 'S' });

  assert.equal(page.plan.bpmDefault, 60, '计划基准 BPM 为谱面 60');
  assert.equal(page.data.bpm, 60, '界面 BPM 控件必须来自同一份计划，而不是过期 meta');
  assert.equal(page.data.bpmAssumed, false, '谱面写了速度，界面不得再标假定');
  assert.ok(Math.abs(page.plan.durationSeconds - 4) < 1e-9, '调度时间线 4 拍 4 秒');

  // 调度倍率同源：把 BPM 设为 120（= 60×2）重建计划，时长应折半
  page.bpm = 120;
  page.rebuildPlan();
  assert.ok(Math.abs(page.plan.durationSeconds - 2) < 1e-9, '120 BPM 后 4 拍 2 秒');

  // 重开后过期的 meta 应回写为校正读数（选曲页副标题随之自愈）
  const healed = storage.get('song:' + stale.id).model;
  assert.equal(healed.meta.bpmDefault, 60, '过期 meta 应被校正并持久化');
  assert.equal(healed.meta.bpmAssumed, false);
});
