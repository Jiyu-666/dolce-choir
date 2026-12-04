import { deserialize, serialize } from "node:v8";
import { gunzipSync, gzipSync } from "node:zlib";
import { packPageResult, unpackPageResult } from "../rasteromr/pagetransfer";
import type { RasterPageResult } from "../rasteromr/recognize";
import "../rasteromr/staffline"; // 解码进程也要登记 Staff.lineYsAt。

/** 就地释放像素和诊断缓存。保留同一个谱表、音符和上下文对象图。 */
export function stripPageForMerge(page: RasterPageResult): RasterPageResult {
  if (page.raster) {
    const { kind, halftone } = page.raster;
    page.rasterSummary = { kind, halftone };
  }
  page.hasJianpu ??= page.jianpuStrips.length > 0;
  page.raster = null;
  page.contours = null;
  page.ledger = null;
  page.lyricStrips = [];
  page.harmonyStrips = [];
  page.labelStrips = [];
  page.timeStrips = [];
  page.wordStrips = [];
  page.headerStrips = [];
  page.jianpuStrips = [];
  delete page.page.inkTextSize;
  delete page.textBin;
  delete page.textBoxes;
  delete page.textKey;
  delete page.debugBlobs;
  delete page.debugNl;
  delete page.debugPrims;
  delete page.debugGroups;
  delete page.debugRest;
  return page;
}

/** 编码后原对象仍可用于并页，其像素缓存已释放。 */
export function encodePageForMerge(page: RasterPageResult): Buffer {
  stripPageForMerge(page);
  try {
    return gzipSync(serialize(packPageResult(page)));
  } finally {
    unpackPageResult(page);
  }
}

export function decodePageForMerge(buf: Uint8Array): RasterPageResult {
  const page = deserialize(gunzipSync(buf, { maxOutputLength: 16 * 1024 * 1024 })) as RasterPageResult;
  if (!page?.page || !Array.isArray(page.notes) || !Array.isArray(page.bars) || !(page.ctx instanceof Map)) {
    throw new Error("并页数据缺少谱面、音符、小节或谱表上下文");
  }
  return unpackPageResult(page);
}
