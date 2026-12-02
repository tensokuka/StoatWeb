import { describe, expect, it } from "vitest";

import {
  BASKET_LIMIT,
  addItems,
  basketKey,
  readBasket,
  removeItems,
  writeBasket,
} from "./basket";
import {
  artworkUrl,
  byType,
  canAdd,
  describeError,
  formatMatch,
  groupJobs,
  myPrompts,
  parseMbid,
  queueBusy,
} from "./logic";
import type { Job, JobStage, Release } from "./types";

const MBID = "8eb5ae9e-ba52-4a8f-8513-822a5ccde819";

function release(id: string, extra: Partial<Release> = {}): Release {
  return {
    collection_id: id,
    url: `https://music.apple.com/us/album/x/${id}`,
    name: `Release ${id}`,
    title: `Release ${id}`,
    artist: "Artist",
    artist_id: "1",
    type: "album",
    track_count: 10,
    year: "2020",
    explicit: false,
    artwork: "https://example.invalid/{size}x{size}bb.jpg",
    genre: null,
    ...extra,
  };
}

function job(id: string, stage: JobStage, extra: Partial<Job> = {}): Job {
  return {
    id,
    batch: "B",
    requested_by: { id: "me", name: "Me" },
    collection_id: id,
    apple: release(id),
    stage,
    progress: null,
    error: null,
    current: null,
    candidates: null,
    answer: null,
    result: null,
    top_match: null,
    lead: null,
    created_at: 1,
    updated_at: 1,
    finished_at: null,
    ...extra,
  };
}

describe("parseMbid", () => {
  it("accepts ids and release URLs", () => {
    expect(parseMbid(MBID)).toBe(MBID);
    expect(parseMbid(` ${MBID.toUpperCase()} `)).toBe(MBID);
    expect(parseMbid(`https://musicbrainz.org/release/${MBID}`)).toBe(MBID);
    expect(parseMbid(`https://beta.musicbrainz.org/release/${MBID}/`)).toBe(
      MBID,
    );
    expect(parseMbid(`musicbrainz.org/release/${MBID}?tab=1`)).toBe(MBID);
  });

  it("rejects other pages and junk", () => {
    expect(parseMbid("")).toBeUndefined();
    expect(parseMbid("blackstar")).toBeUndefined();
    expect(
      parseMbid(`https://musicbrainz.org/release-group/${MBID}`),
    ).toBeUndefined();
    expect(parseMbid(`https://example.com/release/${MBID}`)).toBeUndefined();
    expect(parseMbid(`${MBID}x`)).toBeUndefined();
  });
});

describe("jobs", () => {
  it("groups the queue into sections in display order", () => {
    const groups = groupJobs(
      [
        job("a", "needs_input", { requested_by: { id: "other", name: "O" } }),
        job("b", "needs_input", { created_at: 5 }),
        job("c", "downloading"),
        job("d", "queued", { position: 2 }),
        job("e", "queued", { position: 1 }),
        job("f", "done", { finished_at: 10 }),
        job("g", "failed", { finished_at: 20 }),
      ],
      "me",
    );

    expect(groups.needsInput.map((j) => j.id)).toEqual(["b", "a"]);
    expect(groups.running.map((j) => j.id)).toEqual(["c"]);
    expect(groups.queued.map((j) => j.id)).toEqual(["e", "d"]);
    expect(groups.recent.map((j) => j.id)).toEqual(["g", "f"]);
  });

  it("knows when to poll and what needs my answer", () => {
    expect(queueBusy([job("a", "done"), job("b", "needs_input")])).toBe(false);
    expect(queueBusy([job("a", "queued")])).toBe(true);
    expect(queueBusy([job("a", "matching")])).toBe(true);

    const jobs = [
      job("a", "needs_input"),
      job("b", "needs_input", { requested_by: { id: "x", name: "X" } }),
      job("c", "failed"),
    ];
    expect(myPrompts(jobs, "me")).toBe(1);
    expect(myPrompts(jobs, undefined)).toBe(0);
  });
});

describe("releases", () => {
  it("only lets new releases into the basket", () => {
    expect(canAdd(null)).toBe(true);
    expect(canAdd(undefined)).toBe(true);
    expect(canAdd("likely")).toBe(true);
    expect(canAdd("in_library")).toBe(false);
    expect(canAdd("queued")).toBe(false);
  });

  it("groups a discography by type", () => {
    const groups = byType([
      release("1", { type: "single" }),
      release("2"),
      release("3", { type: "single" }),
    ]);
    expect(groups.map((g) => [g.type, g.releases.length])).toEqual([
      ["album", 1],
      ["single", 2],
    ]);
  });

  it("fills in artwork size and formats scores", () => {
    expect(artworkUrl(release("1"), 120)).toBe(
      "https://example.invalid/120x120bb.jpg",
    );
    expect(artworkUrl({ artwork: null }, 120)).toBeUndefined();
    expect(formatMatch(61.6)).toBe("62 %");
    expect(formatMatch(null)).toBe("");
  });
});

describe("describeError", () => {
  it("recognises proxy and agent errors", () => {
    expect(describeError({ type: "TunesUnavailable" })).toEqual({
      kind: "offline",
    });
    expect(describeError({ error: "rate_limited", retry_after: 7 })).toEqual({
      kind: "rate_limited",
      retryAfter: 7,
    });
    expect(describeError({ error: "apple_unavailable" })).toEqual({
      kind: "apple",
    });
    expect(describeError({ type: "NotPrivileged" })).toEqual({
      kind: "forbidden",
    });
    expect(describeError({ detail: "job isn't waiting for input" })).toEqual({
      kind: "message",
      message: "job isn't waiting for input",
    });
    expect(describeError(new TypeError("Failed to fetch"))).toEqual({
      kind: "offline",
    });
  });
});

describe("basket", () => {
  const item = (id: string) => ({
    collection_id: id,
    title: `T${id}`,
    artist: "A",
    type: "album" as const,
    year: "2020",
    track_count: 3,
    artwork: null,
  });

  it("dedupes and caps", () => {
    expect(addItems([item("1")], [item("1"), item("2")]).length).toBe(2);
    const many = Array.from({ length: BASKET_LIMIT + 5 }, (_, i) =>
      item(String(i)),
    );
    expect(addItems([], many).length).toBe(BASKET_LIMIT);
    expect(removeItems([item("1"), item("2")], ["1"])).toEqual([item("2")]);
  });

  it("round-trips through storage and ignores junk", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    };

    writeBasket(storage, "u", [item("1"), item("2")]);
    expect(readBasket(storage, "u").map((i) => i.collection_id)).toEqual([
      "1",
      "2",
    ]);
    expect(readBasket(storage, "other")).toEqual([]);

    writeBasket(storage, "u", []);
    expect(data.has(basketKey("u"))).toBe(false);

    data.set(
      basketKey("u"),
      JSON.stringify([item("3"), { collection_id: "../x", title: "x" }, 5]),
    );
    expect(readBasket(storage, "u").map((i) => i.collection_id)).toEqual(["3"]);

    data.set(basketKey("u"), "{nope");
    expect(readBasket(storage, "u")).toEqual([]);
  });
});
