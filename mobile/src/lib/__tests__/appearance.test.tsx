import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Appearance, Platform, Text } from 'react-native';

import { AppearanceSetting } from '@/features/account/AppearanceSetting';
import { TableThemeProvider, useLampSwitch, useTableTheme } from '@/features/game/theme/tableTheme';
import { colorSchemeFor, initAppearance, setAppearance, useAppColorScheme } from '@/lib/appearance';
import { getDeviceSetting, getDeviceSettingSync, setDeviceSetting } from '@/lib/deviceSettings';
import { useTheme } from '@/lib/theme';

jest.mock('@/lib/deviceSettings', () => ({
    getDeviceSetting: jest.fn(async () => null),
    getDeviceSettingSync: jest.fn(() => null),
    setDeviceSetting: jest.fn(async () => {}),
}));

const setColorScheme = jest.spyOn(Appearance, 'setColorScheme');

function Scheme() {
    const scheme = useAppColorScheme();
    const colors = useTheme();
    return <Text testID="scheme">{`${scheme} ${colors.surface}`}</Text>;
}

function Table() {
    const { mode } = useTableTheme();
    const lamp = useLampSwitch();
    return (
        <Text testID="table" onPress={lamp.toggle}>
            {`${mode}${lamp.auto ? ' auto' : ''}`}
        </Text>
    );
}

beforeEach(() => {
    // Back to the default (Jest's phone is light) without remembering it.
    setAppearance('system');
    jest.clearAllMocks();
});

describe('colorSchemeFor', () => {
    it('is the phone on System, otherwise the choice', () => {
        expect(colorSchemeFor('system', 'dark')).toBe('dark');
        expect(colorSchemeFor('system', 'light')).toBe('light');
        expect(colorSchemeFor('system', null)).toBe('light');
        expect(colorSchemeFor('dark', 'light')).toBe('dark');
        expect(colorSchemeFor('light', 'dark')).toBe('light');
    });
});

describe('initAppearance', () => {
    it('applies the choice remembered on this device before anything renders', async () => {
        jest.mocked(getDeviceSettingSync).mockReturnValueOnce('dark');
        initAppearance();
        expect(getDeviceSettingSync).toHaveBeenCalledWith('appearance');
        expect(setColorScheme).toHaveBeenCalledWith('dark');
        await render(<Scheme />);
        // The first render is dark already: gray-900 surfaces (white in dark mode).
        expect(screen.getByTestId('scheme')).toHaveTextContent('dark #111827');
    });

    it('changes nothing on System (or an unknown value): the app starts as before', async () => {
        jest.mocked(getDeviceSettingSync).mockReturnValueOnce('purple');
        initAppearance();
        expect(setColorScheme).not.toHaveBeenCalled();
        await render(<Scheme />);
        expect(screen.getByTestId('scheme')).toHaveTextContent('light #ffffff');
    });
});

describe('AppearanceSetting', () => {
    it('switches the whole app at once and remembers it on this device', async () => {
        await render(
            <>
                <AppearanceSetting />
                <Scheme />
            </>,
        );
        expect(screen.getByRole('radio', { name: 'System' })).toBeSelected();

        await fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
        expect(screen.getByRole('radio', { name: 'Dark' })).toBeSelected();
        expect(screen.getByTestId('scheme')).toHaveTextContent('dark #111827');
        expect(setDeviceSetting).toHaveBeenLastCalledWith('appearance', 'dark');
        expect(setColorScheme).toHaveBeenLastCalledWith('dark');

        await fireEvent.press(screen.getByRole('radio', { name: 'Light' }));
        expect(screen.getByTestId('scheme')).toHaveTextContent('light #ffffff');
        expect(setDeviceSetting).toHaveBeenLastCalledWith('appearance', 'light');

        await fireEvent.press(screen.getByRole('radio', { name: 'System' }));
        expect(setDeviceSetting).toHaveBeenLastCalledWith('appearance', 'system');
        // React Native's name for "no override" since 0.82 (NativeWind picks it).
        expect(setColorScheme).toHaveBeenLastCalledWith('unspecified');
    });
});

describe('the lamp on auto', () => {
    it("follows the app's appearance; switched, it keeps its own day or night", async () => {
        await render(
            <TableThemeProvider>
                <Table />
            </TableThemeProvider>,
        );
        expect(getDeviceSetting).toHaveBeenCalledWith('lamp');
        expect(screen.getByTestId('table')).toHaveTextContent('day auto');

        await act(async () => setAppearance('dark'));
        expect(screen.getByTestId('table')).toHaveTextContent('night auto');
        await act(async () => setAppearance('light'));
        expect(screen.getByTestId('table')).toHaveTextContent('day auto');

        // Switched in the game: its own choice, whatever the appearance.
        await fireEvent.press(screen.getByTestId('table'));
        expect(screen.getByTestId('table')).toHaveTextContent('night');
        await act(async () => setAppearance('dark'));
        await act(async () => setAppearance('light'));
        expect(screen.getByTestId('table')).toHaveTextContent('night');
    });
});

describe('on the web', () => {
    const originalOS = Platform.OS;
    const classes = new Set<string>();
    const documentElement = {
        classList: { toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)) },
    };

    beforeEach(() => {
        Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
        Object.defineProperty(globalThis, 'document', { value: { documentElement }, configurable: true });
    });
    afterEach(() => {
        Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
        delete (globalThis as { document?: unknown }).document;
    });

    it("puts global.css's palette class on the page, since the browser's dark mode can't be overridden", () => {
        setAppearance('dark');
        expect([...classes]).toEqual(['night-palette']);
        setAppearance('light');
        expect([...classes]).toEqual(['light-palette']);
        setAppearance('system');
        expect([...classes]).toEqual([]);
    });
});
