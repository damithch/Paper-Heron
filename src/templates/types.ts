/**
 * Shared types for CV templates. A template is a React component plus its settings.
 * The editor preview and the PDF renderer use the same component and the same CSS,
 * so what you see in the editor is what Chromium prints.
 */
import type { MasterCv } from "@/lib/master-cv-schema";

export type MarginsMm = { top: number; right: number; bottom: number; left: number };

export type TemplateSettings = {
  key: string;
  name: string;
  /** Hard page limit. A CV from this template never goes past it. */
  pageLimit: number;
  marginsMm: MarginsMm;
  /** Body text size in points. Trimming never goes below it. */
  fontSizePt: number;
  font: string;
  accent: string;
  /**
   * Spacing steps the trim order may use, from normal (1) down to the tightest allowed.
   * Only gaps and line height change; the text size stays the same.
   */
  spacingSteps: number[];
  /** "paragraph" joins a project's lines into one paragraph; "bullets" lists them. */
  projectStyle: "paragraph" | "bullets";
};

/** What the trim order changes. The same options drive the preview and the PDF. */
export type RenderOptions = {
  /** Bullet ids to leave out. */
  hidden?: string[];
  /** Bullet ids to print with their short wording. */
  short?: string[];
  /** Index into the template's spacingSteps. 0 is normal spacing. */
  spacingStep?: number;
  /** Leave out the References section. Off by default. */
  hideReferences?: boolean;
};

export type TemplateProps = {
  cv: MasterCv;
  settings: TemplateSettings;
  options?: RenderOptions;
  /** The owner's photo as a data: URL. Shown top right when the template has a photo spot. */
  photo?: string;
};
