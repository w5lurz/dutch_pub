import type { ReactNode } from 'react';
import { NavigationBar } from 'expo-navigation-bar';
import { ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';

import ConnectionBanner from '@/components/shell/ConnectionBanner';
import Toast from '@/components/shell/Toast';
import UpdateRequired from '@/components/shell/UpdateRequired';
import { WarningSheet } from '@/features/chat';
import { InvitedSheet, InviteLinks } from '@/features/friends';
import { LooksSync } from '@/features/looks';
import { navigationTheme, useTheme } from '@/lib/theme';
import { store } from '@/store';

import { GameSync } from './GameSync';
import { InGameRedirect } from './InGameRedirect';
import { NotificationTaps } from './NotificationTaps';
import { RestoreSession } from './RestoreSession';
import { SocketProvider } from './SocketProvider';

/**
 * Everything the app runs inside: the providers, the components that keep it in sync with the
 * server and the phone (no UI of their own), the app-wide sheets, and the banners drawn over
 * every screen. `children` is the navigator (the root layout's Stack).
 */
export function AppProviders({ children }: { children: ReactNode }) {
    const colors = useTheme();
    return (
        // Gesture Handler (card drag & drop in the game) needs its root view at the top.
        <GestureHandlerRootView style={{ flex: 1 }}>
            <Provider store={store}>
                <SafeAreaProvider>
                    <SocketProvider>
                        <RestoreSession />
                        <GameSync />
                        <LooksSync />
                        <InGameRedirect />
                        {/* After GameSync: its clearing on a new user must run before a tap's sheet opens. */}
                        <NotificationTaps />
                        <InviteLinks />
                        <WarningSheet />
                        <InvitedSheet />
                        <StatusBar style="light" />
                        {/* Android: hide the system navigation bar (back / home / apps); a swipe
                            up from the bottom edge shows it for a moment. */}
                        <NavigationBar hidden />
                        <ThemeProvider value={navigationTheme(colors)}>{children}</ThemeProvider>
                        <ConnectionBanner />
                        <Toast />
                        {/* Last: covers everything once the server refuses this app version. */}
                        <UpdateRequired />
                    </SocketProvider>
                </SafeAreaProvider>
            </Provider>
        </GestureHandlerRootView>
    );
}
