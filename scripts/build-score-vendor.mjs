/**
 * 构建微信小程序 M3 双视图排版与离线 PDF 导出分包产物：
 *   miniprogram/subpackages/score/layout.js   (src/wechat/entries/layout.ts)
 *   miniprogram/subpackages/score/pdflib.js   (pdf-lib + fflate.zlibSync)
 *   miniprogram/subpackages/score/manifest.json
 *
 * 用法：
 *   node scripts/build-score-vendor.mjs              # 编译 layout.js + pdflib.js 并校验 <= 2 MiB
 *   node scripts/build-score-vendor.mjs --gen-smufl  # 从 public/redist/ 重建 src/wechat/smufl_paths.ts 并编译
 */
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, statSync, existsSync, readdirSync, realpathSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as opentypeNs from "opentype.js";

const opentype = opentypeNs.default ?? opentypeNs;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "miniprogram", "subpackages", "score");
const SMUFL_TS = path.join(ROOT, "src", "wechat", "smufl_paths.ts");
const SUBPACKAGE_LIMIT_BYTES = 2 * 1024 * 1024; // 2,097,152 bytes (2.00 MiB)

function parseGlyphCodesFromSmuflTs() {
  const src = readFileSync(path.join(ROOT, "src", "smufl", "smufl.ts"), "utf8");
  const codepoints = new Map(); // codepoint (int) -> logical name
  const blockMatch = /export const GlyphCodes = \{([\s\S]*?)\};/.exec(src);
  if (!blockMatch) throw new Error("Cannot locate GlyphCodes in src/smufl/smufl.ts");
  const entryRe = /(\w+)\s*:\s*String\.fromCharCode\(\s*0x([0-9a-fA-F]+)\s*\)/g;
  let m;
  while ((m = entryRe.exec(blockMatch[1]))) {
    codepoints.set(parseInt(m[2], 16), m[1]);
  }
  // Additional dynamic glyphs used by src/engrave/* and src/mixed/*
  for (let d = 0; d <= 9; d++) {
    const cp = 0xe880 + d;
    if (!codepoints.has(cp)) codepoints.set(cp, `tuplet${d}`);
  }
  codepoints.set(0xe4ce, "breathMarkComma");
  codepoints.set(0xe0c7, "noteheadTriangleDownBlack");
  codepoints.set(0xe4e2, "restDoubleWhole");
  return codepoints;
}

