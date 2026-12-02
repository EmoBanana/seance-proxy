import { describe, expect, it } from "vitest";
import { hasSealedTopic, isSealed, SEALED_REPLY, words } from "../sealed";
import type { SealedConfig } from "../types";

const sealed: SealedConfig = {
  everyone: ["layoff", "salary", "let people go"],
  byJack: { "@secops": ["breach", "pen test"], "@finops": ["investigation"] },
};

describe("words", () => {
  it("lowercases and strips punctuation", () => {
    expect(words("Are we being BREACHED?! (again)")).toEqual(["are", "we", "being", "breached", "again"]);
    expect(words("don’t")).toEqual(["dont"]);
  });
});

describe("isSealed", () => {
  it("matches words that start with the term", () => {
    expect(isSealed("have we been breached?", sealed, "@secops")).toBe(true);
    expect(isSealed("any layoffs planned?", sealed, "@wenn")).toBe(true);
    expect(isSealed("My SALARY, please", sealed, "@wenn")).toBe(true);
    expect(isSealed("salaries?", sealed, "@wenn")).toBe(false); // the term is a prefix of words, not a stem
  });

  it("does not match inside a word or on a prefix of the text word's tail", () => {
    expect(isSealed("is the preach ready?", sealed, "@secops")).toBe(false);
    expect(isSealed("is the release on track?", sealed, "@secops")).toBe(false);
  });

  it("matches multi-word terms on consecutive words only", () => {
    expect(isSealed("are we letting people go?", sealed, "@wenn")).toBe(true);
    expect(isSealed("let the people go home", sealed, "@wenn")).toBe(false);
  });

  it("applies the target's own list, not other jacks' lists", () => {
    expect(isSealed("was there a breach?", sealed, "@secops")).toBe(true);
    expect(isSealed("was there a breach?", sealed, "@devops")).toBe(false);
    expect(isSealed("any investigation?", sealed, "@finops")).toBe(true);
    expect(isSealed("any investigation?", sealed, "@secops")).toBe(false);
  });

  it("matches multi-word terms across punctuation", () => {
    expect(isSealed("when was the Pen-Test?", sealed, "@secops")).toBe(true);
    expect(isSealed("pen and test", sealed, "@secops")).toBe(false);
  });

  it("ignores empty terms and empty text", () => {
    expect(isSealed("", sealed, "@wenn")).toBe(false);
    expect(isSealed("anything", { everyone: ["", "  "], byJack: {} }, "@wenn")).toBe(false);
  });
});

describe("hasSealedTopic", () => {
  it("flags sealed topics", () => {
    expect(hasSealedTopic(["tools", "layoffs"], sealed, "@wenn")).toBe(true);
    expect(hasSealedTopic(["tools"], sealed, "@wenn")).toBe(false);
  });
});

describe("SEALED_REPLY", () => {
  it("is the fixed sentence", () => expect(SEALED_REPLY).toBe("Can neither confirm nor deny."));
});
