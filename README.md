<div align="center">

<img src="public/icon.png" width="96" height="96" alt="HangRemote logo" />

# HangRemote

**Manage Hangfire recurring jobs from your desktop.**

Create, edit, pause and run jobs across test and production, with a visual cron editor that
shows exactly when each job fires next.

[![Release](https://img.shields.io/github/v/release/PsyChonek/HangRemote?label=release)](https://github.com/PsyChonek/HangRemote/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/PsyChonek/HangRemote/total)](https://github.com/PsyChonek/HangRemote/releases)
[![CI](https://github.com/PsyChonek/HangRemote/actions/workflows/ci.yml/badge.svg)](https://github.com/PsyChonek/HangRemote/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Windows](https://img.shields.io/badge/platform-Windows-0078D6)

<img src="docs/screenshots/jobs.png" alt="HangRemote job list" width="860" />

</div>

## Install

```powershell
winget install PsyChonek.HangRemote
```

Or download the `.msi` or setup `.exe` from the [latest release](https://github.com/PsyChonek/HangRemote/releases/latest).
HangRemote checks GitHub for new versions on startup and tells you when one is out.

## What it does

- **All your environments in one window.** Switch between staging and production with one
  click. Production gets a red bar, asks before running a job and makes you type the job name
  before deleting it.
- **Cron without guesswork.** Pick "weekdays at 08:00" with a few clicks or type the expression
  yourself. You see a plain-language description and the next runs in the job's time zone and
  yours, daylight saving time included. Six-field Hangfire expressions with seconds work too.
- **A catalog of what is configured where.** See every metadata key your server supports, with
  types, defaults and the jobs that use it. The same view lists data keys and which job types
  use them.
- **Pause and resume.** Hangfire has no pause for recurring jobs, so HangRemote parks the cron
  on 31 February and restores the original when you resume.
- **Plugins instead of hardcoded servers.** A connection is a small JSON file. Share one with
  your team and everyone has the same environments.
- **API keys stay out of files.** Keys go into the Windows Credential Manager, are bound to the
  host they were saved for and never reach the UI layer.
- **AI access, off by default.** Let Claude Code or another MCP client list, trigger, pause and
  reschedule jobs through the running app. Every change asks you first.
- **English and Czech**, light and dark mode.

<table>
  <tr>
    <td><img src="docs/screenshots/cron-editor.png" alt="Cron editor with next runs" /></td>
    <td><img src="docs/screenshots/catalog.png" alt="Metadata catalog" /></td>
  </tr>
  <tr>
    <td align="center">Cron editor with next runs</td>
    <td align="center">Metadata catalog</td>
  </tr>
</table>

## Connect your server

HangRemote talks to a small REST API next to your Hangfire server. The contract is short and
documented in [docs/API.md](docs/API.md); [`scripts/mock-api.mjs`](scripts/mock-api.mjs) is a
working reference implementation.

Then describe the server in a plugin. Open **Settings**, click **Add example** and edit the
file, or import your own:

```json
{
  "$schema": "https://raw.githubusercontent.com/PsyChonek/HangRemote/master/plugin.schema.json",
  "id": "acme",
  "name": "Acme",
  "metadataOptionsPath": "/recurringJob/metadata-options",
  "auth": { "header": "X-Api-Key" },
  "environments": [
    {
      "id": "staging",
      "name": "Staging",
      "baseUrl": "https://jobs-staging.acme.com/api/v1",
      "color": "amber"
    },
    {
      "id": "production",
      "name": "Production",
      "baseUrl": "https://jobs.acme.com/api/v1",
      "color": "red",
      "production": true,
      "dashboardUrl": "https://jobs.acme.com/hangfire"
    }
  ]
}
```

| Field                 | Required | Purpose                                                                       |
| --------------------- | -------- | ----------------------------------------------------------------------------- |
| `id`                  | yes      | Lowercase letters, digits and hyphens. The file is saved as `<id>.json`.      |
| `name`                | yes      | Shown in the header.                                                          |
| `environments`        | yes      | `id`, `name`, `baseUrl`, plus optional `color`, `production`, `dashboardUrl`. |
| `metadataOptionsPath` | no       | Endpoint listing supported metadata keys. Powers the Catalog and form hints.  |
| `auth`                | no       | Header name (and optional `prefix` such as `"Bearer "`) for an API key.       |
| `headers`             | no       | Extra non-secret headers sent with every request.                             |

Plugins live in `%APPDATA%\com.vazac.hangremote\plugins`. **Open folder** in Settings takes you
there. The full schema is in [plugin.schema.json](plugin.schema.json), so editors with JSON
schema support autocomplete the file for you.

## Use it from an AI agent

HangRemote can host an MCP server so an AI agent such as Claude Code works with your jobs
through the running app, with the environments and API keys you already set up. It is built
on the tauri-plugin-agent-bridge plugin.

1. Open **Settings**, section **AI access**, and tick **Enable AI access**. The status shows the
   port (47822 by default; change it there if something else uses it).
2. Click **Copy** next to **Connect Claude Code** and run the command in a terminal. It looks
   like this, with your token in place of `<token>`:

   ```
   claude mcp add --transport http hangremote http://127.0.0.1:47822/mcp --header "Authorization: Bearer <token>"
   ```

   Add `--scope user` to use HangRemote from every project, not only the current folder.

3. Keep HangRemote running and ask the agent, for example "which jobs on demo/staging are
   paused?" or "move the nightly export on staging to 03:00".

Tools:

| Tool                  | Access | What it does                                                                |
| --------------------- | ------ | --------------------------------------------------------------------------- |
| `list_environments`   | read   | Configured environments, which one is selected, which are production.       |
| `list_jobs`           | read   | Jobs of an environment with schedule, paused state, next and last run.      |
| `get_job`             | read   | One job in full: data, metadata, next runs, original cron of a paused job.  |
| `get_catalog`         | read   | Metadata keys, data keys or job types in use, like the Catalog screen.      |
| `trigger_job`         | write  | Run a job now.                                                              |
| `pause_job`           | write  | Pause a job (cron on 31 February, original kept in `_originalCron`).        |
| `resume_job`          | write  | Resume a paused job with its original schedule.                             |
| `update_job_schedule` | write  | Change the cron and time zone. A paused job stays paused with the new cron. |
| `create_job`          | write  | Create a job.                                                               |
| `delete_job`          | write  | Delete a job.                                                               |

How it stays safe:

- The server is off until you enable it, listens on `127.0.0.1` only and needs the token.
  **Regenerate token** locks out every connected agent.
- Tools take an `environment` such as `demo/staging` (the ids from `list_environments`). Read
  tools default to the environment selected in the app; write tools require it, so an agent
  never changes whatever happens to be on screen.
- Every write asks you in the app first and lists every value it will send: environment, job,
  old and new schedule, data and metadata. Long values are cut and hidden characters are shown
  as escapes, and arguments the question could not show are refused. On a production
  environment you type the environment name to allow it. **Run without asking** turns the
  question off per tool, for every environment including production.
- The agent never sees API keys, plugin headers or base URLs. Changes go through the same code
  as the buttons in the app, and the job list refreshes the same way.
- **Recent activity** in Settings shows every call the agent made.

## Try it without a server

```bash
npm install
npm run mock        # demo API on http://localhost:5180
npm run dev         # in a second terminal
```

In the app, import [`plugins/demo.json`](plugins/demo.json).

## Development

Requirements: Node 24, Rust stable and the [Tauri prerequisites](https://tauri.app/start/prerequisites/)
for Windows. The agent bridge plugin is not published yet: clone tauri-plugin-agent-bridge
two levels above this repository (`../../tauri-plugin-agent-bridge`), where `Cargo.toml` and
`package.json` expect it.

| Command                | What it does                                                       |
| ---------------------- | ------------------------------------------------------------------ |
| `npm run dev`          | App in development mode with hot reload.                           |
| `npm run check`        | Types, lint, formatting and unit tests. The same gate CI runs.     |
| `npm run test:rust`    | Rust unit tests (plugin validation, request guards).               |
| `npm run build`        | Release build with MSI and NSIS installers, MSI copied to `dist/`. |
| `npm run deploy:patch` | Bump, tag and push a release (`deploy:minor`, `deploy:major`).     |

The app is a thin Tauri 2 shell. Vue 3 and Tailwind handle the UI. All HTTP goes through one
Rust command that reads the plugin, checks the path, adds the API key and follows redirects only
within the same host.

Releases are built by GitHub Actions from a `v*` tag and published to GitHub Releases. Winget
picks them up from there.

## License

[MIT](LICENSE)
