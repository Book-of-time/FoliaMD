import { isMacPlatform } from "@/core/ipc/client";
import { t, type MessageKey } from "@/core/i18n";

export interface ShortcutBinding {
  id: string;
  label: string;
  combo: string; // e.g. "Mod+S", "Mod+Shift+F"
  /** "editor" bindings are only dispatched inside the CodeMirror editor, so the
   *  global keydown layer must skip them (prevents swallowing keys elsewhere). */
  scope?: "editor";
}

export function getShortcutLabel(id: string): string {
  return t(`shortcuts.${id}` as MessageKey);
}

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  { id: "save", label: "保存当前文件", combo: "Mod+S" },
  { id: "newNote", label: "新建笔记", combo: "Mod+N" },
  { id: "openExternalFile", label: "打开外部文件", combo: "Mod+O" },
  { id: "closeTab", label: "关闭当前标签页", combo: "Mod+W" },
  { id: "find", label: "在当前文档中查找", combo: "Mod+F" },
  { id: "replace", label: "在当前文档中替换", combo: "Mod+H" },
  { id: "quickOpen", label: "快速打开文件", combo: "Mod+P" },
  { id: "openFolderJump", label: "打开目录速跳", combo: "Mod+Shift+J" },
  { id: "globalSearch", label: "聚焦文件过滤 / 全库搜索", combo: "Mod+Shift+F" },
  { id: "toggleMode", label: "切换源码 / 实时预览", combo: "Mod+Shift+L" },
  { id: "toggleSidebar", label: "显示 / 隐藏左侧文件栏", combo: "Mod+Shift+B" },
  { id: "toggleOutline", label: "显示 / 隐藏目录大纲", combo: "Mod+Shift+O" },
  { id: "toggleMinimap", label: "显示 / 隐藏右侧缩略图", combo: "Mod+Shift+M" },
  { id: "toggleAttachments", label: "显示 / 隐藏底部附件栏", combo: "Mod+Shift+A" },
  { id: "openHistory", label: "打开版本历史", combo: "Mod+Alt+H" },
  { id: "downloadRemoteImages", label: "下载文档外部网络图片", combo: "" },
  { id: "toggleTheme", label: "切换浅色 / 深色模式", combo: "" },
  { id: "splitRight", label: "左右分屏", combo: "Mod+\\" },
  { id: "splitDown", label: "上下分屏", combo: "Mod+Shift+\\" },
  { id: "openSettings", label: "打开设置", combo: "Mod+," },
  { id: "exportHtml", label: "导出为 HTML", combo: "Mod+Shift+E" },
  { id: "exportPdf", label: "打印 / 导出为 PDF", combo: "Mod+Shift+P" },
  { id: "exportWord", label: "导出为 Word (.doc)", combo: "" },
  // Eclipse-style editor line-editing shortcuts (dispatched inside the editor only)
  { id: "deleteLine", label: "删除当前行 / 选中行", combo: "Mod+D", scope: "editor" },
  { id: "copyLineUp", label: "向上复制当前行 / 选中行", combo: "Mod+Alt+ArrowUp", scope: "editor" },
  { id: "copyLineDown", label: "向下复制当前行 / 选中行", combo: "Mod+Alt+ArrowDown", scope: "editor" },
  { id: "insertLineBelow", label: "在下方新增一行空行", combo: "Mod+Enter", scope: "editor" },
  { id: "insertLineBelowShiftEnter", label: "在下方新增一行空行（Shift+Enter）", combo: "Shift+Enter", scope: "editor" },
  { id: "insertLineAbove", label: "在上方新增一行空行", combo: "Mod+Shift+Enter", scope: "editor" },
  // Markdown formatting shortcuts (dispatched inside a Markdown editor only)
  { id: "formatBold", label: "加粗选中文字", combo: "Mod+B", scope: "editor" },
  { id: "formatItalic", label: "斜体选中文字", combo: "Mod+I", scope: "editor" },
  { id: "formatUnderline", label: "下划线包裹选中文字", combo: "Mod+U", scope: "editor" },
  { id: "formatStrikethrough", label: "删除线包裹选中文字", combo: "Mod+Shift+X", scope: "editor" },
  { id: "formatCode", label: "行内代码包裹选中文字", combo: "Mod+E", scope: "editor" },
  { id: "formatHighlight", label: "高亮包裹选中文字", combo: "Mod+Shift+H", scope: "editor" },
];

