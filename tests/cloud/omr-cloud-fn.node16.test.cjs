"use strict";

const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { randomBytes, createHash } = require("node:crypto");
const { mkdtemp, readFile, rm, mkdir, readdir, copyFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { performance } = require("node:perf_hooks");
const { gunzipSync } = require("node:zlib");
const {
  PDFDocument, PDFHexString, concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState, rgb,
} = require("pdf-lib");
const opentype = require("opentype.js");
const fontkit = require("@pdf-lib/fontkit");
const { unzlibSync } = require("../../miniprogram/vendor/inflate.js");
const { loadScoreDoc } = require("../../miniprogram/vendor/score.js");
const { projectChoir } = require("../../miniprogram/vendor/performance.js");

const ROOT = join(__dirname, "../..");
const CLOUD_ROOT = "cloud://local-test.bucket/";
const OPENID = "test-singer";
const SCANNED = "testdata/choir/身骑白马 SATB 总谱 武汉理工大学星光合唱团_扫描版 (1).pdf";

async function copyDeployFiles(from, to) {
  await mkdir(to, { recursive: true });
  for (const file of await readdir(from, { withFileTypes: true })) {
    if (file.name === "node_modules") continue;
    const source = join(from, file.name);
    const dest = join(to, file.name);
    if (file.isDirectory()) await copyDeployFiles(source, dest);
    else await copyFile(source, dest);
  }
}

function createStorage() {
  const files = new Map();
  const blockedDeletes = new Set();
  const blockedUploads = new Set();
  const deleteCalls = [];
  const fileID = (path) => CLOUD_ROOT + path;
  function putInput(jobId, bytes) {
    const id = fileID(`omr-tmp/${OPENID}/${jobId}/input.pdf`);
    files.set(id, Buffer.from(bytes));
    return id;
  }
  const cloud = {
    getWXContext: () => ({ OPENID, ENV: "local-test" }),
    async downloadFile({ fileID: id }) {
      if (!files.has(id)) throw Object.assign(new Error('Missing fixture upload: ' + id), { errCode: -503003 });
      return { fileContent: Buffer.from(files.get(id)) };
    },
    async uploadFile({ cloudPath, fileContent }) {
      const id = fileID(cloudPath);
      if (blockedUploads.has(id)) return {};
      assert.ok(Buffer.isBuffer(fileContent));
      files.set(id, Buffer.from(fileContent));
      return { fileID: id };
    },
    async deleteFile({ fileList }) {
      deleteCalls.push([...fileList]);
      return { fileList: fileList.map((id) => {
        if (blockedDeletes.has(id)) return { fileID: id, status: -1 };
        files.delete(id);
        return { fileID: id, status: 0 };
      }) };
    },
  };
  return { cloud, files, putInput, blockedDeletes, blockedUploads, deleteCalls };
}

async function call(handler, event, code) {
  const response = await handler(event);
  assert.equal(response.ok, code === undefined, `${event.action}: ${response.code ?? ""} ${response.message ?? ""}`);
  assert.ok(Number.isFinite(response.elapsedMs) && response.elapsedMs >= 0);
  if (code) {
    assert.equal(response.code, code);
    assert.ok(response.message);
  }
  return response;
}

function inlineResult(response) {
  assert.equal(response.resultFileID, undefined);
  assert.ok(response.resultZlibBase64);
  assert.ok(Buffer.byteLength(response.resultZlibBase64) <= 700_000);
  const bytes = unzlibSync(Buffer.from(response.resultZlibBase64, "base64"));
  return JSON.parse(Buffer.from(bytes).toString("utf8"));
}

function assertDraft(result, mode, partCount, measureCount) {
  assert.equal(result.mode, mode);
  assert.match(result.xml, /<score-partwise[ >]/);
  const { draftMapping, reviewMeta, noteBoxes, xml } = result;
  const doc = loadScoreDoc(xml);
  const parts = doc.songs[0].parts;
  assert.equal(parts.length, partCount);
  if (measureCount !== undefined) {
    assert.deepEqual(parts.map((part) => part.measures.length), Array(partCount).fill(measureCount));
  }
  assert.ok(parts.every((part) => part.measures.some((measure) => measure.elements.length > 0)));
  assert.ok(result.stats.notes > 0);
  assert.ok(Object.keys(noteBoxes).length > 0);
  assert.equal(reviewMeta.status, "draft");
  assert.equal(draftMapping.version, 1);
  assert.equal(draftMapping.revision, createHash("sha256").update(xml).digest("hex"));
  assert.deepEqual(draftMapping.bindings.map(({ role }) => role), ["S", "A", "T", "B"]);
  assert.ok(draftMapping.bindings.every(({ confirmed }) => confirmed === false));
  const projection = projectChoir(doc, draftMapping, draftMapping.revision);
  assert.equal(projection.doc, null);
  assert.ok(projection.issues.some(({ code }) => code === "unconfirmed"));
  assert.ok(projection.issues.every(({ code }) => code === "unconfirmed" || code === "unassigned"),
    JSON.stringify(projection.issues));
}

async function pdfWithStaff(mode) {
  const doc = await PDFDocument.create();
  doc.addPage();
  const page = doc.addPage();
  let font;
  let headOutline;
  if (mode === "vector") {
    const data = await readFile(join(ROOT, "public/redist/Bravura.otf"));
    const bravura = opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    const glyph = (name, unicode, code) => {
      const original = bravura.charToGlyph(String.fromCharCode(code));
      return new opentype.Glyph({ name, unicode, advanceWidth: original.advanceWidth, path: original.path });
    };
    const maestro = new opentype.Font({
      familyName: "MaestroFixture", styleName: "Regular", unitsPerEm: bravura.unitsPerEm,
      ascender: bravura.ascender, descender: bravura.descender,
      glyphs: [
        new opentype.Glyph({ name: ".notdef", advanceWidth: 0, path: new opentype.Path() }),
        glyph("head", 0x153, 0xe0a4), glyph("clef", 0x26, 0xe050),
      ],
    });
    doc.registerFontkit(fontkit);
    font = await doc.embedFont(maestro.toArrayBuffer(), { customName: "MaestroFixture" });
    page.drawText("&", { font, size: 24, x: 45, y: 656 });
  } else {
    const { classes } = require("../../src/staffomr/glyphmap.json");
    const outline = (code) => classes.find((entry) => entry.family === "Maestro" && entry.smufl === code).d;
    headOutline = outline("noteheadBlack");
    page.drawSvgPath(outline("gClef"), { x: 45, y: 656, scale: 24, color: rgb(0, 0, 0) });
  }
  for (let i = 0; i < 5; i++) {
    const y = 650 + i * 6;
    page.drawLine({ start: { x: 44, y }, end: { x: 560, y }, thickness: 0.7 });
  }
  for (let bar = 0; bar <= 13; bar++) {
    const x = 44 + bar * 39.6;
    page.drawLine({ start: { x, y: 650 }, end: { x, y: 674 }, thickness: 0.7 });
  }
  for (let i = 0; i < 52; i++) {
    const x = 52 + i * 9.9;
    const y = 650 + i % 5 * 6;
    if (font) page.drawText("œ", { font, size: 24, x, y });
    else page.drawSvgPath(headOutline, { x, y, scale: 24, color: rgb(0, 0, 0) });
    page.drawLine({ start: { x: x + 3.5, y }, end: { x: x + 3.5, y: y + 18 }, thickness: 0.7 });
  }
  return doc.save();
}

async function ccittPdf() {
  // 400 × 160 合成谱表，TIFF Group 4 的单条原始压缩数据。
  const encoded = Buffer.from(
    "JqBoC///////8hkhlD//5BSHyGWP////5DLH8hlj///////kMsf8hlj/////////5DLH/yGWP/5A8Ez///Q///1/8hoNirkcFBxEcMsjhlkcMsjmRw2EcFc0DYcRHBCOCEcMsjhlkcMsjhs+h/+0h//+v/tL////5DLHH///IbM//8jz//aQ//a0P/9pf/a1/+IiIiIiIiI+RwZTQNhxEcMsjmRw2EcMsjgeZHM0DYcRHDLI4ZZHDZ9pD/9pD/9pf/aX/x//H//IbM//IbM/9pD/2kP/aX/aX+IiIiIiPkcDwbTQyOGDiI4ZZHA8yOC0aBsOIjhs+1oftIf7WvtL+P+P/5DZn/+0h7X+0u18RERHyOB4E5HBtNAPMjgeBP/a/9r/x//////iI8f///////////////////////////4AIAI=",
    "base64",
  );
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 160]);
  const stream = doc.context.stream(encoded, {
    Type: "XObject", Subtype: "Image", Width: 400, Height: 160, ImageMask: true, BitsPerComponent: 1,
    Filter: "CCITTFaxDecode", DecodeParms: { K: -1, Columns: 400, Rows: 160 },
  });
  const name = page.node.newXObject("Ccitt", doc.context.register(stream));
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(400, 0, 0, 160, 0, 0), drawObject(name), popGraphicsState());
  return doc.save();
}

