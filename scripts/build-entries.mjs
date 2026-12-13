/**
 * Post-vite build step.
 * - Bundles the MV3 service worker and content script with esbuild
 *   (vite only builds the popup/dashboard HTML entries).
 * - Generates placeholder icons if none exist yet.
 * - Copies manifest.json into dist/ so dist/ is the loadable unpacked extension.
 */
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, writeFile, access } from "node:fs/promises";
import zlib from "node:zlib";
import { resolve } from "node:path";

const esbuildBin = resolve("node_modules/.bin/esbuild");
const outDir = resolve("dist");

const BUNDLES = [
  { entry: "src/service-worker.ts", outfile: "dist/service-worker.js" },
  { entry: "src/content/content-main.ts", outfile: "dist/content-script.js" },
];

// --- Minimal PNG generation for placeholder icons (solid color squares) ---

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ 0xffffffff;
}

function makePng(size, r, g, b) {
  // Raw RGBA raster with per-scanline filter byte
  const row = Buffer.alloc(size * 4 + 1);
  for (let x = 0; x < size; x++) {
    row[1 + x * 4] = r;
    row[2 + x * 4] = g;
    row[3 + x * 4] = b;
    row[4 + x * 4] = 255;
  }
  const raw = Buffer.concat(Array.from({ length: size }, () => row));

  const chunks = [];
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const typeBuf = Buffer.from(type, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0);
    chunks.push(len, typeBuf, data, crc);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  chunk("IHDR", ihdr);
  chunk("IDAT", zlib.deflateSync(raw));
  chunk("IEND", Buffer.alloc(0));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ...chunks,
  ]);
}

async function fileExists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await mkdir(outDir, { recursive: true });

  // 1. Placeholder icons (only if missing — real icons can replace them)
  const icons = [
    ["icon-16.png", 16],
    ["icon-48.png", 48],
    ["icon-128.png", 128],
  ];
  for (const [name, size] of icons) {
    const iconPath = resolve(outDir, name);
    if (!(await fileExists(iconPath))) {
      await writeFile(iconPath, makePng(size, 19, 101, 192));
      console.log(`Generated placeholder ${name}`);
    }
  }

  // 2. Bundle service worker + content script with esbuild
  for (const { entry, outfile } of BUNDLES) {
    const entryPath = resolve(entry);
    if (!(await fileExists(entryPath))) {
      console.warn(`Entry not found, skipping: ${entry}`);
      continue;
    }
    execFileSync(
      esbuildBin,
      [
        entryPath,
        "--bundle",
        "--platform=browser",
        "--format=iife",
        "--charset=utf8",
        `--outfile=${resolve(outfile)}`,
      ],
      { stdio: "inherit" }
    );
    console.log(`Bundled ${outfile}`);
  }

  // 3. Copy manifest.json into dist (Chrome loads manifest from the unpacked root)
  if (await fileExists(resolve("manifest.json"))) {
    await copyFile(resolve("manifest.json"), resolve(outDir, "manifest.json"));
    console.log("Copied manifest.json to dist/");
  } else {
    console.warn("manifest.json not found at project root — skipping copy");
  }

  console.log("Build entries complete");
}

main().catch((err) => {
  console.error("Build failed:", err);
  process.exit(1);
});
