export type Timetable = {
  id: number;
  name: string;
  dayOfWeek: string | null;
  time: string;
  startTime: string | null;
  endTime: string | null;
  startDate: Date | string | null;
  endDate: Date | string | null;
  duration: number;
  recurringPattern: string | null;
};

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function schoolDays(text: string | null) {
  if (!text) return [];
  const tokens = text.toLowerCase().match(/[a-z]+/g) || [];
  return days.flatMap((d, i) =>
    tokens.some(token => token.length >= 3 && d.toLowerCase().startsWith(token)) ? [i] : []
  );
}
export function localDate(value: Date | string | null) {
  if (!value) return null;
  const d =
    typeof value === "string" && /^\d{4}-\d\d-\d\d/.test(value)
      ? new Date(value.slice(0, 10) + "T00:00:00")
      : new Date(value);
  if (!Number.isFinite(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
export function clock(value: string) {
  const m = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (!m) return null;
  const [hour, minute, period] = [Number(m[1]), Number(m[2]), m[3]?.toLowerCase()];
  if (minute > 59 || hour > 23 || (period && (hour > 12 || hour < 1))) return null;
  return { hours: period ? (hour % 12) + (period === "pm" ? 12 : 0) : hour, minutes: minute };
}
export function nextMeeting(c: Timetable, now = new Date()) {
  const start = localDate(c.startDate),
    end = localDate(c.endDate),
    time = clock(c.startTime || c.time);
  if (!time) return null;
  const pattern = c.recurringPattern || "weekly";
  if (pattern === "one_time" && !start) return null;
  if ((pattern === "monthly" || pattern === "biweekly") && !start) return null;
  const week = schoolDays(c.dayOfWeek);
  const daysFromStart = (date: Date, origin: Date) =>
    Math.round(
      (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
        Date.UTC(origin.getFullYear(), origin.getMonth(), origin.getDate())) /
        86400000
    );
  const first = localDate(now)!;
  if (start && start > first) first.setTime(start.getTime());
  for (let i = 0; i <= 65; i++) {
    const d = new Date(first);
    d.setDate(d.getDate() + i);
    if (end && d > end) return null;
    if (pattern === "one_time") {
      if (+d !== +start!) return null;
    } else if (pattern === "monthly") {
      if (d.getDate() !== start!.getDate()) continue;
    } else {
      if (!week.includes(d.getDay())) continue;
      if (pattern === "biweekly" && Math.floor(daysFromStart(d, start!) / 7) % 2 !== 0) continue;
    }
    d.setHours(time.hours, time.minutes, 0, 0);
    if (d > now) return d;
  }
  return null;
}

const pad = (v: number) => String(v).padStart(2, "0");
const localStamp = (d: Date) =>
  String(d.getFullYear()) +
  pad(d.getMonth() + 1) +
  pad(d.getDate()) +
  "T" +
  pad(d.getHours()) +
  pad(d.getMinutes()) +
  "00";
const escape = (s: string) =>
  s
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/[,;]/g, "\\$&");
export function calendarEntry(
  c: Timetable & { room?: string | null; instructor?: string | null },
  date: Date
) {
  const end = new Date(date);
  const close = clock(c.endTime || "");
  if (close) end.setHours(close.hours, close.minutes);
  if (!close || end <= date) end.setTime(date.getTime() + Math.max(1, c.duration || 60) * 60000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DojoFlow//Training//EN",
    "BEGIN:VEVENT",
    "UID:class-" + c.id + "-" + localStamp(date) + "@dojoflow",
    "DTSTAMP:" +
      new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d{3}/, ""),
    "DTSTART:" + localStamp(date),
    "DTEND:" + localStamp(end),
    "SUMMARY:" + escape(c.name),
    "LOCATION:" + escape(c.room || ""),
    "DESCRIPTION:" + escape(c.instructor || ""),
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
