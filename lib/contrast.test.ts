import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CALLER_DIM } from "./board";
import { contrast } from "./contrast";

const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const token = (name: string): string => {
  const m = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`token ${name} missing in globals.css`);
  return m[1] as string;
};
const block = (selector: string): string => {
  const m = new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`${selector} missing in globals.css`);
  return m[1] as string;
};

const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (base: string, over: string, a: number): string => toHex(hex(base).map((v, i) => v * (1 - a) + hex(over)[i]! * a));

const DARK = ["soot", "nav", "card", "walnut", "board", "row"];
const BODY_TEXT = ["parchment", "body", "muted", "gilt", "brass", "ecto", "amber", "possessed-text"];

const TEXT: [string, string][] = [
  ...BODY_TEXT.flatMap((fg) => DARK.map((bg) => [fg, bg] as [string, string])),
  // faint is for 13px+ labels on the nav colour only
  ["faint", "nav"],
  // chips and tinted plates: the status colour on its own soft background
  ["ecto", "ecto-soft"], ["amber", "amber-soft"], ["possessed-text", "red-soft"], ["body", "slate-soft"], ["muted", "slate-soft"],
  // buttons: primary (card on brass-light), approve (soot on ecto), brass tabs (soot on brass-light)
  ["card", "brass-light"], ["soot", "ecto"], ["soot", "amber"], ["soot", "possessed"],
  // parchment slips, stamps and the ledger
  ["ink", "parchment"], ["ink-green", "parchment"], ["ink-amber", "parchment"], ["ink-red", "parchment"], ["ink-brown", "parchment"],
  // the engraved gilt text on ink chips
  ["gilt", "ink"],
  // tombstones
  ["stone-ink", "stone"], ["stone-text", "stone"], ["stone-faint", "stone"],
  // red chips on stone
  ["possessed-text", "stone"],
];
// graphics and large text need 3:1
const GRAPHICS: [string, string][] = [["ecto", "soot"], ["amber", "soot"], ["possessed", "soot"], ["dead", "soot"], ["ecto", "board"], ["possessed", "board"], ["dead", "board"], ["brass", "soot"], ["ecto", "walnut"]];

describe("theme contrast (WCAG AA)", () => {
  it.each(TEXT)("text %s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });
  it.each(GRAPHICS)("graphic %s on %s is at least 3:1", (fg, bg) => {
    expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
  });
  it("documents why dead slate is never text: it fails 4.5:1 on the card", () => {
    expect(contrast(token("dead"), token("card"))).toBeLessThan(4.5);
  });
  it("uses the Midnight Exchange palette from the spec", () => {
    expect({ soot: token("soot"), nav: token("nav"), card: token("card"), walnut: token("walnut"), board: token("board"), brass: token("brass"), gilt: token("gilt"), parchment: token("parchment"), ecto: token("ecto"), amber: token("amber"), possessed: token("possessed"), dead: token("dead") }).toEqual({
      soot: "#0c0a09", nav: "#110b08", card: "#1b110b", walnut: "#2a1a11", board: "#160e09", brass: "#c9a45c", gilt: "#f4d58d", parchment: "#ede3cc", ecto: "#8bffcb", amber: "#ffb547", possessed: "#ff5a6a", dead: "#6b6f7a",
    });
  });

  describe("the atmosphere never pushes text below AA", () => {
    const fog = [...block(".atm-fog").matchAll(/rgba\((\d+), (\d+), (\d+), ([0-9.]+)\)/g)].filter((m) => Number(m[4]) > 0).map((m) => ({ rgb: toHex([Number(m[1]), Number(m[2]), Number(m[3])]), a: Number(m[4]) }));
    const grain = Number(/opacity:\s*([0-9.]+)/.exec(block(".atm-grain"))?.[1]);
    it("has the fog and grain strengths from the spec", () => {
      expect(fog.map((f) => f.a).sort()).toEqual([0.08, 0.12]);
      expect(grain).toBe(0.07);
    });
    // Each layer on its own at full strength: the two fog gradients peak in different places (25%/65% and 72%/72%)
    // and fade out by 60%, and the grain is applied as its average colour (mid grey: fractal noise averages 50%),
    // on the background and on the text alike.
    const GREY = "#808080";
    const layers = [...fog.map((f) => ({ name: `fog ${f.a}`, rgb: f.rgb, a: f.a })), { name: "grain", rgb: GREY, a: grain }];
    // Faint is only used for the group labels at the top of the side menu, far above the fog band at the bottom of the
    // window, so it is checked against the grain only (the fog at its peak would take it to 4.48:1).
    const pairs = TEXT.filter(([, bg]) => DARK.includes(bg));
    it.each(layers.flatMap((l) => pairs.filter(([fg]) => fg !== "faint" || l.name === "grain").map(([fg, bg]) => [l.name, fg, bg, l.rgb, l.a] as const)))("under %s: %s on %s keeps 4.5:1", (_n, fg, bg, rgb, a) => {
      expect(contrast(mix(token(fg), rgb, a), mix(token(bg), rgb, a))).toBeGreaterThanOrEqual(4.5);
    });
  });

  // axe cannot measure text on the board face (it has a gradient), so the dimmed nameplates are checked here: a plate
  // (card) with its name (gilt) and sub-label (muted) at CALLER_DIM opacity over the board.
  it.each(["gilt", "muted", "body"])("a dimmed nameplate keeps %s text at 4.5:1", (fg) => {
    expect(contrast(mix(token("board"), token(fg), CALLER_DIM), mix(token("board"), token("card"), CALLER_DIM))).toBeGreaterThanOrEqual(4.5);
  });

  it("every animation sits behind one prefers-reduced-motion block that switches animations and transitions off", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important[\s\S]*transition: none !important/);
  });
});
