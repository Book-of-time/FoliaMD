import { EditorView, type KeyBinding } from "@codemirror/view";
import {
  EditorSelection,
  EditorState,
  type Extension,
  type Text,
  type Transaction,
  type TransactionSpec,
} from "@codemirror/state";

export const MARKDOWN_SURROUND_PAIRS: Record<string, string> = {
  "*": "*",
  "_": "_",
  "~": "~",
  "`": "`",
  "=": "=",
  "+": "+",
  "^": "^",
  "$": "$",
  "(": ")",
  "[": "]",
  "{": "}",
  "<": ">",
  '"': '"',
  "'": "'",
  "（": "）",
  "【": "】",
  "《": "》",
  "“": "”",
  "‘": "’",
};

export function buildAutoSurroundTransaction(
  state: EditorState,
  inputText: string
): TransactionSpec | null {
  const close = MARKDOWN_SURROUND_PAIRS[inputText];
  if (!close) return null;
  if (!state.selection.ranges.some((r) => !r.empty)) return null;

  const open = inputText;
  const spec = state.changeByRange((range) => {
    if (range.empty) return { range };
    const selected = state.sliceDoc(range.from, range.to);
    return {
      changes: { from: range.from, to: range.to, insert: `${open}${selected}${close}` },
      range: EditorSelection.range(range.from + open.length, range.to + open.length),
    };
  });
  return { ...spec, userEvent: "input.type" };
}

export const markdownAutoSurroundExtension: Extension = EditorView.inputHandler.of(
  (view, from, to, text) => {
    if (view.composing || from === to) return false;
    const tr = buildAutoSurroundTransaction(view.state, text);
    if (!tr) return false;
    view.dispatch(tr);
    return true;
  }
);

export function toggleInlineWrap(view: EditorView, marker: string): boolean {
  const { state } = view;
  const len = marker.length;

  const spec = state.changeByRange((range) => {
    if (range.empty) {
      return {
        changes: { from: range.from, to: range.to, insert: `${marker}${marker}` },
        range: EditorSelection.cursor(range.from + len),
      };
    }

    const selected = state.sliceDoc(range.from, range.to);
    const before = state.sliceDoc(Math.max(0, range.from - len), range.from);
    const after = state.sliceDoc(range.to, Math.min(state.doc.length, range.to + len));

    if (before === marker && after === marker) {
      return {
        changes: [
          { from: range.from - len, to: range.from, insert: "" },
          { from: range.to, to: range.to + len, insert: "" },
        ],
        range: EditorSelection.range(range.from - len, range.to - len),
      };
    }
    if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= len * 2) {
      return {
        changes: { from: range.from, to: range.to, insert: selected.slice(len, -len) },
        range: EditorSelection.range(range.from, range.to - len * 2),
      };
    }
    return {
      changes: { from: range.from, to: range.to, insert: `${marker}${selected}${marker}` },
      range: EditorSelection.range(range.from + len, range.to + len),
    };
  });

  view.dispatch({ ...spec, userEvent: "input.format" });
  return true;
}

/**
 * Eclipse-style line deletion: removes every line touched by the selection(s).
 * Multi-line selections delete all covered lines; afterwards the cursor rests
 * at the very top of the deleted region.
 */
export function deleteSelectedLines(view: EditorView): boolean {
  const { state } = view;
  const doc = state.doc;
  const lineNumbers = new Set<number>();
  for (const range of state.selection.ranges) {
    const fromLine = doc.lineAt(Math.min(range.from, range.to)).number;
    const toLine = doc.lineAt(Math.max(range.from, range.to)).number;
    for (let ln = fromLine; ln <= toLine; ln++) lineNumbers.add(ln);
  }
  if (lineNumbers.size === 0) return false;

  const sorted = [...lineNumbers].sort((a, b) => a - b);
  const changes: Array<{ from: number; to: number; insert: string }> = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    const startLine = doc.line(sorted[i]);
    const endLine = doc.line(sorted[j]);
    if (endLine.to < doc.length) {
      // Remove the lines together with their following line break
      changes.push({ from: startLine.from, to: endLine.to + 1, insert: "" });
    } else if (startLine.from > 0) {
      // Doc-final block without trailing newline: eat the preceding line break instead
      changes.push({ from: doc.line(sorted[i] - 1).to, to: doc.length, insert: "" });
    } else {
      changes.push({ from: 0, to: doc.length, insert: "" });
    }
    i = j + 1;
  }

  // Pure deletions never occur before the topmost deleted line, so its start
  // position is unchanged in the resulting document.
  const cursorPos = doc.line(sorted[0]).from;
  view.dispatch({
    changes,
    selection: EditorSelection.cursor(cursorPos),
    userEvent: "delete",
  });
  return true;
}

