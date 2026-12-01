// Generates the winget manifests for a published release (or a local MSI).
//
//   node scripts/winget-manifest.mjs 1.1.0                 MSI downloaded from the GitHub release
//   node scripts/winget-manifest.mjs 1.0.6 --msi <path>    local MSI, for validating before a release
//   node scripts/winget-manifest.mjs 1.1.0 --out <dir>     write into a winget-pkgs checkout
//
// Output: <out>/manifests/p/PsyChonek/HangRemote/<version>/*.yaml, then run
//   winget validate --manifest <that folder>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ID = 'PsyChonek.HangRemote';
const REPO = 'https://github.com/PsyChonek/HangRemote';
const SCHEMA = '1.28.0';

const args = process.argv.slice(2);
const version = args[0];
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1];
};

if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('Usage: node scripts/winget-manifest.mjs <x.y.z> [--msi <path>] [--out <dir>]');
  process.exit(1);
}

const msiName = `HangRemote_${version}_x64_en-US.msi`;
const installerUrl = `${REPO}/releases/download/v${version}/${msiName}`;
const outRoot = resolve(option('--out') ?? 'dist-installers/winget');
const dir = join(outRoot, 'manifests', 'p', 'PsyChonek', 'HangRemote', version);

async function loadMsi() {
  const local = option('--msi');
  if (local) return resolve(local);
  console.log(`Downloading ${installerUrl}`);
  const response = await fetch(installerUrl);
  if (!response.ok) throw new Error(`download failed: ${response.status} ${installerUrl}`);
  const path = join(tmpdir(), msiName);
  writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  return path;
}

/** Reads a property from the MSI Property table through the Windows Installer COM API. */
function msiProperty(path, name) {
  const script = `
    $i = New-Object -ComObject WindowsInstaller.Installer
    $db = $i.GetType().InvokeMember('OpenDatabase','InvokeMethod',$null,$i,@($env:MSI_PATH,0))
    $v = $db.GetType().InvokeMember('OpenView','InvokeMethod',$null,$db,@("SELECT Value FROM Property WHERE Property='${name}'"))
    $v.GetType().InvokeMember('Execute','InvokeMethod',$null,$v,$null) | Out-Null
    $r = $v.GetType().InvokeMember('Fetch','InvokeMethod',$null,$v,$null)
    $r.GetType().InvokeMember('StringData','GetProperty',$null,$r,1)`;
  return execFileSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, MSI_PATH: path },
  }).trim();
}

const header = (type) =>
  `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${SCHEMA}.schema.json\n\n`;

const msi = await loadMsi();
const sha256 = createHash('sha256').update(readFileSync(msi)).digest('hex').toUpperCase();
const productCode = msiProperty(msi, 'ProductCode');
const upgradeCode = msiProperty(msi, 'UpgradeCode');
const msiVersion = msiProperty(msi, 'ProductVersion');
if (msiVersion !== version) throw new Error(`MSI is version ${msiVersion}, expected ${version}`);

const files = {
  [`${ID}.yaml`]:
    header('version') +
    `PackageIdentifier: ${ID}
PackageVersion: ${version}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: ${SCHEMA}
`,

  [`${ID}.installer.yaml`]:
    header('installer') +
    `PackageIdentifier: ${ID}
PackageVersion: ${version}
Platform:
  - Windows.Desktop
MinimumOSVersion: 10.0.17763.0
InstallerType: wix
Scope: machine
InstallModes:
  - interactive
  - silent
  - silentWithProgress
UpgradeBehavior: install
ProductCode: '${productCode}'
AppsAndFeaturesEntries:
  - DisplayName: HangRemote
    Publisher: Daniel Vazac
    ProductCode: '${productCode}'
    UpgradeCode: '${upgradeCode}'
Installers:
  - Architecture: x64
    InstallerUrl: ${installerUrl}
    InstallerSha256: ${sha256}
ManifestType: installer
ManifestVersion: ${SCHEMA}
`,

  [`${ID}.locale.en-US.yaml`]:
    header('defaultLocale') +
    `PackageIdentifier: ${ID}
PackageVersion: ${version}
PackageLocale: en-US
Publisher: Daniel Vazac
PublisherUrl: https://github.com/PsyChonek
PublisherSupportUrl: ${REPO}/issues
Author: Daniel Vazac
PackageName: HangRemote
PackageUrl: ${REPO}
License: MIT
LicenseUrl: ${REPO}/blob/master/LICENSE
Copyright: Copyright (c) 2026 Daniel Vazac
ShortDescription: Manage Hangfire recurring jobs from your desktop.
Description: |-
  HangRemote is a desktop client for Hangfire recurring jobs exposed over a REST API.
  Create, edit, pause and run jobs across environments, with a visual cron editor that shows
  the next runs, a metadata catalog and extra confirmations on production.
Moniker: hangremote
Tags:
  - cron
  - hangfire
  - jobs
  - scheduler
  - developer-tools
ReleaseNotesUrl: ${REPO}/releases/tag/v${version}
ManifestType: defaultLocale
ManifestVersion: ${SCHEMA}
`,
};

mkdirSync(dir, { recursive: true });
for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);

console.log(`ProductCode ${productCode}  UpgradeCode ${upgradeCode}  SHA256 ${sha256}`);
console.log(`Wrote ${dir}\nValidate: winget validate --manifest "${dir}"`);
