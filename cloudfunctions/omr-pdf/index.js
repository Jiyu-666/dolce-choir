require("./lib/node16-shim.js");

const { statSync } = require("node:fs");
const { createHash } = require("node:crypto");
const { join, sep } = require("node:path");
const { deflateSync } = require("node:zlib");
const { performance } = require("node:perf_hooks");
const config = require("./config.json");

const INLINE_LIMIT = 700_000;
const MAX_SCAN_PAGES = 30;
const MAX_PDF_BYTES = 50 * 1024 * 1024;
const WASM_DIR = join(__dirname, "lib", "wasm") + sep;
const IMAGE_WASM = ["jbig2.wasm", "openjpeg.wasm", "qcms_bg.wasm"];
const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;
const MISSING_STORAGE_FILE = -503003; // wx-server-sdk 的 STORAGE_FILE_NONEXIST
const ACTIONS = new Set(["ping", "initJob", "inspect", "recognizeVector", "scanPage", "merge", "cleanup"]);

let sdk;
function getCloud() {
  if (!sdk) {
    const cloud = require("wx-server-sdk");
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    sdk = cloud;
  }
  return sdk;
}

let runtime;
function getRuntime() {
  if (!runtime) {
    const pdfjs = require("./lib/pdfjs-bundle.cjs");
    const core = require("./lib/omr-core.cjs");
    let decodeJpeg;
    try {
      require.resolve("sharp");
    } catch {
      decodeJpeg = null;
    }
    runtime = { core, omrDeps: {
      decodeJpeg,
      async openPdf(bytes, strict) {
        const task = pdfjs.getDocument({
          data: Uint8Array.from(bytes), isOffscreenCanvasSupported: false, isImageDecoderSupported: false,
          disableFontFace: true, fontExtraProperties: true, verbosity: 0,
          wasmUrl: WASM_DIR, useWorkerFetch: false, stopAtErrors: strict,
        });
        try {
          return { doc: await task.promise, OPS: pdfjs.OPS, close: () => task.destroy() };
        } catch (error) {
          await task.destroy().catch(() => undefined);
          throw error;
        }
      },
    } };
  }
  return runtime;
}

