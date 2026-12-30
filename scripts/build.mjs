import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function sanitizeBuildArgs(args) {
  const strayTokenPattern = /^(?:passed\.?|--passed\.?)$/i;

  return args.filter((arg) => !strayTokenPattern.test(arg));
}

export async function runBuild(args = process.argv.slice(2)) {
  const viteArgs = sanitizeBuildArgs(args);
  const viteBin = resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');

  const { resolveNextWebBundleVersion, generateOtaBundle } = await import('./generate-ota-bundle.mjs');
  const { patchMediaEngine } = await import('./patch-media-engine.mjs');
  patchMediaEngine();
  const bundleVersion = process.env.OTA_VERSION || resolveNextWebBundleVersion();
  process.env.VITE_WEB_BUNDLE_VERSION = bundleVersion;
  process.env.OTA_VERSION = bundleVersion;

  console.log(`[BUILD] Authoritative Web Bundle Version: ${bundleVersion}`);

  const result = spawnSync(process.execPath, [viteBin, 'build', ...viteArgs], {
    stdio: 'inherit',
    shell: false,
    env: {
      ...process.env,
      VITE_WEB_BUNDLE_VERSION: bundleVersion,
      OTA_VERSION: bundleVersion,
    },
  });

  if (result.error) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }

  if (result.status === 0) {
    try {
      generateOtaBundle(bundleVersion);
    } catch (err) {
      console.warn('[OTA BUILD] Warning: OTA bundle generation failed:', err);
    }
  }

  process.exitCode = result.status ?? 1;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  await runBuild();
}
