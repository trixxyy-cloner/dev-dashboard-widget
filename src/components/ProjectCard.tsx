import { openUrl } from "@tauri-apps/plugin-opener";
import { useCollapsed } from "../hooks/useCollapsed";
import { checksTone, ciLabel, ciTone, deployLabel, deployTone, timeAgo } from "../lib/status";
import type { GithubStatus, LocalStatus, ProjectStatus, Source, Tone } from "../types";
import { CollapseButton, Dot, ErrorText, Row } from "./Row";

type Props = { project: ProjectStatus; now: number };

export function ProjectCard({ project, now }: Props) {
  const { repoUrl } = project;
  const { collapsed, toggle } = useCollapsed(`project:${project.name}`);
  return (
    <section className="rounded-xl border border-white/5 bg-white/[0.03] p-2">
      <header className={`flex items-center gap-2 pl-2 ${collapsed ? "" : "pb-1"}`}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-zinc-100">
          {repoUrl ? (
            <button
              type="button"
              onClick={() => void openUrl(repoUrl)}
              title={repoUrl}
              className="cursor-pointer hover:text-emerald-300 hover:underline"
            >
              {project.name}
            </button>
          ) : (
            project.name
          )}
        </h2>
        {project.note && (
          <span className="truncate rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] text-amber-300">{project.note}</span>
        )}
        {collapsed && <Summary project={project} />}
        <CollapseButton collapsed={collapsed} onClick={toggle} />
      </header>
      {!collapsed && (
        <>
          <LocalRow source={project.local} />
          <GithubRows source={project.github} now={now} />
        </>
      )}
    </section>
  );
}

/** The card's status as dots (local, CI, deploy) plus open PRs, for the folded header. */
function Summary({ project }: { project: ProjectStatus }) {
  const { local, github } = project;
  const tones: { label: string; tone: Tone }[] = [];
  if (local.state === "ok") {
    const clean = local.data.changedFiles === 0 && local.data.ahead === 0;
    tones.push({ label: clean ? "lokal: ren" : "lokal: ändringar", tone: clean ? "ok" : "busy" });
  } else if (local.state === "error") {
    tones.push({ label: "lokal: fel", tone: "bad" });
  }
  if (github.state === "error") tones.push({ label: "github: fel", tone: "bad" });
  if (github.state === "ok" && github.data.ci) {
    tones.push({ label: `ci: ${ciLabel(github.data.ci)}`, tone: ciTone(github.data.ci) });
  }
  if (github.state === "ok" && github.data.deploy) {
    const { state } = github.data.deploy;
    tones.push({ label: `deploy: ${deployLabel(state)}`, tone: deployTone(state) });
  }
  const openPrs = github.state === "ok" ? github.data.openPrs : 0;

  return (
    <span className="flex shrink-0 items-center gap-1.5" title={tones.map((t) => t.label).join(" · ")}>
      {openPrs > 0 && <span className="text-[10px] text-sky-300">{openPrs} PR</span>}
      {tones.map((t) => (
        <Dot key={t.label} tone={t.tone} />
      ))}
    </span>
  );
}

function LocalRow({ source }: { source: Source<LocalStatus> }) {
  if (source.state === "off") return null;
  if (source.state === "error") {
    return (
      <Row label="lokal">
        <ErrorText>{source.message}</ErrorText>
      </Row>
    );
  }
  const { branch, changedFiles, ahead, behind } = source.data;
  const clean = changedFiles === 0 && ahead === 0;
  return (
    <Row
      label="lokal"
      aside={
        <span className="font-mono">
          {ahead > 0 && <span className="text-amber-300">↑{ahead} </span>}
          {behind > 0 && <span className="text-sky-300">↓{behind}</span>}
        </span>
      }
    >
      <Dot tone={clean ? "ok" : "busy"} />
      <span className="truncate font-mono text-zinc-200">{branch}</span>
      {changedFiles > 0 && <span className="text-amber-300">{changedFiles} ändrade</span>}
    </Row>
  );
}

function GithubRows({ source, now }: { source: Source<GithubStatus>; now: number }) {
  if (source.state === "off") return null;
  if (source.state === "error") {
    return (
      <Row label="github">
        <ErrorText>{source.message}</ErrorText>
      </Row>
    );
  }
  const { lastCommit, ci, pulls, prsUrl, url, deploy } = source.data;
  return (
    <>
      <Row label="commit" url={lastCommit?.url ?? url} aside={lastCommit && timeAgo(lastCommit.date, now)}>
        {lastCommit ? (
          <>
            <span className="font-mono text-violet-300">{lastCommit.sha}</span>
            <span className="truncate">{lastCommit.message}</span>
          </>
        ) : (
          <span className="text-zinc-500">inga commits</span>
        )}
      </Row>
      {ci && (
        <Row label="ci" url={ci.url}>
          <Dot tone={ciTone(ci)} />
          <span className="truncate">{ci.name}</span>
          <span className="text-zinc-500">{ciLabel(ci)}</span>
        </Row>
      )}
      {pulls.length === 0 ? (
        <Row label="pr" url={prsUrl}>
          <span className="text-zinc-500">inga öppna</span>
        </Row>
      ) : (
        pulls.map((pr, index) => (
          // Label only on the first row so the PRs read as one group.
          <Row key={pr.number} label={index === 0 ? "pr" : ""} url={pr.url} aside={timeAgo(pr.updatedAt, now)}>
            {pr.checks && <Dot tone={checksTone(pr.checks)} />}
            <span className="font-mono text-sky-300">#{pr.number}</span>
            <span className={`truncate ${pr.draft ? "text-zinc-500" : ""}`}>
              {pr.draft && "utkast: "}
              {pr.title}
            </span>
          </Row>
        ))
      )}
      {deploy && (
        <Row label="deploy" url={deploy.url} aside={timeAgo(deploy.updatedAt, now)}>
          <Dot tone={deployTone(deploy.state)} />
          <span>{deploy.provider}</span>
          <span className="text-zinc-500">{deployLabel(deploy.state)}</span>
        </Row>
      )}
    </>
  );
}
