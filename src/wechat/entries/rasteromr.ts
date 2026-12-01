/**
 * 微信小程序分包 OMR 入口：纯离线扫描版五线谱识别 + 校对会话 + ScoreDoc/MusicXML 双向序列化。
 * 严禁引入任何云端 API、ONNX/PaddleOCR、DOM 或 rasterlyrics.json。
 * 由 scripts/build-omr-vendor.mjs 编译至 miniprogram/subpackages/omr/rasteromr.js（CommonJS）。
 */
export {
  createDefaultLookup,
  recognizeScannedPages,
  createOmrReviewSession,
  stripHeavyPageData,
} from "../../omr/wechat_bridge";
export type {
  PagePixels,
  ScannedPageProvider,
  CompactPageMeta,
  ScannedRecognitionResult,
  OmrAmbiguity,
} from "../../omr/wechat_bridge";
export { recognizeRasterSong } from "../../rasteromr/song";
export { rasterizeImage } from "../../rasteromr/rasterpage";
export { RasterGlyphLookup, outlineTemplates } from "../../rasteromr/rasterglyphs";
export { scoreDocToMusicXml } from "../../model/toxml";
export { scoreDocFromXml, loadScoreDoc } from "../../model/fromxml";
export { buildScore, restructureSystems } from "../../staffomr/score";
export { scoreToMusicXml } from "../../staffomr/toxml";
