import { describe, expect, it } from "vitest";

import {
  MAX_CANDIDATES,
  filterCandidates,
  needsConfirmation,
} from "./candidates";

const user = (id: string, displayName: string, bot?: object) => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  bot,
});

describe("filterCandidates", () => {
  const users = [
    user("1", "Zoe"),
    user("2", "Ana"),
    user("3", "Helper", { owner: "1" }),
    user("4", "Bob"),
    user("2", "Ana"),
  ];

  it("leaves out bots, testers and duplicates, sorted by name", () => {
    expect(filterCandidates(users, ["4"], "").map((u) => u.id)).toEqual([
      "2",
      "1",
    ]);
  });

  it("matches display name or username, ignoring case", () => {
    expect(filterCandidates(users, [], " ZO ").map((u) => u.id)).toEqual(["1"]);
    expect(
      filterCandidates(
        [{ ...user("5", "Sam"), username: "samwise" }],
        [],
        "wise",
      ),
    ).toHaveLength(1);
  });

  it("caps the list", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      user(`${i}`, `User ${i}`),
    );
    expect(filterCandidates(many, [], "")).toHaveLength(MAX_CANDIDATES);
  });
});

describe("needsConfirmation", () => {
  it("asks only when everyone is affected", () => {
    expect(needsConfirmation("off", "everyone")).toBe(true);
    expect(needsConfirmation("everyone", "testers")).toBe(true);
    expect(needsConfirmation("everyone", "off")).toBe(true);
    expect(needsConfirmation("off", "testers")).toBe(false);
    expect(needsConfirmation("testers", "off")).toBe(false);
    expect(needsConfirmation("everyone", "everyone")).toBe(false);
  });
});
