import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const getFreePort = () =>
    new Promise((resolve, reject) => {
        const server = net.createServer();
        server.unref();
        server.on('error', reject);
        server.listen(0, () => {
            const { port } = server.address();
            server.close(() => resolve(port));
        });
    });

/**
 * Starts the real backend (src/app.js) as a child process on a free port, using the
 * database from backend/.env. `env`: extra environment variables (e.g. a faster turn clock).
 */
export async function startServer(env = {}) {
    const port = await getFreePort();

    const child = spawn(process.execPath, ['src/app.js'], {
        cwd: backendDir,
        // A missed blind card is shown only briefly, so the bots' games stay fast (and the bots may
        // send more events per second than a person could).
        // Its own snapshot scope: test servers never load or delete the real server's saved games.
        // No minimum app version (backend/.env may set one; the test clients send no version).
        // No real mail (backend/.env may set up SMTP): tests that check mails set MAIL_OUTBOX.
        // Looks stay free: with LOOKS_FREE off a start would give the closed test's looks to every account
        // of this database, once for good (closedTestLooks.js).
        // No push delivery receipts: the tests' fake push service only takes notifications.
        env: { ...process.env, PORT: String(port), CORS_ORIGIN: '', MIN_APP_VERSION: '', BLIND_REVEAL_MS: '20', PICK_UP_PAUSE_MS: '0', PUSH_RECEIPT_DELAY_MS: '-1', SNAPSHOT_SCOPE: `e2e-${port}`, SNAPSHOT_MS: '100', SOCKET_EVENTS_PER_SECOND: '1000', DM_GAP_MS: '0', MODERATION_CHECK_MS: '200', SMTP_HOST: '', LOOKS_FREE: '1', ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', chunk => (output += chunk));
    child.stderr.on('data', chunk => (output += chunk));

    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Server did not start within 20s:\n${output}`)), 20000);
        const onData = () => {
            if (output.includes(`Listening on port ${port}`)) {
                clearTimeout(timeout);
                resolve();
            }
        };
        child.stdout.on('data', onData);
        child.on('exit', code => {
            clearTimeout(timeout);
            reject(new Error(`Server exited with code ${code}:\n${output}`));
        });
    });

    return {
        baseUrl: `http://localhost:${port}`,
        getOutput: () => output,
        async stop() {
            child.removeAllListeners('exit');
            if (child.exitCode === null) {
                const exited = new Promise(resolve => child.once('exit', resolve));
                child.kill();
                await exited;
            }
        },
    };
}

/** Resolves with the arguments of the next `event` on `socket`, or rejects after `ms`. */
export const waitFor = (socket, event, ms = 5000) =>
    new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timed out waiting for "${event}"`)), ms);
        socket.once(event, (...args) => {
            clearTimeout(timeout);
            resolve(args);
        });
    });
