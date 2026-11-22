import type { Client } from "stoat.js";
import { describe, expect, it, vi } from "vitest";

import { apiRequest } from "./request";

const client = {
  api: {
    baseURL: "https://api.test",
    config: { headers: { "X-Session-Token": "secret" } },
  },
} as unknown as Client;

function respond(status: number, body: string) {
  return vi.fn(
    async () => new Response(status === 204 ? null : body, { status }),
  );
}

describe("apiRequest", () => {
  it("sends the body as JSON with the session header", async () => {
    const fetchImpl = respond(200, '{"ok":true}');
    const result = await apiRequest(
      client,
      "PATCH",
      "/flags/calendar",
      { add_testers: ["a"] },
      fetchImpl,
    );

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.test/flags/calendar");
    expect(init.method).toBe("PATCH");
    expect(init.body).toBe('{"add_testers":["a"]}');
    expect(init.headers).toEqual({
      "X-Session-Token": "secret",
      "Content-Type": "application/json",
    });
  });

  it("sends no body or content type for GET", async () => {
    const fetchImpl = respond(200, "[]");
    await apiRequest(client, "GET", "/flags", undefined, fetchImpl);

    const [, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ "X-Session-Token": "secret" });
  });

  it("throws the parsed error body", async () => {
    await expect(
      apiRequest(
        client,
        "GET",
        "/flags",
        undefined,
        respond(403, '{"type":"NotPrivileged"}'),
      ),
    ).rejects.toEqual({ type: "NotPrivileged" });
  });

  it("handles empty responses", async () => {
    await expect(
      apiRequest(client, "DELETE", "/x", undefined, respond(204, "")),
    ).resolves.toBeUndefined();
    await expect(
      apiRequest(client, "GET", "/x", undefined, respond(500, "")),
    ).rejects.toEqual({ type: "Unknown", status: 500 });
  });
});
