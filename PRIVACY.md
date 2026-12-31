# HangRemote privacy policy

Last updated: 31 December 2026

This policy covers the HangRemote desktop app, published by PsyChonek (Daniel Vazac) at
<https://github.com/PsyChonek/HangRemote>.

HangRemote has no user accounts, telemetry, analytics, advertising or crash reporting. The
publisher runs no server that receives data from the app. The app connects to the servers you
configure and to GitHub to check for updates.

## Data stored on your computer

| Data                                                                                          | Where                                           | How long                                                |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| Connection plugins: server names, URLs, colors, API key header name and extra request headers | `%APPDATA%\dev.vazac.hangremote\plugins`, JSON  | Until you remove the plugin                             |
| API keys                                                                                      | Windows Credential Manager                      | Until you clear the key or remove the plugin            |
| Preferences: language, dark mode, selected environment                                        | `%LOCALAPPDATA%\dev.vazac.hangremote\EBWebView` | Until you delete the folder                             |
| Job draft, only if you click **Save draft**: name, type, schedule, data and metadata          | Same folder                                     | Until you discard the draft or save a job from the form |
| Original schedules of jobs you paused, with the job number                                    | Same folder                                     | Until you resume the job or delete the folder           |
| Activity log: time, request method, path, status and error text, which can contain the URL    | Memory only, last 500 entries                   | Until you clear the log or close the app                |

Versions up to 1.1.0 use folders named `com.vazac.hangremote`. Newer versions move them to the
new name on first start.

Plugin files, preferences and drafts are not encrypted by the app. Do not put passwords or
tokens in a plugin's `headers` field or in a draft. Use the API key field for secrets.

If your organization uses Windows roaming profiles, Windows may copy plugin files and
credentials to other computers you sign in to.

## Data sent to the servers you configure

HangRemote sends requests to the `baseUrl` of the environments in your plugins, to load jobs and
metadata options and to carry out the changes you make. A request can contain:

- the API key you saved for that environment, in the header the plugin names
- the extra headers from the plugin
- job names, types, schedules, time zones, data and metadata
- the app name and version (`HangRemote/<version>`)

As with any network connection, the server also sees your IP address. Job data comes from your
server and can contain personal data if your organization puts it there. The operator of each
server decides how that data is used and how long it is kept, so ask them about access or
deletion on the server.

### Redirects

HangRemote follows a redirect only when it stays on the same origin (scheme, host and port), and
at most five times. It does not follow redirects to another origin, so your API key and request
data are not forwarded there.

## Update check

Each time the app starts, and when you check for updates in **Settings**, HangRemote asks
`api.github.com` for the latest release. GitHub receives your IP address and the app name and
version. The request contains no server settings, API keys or job data. The app has no setting to
turn the startup check off; you can block `api.github.com` in your firewall and the rest of the
app keeps working. GitHub handles the request under the
[GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## AI access

AI access is off until you turn it on in **Settings**. HangRemote then runs a local MCP server on
`127.0.0.1` that only accepts requests with your access token. The on/off state, port, token and
the tools you allowed to run without asking are stored unencrypted in
`%APPDATA%\dev.vazac.hangremote\agent-bridge.json`. Recent agent calls are kept in memory until
you close the app.

An agent you connect can read environment names and job details, including job data and metadata,
and can ask to change jobs. It does not receive API keys, plugin headers or base URLs. The agent
may send what it reads to its AI provider, whose own privacy policy applies. Changes need your
confirmation in the app unless you turned on **Run without asking** for that tool. To stop
access, turn AI access off or click **Regenerate token**.

## Other software and links

The app window uses Microsoft Edge WebView2, a Windows component covered by the
[Microsoft Privacy Statement](https://www.microsoft.com/privacy/privacystatement). Links to a
Hangfire dashboard or to GitHub open in your browser, where the policy of that site applies.

The publisher does not sell or share your data, and does not receive it through the app.

## Security

- API keys are kept in Windows Credential Manager, not in plugin files. A saved key is not
  displayed again.
- Each key is tied to the origin it was saved for. If a plugin later points to another origin,
  the key is not sent there.
- Connections to `https://` servers are encrypted with TLS and the certificate is checked.
  HangRemote also accepts `http://` addresses. Those connections are not encrypted, so the API
  key and job data can be read on the network. Use `https://` outside your own computer.

## Your controls

- **Change a server:** edit the plugin file (**Settings**, **Open folder**) or import a new version.
- **Delete an API key:** click **Clear** next to the environment in **Settings**.
- **Delete a connection:** click **Remove** on the plugin in **Settings**. This deletes the plugin
  file and the API keys saved for its current environments.
- **Delete everything:** remove your plugins in **Settings**, close the app, then delete
  `%APPDATA%\dev.vazac.hangremote` and `%LOCALAPPDATA%\dev.vazac.hangremote`.

Uninstalling the app does not delete saved API keys and can leave the folders above in place.
Remove your plugins before you uninstall. If you deleted a plugin file by hand, open Windows
Credential Manager and remove any remaining entries that contain `HangRemote`.

## Changes and contact

Changes to this policy are published in this file, and its
[history](https://github.com/PsyChonek/HangRemote/commits/master/PRIVACY.md) shows every earlier
version. For questions, open an issue at <https://github.com/PsyChonek/HangRemote/issues>. Issues
are public, so leave out API keys, internal addresses and personal data.
