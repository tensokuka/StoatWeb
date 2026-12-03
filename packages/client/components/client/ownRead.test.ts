import { describe, expect, it } from "vitest";

import { marksOwnRead } from "./ownRead";

describe("marksOwnRead", () => {
  it("marks your own new message read", () => {
    expect(marksOwnRead("me", "me", "01B", "01A")).toBe(true);
    expect(marksOwnRead("me", "me", "01B", undefined)).toBe(true);
  });

  it("ignores other people's messages", () => {
    expect(marksOwnRead("them", "me", "01B", "01A")).toBe(false);
    expect(marksOwnRead(undefined, "me", "01B", "01A")).toBe(false);
    expect(marksOwnRead(undefined, undefined, "01B", "01A")).toBe(false);
  });

  it("never moves the read marker backwards", () => {
    expect(marksOwnRead("me", "me", "01A", "01B")).toBe(false);
    expect(marksOwnRead("me", "me", "01A", "01A")).toBe(false);
  });
});
