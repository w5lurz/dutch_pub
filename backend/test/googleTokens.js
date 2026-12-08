// A stand-in for Google in the tests: an RSA key that signs Google-like ID tokens, and a local
// HTTP server that serves its public key the way Google serves its certificates (PEM by key id).
// The backend checks tokens against it when GOOGLE_CERTS_URL points at `certsUrl` (googleAuth.js).

import crypto from 'node:crypto';
import http from 'node:http';

export const TEST_CLIENT_ID = 'test-web-client.apps.googleusercontent.com';

const KEY_ID = 'test-key';
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });

const base64url = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

/**
 * An ID token for Google account `sub` / `email`, valid for an hour, for TEST_CLIENT_ID. `claims`
 * overrides any claim (e.g. `{ aud: 'other' }`, `{ exp: <past> }`, `{ email_verified: false }`).
 */
export const googleIdToken = ({ sub, email, ...claims }) => {
    const now = Math.floor(Date.now() / 1000);
    const header = base64url({ alg: 'RS256', kid: KEY_ID, typ: 'JWT' });
    const payload = base64url({
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub,
        email,
        email_verified: true,
        iat: now,
        exp: now + 3600,
        ...claims,
    });
    const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey).toString('base64url');
    return `${header}.${payload}.${signature}`;
};

/** Serves the public key; resolves with `{ certsUrl, close }`. */
export const startGoogleCerts = async () => {
    const pem = publicKey.export({ type: 'spki', format: 'pem' });
    const server = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' });
        res.end(JSON.stringify({ [KEY_ID]: pem }));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    return {
        certsUrl: `http://127.0.0.1:${server.address().port}/certs`,
        close: () => new Promise(resolve => server.close(resolve)),
    };
};
