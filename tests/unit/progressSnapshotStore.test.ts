import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDemoLocalState,
  getViewedStepWeeks,
  markWeekStepViewed,
} from "../../src/lib/progressSnapshotStore";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("progressSnapshotStore", () => {
  let local: Storage;
  let session: Storage;

  beforeEach(() => {
    local = createMemoryStorage();
    session = createMemoryStorage();
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", session);
  });

  it("returns empty array when no step views exist or JSON is malformed", () => {
    expect(getViewedStepWeeks("u1", "c1")).toEqual([]);
    local.setItem("sabiowl:step_views:u1:c1", "{bad-json");
    expect(getViewedStepWeeks("u1", "c1")).toEqual([]);
    local.setItem("sabiowl:step_views:u1:c1", JSON.stringify(["x", 3, null, 1]));
    expect(getViewedStepWeeks("u1", "c1")).toEqual([3, 1]);
  });

  it("marks viewed weeks, deduplicates, and sorts ascending", () => {
    expect(markWeekStepViewed("u1", "c1", 6)).toEqual([6]);
    expect(markWeekStepViewed("u1", "c1", 2)).toEqual([2, 6]);
    expect(markWeekStepViewed("u1", "c1", 6)).toEqual([2, 6]);
    expect(getViewedStepWeeks("u1", "c1")).toEqual([2, 6]);
  });

  it("clears only the target user's demo preview and step-view keys", () => {
    markWeekStepViewed("demo-user", "mth101", 6);
    markWeekStepViewed("demo-user", "phy101", 2);
    markWeekStepViewed("other-user", "mth101", 1);

    session.setItem("sabiowl:demo_bounty_previews:demo-user", '{"b1":"note"}');
    session.setItem("sabiowl:demo_bounty_previews:other-user", '{"b2":"keep"}');
    local.setItem("unrelated:key", "keep");

    clearDemoLocalState("demo-user");

    expect(getViewedStepWeeks("demo-user", "mth101")).toEqual([]);
    expect(getViewedStepWeeks("demo-user", "phy101")).toEqual([]);
    expect(
      session.getItem("sabiowl:demo_bounty_previews:demo-user"),
    ).toBeNull();

    expect(getViewedStepWeeks("other-user", "mth101")).toEqual([1]);
    expect(session.getItem("sabiowl:demo_bounty_previews:other-user")).toBe(
      '{"b2":"keep"}',
    );
    expect(local.getItem("unrelated:key")).toBe("keep");
  });
});
