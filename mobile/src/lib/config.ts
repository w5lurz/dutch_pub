// EXPO_PUBLIC_* values are inlined at build time and must be read with dot notation.
// Set EXPO_PUBLIC_API_URL in .env.local (see .env.example).
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3030';

/** The privacy policy (served by the backend, backend/src/pages.js; or EXPO_PUBLIC_PRIVACY_URL once it lives elsewhere). */
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? `${API_URL}/privacy`;

/** The chat rules (backend/src/pages.js), linked from the rules the app asks to accept. */
export const RULES_URL = `${API_URL}/rules`;

/**
 * "Continue with Google": the Web OAuth client ID from Google Cloud (not a secret). Android asks
 * Google for ID tokens for it too (our server checks them against it), the web version uses it
 * directly. Unset: no Google button anywhere.
 */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || null;

/** iOS only (not released yet): the iOS OAuth client ID. Without it there is no Google button on iOS. */
export const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || null;
