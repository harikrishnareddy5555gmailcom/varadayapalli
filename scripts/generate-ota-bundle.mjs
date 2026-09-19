import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import * as fflate from 'fflate';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

/**
 * Resolves the next sequential web bundle version formatted as YYYY.MM.DD.N.
 * Evaluates the current UTC date and increments the revision number N.
 */
export function resolveNextWebBundleVersion() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const todayPrefix = `${year}.${month}.${day}`;

  let maxRevision = 0;
  const manifestPaths = [
    path.resolve(process.cwd(), 'public', 'ota', 'manifest.json'),
    path.resolve(process.cwd(), 'dist', 'ota', 'manifest.json'),
  ];

  for (const mPath of manifestPaths) {
    if (existsSync(mPath)) {
      try {
        const manifest = JSON.parse(readFileSync(mPath, 'utf-8'));
        if (typeof manifest?.version === 'string' && manifest.version.startsWith(todayPrefix)) {
          const parts = manifest.version.split('.');
          const rev = Number(parts[3]);
          if (!Number.isNaN(rev) && rev > maxRevision) {
            maxRevision = rev;
          }
        }
      } catch {
        // Ignore JSON read errors
      }
    }
  }

  return `${todayPrefix}.${maxRevision + 1}`;
}

/**
 * Traverses a directory and collects runtime frontend assets.
 * Strictly excludes OTA output directories, git internals, env files, and zip archives
 * to eliminate risk of nested archives, secrets, or stale release bloat.
 */
function collectFiles(dir, baseDir = dir) {
  let results = [];
  const list = readdirSync(dir);

  for (const file of list) {
    if (
      file === 'ota' ||
      file === '.git' ||
      file === 'node_modules' ||
      file === '.DS_Store' ||
      file.startsWith('.env') ||
      file.endsWith('.zip')
    ) {
      continue;
    }

    const fullPath = path.join(dir, file);
    const stat = statSync(fullPath);

    if (stat && stat.isDirectory()) {
      results = results.concat(collectFiles(fullPath, baseDir));
    } else {
      const relativePath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
      results.push({ fullPath, relativePath });
    }
  }

  return results;
}

/**
 * Packages dist/ into an OTA zip archive and writes the production manifest.
 */
export function generateOtaBundle(targetVersion = process.env.OTA_VERSION || resolveNextWebBundleVersion()) {
  console.log(`[OTA BUILD] Generating OTA web bundle for version: ${targetVersion}`);

  if (!existsSync(DIST_DIR)) {
    throw new Error(`dist directory does not exist at ${DIST_DIR}. Please run 'npm run build' first.`);
  }

  const indexPath = path.join(DIST_DIR, 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error(`dist/index.html is missing. Cannot package invalid build.`);
  }

  const files = collectFiles(DIST_DIR);
  console.log(`[OTA BUILD] Packaging ${files.length} clean frontend runtime assets.`);

  // Prepare fflate zip structure
  const zipData = {};
  for (const file of files) {
    const content = readFileSync(file.fullPath);
    zipData[file.relativePath] = new Uint8Array(content);
  }

  // Compress using fflate
  const zipBuffer = fflate.zipSync(zipData, { level: 6 });
  const sha256 = createHash('sha256').update(zipBuffer).digest('hex');

  console.log(`[OTA BUILD] Bundle compressed successfully: ${zipBuffer.byteLength} bytes.`);
  console.log(`[OTA BUILD] SHA-256: ${sha256}`);

  // Create release destinations
  const distOtaRelDir = path.join(DIST_DIR, 'ota', 'releases', targetVersion);
  const publicOtaRelDir = path.join(PUBLIC_DIR, 'ota', 'releases', targetVersion);

  mkdirSync(distOtaRelDir, { recursive: true });
  mkdirSync(publicOtaRelDir, { recursive: true });

  const distBundlePath = path.join(distOtaRelDir, 'bundle.zip');
  const publicBundlePath = path.join(publicOtaRelDir, 'bundle.zip');

  writeFileSync(distBundlePath, zipBuffer);
  writeFileSync(publicBundlePath, zipBuffer);

  // Generate manifest
  const manifest = {
    version: targetVersion,
    releaseDate: new Date().toISOString(),
    minNativeVersion: '1.0.511',
    minNativeBuild: 511,
    apiCompatibilityVersion: 'v1',
    bundleUrl: `https://varadayapalli.vercel.app/ota/releases/${targetVersion}/bundle.zip`,
    sha256,
    mandatory: false,
    changelog: `Over-The-Air web bundle update ${targetVersion}`,
  };

  const manifestJson = JSON.stringify(manifest, null, 2);

  const distManifestPath = path.join(DIST_DIR, 'ota', 'manifest.json');
  const publicManifestPath = path.join(PUBLIC_DIR, 'ota', 'manifest.json');

  mkdirSync(path.join(DIST_DIR, 'ota'), { recursive: true });
  mkdirSync(path.join(PUBLIC_DIR, 'ota'), { recursive: true });

  writeFileSync(distManifestPath, manifestJson);
  writeFileSync(publicManifestPath, manifestJson);

  console.log(`[OTA BUILD] Manifest created at ${distManifestPath} and ${publicManifestPath}`);
  console.log(`[OTA BUILD] Bundle generation complete!`);

  return { targetVersion, sha256, bundleSize: zipBuffer.byteLength };
}

// Allow direct execution
if (process.argv[1] && process.argv[1].endsWith('generate-ota-bundle.mjs')) {
  generateOtaBundle();
}
