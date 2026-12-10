import { useState, type FormEvent, type ReactNode } from "react";
import { useCollapsed } from "../hooks/useCollapsed";
import { useEvents } from "../hooks/useEvents";
import {
  countdown,
  daysLabel,
  daysUntil,
  deadlines,
  deadlineTone,
  isPast,
  localDate,
  minutesUntil,
  nextMeeting,
  todaysMeetings,
} from "../lib/time";
import type { EventKind, TimeEvent, Tone } from "../types";
import { CollapseButton, Dot, ErrorText, Row } from "./Row";

const toneText: Record<Tone, string> = {
  ok: "text-emerald-300",
  busy: "text-amber-300",
  bad: "text-rose-400",
  idle: "text-zinc-500",
};

const shortDate = new Intl.DateTimeFormat("sv", { day: "numeric", month: "short" });

export function TimeCard({ now }: { now: number }) {
  const { events, error, add, remove } = useEvents();
  const [adding, setAdding] = useState(false);

  const { collapsed, toggle } = useCollapsed("tider");

  const next = nextMeeting(events, now);
  const today = todaysMeetings(events, now);
  const due = deadlines(events);

  if (collapsed) {
    return (
      <section className="rounded-xl border border-white/5 bg-white/[0.03] p-2">
        <header className="flex items-center gap-2 pl-2">
          <h2 className="text-sm font-semibold text-zinc-100">Tider</h2>
          {/* The countdown is the one thing worth keeping visible when folded. */}
          <span className="min-w-0 flex-1 truncate text-right text-[11px] text-zinc-400">
            {next && `${next.title} ${countdown(next, now)}`}
          </span>
          <CollapseButton collapsed onClick={toggle} />
        </header>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-white/5 bg-white/[0.03] p-2">
      <header className="flex items-center gap-2 pb-1 pl-2">
        <h2 className="flex-1 text-sm font-semibold text-zinc-100">Tider</h2>
        <SmallButton title={adding ? "Avbryt" : "Lägg till möte eller deadline"} onClick={() => setAdding(!adding)}>
          {adding ? "×" : "+"}
        </SmallButton>
        <CollapseButton collapsed={false} onClick={toggle} />
      </header>

      {error && (
        <Row label="fel">
          <ErrorText>{error}</ErrorText>
        </Row>
      )}

      {adding && (
        <AddForm
          today={localDate(now)}
          onAdd={(event) => {
            add(event);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {next && (
        <Row label="nästa" aside={countdown(next, now)}>
          <Dot tone={minutesUntil(next, now) <= 15 ? "busy" : "ok"} />
          <span className="truncate text-zinc-100">{next.title}</span>
        </Row>
      )}

      {today.length > 0 && <SubHeading>Idag</SubHeading>}
      {today.map((meeting) => (
        <Row key={meeting.id} label={meeting.time ?? ""} aside={<RemoveButton onClick={() => remove(meeting.id)} />}>
          <span className={`truncate ${isPast(meeting, now) ? "text-zinc-500 line-through" : ""}`}>{meeting.title}</span>
        </Row>
      ))}

      {due.length > 0 && <SubHeading>Deadlines</SubHeading>}
      {due.map((deadline) => {
        const days = daysUntil(deadline.date, now);
        return (
          <Row
            key={deadline.id}
            label={shortDate.format(new Date(`${deadline.date}T12:00`))}
            aside={
              <span className="flex items-center gap-1">
                <span className={toneText[deadlineTone(days)]}>{daysLabel(days)}</span>
                <RemoveButton onClick={() => remove(deadline.id)} />
              </span>
            }
          >
            <Dot tone={deadlineTone(days)} />
            <span className="truncate">{deadline.title}</span>
          </Row>
        );
      })}

      {!adding && !next && today.length === 0 && due.length === 0 && (
        <p className="px-2 py-1 text-xs text-zinc-500">Inget inlagt. Tryck + för att lägga till ett möte eller en deadline.</p>
      )}
    </section>
  );
}

type AddFormProps = {
  today: string;
  onAdd: (event: Omit<TimeEvent, "id">) => void;
  onCancel: () => void;
};

function AddForm({ today, onAdd, onCancel }: AddFormProps) {
  const [kind, setKind] = useState<EventKind>("meeting");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("09:00");

  const canSave = title.trim() !== "" && date !== "" && (kind === "deadline" || time !== "");

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    onAdd({ kind, title: title.trim(), date, time: kind === "meeting" ? time : null });
  }

  const input =
    "min-w-0 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-xs text-zinc-100 scheme-dark outline-none focus:border-emerald-400/50";

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
      className="mx-2 mb-2 space-y-2 rounded-lg border border-white/10 bg-black/20 p-2"
    >
      <div className="flex gap-1">
        {(["meeting", "deadline"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setKind(option)}
            className={`flex-1 cursor-pointer rounded-md px-2 py-1 text-xs ${
              kind === option ? "bg-emerald-400/15 text-emerald-300" : "text-zinc-400 hover:bg-white/5"
            }`}
          >
            {option === "meeting" ? "Möte" : "Deadline"}
          </button>
        ))}
      </div>
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={kind === "meeting" ? "Vad för möte?" : "Vad ska vara klart?"}
        className={`${input} w-full`}
      />
      <div className="flex gap-2">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${input} flex-1`} />
        {kind === "meeting" && (
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={input} />
        )}
      </div>
      <button
        type="submit"
        disabled={!canSave}
        className="w-full cursor-pointer rounded-md bg-emerald-500/20 py-1 text-xs text-emerald-200 hover:bg-emerald-500/30 disabled:cursor-default disabled:opacity-40"
      >
        Spara
      </button>
    </form>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className="px-2 pt-1 text-[10px] font-semibold tracking-wide text-zinc-500 uppercase">{children}</h3>;
}

function SmallButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className="grid size-6 cursor-pointer place-items-center rounded-md text-sm text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
    >
      {children}
    </button>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      title="Ta bort"
      aria-label="Ta bort"
      onClick={onClick}
      className="cursor-pointer px-1 text-zinc-600 hover:text-rose-400"
    >
      ×
    </button>
  );
}
