/**
 * 声部映射自动建议规则测试（纯逻辑，fixture 内联构造）。
 * 预期值按各结构的 MusicXML 手工列出，不由被测代码生成。
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { readFileSync } = require('node:fs');

const ROOT = path.join(__dirname, '..', '..');
const { loadScoreDoc } = require(path.join(ROOT, 'miniprogram', 'vendor', 'score.js'));
const { suggestBindings, roleOfPartName } = require(path.join(ROOT, 'miniprogram', 'utils', 'mapping-suggest.js'));

const SATB = readFileSync(path.join(ROOT, 'tests', 'choir', 'fixtures', 'satb.musicxml'), 'utf8');

function note(step, octave, voice, staff) {
  return `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>4</duration><voice>${voice}</voice>${staff ? `<staff>${staff}</staff>` : ''}<type>whole</type></note>`;
}
const BACKUP = '<backup><duration>4</duration></backup>';
const ATTRS = (staves) => `<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>${staves ? `<staves>${staves}</staves>` : ''}<clef><sign>G</sign><line>2</line></clef></attributes>`;

function twoPartFixture() {
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">
<part-list><score-part id="SA"><part-name>Women</part-name></score-part><score-part id="TB"><part-name>Men</part-name></score-part></part-list>
<part id="SA"><measure number="1">${ATTRS()}${note('C', 5, 1)}${BACKUP}${note('A', 4, 2)}</measure></part>
<part id="TB"><measure number="1">${ATTRS()}${note('E', 4, 1)}${BACKUP}${note('C', 3, 2)}</measure></part>
</score-partwise>`;
}

function closedScoreFixture(voices) {
  const [vS, vA, vT, vB] = voices;
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">
<part-list><score-part id="P1"><part-name>Choir</part-name></score-part></part-list>
<part id="P1"><measure number="1">${ATTRS(2)}${note('C', 5, vS, 1)}${BACKUP}${note('A', 4, vA, 1)}${BACKUP}${note('E', 4, vT, 2)}${BACKUP}${note('C', 3, vB, 2)}</measure></part>
</score-partwise>`;
}

test('4 个独立 part：part-name 关键词优先（satb 夹具）', () => {
  const doc = loadScoreDoc(SATB);
  const { suggestions, structure } = suggestBindings(doc);
  assert.equal(structure, 'ok');
  for (const s of suggestions) {
    assert.equal(s.lane.partId, s.role, `${s.role} 应绑定同名 part`);
  }
});

test('part-name 关键词识别', () => {
  assert.equal(roleOfPartName('Soprano'), 'S');
  assert.equal(roleOfPartName('Alto'), 'A');
  assert.equal(roleOfPartName('Tenor'), 'T');
  assert.equal(roleOfPartName('Bass'), 'B');
  assert.equal(roleOfPartName('女高音'), 'S');
  assert.equal(roleOfPartName('男低音'), 'B');
  assert.equal(roleOfPartName('Violin'), null);
});

test('2 part × 2 voice：part1 上下声部 → S/A，part2 → T/B', () => {
  const doc = loadScoreDoc(twoPartFixture());
  const { suggestions, structure } = suggestBindings(doc);
  assert.equal(structure, 'ok');
  const byRole = Object.fromEntries(suggestions.map((s) => [s.role, s.lane]));
  assert.equal(byRole.S.partId, 'SA');
  assert.equal(byRole.S.voice, 1);
  assert.equal(byRole.A.partId, 'SA');
  assert.equal(byRole.A.voice, 2);
  assert.equal(byRole.T.partId, 'TB');
  assert.equal(byRole.T.voice, 1);
  assert.equal(byRole.B.partId, 'TB');
  assert.equal(byRole.B.voice, 2);
});

test('1 part 2 staff 4 voice（非连续编号）：按出现顺序建议', () => {
  const doc = loadScoreDoc(closedScoreFixture([1, 2, 5, 7]));
  const { suggestions, structure } = suggestBindings(doc);
  assert.equal(structure, 'ok');
  const byRole = Object.fromEntries(suggestions.map((s) => [s.role, s.lane]));
  // staff1 先到：voice1 → S、voice2 → A；staff2：voice5 → T、voice7 → B
  assert.deepEqual([byRole.S.staff, byRole.S.voice], [1, 1]);
  assert.deepEqual([byRole.A.staff, byRole.A.voice], [1, 2]);
  assert.deepEqual([byRole.T.staff, byRole.T.voice], [2, 5]);
  assert.deepEqual([byRole.B.staff, byRole.B.voice], [2, 7]);
});

test('不支持的声部结构（3 part）：不猜，全部留空', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">
<part-list><score-part id="X"><part-name>x</part-name></score-part><score-part id="Y"><part-name>y</part-name></score-part><score-part id="Z"><part-name>z</part-name></score-part></part-list>
<part id="X"><measure number="1">${ATTRS()}${note('C', 5, 1)}</measure></part>
<part id="Y"><measure number="1">${ATTRS()}${note('E', 4, 1)}</measure></part>
<part id="Z"><measure number="1">${ATTRS()}${note('C', 3, 1)}</measure></part>
</score-partwise>`;
  const doc = loadScoreDoc(xml);
  const { suggestions, structure } = suggestBindings(doc);
  assert.equal(structure, 'unsupported');
  assert.ok(suggestions.every((s) => s.lane === null));
});

test('5 声部 SATB + 2 谱表钢琴 + 多声部分部（13 轨道）：排除钢琴并标出 polyphony 歧义', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">
<part-list>
  <score-part id="P1"><part-name>P1</part-name></score-part>
  <score-part id="P2"><part-name>P2</part-name></score-part>
  <score-part id="P3"><part-name>P3</part-name></score-part>
  <score-part id="P4"><part-name>P4</part-name></score-part>
  <score-part id="P5"><part-name>P5</part-name></score-part>
</part-list>
<part id="P1"><measure number="1">${ATTRS()}
  <note><pitch><step>E</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type><lyric number="1"><text>啦</text></lyric></note>
  <note><chord/><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration><voice>1</voice><type>whole</type></note>
  ${BACKUP}${note('A', 4, 2)}
</measure></part>
<part id="P2"><measure number="1">${ATTRS()}${note('A', 4, 1)}${BACKUP}${note('F', 4, 2)}</measure></part>
<part id="P3"><measure number="1">${ATTRS()}${note('E', 4, 1)}${BACKUP}${note('C', 4, 2)}</measure></part>
<part id="P4"><measure number="1">${ATTRS()}${note('C', 3, 1)}${BACKUP}${note('G', 2, 2)}</measure></part>
<part id="P5"><measure number="1">
  <attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>
  ${note('C', 4, 1, 1)}${BACKUP}${note('E', 4, 2, 1)}${BACKUP}${note('G', 4, 3, 1)}${BACKUP}${note('C', 3, 5, 2)}${BACKUP}${note('G', 2, 6, 2)}
</measure></part>
</score-partwise>`;

  const doc = loadScoreDoc(xml);
  const res = suggestBindings(doc);
  assert.equal(res.structure, 'ok');
  assert.equal(res.excludedLanes.length, 5, '钢琴 5 条轨道全部排除出人声建议');
  assert.ok(res.excludedLanes.every((l) => l.partId === 'P5'));
  assert.equal(res.divisiLanes.length, 4, '4 条 voice=2 副轨进入 divisiLanes');
  const byRole = Object.fromEntries(res.suggestions.map((s) => [s.role, s.lane]));
  assert.equal(byRole.S.partId, 'P1');
  assert.equal(byRole.A.partId, 'P2');
  assert.equal(byRole.T.partId, 'P3');
  assert.equal(byRole.B.partId, 'P4');
  assert.equal(res.hasAmbiguity, true, 'P1 存在同拍多音和弦，禁止静默通过');
  assert.equal(res.polyphony.length, 1);
  assert.equal(res.polyphony[0].role, 'S');
});