export function getEffectiveShortcuts(customMap?: Record<string, string>): ShortcutBinding[] {
  if (!customMap) return DEFAULT_SHORTCUTS;
  return DEFAULT_SHORTCUTS.map((item) => ({
    ...item,
    combo: customMap[item.id] ?? item.combo,
  }));
}

export function formatComboForPlatform(combo: string): string {
  if (!combo) return t("settings.shortcutUnbound");
  const mac = isMacPlatform();
  return combo
    .replace(/Mod/g, mac ? "⌘" : "Ctrl")
    .replace(/Shift/g, mac ? "⇧" : "Shift")
    .replace(/Alt/g, mac ? "⌥" : "Alt");
}

/**
 * Convert a KeyboardEvent into a normalized cross-platform combo string (e.g. "Mod+Shift+K").
 * Returns null if only modifier keys were pressed.
 */
export function eventToCombo(e: KeyboardEvent): string | null {
  const key = e.key;
  if (["Control", "Meta", "Shift", "Alt", "OS", "Dead", "Process"].includes(key)) {
    return null;
  }

  const mac = isMacPlatform();
  const hasMod = mac ? e.metaKey : e.ctrlKey;
  const parts: string[] = [];
  if (hasMod) parts.push("Mod");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");

  let normalizedKey = key;
  if (key === " ") normalizedKey = "Space";
  else if (key.length === 1) normalizedKey = key.toUpperCase();
  else if (key === "|") normalizedKey = "\\";
  else if (key === "<") normalizedKey = ",";

  parts.push(normalizedKey);
  return parts.join("+");
}

export function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo || !combo.trim()) return false;
  const parts = combo.split("+").map((p) => p.trim().toLowerCase());
  const mac = isMacPlatform();
  const needMod = parts.includes("mod");
  const needShift = parts.includes("shift");
  const needAlt = parts.includes("alt");
  const mainKey = parts.find((p) => !["mod", "shift", "alt", "ctrl", "meta"].includes(p));
  if (!mainKey) return false;

  const hasMod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (needMod !== hasMod) return false;
  if (needShift !== e.shiftKey) return false;
  if (needAlt !== e.altKey) return false;

  const pressed = e.key.toLowerCase();
  if (mainKey === "space" && pressed === " ") return true;
  if (mainKey === "\\" && (pressed === "\\" || pressed === "|")) return true;
  if (mainKey === "," && (pressed === "," || pressed === "<")) return true;
  return pressed === mainKey;
}

/**
 * Returns true if a keyboard event would trigger an unwanted WebView2 / Chromium
 * native browser UI action (such as Edge's built-in Find bar on Ctrl+G / F3,
 * Caret Browsing popup on F7, View Source on Ctrl+U, Downloads on Ctrl+J,
 * Open File on Ctrl+O, History navigation on Alt+Left/Right, or page reload on F5/Ctrl+R).
 */
export function shouldBlockNativeBrowserShortcut(
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">,
  isDesktopApp: boolean
): boolean {
  const key = e.key;
  const keyLower = key.toLowerCase();
  const hasMod = e.ctrlKey || e.metaKey;

  // Function keys that trigger browser-native dialogs or page reloads
  if (!hasMod && !e.altKey) {
    if (key === "F3" || key === "F7") return true;
    if (isDesktopApp && key === "F5") return true;
  }

  // Alt+Left / Alt+Right browser history navigation
  if (e.altKey && !hasMod && !e.shiftKey && (key === "ArrowLeft" || key === "ArrowRight")) {
    return true;
  }

  // Ctrl/Cmd + <key> browser-only shortcuts (never blocks C/V/X/A/Z/Y/B/I/D/K)
  if (hasMod && !e.altKey) {
    if (!e.shiftKey) {
      if (["f", "g", "h", "j", "l", "o", "p", "s", "t", "u"].includes(keyLower)) {
        return true;
      }
      if (isDesktopApp && keyLower === "r") {
        return true;
      }
    } else {
      // Ctrl+Shift+G (Find prev), Ctrl+Shift+T (Reopen browser tab), Ctrl+Shift+R (Hard reload)
      if (["g", "t"].includes(keyLower)) return true;
      if (isDesktopApp && keyLower === "r") return true;
    }
  }

  return false;
}
