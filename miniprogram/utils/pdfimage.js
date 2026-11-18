/**
 * 扫描版 PDF 页图提取（纯逻辑、node 可测、零 wx 依赖）。
 *
 * 目标与边界（不做过度承诺）：
 * - 支持：每页内嵌一张位图的扫描/拍照版 PDF——DCTDecode（JPEG）原样取出；
 *   FlateDecode 的 8 位灰度 / 8 位 RGB / 1 位灰度重编码为 PNG（stored zlib，无需压缩器）。
 * - 不支持并如实报错：加密 PDF、矢量谱面 PDF（无图片对象）、CCITT/JPX/JBIG2 压缩、
 *   Indexed/CMYK 色彩空间、Predictor、16 位深。这些一律进 skipped / 抛错，不造数据。
 * - 解析方式：按字节扫描对象与 stream，不依赖 xref 表（截断/线性化 PDF 也能提取）；
 *   图片按文件内出现顺序编号，绝大多数扫描 PDF 与页码一致，但不保证等于真实页序。
 * - SMask / Mask 引用的图片对象是透明通道，不算页图，自动排除。
 *
 * 为什么不用完整 PDF 渲染器：pdf.js 依赖 DOM/worker/canvas，压缩后仍超 1MB，
 * 且需要把识谱页整体迁分包；而「提取内嵌位图」只服务识谱链路，够用且可全量单测。
 */
const { unzlibSync } = require('../vendor/inflate.js');

/* ---------------- 字节与 latin1 工具 ---------------- */

function toLatin1(bytes) {
  let out = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return out;
}

function pdfError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/* ---------------- 对象与字典解析 ---------------- */

/** 收集全部 "N G obj" 出现位置（含流内伪匹配，由后续解析自然过滤）。 */
function findObjects(text) {
  const re = /(?:^|[\r\n\t ])(\d+)[\x20\t]+(\d+)[\x20\t]+obj\b/g;
  const out = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    out.push({ num: Number(m[1]), bodyStart: m.index + m[0].length });
  }
  return out;
}

/** 在 [from, to) 内找 stream 关键字（跳过 endstream），返回 { dataStart, dictEnd } 或 null。 */
function findStream(text, from, to) {
  const re = /stream\b/g;
  re.lastIndex = from;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index >= to) break;
    if (m.index >= 3 && text.slice(m.index - 3, m.index) === 'end') continue;
    let s = m.index + 6; // 'stream'.length
    if (text[s] === '\r') s += 1;
    if (text[s] === '\n') s += 1;
    return { dataStart: s, dictEnd: m.index };
  }
  return null;
}

function dictNum(dict, key) {
  const m = dict.match(new RegExp('/' + key + '\\s+(-?\\d+)'));
  return m ? Number(m[1]) : null;
}

/** 取指定编号对象的正文（obj 之后到 endobj 之前），找不到返回 null。 */
function objectBody(text, objNum) {
  const re = new RegExp('(?:^|[\\r\\n\\t ])' + objNum + '[\\x20\\t]+\\d+[\\x20\\t]+obj\\b');
  const m = re.exec(text);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = text.indexOf('endobj', start);
  return text.slice(start, end < 0 ? text.length : end);
}

/** 解析 /Length：直接数值或间接引用（"N 0 R"），失败返回 -1。 */
function resolveLength(text, dict) {
  const m = dict.match(/\/Length\s+(\d+)(?:\s+\d+\s+R)?/);
  if (!m) return -1;
  if (!/\/Length\s+\d+\s+\d+\s+R/.test(dict)) return Number(m[1]);
  const body = objectBody(text, Number(m[1]));
  if (!body) return -1;
  const n = body.match(/-?\d+/);
  return n ? Number(n[0]) : -1;
}

/** 色彩空间 → 分量数（1 灰 / 3 RGB / 4 CMYK / 0 未知或索引色）。 */
function colorComponents(text, dict) {
  if (/\/ColorSpace\s*\/DeviceGray\b/.test(dict)) return 1;
  if (/\/ColorSpace\s*\/DeviceRGB\b/.test(dict)) return 3;
  if (/\/ColorSpace\s*\/DeviceCMYK\b/.test(dict)) return 4;
  if (/\/ColorSpace\s*\/CalGray\b/.test(dict)) return 1;
  if (/\/ColorSpace\s*\/CalRGB\b/.test(dict)) return 3;
  const icc = dict.match(/\/ColorSpace\s*\[\s*\/ICCBased\s+(\d+)\s+\d+\s+R\s*\]/);
  if (icc) {
    const body = objectBody(text, Number(icc[1]));
    const n = body ? dictNum(body, 'N') : null;
    if (n === 1) return 1;
    if (n === 3) return 3;
    if (n === 4) return 4;
  }
  return 0;
}

