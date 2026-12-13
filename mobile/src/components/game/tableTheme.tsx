import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { TABLE_SKINS, tableSkinFor, type TableMode, type TableSkin, type TableTheme } from '@/components/looks/tableSkins';
import { useAppColorScheme } from '@/lib/appearance';
import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';
import { useChosenTableSkin } from '@/lib/looks';

export type { TableMode, TableTheme };
/**
 * The lamp switch: follow the app's appearance (`auto`, the default: the Account tab's
 * System / Light / Dark, System being the phone's dark mode), or always day / night.
 */
export type LampPreference = 'auto' | TableMode;

/** The garden table's themes (the default skin), e.g. for tests. */
export const TABLE_THEMES: Record<TableMode, TableTheme> = TABLE_SKINS.garden.modes;

type TableThemeValue = TableTheme & {
    /** The table skin on this player's screen (its picture and decorations). */
    skin: TableSkin;
    /** The lamp switch's setting (remembered on this device). */
    preference: LampPreference;
    setPreference: (preference: LampPreference) => void;
};

const TableThemeContext = createContext<TableThemeValue>({ ...TABLE_THEMES.day, skin: TABLE_SKINS.garden, preference: 'auto', setPreference: () => {} });

const SETTING = 'lamp';
const isPreference = (value: unknown): value is LampPreference => value === 'auto' || value === 'day' || value === 'night';
/** Loaded once per app run, so the table doesn't flash day before night on every game. */
let remembered: LampPreference | undefined;

/** Day or night for a lamp setting, given whether the app is dark (its appearance). */
export function tableModeFor(preference: LampPreference, appDark: boolean): TableMode {
    if (preference === 'auto') return appDark ? 'night' : 'day';
    return preference;
}

/**
 * Sets the table theme for the game screen (and the preview screens). By default it follows
 * the lamp switch (`useLampSwitch`), which follows the app's appearance until switched; `mode`
 * fixes it instead (tests, previews). The table skin is the player's own choice (lib/looks.ts,
 * only on their screen); `skin` fixes it instead (an unknown id: the default table). `background`:
 * another picture for the skin (the dev table, to try new pictures).
 */
export function TableThemeProvider({
    mode,
    skin: skinId,
    background,
    children,
}: {
    mode?: TableMode;
    skin?: string;
    background?: TableSkin['background'];
    children: ReactNode;
}) {
    const appDark = useAppColorScheme() === 'dark';
    const chosen = useChosenTableSkin();
    const baseSkin = tableSkinFor(skinId ?? chosen);
    const skin = useMemo(() => (background ? { ...baseSkin, background } : baseSkin), [baseSkin, background]);
    const [preference, setPreferenceState] = useState<LampPreference>(remembered ?? 'auto');

    useEffect(() => {
        if (remembered !== undefined) return;
        let cancelled = false;
        getDeviceSetting(SETTING).then(value => {
            remembered = isPreference(value) ? value : 'auto';
            if (!cancelled) setPreferenceState(remembered);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    const setPreference = useCallback((next: LampPreference) => {
        remembered = next;
        setPreferenceState(next);
        void setDeviceSetting(SETTING, next);
    }, []);

    const value = useMemo(
        () => ({ ...skin.modes[mode ?? tableModeFor(preference, appDark)], skin, preference, setPreference }),
        [mode, skin, preference, appDark, setPreference],
    );
    return <TableThemeContext.Provider value={value}>{children}</TableThemeContext.Provider>;
}

/** The current table theme (the garden by day outside a provider, e.g. in component tests). */
export function useTableTheme(): TableTheme & { skin: TableSkin } {
    return useContext(TableThemeContext);
}

/**
 * The lamp switch: `toggle` flips the table between day and night (for this player only,
 * remembered on the device); `followApp` goes back to following the app's appearance.
 */
export function useLampSwitch() {
    const { mode, preference, setPreference } = useContext(TableThemeContext);
    return {
        on: mode === 'night',
        auto: preference === 'auto',
        toggle: () => setPreference(mode === 'night' ? 'day' : 'night'),
        followApp: () => setPreference('auto'),
    };
}
