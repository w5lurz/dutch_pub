import { useSyncExternalStore } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { colorScheme as nativewindColorScheme } from 'nativewind';

import { getDeviceSettingSync, setDeviceSetting } from './deviceSettings';

// The app's appearance (Account tab, this device only): follow the phone (`system`, the
// default and the behaviour before the setting existed), or always light / dark.
//
// How it is applied:
// - Android / iOS: React Native's `Appearance.setColorScheme`, an app-level override that needs
//   no native change (app.json keeps `userInterfaceStyle: "automatic"`). RN's `useColorScheme`,
//   native components (Switch, dialogs) and NativeWind's dark palette (global.css's
//   `prefers-color-scheme` block, which NativeWind maps to Appearance) all follow it. This is what
//   NativeWind's own `colorScheme.set` does on native too; called directly so "system" is RN's
//   `'unspecified'` regardless of NativeWind's version check.
// - Web: the palette's media query is evaluated by the browser, which no script can override,
//   and react-native-web's Appearance has no override. So the root element gets global.css's
//   `.light-palette` / `.night-palette` class (they come after the media query, so they win), and
//   NativeWind's `colorScheme.set` keeps its own `useColorScheme` in step.
//
// Read everywhere through `useAppColorScheme` (or `useTheme()` in lib/theme.ts), never RN's
// `useColorScheme` directly: on the web that one only knows the system setting.

export type AppearanceChoice = 'system' | 'light' | 'dark';

const SETTING = 'appearance';
const isChoice = (value: unknown): value is AppearanceChoice => value === 'system' || value === 'light' || value === 'dark';

let choice: AppearanceChoice = 'system';
const listeners = new Set<() => void>();

/**
 * NativeWind caches the phone's colour scheme and updates it from Appearance's change event,
 * which comes from the native side a moment after `setColorScheme`. At startup that moment can be
 * after the first frame, which would then show the wrong palette under the right navigation
 * colours; setting the cache right away avoids that. An internal module of NativeWind's runtime
 * (react-native-css-interop), so guarded: if it moves, the change event still gets there.
 */
function syncNativeWindNow(scheme: 'light' | 'dark') {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const observables = require('react-native-css-interop/dist/runtime/native/appearance-observables');
        observables.systemColorScheme?.set?.(scheme);
    } catch {
        // Not there: NativeWind catches up on Appearance's change event.
    }
}

function apply(next: AppearanceChoice) {
    if (Platform.OS === 'web') {
        const root = globalThis.document?.documentElement;
        root?.classList.toggle('light-palette', next === 'light');
        root?.classList.toggle('night-palette', next === 'dark');
        try {
            nativewindColorScheme.set(next);
        } catch {
            // No browser window (e.g. static rendering): nothing to colour yet.
        }
        return;
    }
    Appearance.setColorScheme(next === 'system' ? 'unspecified' : next);
    // Back to System: the phone's scheme arrives with the change event (the override's value is
    // still what Appearance reports until the native side has dropped it).
    if (next !== 'system') syncNativeWindNow(next);
}

/**
 * On app start (module load of the root layout, before the first render, so there is no flash
 * of the other colours): applies the choice remembered on this device. Nothing is changed while
 * it is `system`, so the app starts exactly as before the setting existed.
 */
export function initAppearance(): void {
    const saved = getDeviceSettingSync(SETTING);
    choice = isChoice(saved) ? saved : 'system';
    if (choice !== 'system') apply(choice);
}

/** Picks the app's appearance on this device (remembered); applies at once everywhere. */
export function setAppearance(next: AppearanceChoice): void {
    if (next === choice) return;
    choice = next;
    apply(next);
    void setDeviceSetting(SETTING, next);
    listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** The appearance setting (re-renders when it changes). */
export function useAppearance(): AppearanceChoice {
    return useSyncExternalStore(subscribe, () => choice);
}

/** Light or dark for a setting, given the phone's own colour scheme. */
export function colorSchemeFor(setting: AppearanceChoice, systemScheme: string | null | undefined): 'light' | 'dark' {
    if (setting !== 'system') return setting;
    return systemScheme === 'dark' ? 'dark' : 'light';
}

/** The app's colour scheme now: the setting, or the phone's on `system`. */
export function useAppColorScheme(): 'light' | 'dark' {
    return colorSchemeFor(useAppearance(), useColorScheme());
}
