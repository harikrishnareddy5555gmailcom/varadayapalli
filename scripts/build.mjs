import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function sanitizeBuildArgs(args) {
  const strayTokenPattern = /^(?:passed\.?|--passed\.?)$/i;

  return args.filter((arg) => !strayTokenPattern.test(arg));
}

export function runBuild(args = process.argv.slice(2)) {
  const viteArgs = sanitizeBuildArgs(args);
  const viteBin = resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');

  const result = spawnSync(process.execPath, [viteBin, 'build', ...viteArgs], {
    stdio: 'inherit',
    shell: false,
  });

  if (result.error) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }

  process.exitCode = result.status ?? 1;
}

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  runBuild();
}
