// Export helpers for deliverables and the launch report.
// PDF: the browser's print engine renders <PrintDoc> (a print-only copy outside #root, see the print
// rules in tokens.css), so the PDF has real, selectable text and needs no extra dependency.
// Download: agent files live on a separate origin, where <a download> is ignored, so fetch the file
// (the files server allows CORS) and save it from a blob URL under its real name.
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** Open the print dialog; `name` becomes the suggested file name for "Save as PDF". */
export function printAsPdf(name: string) {
  const prev = document.title;
  document.title = name.replace(/[\\/:*?"<>|]+/g, "-");
  window.addEventListener("afterprint", () => (document.title = prev), { once: true });
  window.print();
}

export async function downloadFile(url: string, filename: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const href = URL.createObjectURL(await r.blob());
  const link = Object.assign(document.createElement("a"), { href, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export const longDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });

/** Print-only document: hidden on screen, the only thing printed while it's mounted. */
export function PrintDoc({ kicker, title, meta, children }: { kicker: string; title: string; meta?: ReactNode; children: ReactNode }) {
  return createPortal(
    <div className="print-doc">
      <header className="print-head">
        <div className="print-kicker">{kicker}</div>
        <h1>{title}</h1>
        {meta && <p>{meta}</p>}
      </header>
      <div className="print-body">{children}</div>
      <footer className="print-foot">Prepared with Corp City</footer>
    </div>,
    document.body,
  );
}
