/**
 * 构建微信小程序 vendor bundles：把网页端纯 TS 模块编译为 CommonJS，
 * 输出到 miniprogram/vendor/。用法：node scripts/build-wechat-vendor.mjs
 *
 * 产物（每个入口一个 CJS bundle）：
 *   vendor/score.js        MusicXML → ScoreDoc（model/fromxml 等）
 *   vendor/performance.js  compilePerformance / projectChoir / TempoClock / timeline
 * （omr-core、layout-core 在对应里程碑追加，单独入分包，不进主包）
 *
 * 约定：产物提交进仓库，微信开发者工具打开即用；改动 src/ 后必须重跑本脚本。
 */
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "miniprogram", "vendor");
mkdirSync(OUT, { recursive: true });

const ENTRIES = [
  { name: "score", entry: "src/wechat/entries/score.ts" },
  { name: "performance", entry: "src/wechat/entries/performance.ts" },
  { name: "inflate", entry: "src/wechat/entries/inflate.ts" },
];

let commit = "unknown";
try {
  commit = execSync("git rev-parse --short HEAD", { cwd: ROOT, encoding: "utf8" }).trim();
} catch { /* 无 git 环境时仍允许构建 */ }

const manifest = { builtAt: new Date().toISOString(), commit, bundles: {} };

for (const { name, entry } of ENTRIES) {
  const outfile = path.join(OUT, `${name}.js`);
  await build({
    entryPoints: [path.join(ROOT, entry)],
    bundle: true,
    format: "cjs",
    platform: "neutral",
    target: "es2020",
    minify: true,
    legalComments: "eof",
    outfile,
    logLevel: "info",
  });
  const bytes = statSync(outfile).size;
  const sha256 = createHash("sha256").update(readFileSync(outfile)).digest("hex");
  manifest.bundles[name] = { entry, bytes, sha256 };
  console.log(`vendor/${name}.js: ${(bytes / 1024).toFixed(1)} KiB`);
}

const demoSource = "public/choir/demo.musicxml";
const demoXml = readFileSync(path.join(ROOT, demoSource), "utf8");
const demoModule = "// Generated from public/choir/demo.musicxml by scripts/build-wechat-vendor.mjs.\n"
  + `module.exports = ${JSON.stringify(demoXml)};\n`;
const demoOutput = "miniprogram/data/demo-xml.js";
writeFileSync(path.join(ROOT, demoOutput), demoModule);
manifest.demo = {
  source: demoSource,
  output: demoOutput,
  sha256: createHash("sha256").update(demoModule).digest("hex"),
};

writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("vendor/manifest.json written");
