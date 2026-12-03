/**
 * Code-block-aware extractor and replacer for external http(s) images
 * inside Markdown documents (`![alt](url)` and `<img ... src="url">`).
 */

export interface RemoteImageMatch {
  kind: "markdown" | "html";
  /** Start offset of the raw URL token to replace (includes surrounding < > if wrappedInAngles) */
  replaceFrom: number;
  /** End offset of the raw URL token to replace (includes surrounding < > if wrappedInAngles) */
  replaceTo: number;
  /** Cleaned http(s) URL without angle brackets */
  url: string;
}

const HTTP_URL_RE = /^https?:\/\/[^\s<>"]+$/i;

function computeFencedLineMask(lines: string[]): boolean[] {
  const mask = new Array<boolean>(lines.length).fill(false);
  let fenceChar = "";
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trimStart();
    if (!fenceChar) {
      const m = /^(`{3,}|~{3,})/.exec(trimmed);
      if (m) {
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        mask[i] = true;
      }
    } else {
      mask[i] = true;
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(trimmed)) {
        fenceChar = "";
        fenceLen = 0;
      }
    }
  }
  return mask;
}

function findInlineCodeSpans(line: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === "`") {
      let len = 1;
      while (i + len < line.length && line[i + len] === "`") len++;
      const delim = "`".repeat(len);
      const closeIdx = line.indexOf(delim, i + len);
      if (closeIdx !== -1) {
        spans.push([i, closeIdx + len]);
        i = closeIdx + len;
        continue;
      }
      i += len;
      continue;
    }
    i++;
  }
  return spans;
}

function isInsideSpans(pos: number, spans: Array<[number, number]>): boolean {
  for (const [start, end] of spans) {
    if (pos >= start && pos < end) return true;
  }
  return false;
}

function scanMarkdownImagesOnLine(
  line: string,
  lineOffset: number,
  codeSpans: Array<[number, number]>,
  out: RemoteImageMatch[]
) {
  let i = 0;
  while (i < line.length - 4) {
    const startIdx = line.indexOf("![", i);
    if (startIdx === -1) break;
    if (isInsideSpans(startIdx, codeSpans)) {
      i = startIdx + 2;
      continue;
    }

    // Find matching `]` for alt text (handling escaped brackets)
    let j = startIdx + 2;
    let bracketDepth = 1;
    while (j < line.length && bracketDepth > 0) {
      if (line[j] === "\\" && j + 1 < line.length) {
        j += 2;
        continue;
      }
      if (line[j] === "[") bracketDepth++;
      else if (line[j] === "]") bracketDepth--;
      j++;
    }
    if (bracketDepth !== 0 || j >= line.length || line[j] !== "(") {
      i = startIdx + 2;
      continue;
    }

    // Inside `(` ... `)`
    let k = j + 1;
    while (k < line.length && /\s/.test(line[k])) k++;
    if (k >= line.length) break;

    if (line[k] === "<") {
      const closeAngle = line.indexOf(">", k + 1);
      if (closeAngle !== -1) {
        const innerUrl = line.slice(k + 1, closeAngle).trim();
        if (/^https?:\/\/\S/i.test(innerUrl)) {
          out.push({
            kind: "markdown",
            replaceFrom: lineOffset + k,
            replaceTo: lineOffset + closeAngle + 1,
            url: innerUrl,
          });
        }
        i = closeAngle + 1;
        continue;
      }
    }

    // Standard URL token up to whitespace or matching closing paren (supporting balanced parens)
    const urlStart = k;
    let parenDepth = 0;
    while (k < line.length) {
      const ch = line[k];
      if (/\s/.test(ch)) break;
      if (ch === "(") {
        parenDepth++;
      } else if (ch === ")") {
        if (parenDepth === 0) break;
        parenDepth--;
      }
      k++;
    }
    const urlEnd = k;
    const candidate = line.slice(urlStart, urlEnd);

    // Ensure there is a closing `)` on the line
    let closeParen = k;
    while (closeParen < line.length && line[closeParen] !== ")") closeParen++;
    if (closeParen < line.length && HTTP_URL_RE.test(candidate)) {
      out.push({
        kind: "markdown",
        replaceFrom: lineOffset + urlStart,
        replaceTo: lineOffset + urlEnd,
        url: candidate,
      });
      i = closeParen + 1;
      continue;
    }

    i = startIdx + 2;
  }
}

function scanHtmlImagesOnLine(
  line: string,
  lineOffset: number,
  codeSpans: Array<[number, number]>,
  out: RemoteImageMatch[]
) {
  const imgTagRe = /<img\b[^>]*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = imgTagRe.exec(line)) !== null) {
    if (isInsideSpans(tagMatch.index, codeSpans)) continue;
    const tagStr = tagMatch[0];
    const srcRe = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'=<>`]+))/i;
    const srcMatch = srcRe.exec(tagStr);
    if (!srcMatch) continue;

    const rawUrl = (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? "").trim();
    if (!/^https?:\/\/\S/i.test(rawUrl)) continue;

    const valIdxInSrc = srcMatch[0].indexOf(rawUrl);
    if (valIdxInSrc < 0) continue;
    const absStart = lineOffset + tagMatch.index + srcMatch.index + valIdxInSrc;
    const absEnd = absStart + rawUrl.length;

    out.push({
      kind: "html",
      replaceFrom: absStart,
      replaceTo: absEnd,
      url: rawUrl,
    });
  }
}

