import { describe, expect, it, vi } from "vitest";
import { ApiError, createApi } from "./api";

const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

describe("api client", () => {
  it("sends x-seance-viewer from getViewer and none when undefined", async () => {
    const f = vi.fn(async () => ok({}));
    let viewer: string | undefined = "@finops";
    const api = createApi({ fetch: f as never, getViewer: () => viewer });
    await api.state();
    viewer = undefined;
    await api.state();
    const hdr = (i: number) => (f.mock.calls[i] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(hdr(0)["x-seance-viewer"]).toBe("@finops");
    expect(hdr(1)["x-seance-viewer"]).toBeUndefined();
  });

  it("placeCall sends the Post-as jack as the viewer, wait:true and source web", async () => {
    const f = vi.fn(async () => ok({ results: [] }));
    const api = createApi({ fetch: f as never, getViewer: () => "@finops" });
    await api.placeCall({ callerJack: "@ben", text: "@finops hi", sourceRef: "r1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/calls");
    expect((init.headers as Record<string, string>)["x-seance-viewer"]).toBe("@ben");
    expect(JSON.parse(init.body as string)).toEqual({ callerJack: "@ben", text: "@finops hi", sourceRef: "r1", source: "web", wait: true });
  });

  it("admin-token calls send a bearer and no viewer", async () => {
    const f = vi.fn(async () => ok({ reply: "OK", latencyMs: 3, model: "m" }));
    const api = createApi({ fetch: f as never, getViewer: () => "@ana" });
    await api.modelTest("tok");
    const h = (f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(h.authorization).toBe("Bearer tok");
    expect(h["x-seance-viewer"]).toBeUndefined();
  });

  it("maps errors to ApiError with the server's code and message, and network failures to NETWORK", async () => {
    const api = createApi({ fetch: (async () => ok({ error: "NOT_OWNER", message: "No." }, 403)) as never, getViewer: () => undefined });
    await expect(api.secrets()).rejects.toMatchObject({ status: 403, code: "NOT_OWNER", message: "No." });
    const down = createApi({ fetch: (async () => { throw new TypeError("fetch failed"); }) as never, getViewer: () => undefined });
    await expect(down.state()).rejects.toBeInstanceOf(ApiError);
    await expect(down.state()).rejects.toMatchObject({ code: "NETWORK" });
  });

  it("treats 202 pending as success", async () => {
    const api = createApi({ fetch: (async () => ok({ results: [{ id: "x" }], pending: true }, 202)) as never, getViewer: () => "@ana" });
    expect((await api.placeCall({ callerJack: "@ana", text: "@finops?", sourceRef: "r" })).pending).toBe(true);
  });
});