function ping(cloud) {
  let coreReady = false;
  let wasmReady = false;
  try {
    coreReady = typeof getRuntime().core.inspectAndRoutePdf === "function" &&
      typeof globalThis.pdfjsWorker?.WorkerMessageHandler === "function";
  } catch { /* 构建缺件由 coreReady 报告。 */ }
  try {
    wasmReady = IMAGE_WASM.every((name) => {
      const file = statSync(join(WASM_DIR, name));
      return file.isFile() && file.size > 0;
    });
  } catch { /* 缺少任一位图解码器由 wasmReady 报告。 */ }
  let env = process.env.TCB_ENV || process.env.SCF_NAMESPACE;
  try { env = (cloud ?? getCloud()).getWXContext().ENV || env; } catch { /* 可在无 SDK 的部署包中探测。 */ }
  return {
    runtime: "omr-pdf", nodeVersion: process.version,
    memoryLimitMB: Number(process.env.SCF_FUNCTION_MEMORY_SIZE || process.env.TENCENTCLOUD_MEMORY_SIZE) || config.memorySize,
    coreReady, wasmReady, env,
  };
}

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function tempFilePath(fileID, prefix, env) {
  const match = typeof fileID === "string" && /^cloud:\/\/([A-Za-z0-9_.-]+)\/(\S+)$/u.exec(fileID);
  if (!match || (env && !match[1].startsWith(`${env}.`)) || !match[2].startsWith(prefix) ||
      /[%\\?#\u0000-\u001f]/u.test(match[2]) || match[2].split("/").some((part) => !part || part === "." || part === "..")) {
    fail("OMR_UNSAFE_FILE_ID", "文件必须位于当前用户的 omr-tmp 目录");
  }
  return match[2].slice(prefix.length);
}

async function download(cloud, fileID) {
  const { fileContent } = await cloud.downloadFile({ fileID });
  if (!(fileContent instanceof Uint8Array)) fail("OMR_STORAGE_ERROR", "云存储未返回文件内容");
  return fileContent;
}

async function downloadPdf(cloud, fileID) {
  const bytes = await download(cloud, fileID);
  if (bytes.length > MAX_PDF_BYTES) fail("PDF_FILE_TOO_LARGE", "PDF 超过 50 MiB 上限");
  return bytes;
}

function storageOrigin(fileID) {
  return fileID.slice(0, fileID.indexOf("/", "cloud://".length) + 1);
}

function inputHash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function isMissingStorageFile(error) {
  return error?.errCode === MISSING_STORAGE_FILE || error?.code === "STORAGE_FILE_NONEXIST";
}

async function readManifest(cloud, fileID, jobId, jobPrefix, env) {
  let bytes;
  try {
    bytes = await download(cloud, fileID);
  } catch (error) {
    if (isMissingStorageFile(error)) return null;
    throw error;
  }
  let manifest;
  try {
    if (bytes.length <= 8192) manifest = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch { /* 下方统一拒绝无效清单。 */ }
  if (manifest?.jobId !== jobId || !["vector", "outlined", "scanned"].includes(manifest.mode) ||
      !Number.isInteger(manifest.pageCount) || manifest.pageCount < 1 ||
      manifest.pageCount > (manifest.mode === "scanned" ? MAX_SCAN_PAGES : 60) ||
      !/^[a-f0-9]{64}$/.test(manifest.inputSha256)) {
    fail("PDF_INVALID_MANIFEST", "PDF 任务清单无效");
  }
  tempFilePath(manifest.inputFileID, jobPrefix, env);
  if (storageOrigin(manifest.inputFileID) !== storageOrigin(fileID)) fail("PDF_INVALID_MANIFEST", "PDF 任务清单存储桶不匹配");
  return manifest;
}

async function upload(cloud, cloudPath, fileContent) {
  const { fileID } = await cloud.uploadFile({ cloudPath, fileContent });
  if (!fileID) fail("OMR_STORAGE_ERROR", "云存储未返回上传文件 ID");
  return fileID;
}

async function pendingDeletes(cloud, fileIDs) {
  if (fileIDs.length === 0) return [];
  try {
    const { fileList } = await cloud.deleteFile({ fileList: fileIDs });
    const deleted = new Set(fileList.filter(({ status }) => status === 0).map(({ fileID }) => fileID));
    return fileIDs.filter((fileID) => !deleted.has(fileID));
  } catch {
    return fileIDs;
  }
}

async function finish(cloud, jobPath, result, fileIDs) {
  const json = Buffer.from(JSON.stringify(result));
  const compressed = deflateSync(json);
  let payload;
  if (Math.ceil(compressed.length / 3) * 4 <= INLINE_LIMIT) {
    payload = { resultZlibBase64: compressed.toString("base64") };
  } else {
    const resultFileID = await upload(cloud, `omr-results/${jobPath}/result.json`, json);
    payload = { resultFileID };
  }
  // 结果已交付时只重试待删文件，避免并卷因部分删除而无法重试。
  const cleanupPendingFileIDs = await pendingDeletes(cloud, fileIDs);
  if (cleanupPendingFileIDs.length) payload.cleanupPendingFileIDs = cleanupPendingFileIDs;
  return { mode: result.mode, pageCount: result.pageCount, ...payload };
}

function createHandler(deps = {}) {
  return async (event = {}) => {
    const start = performance.now();
    const elapsedMs = () => Math.round(performance.now() - start);
    const ok = (payload) => ({ ok: true, ...payload, elapsedMs: elapsedMs() });
    try {
      const action = event?.action ?? "ping";
      if (!ACTIONS.has(action)) fail("OMR_BAD_REQUEST", "未知的 OMR 操作");
      if (action === "ping") return ok(ping(deps.cloud));

      const cloud = deps.cloud ?? getCloud();
      const { OPENID: openid, ENV: env } = cloud.getWXContext();
      if (typeof openid !== "string" || !SAFE_SEGMENT.test(openid)) {
        fail("OMR_UNAUTHENTICATED", "缺少微信调用者身份");
      }
      const ownerPrefix = `omr-tmp/${openid}/`;
      if (action === "cleanup") {
        const { fileIDs, resultFileID, jobId } = event;
        if (!Array.isArray(fileIDs) || fileIDs.length > 50) fail("OMR_BAD_REQUEST", "fileIDs 必须为最多 50 个文件 ID 的数组");
        for (const fileID of fileIDs) tempFilePath(fileID, ownerPrefix, env);
        const deletes = new Set(fileIDs);
        if (resultFileID !== undefined) {
          if (typeof jobId !== "string" || !SAFE_SEGMENT.test(jobId)) fail("OMR_BAD_REQUEST", "jobId 格式无效");
          if (tempFilePath(resultFileID, `omr-results/${openid}/${jobId}/`, env) !== "result.json") {
            fail("OMR_UNSAFE_FILE_ID", "结果文件路径无效");
          }
          deletes.add(resultFileID);
        }
        const cleanupPendingFileIDs = await pendingDeletes(cloud, [...deletes]);
        if (cleanupPendingFileIDs.length) {
          return { ok: false, code: "OMR_CLEANUP_FAILED", message: "部分临时文件未删除", cleanupPendingFileIDs, elapsedMs: elapsedMs() };
        }
        return ok({});
      }

      const { jobId, title, keepInput, fileID } = event;
      if (typeof jobId !== "string" || !SAFE_SEGMENT.test(jobId)) fail("OMR_BAD_REQUEST", "jobId 格式无效");
      const jobPath = `${openid}/${jobId}`;
      const jobPrefix = `omr-tmp/${jobPath}/`;
      if (action === "initJob") return ok({ jobId, openid, uploadPath: `${jobPrefix}input.pdf` });
      const core = deps.core ?? getRuntime().core;
      const omrDeps = deps.omrDeps ?? getRuntime().omrDeps;
      const options = { title, deps: omrDeps };

      if (action === "merge") {
        const { pageFileIDs, inputFileID } = event;
        if (!Array.isArray(pageFileIDs)) fail("OMR_BAD_REQUEST", "缺少扫描页文件列表");
        if (pageFileIDs.length > MAX_SCAN_PAGES) fail("PDF_TOO_MANY_PAGES", `扫描页数超过 ${MAX_SCAN_PAGES} 页上限`);
        if (inputFileID !== undefined) tempFilePath(inputFileID, jobPrefix, env);
        const artifacts = pageFileIDs.map((id) => {
          const name = tempFilePath(id, jobPrefix, env);
          const match = /^page-(0|[1-9]\d*)(?:-([a-f0-9]{64}))?\.bin\.gz$/.exec(name);
          if (!match) fail("OMR_BAD_REQUEST", "扫描页文件名无效");
          return { pageIndex: Number(match[1]), inputSha256: match[2] };
        });
        const originFileID = inputFileID ?? pageFileIDs[0];
        if (!originFileID) fail("OMR_BAD_REQUEST", "缺少原始 PDF 文件 ID");
        const origin = storageOrigin(originFileID);
        const manifestFileID = origin + jobPrefix + "manifest.json";
        const manifest = await readManifest(cloud, manifestFileID, jobId, jobPrefix, env);
        if (manifest && (manifest.mode !== "scanned" || (inputFileID !== undefined && inputFileID !== manifest.inputFileID))) {
          fail("PDF_INPUT_MISMATCH", "扫描合并与 PDF 任务不匹配");
        }
        const input = manifest?.inputFileID ?? inputFileID;
        if (!input) fail("OMR_BAD_REQUEST", "缺少原始 PDF 文件 ID");
        if (pageFileIDs.some((id) => storageOrigin(id) !== origin)) fail("OMR_UNSAFE_FILE_ID", "扫描页存储桶不匹配");
        const bytes = await downloadPdf(cloud, input);
        const inputSha256 = inputHash(bytes);
        if (manifest && inputSha256 !== manifest.inputSha256) fail("PDF_INPUT_MISMATCH", "原始 PDF 已改变");
        const expectedHash = manifest?.inputSha256 ?? inputSha256;
        if (artifacts.some((page) => page.inputSha256 !== expectedHash)) fail("PDF_STALE_PAGE", "扫描页与当前原始 PDF 不匹配");
        const pageCount = await core.scannedPdfPageCount(bytes, omrDeps);
        const pageIndices = artifacts.map(({ pageIndex }) => pageIndex);
        const indices = new Set(pageIndices);
        for (let index = 0; index < pageCount; index++) {
          if (!indices.has(index)) fail("PDF_INCOMPLETE_PAGES", "扫描页未覆盖原件的全部物理页");
        }
        if (manifest && manifest.pageCount !== pageCount) fail("PDF_INVALID_MANIFEST", "PDF 任务清单页数与原件不匹配");
        if (indices.size !== pageIndices.length) fail("PDF_DUPLICATE_PAGE", "扫描页索引重复");
        if (pageIndices.length !== pageCount) fail("PDF_PAGE_OUT_OF_RANGE", "扫描页索引超出原件范围");
        const pages = await Promise.all(pageFileIDs.map(async (id, i) => {
          try {
            return { pageIndex: pageIndices[i], pageBuffer: await download(cloud, id) };
          } catch (error) {
            if (isMissingStorageFile(error)) fail("PDF_INCOMPLETE_PAGES", "云存储缺少扫描页文件");
            throw error;
          }
        }));
        const result = core.mergeScannedPages(pages, { title, pageCount });
        const deleteIDs = [...pageFileIDs];
        if (keepInput !== true) deleteIDs.push(input);
        if (manifest) deleteIDs.push(manifestFileID);
        return ok(await finish(cloud, jobPath, result, deleteIDs));
      }

      tempFilePath(fileID, jobPrefix, env);
      const bytes = await downloadPdf(cloud, fileID);
      const deleteInput = keepInput === true ? [] : [fileID];
      const manifestPath = jobPrefix + "manifest.json";
      const manifestFileID = storageOrigin(fileID) + manifestPath;
      const manifest = await readManifest(cloud, manifestFileID, jobId, jobPrefix, env);
      const inputSha256 = inputHash(bytes);
      if (manifest && (fileID !== manifest.inputFileID || inputSha256 !== manifest.inputSha256)) {
        fail("PDF_INPUT_MISMATCH", "原始 PDF 与任务清单不匹配");
      }
      if (action === "inspect") {
        const route = await core.inspectAndRoutePdf(bytes, { ...options, runVectorImmediately: event.runVectorImmediately === true });
        if (route.result) {
          return ok(await finish(cloud, jobPath, route.result, manifest ? [...deleteInput, manifestFileID] : deleteInput));
        }
        const { mode, pageCount } = route;
        const id = await upload(cloud, manifestPath, Buffer.from(JSON.stringify({ jobId, mode, pageCount, inputFileID: fileID, inputSha256 })));
        return ok({ ...route, manifestFileID: id });
      }
      if (action === "recognizeVector") {
        const { mode } = event;
        if (mode !== undefined && mode !== "vector" && mode !== "outlined") fail("OMR_BAD_REQUEST", "矢量 PDF 模式无效");
        const result = await core.recognizeVectorPdf(bytes, { ...options, mode });
        return ok(await finish(cloud, jobPath, result, manifest ? [...deleteInput, manifestFileID] : deleteInput));
      }

      if (manifest && manifest.mode !== "scanned") fail("PDF_INPUT_MISMATCH", "PDF 任务不是扫描模式");
      if (manifest && (!Number.isInteger(event.pageIndex) || event.pageIndex < 0 || event.pageIndex >= manifest.pageCount)) {
        fail("PDF_PAGE_OUT_OF_RANGE", "扫描页索引超出原件范围");
      }
      const page = await core.recognizeScannedPage(bytes, event.pageIndex, { carryHint: event.carryHint, deps: omrDeps });
      const pageFileID = await upload(cloud, `${jobPrefix}page-${page.pageIndex}-${inputSha256}.bin.gz`, page.pageBuffer);
      return ok({
        pageIndex: page.pageIndex, pageFileID, bytes: page.pageBuffer.length, stats: page.stats,
        carryOut: { ...page.carryOut, wantHeader: page.wantHeaderNext }, carryChanged: page.carryChanged,
      });
    } catch (error) {
      const code = error?.code;
      if (typeof code === "string" && /^(PDF|OMR)_[A-Z_]+$/.test(code)) {
        return { ok: false, code, message: error.message, elapsedMs: elapsedMs() };
      }
      return { ok: false, code: "OMR_INTERNAL_ERROR", message: "云端识谱执行失败", elapsedMs: elapsedMs() };
    }
  };
}

exports.createHandler = createHandler;
exports.main = createHandler();
