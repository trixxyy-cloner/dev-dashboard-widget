import { openUrl } from "@tauri-apps/plugin-opener";
import type { ReactNode } from "react";
import type { Tone } from "../types";

const dotColor: Record<Tone, string> = {
  ok: "bg-emerald-400",
  busy: "bg-amber-400 animate-pulse",
  bad: "bg-rose-500",
  idle: "bg-zinc-500",
};

export function Dot({ tone }: { tone: Tone }) {
  return <span className={`size-2 shrink-0 rounded-full ${dotColor[tone]}`} />;
}

type RowProps = {
  label: string;
  url?: string | null;
  children: ReactNode;
  aside?: ReactNode;
};

/** One line in a project card; clickable when it has a URL. */
export function Row({ label, url, children, aside }: RowProps) {
  const content = (
    <>
      <span className="w-12 shrink-0 font-mono text-[10px] tracking-wide text-zinc-500 uppercase">{label}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2 truncate">{children}</span>
      {aside && <span className="shrink-0 text-[11px] text-zinc-500">{aside}</span>}
    </>
  );
  const base = "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-zinc-300";

  if (!url) return <div className={base}>{content}</div>;
  return (
    <button type="button" onClick={() => void openUrl(url)} className={`${base} cursor-pointer hover:bg-white/5`} title={url}>
      {content}
    </button>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return <span className="truncate text-rose-400/90">{children}</span>;
}

/** Chevron in a card header that folds the card to just its header. */
export function CollapseButton({ collapsed, onClick }: { collapsed: boolean; onClick: () => void }) {
  const title = collapsed ? "Fäll ut" : "Fäll ihop";
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-expanded={!collapsed}
      onClick={onClick}
      className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-zinc-500 hover:bg-white/10 hover:text-zinc-100"
    >
      <svg
        viewBox="0 0 24 24"
        className={`size-3.5 transition-transform ${collapsed ? "-rotate-90" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
