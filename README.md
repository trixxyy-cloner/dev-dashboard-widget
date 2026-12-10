# Kontrolltornet

A small always-on-desktop widget for Windows that keeps track of my day and my projects at a glance:

- **Tider** – meetings and deadlines typed into the widget: countdown to the next meeting, today's meetings, days left to each deadline
- **Local git** – current branch, uncommitted files, commits ahead/behind
- **GitHub** – latest commit, open pull requests, latest Actions run
- **Deploy** – production deploy status that Vercel reports back to GitHub as a commit status (no Vercel token needed)
- **DigitalOcean** – every App Platform app and its deploy phase (each running app costs money); hidden without a token

Click a project name to open its repo, or any row to open that page. Refreshes every 2 minutes, or on demand. Lives in the system tray (left-click toggles the widget, right-click for refresh/config/quit) and starts with Windows.

Drag the widget by its header; dropped near an edge or corner of any monitor it snaps into place. "Lås position" in the tray menu pins it, and if its monitor is disconnected it moves to the primary one.

Built with **Tauri v2** (Rust) + **React** + **TypeScript** + **Tailwind CSS v4**. All API calls happen on the Rust side, so tokens never reach the web view or the repo.

## Configuration

On first start the app writes `%APPDATA%\dev-dashboard-widget\config.json`. Open it with the ☰ button in the widget. Meetings and deadlines are kept next to it in `events.json`. (The folder keeps the project's old name, Dev Dashboard, so existing settings carry over.)

```json
{
  "refreshSeconds": 120,
  "startWithWindows": true,
  "lockPosition": false,
  "githubToken": null,
  "digitaloceanToken": null,
  "projects": [
    {
      "name": "Portfolio",
      "repo": "owner/repo",
      "localPath": "C:/path/to/repo",
      "note": null
    }
  ]
}
```

- `githubToken` – optional; falls back to the GitHub CLI (`gh auth token`).
- `digitaloceanToken` – create at cloud.digitalocean.com → API → Tokens (read scope is enough).
- Any field left `null` simply hides that source.

## Development

Requires Node, Rust and the Tauri prerequisites for Windows.

```bash
npm install
npm run tauri dev      # run with hot reload
npm run tauri build    # installer in src-tauri/target/release/bundle/nsis
cd src-tauri && cargo test
```
