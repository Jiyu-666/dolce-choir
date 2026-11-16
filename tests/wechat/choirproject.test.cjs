/**
 * .dolcechoir 合唱工程导入的纯逻辑测试。
 * 造包用 vendor 自己的 packChoirProject（与网页端保存同一实现，天然对版），
 * 解包校验全部走 unpackChoirProject；polyfill 的 SHA-256 兜底在此验证
 * （小程序运行时无 Web Crypto，sourceRevision 依赖注入的 digest）。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { readFileSync } = require('node:fs');

const ROOT = path.join(__dirname, '..', '..');
const MP = path.join(ROOT, 'miniprogram');
const FIXTURE = readFileSync(path.join(ROOT, 'tests', 'choir', 'fixtures', 'satb.musicxml'), 'utf8');

const { sha256Text } = require(path.join(MP, 'utils', 'sha256.js'));
const { loadScoreDoc } = require(path.join(MP, 'vendor', 'score.js'));
const {
  packChoirProject,
  unpackChoirProject,
  enumerateLanes,
} = require(path.join(MP, 'vendor', 'performance.js'));

const LAYOUT = { staffMm: 7, jianpuPt: 12, layerGapMm: 2, groupGapMm: 4 };

/** 按网页端口径构造一份工程：satb 谱 + 恒等映射（confirmed 可控）。 */
function buildProject(confirmed = true) {
  const doc = loadScoreDoc(FIXTURE);
  const lanes = enumerateLanes(doc);
  const bindings = ['S', 'A', 'T', 'B'].map((role, i) => ({
    ...lanes[i], role, name: role, confirmed,
  }));
  return {
    version: 1,
    sourceXml: FIXTURE,
    mapping: { version: 1, revision: sha256Text(FIXTURE), bindings },
    layout: LAYOUT,
  };
}

test('packChoirProject → unpackChoirProject 往返还原（与网页端同一实现）', async () => {
  const bytes = packChoirProject(buildProject(true));
  assert.ok(bytes instanceof Uint8Array && bytes.length > 100, '产物应为 zip 字节');
  const project = await unpackChoirProject(bytes);
  assert.equal(project.sourceXml, FIXTURE);
  assert.equal(project.mapping.revision, sha256Text(FIXTURE));
  assert.deepEqual(project.mapping.bindings.map((b) => b.role + '→' + b.partId),
    ['S→S', 'A→A', 'T→T', 'B→B']);
  assert.deepEqual(project.layout, LAYOUT);
});

test('未确认工程可解包（网页端允许保存未确认状态），由导入页分流去映射页', async () => {
  const bytes = packChoirProject(buildProject(false));
  const project = await unpackChoirProject(bytes);
  assert.equal(project.mapping.bindings.every((b) => b.confirmed), false);
});

test('非 zip 字节被拒绝', async () => {
  await assert.rejects(() => unpackChoirProject(new Uint8Array([1, 2, 3, 4])));
});

test('映射 revision 与谱面不符（过期工程）被拒绝', async () => {
  const stale = buildProject(true);
  stale.mapping = { ...stale.mapping, revision: 'f'.repeat(64) };
  await assert.rejects(() => unpackChoirProject(packChoirProject(stale)), /Stale/);
});

test('polyfill：无 Web Crypto 环境注入 SHA-256 digest，结果与原生/纯 JS 一致', async () => {
  const saved = globalThis.crypto;
  try {
    delete globalThis.crypto;
    const shimPath = path.join(MP, 'vendor', 'shims', 'polyfill.js');
    delete require.cache[require.resolve(shimPath)];
    require(shimPath);
    assert.equal(typeof globalThis.crypto.subtle.digest, 'function',
      '小程序运行时（无 crypto）必须由 polyfill 注入 digest');

    const data = new TextEncoder().encode('石榴籽练唱器 dolce-choir');
    const hexOf = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const injected = hexOf(await globalThis.crypto.subtle.digest('SHA-256', data));
    assert.equal(injected, sha256Text('石榴籽练唱器 dolce-choir'), '与纯 JS sha256Text 一致');
    if (saved) {
      const native = hexOf(await saved.subtle.digest('SHA-256', data));
      assert.equal(injected, native, '与 Node 原生 WebCrypto 一致');
    }
    await assert.rejects(() => globalThis.crypto.subtle.digest('SHA-1', data),
      /SHA-256/, '非 SHA-256 不做假实现，如实拒绝');
  } finally {
    if (saved !== undefined) globalThis.crypto = saved;
  }
});
