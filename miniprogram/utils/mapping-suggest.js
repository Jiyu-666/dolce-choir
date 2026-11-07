/**
 * 声部映射自动建议：按 part/voice 结构为 S/A/T/B 建议来源 lane。
 * 纯逻辑、node 可测。输入为 ScoreDoc（vendor 解析产物）与 enumerateLanes 结果。
 *
 * 支持结构：
 *   4 个独立 part（每 part 一条 lane）→ part-name 关键词优先，否则按 part 顺序
 *   2 个 part 各 2 条 lane → part1 两条依次 S/A，part2 依次 T/B
 *   1 个 part 4 条 lane（2 谱表×2 声部 或 1 谱表×4 声部）→ 谱表/声部排序后依次 S/A/T/B
 * 其它结构 → 不猜，全部留空由用户手选（宁缺毋滥，不用「取最高音」代替判断）。
 *
 * 非连续 voice 编号按 lane 出现顺序排序，不按数字假设。
 * 同一 lane 不会建议给两个角色（避免隐式齐唱；齐唱须用户手选并显式允许）。
 */

const { ROLES } = require('../vendor/performance.js');

const ROLE_KEYWORDS = [
  { role: 'S', words: ['soprano', '女高', 'treble', 'descant'] },
  { role: 'A', words: ['alto', '女低', 'contralto'] },
  { role: 'T', words: ['tenor', '男高'] },
  { role: 'B', words: ['bass', '男低'] },
];

/** 单字母 part 名（S/A/T/B）也算关键词。 */
function roleOfPartName(name) {
  if (!name) return null;
  const lower = String(name).trim().toLowerCase();
  for (const { role, words } of ROLE_KEYWORDS) {
    if (words.some((w) => lower.includes(w))) return role;
  }
  if (/^[satb]$/.test(lower)) return lower.toUpperCase();
  return null;
}

/** lane 排序：先 staff 升序，再按 lane 在原谱出现的先后顺序（稳定序，非 voice 数字）。 */
function sortLanes(lanes) {
  return lanes.slice().sort((a, b) => (a.staff - b.staff) || (a._order - b._order));
}

/**
 * @param doc ScoreDoc
 * @returns { suggestions: {role, lane|null, reason}[], structure: string }
 */
function suggestBindings(doc) {
  const song = doc && doc.songs && doc.songs[0];
  const empty = ROLES.map((role) => ({ role, lane: null, reason: '无法识别的声部结构，请手动选择来源' }));
  if (!song) return { suggestions: empty, structure: 'unknown' };

  // 给 lane 附加出现顺序（parts → measures → elements 顺序即原谱顺序）
  const lanes = [];
  let order = 0;
  const seen = new Set();
  for (const p of song.parts) {
    for (const m of p.measures) {
      for (const e of m.elements) {
        if (e.kind !== 'chord') continue;
        const key = p.id + '|' + e.staff + '|' + e.voice;
        if (!seen.has(key)) {
          seen.add(key);
          lanes.push({ partId: p.id, staff: e.staff, voice: e.voice, _order: order++ });
        }
      }
    }
  }

  const parts = song.parts;
  const lanesOfPart = (pid) => sortLanes(lanes.filter((l) => l.partId === pid));
  const assign = (map) => {
    // map: {role: lane}；校验无重复 lane
    const used = new Set();
    const out = [];
    for (const role of ROLES) {
      const lane = map[role] || null;
      if (lane) {
        const key = lane.partId + '|' + lane.staff + '|' + lane.voice;
        if (used.has(key)) return { suggestions: empty, structure: 'conflict' };
        used.add(key);
      }
      out.push({ role, lane, reason: lane ? '按谱面声部结构建议' : '未找到可建议的来源，请手动选择' });
    }
    return { suggestions: out, structure: 'ok' };
  };

  // 结构一：4 个 part、每 part 恰好 1 条 lane
  if (parts.length === 4 && parts.every((p) => lanesOfPart(p.id).length === 1)) {
    const byKeyword = {};
    let keywordHits = 0;
    for (const p of parts) {
      const role = roleOfPartName(p.name) || roleOfPartName(p.id);
      if (role && !byKeyword[role]) { byKeyword[role] = lanesOfPart(p.id)[0]; keywordHits++; }
    }
    if (keywordHits >= 3) {
      // 关键词基本可判：剩下的角色领剩下的 lane
      const remainingLanes = parts.map((p) => lanesOfPart(p.id)[0]).filter((l) => !Object.values(byKeyword).includes(l));
      const map = { ...byKeyword };
      for (const role of ROLES) {
        if (!map[role] && remainingLanes.length) map[role] = remainingLanes.shift();
      }
      return assign(map);
    }
    const map = {};
    ROLES.forEach((role, i) => { map[role] = lanesOfPart(parts[i].id)[0]; });
    return assign(map);
  }

  // 结构二：2 个 part、每 part 恰好 2 条 lane
  if (parts.length === 2 && parts.every((p) => lanesOfPart(p.id).length === 2)) {
    const [l1, l2] = lanesOfPart(parts[0].id);
    const [l3, l4] = lanesOfPart(parts[1].id);
    return assign({ S: l1, A: l2, T: l3, B: l4 });
  }

  // 结构三：1 个 part、恰好 4 条 lane
  if (parts.length === 1 && lanes.length === 4) {
    const [l1, l2, l3, l4] = sortLanes(lanes);
    return assign({ S: l1, A: l2, T: l3, B: l4 });
  }

  return { suggestions: empty, structure: 'unsupported' };
}

module.exports = { suggestBindings, roleOfPartName };
