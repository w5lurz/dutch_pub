// `npm test`: vitest, started from this folder's real path. From a shell whose path says "c:"
// (VS Code's terminal on Windows) instead of Windows' own "C:", vitest 5 loads itself twice and
// every test fails ("Cannot read properties of undefined (reading 'config')").
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const cwd = fs.realpathSync.native(process.cwd());
// Its command line script (not in the package's exports, so by path).
const vitest = path.join(cwd, 'node_modules', 'vitest', 'vitest.mjs');
const { status } = spawnSync(process.execPath, [vitest, 'run', ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(status ?? 1);
