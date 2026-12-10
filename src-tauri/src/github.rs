use crate::source::{check_status, command};
use futures::future::join_all;
use serde::{Deserialize, Serialize};

const API: &str = "https://api.github.com";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubStatus {
    pub url: String,
    pub last_commit: Option<Commit>,
    pub open_prs: usize,
    pub prs_url: String,
    pub pulls: Vec<PullRequest>,
    pub ci: Option<CiRun>,
    pub deploy: Option<Deploy>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PullRequest {
    pub number: u64,
    pub title: String,
    pub url: String,
    pub draft: bool,
    pub updated_at: String,
    /// success | pending | failure for the checks on the PR's latest commit; None without checks.
    pub checks: Option<String>,
}

#[derive(Deserialize)]
struct ApiPull {
    number: u64,
    title: String,
    html_url: String,
    #[serde(default)]
    draft: bool,
    updated_at: String,
    head: ApiHead,
}

#[derive(Deserialize)]
struct ApiHead {
    sha: String,
}

#[derive(Deserialize)]
struct ApiCheckRuns {
    check_runs: Vec<ApiCheckRun>,
}

#[derive(Deserialize)]
struct ApiCheckRun {
    status: String,
    conclusion: Option<String>,
}

/// One verdict for a PR: any failed check fails it, then any unfinished one keeps it pending.
fn summarize_checks(runs: &[ApiCheckRun]) -> Option<String> {
    if runs.is_empty() {
        return None;
    }
    let failed = runs.iter().any(|r| {
        matches!(r.conclusion.as_deref(), Some("failure" | "timed_out" | "action_required" | "startup_failure"))
    });
    let verdict = if failed {
        "failure"
    } else if runs.iter().any(|r| r.status != "completed") {
        "pending"
    } else {
        "success"
    };
    Some(verdict.to_string())
}

async fn pull_request(client: &reqwest::Client, token: &str, repo: &str, pull: ApiPull) -> PullRequest {
    let checks_path = format!("/repos/{repo}/commits/{}/check-runs?per_page=50", pull.head.sha);
    // Best effort: a PR without readable checks is still worth listing.
    let checks = get::<ApiCheckRuns>(client, token, &checks_path)
        .await
        .ok()
        .and_then(|c| summarize_checks(&c.check_runs));
    PullRequest {
        number: pull.number,
        title: pull.title,
        url: pull.html_url,
        draft: pull.draft,
        updated_at: pull.updated_at,
        checks,
    }
}

/// A hosting provider's status on the latest default-branch commit (e.g. Vercel).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deploy {
    pub provider: String,
    /// success | pending | failure | error
    pub state: String,
    pub url: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub sha: String,
    pub message: String,
    pub date: String,
    pub url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CiRun {
    pub name: String,
    /// queued | in_progress | completed
    pub status: String,
    /// success | failure | cancelled | ... (only when completed)
    pub conclusion: Option<String>,
    pub url: String,
}

#[derive(Deserialize)]
struct ApiCommit {
    sha: String,
    html_url: String,
    commit: ApiCommitInner,
}

#[derive(Deserialize)]
struct ApiCommitInner {
    message: String,
    committer: ApiCommitter,
}

#[derive(Deserialize)]
struct ApiCommitter {
    date: String,
}

#[derive(Deserialize)]
struct ApiCombinedStatus {
    statuses: Vec<ApiStatus>,
}

#[derive(Deserialize)]
struct ApiStatus {
    context: String,
    state: String,
    target_url: Option<String>,
    updated_at: String,
}

/// Contexts of commit statuses that hosting providers post back to GitHub.
const DEPLOY_PROVIDERS: [&str; 1] = ["Vercel"];

fn find_deploy(statuses: Vec<ApiStatus>) -> Option<Deploy> {
    statuses
        .into_iter()
        .find_map(|s| {
            let provider = DEPLOY_PROVIDERS.iter().find(|p| s.context.starts_with(**p))?;
            Some(Deploy { provider: provider.to_string(), state: s.state, url: s.target_url, updated_at: s.updated_at })
        })
}

#[derive(Deserialize)]
struct ApiRuns {
    workflow_runs: Vec<ApiRun>,
}

#[derive(Deserialize)]
struct ApiRun {
    name: Option<String>,
    status: String,
    conclusion: Option<String>,
    html_url: String,
}

/// Falls back to the logged-in GitHub CLI so no extra token has to be created.
pub async fn resolve_token(configured: Option<&str>) -> Option<String> {
    if let Some(token) = configured {
        return Some(token.to_string());
    }
    let output = command("gh").args(["auth", "token"]).output().await.ok()?;
    let token = String::from_utf8_lossy(&output.stdout).trim().to_string();
    (output.status.success() && !token.is_empty()).then_some(token)
}

async fn get<T: for<'de> Deserialize<'de>>(client: &reqwest::Client, token: &str, path: &str) -> Result<T, String> {
    let response = client
        .get(format!("{API}{path}"))
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|e| format!("Nätverksfel: {e}"))?;
    check_status(response).await?.json().await.map_err(|e| e.to_string())
}