/** DecodeParms（内联或间接）里是否带 Predictor ≥ 2（PNG 预测器，图片流罕见）。 */
function hasPredictor(text, dict) {
  let parms = dict;
  const ref = dict.match(/\/DecodeParms\s+(\d+)\s+\d+\s+R/);
  if (ref) parms = objectBody(text, Number(ref[1])) || '';
  const m = parms.match(/\/Predictor\s+(\d+)/);
  return !!(m && Number(m[1]) >= 2);
}

/** /Filter：单个名称返回 '/DCTDecode' 等；数组里 0 或 ≥2 个返回 null。 */
function filterOf(dict) {
  const arr = dict.match(/\/Filter\s*\[([^\]]*)\]/);
  if (arr) {
    const names = arr[1].match(/\/\w+/g) || [];
    return names.length === 1 ? names[0] : null;
  }
  const m = dict.match(/\/Filter\s*(\/\w+)/);
  return m ? m[1] : null;
}

/** 被 /SMask 或 /Mask 引用的对象编号集合（透明通道，不是页图）。 */
function referencedMaskObjects(text) {
  const out = new Set();
  const re = /\/(?:SMask|Mask)\s+(\d+)\s+\d+\s+R/g;
  let m;
  while ((m = re.exec(text)) !== null) out.add(Number(m[1]));
  return out;
}

/* ---------------- PNG 重编码（stored zlib，无需压缩器） ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let a = 1, b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function u32be(n) {
  return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}

function u16le(n) {
  return new Uint8Array([n & 255, (n >>> 8) & 255]);
}

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

function pngChunk(type, data) {
  const typeBytes = new Uint8Array([type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)]);
  const payload = concatBytes([typeBytes, data]);
  return concatBytes([u32be(data.length), payload, u32be(crc32(payload))]);
}

/** zlib 流（stored 块）：0x78 0x01 + 65535 字节分块的原样数据 + adler32。 */
function zlibStored(data) {
  const parts = [new Uint8Array([0x78, 0x01])];
  if (data.length === 0) parts.push(new Uint8Array([0x01, 0x00, 0x00, 0xff, 0xff]));
  for (let off = 0; off < data.length; off += 65535) {
    const len = Math.min(65535, data.length - off);
    const final = off + len >= data.length ? 1 : 0;
    parts.push(new Uint8Array([final]), u16le(len), u16le(len ^ 0xffff), data.subarray(off, off + len));
  }
  parts.push(u32be(adler32(data)));
  return concatBytes(parts);
}

/**
 * FlateDecode 原始样本 → PNG（8 位输出）。
 * @param comps 1（灰）或 3（RGB）；bpc 输入位深 1 或 8
 */
