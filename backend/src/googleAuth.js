// "Continue with Google": the app (Android: @react-native-google-signin; web: Google Identity
// Services) gets an ID token from Google and sends it here. The token is checked with Google's
// public keys (google-auth-library): signed by Google, not expired, issued to one of our client
// IDs (GOOGLE_CLIENT_IDS, comma-separated: the web client ID, which the Android app asks for too;
// add more if another client ever sends its own). No client secret is involved.
//
// What we keep of it: the account id (`sub`, never changes) and the verified email address.

import { OAuth2Client } from 'google-auth-library';

/** The OAuth client IDs whose tokens are accepted (empty: Google sign-in is off). */
export const googleClientIds = () =>
    (process.env.GOOGLE_CLIENT_IDS ?? '')
        .split(',')
        .map(id => id.trim())
        .filter(Boolean);

/**
 * The client ID of the server's own web pages' "Confirm with Google" (the account deletion page):
 * the first of GOOGLE_CLIENT_IDS, the web client (whose "Authorised JavaScript origins" must list
 * the server's address too). Null when Google sign-in is off.
 */
export const googleWebClientId = () => googleClientIds()[0] ?? null;

/** Whether Google sign-in is set up on this server. */
export const googleAvailable = () => googleClientIds().length > 0;

export const GOOGLE_UNAVAILABLE = 'Signing in with Google is not available on this server.';
export const GOOGLE_FAILED = 'Google sign-in failed. Please try again.';
export const GOOGLE_EMAIL_UNVERIFIED = 'The email address of this Google account is not verified.';
/** The answer to a password (login, account deletion) for an account made with Google: it has none. */
export const GOOGLE_ACCOUNT = 'This account signs in with Google.';

/** Made on first use: it caches Google's keys (they change every few days). */
let client;

/** Checks `idToken` with Google; resolves with its payload, or rejects (bad signature, expired, wrong audience...). */
const verifyWithGoogle = async idToken => {
    // GOOGLE_CERTS_URL is for the tests only: a local stand-in for Google's public keys, which
    // checks tokens the tests signed themselves. Never set it on a real server.
    const certsUrl = process.env.GOOGLE_CERTS_URL;
    client ??= new OAuth2Client(certsUrl ? { endpoints: { oauth2FederatedSignonPemCertsUrl: certsUrl } } : {});
    const ticket = await client.verifyIdToken({ idToken, audience: googleClientIds() });
    return ticket.getPayload();
};

let verify = verifyWithGoogle;

/** Tests: verifies tokens with `fake` instead of Google (`null`: Google again). */
export const setGoogleVerifier = fake => {
    verify = fake ?? verifyWithGoogle;
    // A new client next time: it reads GOOGLE_CERTS_URL again.
    client = undefined;
};

/** A JWT has three base64url parts; anything else is not worth asking Google's keys about. */
const looksLikeJwt = token => typeof token === 'string' && token.length < 4096 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token);

/**
 * The Google account of ID token `idToken`: `{ ok: true, sub, email }`, or `{ ok: false, status,
 * message }` (503 not set up, 400 no token, 401 invalid / expired, 403 email not verified).
 */
export const googleAccountOf = async idToken => {
    if (!googleAvailable()) return { ok: false, status: 503, message: GOOGLE_UNAVAILABLE };
    if (!looksLikeJwt(idToken)) return { ok: false, status: 400, message: GOOGLE_FAILED };
    let payload;
    try {
        payload = await verify(idToken);
    } catch (error) {
        // The reason (expired, wrong audience...) helps the owner set it up; the token itself is never
        // logged. google-auth-library appends the whole token or its claims (email, account id) to some
        // reasons ("Invalid token signature: <token>", "Token used too late, ...: {claims}"): cut off.
        console.log('GOOGLE TOKEN REFUSED', String(error?.message).replace(/:\s[\s\S]*$/, '').slice(0, 200));
        return { ok: false, status: 401, message: GOOGLE_FAILED };
    }
    if (!payload?.sub || typeof payload.email !== 'string') return { ok: false, status: 401, message: GOOGLE_FAILED };
    // An unverified address could be anyone's: it must not find (or create) an account by email.
    if (payload.email_verified !== true && payload.email_verified !== 'true') {
        return { ok: false, status: 403, message: GOOGLE_EMAIL_UNVERIFIED };
    }
    return { ok: true, sub: String(payload.sub), email: payload.email.trim() };
};

/** Whether two email addresses are the same (Google sends them lowercase; older accounts may not be). */
export const sameEmail = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase();