pub async fn status(client: &reqwest::Client, token: &str, repo: &str) -> Result<GithubStatus, String> {
    let commits_path = format!("/repos/{repo}/commits?per_page=1");
    let prs_path = format!("/repos/{repo}/pulls?state=open&per_page=50");
    let runs_path = format!("/repos/{repo}/actions/runs?per_page=1");
    // HEAD resolves to the default branch, which is what gets deployed to production.
    let status_path = format!("/repos/{repo}/commits/HEAD/status");
    let (commits, prs, runs, status) = tokio::join!(
        get::<Vec<ApiCommit>>(client, token, &commits_path),
        get::<Vec<ApiPull>>(client, token, &prs_path),
        get::<ApiRuns>(client, token, &runs_path),
        get::<ApiCombinedStatus>(client, token, &status_path),
    );

    // Commits decide whether the repo is reachable at all; PRs and CI are best effort.
    let last_commit = commits?.into_iter().next().map(|c| Commit {
        sha: c.sha.chars().take(7).collect(),
        message: c.commit.message.lines().next().unwrap_or_default().to_string(),
        date: c.commit.committer.date,
        url: c.html_url,
    });
    let ci = runs.ok().and_then(|r| r.workflow_runs.into_iter().next()).map(|r| CiRun {
        name: r.name.unwrap_or_else(|| "CI".into()),
        status: r.status,
        conclusion: r.conclusion,
        url: r.html_url,
    });

    let pulls = join_all(prs.unwrap_or_default().into_iter().map(|p| pull_request(client, token, repo, p))).await;

    Ok(GithubStatus {
        url: format!("https://github.com/{repo}"),
        last_commit,
        open_prs: pulls.len(),
        prs_url: format!("https://github.com/{repo}/pulls"),
        pulls,
        ci,
        deploy: status.ok().and_then(|s| find_deploy(s.statuses)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn status(context: &str) -> ApiStatus {
        ApiStatus { context: context.into(), state: "success".into(), target_url: None, updated_at: "2026-11-22T10:00:00Z".into() }
    }

    #[test]
    fn find_deploy_picks_vercel_status() {
        let deploy = find_deploy(vec![status("ci/lint"), status("Vercel")]).expect("deploy");
        assert_eq!(deploy.provider, "Vercel");
    }

    fn run(status: &str, conclusion: Option<&str>) -> ApiCheckRun {
        ApiCheckRun { status: status.into(), conclusion: conclusion.map(Into::into) }
    }

    #[test]
    fn summarize_checks_without_runs_is_none() {
        assert_eq!(summarize_checks(&[]), None);
    }

    #[test]
    fn summarize_checks_failure_wins_over_pending() {
        let runs = [run("in_progress", None), run("completed", Some("failure"))];
        assert_eq!(summarize_checks(&runs).as_deref(), Some("failure"));
    }

    #[test]
    fn summarize_checks_unfinished_run_is_pending() {
        let runs = [run("completed", Some("success")), run("queued", None)];
        assert_eq!(summarize_checks(&runs).as_deref(), Some("pending"));
    }

    #[test]
    fn summarize_checks_all_done_is_success() {
        let runs = [run("completed", Some("success")), run("completed", Some("skipped"))];
        assert_eq!(summarize_checks(&runs).as_deref(), Some("success"));
    }

    #[test]
    fn find_deploy_without_provider_status_is_none() {
        assert!(find_deploy(vec![status("ci/lint")]).is_none());
    }
}
