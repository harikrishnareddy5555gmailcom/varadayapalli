import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function isWindows() {
  return process.platform === 'win32';
}

export function sanitizeBuildArgs(args) {
  return args.filter((arg) => arg !== 'passed' && arg !== '--passed');
}

export function runBuild(args = process.argv.slice(2)) {
  const viteArgs = sanitizeBuildArgs(args);
  const command = isWindows() ? 'npx.cmd' : 'npx';

  const result = spawnSync(command, ['vite', 'build', ...viteArgs], {
    stdio: 'inherit',
    shell: true,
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
