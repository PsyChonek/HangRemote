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

## Try it without a server

```bash
npm install
npm run mock        # demo API on http://localhost:5180
npm run dev         # in a second terminal
```

In the app, import [`plugins/demo.json`](plugins/demo.json).

## Development

Requirements: Node 24, Rust stable and the [Tauri prerequisites](https://tauri.app/start/prerequisites/)
for Windows.

| Command                | What it does                                                   |
| ---------------------- | -------------------------------------------------------------- |
| `npm run dev`          | App in development mode with hot reload.                       |
| `npm run check`        | Types, lint, formatting and unit tests. The same gate CI runs. |
| `npm run test:rust`    | Rust unit tests (plugin validation, request guards).           |
| `npm run build`        | Release build with MSI and NSIS installers.                    |
| `npm run deploy:patch` | Bump, tag and push a release (`deploy:minor`, `deploy:major`). |

The app is a thin Tauri 2 shell. Vue 3 and Tailwind handle the UI. All HTTP goes through one
Rust command that reads the plugin, checks the path, adds the API key and follows redirects only
within the same host.

Releases are built by GitHub Actions from a `v*` tag and published to GitHub Releases. Winget
picks them up from there.

## Privacy

No telemetry and no accounts. [PRIVACY.md](PRIVACY.md) lists what the app stores and sends.

## License

[MIT](LICENSE)
