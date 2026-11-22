import { describe, expect, it } from "vitest";

import {
  cacheKey,
  featureFlags,
  flagsFromEvent,
  parseSnapshot,
  readCache,
  useFlag,
  useIsFlagAdmin,
  writeCache,
} from "./flags";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("parseSnapshot", () => {
  it("accepts the API shape", () => {
    expect(parseSnapshot({ flags: ["calendar"], admin: true })).toEqual({
      flags: ["calendar"],
      admin: true,
    });
  });

  it("drops junk", () => {
    expect(parseSnapshot(null)).toBeUndefined();
    expect(parseSnapshot({ flags: "calendar" })).toBeUndefined();
    expect(parseSnapshot({ flags: ["calendar", 4], admin: "yes" })).toEqual({
      flags: ["calendar"],
      admin: false,
    });
  });
});

describe("cache", () => {
  it("round trips per user", () => {
    const storage = memoryStorage();
    writeCache(storage, "a", { flags: ["calendar"], admin: true });

    expect(readCache(storage, "a")).toEqual({
      flags: ["calendar"],
      admin: true,
    });
    expect(readCache(storage, "b")).toEqual({ flags: [], admin: false });
    expect(storage.data.has(cacheKey("a"))).toBe(true);
  });

  it("survives corrupt or missing storage", () => {
    const storage = memoryStorage();
    storage.data.set(cacheKey("a"), "{not json");

    expect(readCache(storage, "a")).toEqual({ flags: [], admin: false });
    expect(readCache(undefined, "a")).toEqual({ flags: [], admin: false });
    expect(() =>
      writeCache(
        {
          setItem: () => {
            throw new Error("quota");
          },
        },
        "a",
        { flags: [], admin: false },
      ),
    ).not.toThrow();
  });
});

describe("flagsFromEvent", () => {
  it("reads FeatureFlags events only", () => {
    expect(
      flagsFromEvent({ type: "FeatureFlags", flags: ["calendar"] }),
    ).toEqual(["calendar"]);
    expect(flagsFromEvent({ type: "Message", flags: [] })).toBeUndefined();
    expect(flagsFromEvent({ type: "FeatureFlags" })).toBeUndefined();
    expect(flagsFromEvent(undefined)).toBeUndefined();
  });
});

describe("featureFlags store", () => {
  it("events replace flags but keep admin", () => {
    featureFlags.load("store-test-user");
    featureFlags.set({ flags: [], admin: true });

    const calendar = useFlag("calendar");
    const admin = useIsFlagAdmin();
    expect(calendar()).toBe(false);

    featureFlags.setFlags(["calendar"]);
    expect(calendar()).toBe(true);
    expect(admin()).toBe(true);

    featureFlags.setFlags([]);
    expect(calendar()).toBe(false);
  });
});
