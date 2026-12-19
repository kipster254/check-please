import { Resvg } from "@resvg/resvg-js";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { FONT_FAMILY } from "./render.js";

const here = path.dirname(fileURLToPath(import.meta.url));
// Works from src/ (tsx) and from dist/ (compiled): both sit one level below the root.
export const FONT_DIR = path.resolve(here, "../../assets/fonts");
export const FONT_FILES = [
  path.join(FONT_DIR, "CourierPrime_400Regular.ttf"),
  path.join(FONT_DIR, "CourierPrime_700Bold.ttf"),
];

/** Renders the receipt SVG to a PNG at 2x for sharp phone screens. */
export function svgToPng(svg: string, width = 960): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    background: "rgba(0,0,0,0)",
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: FONT_FAMILY },
  });
  return resvg.render().asPng();
}
