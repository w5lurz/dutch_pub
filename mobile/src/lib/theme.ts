import { DarkTheme, DefaultTheme, type Theme } from 'expo-router';

import { useAppColorScheme } from './appearance';

/**
 * The headers' dark slate (gray-700, as the web navbar): native stack header, the status bar's
 * strip above the tabs, `ScreenHeader`. A fixed colour, not a theme one: dark in both themes, so
 * the white titles and icons on it stay readable (the gray-700 class turns light in dark mode).
 */
export const HEADER_COLOR = '#374151';

/** A browser on a wide screen: the screens stay this wide, centred (phone-sized buttons). */
export const DESKTOP_WIDTH = 720;

/**
 * Colours for places that take a colour value instead of a className (navigation,
 * spinners, SVG icons, animated styles). They follow the same rule as the CSS palette
 * in src/global.css: in dark mode each Tailwind scale is reversed (gray-900 <-> gray-100,
 * blue-600 <-> blue-400, ...) and white becomes gray-900.
 */
export type ThemeColors = {
    dark: boolean;
    /** Screen background (`bg-gray-50`). */
    background: string;
    /** Panels, sheets, tab bar (`bg-white`). */
    surface: string;
    /** Main text (`text-gray-900`). */
    text: string;
    /** Secondary text and icons (`text-gray-700`). */
    textMuted: string;
    /** Placeholder text (`text-gray-400`, the middle of the scale: same in both). */
    placeholder: string;
    /** Borders (`border-gray-200`). */
    border: string;
    /** Links, spinners, active tab (`blue-600`). */
    accent: string;
    /** Icons on light-blue chips (`blue-700`). */
    accentStrong: string;
    /** The unread count's badge on the Friends tab (`bg-red-600`), as `CountBadge` elsewhere. */
    badge: string;
    /** Its number (`text-white`). */
    badgeText: string;
};

const LIGHT: ThemeColors = {
    dark: false,
    background: '#f9fafb', // gray-50
    surface: '#ffffff',
    text: '#111827', // gray-900
    textMuted: '#374151', // gray-700
    placeholder: '#9ca3af', // gray-400
    border: '#e5e7eb', // gray-200
    accent: '#2563eb', // blue-600
    accentStrong: '#1d4ed8', // blue-700
    badge: '#dc2626', // red-600
    badgeText: '#ffffff',
};

const DARK: ThemeColors = {
    dark: true,
    background: '#030712', // gray-950
    surface: '#111827', // gray-900
    text: '#f3f4f6', // gray-100
    textMuted: '#d1d5db', // gray-300
    placeholder: '#4b5563', // gray-600
    border: '#1f2937', // gray-800
    accent: '#60a5fa', // blue-400
    accentStrong: '#93c5fd', // blue-300
    badge: '#f87171', // red-600 in dark mode (red-400)
    badgeText: '#111827', // white in dark mode (gray-900)
};

/**
 * The current colours: the app's appearance (Account tab: System follows the phone, or always
 * Light / Dark), as the CSS palette does (lib/appearance.ts).
 */
export function useTheme(): ThemeColors {
    return useAppColorScheme() === 'dark' ? DARK : LIGHT;
}

/** React Navigation theme (tab bar, screen backgrounds) from our colours. */
export function navigationTheme(colors: ThemeColors): Theme {
    const base = colors.dark ? DarkTheme : DefaultTheme;
    return {
        ...base,
        colors: {
            ...base.colors,
            primary: colors.accent,
            background: colors.surface,
            card: colors.surface,
            text: colors.text,
            border: colors.border,
        },
    };
}
