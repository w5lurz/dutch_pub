import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { GoogleIcon } from '@/components/icons';
import { Button } from '@/components/ui';
import { endGoogleSession, getGoogleIdToken, googleSignInAvailable, revokeGoogleAccess as revokeSignedInAccess } from '@/lib/googleSignIn';
import { useAppDispatch } from '@/store';
import { setToast } from '@/store/generalSlice';

export { endGoogleSession, googleSignInAvailable };

/** Which Google account a deleted account was connected to (the web version needs it to revoke). */
export type GoogleAccountHint = { idToken?: string; email?: string };

/**
 * After an account was deleted: removes the app's access to the Google account (it disappears from
 * the Google account's connected apps). Here: the Google account the phone is signed in to (kept
 * with `staySignedIn`; the hint is for the web version). Never fails.
 */
export const revokeGoogleAccess = (_hint: GoogleAccountHint = {}) => revokeSignedInAccess();

export type GoogleSignInButtonProps = {
    /** Gets the chosen Google account's ID token (for our server). */
    onIdToken: (idToken: string) => void;
    /** Default "Continue with Google". (The web version's button is Google's own: always that text.) */
    label?: string;
    disabled?: boolean;
    /** Shows a spinner (e.g. while the server answers). */
    loading?: boolean;
    /**
     * Keeps the phone signed in to the chosen Google account (deleting the account: then
     * `revokeGoogleAccess`, or `endGoogleSession` if it isn't deleted). The web version has no such session.
     */
    staySignedIn?: boolean;
};

/**
 * "Continue with Google": Google's account picker, then `onIdToken`. Nothing when this build has
 * no Google client ID (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID). The web version: GoogleSignInButton.web.tsx.
 */
export function GoogleSignInButton({ onIdToken, label, disabled = false, loading = false, staySignedIn = false }: GoogleSignInButtonProps) {
    const { t } = useTranslation();
    const dispatch = useAppDispatch();
    const [picking, setPicking] = useState(false);

    if (!googleSignInAvailable()) return null;

    const handlePress = async () => {
        setPicking(true);
        const result = await getGoogleIdToken({ staySignedIn });
        setPicking(false);
        if (result.status === 'ok') onIdToken(result.idToken);
        else if (result.status !== 'cancelled') {
            const message = result.status === 'playServices' ? t('google.playServices') : t('google.failed');
            dispatch(setToast({ id: `google-failed-${Date.now()}`, type: 'error', message, duration: 4000 }));
        }
    };

    return (
        <Button
            label={label ?? t('google.continue')}
            variant="outline"
            icon={<GoogleIcon size={18} />}
            onPress={handlePress}
            disabled={disabled}
            loading={picking || loading}
            className="w-full"
        />
    );
}

export default GoogleSignInButton;
