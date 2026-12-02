// Feature announcements shown at the top of the homepage's main column.
//
// To announce something, add an entry to `announcements` below; every current
// entry is shown, newest first. Each entry has:
//
//   id         unique and stable (used as the Vue key)
//   title      the bold heading
//   body       plain text (not HTML)
//   announced  the calendar day it was announced, "YYYY-MM-DD"
//   expires    optional "YYYY-MM-DD": the first day it is no longer shown.
//              Defaults to six calendar months after `announced`.
//
// Days are read in the lab's own timezone, Europe/London, whatever timezone
// the viewer's browser is in, so every viewer sees the same list on the same
// day. An entry announced in the future stays hidden until that day.
//
// Expired entries can be deleted from the list whenever convenient; leaving
// them in does no harm.

export const ANNOUNCEMENT_TIME_ZONE = "Europe/London";

export const DEFAULT_LIFETIME_MONTHS = 6;

export const announcements = [
  {
    id: "project-expiry-2026-12",
    title: "New Project Expiry features (December 2026)",
    body:
      "Projects now default to only staying on the HPC for 5 years. This " +
      "expiry date is shown on each respective Project page. When the expiry " +
      "date has elapsed, they are scheduled to move to AWS S3 storage, and " +
      "removed from the HPC. Users can request on a specific project page a " +
      "longer expiry date on the HPC, to be reviewed by the Bioinformatics " +
      "team. Once on AWS, retrieval will be expensive, require a cost code, " +
      "and take several days to complete.",
    announced: "2026-12-02",
  },
];

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The "YYYY-MM-DD" day as UTC midnight, or null if it isn't a real day. */
const parseDay = (day) => {
  const match = typeof day === "string" && DAY_PATTERN.exec(day);
  if (!match) return null;
  const [year, month, date] = match.slice(1).map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  return parsed.getUTCMonth() === month - 1 ? parsed : null;
};

const toDay = (date) => date.toISOString().slice(0, 10);

/**
 * `day` plus `months` calendar months, as "YYYY-MM-DD". A day past the end of
 * the target month falls back to that month's last day (31 August + 6 months
 * is 28 or 29 February), so an announcement never runs into a seventh month.
 */
export const addMonths = (day, months) => {
  const start = parseDay(day);
  if (!start) return null;
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return toDay(
    new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), lastDay)))
  );
};

/** The first day `announcement` is no longer shown, as "YYYY-MM-DD". */
export const announcementExpiry = (announcement) =>
  parseDay(announcement?.expires)
    ? announcement.expires
    : addMonths(announcement?.announced, DEFAULT_LIFETIME_MONTHS);

const dayFormatters = new Map();

/** The calendar day `now` falls on in `timeZone`, as "YYYY-MM-DD". */
export const dayIn = (now, timeZone = ANNOUNCEMENT_TIME_ZONE) => {
  if (!dayFormatters.has(timeZone)) {
    dayFormatters.set(
      timeZone,
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
    );
  }
  const parts = {};
  for (const { type, value } of dayFormatters
    .get(timeZone)
    .formatToParts(now)) {
    parts[type] = value;
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
};

/** Whether `announcement` should be shown at `now`. */
export const isAnnouncementActive = (
  announcement,
  { now = new Date(), timeZone = ANNOUNCEMENT_TIME_ZONE } = {}
) => {
  if (!parseDay(announcement?.announced)) return false;
  const today = dayIn(now, timeZone);
  // "YYYY-MM-DD" strings compare in date order.
  return (
    announcement.announced <= today && today < announcementExpiry(announcement)
  );
};

/** The announcements to show at `now`, newest first. */
export const activeAnnouncements = (list = announcements, options = {}) =>
  list
    .filter((announcement) => isAnnouncementActive(announcement, options))
    .sort((a, b) => b.announced.localeCompare(a.announced));

/** "2 December 2026", the style used for dates on project pages. */
export const formatAnnouncedDate = (day) => {
  const parsed = parseDay(day);
  if (!parsed) return null;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(parsed);
};
