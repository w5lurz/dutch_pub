import { useEffect, useRef } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as Updates from 'expo-updates';

import { Button } from '@/components/ui';
import { useAppSelector } from '@/store';

/** Coming back to the app looks for a newer update at most this often. */
const CHECK_EVERY_MS = 30 * 60 * 1000;

/**
 * "A new version is ready – Restart": an over-the-air update was downloaded (at app start, or on
 * coming back to the app after a while) and only applies on the next start. Restart applies it
 * now. Not during a game (the restart would take you out of it for a moment): it shows after it.
 * Release builds on phones only (no updates in development or in the browser).
 */
export function UpdateBanner() {
    if (Platform.OS === 'web' || __DEV__ || !Updates.isEnabled) return null;
    return <PendingUpdate />;
}

function PendingUpdate() {
    const { t } = useTranslation();
    const { isUpdatePending } = Updates.useUpdates();
    const inGame = useAppSelector(state => state.user?.inGame !== undefined && state.user?.inGame !== null);
    const lastCheck = useRef(0);

    // A long session: look again when the app comes back to the foreground (the start looked already).
    useEffect(() => {
        lastCheck.current = Date.now();
        const subscription = AppState.addEventListener('change', state => {
            if (state !== 'active' || Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
            lastCheck.current = Date.now();
            Updates.checkForUpdateAsync()
                .then(result => (result.isAvailable ? Updates.fetchUpdateAsync() : undefined))
                .catch(() => {});
        });
        return () => subscription.remove();
    }, []);

    if (!isUpdatePending || inGame) return null;
    return (
        // Literal colours: the theme flips the palette in dark mode (as ScreenHeader).
        <View accessibilityRole="alert" className="flex-row items-center gap-3 px-4 py-2" style={{ backgroundColor: '#2563eb' }}>
            <Text className="flex-1 text-base font-semibold" style={{ color: '#ffffff' }}>{t('updateReady.available')}</Text>
            <Button label={t('updateReady.restart')} variant="outline" size="sm" onPress={() => Updates.reloadAsync().catch(() => {})} />
        </View>
    );
}

export default UpdateBanner;
