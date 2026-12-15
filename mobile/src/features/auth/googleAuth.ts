// "Continue with Google" on Android (and iOS, once it has a client ID): the free "Original" Google
// Sign-In of @react-native-google-signin. The web version uses Google Identity Services instead
// (GoogleSignInButton.web.tsx), so this file never ends up in the web bundle.
//
// Only an ID token is asked for: our server checks it with Google and finds the account by it.
// The Google session on the phone is dropped right after, so the next time the account picker
// shows again (phones with several Google accounts, shared phones). Except when deleting the
// account: the session stays until the deletion, so the app's access can be revoked with it.

import { Platform, TurboModuleRegistry } from 'react-native';

import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from '@/lib/config';

type GoogleLibrary = typeof import('@react-native-google-signin/google-signin');
let library: GoogleLibrary | null | undefined;

/** The library's native module: its JS looks it up (and throws without it) as soon as it is loaded. */
const NATIVE_MODULE = 'RNGoogleSignin';

/**
 * The library, or null where its native part is missing (Expo Go, a development build from before
 * it). The native module is looked up first: a try/catch around the require alone is not enough,
 * because Metro reports an error thrown while loading a module after app start as a fatal error
 * (the red screen) and hands the caller undefined instead of throwing.
 */
const googleLibrary = (): GoogleLibrary | null => {
    if (library === undefined) {
        // Decided once: a failed load is not tried again on every render.
        library = null;
        if (TurboModuleRegistry.get(NATIVE_MODULE) != null) {
            try {
                // A require on first use, not an import: an import would load it at app start.
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                library = (require('@react-native-google-signin/google-signin') as GoogleLibrary | undefined) ?? null;
            } catch {
                library = null;
            }
        }
    }
    return library;
};

/** Whether this build can sign in with Google (its client IDs were set at build time, and it has the library). */
export const googleSignInAvailable = () =>
    Boolean(GOOGLE_WEB_CLIENT_ID) && (Platform.OS !== 'ios' || Boolean(GOOGLE_IOS_CLIENT_ID)) && googleLibrary() !== null;

/**
 * - 'ok': `idToken` is for our server (valid for an hour);
 * - 'cancelled': the player closed the account picker;
 * - 'playServices': Google Play services are missing or outdated (the library offered to update them);
 * - 'failed': anything else (no network, or a setup mistake: then the log says which code).
 */
export type GoogleTokenResult = { status: 'ok'; idToken: string } | { status: 'cancelled' } | { status: 'playServices' } | { status: 'failed' };

let configured = false;

/** The library, configured once (null where Google sign-in isn't available). */
const configuredGoogle = (): GoogleLibrary | null => {
    const google = googleSignInAvailable() ? googleLibrary() : null;
    if (google && !configured) {
        // Default scopes: openid, email (and profile, which the library always asks for; the server keeps only the id and email).
        google.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID!, ...(GOOGLE_IOS_CLIENT_ID && { iosClientId: GOOGLE_IOS_CLIENT_ID }) });
        configured = true;
    }
    return google;
};

/**
 * Shows Google's account picker and returns the chosen account's ID token. `staySignedIn`: the
 * Google session stays (to revoke the app's access after deleting the account with
 * `revokeGoogleAccess`; `endGoogleSession` if it isn't deleted after all).
 */
export async function getGoogleIdToken({ staySignedIn = false }: { staySignedIn?: boolean } = {}): Promise<GoogleTokenResult> {
    const google = configuredGoogle();
    if (!google) return { status: 'failed' };
    const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = google;
    try {
        if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const response = await GoogleSignin.signIn();
        if (!isSuccessResponse(response)) return { status: 'cancelled' };
        if (!staySignedIn) GoogleSignin.signOut().catch(() => {});
        return response.data.idToken ? { status: 'ok', idToken: response.data.idToken } : { status: 'failed' };
    } catch (error) {
        if (isErrorWithCode(error)) {
            // A second tap while the picker is opening: the first one goes on.
            if (error.code === statusCodes.SIGN_IN_CANCELLED || error.code === statusCodes.IN_PROGRESS) return { status: 'cancelled' };
            if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return { status: 'playServices' };
            // E.g. "10" (DEVELOPER_ERROR): this build's signing key (SHA-1) or package isn't registered in Google Cloud.
            console.warn(`Google sign-in failed: ${error.code}`);
        }
        return { status: 'failed' };
    }
}

/** Drops the Google session on the phone (kept by `getGoogleIdToken({ staySignedIn: true })`). Never fails. */
export async function endGoogleSession(): Promise<void> {
    try {
        await configuredGoogle()?.GoogleSignin.signOut();
    } catch {
        // Not signed in: nothing to end.
    }
}

/**
 * After the account was deleted: removes the app's access to the Google account the phone is signed
 * in to (it no longer appears in the Google account's "third-party connections"), then signs out.
 * Only a signed-in Google session can do it: the one kept for confirming the deletion; for an
 * account deleted with its password, only if the app is signed in to Google right then. Never
 * fails: the account is gone either way, and people can remove the access themselves too.
 */
export async function revokeGoogleAccess(): Promise<void> {
    const google = configuredGoogle();
    if (!google) return;
    try {
        if (google.GoogleSignin.hasPreviousSignIn()) await google.GoogleSignin.revokeAccess();
    } catch (error) {
        if (google.isErrorWithCode(error)) console.warn(`Google revoke failed: ${error.code}`);
    }
    await endGoogleSession();
}
