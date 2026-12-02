// Copies the MSI of the current version to dist/<productName>-<version>.msi after `tauri build`,
// the same place LogLooker and SqlPlanForDummies put theirs.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const { productName, version } = conf;
const msiDir = 'src-tauri/target/release/bundle/msi';
const prefix = `${productName}_${version}_`;

const msi = existsSync(msiDir)
  ? readdirSync(msiDir).find((name) => name.startsWith(prefix) && name.endsWith('.msi'))
  : undefined;
if (!msi) {
  console.error(`MSI for ${productName} ${version} not found in ${msiDir}`);
  process.exit(1);
}

mkdirSync('dist', { recursive: true });
const dest = join('dist', `${productName}-${version}.msi`);
copyFileSync(join(msiDir, msi), dest);
console.log(`MSI copied to ${dest}`);
