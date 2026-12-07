#!/usr/bin/env node
/**
 * Extract the current version's release notes from CHANGELOG.md and render
 * the full GitHub Release body for .github/workflows/release.yml.
 *
 * Usage:
 *   node scripts/generate-release-notes.mjs                   # print to stdout
 *   node scripts/generate-release-notes.mjs --version 0.1.1   # preview a specific version
 *   node scripts/generate-release-notes.mjs --github-output   # write to $GITHUB_OUTPUT
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const VERSION_HEADING_RE = /^##\s+\[?v?([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)\]?(?:\s|$)/;

export function readProjectVersion(root = repoRoot) {
  const tauriConfPath = path.join(root, "src-tauri", "tauri.conf.json");
  if (fs.existsSync(tauriConfPath)) {
    const conf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8"));
    if (conf?.version) return String(conf.version).replace(/^v/i, "").trim();
  }
  const pkgPath = path.join(root, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  return String(pkg.version).replace(/^v/i, "").trim();
}

export function extractChangelogSection(changelogMarkdown, targetVersion) {
  const normalizedTarget = String(targetVersion).replace(/^v/i, "").trim();
  const lines = changelogMarkdown.replace(/\r\n/g, "\n").split("\n");

  const sections = [];
  let inFence = false;
  let current = null;

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
    }
    if (!inFence) {
      const m = line.match(VERSION_HEADING_RE);
      if (m) {
        if (current) sections.push(current);
        current = { version: m[1], lines: [] };
        continue;
      }
      if (/^##\s+/.test(line) && current) {
        sections.push(current);
        current = null;
        continue;
      }
    }
    if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);

  let matched = sections.find((s) => s.version === normalizedTarget);
  let fallbackUsed = false;
  if (!matched && sections.length > 0) {
    matched = sections[0];
    fallbackUsed = true;
  }

  if (!matched) {
    return {
      version: normalizedTarget,
      content: "- 本次更新详情请见仓库 [CHANGELOG.md](https://github.com/Book-of-time/FoliaMD/blob/main/CHANGELOG.md)。",
      fallbackUsed: true,
    };
  }

  // Trim leading/trailing blank lines and trailing horizontal rules (--- / *** / ___)
  const bodyLines = [...matched.lines];
  while (bodyLines.length > 0 && bodyLines[0].trim() === "") {
    bodyLines.shift();
  }
  while (
    bodyLines.length > 0 &&
    (bodyLines[bodyLines.length - 1].trim() === "" ||
      /^\s*([-*_])\1{2,}\s*$/.test(bodyLines[bodyLines.length - 1]))
  ) {
    bodyLines.pop();
  }

  // Demote `### ` headings to `#### ` so they nest cleanly under `### 本次更新要点`
  let fence = false;
  const formatted = bodyLines
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      if (!fence && /^###\s+/.test(line)) {
        return "#" + line;
      }
      return line;
    })
    .join("\n");

  return {
    version: matched.version,
    content: formatted,
    fallbackUsed,
  };
}

export function buildReleaseBody(version, changelogContent) {
  const cleanVer = String(version).replace(/^v/i, "").trim();
  return [
    `## FoliaMD v${cleanVer}`,
    "",
    "轻量简洁、零隐藏数据库的跨平台 Markdown 笔记工作台。",
    "",
    `### 本次更新要点 (v${cleanVer})`,
    "",
    changelogContent,
    "",
    "完整更新记录见仓库 [CHANGELOG.md](https://github.com/Book-of-time/FoliaMD/blob/main/CHANGELOG.md)。",
    "",
    "### 下载说明",
    "- **Windows (x64)**：",
    `  - 便携版（免安装解压即用，配置与 WebView2 缓存全部保存在程序目录 \`data/\`）：下载 \`FoliaMD_${cleanVer}_x64-portable.zip\``,
    "  - 安装版：下载 `.exe`（NSIS 安装包）或 `.msi`",
    "  > FoliaMD.exe 同级目录有 portable.txt：启用便携模式，自动在 .exe 同级生成并读写 data/",
    "  > FoliaMD.exe 同级目录没有 portable.txt：自动读写 %APPDATA%\\FoliaMD",
    "- **macOS**：Apple Silicon（M1/M2/M3/M4）下载 `aarch64.dmg`；Intel 芯片下载 `x64.dmg`",
    "",
    "  🍎 **macOS 用户（解决“无法打开”或“已损坏”提示）**：",
    "  由于开源个人应用未购买苹果开发者证书进行付费代码公证，首次下载打开时 macOS 的 Gatekeeper 安全机制可能会拦截并提示 *“无法打开，因为无法验证开发者”* 或 *“已损坏，请移至废纸篓”*。**请放心，软件完全开源无害，只需通过以下任意一种方式解除拦截即可永久正常运行：**",
    "  - **方法 1（图形界面放行，推荐）**：打开 Mac **「系统设置」** -> **「隐私与安全性」**，滑到最下方“安全性”一栏，点击 **「仍要打开」 (Open Anyway)** 并输入开机密码即可；",
    "  - **方法 2（终端一行命令解除隔离）**：将应用拖入“应用程序”文件夹后，打开终端执行：",
    "    ```bash",
    "    sudo xattr -cr /Applications/FoliaMD.app",
    "    ```",
    "",
    "- **Linux (x64)**：下载 `.AppImage`、`.deb` 或 `.rpm`",
    "",
    "### 开源信息",
    "- 作者：harry ([mianao.info](https://mianao.info))",
    "- 协议：GPLv3",
  ].join("\n");
}

function main() {
  const args = process.argv.slice(2);
  let targetVersion = null;
  let writeGithubOutput = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--version" && args[i + 1]) {
      targetVersion = args[++i];
    } else if (args[i] === "--github-output") {
      writeGithubOutput = true;
    }
  }

  const version = (targetVersion || readProjectVersion(repoRoot)).replace(/^v/i, "").trim();
  const changelogPath = path.join(repoRoot, "CHANGELOG.md");
  const changelogText = fs.existsSync(changelogPath)
    ? fs.readFileSync(changelogPath, "utf8")
    : "";

  const extracted = extractChangelogSection(changelogText, version);
  if (extracted.fallbackUsed) {
    console.warn(
      `[release-notes] Warning: CHANGELOG.md has no exact "## v${version}" section; fell back to v${extracted.version}.`
    );
  }

  const body = buildReleaseBody(version, extracted.content);

  if (writeGithubOutput) {
    const outFile = process.env.GITHUB_OUTPUT;
    if (!outFile) {
      throw new Error("GITHUB_OUTPUT environment variable is not set.");
    }
    const delim = `EOF_RELEASE_NOTES_${crypto.randomUUID().replace(/-/g, "")}`;
    fs.appendFileSync(
      outFile,
      `version=${version}\nbody<<${delim}\n${body}\n${delim}\n`,
      "utf8"
    );
    console.log(`[release-notes] Generated release notes for v${version} (${body.length} chars).`);
  } else {
    process.stdout.write(body + "\n");
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
