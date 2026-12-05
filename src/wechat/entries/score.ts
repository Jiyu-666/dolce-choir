/**
 * 微信小程序 vendor 入口：MusicXML → ScoreDoc。
 * 只 re-export 纯 TS 模块（无 DOM），由 scripts/build-wechat-vendor.mjs 编译为
 * miniprogram/vendor/score.js（CommonJS）。
 */
export { loadScoreDoc, scoreDocFromXml } from "../../model/fromxml";
export { applySolfegeMode, describeNoteSolfege } from "../../model/jianpu";
export type { SolfegeMode } from "../../model/jianpu";
export { h, parseXml, serializeXml } from "../../score/xmltree";
export { surfaceOf } from "../../model/xmlsurface";
export { tempoCandidatesOfDoc, tempoConflictsOfDoc } from "../../model/playdoc";
export type { ScoreDoc, Song, Part, Measure, Chord, Note } from "../../model/doc";
