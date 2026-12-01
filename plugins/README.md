# Plugins

Connection plugins for HangRemote. Each file describes one job scheduler API and its
environments (schema: [`plugin.schema.json`](../plugin.schema.json)).

| File           | Purpose                                                 |
| -------------- | ------------------------------------------------------- |
| `example.json` | Template. Settings > **Add example** installs this one. |
| `demo.json`    | Points at the mock API from `npm run mock`.             |

Any other file in this folder is ignored by git, so you can keep your own plugins next to the
examples without committing company URLs. Install one with Settings > **Import file**, or copy
it into `%APPDATA%\com.vazac.hangremote\plugins`.
