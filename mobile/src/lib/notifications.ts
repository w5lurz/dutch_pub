import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';

import i18n from '@/i18n';

import { api } from './api';
import { getDeviceSetting, setDeviceSetting } from './deviceSettings';

// "Your turn" push notifications. The server sends one when a player's turn starts while their
// app is in the background or closed (the app tells it with `app-state`). This module asks for
// the permission, gets this phone's Expo push token and gives it to the server; a
// "Notifications" switch on the Account tab turns them off on this phone.

/** Android notification channel the server sends to (backend/src/push.js). */
const CHANNEL_ID = 'turn';
const SETTING = 'notifications';

let on = true;
/** This phone's push token, once the server has it (to forget it when logging out). */
let registeredToken: string | null = null;
const listeners = new Set<() => void>();

// In the app the game shows the turn itself: no banner, no sound.
Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

/** The Android channel (its name shows in the phone's settings, in the app's language). */
function createChannel(): void {
    if (Platform.OS !== 'android') return;
    Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: i18n.t('notifications.channelName'),
        description: i18n.t('notifications.channelDescription'),
        importance: AndroidImportance.HIGH,
    }).catch(() => {});
}

// Another language: the channel's name follows, and the server learns it (notifications come in it).
i18n.on('languageChanged', () => {
    createChannel();
    if (registeredToken) registerForPush();
});

/** On app start: the Android channel, and whether this phone has notifications turned off. */
export async function initNotifications(): Promise<void> {
    createChannel();
    on = (await getDeviceSetting(SETTING)) !== 'off';
    listeners.forEach(listener => listener());
}

/**
 * Gives this phone's push token to the server for the logged-in user. Asks for the permission
 * only with `ask` (when a game starts, so the question makes sense); otherwise only if it was
 * already given. Never throws: without notifications the game works as before.
 */
export async function registerForPush({ ask = false } = {}): Promise<void> {
    if (!on || Platform.OS === 'web') return;
    try {
        let { status, canAskAgain } = await Notifications.getPermissionsAsync();
        if (status !== 'granted' && ask && canAskAgain) ({ status } = await Notifications.requestPermissionsAsync());
        if (status !== 'granted') return;
        const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
        const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
        const res = await api.setPushToken(token, i18n.language);
        if (res.ok) registeredToken = token;
    } catch {
        // No push service (e.g. no Firebase setup in this build, an emulator without Google Play): no notifications.
    }
}

/** This phone gets no more notifications (logging out, the session ended, the switch turned off). Best effort. */
export async function forgetPush(): Promise<void> {
    const token = registeredToken;
    registeredToken = null;
    if (token) await api.deletePushToken(token).catch(() => {});
}

/**
 * Taps already handled, for the whole app run: a tap comes as an event and also stays the "last
 * response", so a new subscription must not act on it again.
 */
const handledTaps = new Set<string>();

/**
 * Calls `handler` with the data of a tapped notification (also the one that opened the app),
 * once per notification. Returns the unsubscribe.
 */
export function onNotificationTap(handler: (data: Record<string, unknown>) => void): () => void {
    if (Platform.OS === 'web') return () => {};
    const handle = (response: Notifications.NotificationResponse | null) => {
        if (!response) return;
        const { notification } = response;
        // Android fills the identifier from FCM's message id; the time is a fallback, so two
        // taps without one don't count as the same.
        const id = notification.request.identifier || `at-${notification.date}`;
        if (handledTaps.has(id)) return;
        handledTaps.add(id);
        // Handled: not again as "the last response" (the docs' advice when a route is chosen from it).
        try {
            Notifications.clearLastNotificationResponse();
        } catch {
            // Not available: the handled set still stops a repeat.
        }
        handler((notification.request.content.data ?? {}) as Record<string, unknown>);
    };
    // The tap that opened the app (cold start). The sync call: the Async one is deprecated in SDK 58.
    try {
        handle(Notifications.getLastNotificationResponse());
    } catch {
        // Not available on this platform: only later taps.
    }
    const subscription = Notifications.addNotificationResponseReceivedListener(handle);
    return () => subscription.remove();
}

/** The app is open again: its "your turn" notifications are old news. */
export function clearNotifications(): void {
    if (Platform.OS === 'web') return;
    Notifications.dismissAllNotificationsAsync().catch(() => {});
}

/** Turns the notifications on or off on this phone (remembered). */
export function setNotificationsOn(value: boolean): void {
    on = value;
    setDeviceSetting(SETTING, value ? 'on' : 'off');
    listeners.forEach(listener => listener());
    if (value) registerForPush({ ask: true });
    else forgetPush();
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** Whether notifications are on (re-renders when the switch changes). */
export function useNotificationsOn(): boolean {
    return useSyncExternalStore(subscribe, () => on);
}
