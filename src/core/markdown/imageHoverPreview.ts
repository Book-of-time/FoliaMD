import { hoverTooltip, type EditorView, type Tooltip } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { resolveImageSrc } from "./livePreview";

interface DetectedImageLink {
  from: number;
  to: number;
  rawSrc: string;
  alt: string;
}

const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|webp|svg|bmp|ico|avif)(?:[?#][^\s'"<>)]*)?$/i;

function detectImageAtPos(lineFrom: number, text: string, pos: number): DetectedImageLink | null {
  const offset = pos - lineFrom;

  // 1) Markdown image: ![alt](src)
  const mdImgRe = /!\[([^\]]*)\]\(([^)\n]+)\)/g;
  let m: RegExpExecArray | null;
  while ((m = mdImgRe.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (offset >= start && offset <= end) {
      const rawSrc = m[2].trim().replace(/\s+"[^"]*"$/, "").replace(/^<|>$/g, "");
      return { from: lineFrom + start, to: lineFrom + end, rawSrc, alt: m[1].trim() };
    }
  }

  // 2) Obsidian wiki image: ![[file.png|alt]]
  const wikiImgRe = /!\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g;
  while ((m = wikiImgRe.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (offset >= start && offset <= end) {
      const rawSrc = m[1].trim();
      return { from: lineFrom + start, to: lineFrom + end, rawSrc, alt: (m[2] ?? rawSrc).trim() };
    }
  }

  // 3) HTML <img src="..." alt="...">
  const htmlImgRe = /<img\s+[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*\/?>/gi;
  while ((m = htmlImgRe.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (offset >= start && offset <= end) {
      const altM = /\balt\s*=\s*["']([^"']*)["']/i.exec(m[0]);
      return { from: lineFrom + start, to: lineFrom + end, rawSrc: m[1].trim(), alt: altM?.[1] ?? "" };
    }
  }

  // 4) Direct image URLs (e.g. YAML frontmatter `cover: 'https://.../pic.webp'` or plain links)
  const urlRe = /https?:\/\/[^\s'"<>)\]]+/gi;
  while ((m = urlRe.exec(text)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    if (offset >= start && offset <= end && IMAGE_EXT_RE.test(m[0])) {
      return { from: lineFrom + start, to: lineFrom + end, rawSrc: m[0], alt: "" };
    }
  }

  return null;
}

export function createImageHoverPreviewExtension(
  getNotePath: () => string | null,
  getEditMode: () => "live" | "source"
): Extension {
  return hoverTooltip(
    (view: EditorView, pos: number): Tooltip | null => {
      const line = view.state.doc.lineAt(pos);
      const found = detectImageAtPos(line.from, line.text, pos);
      if (!found || !found.rawSrc) return null;

      // In Live Preview mode, standard Markdown/HTML images (`![alt](url)`, `![[img]]`, `<img>`)
      // are already rendered inline right below the line even while editing, so only show the
      // floating hover card in Source Mode or on standalone direct image URLs (e.g. YAML frontmatter).
      const isSource = getEditMode() === "source";
      const isDirectUrl = /^https?:\/\//i.test(found.rawSrc) && !line.text.includes("![") && !/<img\b/i.test(line.text);
      if (!isSource && !isDirectUrl) {
        return null;
      }

      const resolvedSrc = resolveImageSrc(found.rawSrc, getNotePath());
      const label = found.alt || found.rawSrc.split(/[\\/]/).pop() || found.rawSrc;

      // Measure both the first character and the last character of the (potentially wrapped) link
      // so the preview card anchors strictly above the first visual line or below the last visual line.
      const lastCharPos = Math.max(found.from, found.to - 1);
      const startCoords = view.coordsAtPos(found.from);
      const endCoords = view.coordsAtPos(lastCharPos);
      const editorRect = view.dom.getBoundingClientRect();
      const spaceAbove = startCoords ? startCoords.top - editorRect.top : 0;
      const spaceBelow = endCoords ? editorRect.bottom - endCoords.bottom : 0;
      const placeAbove = spaceAbove >= 240 || spaceAbove >= spaceBelow;

      return {
        pos: placeAbove ? found.from : lastCharPos,
        end: placeAbove ? found.to : undefined,
        above: placeAbove,
        strictSide: true,
        create(targetView) {
          const dom = document.createElement("div");
          dom.className = "folia-img-hover-card";
          dom.style.pointerEvents = "none";

          const imgWrap = document.createElement("div");
          imgWrap.className = "folia-img-hover-stage";

          const status = document.createElement("div");
          status.className = "folia-img-hover-status";
          status.textContent = "加载预览中...";
          imgWrap.appendChild(status);

          const img = document.createElement("img");
          img.className = "folia-img-hover-img";
          img.alt = label;
          img.src = resolvedSrc;

          const meta = document.createElement("div");
          meta.className = "folia-img-hover-meta";
          const nameSpan = document.createElement("span");
          nameSpan.className = "folia-img-hover-name";
          nameSpan.textContent = label;
          const dimSpan = document.createElement("span");
          dimSpan.className = "folia-img-hover-dim";
          meta.appendChild(nameSpan);
          meta.appendChild(dimSpan);

          img.addEventListener("load", () => {
            status.remove();
            img.classList.add("is-loaded");
            if (img.naturalWidth > 0) {
              dimSpan.textContent = `${img.naturalWidth} × ${img.naturalHeight}`;
            }
            if (targetView.dom.isConnected) {
              targetView.requestMeasure();
            }
          });

          img.addEventListener("error", () => {
            img.remove();
            status.classList.add("is-error");
            status.textContent = "无法加载图片预览";
          });

          imgWrap.appendChild(img);
          dom.appendChild(imgWrap);
          dom.appendChild(meta);

          return {
            dom,
            offset: { x: 0, y: 8 },
          };
        },
      };
    },
    { hoverTime: 260 }
  );
}
