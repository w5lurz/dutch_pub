import { fireEvent, render, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';

import RegistrationScreen from '@/app/registration';
import { store } from '@/store';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn(), dismissAll: jest.fn(), canDismiss: () => false, replace: jest.fn() } }));
// Not inside a navigator here: no header to measure.
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: { emit: jest.fn(), connect: jest.fn(), disconnect: jest.fn() }, connected: true, reconnect: jest.fn() }) }));
jest.mock('expo-secure-store', () => ({
    getItemAsync: jest.fn(async () => null),
    setItemAsync: jest.fn(async () => {}),
    deleteItemAsync: jest.fn(async () => {}),
}));

const respond = (status: number, body: unknown) => Promise.resolve({ ok: status < 300, status, json: async () => body } as Response);

describe('RegistrationScreen', () => {
    it('registering needs "I am at least 16 years old", which goes to the server', async () => {
        const fetchMock = jest.fn(() => respond(400, { message: 'Registration Failed! Username is already in use!' }));
        globalThis.fetch = fetchMock as unknown as typeof fetch;
        await render(
            <Provider store={store}>
                <RegistrationScreen />
            </Provider>,
        );
        await fireEvent.changeText(screen.getByLabelText('Your preferred username'), 'Julcsi');
        await fireEvent.changeText(screen.getByLabelText('Your email'), 'julcsi@example.hu');
        await fireEvent.changeText(screen.getByLabelText('Password'), 'long-enough-1');
        await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'long-enough-1');
        const register = screen.getByRole('button', { name: 'Register' });
        expect(register.props.accessibilityState?.disabled).toBe(true);

        await fireEvent.press(screen.getByRole('checkbox', { name: 'I am at least 16 years old' }));
        expect(screen.getByRole('checkbox', { name: 'I am at least 16 years old' }).props.accessibilityState?.checked).toBe(true);
        await fireEvent.press(screen.getByRole('button', { name: 'Register' }));
        const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
        expect(String(url)).toMatch(/\/api\/auth\/signup$/);
        expect(JSON.parse(String(init.body))).toEqual({ username: 'Julcsi', email: 'julcsi@example.hu', password: 'long-enough-1', ageConfirmed: true });
    });
});
