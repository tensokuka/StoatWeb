import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GracefulFlag } from "./connectionNotice";

describe("GracefulFlag", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function flag() {
    const changes: boolean[] = [];
    const f = new GracefulFlag(3000, (on) => changes.push(on));
    return { f, changes };
  }

  it("stays off through a quick reconnect", () => {
    const { f, changes } = flag();
    f.update(true);
    vi.advanceTimersByTime(2999);
    f.update(false);
    vi.advanceTimersByTime(10000);
    expect(f.on).toBe(false);
    expect(changes).toEqual([]);
  });

  it("turns on once the grace period passes", () => {
    const { f, changes } = flag();
    f.update(true);
    vi.advanceTimersByTime(3000);
    expect(changes).toEqual([true]);
  });

  it("doesn't restart the grace period on repeated updates", () => {
    const { f, changes } = flag();
    f.update(true);
    vi.advanceTimersByTime(2000);
    f.update(true);
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([true]);
    f.update(true);
    expect(changes).toEqual([true]);
  });

  it("turns off straight away and waits again next time", () => {
    const { f, changes } = flag();
    f.update(true);
    vi.advanceTimersByTime(3000);
    f.update(false);
    expect(changes).toEqual([true, false]);
    f.update(true);
    vi.advanceTimersByTime(2000);
    expect(changes).toEqual([true, false]);
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([true, false, true]);
  });

  it("fires nothing after dispose", () => {
    const { f, changes } = flag();
    f.update(true);
    f.dispose();
    vi.advanceTimersByTime(5000);
    expect(changes).toEqual([]);
  });
});