async function testDeployment(dir) {
  const load = createRequire(join(dir, "index.js"));
  for (const name of ["sharp", "pdfjs-dist", "wx-server-sdk"]) {
    assert.throws(() => load.resolve(name), { code: "MODULE_NOT_FOUND" });
  }
  const { createHandler, main } = load("./index.js");
  const { cloud, files, putInput, blockedDeletes, blockedUploads, deleteCalls } = createStorage();
  const handler = createHandler({ cloud });

  if (process.argv.includes("--require-node16") || process.versions.node.startsWith("16.")) {
    assert.equal(process.version, "v16.13.2");
  }
  const ping = await call(main, { action: "ping" });
  assert.equal(ping.runtime, "omr-pdf");
  assert.equal(ping.nodeVersion, process.version);
  assert.ok(ping.memoryLimitMB > 0);
  assert.equal(ping.coreReady, true);
  assert.equal(ping.wasmReady, true);
  assert.equal(load("./lib/pdfjs-bundle.cjs").version, require("pdfjs-dist/package.json").version);
  console.log(`ping ${ping.nodeVersion}: ${ping.elapsedMs} ms, coreReady=${ping.coreReady}, wasmReady=${ping.wasmReady}`);

  const jobId = "scan";
  const initialized = await call(handler, { action: "initJob", jobId });
  assert.deepEqual(
    { jobId: initialized.jobId, openid: initialized.openid, uploadPath: initialized.uploadPath },
    { jobId, openid: OPENID, uploadPath: `omr-tmp/${OPENID}/${jobId}/input.pdf` },
  );
  assert.equal((await call(handler, { action: "ping" })).env, "local-test");
  assert.equal(files.size, 0);
  await call(handler, { action: "initJob", jobId: "../foreign" }, "OMR_BAD_REQUEST");
  await call(createHandler({ cloud: { getWXContext: () => ({}) } }),
    { action: "initJob", jobId }, "OMR_UNAUTHENTICATED");
  console.log("initJob: authenticated upload path, invalid job ID and missing identity verified");
  const original = await readFile(join(ROOT, SCANNED));
  const fileID = putInput(jobId, original);
  const route = await call(handler, { action: "inspect", jobId, fileID, runVectorImmediately: true });
  assert.equal(route.mode, "scanned");
  assert.equal(route.pageCount, 11);
  assert.deepEqual(route.pages.map(({ pageIndex }) => pageIndex), Array.from({ length: 11 }, (_, i) => i));
  assert.ok(files.has(fileID));
  const manifestFileID = fileID.replace(/input[.]pdf$/, 'manifest.json');
  assert.equal(route.manifestFileID, manifestFileID);
  const manifest = files.get(manifestFileID);
  assert.deepEqual(JSON.parse(manifest), {
    jobId, mode: 'scanned', pageCount: 11, inputFileID: fileID, inputSha256: createHash('sha256').update(original).digest('hex'),
  });
  const otherInput = fileID.replace('input.pdf', 'other.pdf');
  files.set(otherInput, original);
  await call(handler, { action: 'scanPage', jobId, fileID: otherInput, pageIndex: 0 }, 'PDF_INPUT_MISMATCH');
  await call(handler, { action: 'scanPage', jobId, fileID, pageIndex: 11 }, 'PDF_PAGE_OUT_OF_RANGE');
  files.set(fileID, Buffer.from('changed bytes at the same cloud ID'));
  await call(handler, { action: 'scanPage', jobId, fileID, pageIndex: 0 }, 'PDF_INPUT_MISMATCH');
  files.set(fileID, original);
  const fullPdf = await PDFDocument.load(original);
  const twoPages = await PDFDocument.create();
  for (const page of await twoPages.copyPages(fullPdf, [0, 1])) twoPages.addPage(page);
  const subsetJob = 'scan-two';
  const subsetID = putInput(subsetJob, await twoPages.save());
  const subsetRoute = await call(handler, { action: 'inspect', jobId: subsetJob, fileID: subsetID });
  assert.equal(subsetRoute.mode, 'scanned');
  assert.equal(subsetRoute.pageCount, 2);
  const subsetHash = createHash('sha256').update(files.get(subsetID)).digest('hex');
  const pageFileIDs = [];
  let carryHint;
  for (let pageIndex = 0; pageIndex < 2; pageIndex++) {
    const page = await call(handler, { action: "scanPage", jobId: subsetJob, fileID: subsetID, pageIndex, carryHint });
    assert.equal(page.pageIndex, pageIndex);
    assert.equal(page.pageFileID, `${CLOUD_ROOT}omr-tmp/${OPENID}/${subsetJob}/page-${pageIndex}-${subsetHash}.bin.gz`);
    assert.equal(page.stats.hasStaff, true);
    assert.ok(page.stats.notes > 0);
    assert.equal(typeof page.carryChanged, "boolean");
    assert.equal(page.carryOut.wantHeader, false);
    assert.equal(page.bytes, files.get(page.pageFileID).length);
    assert.ok(gunzipSync(files.get(page.pageFileID)).length > page.bytes);
    pageFileIDs.unshift(page.pageFileID);
    carryHint = page.carryOut;
    console.log(`scanPage(${pageIndex}): ${page.elapsedMs} ms, ${page.bytes} gzip bytes`);
  }
  // 只改变物理页覆盖，保持这些测试的任务路径和原件哈希有效。
  const originalHash = JSON.parse(manifest).inputSha256;
  const partialIDs = pageFileIDs.map((id) => id.replace('/scan-two/', '/scan/').replace(subsetHash, originalHash));
  partialIDs.forEach((id, i) => files.set(id, files.get(pageFileIDs[i])));
  const incomplete = { action: 'merge', jobId, pageFileIDs: partialIDs, inputFileID: fileID };
  const retained = [fileID, manifestFileID, ...partialIDs];
  const before = retained.map((id) => files.get(id));
  const deletionCount = deleteCalls.length;
  await call(handler, incomplete, 'PDF_INCOMPLETE_PAGES');
  assert.deepEqual(retained.map((id) => files.get(id)), before);
  files.set(manifestFileID, Buffer.from(JSON.stringify({ ...JSON.parse(manifest), pageCount: 2 })));
  await call(handler, incomplete, 'PDF_INCOMPLETE_PAGES');
  files.delete(manifestFileID);
  await call(handler, incomplete, 'PDF_INCOMPLETE_PAGES');
  assert.deepEqual([fileID, ...partialIDs].map((id) => files.get(id)), [original, ...before.slice(2)]);
  assert.equal(deleteCalls.length, deletionCount);
  await call(handler, { action: 'cleanup', fileIDs: [fileID, otherInput, ...partialIDs] });
  console.log('11-page PDF with 2 artifacts: PDF_INCOMPLETE_PAGES with and without the manifest, zero deletes');

  const mergeRequest = { action: 'merge', jobId: subsetJob, pageFileIDs, inputFileID: subsetID, title: '身骑白马' };
  const missing = pageFileIDs[0];
  const missingBytes = files.get(missing);
  files.delete(missing);
  const beforeMissing = [...files];
  const deletesBeforeMissing = deleteCalls.length;
  await call(handler, mergeRequest, 'PDF_INCOMPLETE_PAGES');
  assert.deepEqual([...files], beforeMissing);
  assert.equal(deleteCalls.length, deletesBeforeMissing);
  files.set(missing, missingBytes);
  const externalMergeID = `${CLOUD_ROOT}omr-results/${OPENID}/${subsetJob}/result.json`;
  blockedUploads.add(externalMergeID);
  const largeMerge = createHandler({ cloud, core: { ...load('./lib/omr-core.cjs'), mergeScannedPages: () => ({
    pageCount: 2, mode: 'scanned', payload: randomBytes(560_000).toString('base64'),
  }) } });
  const filesBeforeFailure = [...files];
  const deletesBeforeFailure = deleteCalls.length;
  await call(largeMerge, mergeRequest, 'OMR_STORAGE_ERROR');
  assert.deepEqual([...files], filesBeforeFailure);
  assert.equal(deleteCalls.length, deletesBeforeFailure);
  const merged = await call(handler, mergeRequest);
  assert.equal(merged.pageCount, 2);
  const scanned = inlineResult(merged);
  assertDraft(scanned, "scanned", 5, 20);
  assert.deepEqual(scanned.parts.filter(({ isPiano }) => isPiano).map(({ partId, staffCount }) => [partId, staffCount]), [["P5", 2]]);
  assert.deepEqual(scanned.draftMapping.pianoPartIds, ["P5"]);
  assert.deepEqual(scanned.reviewMeta.pianoPartIds, ["P5"]);
  assert.equal(files.size, 0);
  assert.ok(deleteCalls.at(-1).includes(subsetRoute.manifestFileID));
  console.log(`inspect(scan): ${route.elapsedMs} ms; merge: ${merged.elapsedMs} ms, ${merged.resultZlibBase64.length} base64 bytes, 5 parts × 20 measures`);

  const ccittBytes = await ccittPdf();
  const ccittID = putInput("ccitt", ccittBytes);
  const fs = require("node:fs/promises");
  let readJbig2 = false;
  fs.readFile = (path, ...args) => {
    if (path === join(dir, "lib/wasm/jbig2.wasm")) readJbig2 = true;
    return readFile(path, ...args);
  };
  try {
    const page = await call(handler, { action: "scanPage", jobId: "ccitt", fileID: ccittID, pageIndex: 0 });
    assert.ok(readJbig2, "CCITT 页应从部署包读取 jbig2.wasm");
    assert.equal(page.stats.hasStaff, true);
    console.log(`CCITT G4 scan: ${page.elapsedMs} ms, jbig2.wasm loaded locally`);

    // 同一 jobId 开始新任务时，上轮清单已经清理，但旧扫描页仍在云存储。
    const ccittRoute = await call(handler, { action: "inspect", jobId: "ccitt", fileID: ccittID });
    await call(handler, { action: "cleanup", fileIDs: [ccittRoute.manifestFileID] });
    const replacement = await PDFDocument.load(ccittBytes);
    const [repeated] = await replacement.copyPages(await PDFDocument.load(ccittBytes), [0]);
    replacement.addPage(repeated);
    assert.equal(putInput("ccitt", await replacement.save()), ccittID);
    const current = await call(handler, { action: "inspect", jobId: "ccitt", fileID: ccittID });
    assert.equal(current.pageCount, 2);
    const nextPage = await call(handler, { action: "scanPage", jobId: "ccitt", fileID: ccittID, pageIndex: 1 });
    const beforeStale = [...files];
    const deletesBeforeStale = deleteCalls.length;
    await call(handler, { action: "merge", jobId: "ccitt", inputFileID: ccittID,
      pageFileIDs: [page.pageFileID, nextPage.pageFileID] }, "PDF_STALE_PAGE");
    assert.deepEqual([...files], beforeStale);
    assert.equal(deleteCalls.length, deletesBeforeStale);
    await call(handler, { action: "cleanup", fileIDs: [ccittID, current.manifestFileID, page.pageFileID, nextPage.pageFileID] });
    console.log("same jobId with old/new PDF pages: PDF_STALE_PAGE, zero deletes");
  } finally {
    fs.readFile = readFile;
  }

  let vectorResult;
  for (const mode of ["vector", "outlined"]) {
    const input = putInput(mode, await pdfWithStaff(mode));
    const request = { jobId: mode, fileID: input, title: "Cloud OMR fixture" };
    const lazy = await call(handler, { action: "inspect", ...request });
    assert.equal(lazy.mode, mode);
    assert.equal(lazy.pageCount, 2);
    assert.equal(lazy.resultZlibBase64, undefined);
    const inline = await call(handler, { action: "inspect", ...request, runVectorImmediately: true, keepInput: true });
    assert.ok(files.has(input));
    const deferred = await call(handler, { action: "recognizeVector", ...request, mode });
    assert.equal(files.has(input), false);
    vectorResult = inlineResult(inline);
    assertDraft(vectorResult, mode, 1, 13);
    assert.deepEqual(inlineResult(deferred), vectorResult);
    assert.ok(Object.values(vectorResult.noteBoxes).every(({ page }) => page === 1));
    console.log(`${mode}: inspect ${lazy.elapsedMs} ms, inline ${inline.elapsedMs} ms, deferred ${deferred.elapsedMs} ms`);
  }

  const largeResult = { ...vectorResult, payload: randomBytes(560_000).toString("base64") };
  const largeInline = createHandler({ cloud, core: { inspectAndRoutePdf: async () => ({
    mode: "vector", pageCount: 2, result: { ...largeResult, mode: "vector" },
  }) } });
  const inlineID = putInput("large-inline", await pdfWithStaff("vector"));
  blockedUploads.add(`${CLOUD_ROOT}omr-results/${OPENID}/large-inline/result.json`);
  const beforeInlineFailure = [...files];
  const deletesBeforeInlineFailure = deleteCalls.length;
  await call(largeInline, { action: "inspect", jobId: "large-inline", fileID: inlineID,
    runVectorImmediately: true }, "OMR_STORAGE_ERROR");
  assert.equal(files.has(inlineID.replace(/input[.]pdf$/, "manifest.json")), false);
  assert.deepEqual([...files], beforeInlineFailure);
  assert.equal(deleteCalls.length, deletesBeforeInlineFailure);
  await call(handler, { action: "cleanup", fileIDs: [inlineID] });
  console.log("immediate vector upload failure: OMR_STORAGE_ERROR, no manifest persisted");

  const large = createHandler({ cloud, core: { recognizeVectorPdf: async () => largeResult } });
  const largeID = putInput("large", Buffer.from("fixture input"));
  blockedDeletes.add(largeID);
  const external = await call(large, { action: "recognizeVector", jobId: "large", fileID: largeID });
  assert.equal(external.resultZlibBase64, undefined);
  assert.equal(external.resultFileID, `${CLOUD_ROOT}omr-results/${OPENID}/large/result.json`);
  assert.deepEqual(JSON.parse(files.get(external.resultFileID)), largeResult);
  assert.deepEqual(external.cleanupPendingFileIDs, [largeID]);
  await call(handler, { action: "cleanup", fileIDs: [largeID] }, "OMR_CLEANUP_FAILED");
  blockedDeletes.clear();
  await call(handler, { action: "cleanup", fileIDs: [largeID] });
  assert.equal(files.has(largeID), false);

  const notPdfID = putInput("errors", Buffer.from("not a PDF"));
  const request = { jobId: "errors", fileID: notPdfID };
  files.set(notPdfID, Buffer.alloc(50 * 1024 * 1024 + 1));
  await call(handler, { action: 'inspect', ...request }, 'PDF_FILE_TOO_LARGE');
  assert.equal(files.get(notPdfID).length, 50 * 1024 * 1024 + 1);
  files.set(notPdfID, Buffer.from('not a PDF'));
  await call(handler, { action: "inspect", ...request }, "PDF_NOT_PDF");
  files.set(notPdfID, Buffer.from("%PDF-1.7\n%%EOF"));
  await call(handler, { action: "inspect", ...request }, "PDF_INVALID");
  const small = await PDFDocument.create();
  small.addPage();
  files.set(notPdfID, Buffer.from(await small.save()));
  await call(handler, { action: "scanPage", ...request, pageIndex: 1 }, "PDF_PAGE_OUT_OF_RANGE");
  small.context.trailerInfo.Encrypt = small.context.register(small.context.obj({
    Filter: "Standard", V: 1, R: 2, P: -4,
    O: PDFHexString.of("F0".repeat(32)), U: PDFHexString.of("A0".repeat(32)),
  }));
  small.context.trailerInfo.ID = small.context.obj([PDFHexString.of("AB".repeat(16)), PDFHexString.of("AB".repeat(16))]);
  files.set(notPdfID, Buffer.from(await small.save({ useObjectStreams: false })));
  await call(handler, { action: "inspect", ...request }, "PDF_ENCRYPTED");

  for (const unsafe of [
    external.resultFileID,
    `${CLOUD_ROOT}unrelated/omr-tmp/${OPENID}/errors/input.pdf`,
    `${CLOUD_ROOT}omr-tmp/other-singer/errors/input.pdf`,
    `${CLOUD_ROOT}omr-tmp/${OPENID}/errors/../input.pdf`,
    `cloud://other-env.bucket/omr-tmp/${OPENID}/errors/input.pdf`,
  ]) {
    await call(handler, { action: "cleanup", fileIDs: [notPdfID, unsafe] }, "OMR_UNSAFE_FILE_ID");
    assert.ok(files.has(notPdfID));
  }
  await call(handler, { action: "cleanup", fileIDs: [notPdfID] });
  assert.deepEqual([...files.keys()], [external.resultFileID]);
  await call(handler, {
    action: "cleanup", jobId: "different-job", fileIDs: [], resultFileID: external.resultFileID,
  }, "OMR_UNSAFE_FILE_ID");
  await call(handler, { action: "cleanup", jobId: "large", fileIDs: [], resultFileID: external.resultFileID });
  assert.equal(files.size, 0);
  console.log("large result, cleanup retry, error codes and path validation passed");
}

async function run() {
  const start = performance.now();
  const temp = await mkdtemp(join(tmpdir(), "omr-cloud-node16-"));
  try {
    await copyDeployFiles(join(ROOT, "cloudfunctions/omr-pdf"), temp);
    await testDeployment(temp);
    console.log(`PASS: ${(performance.now() - start).toFixed(1)} ms; peak RSS ${process.resourceUsage().maxRSS} KiB`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

run().catch((error) => {
  console.error(error.stack);
  process.exitCode = 1;
});
