import '../global.css';

import * as Sentry from '@sentry/react-native';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { bootstrap } from '@/bootstrap';
import { HEADER_COLOR, useTheme } from '@/lib/theme';
import { AppProviders } from '@/providers/AppProviders';

// At module load, before the first render (see bootstrap.ts for why the timing matters).
bootstrap();

function RootLayout() {
    const colors = useTheme();
    const { t } = useTranslation();
    return (
        <AppProviders>
            <Stack
                screenOptions={{
                    headerStyle: { backgroundColor: HEADER_COLOR },
                    headerTintColor: '#ffffff',
                    contentStyle: { backgroundColor: colors.surface },
                }}
            >
                <Stack.Screen name="(tabs)" options={{ headerShown: false, title: t('app.name') }} />
                <Stack.Screen name="login" options={{ title: t('screens.login') }} />
                <Stack.Screen name="registration" options={{ title: t('screens.registration') }} />
                <Stack.Screen name="forgot-password" options={{ title: t('screens.forgotPassword') }} />
                {/* The looks store (table skins, card backs), from the tab screens' top-right corner. */}
                <Stack.Screen name="looks" options={{ title: t('looks.title') }} />
                {/* Draws its own header (ScreenHeader), so the keyboard measurements hold. */}
                <Stack.Screen name="chat/[username]" options={{ headerShown: false }} />
                {/* An invitation link: goes straight on to the Play tab. */}
                <Stack.Screen name="join/[roomId]" options={{ headerShown: false }} />
                {/* Dev-only mock game table (UI work), see src/features/dev/DevTableScreen.tsx. */}
                <Stack.Screen name="dev/table" options={{ headerShown: false }} />
                <Stack.Screen name="dev/cards" options={{ title: 'Card preview' }} />
                <Stack.Screen name="dev/avatars" options={{ title: 'Avatar preview' }} />
                <Stack.Screen name="dev/rooms" options={{ title: 'Room card preview' }} />
                <Stack.Screen name="dev/looks" options={{ title: 'Looks preview' }} />
                {/* The table settings sheet covers the screen anyway. */}
                <Stack.Screen name="dev/settings" options={{ title: 'Table settings preview' }} />
                {/* No way back out of a running game: no header (so no back button), no swipe-back. */}
                <Stack.Screen
                    name="game"
                    options={{ title: t('screens.game'), headerShown: false, headerBackVisible: false, gestureEnabled: false }}
                />
            </Stack>
        </AppProviders>
    );
}

// Wrapped so crashes during rendering are reported too (a no-op while reporting is off).
export default Sentry.wrap(RootLayout);