function encodePng(width, height, comps, bpc, raw, rowBytes) {
  const stride = 1 + width * comps; // 每行：filter 字节 0 + 像素
  const scan = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const src = y * rowBytes;
    const dst = y * stride;
    scan[dst] = 0;
    if (bpc === 8) {
      scan.set(raw.subarray(src, src + width * comps), dst + 1);
    } else {
      for (let x = 0; x < width; x++) {
        const bit = (raw[src + (x >> 3)] >> (7 - (x & 7))) & 1;
        scan[dst + 1 + x] = bit ? 255 : 0;
      }
    }
  }
  const ihdr = concatBytes([
    u32be(width), u32be(height),
    new Uint8Array([8, comps === 1 ? 0 : 2, 0, 0, 0]),
  ]);
  return concatBytes([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlibStored(scan)),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

/* ---------------- 主入口 ---------------- */

/**
 * 提取 PDF 中的内嵌图片。
 * @param {Uint8Array} bytes PDF 文件字节
 * @returns {{ images: Array<{index:number, kind:'jpeg'|'png', width:number, height:number, bytes:Uint8Array}>,
 *            skipped: Array<{reason:string}> }}
 * @throws code: PDF_NOT_PDF / PDF_ENCRYPTED / PDF_NO_IMAGE
 */
function extractImages(bytes) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (bytes.length === 0) throw pdfError('PDF_NOT_PDF', '空文件');
  const text = toLatin1(bytes);
  if (text.slice(0, 1024).indexOf('%PDF-') < 0) {
    throw pdfError('PDF_NOT_PDF', '缺少 %PDF 文件头');
  }
  if (text.indexOf('/Encrypt') >= 0) {
    throw pdfError('PDF_ENCRYPTED', 'PDF 已加密');
  }

  const objects = findObjects(text);
  const masks = referencedMaskObjects(text);
  const images = [];
  const skipped = [];

  for (let i = 0; i < objects.length; i++) {
    const obj = objects[i];
    const regionEnd = i + 1 < objects.length ? objects[i + 1].bodyStart : text.length;
    const stream = findStream(text, obj.bodyStart, regionEnd);
    if (!stream) continue;
    const dict = text.slice(obj.bodyStart, stream.dictEnd);
    if (!/\/Image(?![A-Za-z])/.test(dict)) continue; // /ImageB 等 PDL 字体会被排除
    if (masks.has(obj.num)) continue; // 透明通道不是页图
    if (/\/ImageMask\s+true/.test(dict)) continue; // 模板位图

    const width = dictNum(dict, 'Width');
    const height = dictNum(dict, 'Height');
    if (!width || !height) { skipped.push({ reason: '图片缺少尺寸' }); continue; }

    // 数据区间：优先信任 /Length，校验失败再退回 endstream 搜索
    const len = resolveLength(text, dict);
    const endBySearch = text.indexOf('endstream', stream.dataStart);
    let end = -1;
    if (len >= 0 && stream.dataStart + len <= bytes.length
      && (endBySearch < 0 || stream.dataStart + len <= endBySearch + 16)) {
      end = stream.dataStart + len;
    } else if (endBySearch >= 0) {
      end = endBySearch;
      while (end > stream.dataStart && (bytes[end - 1] === 13 || bytes[end - 1] === 10 || bytes[end - 1] === 32)) end--;
    }
    if (end <= stream.dataStart) { skipped.push({ reason: '图片数据为空' }); continue; }
    const data = bytes.slice(stream.dataStart, end);

    const filter = filterOf(dict);
    if (filter === '/DCTDecode') {
      if (data[0] === 0xff && data[1] === 0xd8) {
        images.push({ index: images.length, kind: 'jpeg', width, height, bytes: data });
      } else {
        skipped.push({ reason: 'JPEG 数据不完整' });
      }
    } else if (filter === '/FlateDecode') {
      const bpc = dictNum(dict, 'BitsPerComponent') || 8;
      const comps = colorComponents(text, dict);
      if (hasPredictor(text, dict)) { skipped.push({ reason: '图片流带 Predictor' }); continue; }
      if (comps !== 1 && comps !== 3) { skipped.push({ reason: '色彩空间不支持（仅灰度/RGB）' }); continue; }
      if (bpc !== 1 && bpc !== 8) { skipped.push({ reason: '位深不支持（仅 1/8 位）' }); continue; }
      let raw;
      try {
        raw = unzlibSync(data);
      } catch (err) {
        skipped.push({ reason: '数据解压失败' });
        continue;
      }
      const rowBytes = Math.ceil((width * comps * bpc) / 8);
      if (raw.length < height * rowBytes) { skipped.push({ reason: '解压后数据长度不符' }); continue; }
      images.push({
        index: images.length,
        kind: 'png',
        width,
        height,
        bytes: encodePng(width, height, comps, bpc, raw, rowBytes),
      });
    } else {
      skipped.push({ reason: '压缩方式不支持（仅 JPEG / Flate）' });
    }
  }

  if (!images.length) {
    if (skipped.length) {
      throw pdfError('PDF_NO_IMAGE', '没有可提取的图片页：' + skipped[0].reason);
    }
    throw pdfError('PDF_NO_IMAGE', 'PDF 中没有内嵌图片（可能是矢量谱面）');
  }
  return { images, skipped };
}

module.exports = { extractImages };
