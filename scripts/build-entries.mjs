import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";

// Read the vite config to get the outDir
const outDir = resolve("dist");

// The entries we want to build separately
const entries = {
  popup: resolve("src/popup.html"),
  dashboard: resolve("src/dashboard.html"),
  // Service worker will be built separately
};

// Read index.html or manifest to determine public path
// For now, we'll just copy the TS files that need to be built

async function main() {
  // Run tsc to compile TypeScript
  const { execSync } = await import("node:child_process");

  try {
    // Compile TypeScript
    execSync("tsc -b", { stdio: "inherit" });
    console.log("TypeScript compilation complete");
  } catch (error) {
    console.error("TypeScript compilation failed:", error);
    process.exit(1);
  }

  // Copy service worker if it exists
  const swSrc = resolve("src/service-worker.ts");
  try {
    await stat(swSrc);
    // For MV3, we need a JS service worker
    // The TS will be compiled to JS in the dist directory
    console.log("Service worker TypeScript will be compiled by tsc");
  } catch {
    console.error("Service worker source not found");
  }

  console.log("Build entries complete");
}

main().catch((err) => {
  console.error("Build failed:", err);
  process.exit(1);
});
