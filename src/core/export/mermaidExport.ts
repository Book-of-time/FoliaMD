import { ipc, isTauriRuntime } from "@/core/ipc/client";
import { t } from "@/core/i18n";

export interface PreparedMermaidSvg {
  svgString: string;
  width: number;
  height: number;
  backgroundColor: string;
}

export function getActiveMermaidExportBg(): string {
  if (typeof document === "undefined") return "#ffffff";
  const styles = getComputedStyle(document.documentElement);
  return (
    styles.getPropertyValue("--bg-surface").trim() ||
    styles.getPropertyValue("--bg-base").trim() ||
    (document.documentElement.dataset.themeMode === "dark" ? "#1e1f26" : "#ffffff")
  );
}

/**
 * Pure helper to parse width/height from an SVG's viewBox attribute.
 */
export function parseSvgViewBoxDimensions(viewBox: string | null): { width: number; height: number } | null {
  if (!viewBox) return null;
  const parts = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2] > 0 && parts[3] > 0) {
    return { width: parts[2], height: parts[3] };
  }
  return null;
}

/**
 * Normalize a raw SVG string by ensuring xmlns, explicit pixel dimensions,
 * and an optional background fill rect so exported SVG/PNG stays readable in any viewer.
 */
export function prepareMermaidSvgString(
  rawSvg: string,
  fallbackWidth: number,
  fallbackHeight: number,
  backgroundColor: string
): PreparedMermaidSvg {
  const vbMatch = /\bviewBox\s*=\s*["']([^"']+)["']/i.exec(rawSvg);
  const vbDims = parseSvgViewBoxDimensions(vbMatch?.[1] ?? null);
  const width = Math.max(1, Math.ceil(vbDims?.width ?? fallbackWidth));
  const height = Math.max(1, Math.ceil(vbDims?.height ?? fallbackHeight));

  let svg = rawSvg.trim();
  if (!/\bxmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/\bxmlns:xlink\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
  }

  // Ensure explicit width/height attributes on root <svg> so Canvas & standalone viewers size it cleanly
  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let cleaned = attrs
      .replace(/\s*\bwidth\s*=\s*["'][^"']*["']/gi, "")
      .replace(/\s*\bheight\s*=\s*["'][^"']*["']/gi, "");
    if (!/\bviewBox\s*=/i.test(cleaned)) {
      cleaned += ` viewBox="0 0 ${width} ${height}"`;
    }
    return `<svg${cleaned} width="${width}" height="${height}">`;
  });

  // Inject background rect right after the opening <svg ...> tag
  if (backgroundColor) {
    const safeBg = backgroundColor.replace(/["<>]/g, "");
    const vbOrigin = vbMatch?.[1]?.trim().split(/[\s,]+/) ?? ["0", "0"];
    const x = Number.isFinite(Number(vbOrigin[0])) ? vbOrigin[0] : "0";
    const y = Number.isFinite(Number(vbOrigin[1])) ? vbOrigin[1] : "0";
    svg = svg.replace(
      /(<svg\b[^>]*>)/i,
      `$1<rect x="${x}" y="${y}" width="100%" height="100%" fill="${safeBg}"/>`
    );
  }

  return { svgString: svg, width, height, backgroundColor };
}

export function serializeMermaidSvg(svgEl: SVGSVGElement): PreparedMermaidSvg {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.style.maxWidth = "";
  clone.style.height = "";
  const rect = svgEl.getBoundingClientRect();
  const raw = new XMLSerializer().serializeToString(clone);
  return prepareMermaidSvgString(
    raw,
    rect.width > 0 ? rect.width : 800,
    rect.height > 0 ? rect.height : 450,
    getActiveMermaidExportBg()
  );
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function svgToPngDataUrl(
  prepared: PreparedMermaidSvg,
  scale = 2,
  padding = 24
): Promise<string> {
  const dataUri = `data:image/svg+xml;base64,${utf8ToBase64(prepared.svgString)}`;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("SVG 图像加载失败"));
    el.src = dataUri;
  });

  const totalW = Math.ceil((prepared.width + padding * 2) * scale);
  const totalH = Math.ceil((prepared.height + padding * 2) * scale);
  const canvas = document.createElement("canvas");
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 Canvas 绘图上下文");

  ctx.fillStyle = prepared.backgroundColor || "#ffffff";
  ctx.fillRect(0, 0, totalW, totalH);
  ctx.scale(scale, scale);
  ctx.drawImage(img, padding, padding, prepared.width, prepared.height);

  return canvas.toDataURL("image/png");
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveMermaidSvgAsFile(
  svgEl: SVGSVGElement,
  format: "png" | "svg"
): Promise<"saved" | "cancelled"> {
  const prepared = serializeMermaidSvg(svgEl);
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const defaultName = `mermaid-${stamp}.${format}`;

  if (!isTauriRuntime()) {
    if (format === "svg") {
      triggerBrowserDownload(new Blob([prepared.svgString], { type: "image/svg+xml;charset=utf-8" }), defaultName);
    } else {
      const pngDataUrl = await svgToPngDataUrl(prepared, 2, 24);
      const res = await fetch(pngDataUrl);
      triggerBrowserDownload(await res.blob(), defaultName);
    }
    return "saved";
  }

  const targetPath = await ipc.pickSaveImageDialog(defaultName, format);
  if (!targetPath) return "cancelled";

  if (format === "svg") {
    await ipc.exportHtmlFile(targetPath, prepared.svgString);
  } else {
    const pngDataUrl = await svgToPngDataUrl(prepared, 2, 24);
    await ipc.saveBinaryFile(targetPath, pngDataUrl);
  }
  return "saved";
}

export function attachMermaidExportToolbar(
  container: HTMLElement,
  getSvg: () => SVGSVGElement | null
): void {
  const existing = container.querySelector(".folia-mermaid-actions");
  if (existing) existing.remove();

  const bar = document.createElement("div");
  bar.className = "folia-mermaid-actions";

  const makeBtn = (format: "png" | "svg", label: string, tipKey: "editor.mermaidSavePngTip" | "editor.mermaidSaveSvgTip") => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "folia-mermaid-btn";
    btn.textContent = label;
    btn.title = t(tipKey);
    btn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const svg = getSvg();
      if (!svg) return;
      btn.disabled = true;
      void saveMermaidSvgAsFile(svg, format)
        .then((res) => {
          if (res === "saved") {
            const orig = btn.textContent;
            btn.textContent = "✓";
            btn.classList.add("is-ok");
            setTimeout(() => {
              btn.textContent = orig;
              btn.classList.remove("is-ok");
            }, 1400);
          }
        })
        .catch((err) => {
          console.warn("[Folia] Mermaid export failed:", err);
          const orig = btn.textContent;
          btn.textContent = "!";
          setTimeout(() => {
            btn.textContent = orig;
          }, 1600);
        })
        .finally(() => {
          btn.disabled = false;
        });
    });
    return btn;
  };

  bar.appendChild(makeBtn("png", "PNG", "editor.mermaidSavePngTip"));
  bar.appendChild(makeBtn("svg", "SVG", "editor.mermaidSaveSvgTip"));
  container.appendChild(bar);
}
