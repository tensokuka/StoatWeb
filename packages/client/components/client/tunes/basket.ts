import { createSignal } from "solid-js";

import type { Release } from "./types";

/**
 * What the basket keeps about a release: enough to show it without asking
 * Apple again
 */
export type BasketItem = Pick<
  Release,
  | "collection_id"
  | "title"
  | "artist"
  | "type"
  | "year"
  | "track_count"
  | "artwork"
>;

/** Same as the most releases delta accepts in one request */
export const BASKET_LIMIT = 200;

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem" | "removeItem">;

export function basketKey(userId: string) {
  return `stoat:tunes:basket:${userId}`;
}

export function toItem(release: Release): BasketItem {
  const { collection_id, title, artist, type, year, track_count, artwork } =
    release;
  return { collection_id, title, artist, type, year, track_count, artwork };
}

/**
 * Add releases, skipping ones already in and stopping at the limit
 */
export function addItems(items: BasketItem[], add: BasketItem[]) {
  const have = new Set(items.map((item) => item.collection_id));
  const next = [...items];
  for (const item of add) {
    if (next.length >= BASKET_LIMIT) break;
    if (have.has(item.collection_id)) continue;
    have.add(item.collection_id);
    next.push(item);
  }
  return next;
}

export function removeItems(items: BasketItem[], ids: string[]) {
  const drop = new Set(ids);
  return items.filter((item) => !drop.has(item.collection_id));
}

/**
 * A saved basket, from untrusted storage
 */
export function readBasket(
  storage: ReadableStorage | undefined,
  userId: string,
): BasketItem[] {
  try {
    const raw = storage?.getItem(basketKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return addItems(
      [],
      parsed.filter(
        (item): item is BasketItem =>
          typeof item === "object" &&
          item !== null &&
          typeof item.collection_id === "string" &&
          /^\d+$/.test(item.collection_id) &&
          typeof item.title === "string",
      ),
    );
  } catch {
    return [];
  }
}

export function writeBasket(
  storage: WritableStorage | undefined,
  userId: string,
  items: BasketItem[],
) {
  try {
    if (items.length)
      storage?.setItem(basketKey(userId), JSON.stringify(items));
    else storage?.removeItem(basketKey(userId));
  } catch {
    // Private mode etc.; the basket just isn't kept across reloads
  }
}

function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * The current user's basket, kept in localStorage until it's submitted.
 * One basket per user per browser; module-level so it survives moving
 * between Tunes pages.
 */
function createBasket() {
  const [userId, setUserId] = createSignal<string>();
  const [items, setItems] = createSignal<BasketItem[]>([]);

  function update(next: BasketItem[]) {
    setItems(next);
    const id = userId();
    if (id) writeBasket(browserStorage(), id, next);
  }

  return {
    /** Load the basket for a user (call when Tunes opens) */
    use(id: string) {
      if (userId() === id) return;
      setUserId(id);
      setItems(readBasket(browserStorage(), id));
    },
    items,
    has: (id: string) => items().some((item) => item.collection_id === id),
    add: (releases: Release[]) =>
      update(addItems(items(), releases.map(toItem))),
    remove: (ids: string[]) => update(removeItems(items(), ids)),
    clear: () => update([]),
    full: () => items().length >= BASKET_LIMIT,
  };
}

export const basket = createBasket();
