// Mirrors the Serialize structs in src-tauri/src.

export type Source<T> =
  | { state: "ok"; data: T }
  | { state: "error"; message: string }
  | { state: "off" };

export type LocalStatus = {
  branch: string;
  changedFiles: number;
  ahead: number;
  behind: number;
};

export type Commit = { sha: string; message: string; date: string; url: string };

export type CiRun = {
  name: string;
  status: string;
  conclusion: string | null;
  url: string;
};

export type Deploy = {
  provider: string;
  state: string;
  url: string | null;
  updatedAt: string;
};

export type PullRequest = {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  updatedAt: string;
  checks: "success" | "pending" | "failure" | null;
};

export type GithubStatus = {
  url: string;
  lastCommit: Commit | null;
  openPrs: number;
  prsUrl: string;
  pulls: PullRequest[];
  ci: CiRun | null;
  deploy: Deploy | null;
};

export type DoApp = {
  name: string;
  phase: string;
  liveUrl: string | null;
  consoleUrl: string;
  updatedAt: string | null;
};

export type ProjectStatus = {
  name: string;
  note: string | null;
  repoUrl: string | null;
  local: Source<LocalStatus>;
  github: Source<GithubStatus>;
};

export type Dashboard = {
  refreshSeconds: number;
  lockPosition: boolean;
  fetchedMs: number;
  projects: ProjectStatus[];
  digitalocean: Source<DoApp[]>;
};

export type Tone = "ok" | "busy" | "bad" | "idle";

export type EventKind = "meeting" | "deadline";

/** A meeting or deadline typed into the widget; date/time are local, as the inputs give them. */
export type TimeEvent = {
  id: string;
  kind: EventKind;
  title: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:MM", meetings only. */
  time: string | null;
};
