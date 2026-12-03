/**
 * Lightweight note template utilities:
 * - Placeholder rendering ({{title}}, {{date}}, {{time}}, {{datetime}}, {{folder}})
 * - Per-folder default template resolution with ancestor inheritance
 */

export const NO_TEMPLATE_SENTINEL = "__none__";

export interface NoteTemplateRenderContext {
  title: string;
  folder: string;
  now?: Date;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function renderNoteTemplate(rawTemplate: string, ctx: NoteTemplateRenderContext): string {
  const d = ctx.now ?? new Date();
  const dateStr = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const timeStr = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const datetimeStr = `${dateStr} ${timeStr}`;

  const values: Record<string, string> = {
    title: ctx.title,
    date: dateStr,
    time: timeStr,
    datetime: datetimeStr,
    folder: ctx.folder,
  };

  return rawTemplate.replace(/\{\{\s*(title|date|time|datetime|folder)\s*\}\}/gi, (_m, key: string) => {
    return values[key.toLowerCase()] ?? "";
  });
}

export function normalizeTemplateDirKey(dirPath: string): string {
  const norm = dirPath.replace(/\\/g, "/").replace(/\/+$/, "");
  // Case-insensitive normalization for Windows drive paths (e.g. D:/Notes -> d:/notes)
  if (/^[a-zA-Z]:/.test(norm)) {
    return norm.toLowerCase();
  }
  return norm;
}

/**
 * Resolve the effective default template filename for a target directory.
 * Walks upward through parent folders so setting a template on a parent folder
 * applies to its subfolders unless a subfolder explicitly overrides it
 * (including overriding with `NO_TEMPLATE_SENTINEL` to disable templates).
 */
export function resolveFolderTemplate(
  dirPath: string,
  folderTemplates: Record<string, string> | undefined
): string | null {
  if (!dirPath || !folderTemplates) return null;

  // Build normalized lookup map so legacy / mixed-slash keys still match
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(folderTemplates)) {
    if (!k) continue;
    map.set(normalizeTemplateDirKey(k), v);
  }
  if (map.size === 0) return null;

  let cur = normalizeTemplateDirKey(dirPath);
  for (let depth = 0; depth < 64 && cur; depth++) {
    if (map.has(cur)) {
      const bound = map.get(cur) ?? "";
      if (!bound || bound === NO_TEMPLATE_SENTINEL) return null;
      return bound;
    }
    const slashIdx = cur.lastIndexOf("/");
    if (slashIdx <= 0) break;
    const parent = cur.slice(0, slashIdx);
    // Stop at Windows drive root (e.g. "d:")
    if (/^[a-zA-Z]:$/.test(parent)) {
      if (map.has(parent)) {
        const bound = map.get(parent) ?? "";
        return !bound || bound === NO_TEMPLATE_SENTINEL ? null : bound;
      }
      break;
    }
    cur = parent;
  }
  return null;
}

/**
 * Extract the leaf folder name from a directory path.
 */
export function folderNameFromDirPath(dirPath: string): string {
  const clean = dirPath.replace(/\\/g, "/").replace(/\/+$/, "");
  return clean.split("/").pop() || "";
}
