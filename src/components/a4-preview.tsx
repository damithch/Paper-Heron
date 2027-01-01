"use client";
/**
 * Live A4 preview. It renders the same template component and CSS as the PDF, measures where each
 * entry falls, and splits the CV into A4 sheets the way Chromium does: an entry that doesn't fit
 * moves to the next page whole, and a heading moves with the entry under it.
 *
 * The preview's page count is a close estimate. "Check pages" asks the server for the real count
 * from the printed PDF.
 */
import "@fontsource/alegreya/400.css";
import "@fontsource/alegreya/400-italic.css";
import "@fontsource/alegreya/700.css";
import "@fontsource/alegreya/700-italic.css";
import { useLayoutEffect, useRef, useState } from "react";
import type { MasterCv } from "@/lib/master-cv-schema";
import { getTemplate, type RenderOptions } from "@/templates";

const PX_PER_MM = 96 / 25.4;

type Block = { top: number; bottom: number; heading: boolean };

/** Where each page starts, in px from the top of the CV. */
export function pageBreaks(blocks: Block[], pageHeight: number): number[] {
  const starts = [0];
  let start = 0;
  blocks.forEach((b, i) => {
    if (b.heading || b.bottom - start <= pageHeight) return;
    const prev = blocks[i - 1];
    let cut = prev?.heading && prev.top > start ? prev.top : b.top;
    if (cut <= start) cut = start + pageHeight; // a block taller than a page
    starts.push(cut);
    start = cut;
    while (b.bottom - start > pageHeight) {
      start += pageHeight;
      starts.push(start);
    }
  });
  return starts;
}

export function A4Preview({
  cv,
  templateKey,
  options,
  zoom = 1,
  onPages,
  photo,
}: {
  cv: MasterCv;
  templateKey: string;
  options?: RenderOptions;
  zoom?: number;
  onPages?: (pages: number) => void;
  photo?: string;
}) {
  const { settings, Component, css } = getTemplate(templateKey);
  const m = settings.marginsMm;
  const contentWidth = (210 - m.left - m.right) * PX_PER_MM;
  const pageHeight = (297 - m.top - m.bottom) * PX_PER_MM;
  const measureRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<{ starts: number[]; height: number }>({ starts: [0], height: pageHeight });

  useLayoutEffect(() => {
    let cancelled = false;
    const measure = () => {
      const root = measureRef.current?.querySelector<HTMLElement>(".ph-cv");
      if (!root || cancelled) return;
      const base = root.getBoundingClientRect().top;
      const blocks: Block[] = [...root.querySelectorAll<HTMLElement>("[data-block], [data-heading]")].map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top - base, bottom: r.bottom - base, heading: el.hasAttribute("data-heading") };
      });
      const starts = pageBreaks(blocks, pageHeight);
      setLayout({ starts, height: root.getBoundingClientRect().height });
      onPages?.(starts.length);
    };
    measure();
    document.fonts.ready.then(measure);
    return () => {
      cancelled = true;
    };
  }, [cv, options, templateKey, pageHeight, onPages, photo]);

  const pageCss = css(settings, options, false);
  return (
    <div>
      <style>{pageCss}</style>
      {/* Hidden copy at the printed width, used only for measuring. */}
      <div
        ref={measureRef}
        aria-hidden
        style={{ position: "absolute", left: -10000, top: 0, width: contentWidth, visibility: "hidden" }}
      >
        <Component cv={cv} settings={settings} options={options} photo={photo} />
      </div>
      <div style={{ zoom }} className="flex flex-col items-center gap-6">
        {layout.starts.map((start, i) => {
          const end = layout.starts[i + 1] ?? layout.height;
          return (
            <div key={i} className="relative">
              <div
                className="bg-white shadow-md ring-1 ring-zinc-200"
                style={{
                  width: "210mm",
                  height: "297mm",
                  padding: `${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm`,
                  overflow: "hidden",
                }}
              >
                <div style={{ height: Math.max(0, end - start), overflow: "hidden" }}>
                  <div style={{ transform: `translateY(${-start}px)` }}>
                    <Component cv={cv} settings={settings} options={options} photo={photo} />
                  </div>
                </div>
              </div>
              <span className="absolute -bottom-5 right-0 text-xs text-zinc-500">
                Page {i + 1} of {layout.starts.length}
                {i + 1 > settings.pageLimit ? " (over the limit)" : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