/**
 * Eclipse-style duplicate lines: copies the current line or every selected line
 * and places the copy above (direction -1) or below (direction 1). The freshly
 * copied lines stay selected so the shortcut can be repeated immediately.
 */
export function duplicateLines(view: EditorView, direction: -1 | 1): boolean {
  const { state } = view;
  const doc = state.doc;
  let firstLineNo = doc.lineAt(state.selection.main.from).number;
  let lastLineNo = doc.lineAt(state.selection.main.to).number;
  for (const range of state.selection.ranges) {
    firstLineNo = Math.min(firstLineNo, doc.lineAt(Math.min(range.from, range.to)).number);
    lastLineNo = Math.max(lastLineNo, doc.lineAt(Math.max(range.from, range.to)).number);
  }
  const firstLine = doc.line(firstLineNo);
  const lastLine = doc.line(lastLineNo);
  const text = state.sliceDoc(firstLine.from, lastLine.to);

  const insertFrom = direction < 0 ? firstLine.from : lastLine.to;
  const insert = direction < 0 ? `${text}\n` : `\n${text}`;
  const selFrom = direction < 0 ? firstLine.from : lastLine.to + 1;

  view.dispatch({
    changes: { from: insertFrom, insert },
    selection: EditorSelection.range(selFrom, selFrom + text.length),
    userEvent: "input.copyline",
  });
  return true;
}

/**
 * Blank line insertion (Ctrl+Enter / Ctrl+Shift+Enter): creates an empty line
 * directly below (direction 1) or above (direction -1) the current line and
 * moves the cursor onto that new blank line, keeping the original column.
 */
export function insertBlankLine(view: EditorView, direction: -1 | 1): boolean {
  const { state } = view;
  if (state.selection.ranges.length === 0) return false;
  const spec = state.changeByRange((range) => {
    const line = state.doc.lineAt(direction < 0 ? Math.min(range.from, range.to) : Math.max(range.from, range.to));
    if (direction < 0) {
      // "\n" inserted at the line start: the new blank line begins at line.from
      return {
        changes: { from: line.from, insert: "\n" },
        range: EditorSelection.cursor(line.from),
      };
    }
    // "\n" inserted at the line end: the new blank line begins at line.to + 1
    return {
      changes: { from: line.to, insert: "\n" },
      range: EditorSelection.cursor(line.to + 1),
    };
  });
  view.dispatch({ ...spec, userEvent: "input.insertBlankLine" });
  return true;
}

function collapseToSingleCursor(view: EditorView): boolean {
  if (view.state.selection.ranges.length <= 1) return false;
  const main = view.state.selection.main;
  view.dispatch({ selection: EditorSelection.create([EditorSelection.cursor(main.head)]) });
  return true;
}

export const columnEditingKeymap: KeyBinding[] = [
  { key: "Escape", run: collapseToSingleCursor },
];

/**
 * Markdown wrap markers for the configurable editor formatting shortcuts
 * (ids: formatBold / formatItalic / formatUnderline / formatStrikethrough /
 * formatCode / formatHighlight). Dispatched from MarkdownEditor.vue via the
 * dynamic shortcut handler so users can rebind them in Settings.
 */
export const EDITOR_FORMAT_WRAPS: Record<string, string> = {
  formatBold: "**",
  formatItalic: "*",
  formatUnderline: "++",
  formatStrikethrough: "~~",
  formatCode: "`",
  formatHighlight: "==",
};

const ORDERED_LIST_RE = /^(\s*)(\d+)([.)])(?:\s|$)/;

