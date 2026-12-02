// Labels for the homepage news feed ("Today at 6:29 PM", "Yesterday at …").
//
// Timezone policy: news dates are shown in the lab's own timezone,
// Europe/London, whatever timezone the viewer's browser or the API host is in.
// Both the day label and the time of day use it, so they can never disagree,
// and every viewer sees the same label for the same moment.
//
// "Today" and "Yesterday" are calendar days in that timezone, not rolling
// 24-hour windows: 6:29 PM on 1 December is "Yesterday" at 9:49 AM on
// 2 December, although only 15 hours have passed.

export const NEWS_TIME_ZONE = "Europe/London";

const DAY_MS = 24 * 60 * 60 * 1000;

const ymdFormatters = new Map();

const ymdFormatter = (timeZone) => {
  if (!ymdFormatters.has(timeZone)) {
    ymdFormatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
      })
    );
  }
  return ymdFormatters.get(timeZone);
};

/**
 * The calendar date `date` falls on in `timeZone`, as a whole number of days
 * since 1970-01-01. Built from the date's fields rather than from elapsed
 * milliseconds, so 23- and 25-hour DST days still count as one day.
 */
const calendarDayNumber = (date, timeZone) => {
  const parts = {};
  for (const { type, value } of ymdFormatter(timeZone).formatToParts(date)) {
    parts[type] = Number(value);
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS;
};

/** How many calendar days `date` is before `now`, both read in `timeZone`. */
export const calendarDaysAgo = (date, now, timeZone = NEWS_TIME_ZONE) =>
  calendarDayNumber(now, timeZone) - calendarDayNumber(date, timeZone);

// ICU puts a narrow no-break space before AM/PM in newer versions and a plain
// space in older ones; settle on the plain space so every browser agrees.
const tidy = (text) => text.replace(/\u202f/g, " ");

/**
 * The news feed's date label for `value` (a Date or anything `new Date`
 * accepts), as seen at `now`:
 *
 *   same calendar day       → "Today at 6:29 PM"
 *   previous calendar day   → "Yesterday at 6:29 PM"
 *   2–6 calendar days ago   → "Last Monday at 6:29 PM"
 *   a week or more ago      → "Dec 1, 2026 at 6:29 PM"
 *
 * A date slightly in the future (clock skew between API and browser) is
 * labelled "Today".
 */
export const formatNewsDate = (
  value,
  { now = new Date(), timeZone = NEWS_TIME_ZONE } = {}
) => {
  const date = value instanceof Date ? value : new Date(value);
  if (value == null || Number.isNaN(date.getTime())) return "Unknown date";

  const time = tidy(
    date.toLocaleTimeString("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
  );

  const daysAgo = Math.max(0, calendarDaysAgo(date, now, timeZone));

  if (daysAgo === 0) return `Today at ${time}`;
  if (daysAgo === 1) return `Yesterday at ${time}`;
  if (daysAgo < 7) {
    const weekday = date.toLocaleDateString("en-US", {
      timeZone,
      weekday: "long",
    });
    return `Last ${weekday} at ${time}`;
  }
  const day = date.toLocaleDateString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${day} at ${time}`;
};
