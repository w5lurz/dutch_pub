import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { GoogleIcon } from '@/components/icons';
import { Button } from '@/components/ui';
import { getGoogleIdToken, googleSignInAvailable } from '@/lib/googleSignIn';
import { useAppDispatch } from '@/store';
import { setToast } from '@/store/generalSlice';

export { googleSignInAvailable };

export type GoogleSignInButtonProps = {
    /** Gets the chosen Google account's ID token (for our server). */
    onIdToken: (idToken: string) => void;
    /** Default "Continue with Google". (The web version's button is Google's own: always that text.) */
    label?: string;
    disabled?: boolean;
    /** Shows a spinner (e.g. while the server answers). */
    loading?: boolean;
};

/**
 * "Continue with Google": Google's account picker, then `onIdToken`. Nothing when this build has
 * no Google client ID (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID). The web version: GoogleSignInButton.web.tsx.
 */
export function GoogleSignInButton({ onIdToken, label, disabled = false, loading = false }: GoogleSignInButtonProps) {
    const { t } = useTranslation();
    const dispatch = useAppDispatch();
    const [picking, setPicking] = useState(false);

    if (!googleSignInAvailable()) return null;

    const handlePress = async () => {
        setPicking(true);
        const result = await getGoogleIdToken();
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
