/**
 * 微信小程序 vendor 入口：zlib 解压（fflate）。
 * 供 miniprogram/utils/pdfimage.js 解压 PDF 的 FlateDecode 图片流（RFC 1950 zlib 包装）；
 * 小程序运行时没有 Node 的 zlib，fflate 已是仓库既有依赖（performance 入口同源）。
 */
export { unzlibSync } from "fflate";
