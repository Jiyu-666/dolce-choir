import { build } from "esbuild";
import { copyFile, cp, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = join(root, "cloudfunctions/omr-pdf");
const lib = join(out, "lib");
const pdfjs = join(root, "node_modules/pdfjs-dist");
const limitBytes = 50_000_000;

const options = {
  absWorkingDir: root,
  platform: "node",
  target: "node16",
  format: "cjs",
  bundle: true,
  keepNames: true,
  minify: true,
  legalComments: "eof",
  // PDF.js 的 Node 文件加载和 createRequire 需要当前包的实际 URL。
  define: { "import.meta.url": "__omrModuleUrl" },
  banner: { js: 'const __omrModuleUrl = require("node:url").pathToFileURL(__filename).href;' },
};

await mkdir(lib, { recursive: true });
await build({
  ...options,
  stdin: {
    resolveDir: root,
    contents: `
      import "pdfjs-dist/legacy/build/pdf.worker.mjs";
      export { getDocument, OPS, version } from "pdfjs-dist/legacy/build/pdf.mjs";
    `,
  },
  outfile: join(lib, "pdfjs-bundle.cjs"),
});
await build({
  ...options,
  entryPoints: ["src/cloud/omr-core.ts"],
  // 云入口注入同版本的 CJS PDF.js，保留独立 Node 入口的原始默认依赖。
  external: ["sharp", "pdfjs-dist"],
  outfile: join(lib, "omr-core.cjs"),
});

await cp(join(pdfjs, "wasm"), join(lib, "wasm"), { recursive: true });
// 保留 PDF.js 原包对 .js 解码回退模块的 ESM 解释。
await writeFile(join(lib, "wasm", "package.json"), '{"type":"module"}\n');
await copyFile(join(pdfjs, "LICENSE"), join(lib, "LICENSE.pdfjs"));
await copyFile(join(root, "LICENSE"), join(lib, "LICENSE.dolce"));

async function reportSize(relative = "") {
  let total = 0;
  const files = await readdir(join(out, relative), { withFileTypes: true });
  for (const file of files) {
    const path = join(relative, file.name);
    if (file.isDirectory()) {
      total += await reportSize(path);
    } else {
      const { size } = await stat(join(out, path));
      console.log(`${path}: ${size.toLocaleString("en-US")} bytes`);
      total += size;
    }
  }
  return total;
}

const total = await reportSize();
console.log(`cloudfunctions/omr-pdf/: ${total.toLocaleString("en-US")} bytes uncompressed`);
if (total >= limitBytes) throw new Error(`Cloud OMR exceeds ${limitBytes} bytes before compression`);
