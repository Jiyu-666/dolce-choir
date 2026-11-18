/**
 * PDF 页图提取（utils/pdfimage.js）：
 * 构造最小 PDF 字节流（不依赖 xref 表），逐项验证提取、重编码与 fail-closed 行为。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const path = require('node:path');

const MP = path.join(__dirname, '..', '..', 'miniprogram');
const { extractImages } = require(path.join(MP, 'utils', 'pdfimage.js'));

/* ---------------- 最小 PDF 构造工具 ---------------- */

function latin1(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}

function concat(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/** 一个图片对象：obj(num, dict, data)。dict 里自动补 /Length。 */
function imageObj(num, dict, data, opts) {
  const o = opts || {};
  const len = o.noLength ? '' : ' /Length ' + data.length;
  return concat([
    latin1(num + ' 0 obj\n' + dict + len + '\nstream\n'),
    data,
    latin1('\nendstream\nendobj\n'),
  ]);
}

function rawObj(num, text) {
  return latin1(num + ' 0 obj\n' + text + '\nendobj\n');
}

function buildPdf(parts) {
  return concat([latin1('%PDF-1.7\n'), ...parts, latin1('%%EOF\n')]);
}

const JPEG = latin1('\xff\xd8\xff\xe0JFIF-fake-jpeg-bytes');
const GRAY_4x2 = latin1('\x00\x40\x80\xff\x10\x20\x30\x40'); // 8 像素灰度

function pngChunks(png) {
  const chunks = [];
  let off = 8;
  while (off + 8 <= png.length) {
    const len = (png[off] << 24) | (png[off + 1] << 16) | (png[off + 2] << 8) | png[off + 3];
    const type = String.fromCharCode(png[off + 4], png[off + 5], png[off + 6], png[off + 7]);
    chunks.push({ type, data: png.subarray(off + 8, off + 8 + len) });
    off += 12 + len;
  }
  return chunks;
}

/* ---------------- 提取 ---------------- */

test('DCTDecode：JPEG 字节原样提取，宽高来自字典', () => {
  const pdf = buildPdf([
    imageObj(2, '<< /Type /XObject /Subtype /Image /Width 800 /Height 600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>', JPEG),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  const img = out.images[0];
  assert.equal(img.kind, 'jpeg');
  assert.equal(img.width, 800);
  assert.equal(img.height, 600);
  assert.deepEqual([...img.bytes], [...JPEG]);
});

test('多张图片按文件内顺序编号', () => {
  const pdf = buildPdf([
    imageObj(1, '<< /Subtype /Image /Width 10 /Height 10 /Filter /DCTDecode >>', JPEG),
    imageObj(2, '<< /Subtype /Image /Width 20 /Height 5 /Filter /DCTDecode >>', JPEG),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 2);
  assert.deepEqual(out.images.map((i) => i.index), [0, 1]);
  assert.equal(out.images[1].width, 20);
});

test('间接 /Length 引用（N 0 R）可解析', () => {
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 4 /Filter /DCTDecode /Length 3 0 R >>', JPEG, { noLength: true }),
    rawObj(3, String(JPEG.length)),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  assert.equal(out.images[0].bytes.length, JPEG.length);
});

test('缺 /Length 时回退 endstream 搜索', () => {
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 4 /Filter /DCTDecode >>', JPEG, { noLength: true }),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  assert.deepEqual([...out.images[0].bytes], [...JPEG]);
});

/* ---------------- FlateDecode → PNG 重编码 ---------------- */

test('FlateDecode 8 位灰度 → 合法 PNG（灰度 8 位，行首 filter 字节 0）', () => {
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode >>', new Uint8Array(zlib.deflateSync(GRAY_4x2))),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  const png = out.images[0];
  assert.equal(png.kind, 'png');
  assert.deepEqual([...png.bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG 签名');
  const chunks = pngChunks(png.bytes);
  assert.equal(chunks[0].type, 'IHDR');
  assert.equal(chunks[chunks.length - 1].type, 'IEND');
  const ihdr = chunks[0].data;
  assert.equal((ihdr[0] << 24 | ihdr[1] << 16 | ihdr[2] << 8 | ihdr[3]) >>> 0, 4);
  assert.equal((ihdr[4] << 24 | ihdr[5] << 16 | ihdr[6] << 8 | ihdr[7]) >>> 0, 2);
  assert.equal(ihdr[8], 8, '位深 8');
  assert.equal(ihdr[9], 0, '颜色类型 0（灰度）');
  const idat = chunks.find((c) => c.type === 'IDAT');
  const scan = zlib.inflateSync(Buffer.from(idat.data));
  assert.deepEqual([...scan], [0, 0x00, 0x40, 0x80, 0xff, 0, 0x10, 0x20, 0x30, 0x40]);
});

test('FlateDecode 1 位灰度：逐位展开为 0/255', () => {
  const raw = latin1('\xaa'); // 10101010，宽 8 高 1
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 8 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode >>', new Uint8Array(zlib.deflateSync(raw))),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  const idat = pngChunks(out.images[0].bytes).find((c) => c.type === 'IDAT');
  const scan = [...zlib.inflateSync(Buffer.from(idat.data))];
  assert.deepEqual(scan, [0, 255, 0, 255, 0, 255, 0, 255, 0]);
});

test('FlateDecode DeviceRGB：颜色类型 2，三通道保序', () => {
  const raw = latin1('\x10\x20\x30\xa0\xb0\xc0'); // 2 像素 RGB
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 2 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode >>', new Uint8Array(zlib.deflateSync(raw))),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  const chunks = pngChunks(out.images[0].bytes);
  assert.equal(chunks[0].data[9], 2, '颜色类型 2（RGB）');
  const scan = [...zlib.inflateSync(Buffer.from(chunks.find((c) => c.type === 'IDAT').data))];
  assert.deepEqual(scan, [0, 0x10, 0x20, 0x30, 0xa0, 0xb0, 0xc0]);
});

test('ICCBased N=1 视为灰度', () => {
  const raw = latin1('\x00\xff\x00\xff'); // 4 像素
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 1 /ColorSpace [/ICCBased 3 0 R] /BitsPerComponent 8 /Filter /FlateDecode >>', new Uint8Array(zlib.deflateSync(raw))),
    rawObj(3, '<< /N 1 /Length 4 >>'),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  assert.equal(pngChunks(out.images[0].bytes)[0].data[9], 0);
});

/* ---------------- fail-closed ---------------- */

test('加密 PDF：整体拒绝（PDF_ENCRYPTED）', () => {
  const pdf = concat([latin1('%PDF-1.7\ntrailer\n<< /Encrypt 8 0 R >>\n%%EOF\n')]);
  assert.throws(() => extractImages(pdf), (err) => err.code === 'PDF_ENCRYPTED');
});

test('矢量 PDF（无图片对象）：PDF_NO_IMAGE', () => {
  const pdf = buildPdf([
    rawObj(1, '<< /Type /Catalog /Pages 2 0 R >>'),
    rawObj(2, '<< /Type /Pages /Kids [] /Count 0 >>'),
  ]);
  assert.throws(() => extractImages(pdf), (err) => err.code === 'PDF_NO_IMAGE');
});

test('非 PDF 字节：PDF_NOT_PDF', () => {
  assert.throws(() => extractImages(latin1('hello world')), (err) => err.code === 'PDF_NOT_PDF');
  assert.throws(() => extractImages(new Uint8Array(0)), (err) => err.code === 'PDF_NOT_PDF');
});

test('唯一图片为 CMYK：如实报无可用页图并给出原因', () => {
  const raw = latin1('\x11\x22\x33\x44\x55\x66\x77\x88');
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 2 /Height 1 /ColorSpace /DeviceCMYK /BitsPerComponent 8 /Filter /FlateDecode >>', new Uint8Array(zlib.deflateSync(raw))),
  ]);
  assert.throws(() => extractImages(pdf), (err) => {
    assert.equal(err.code, 'PDF_NO_IMAGE');
    assert.match(err.message, /色彩空间/);
    return true;
  });
});

test('Predictor 图片流被跳过', () => {
  const raw = latin1('\x00\x00\x00\x00');
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 4 >> >>', new Uint8Array(zlib.deflateSync(raw))),
  ]);
  assert.throws(() => extractImages(pdf), (err) => {
    assert.equal(err.code, 'PDF_NO_IMAGE');
    assert.match(err.message, /Predictor/);
    return true;
  });
});

test('JPEG 数据缺魔数：跳过并如实报告', () => {
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 4 /Filter /DCTDecode >>', latin1('not-a-jpeg')),
  ]);
  assert.throws(() => extractImages(pdf), (err) => {
    assert.equal(err.code, 'PDF_NO_IMAGE');
    assert.match(err.message, /JPEG/);
    return true;
  });
});

