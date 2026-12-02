import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NEWS_TIME_ZONE,
  calendarDaysAgo,
  formatNewsDate,
} from "~/utils/newsDate";

// Every case pins `now`, so none depends on the clock or the machine's timezone.
const label = (date, now) => formatNewsDate(date, { now: new Date(now) });

describe("formatNewsDate", () => {
  it("shows dates in Europe/London", () => {
    expect(NEWS_TIME_ZONE).toBe("Europe/London");
  });

  describe("the 1–2 December 2026 regression", () => {
    // Run AcPd_A_L24_1_r1: news item created 2026-12-01T18:29:50.927Z, homepage
    // viewed at about 2026-12-02T09:49:04Z. Only 15 hours apart, so the old
    // rolling-24-hour check called it "Today".
    it("labels the previous evening Yesterday", () => {
      expect(label("2026-12-01T18:29:50.927Z", "2026-12-02T09:49:04Z")).toBe(
        "Yesterday at 6:29 PM"
      );
    });

    it("gives the same label to the run's own createdAt, 4 ms earlier", () => {
      expect(label("2026-12-01T18:29:50.923Z", "2026-12-02T09:49:04Z")).toBe(
        "Yesterday at 6:29 PM"
      );
    });

    it("defaults now to the system clock", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-02T09:49:04Z"));
      expect(formatNewsDate("2026-12-01T18:29:50.927Z")).toBe(
        "Yesterday at 6:29 PM"
      );
    });

    afterEach(() => {
      vi.useRealTimers();
    });
  });

  describe("same calendar day", () => {
    it.each([
      ["2026-12-02T00:00:00.000Z", "Today at 12:00 AM"],
      ["2026-12-02T00:05:00.000Z", "Today at 12:05 AM"],
      ["2026-12-02T09:49:03.000Z", "Today at 9:49 AM"],
    ])("%s is Today", (date, expected) => {
      expect(label(date, "2026-12-02T09:49:04Z")).toBe(expected);
    });

    it("is still Today almost 24 hours later", () => {
      expect(label("2026-12-02T00:00:01Z", "2026-12-02T23:59:59Z")).toBe(
        "Today at 12:00 AM"
      );
    });
  });

  describe("previous calendar day", () => {
    it("is Yesterday when less than 24 hours old", () => {
      expect(label("2026-12-01T23:30:00Z", "2026-12-02T00:30:00Z")).toBe(
        "Yesterday at 11:30 PM"
      );
    });

    it("is Yesterday when more than 24 hours old", () => {
      // 38 hours earlier, but still on 1 December.
      expect(label("2026-12-01T08:00:00Z", "2026-12-02T22:00:00Z")).toBe(
        "Yesterday at 8:00 AM"
      );
    });

    it("crosses a year boundary", () => {
      expect(label("2026-12-31T23:50:00Z", "2027-01-01T00:10:00Z")).toBe(
        "Yesterday at 11:50 PM"
      );
    });
  });

  describe("midnight", () => {
    const now = "2026-12-02T00:00:00.000Z";

    it("a millisecond before midnight is Yesterday", () => {
      expect(label("2026-12-01T23:59:59.999Z", now)).toBe(
        "Yesterday at 11:59 PM"
      );
    });

    it("exactly midnight is Today", () => {
      expect(label(now, now)).toBe("Today at 12:00 AM");
    });

    it("two calendar days back is not Yesterday, even under 48 hours", () => {
      // 25 hours, but 1 December seen from 3 December.
      expect(label("2026-12-01T23:30:00Z", "2026-12-03T00:30:00Z")).toBe(
        "Last Tuesday at 11:30 PM"
      );
    });
  });

  describe("timezone boundaries", () => {
    // In summer, London is UTC+1: 23:30 UTC is already the next day there.
    it("uses the London date, not the UTC date, in BST", () => {
      expect(label("2026-07-01T23:30:00Z", "2026-07-02T08:00:00Z")).toBe(
        "Today at 12:30 AM"
      );
      expect(label("2026-07-01T22:59:00Z", "2026-07-02T08:00:00Z")).toBe(
        "Yesterday at 11:59 PM"
      );
    });

    it("uses the London date when now is just past London midnight", () => {
      // 23:10 UTC on 1 July is 00:10 BST on 2 July.
      expect(label("2026-07-01T12:00:00Z", "2026-07-01T23:10:00Z")).toBe(
        "Yesterday at 1:00 PM"
      );
    });

    describe.each(["UTC", "America/Los_Angeles", "Asia/Tokyo"])(
      "in a browser set to %s",
      (zone) => {
        const original = process.env.TZ;
        afterEach(() => {
          process.env.TZ = original;
        });

        it("shows the same London label and time", () => {
          process.env.TZ = zone;
          expect(
            label("2026-12-01T18:29:50.927Z", "2026-12-02T09:49:04Z")
          ).toBe("Yesterday at 6:29 PM");
          expect(label("2026-07-01T23:30:00Z", "2026-07-02T08:00:00Z")).toBe(
            "Today at 12:30 AM"
          );
        });
      }
    );
  });

  describe("DST transitions", () => {
    // Clocks went forward at 01:00 UTC on 29 March 2026: a 23-hour day.
    describe("spring forward, 29 March 2026", () => {
      const sundayEarly = "2026-03-29T00:30:00Z"; // 12:30 AM GMT

      it("is Today late on the short day", () => {
        expect(label(sundayEarly, "2026-03-29T22:45:00Z")).toBe(
          "Today at 12:30 AM"
        );
      });

      it("is Yesterday at the next London midnight, 22.5 hours later", () => {
        // 23:00 UTC is 00:00 BST on Monday 30 March.
        expect(label(sundayEarly, "2026-03-29T23:00:00Z")).toBe(
          "Yesterday at 12:30 AM"
        );
      });

      it("shows the time on each side of the jump", () => {
        const now = "2026-03-29T12:00:00Z";
        expect(label("2026-03-29T00:59:00Z", now)).toBe("Today at 12:59 AM");
        expect(label("2026-03-29T01:00:00Z", now)).toBe("Today at 2:00 AM");
      });
    });

    // Clocks went back at 01:00 UTC on 25 October 2026: a 25-hour day.
    describe("fall back, 25 October 2026", () => {
      const sundayEarly = "2026-10-24T23:30:00Z"; // 12:30 AM BST, 25 Oct

      it("is still Today over 24 hours later on the long day", () => {
        // 23:59 UTC is 11:59 PM GMT, still 25 October.
        expect(label(sundayEarly, "2026-10-25T23:59:00Z")).toBe(
          "Today at 12:30 AM"
        );
      });

      it("is Yesterday after the next London midnight", () => {
        expect(label(sundayEarly, "2026-10-26T00:15:00Z")).toBe(
          "Yesterday at 12:30 AM"
        );
      });

      it("shows both 1:30 AMs as 1:30 AM", () => {
        const now = "2026-10-25T12:00:00Z";
        expect(label("2026-10-25T00:30:00Z", now)).toBe("Today at 1:30 AM");
        expect(label("2026-10-25T01:30:00Z", now)).toBe("Today at 1:30 AM");
      });
    });
  });

  describe("older dates", () => {
    const now = "2026-12-02T09:49:04Z"; // Wednesday

    it.each([
      ["2026-11-30T18:29:00Z", "Last Monday at 6:29 PM"],
      ["2026-11-26T18:29:00Z", "Last Thursday at 6:29 PM"],
    ])("%s within the week is Last <weekday>", (date, expected) => {
      expect(label(date, now)).toBe(expected);
    });

    it.each([
      ["2026-11-25T18:29:00Z", "Nov 25, 2026 at 6:29 PM"],
      ["2025-06-15T08:05:00Z", "Jun 15, 2025 at 9:05 AM"],
      ["2021-01-03T14:00:00Z", "Jan 3, 2021 at 2:00 PM"],
    ])("%s a week or more ago is a full date", (date, expected) => {
      expect(label(date, now)).toBe(expected);
    });
  });

  describe("odd input", () => {
    it("labels a slightly future date Today (clock skew)", () => {
      expect(label("2026-12-02T09:49:06Z", "2026-12-02T09:49:04Z")).toBe(
        "Today at 9:49 AM"
      );
    });

    it("accepts a Date", () => {
      expect(
        label(new Date("2026-12-01T18:29:50.927Z"), "2026-12-02T09:49:04Z")
      ).toBe("Yesterday at 6:29 PM");
    });

    it.each([undefined, null, "", "not a date"])(
      "returns Unknown date for %s",
      (value) => {
        expect(label(value, "2026-12-02T09:49:04Z")).toBe("Unknown date");
      }
    );
  });
});

describe("calendarDaysAgo", () => {
  it("counts calendar days in London, not elapsed time", () => {
    const now = new Date("2026-12-02T09:49:04Z");
    expect(calendarDaysAgo(new Date("2026-12-01T18:29:50.927Z"), now)).toBe(1);
    expect(calendarDaysAgo(new Date("2026-12-02T00:00:00Z"), now)).toBe(0);
    expect(calendarDaysAgo(new Date("2026-11-25T23:59:59Z"), now)).toBe(7);
  });

  it("counts a 23-hour and a 25-hour day as one day each", () => {
    expect(
      calendarDaysAgo(
        new Date("2026-03-29T00:00:00Z"),
        new Date("2026-03-29T23:00:00Z")
      )
    ).toBe(1);
    expect(
      calendarDaysAgo(
        new Date("2026-10-24T23:00:00Z"),
        new Date("2026-10-26T00:00:00Z")
      )
    ).toBe(1);
  });
});
