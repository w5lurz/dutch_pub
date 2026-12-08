import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import type { DeleteConfirmation } from '@dutch-pub/shared';

import { store } from '@/store';

import { DeleteAccountSheet, type DeleteAccountSheetProps } from '../DeleteAccountSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
// The build's Google client IDs (EXPO_PUBLIC_*): set per test. (Jest runs as iOS, which needs its own ID too.)
let mockClientId: string | null = null;
// (Getters defined on the copy: an object spread would read them once, when the mock is made.)
jest.mock('@/lib/config', () =>
    Object.defineProperties(
        { ...jest.requireActual('@/lib/config') },
        {
            GOOGLE_WEB_CLIENT_ID: { get: () => mockClientId },
            GOOGLE_IOS_CLIENT_ID: { get: () => mockClientId && 'ios-client' },
        },
    ),
);

const renderSheet = (props: Partial<DeleteAccountSheetProps> & Pick<DeleteAccountSheetProps, 'onDelete'>) =>
    render(
        <Provider store={store}>
            <DeleteAccountSheet visible onClose={jest.fn()} {...props} />
        </Provider>,
    );

describe('DeleteAccountSheet', () => {
    beforeEach(() => {
        mockClientId = 'web-client.apps.googleusercontent.com';
    });

    it('needs the password; shows why the server refused; closes once deleted', async () => {
        const onClose = jest.fn();
        const onDelete = jest.fn(async (confirmation: DeleteConfirmation) => ('password' in confirmation && confirmation.password === 'right' ? null : 'Wrong password.'));
        await renderSheet({ onClose, onDelete });

        await fireEvent.press(screen.getByText('Delete my account'));
        expect(onDelete).not.toHaveBeenCalled();
        expect(screen.queryByText('Confirm with Google')).toBeNull();

        await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong');
        await fireEvent.press(screen.getByText('Delete my account'));
        expect(await screen.findByText('Wrong password.')).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();

        await fireEvent.changeText(screen.getByLabelText('Password'), 'right');
        await fireEvent.press(screen.getByText('Delete my account'));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(onDelete).toHaveBeenLastCalledWith({ password: 'right' });
    });

    it('an account made with Google is confirmed with Google, not a password', async () => {
        jest.mocked(GoogleSignin.signIn).mockResolvedValue({ type: 'success', data: { idToken: 'fresh-token' } } as never);
        const onClose = jest.fn();
        const onDelete = jest.fn(async () => null);
        await renderSheet({ onClose, onDelete, withGoogle: true });

        expect(screen.queryByLabelText('Password')).toBeNull();
        expect(screen.getByRole('button', { name: 'Delete my account' }).props.accessibilityState?.disabled).toBe(true);

        await fireEvent.press(screen.getByRole('button', { name: 'Confirm with Google' }));
        expect(await screen.findByText('Confirmed with Google. Delete your account now?')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        expect(onDelete).toHaveBeenCalledWith({ idToken: 'fresh-token' });
    });

    it('without Google in this build, an account made with Google is told how else to delete it', async () => {
        mockClientId = null;
        await renderSheet({ onDelete: jest.fn(), withGoogle: true });
        expect(screen.getByText(/Write to us to delete it/)).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Delete my account' }).props.accessibilityState?.disabled).toBe(true);
    });
});
