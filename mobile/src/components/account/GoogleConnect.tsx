import { useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GoogleSignInButton, googleSignInAvailable } from '@/components/auth/GoogleSignInButton';
import { GoogleIcon } from '@/components/icons';
import { useSession } from '@/hooks/useSession';
import { useAppDispatch } from '@/store';
import { setToast } from '@/store/generalSlice';

export type GoogleConnectProps = {
    /** Whether a Google account is connected to the logged-in account already. */
    connected: boolean;
};

/**
 * The Account tab's Google line for a logged-in player: "Connected to Google", or a button that
 * connects a Google account (any email address: being logged in proves the account is theirs), so
 * "Continue with Google" signs in to it too. On Android: Google's account picker; in the web
 * version: Google's own button (it always says "Continue with Google", hence the line above it).
 * Nothing when this build has no Google client ID. (No disconnecting for now.)
 */
export function GoogleConnect({ connected }: GoogleConnectProps) {
    const { t } = useTranslation();
    const dispatch = useAppDispatch();
    const { connectGoogle } = useSession();
    const [busy, setBusy] = useState(false);

    if (!googleSignInAvailable()) return null;

    if (connected) {
        return (
            <View className="flex-row items-center gap-2">
                <GoogleIcon size={16} />
                <Text className="text-sm text-gray-600">{t('google.connected')}</Text>
            </View>
        );
    }

    const handleIdToken = async (idToken: string) => {
        setBusy(true);
        const result = await connectGoogle(idToken);
        setBusy(false);
        dispatch(
            setToast(
                result.ok
                    ? { id: `google-connected-${Date.now()}`, type: 'success', message: t('google.connectDone'), duration: 4000 }
                    : { id: `google-connect-failed-${Date.now()}`, type: 'error', message: result.message, duration: 4000 },
            ),
        );
    };

    return (
        <View className="mt-2 w-full gap-2">
            <Text className="text-center text-sm text-gray-600">{t('google.connectText')}</Text>
            <GoogleSignInButton label={t('google.connect')} onIdToken={handleIdToken} loading={busy} />
        </View>
    );
}

export default GoogleConnect;
