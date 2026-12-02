import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../config";

const BOT = "xoxb-test-sentinel-123";
const APP = "xapp-test-sentinel-456";

describe("loadConfig", () => {
  it("accepts both tokens and defaults EXCHANGE_URL", () => {
    expect(loadConfig({ SLACK_BOT_TOKEN: BOT, SLACK_APP_TOKEN: APP })).toEqual({ slackBotToken: BOT, slackAppToken: APP, exchangeUrl: "http://localhost:3000" });
  });

  it("removes a trailing slash and treats an empty EXCHANGE_URL as unset", () => {
    expect(loadConfig({ SLACK_BOT_TOKEN: BOT, SLACK_APP_TOKEN: APP, EXCHANGE_URL: "http://app.local:4000//" }).exchangeUrl).toBe("http://app.local:4000");
    expect(loadConfig({ SLACK_BOT_TOKEN: BOT, SLACK_APP_TOKEN: APP, EXCHANGE_URL: "" }).exchangeUrl).toBe("http://localhost:3000");
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["blank", "   "],
  ])("names SLACK_BOT_TOKEN when it is %s, without the other token", (_n, v) => {
    const run = () => loadConfig({ SLACK_BOT_TOKEN: v, SLACK_APP_TOKEN: APP });
    expect(run).toThrow(ConfigError);
    expect(run).toThrow(/SLACK_BOT_TOKEN/);
    try {
      run();
    } catch (e) {
      expect(String(e)).not.toContain(APP);
      expect(String(e)).not.toContain("SLACK_APP_TOKEN");
    }
  });

  it("names SLACK_APP_TOKEN when it is missing, and holds no token value", () => {
    try {
      loadConfig({ SLACK_BOT_TOKEN: BOT, SLACK_APP_TOKEN: "" });
      expect.unreachable();
    } catch (e) {
      expect(String(e)).toMatch(/SLACK_APP_TOKEN/);
      expect(String(e)).not.toContain(BOT);
    }
  });

  it("names both when both are missing", () => {
    expect(() => loadConfig({})).toThrow(/SLACK_BOT_TOKEN, SLACK_APP_TOKEN/);
  });
});