function extractOtOutlines(otfPath, codepoints) {
  const buf = readFileSync(otfPath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const font = opentype.parse(ab);
  const scale = 1000 / (font.unitsPerEm || 1000);
  const out = [];
  for (const cp of [...codepoints].sort((a, b) => a - b)) {
    const ch = String.fromCharCode(cp);
    const glyph = font.charToGlyph(ch);
    if (!glyph || glyph.index === 0) continue;
    const p = glyph.getPath(0, 0, 1000);
    const d = p.toPathData(1);
    const adv = Math.round((glyph.advanceWidth || 0) * scale * 10) / 10;
    out.push({ cp, d, adv });
  }
  return out;
}

function generateSmuflPathsTs() {
  const codeMap = parseGlyphCodesFromSmuflTs();
  const metaRaw = JSON.parse(readFileSync(path.join(ROOT, "public", "redist", "bravura_metadata.json"), "utf8"));

  const bravuraOutlines = extractOtOutlines(
    path.join(ROOT, "public", "redist", "Bravura.otf"),
    codeMap.keys(),
  );

  // Extract all unicode glyphs present in BravuraText.otf
  const textBuf = readFileSync(path.join(ROOT, "public", "redist", "BravuraText.otf"));
  const textFont = opentype.parse(textBuf.buffer.slice(textBuf.byteOffset, textBuf.byteOffset + textBuf.byteLength));
  const textCps = new Set();
  for (let i = 0; i < textFont.numGlyphs; i++) {
    const g = textFont.glyphs.get(i);
    for (const u of g.unicodes || []) textCps.add(u);
  }
  const bravuraTextOutlines = extractOtOutlines(
    path.join(ROOT, "public", "redist", "BravuraText.otf"),
    textCps,
  );

  const glyphBBoxes = {};
  const glyphsWithAnchors = {};
  const allBBoxes = metaRaw.glyphBBoxes || {};
  const allAnchors = metaRaw.glyphsWithAnchors || {};

  // Mapping from logical GlyphCodes name -> bravura_metadata.json key
  const metaNameAliases = {
    sixStringTabClef: "6stringTabClef",
  };

  for (const [, name] of codeMap.entries()) {
    const metaKey = metaNameAliases[name] || name;
    if (allBBoxes[metaKey]) glyphBBoxes[name] = allBBoxes[metaKey];
    if (allAnchors[metaKey]) glyphsWithAnchors[name] = allAnchors[metaKey];
  }

  // Ensure every entry in codeMap has a bbox (compute from OTF outline if missing from metadata)
  const outlineByCp = new Map(bravuraOutlines.map((o) => [o.cp, o]));
  const buf = readFileSync(path.join(ROOT, "public", "redist", "Bravura.otf"));
  const bravuraFont = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  for (const [cp, name] of codeMap.entries()) {
    if (!glyphBBoxes[name]) {
      const g = bravuraFont.charToGlyph(String.fromCharCode(cp));
      if (g && g.index !== 0) {
        const bb = g.getPath(0, 0, 1000).getBoundingBox();
        glyphBBoxes[name] = {
          bBoxNE: [Math.round((bb.x2 / 250) * 1000) / 1000, Math.round((-bb.y1 / 250) * 1000) / 1000],
          bBoxSW: [Math.round((bb.x1 / 250) * 1000) / 1000, Math.round((-bb.y2 / 250) * 1000) / 1000],
        };
      }
    }
  }

  const formatOutlines = (list) =>
    list
      .map(({ cp, d, adv }) => `  [String.fromCharCode(0x${cp.toString(16)})]: { d: ${JSON.stringify(d)}, adv: ${adv} },`)
      .join("\n");

  const extraNames = [
    [0xe104, "noteheadSlashDiamondWhite"],
    [0xe870, "csymDiminished"],
    [0xe871, "csymHalfDiminished"],
    [0xe872, "csymAugmented"],
    [0xe4ce, "breathMarkComma"],
    [0xe0c7, "noteheadTriangleDownBlack"],
    [0xe4e2, "restDoubleWhole"],
  ];
  for (let d = 1; d <= 9; d++) {
    if (d !== 3) extraNames.push([0xe880 + d, `tuplet${d}`]);
  }

  const trimmedMeta = {
    fontName: String(metaRaw.fontName || "Bravura"),
    fontVersion: String(metaRaw.fontVersion ?? ""),
    glyphBBoxes,
    glyphsWithAnchors,
  };

  const ts = `// Auto-generated by scripts/build-score-vendor.mjs --gen-smufl.
// Extracted from public/redist/Bravura.otf, BravuraText.otf, and bravura_metadata.json.
// PUA codepoints use String.fromCharCode(0x...) (never literal PUA bytes in source).

export interface SmuflGlyphOutline {
  readonly d: string;
  readonly adv: number;
}

export interface PathTarget {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
  closePath?(): void;
}

export const SMUFL_PATHS: Record<string, SmuflGlyphOutline> = {
${formatOutlines(bravuraOutlines)}
};

export const SMUFL_TEXT_PATHS: Record<string, SmuflGlyphOutline> = {
${formatOutlines(bravuraTextOutlines)}
};

export const EXTRA_SMUFL_CODE_NAMES: Record<string, string> = {
${extraNames.map(([cp, name]) => `  [String.fromCharCode(0x${cp.toString(16)})]: ${JSON.stringify(name)},`).join("\n")}
};

export const TRIMMED_SMUFL_META: {
  fontName: string;
  fontVersion: string;
  glyphBBoxes: Record<string, { bBoxNE: [number, number]; bBoxSW: [number, number] }>;
  glyphsWithAnchors: Record<string, Record<string, [number, number]>>;
} = ${JSON.stringify(trimmedMeta)};

const CMD_RE = /([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g;
const NUM_RE = /[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:[eE][+-]?\\d+)?/g;

/**
 * Trace an SVG path string (Bravura/GraphicPath commands: M, L, C, Z, H, V, S, Q, T)
 * onto a Canvas 2D context or compatible PathTarget.
 */
export function traceSvgPath(d: string, target: PathTarget): void {
  if (!d) return;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let qx = 0;
  let qy = 0;
  let prev = "";
  CMD_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CMD_RE.exec(d))) {
    const op = m[1]!;
    const rel = op === op.toLowerCase();
    const OP = op.toUpperCase();
    if (OP === "Z") {
      if (typeof target.closePath === "function") target.closePath();
      cx = sx;
      cy = sy;
      prev = "Z";
      continue;
    }
    const nums = m[2]!.match(NUM_RE);
    const args = nums ? nums.map(Number) : [];
    const arity = OP === "C" ? 6 : OP === "S" || OP === "Q" ? 4 : OP === "H" || OP === "V" ? 1 : OP === "A" ? 7 : 2;
    for (let i = 0; i + arity <= args.length; i += arity) {
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      let cmd = OP;
      if (cmd === "M" && i > 0) cmd = "L";
      switch (cmd) {
        case "M":
          cx = sx = args[i]! + ox;
          cy = sy = args[i + 1]! + oy;
          target.moveTo(cx, cy);
          break;
        case "L":
          cx = args[i]! + ox;
          cy = args[i + 1]! + oy;
          target.lineTo(cx, cy);
          break;
        case "H":
          cx = args[i]! + ox;
          target.lineTo(cx, cy);
          break;
        case "V":
          cy = args[i]! + oy;
          target.lineTo(cx, cy);
          break;
        case "C": {
          const x1 = args[i]! + ox;
          const y1 = args[i + 1]! + oy;
          const x2 = args[i + 2]! + ox;
          const y2 = args[i + 3]! + oy;
          const x = args[i + 4]! + ox;
          const y = args[i + 5]! + oy;
          target.bezierCurveTo(x1, y1, x2, y2, x, y);
          qx = x2;
          qy = y2;
          cx = x;
          cy = y;
          break;
        }
        case "S": {
          const rx = prev === "C" || prev === "S" ? 2 * cx - qx : cx;
          const ry = prev === "C" || prev === "S" ? 2 * cy - qy : cy;
          const x2 = args[i]! + ox;
          const y2 = args[i + 1]! + oy;
          const x = args[i + 2]! + ox;
          const y = args[i + 3]! + oy;
          target.bezierCurveTo(rx, ry, x2, y2, x, y);
          qx = x2;
          qy = y2;
          cx = x;
          cy = y;
          break;
        }
        case "Q":
        case "T": {
          let px: number;
          let py: number;
          let x: number;
          let y: number;
          if (cmd === "Q") {
            px = args[i]! + ox;
            py = args[i + 1]! + oy;
            x = args[i + 2]! + ox;
            y = args[i + 3]! + oy;
          } else {
            px = prev === "Q" || prev === "T" ? 2 * cx - qx : cx;
            py = prev === "Q" || prev === "T" ? 2 * cy - qy : cy;
            x = args[i]! + ox;
            y = args[i + 1]! + oy;
          }
          target.bezierCurveTo(
            cx + (2 / 3) * (px - cx),
            cy + (2 / 3) * (py - cy),
            x + (2 / 3) * (px - x),
            y + (2 / 3) * (py - y),
            x,
            y,
          );
          qx = px;
          qy = py;
          cx = x;
          cy = y;
          break;
        }
        case "A":
          cx = args[i + 5]! + ox;
          cy = args[i + 6]! + oy;
          target.lineTo(cx, cy);
          break;
      }
      prev = cmd;
    }
  }
}
`;
  writeFileSync(SMUFL_TS, ts, "utf8");
  console.log(
    `Generated src/wechat/smufl_paths.ts (${bravuraOutlines.length} Bravura + ${bravuraTextOutlines.length} BravuraText glyphs, ${(statSync(SMUFL_TS).size / 1024).toFixed(1)} KiB)`,
  );
  void outlineByCp;
}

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

export async function buildScoreSubpackage({ genSmufl = false } = {}) {
  if (genSmufl || !existsSync(SMUFL_TS)) {
    generateSmuflPathsTs();
  }

  mkdirSync(OUT, { recursive: true });

  let commit = "unknown";
  try {
    commit = execSync("git rev-parse --short HEAD", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch { /* 无 git 环境时仍允许构建 */ }

  const layoutOut = path.join(OUT, "layout.js");
  await build({
    entryPoints: [path.join(ROOT, "src", "wechat", "entries", "layout.ts")],
    bundle: true,
    format: "cjs",
    platform: "neutral",
    target: "es2020",
    minify: true,
    legalComments: "eof",
    define: { "import.meta.env": "{}" },
    outfile: layoutOut,
    logLevel: "info",
  });

  const pdflibOut = path.join(OUT, "pdflib.js");
  const pdflibEntry = `
export {
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFDict,
  PDFArray,
  StandardFonts,
  rgb,
  degrees,
  decodePDFRawStream,
  pushGraphicsState,
  popGraphicsState,
  concatTransformationMatrix,
  translate,
  scale,
  moveTo,
  lineTo,
  appendBezierCurve,
  closePath,
  fill,
  stroke,
  fillAndStroke,
  setFillingColor,
  setStrokingColor,
  setLineWidth,
  setLineCap,
  setLineJoin,
} from "pdf-lib";
export { zlibSync } from "fflate";
`;

  await build({
    stdin: {
      contents: pdflibEntry,
      resolveDir: ROOT,
      sourcefile: "wechat-pdflib-entry.ts",
      loader: "ts",
    },
    bundle: true,
    format: "cjs",
    platform: "neutral",
    mainFields: ["module", "main"],
    target: "es2020",
    minify: true,
    legalComments: "eof",
    outfile: pdflibOut,
    logLevel: "info",
  });

  const layoutBytes = statSync(layoutOut).size;
  const pdflibBytes = statSync(pdflibOut).size;

  const manifest = {
    builtAt: new Date().toISOString(),
    commit,
    limitBytes: SUBPACKAGE_LIMIT_BYTES,
    bundles: {
      layout: {
        entry: "src/wechat/entries/layout.ts",
        bytes: layoutBytes,
        sha256: createHash("sha256").update(readFileSync(layoutOut)).digest("hex"),
      },
      pdflib: {
        entry: "pdf-lib + fflate.zlibSync",
        bytes: pdflibBytes,
        sha256: createHash("sha256").update(readFileSync(pdflibOut)).digest("hex"),
      },
    },
  };

  const manifestOut = path.join(OUT, "manifest.json");
  writeFileSync(manifestOut, JSON.stringify(manifest, null, 2) + "\n");

  const totalBytes = walkSize(OUT);

  console.log(`subpackages/score/layout.js: ${(layoutBytes / 1024).toFixed(1)} KiB (${layoutBytes} B)`);
  console.log(`subpackages/score/pdflib.js: ${(pdflibBytes / 1024).toFixed(1)} KiB (${pdflibBytes} B)`);
  console.log(`subpackages/score/ total: ${(totalBytes / 1024).toFixed(1)} KiB (${totalBytes} B / ${SUBPACKAGE_LIMIT_BYTES} B limit)`);

  if (totalBytes > SUBPACKAGE_LIMIT_BYTES) {
    throw new Error(`subpackages/score exceeds 2.00 MiB limit: ${totalBytes} > ${SUBPACKAGE_LIMIT_BYTES}`);
  }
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
  await buildScoreSubpackage({ genSmufl: process.argv.includes("--gen-smufl") });
}
