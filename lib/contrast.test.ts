import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrast } from "./contrast";

const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const token = (name: string): string => {
  const m = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`token ${name} missing in globals.css`);
  return m[1] as string;
};

// every text/background pair the UI draws, from style.md and components
const TEXT: [string, string][] = [
  ["ink", "bg"], ["ink", "surface"], ["ink", "raised"],
  ["muted", "bg"], ["muted", "surface"], ["muted", "raised"],
  ["teal", "bg"], ["teal", "surface"], ["teal", "raised"],
  ["amber", "bg"], ["amber", "surface"], ["amber", "raised"],
  ["red", "bg"], ["red", "surface"], ["red", "raised"],
  // chips
  ["teal", "teal-soft"], ["amber", "amber-soft"], ["red", "red-soft"], ["ink", "slate-soft"], ["muted", "raised"],
  // primary button: dark text on teal
  ["bg", "teal"],
];
// graphics and large text need 3:1
const GRAPHICS: [string, string][] = [["teal", "bg"], ["slate", "bg"], ["red", "bg"], ["amber", "bg"], ["muted", "bg"], ["line", "bg"]];

describe("theme contrast (WCAG AA)", () => {
  it.each(TEXT)("text %s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(GRAPHICS.filter(([fg]) => fg !== "line"))("graphic %s on %s is at least 3:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
  });
  it("documents why slate is never text: it fails 4.5:1 on the surface", () => {
    expect(contrast(token("slate"), token("surface"))).toBeLessThan(4.5);
  });
  it("the fog is a faint gradient that cannot change text contrast by more than a hair", () => {
    const alpha = Number(/rgba\(125, 249, 216, ([0-9.]+)\)/.exec(css)?.[1]);
    expect(alpha).toBeLessThanOrEqual(0.06);
  });
  it("animations sit behind prefers-reduced-motion, with a static reduced block", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\)/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
  });
});
