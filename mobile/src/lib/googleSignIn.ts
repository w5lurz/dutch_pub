// "Continue with Google" on Android (and iOS, once it has a client ID): the free "Original" Google
// Sign-In of @react-native-google-signin. The web version uses Google Identity Services instead
// (GoogleSignInButton.web.tsx), so this file never ends up in the web bundle.
//
// Only an ID token is asked for: our server checks it with Google and finds the account by it.
// The Google session on the phone is dropped right after, so the next time the account picker
// shows again (phones with several Google accounts, shared phones).

import { Platform } from 'react-native';

import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID } from './config';

type GoogleLibrary = typeof import('@react-native-google-signin/google-signin');
let library: GoogleLibrary | null | undefined;

/**
 * The library, or null where its native part is missing (Expo Go, a development build from before
 * it): it looks the native module up as soon as it is loaded, which would throw at app start.
 */
const googleLibrary = (): GoogleLibrary | null => {
    if (library === undefined) {
        try {
            // A require on first use, not an import: an import would load it (and throw) at app start.
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            library = require('@react-native-google-signin/google-signin') as GoogleLibrary;
        } catch {
            library = null;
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

/** Shows Google's account picker and returns the chosen account's ID token. */
export async function getGoogleIdToken(): Promise<GoogleTokenResult> {
    const google = googleSignInAvailable() ? googleLibrary() : null;
    if (!google) return { status: 'failed' };
    const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = google;
    if (!configured) {
        // Default scopes: openid, email (and profile, which the library always asks for; the server keeps only the id and email).
        GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID!, ...(GOOGLE_IOS_CLIENT_ID && { iosClientId: GOOGLE_IOS_CLIENT_ID }) });
        configured = true;
    }
    try {
        if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        const response = await GoogleSignin.signIn();
        if (!isSuccessResponse(response)) return { status: 'cancelled' };
        GoogleSignin.signOut().catch(() => {});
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
