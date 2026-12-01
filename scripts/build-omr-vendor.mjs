/**
 * 构建微信小程序纯离线扫描五线谱识别分包：
 *   src/wechat/entries/rasteromr.ts -> miniprogram/subpackages/omr/rasteromr.js
 *
 * 通过 esbuild onLoad 无损裁剪：
 *   - rasterglyphs.json：仅保留 smufl !== null 的类（RasterGlyphLookup 构造函数本来就跳过其余类）
 *   - glyphmap.json：仅保留 smufl && family === "Maestro" 的类（outlineTemplates 默认只取 Maestro）
 * 并校验分包总体积 <= 2 MiB（2,097,152 字节），写入 manifest.json。
 */
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUBPKG_DIR = path.join(ROOT, "miniprogram", "subpackages", "omr");
const ENTRY = "src/wechat/entries/rasteromr.ts";
const OUTFILE = path.join(SUBPKG_DIR, "rasteromr.js");
const LIMIT_BYTES = 2 * 1024 * 1024;

const pruneDictsPlugin = {
  name: "prune-omr-dicts",
  setup(b) {
    b.onLoad({ filter: /rasterglyphs\.json$/ }, (args) => {
      const raw = JSON.parse(readFileSync(args.path, "utf8"));
      const classes = (raw.classes || [])
        .filter((c) => c && c.smufl !== null && c.smufl !== undefined)
        .map((c) => ({ smufl: c.smufl, w: c.w, h: c.h, sig: c.sig }));
      return { contents: JSON.stringify({ classes }), loader: "json" };
    });
    b.onLoad({ filter: /glyphmap\.json$/ }, (args) => {
      const raw = JSON.parse(readFileSync(args.path, "utf8"));
      const classes = (raw.classes || [])
        .filter((c) => c && c.smufl && c.family === "Maestro")
        .map((c) => ({ smufl: c.smufl, family: c.family, w: c.w, h: c.h, sig: c.sig }));
      return { contents: JSON.stringify({ classes }), loader: "json" };
    });
  },
};

function walkSize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".DS_Store") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += walkSize(full);
    else total += statSync(full).size;
  }
  return total;
}

export async function buildOmrSubpackage() {
  mkdirSync(SUBPKG_DIR, { recursive: true });

  await build({
    entryPoints: [path.join(ROOT, ENTRY)],
    bundle: true,
    format: "cjs",
    platform: "neutral",
    target: "es2020",
    minify: true,
    legalComments: "eof",
    outfile: OUTFILE,
    plugins: [pruneDictsPlugin],
    logLevel: "info",
  });

  const bundleBuf = readFileSync(OUTFILE);
  const bundleBytes = bundleBuf.length;
  const sha256 = createHash("sha256").update(bundleBuf).digest("hex");

  if (bundleBytes > LIMIT_BYTES) {
    throw new Error(`subpackages/omr/rasteromr.js 超出 2 MiB 上限: ${bundleBytes} > ${LIMIT_BYTES}`);
  }

  let commit = "unknown";
  try {
    commit = execSync("git rev-parse --short HEAD", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch { /* ignore */ }

  const manifestPath = path.join(SUBPKG_DIR, "manifest.json");
  const manifest = {
    builtAt: new Date().toISOString(),
    commit,
    entry: ENTRY,
    bundle: "miniprogram/subpackages/omr/rasteromr.js",
    bytes: bundleBytes,
    sha256,
    pruning: {
      rasterglyphs: "c.smufl !== null",
      glyphmap: "c.smufl && c.family === 'Maestro'",
    },
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  const totalDirBytes = walkSize(SUBPKG_DIR);
  if (totalDirBytes > LIMIT_BYTES) {
    throw new Error(`miniprogram/subpackages/omr/ 总体积超出 2 MiB 上限: ${totalDirBytes} > ${LIMIT_BYTES}`);
  }

  console.log(`subpackages/omr/rasteromr.js: ${(bundleBytes / 1024).toFixed(1)} KiB (${bundleBytes} bytes)`);
  console.log(`subpackages/omr/ total: ${(totalDirBytes / 1024).toFixed(1)} KiB (${totalDirBytes} bytes)`);
  return manifest;
}

function isMainEntry(importMetaUrl) {
  if (!process.argv[1]) return false;
  const entryPath = fileURLToPath(importMetaUrl);
  const argPath = path.resolve(process.argv[1]);
  try {
    return realpathSync(argPath) === realpathSync(entryPath);
  } catch {
    return argPath === entryPath;
  }
}

if (isMainEntry(import.meta.url)) {
  await buildOmrSubpackage();
}
