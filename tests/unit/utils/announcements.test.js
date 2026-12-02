import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeAnnouncements,
  addMonths,
  announcementExpiry,
  announcements,
  dayIn,
  formatAnnouncedDate,
  isAnnouncementActive,
} from "~/utils/announcements";

const entry = (id, announced, extra = {}) => ({
  id,
  title: `Title ${id}`,
  body: `Body ${id}`,
  announced,
  ...extra,
});

const at = (iso) => ({ now: new Date(iso) });

describe("addMonths", () => {
  it("adds calendar months, across a year end", () => {
    expect(addMonths("2026-12-02", 6)).toBe("2027-06-02");
    expect(addMonths("2026-07-15", 6)).toBe("2027-01-15");
  });

  it("falls back to the last day of a shorter target month", () => {
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonths("2027-08-31", 6)).toBe("2028-02-29");
    expect(addMonths("2026-12-31", 6)).toBe("2027-06-30");
  });

  it("rejects anything that isn't a real YYYY-MM-DD day", () => {
    expect(addMonths("2026-02-30", 6)).toBeNull();
    expect(addMonths("2 Dec 2026", 6)).toBeNull();
    expect(addMonths(undefined, 6)).toBeNull();
  });
});

describe("announcementExpiry", () => {
  it("defaults to six months after the announced day", () => {
    expect(announcementExpiry(entry("a", "2026-12-02"))).toBe("2027-06-02");
  });

  it("uses an explicit expiry instead, shorter or longer", () => {
    expect(
      announcementExpiry(entry("a", "2026-12-02", { expires: "2027-01-01" }))
    ).toBe("2027-01-01");
    expect(
      announcementExpiry(entry("a", "2026-12-02", { expires: "2028-01-01" }))
    ).toBe("2028-01-01");
  });

  it("ignores a malformed explicit expiry", () => {
    expect(
      announcementExpiry(entry("a", "2026-12-02", { expires: "soon" }))
    ).toBe("2027-06-02");
  });
});

describe("dayIn", () => {
  it("reads the day in London, not UTC or the browser's timezone", () => {
    // 23:30 UTC on 30 June is 00:30 BST on 1 July.
    expect(dayIn(new Date("2027-06-30T23:30:00Z"))).toBe("2027-07-01");
    expect(dayIn(new Date("2027-06-30T23:30:00Z"), "UTC")).toBe("2027-06-30");
    // In winter London is on UTC.
    expect(dayIn(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12-31");
  });
});

describe("isAnnouncementActive", () => {
  const announced = entry("a", "2026-12-02");

  it("is shown from the start of the announced day", () => {
    expect(isAnnouncementActive(announced, at("2026-12-01T23:59:59Z"))).toBe(
      false
    );
    expect(isAnnouncementActive(announced, at("2026-12-02T00:00:00Z"))).toBe(
      true
    );
  });

  it("is shown through the last day of its six months and gone the next", () => {
    // London is on BST in June: the 2 June boundary is 23:00 UTC on 1 June.
    expect(isAnnouncementActive(announced, at("2027-06-01T22:59:59Z"))).toBe(
      true
    );
    expect(isAnnouncementActive(announced, at("2027-06-01T23:00:00Z"))).toBe(
      false
    );
    expect(isAnnouncementActive(announced, at("2027-06-02T12:00:00Z"))).toBe(
      false
    );
  });

  it("honours an explicit expiry", () => {
    const short = entry("b", "2026-12-02", { expires: "2027-01-01" });
    expect(isAnnouncementActive(short, at("2026-12-31T12:00:00Z"))).toBe(true);
    expect(isAnnouncementActive(short, at("2027-01-01T00:00:00Z"))).toBe(false);

    const long = entry("c", "2026-12-02", { expires: "2028-01-01" });
    expect(isAnnouncementActive(long, at("2027-09-01T12:00:00Z"))).toBe(true);
  });

  it("never shows an entry without a valid announced day", () => {
    expect(
      isAnnouncementActive(entry("d", "December"), at("2026-12-02T12:00:00Z"))
    ).toBe(false);
  });
});

describe("activeAnnouncements", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const list = [
    entry("old", "2026-01-10"),
    entry("mid", "2026-09-01"),
    entry("new", "2026-11-20"),
    entry("future", "2027-01-05"),
  ];

  it("keeps only the current ones, newest first", () => {
    expect(
      activeAnnouncements(list, at("2026-12-02T12:00:00Z")).map((a) => a.id)
    ).toEqual(["new", "mid"]);
  });

  it("uses the current time by default", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-05T09:00:00Z"));
    expect(activeAnnouncements(list).map((a) => a.id)).toEqual([
      "future",
      "new",
      "mid",
    ]);
  });

  it("shows the project expiry announcement from 2 December 2026", () => {
    expect(
      activeAnnouncements(announcements, at("2026-12-02T12:00:00Z")).map(
        (a) => a.title
      )
    ).toEqual(["New Project Expiry features (December 2026)"]);
    expect(
      activeAnnouncements(announcements, at("2027-06-02T12:00:00Z"))
    ).toEqual([]);
  });

  it("gives every built-in announcement a unique id and a valid day", () => {
    const ids = announcements.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of announcements) {
      expect(formatAnnouncedDate(a.announced)).not.toBeNull();
      expect(a.title).toBeTruthy();
      expect(a.body).toBeTruthy();
    }
  });
});

describe("formatAnnouncedDate", () => {
  it("formats the day in long en-GB style", () => {
    expect(formatAnnouncedDate("2026-12-02")).toBe("2 December 2026");
  });

  it("returns null for a malformed day", () => {
    expect(formatAnnouncedDate("2026-13-01")).toBeNull();
  });
});
