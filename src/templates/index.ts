/** Every template Paper Heron can print. Phase 2 has one; Phase 6 adds more. */
import type { ComponentType } from "react";
import { HeronClassic, heronClassic, heronClassicCss } from "./heron-classic";
import type { RenderOptions, TemplateProps, TemplateSettings } from "./types";

export type Template = {
  settings: TemplateSettings;
  Component: ComponentType<TemplateProps>;
  css: (settings: TemplateSettings, options?: RenderOptions, page?: boolean) => string;
};

export const templates: Record<string, Template> = {
  [heronClassic.key]: { settings: heronClassic, Component: HeronClassic, css: heronClassicCss },
};

export const defaultTemplateKey = heronClassic.key;

export function getTemplate(key: string = defaultTemplateKey): Template {
  const t = templates[key];
  if (!t) throw new Error(`Unknown template "${key}". Known: ${Object.keys(templates).join(", ")}`);
  return t;
}

export type { RenderOptions, TemplateSettings } from "./types";
