/**
 * Tunes API shapes, as sent by the tunes agent through delta's `/tunes`
 * proxy. See plans/02-tunes.md and tunes-agent/README.md.
 */

export type ReleaseType = "album" | "ep" | "single" | "compilation";

/**
 * `in_library`: this exact release was imported through Tunes or matches by
 * name; `likely`: a release with the same base title is in the library
 * (e.g. the standard edition of a deluxe); `queued`: an open job has it
 */
export type LibraryStatus = "in_library" | "likely" | "queued" | null;

export interface Release {
  collection_id: string;
  url: string;
  /** Apple's name, including " - EP" etc. */
  name: string;
  /** Name without the type suffix */
  title: string;
  artist: string;
  artist_id: string | null;
  type: ReleaseType;
  track_count: number;
  year: string | null;
  explicit: boolean;
  /** Artwork URL template with `{size}` */
  artwork: string | null;
  genre: string | null;
  status?: LibraryStatus;
}

export interface Artist {
  artist_id: string;
  name: string;
  genre: string | null;
  url: string | null;
  /** Albums by this artist already in the library */
  library_count: number;
}

export interface SearchResult {
  artists: Artist[];
  releases: Release[];
}

export interface ArtistReleases {
  artist: Artist;
  releases: Release[];
}

export type JobStage =
  | "queued"
  | "downloading"
  | "matching"
  | "needs_input"
  | "done"
  | "skipped"
  | "failed"
  | "cancelled";

export interface Candidate {
  mb_release_id: string;
  title: string;
  artist: string;
  year: number | null;
  country: string | null;
  label: string | null;
  format: string | null;
  track_count: number;
  /** 0–100 */
  match: number;
  penalties: string[];
  url: string | null;
}

export interface Job {
  id: string;
  batch: string;
  requested_by: { id: string; name: string };
  collection_id: string;
  apple: Release;
  stage: JobStage;
  /** "3/12" while downloading */
  progress: string | null;
  error: string | null;
  /** Tool output; flag admins only */
  error_detail?: string | null;
  /** What gamdl tagged, once matched */
  current: { artist: string; album: string; track_count: number } | null;
  /** Only while `needs_input` */
  candidates: Candidate[] | null;
  answer: Record<string, unknown> | null;
  result: {
    mb_release_id?: string | null;
    album_path?: string | null;
    as_is?: boolean;
    auto?: boolean;
    reason?: string;
  } | null;
  top_match: number | null;
  lead: number | null;
  created_at: number;
  updated_at: number;
  finished_at: number | null;
  /** Place in the queue while `queued` */
  position?: number | null;
  /** Being worked on right now */
  active?: boolean;
}

export interface QueuePause {
  reason: string;
  by: string;
  at: number;
}

export interface JobList {
  jobs: Job[];
  paused: QueuePause | null;
}

export type RejectReason =
  | "invalid_id"
  | "not_found"
  | "already_queued"
  | "in_library"
  | "too_many_open_jobs";

export interface CreateResult {
  batch: string | null;
  created: Job[];
  rejected: { collection_id: string; reason: RejectReason }[];
}

export type Answer =
  | { kind: "candidate"; value: string }
  | { kind: "mbid"; value: string }
  | { kind: "search"; artist: string; album: string }
  | { kind: "asis" }
  | { kind: "skip" };
