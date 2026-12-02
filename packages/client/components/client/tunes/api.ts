import type { Client } from "stoat.js";

import { apiRequest } from "../request";

import type {
  Answer,
  ArtistReleases,
  CreateResult,
  Job,
  JobList,
  SearchResult,
} from "./types";

/**
 * Tunes API calls. Fork-only routes, so they go through `apiRequest`.
 */
export function tunesApi(client: Client) {
  const job = (id: string) => `/tunes/jobs/${encodeURIComponent(id)}`;

  return {
    search: (q: string) =>
      apiRequest<SearchResult>(
        client,
        "GET",
        `/tunes/search?q=${encodeURIComponent(q)}`,
      ),
    artist: (id: string) =>
      apiRequest<ArtistReleases>(
        client,
        "GET",
        `/tunes/artists/${encodeURIComponent(id)}/releases`,
      ),
    jobs: (options: { user?: string; open?: boolean; limit?: number } = {}) => {
      const query = new URLSearchParams();
      if (options.user) query.set("user", options.user);
      if (options.open) query.set("open", "true");
      if (options.limit) query.set("limit", String(options.limit));
      const qs = query.toString();
      return apiRequest<JobList>(
        client,
        "GET",
        `/tunes/jobs${qs ? `?${qs}` : ""}`,
      );
    },
    job: (id: string) => apiRequest<Job>(client, "GET", job(id)),
    add: (releases: string[]) =>
      apiRequest<CreateResult>(client, "POST", "/tunes/jobs", { releases }),
    answer: (id: string, answer: Answer) =>
      apiRequest<Job>(client, "POST", `${job(id)}/answer`, answer),
    retry: (id: string) => apiRequest<Job>(client, "POST", `${job(id)}/retry`),
    cancel: (id: string) =>
      apiRequest<Job>(client, "POST", `${job(id)}/cancel`),
    dismiss: (id: string) => apiRequest<unknown>(client, "DELETE", job(id)),
    resume: () => apiRequest<unknown>(client, "POST", "/tunes/queue/resume"),
  };
}

export const tunesKeys = {
  all: ["tunes"] as const,
  search: (q: string) => ["tunes", "search", q] as const,
  artist: (id: string) => ["tunes", "artist", id] as const,
  jobs: ["tunes", "jobs"] as const,
  job: (id: string) => ["tunes", "job", id] as const,
  prompts: ["tunes", "prompts"] as const,
};