export function extractRemoteImageRefs(markdown: string): RemoteImageMatch[] {
  if (!markdown || !/https?:\/\//i.test(markdown)) return [];

  // Preserve exact offsets regardless of LF / CRLF
  const rawLines = markdown.split("\n");
  const cleanLines = rawLines.map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
  const fencedMask = computeFencedLineMask(cleanLines);

  const matches: RemoteImageMatch[] = [];
  let offset = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    if (!fencedMask[i] && /https?:\/\//i.test(rawLine)) {
      const cleanLine = cleanLines[i];
      const codeSpans = findInlineCodeSpans(cleanLine);
      scanMarkdownImagesOnLine(cleanLine, offset, codeSpans, matches);
      scanHtmlImagesOnLine(cleanLine, offset, codeSpans, matches);
    }
    offset += rawLine.length + 1;
  }

  matches.sort((a, b) => a.replaceFrom - b.replaceFrom);
  return matches;
}

export function listUniqueRemoteImageUrls(markdown: string): string[] {
  const refs = extractRemoteImageRefs(markdown);
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const r of refs) {
    if (!seen.has(r.url)) {
      seen.add(r.url);
      urls.push(r.url);
    }
  }
  return urls;
}

/**
 * Map each remote image URL in a Markdown document to its sorted 1-based line numbers.
 */
export function mapRemoteImageUrlsToLines(markdown: string): Map<string, number[]> {
  const refs = extractRemoteImageRefs(markdown);
  const result = new Map<string, number[]>();
  if (refs.length === 0) return result;

  // Precompute line start offsets once for O(log N) binary search per ref
  const lineStarts: number[] = [0];
  for (let i = 0; i < markdown.length; i++) {
    if (markdown.charCodeAt(i) === 10) {
      lineStarts.push(i + 1);
    }
  }

  const offsetToLine = (offset: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lineStarts[mid] <= offset) lo = mid + 1;
      else hi = mid - 1;
    }
    return Math.max(1, hi + 1);
  };

  for (const ref of refs) {
    const lineNo = offsetToLine(ref.replaceFrom);
    let arr = result.get(ref.url);
    if (!arr) {
      arr = [lineNo];
      result.set(ref.url, arr);
    } else if (arr[arr.length - 1] !== lineNo) {
      arr.push(lineNo);
    }
  }
  return result;
}

export function replaceRemoteImageUrls(
  markdown: string,
  urlToLocalPath: Map<string, string>
): { content: string; replacedCount: number } {
  if (urlToLocalPath.size === 0) return { content: markdown, replacedCount: 0 };

  const refs = extractRemoteImageRefs(markdown);
  if (refs.length === 0) return { content: markdown, replacedCount: 0 };

  let out = markdown;
  let replacedCount = 0;

  // Replace from back to front so offsets stay valid
  for (let i = refs.length - 1; i >= 0; i--) {
    const ref = refs[i];
    const localRel = urlToLocalPath.get(ref.url);
    if (!localRel) continue;

    const replacement =
      ref.kind === "markdown" && /[\s()]/.test(localRel) ? `<${localRel}>` : localRel;
    out = out.slice(0, ref.replaceFrom) + replacement + out.slice(ref.replaceTo);
    replacedCount++;
  }

  return { content: out, replacedCount };
}