function buildFencedMask(doc: Text): boolean[] {
  const mask = new Array<boolean>(doc.lines + 1).fill(false);
  let fenceChar = "";
  let fenceLen = 0;
  for (let i = 1; i <= doc.lines; i++) {
    const trimmed = doc.line(i).text.trimStart();
    if (!fenceChar) {
      const m = /^(`{3,}|~{3,})/.exec(trimmed);
      if (m) {
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        mask[i] = true;
      }
    } else {
      mask[i] = true;
      if (new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`).test(trimmed)) {
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  return mask;
}

function leadingIndentWidth(lineText: string): number {
  let width = 0;
  for (let i = 0; i < lineText.length; i++) {
    if (lineText[i] === " ") width += 1;
    else if (lineText[i] === "\t") width += 4;
    else break;
  }
  return width;
}

export function computeOrderedListRenumberChanges(
  tr: Transaction
): Array<{ from: number; to: number; insert: string }> {
  if (!tr.docChanged) return [];
  if (!tr.isUserEvent("delete") || tr.isUserEvent("undo") || tr.isUserEvent("redo")) {
    return [];
  }

  const startDoc = tr.startState.doc;
  const newDoc = tr.state.doc;
  const startFenceMask = buildFencedMask(startDoc);

  // Collect ordered-list markers that were removed or broken in the deletion
  interface AffectedGroup {
    indentWidth: number;
    delim: string;
    deletedMinNum: number;
    anchorLineB: number;
  }
  const affectedGroups = new Map<string, AffectedGroup>();

  tr.changes.iterChangedRanges((fromA, toA, fromB, toB) => {
    if (fromA >= toA) return;
    const firstLineA = startDoc.lineAt(fromA).number;
    const lastLineA = startDoc.lineAt(Math.max(fromA, toA - 1)).number;

    for (let ln = firstLineA; ln <= lastLineA; ln++) {
      if (startFenceMask[ln]) continue;
      const line = startDoc.line(ln);
      const m = ORDERED_LIST_RE.exec(line.text);
      if (!m) continue;

      const markerStart = line.from + m[1].length;
      const markerEnd = markerStart + m[2].length + m[3].length;
      // Trigger if the deletion touched the list marker itself or removed the whole line
      const touchedMarker = fromA < markerEnd && toA > markerStart;
      const deletedLineBreak = toA > line.to || (fromA <= line.from && toA >= line.to);
      if (!touchedMarker && !deletedLineBreak) continue;

      const indentWidth = leadingIndentWidth(m[1]);
      const delim = m[3];
      const num = parseInt(m[2], 10);
      const anchorPosB = Math.min(Math.max(0, fromB), newDoc.length);
      const anchorLineB = newDoc.lineAt(anchorPosB).number;
      const key = `${indentWidth}:${delim}`;
      const existing = affectedGroups.get(key);
      if (!existing) {
        affectedGroups.set(key, {
          indentWidth,
          delim,
          deletedMinNum: num,
          anchorLineB,
        });
      } else {
        existing.deletedMinNum = Math.min(existing.deletedMinNum, num);
      }
    }
    void toB;
  });

  if (affectedGroups.size === 0) return [];

  const newFenceMask = buildFencedMask(newDoc);
  const allChanges: Array<{ from: number; to: number; insert: string }> = [];
  const touchedRanges = new Set<number>();

  for (const group of affectedGroups.values()) {
    const { indentWidth, delim, deletedMinNum, anchorLineB } = group;

    // Find the start of the contiguous list block by scanning upward from anchorLineB
    let startScan = anchorLineB;
    let consecutiveBlanks = 0;
    for (let ln = anchorLineB; ln >= 1; ln--) {
      if (newFenceMask[ln]) break;
      const text = newDoc.line(ln).text;
      if (text.trim() === "") {
        consecutiveBlanks++;
        if (consecutiveBlanks > 1) break;
        continue;
      }
      consecutiveBlanks = 0;
      const ind = leadingIndentWidth(text);
      if (ind < indentWidth) break;
      if (ind === indentWidth) {
        const m = ORDERED_LIST_RE.exec(text);
        if (m && m[3] === delim) {
          startScan = ln;
        } else {
          if (ln < anchorLineB) break;
        }
      }
    }

    // Collect all sibling items at `indentWidth` & `delim` walking downward from startScan
    const items: Array<{ lineNum: number; numFrom: number; numTo: number; currentNum: number }> = [];
    consecutiveBlanks = 0;
    for (let ln = startScan; ln <= newDoc.lines; ln++) {
      if (newFenceMask[ln]) break;
      const line = newDoc.line(ln);
      if (line.text.trim() === "") {
        consecutiveBlanks++;
        if (consecutiveBlanks > 1) break;
        continue;
      }
      consecutiveBlanks = 0;
      const ind = leadingIndentWidth(line.text);
      if (ind < indentWidth) break;
      if (ind === indentWidth) {
        const m = ORDERED_LIST_RE.exec(line.text);
        if (m && m[3] === delim) {
          const numFrom = line.from + m[1].length;
          const numTo = numFrom + m[2].length;
          items.push({
            lineNum: ln,
            numFrom,
            numTo,
            currentNum: parseInt(m[2], 10),
          });
        } else if (ln > anchorLineB || items.length > 0) {
          break;
        }
      }
    }

    if (items.length === 0) continue;

    // If the first item (e.g. `1.`) was deleted and the remaining first item is `2.`, renumber from `1`
    const firstNum = items[0].currentNum;
    const baseNum = deletedMinNum < firstNum ? deletedMinNum : firstNum;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const expected = baseNum + i;
      if (item.currentNum !== expected && !touchedRanges.has(item.numFrom)) {
        touchedRanges.add(item.numFrom);
        allChanges.push({
          from: item.numFrom,
          to: item.numTo,
          insert: String(expected),
        });
      }
    }
  }

  allChanges.sort((a, b) => a.from - b.from);
  return allChanges;
}

export const orderedListAutoRenumberExtension: Extension = EditorState.transactionFilter.of(
  (tr) => {
    const renumberChanges = computeOrderedListRenumberChanges(tr);
    if (renumberChanges.length === 0) return tr;
    return [tr, { changes: renumberChanges, sequential: true }];
  }
);
