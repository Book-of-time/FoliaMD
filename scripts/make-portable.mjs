// Build a portable (installer-free) FoliaMD locally, mirroring the CI
// "Package and upload Windows Portable ZIP" step in release.yml.
//
// Usage:
//   npm run build:portable            full build + stage
//   node scripts/make-portable.mjs --skip-build   re-stage from an existing release build
//
// Output: FoliaMD_<version>_x64-portable/ next to package.json, containing
// FoliaMD.exe + fmd.exe + portable.txt marker + LICENSE (+ WebView2Loader.dll
// when present). The portable.txt marker makes the app store config, history,
// recovery drafts and WebView2 data in ./data next to the exe instead of %APPDATA%.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = path.join(root, "src-tauri", "target", "release");

if (!process.argv.includes("--skip-build")) {
  console.log("Building release binary (tauri build --no-bundle)...");
  const result = spawnSync("npx", ["tauri", "build", "--no-bundle"], {
    cwd: root,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const foliaExe = path.join(releaseDir, "folia.exe");
if (!existsSync(foliaExe)) {
  console.error(`error: ${foliaExe} not found. Run "npm run build:portable" first.`);
  process.exit(1);
}
const fmdExe = path.join(releaseDir, "fmd.exe");
if (!existsSync(fmdExe)) {
  console.error(`error: ${fmdExe} not found. Run "npm run build:portable" first.`);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const stageDir = path.join(root, `FoliaMD_${pkg.version}_x64-portable`);

rmSync(stageDir, { recursive: true, force: true });
mkdirSync(stageDir, { recursive: true });

copyFileSync(foliaExe, path.join(stageDir, "FoliaMD.exe"));
copyFileSync(fmdExe, path.join(stageDir, "fmd.exe"));
copyFileSync(path.join(root, "LICENSE"), path.join(stageDir, "LICENSE"));
writeFileSync(
  path.join(stageDir, "portable.txt"),
  "FoliaMD Portable Mode Marker\r\nKeep this file next to FoliaMD.exe to store configuration, history, and WebView2 data in ./data instead of %APPDATA%\\FoliaMD.",
  "utf8",
);
const webviewLoader = path.join(releaseDir, "WebView2Loader.dll");
if (existsSync(webviewLoader)) {
  copyFileSync(webviewLoader, path.join(stageDir, "WebView2Loader.dll"));
}

console.log(`Portable build staged at: ${stageDir}`);