test('SMask 引用的透明通道对象不算页图', () => {
  const smaskRaw = new Uint8Array(zlib.deflateSync(latin1('\x00\x40\x80\xc0')));
  const pdf = buildPdf([
    imageObj(1, '<< /Subtype /Image /Width 4 /Height 1 /Filter /DCTDecode /SMask 2 0 R >>', JPEG),
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode >>', smaskRaw),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1, '只应提取主图，SMask 排除');
  assert.equal(out.images[0].kind, 'jpeg');
});

test('/ImageB 字体对象不会被当成图片', () => {
  const pdf = buildPdf([
    rawObj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /ImageB >>'),
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 4 /Filter /DCTDecode >>', JPEG),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
});

test('流内伪 obj 匹配不破坏真实图片提取', () => {
  // JPEG 数据里埋一段 "9 0 obj" 文本，解析必须仍然稳定
  const poison = concat([latin1('\xff\xd8\xff\xe0'), latin1(' 9 0 obj poison '), latin1('tail')]);
  const pdf = buildPdf([
    imageObj(2, '<< /Subtype /Image /Width 4 /Height 4 /Filter /DCTDecode >>', poison),
  ]);
  const out = extractImages(pdf);
  assert.equal(out.images.length, 1);
  assert.deepEqual([...out.images[0].bytes], [...poison]);
});
