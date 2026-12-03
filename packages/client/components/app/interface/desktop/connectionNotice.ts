import { Accessor, createEffect, createSignal, onCleanup } from "solid-js";

/**
 * How long the connection may be down before we tell the user. Phones drop
 * the socket whenever the app is in the background, and reconnecting on
 * resume usually takes a second or so, which isn't worth a notice.
 */
export const NOTICE_GRACE_MS = 3000;

/**
 * Turns on only once `update(true)` has held for the whole grace period,
 * and off as soon as `update(false)` is seen
 */
export class GracefulFlag {
  #on = false;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly graceMs: number,
    private readonly onChange: (on: boolean) => void,
  ) {}

  get on() {
    return this.#on;
  }

  update(want: boolean) {
    if (!want) {
      this.#clear();
      this.#set(false);
    } else if (!this.#on && !this.#timer) {
      this.#timer = setTimeout(() => {
        this.#timer = undefined;
        this.#set(true);
      }, this.graceMs);
    }
  }

  dispose() {
    this.#clear();
  }

  #clear() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #set(on: boolean) {
    if (on === this.#on) return;
    this.#on = on;
    this.onChange(on);
  }
}

/**
 * Whether to show the connection notice, given whether we are connected
 */
export function createConnectionNotice(
  disconnected: Accessor<boolean>,
): Accessor<boolean> {
  const [show, setShow] = createSignal(false);
  const flag = new GracefulFlag(NOTICE_GRACE_MS, setShow);

  createEffect(() => flag.update(disconnected()));
  onCleanup(() => flag.dispose());

  return show;
}
