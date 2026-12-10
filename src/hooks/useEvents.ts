import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { withoutOldMeetings } from "../lib/time";
import type { TimeEvent } from "../types";

// Rust commands reject with a plain string message.
const message = (e: unknown) => (typeof e === "string" ? e : String(e));

/** Meetings and deadlines, kept in events.json next to the config. */
export function useEvents() {
  const [events, setEvents] = useState<TimeEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  const persist = useCallback((next: TimeEvent[]) => {
    setEvents(next);
    invoke("save_events", { events: next })
      .then(() => setError(null))
      .catch((e: unknown) => setError(message(e)));
  }, []);

  useEffect(() => {
    invoke<TimeEvent[]>("get_events")
      .then((loaded) => {
        const kept = withoutOldMeetings(loaded, Date.now());
        if (kept.length !== loaded.length) persist(kept);
        else setEvents(loaded);
      })
      .catch((e: unknown) => setError(message(e)));
  }, [persist]);

  const add = useCallback(
    (event: Omit<TimeEvent, "id">) => persist([...events, { ...event, id: crypto.randomUUID() }]),
    [events, persist],
  );

  const remove = useCallback((id: string) => persist(events.filter((e) => e.id !== id)), [events, persist]);

  return { events, error, add, remove };
}
