import type { Client } from "stoat.js";

/**
 * The parts of stoat-api's client a raw request needs
 */
interface ApiLike {
  baseURL: string;
  config: { headers?: Record<string, string> };
}

/**
 * Call an API route that stoat.js doesn't know about.
 *
 * stoat-api only copies body fields for routes in its upstream route table
 * and silently sends `{}` for anything else, so routes added by this fork
 * (feature flags, calendar, …) must go through here instead of `client.api`.
 *
 * Throws the parsed error body (e.g. `{ type: "NotFound" }`) like stoat-api
 * does, so `showError` translates it the same way.
 */
export async function apiRequest<T>(
  client: Client,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const api = client.api as unknown as ApiLike;
  const headers: Record<string, string> = { ...(api.config.headers ?? {}) };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetchImpl(api.baseURL + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = response.status === 204 ? "" : await response.text();
  let data: unknown = text || undefined;
  try {
    if (text) data = JSON.parse(text);
  } catch {
    // Not JSON; keep the text
  }

  if (!response.ok) throw data ?? { type: "Unknown", status: response.status };
  return data as T;
}
