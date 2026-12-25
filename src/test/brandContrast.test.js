import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const block = (selector) => {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
};
const token = (selector, name) =>
  block(selector).match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1];

/** WCAG relative luminance and contrast ratio of two opaque `#rrggbb` colours. */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("brand colour contrast (WCAG AA, 4.5:1)", () => {
  it.each(["blue", "purple", "pink", "bubble"])("white text on --brand-%s", (name) => {
    expect(contrast("#ffffff", token(":root", `brand-${name}`))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["blue", "purple", "pink"])("--brand-text-%s in the light theme", (name) => {
    const color = token('html[data-theme="light"]', `brand-text-${name}`);
    // The page background of the light theme and a white card.
    expect(contrast(color, "#f1e7ff")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color, "#ffffff")).toBeGreaterThanOrEqual(4.5);
  });
});
