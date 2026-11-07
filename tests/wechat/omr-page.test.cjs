/**
 * 识谱页生命周期：能力缺失不得白屏、失败保留原图与环节、
 * 校对确认后必须产出可被现有解析器读取的四声部工程并跳映射页。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const MP = path.join(ROOT, 'miniprogram');
const OMR_PAGE = path.join(MP, 'pages', 'omr', 'omr.js');
const branding = require(path.join(MP, 'config', 'branding.js'));
const { loadScoreDoc } = require(path.join(MP, 'vendor', 'score.js'));

function loadOmrPage(wxStub) {
  let captured = null;
  global.wx = new Proxy(wxStub, {
    get(target, prop) { return prop in target ? target[prop] : undefined; },
  });
  global.getApp = () => ({ globalData: { branding } });
  global.Page = (config) => { captured = config; };
  delete require.cache[require.resolve(OMR_PAGE)];
  require(OMR_PAGE);
  const page = Object.create(captured);
  page.data = JSON.parse(JSON.stringify(captured.data));
  page.setData = function setData(patch) { Object.assign(this.data, patch); };
  return { page };
}

test('识谱页 onLoad 落地 branding，缺选择图片接口时给出可见错误而非白屏', () => {
  const { page } = loadOmrPage({});
  page.onLoad();
  assert.ok(page.data.branding, 'branding 必须落地');
  page.handleChoose();
  assert.ok(page.data.error.length > 0);
  assert.equal(page.data.busy, false);
});

test('校对确认：生成四声部 MusicXML、持久化并跳转映射页', () => {
  const stored = {};
  const redirects = [];
  const { page } = loadOmrPage({
    setStorageSync: (k, v) => { stored[k] = v; },
    getStorageSync: (k) => stored[k] || null,
    redirectTo: ({ url }) => redirects.push(url),
    navigateTo: () => {},
  });
  page.onLoad();
  page.setData({
    imagePath: '/tmp/score.png',
    cells: [
      { index: 0, digit: 1, confidence: 100, lowConfidence: false, dotsAbove: 0, dotsBelow: 0, beams: 0 },
      { index: 1, digit: 2, confidence: 73, lowConfidence: true, dotsAbove: 0, dotsBelow: 0, beams: 1 },
    ],
    canConfirm: true,
    role: 'A',
    title: '校对后的曲子',
  });
  page.handleConfirm();

  assert.equal(page.data.error, '', '确认流程不应报错');
  assert.equal(redirects.length, 1);
  const id = redirects[0].split('id=')[1];
  assert.ok(id && id.indexOf('imp-') === 0);
  const model = stored['song:' + id].model;
  assert.equal(model.source, 'omr');
  assert.equal(model.title, '校对后的曲子');
  assert.equal(model.mapping, null, '确认后仍需声部分配');
  const doc = loadScoreDoc(model.xml);
  assert.equal(doc.songs[0].parts.length, 4);
  assert.ok(Array.isArray(stored['songs:index']));
});

test('低置信度格人工改值后清除待校对标记，删除格会重排索引', () => {
  const { page } = loadOmrPage({});
  page.onLoad();
  page.setData({
    cells: [
      { index: 0, digit: 3, confidence: 73, lowConfidence: true, dotsAbove: 0, dotsBelow: 0, beams: 0 },
      { index: 1, digit: 5, confidence: 73, lowConfidence: true, dotsAbove: 0, dotsBelow: 0, beams: 0 },
    ],
    lowCount: 2,
  });
  page.handleCycleDigit({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.cells[0].digit, 4);
  assert.equal(page.data.cells[0].lowConfidence, false);
  assert.equal(page.data.lowCount, 1);
  page.handleDelete({ currentTarget: { dataset: { index: 0 } } });
  assert.equal(page.data.cells.length, 1);
  assert.equal(page.data.cells[0].index, 0);
});
