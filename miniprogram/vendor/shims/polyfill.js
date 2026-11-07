/**
 * 小程序运行时 polyfill：vendor bundles 依赖的 Web 全局。
 * 必须在 require 任何 vendor/*.js 之前执行（app.js 首行 require）。
 *
 * - structuredClone：基础库 JSCore 旧版本没有；ScoreDoc/映射均为纯 JSON 数据，
 *   用 JSON 深拷贝兜底（与网页端语义一致：只处理纯数据，不含函数/循环引用）。
 * - TextEncoder/TextDecoder：score/midi.ts 等使用；UTF-8 纯 JS 实现。
 * - performance.now：部分模块计时用；Date.now 兜底（毫秒，单调性同页面生命周期）。
 */

const g = (typeof globalThis !== 'undefined') ? globalThis : this;

if (typeof g.structuredClone !== 'function') {
  g.structuredClone = function structuredClone(value) {
    if (value === undefined || value === null) return value;
    return JSON.parse(JSON.stringify(value));
  };
}

if (typeof g.TextEncoder !== 'function') {
  g.TextEncoder = class TextEncoder {
    encode(str) {
      const s = String(str);
      const out = [];
      for (let i = 0; i < s.length; i++) {
        let cp = s.codePointAt(i);
        if (cp > 0xffff) i++; // 代理对：跳过低位
        if (cp < 0x80) out.push(cp);
        else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
        else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
        else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      }
      return Uint8Array.from(out);
    }
  };
}

if (typeof g.TextDecoder !== 'function') {
  g.TextDecoder = class TextDecoder {
    decode(bytes) {
      const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      let out = '';
      for (let i = 0; i < u8.length; i++) {
        const b = u8[i];
        let cp;
        if (b < 0x80) cp = b;
        else if (b < 0xe0) { cp = ((b & 0x1f) << 6) | (u8[++i] & 0x3f); }
        else if (b < 0xf0) { cp = ((b & 0x0f) << 12) | ((u8[++i] & 0x3f) << 6) | (u8[++i] & 0x3f); }
        else { cp = ((b & 0x07) << 18) | ((u8[++i] & 0x3f) << 12) | ((u8[++i] & 0x3f) << 6) | (u8[++i] & 0x3f); }
        out += cp <= 0xffff ? String.fromCharCode(cp) : String.fromCodePoint(cp);
      }
      return out;
    }
  };
}

if (typeof g.performance !== 'object' || typeof g.performance.now !== 'function') {
  g.performance = { now: () => Date.now() };
}

module.exports = {};
