import type { TimeEvent, Tone } from "../types";

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" in local time, the same format <input type="date"> gives. */
export function localDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Without a "Z" or offset, JS parses date-time strings as local time. */
function startOf(event: TimeEvent): number {
  return new Date(`${event.date}T${event.time ?? "00:00"}`).getTime();
}

const meetings = (events: TimeEvent[]) =>
  events.filter((e) => e.kind === "meeting").sort((a, b) => startOf(a) - startOf(b));

export function nextMeeting(events: TimeEvent[], now: number): TimeEvent | undefined {
  return meetings(events).find((e) => startOf(e) > now);
}

export function todaysMeetings(events: TimeEvent[], now: number): TimeEvent[] {
  const today = localDate(now);
  return meetings(events).filter((e) => e.date === today);
}

export function isPast(event: TimeEvent, now: number): boolean {
  return startOf(event) <= now;
}

export function deadlines(events: TimeEvent[]): TimeEvent[] {
  return events.filter((e) => e.kind === "deadline").sort((a, b) => a.date.localeCompare(b.date));
}

/** Meetings from earlier days are done; deadlines stay until removed so a missed one is seen. */
export function withoutOldMeetings(events: TimeEvent[], now: number): TimeEvent[] {
  const today = localDate(now);
  return events.filter((e) => e.kind !== "meeting" || e.date >= today);
}

/** Whole calendar days from today; noon avoids off-by-one around daylight saving changes. */
export function daysUntil(date: string, now: number): number {
  const noon = (d: string) => new Date(`${d}T12:00`).getTime();
  return Math.round((noon(date) - noon(localDate(now))) / DAY_MS);
}

export function daysLabel(days: number): string {
  if (days === 0) return "idag";
  if (days === 1) return "imorgon";
  if (days === -1) return "igår";
  return days > 0 ? `om ${days} dagar` : `${-days} dagar sedan`;
}

export function deadlineTone(days: number): Tone {
  if (days <= 0) return "bad";
  if (days <= 3) return "busy";
  return "idle";
}

const dayFormat = new Intl.DateTimeFormat("sv", { weekday: "short", day: "numeric", month: "short" });

/** "om 25 min" today, "imorgon 09:30" tomorrow, otherwise weekday and date. */
export function countdown(event: TimeEvent, now: number): string {
  const days = daysUntil(event.date, now);
  if (days === 0) {
    const minutes = Math.ceil((startOf(event) - now) / 60_000);
    if (minutes < 60) return `om ${minutes} min`;
    return `om ${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }
  if (days === 1) return `imorgon ${event.time}`;
  return `${dayFormat.format(startOf(event))} ${event.time}`;
}

export function minutesUntil(event: TimeEvent, now: number): number {
  return (startOf(event) - now) / 60_000;
}
