# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

HangRemote is a Tauri 2 desktop app (Windows first) for managing Hangfire recurring jobs through
a small REST API (contract in `docs/API.md`). It is a public, MIT-licensed repo: never commit
company hostnames, internal URLs or credentials. Real environments live in plugin files in the
user's app data folder, not in the repo.

## Commands

```bash
npm run dev            # Vite on :3420 + Tauri dev window
npm run check          # vue-tsc, eslint, prettier --check, vitest (the CI and release gate)
npm run test:rust      # cargo test for src-tauri
npm run mock           # in-memory API on :5180, use with plugins/demo.json
npm run build          # release build (MSI + NSIS), MSI copied to dist/HangRemote-<version>.msi
npm run deploy:patch   # local release: gate, bump all version files, tag, push, watch CI
npm run winget:manifest -- 1.1.0   # winget manifests from the release MSI (or --msi <path>)
```

Winget: the first version of `PsyChonek.HangRemote` is submitted by hand (manifests from
`scripts/winget-manifest.mjs`, validated with `winget validate`, PR from the PsyChonek fork of
microsoft/winget-pkgs). Later releases update winget from `release.yml` once the repo has the
`WINGET_TOKEN` secret and `WINGET_ENABLED=true` variable.

Verify the release script with `node scripts/release.mjs patch --dry-run`, never via `npm run`.

## Architecture

```
Vue views -> composables (useApi, usePlugins) -> invoke('api_request') -> Rust (reqwest) -> API
```

- `src-tauri/src/plugins.rs`: loads and validates `<app data>/plugins/*.json`.
- `src-tauri/src/api.rs`: the only HTTP path. Checks the request path, resolves the environment
  from the loaded plugin, adds headers and the API key, follows same-origin redirects only.
  Also the GitHub release update check.
- `src-tauri/src/secrets.rs`: API keys in the OS credential store, keyed by plugin, environment
  and origin.
- `src/lib/`: pure logic with vitest tests (cron builder and preview, Windows to IANA time zones,
  catalog grouping, date formatting).
- `src/composables/`: module-level reactive state, no store library.
- AI access: `tauri-plugin-agent-bridge` (git dependency on a release tag of PsyChonek/tauri-plugin-agent-bridge,
  guest package installed from the release asset)
  hosts an MCP server, off by default. The tools are TypeScript in `src/lib/agentTools.ts` (pure,
  tested) and are registered at startup by `src/composables/useAgentBridge.ts`; they call the
  target-aware `remote` functions in `useApi`. Write tools require an explicit `environment` and
  are confirmed in the app (`ConfirmDialog` in `App.vue`).
- `src/locales/{en,cs}.json`: every user-facing string. `locales.test.ts` fails on missing keys.

## Conventions

- Pausing sets the cron to `0 0 31 2 *` and stores the original in `_originalCron` metadata.
- Cron preview uses croner; Hangfire 6-field expressions have seconds first.
- Shared Tailwind classes (`.btn`, `.input`, `.card`, `.chip`, ...) are in `src/style.css`.
- TypeScript strict, no unused locals or parameters. Prettier owns formatting.
- CI runs on GitHub-hosted runners only (public repo, never self-hosted).
