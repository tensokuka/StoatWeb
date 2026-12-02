import type {
  Job,
  JobStage,
  LibraryStatus,
  Release,
  ReleaseType,
} from "./types";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * A MusicBrainz release id from a pasted id or musicbrainz.org URL, or
 * undefined. Release-group and recording URLs are rejected: beets needs the
 * release.
 */
export function parseMbid(input: string): string | undefined {
  const text = input.trim();
  if (!text) return;

  if (/^https?:\/\//i.test(text) || /musicbrainz\.org/i.test(text)) {
    const match = text.match(
      /musicbrainz\.org\/release\/([0-9a-f-]{36})(?:[/?#]|$)/i,
    );
    return match && UUID.test(match[1]) ? match[1].toLowerCase() : undefined;
  }

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    text,
  )
    ? text.toLowerCase()
    : undefined;
}

/**
 * Artwork URL at a pixel size (Apple serves any size)
 */
export function artworkUrl(release: Pick<Release, "artwork">, size: number) {
  return release.artwork?.replaceAll("{size}", String(size)) ?? undefined;
}

export const OPEN_STAGES: JobStage[] = [
  "queued",
  "downloading",
  "matching",
  "needs_input",
];

export const RUNNING_STAGES: JobStage[] = ["downloading", "matching"];

/**
 * Whether the queue is moving, so the page should poll
 */
export function queueBusy(jobs: Job[]) {
  return jobs.some(
    (job) => job.stage === "queued" || RUNNING_STAGES.includes(job.stage),
  );
}

export interface JobGroups {
  needsInput: Job[];
  running: Job[];
  queued: Job[];
  recent: Job[];
}

/**
 * Split the shared queue into its sections. The viewer's own prompts come
 * first; queued jobs are in queue order; recent ones newest first.
 */
export function groupJobs(jobs: Job[], me: string | undefined): JobGroups {
  const mine = (job: Job) => (job.requested_by.id === me ? 0 : 1);
  const finishedAt = (job: Job) => job.finished_at ?? job.updated_at;

  return {
    needsInput: jobs
      .filter((job) => job.stage === "needs_input")
      .sort((a, b) => mine(a) - mine(b) || a.created_at - b.created_at),
    running: jobs.filter((job) => RUNNING_STAGES.includes(job.stage)),
    queued: jobs
      .filter((job) => job.stage === "queued")
      .sort(
        (a, b) =>
          (a.position ?? Infinity) - (b.position ?? Infinity) ||
          a.created_at - b.created_at,
      ),
    recent: jobs
      .filter((job) => !OPEN_STAGES.includes(job.stage))
      .sort((a, b) => finishedAt(b) - finishedAt(a)),
  };
}

/**
 * Jobs waiting for this user's answer (the rail badge)
 */
export function myPrompts(jobs: Job[], me: string | undefined) {
  return jobs.filter(
    (job) => job.stage === "needs_input" && job.requested_by.id === me,
  ).length;
}

/**
 * Whether a release can go into the basket: not queued, and not this exact
 * release already in the library. `likely` (another edition is there) is
 * allowed, with a hint.
 */
export function canAdd(status: LibraryStatus | undefined) {
  return status !== "queued" && status !== "in_library";
}

export const TYPE_ORDER: ReleaseType[] = [
  "album",
  "ep",
  "single",
  "compilation",
];

/**
 * An artist's releases by type, in display order, empty types left out
 */
export function byType(releases: Release[]) {
  return TYPE_ORDER.map((type) => ({
    type,
    releases: releases.filter((release) => release.type === type),
  })).filter((group) => group.releases.length);
}

/**
 * "61.6" → "62 %"
 */
export function formatMatch(match: number | null | undefined) {
  return match === null || match === undefined ? "" : `${Math.round(match)} %`;
}

/**
 * What went wrong talking to Tunes, from an error thrown by `apiRequest`
 */
export type TunesError =
  | { kind: "offline" }
  | { kind: "rate_limited"; retryAfter: number }
  | { kind: "apple" }
  | { kind: "not_found" }
  | { kind: "forbidden" }
  | { kind: "message"; message: string };

export function describeError(error: unknown): TunesError {
  const body = (error ?? {}) as Record<string, unknown>;

  if (body.type === "TunesUnavailable") return { kind: "offline" };
  if (body.error === "rate_limited")
    return {
      kind: "rate_limited",
      retryAfter: typeof body.retry_after === "number" ? body.retry_after : 10,
    };
  if (body.error === "apple_unavailable") return { kind: "apple" };
  if (body.type === "NotFound") return { kind: "not_found" };
  if (body.type === "NotPrivileged") return { kind: "forbidden" };
  if (typeof body.detail === "string") {
    return { kind: "message", message: body.detail };
  }
  if (error instanceof TypeError) return { kind: "offline" };
  return { kind: "message", message: String(body.type ?? "Unknown error") };
}
