'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const cache = new Map();

/**
 * Compile an in-memory TypeScript entrypoint to CJS using esbuild (`write: false`)
 * and evaluate it via Node's Module._compile without creating any files on disk.
 */
function compileVirtualEntry(cacheKey, contents) {
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  const result = esbuild.buildSync({
    stdin: {
      contents,
      resolveDir: ROOT,
      sourcefile: `__e2e_bridge_${cacheKey}.ts`,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    target: 'node22',
    external: ['pdfjs-dist*'],
    logLevel: 'silent',
  });

  if (!result.outputFiles || !result.outputFiles.length) {
    throw new Error(`esbuild produced no output for ${cacheKey}`);
  }

  const code = result.outputFiles[0].text;
  const virtualFilename = path.join(ROOT, 'src', `__e2e_bridge_${cacheKey}.cjs`);
  const mod = new Module(virtualFilename, module);
  mod.filename = virtualFilename;
  mod.paths = Module._nodeModulePaths(ROOT);
  mod._compile(code, virtualFilename);

  cache.set(cacheKey, mod.exports);
  return mod.exports;
}

/**
 * Load vector staff OMR exports from `src/staffomr/song.ts` & `src/staffomr/staffglyphs.ts`.
 * `loadGlyphMap()` reads `src/staffomr/glyphmap.json` and returns a `StaffGlyphLookup`.
 */
function loadStaffOmr() {
  const mod = compileVirtualEntry(
    'staffomr',
    [
      'export { recognizeStaffDoc, isStaffPdf } from "./src/staffomr/song";',
      'export { StaffGlyphLookup, StaffGlyphBuilder, bootstrapByTable, mergeTwins, applyManual } from "./src/staffomr/staffglyphs";',
      'export { extractVectorPage } from "./src/omrkit/vector";',
      'export { extractTextPage } from "./src/omrkit/vectext";',
    ].join('\n'),
  );

  let cachedDict = null;
  function loadGlyphMap(dictOverride) {
    if (dictOverride) return new mod.StaffGlyphLookup(dictOverride);
    if (!cachedDict) {
      const jsonPath = path.join(ROOT, 'src', 'staffomr', 'glyphmap.json');
      cachedDict = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    }
    const lookup = new mod.StaffGlyphLookup(cachedDict);
    lookup.dict = cachedDict;
    return lookup;
  }

  return {
    recognizeStaffDoc: mod.recognizeStaffDoc,
    isStaffPdf: mod.isStaffPdf,
    StaffGlyphLookup: mod.StaffGlyphLookup,
    StaffGlyphBuilder: mod.StaffGlyphBuilder,
    extractVectorPage: mod.extractVectorPage,
    extractTextPage: mod.extractTextPage,
    loadGlyphMap,
  };
}

/**
 * Load raster OMR exports from `src/rasteromr/song.ts` & `src/rasteromr/rasterglyphs.ts`.
 */
function loadRasterOmr() {
  const mod = compileVirtualEntry(
    'rasteromr',
    [
      'export { recognizeRasterSong } from "./src/rasteromr/song";',
      'export { RasterGlyphLookup } from "./src/rasteromr/rasterglyphs";',
      'export { pageImageOf } from "./src/rasteromr/rasterpage";',
    ].join('\n'),
  );

  let cachedDict = null;
  function loadRasterGlyphMap(dictOverride) {
    if (dictOverride) return new mod.RasterGlyphLookup(dictOverride);
    if (!cachedDict) {
      const jsonPath = path.join(ROOT, 'src', 'rasteromr', 'rasterglyphs.json');
      cachedDict = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    }
    return new mod.RasterGlyphLookup(cachedDict);
  }

  return {
    recognizeRasterSong: mod.recognizeRasterSong,
    RasterGlyphLookup: mod.RasterGlyphLookup,
    pageImageOf: mod.pageImageOf,
    loadRasterGlyphMap,
  };
}

/**
 * Load core ScoreDoc, choir mapping, performance compilation, and tempo clock modules.
 */
function loadCoreModel() {
  return compileVirtualEntry(
    'coremodel',
    [
      'export { loadScoreDoc, scoreDocFromXml } from "./src/model/fromxml";',
      'export { scoreDocToMusicXml } from "./src/model/toxml";',
      'export { enumerateLanes, projectChoir, chordSignature, ROLES } from "./src/choir/mapping";',
      'export { compilePerformance, selectPerformance } from "./src/choir/performance";',
      'export { TempoClock } from "./src/score/tempo";',
    ].join('\n'),
  );
}

let cachedPdfLib = null;
function loadPdfLib() {
  if (!cachedPdfLib) {
    cachedPdfLib = require('pdf-lib');
  }
  return cachedPdfLib;
}

let cachedPdfJsPromise = null;
async function loadPdfJs() {
  if (!cachedPdfJsPromise) {
    cachedPdfJsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return cachedPdfJsPromise;
}

module.exports = {
  ROOT,
  loadStaffOmr,
  loadRasterOmr,
  loadCoreModel,
  loadPdfLib,
  loadPdfJs,
};
