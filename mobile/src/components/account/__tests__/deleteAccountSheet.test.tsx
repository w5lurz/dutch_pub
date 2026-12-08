import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { Provider } from 'react-redux';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import type { DeleteConfirmation } from '@dutch-pub/shared';

import { API_URL } from '@/lib/config';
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

    it('without Google in this build, an account made with Google is sent to the deletion page on the website', async () => {
        mockClientId = null;
        const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
        await renderSheet({ onDelete: jest.fn(), withGoogle: true });
        expect(screen.getByText(/You can delete it on our website instead/)).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Delete my account' }).props.accessibilityState?.disabled).toBe(true);

        await fireEvent.press(screen.getByRole('link', { name: 'Open the account deletion page' }));
        // The page in the app's language (English here).
        expect(openURL).toHaveBeenCalledWith(`${API_URL}/account/delete?lang=en`);
        openURL.mockRestore();
    });

    it('with Google in this build, there is no link to the website', async () => {
        await renderSheet({ onDelete: jest.fn(), withGoogle: true });
        expect(screen.queryByRole('link', { name: 'Open the account deletion page' })).toBeNull();
    });
});

describe("DeleteAccountSheet: the app's access to the Google account goes with the account", () => {
    const google = jest.mocked(GoogleSignin);
    // The phone stays signed in to the account chosen to confirm, until revokeAccess.
    let signedIn = false;

    beforeEach(() => {
        mockClientId = 'web-client.apps.googleusercontent.com';
        jest.clearAllMocks();
        signedIn = false;
        google.signIn.mockImplementation(async () => {
            signedIn = true;
            return { type: 'success', data: { idToken: 'fresh-token' } } as never;
        });
        google.signOut.mockImplementation(async () => {
            signedIn = false;
            return null;
        });
        google.hasPreviousSignIn.mockImplementation(() => signedIn);
        google.revokeAccess.mockImplementation(async () => {
            if (!signedIn) throw Object.assign(new Error('not signed in'), { code: 'SIGN_IN_REQUIRED' });
            return null;
        });
    });

    const confirmWithGoogle = async () => {
        await fireEvent.press(screen.getByRole('button', { name: 'Confirm with Google' }));
        await screen.findByText('Confirmed with Google. Delete your account now?');
    };

    it('confirmed with Google: the session stays until the server deleted the account, then its access is revoked', async () => {
        const onClose = jest.fn();
        let deleted = false;
        const onDelete = jest.fn(async () => {
            // The revoke must not come before the deletion.
            expect(google.revokeAccess).not.toHaveBeenCalled();
            deleted = true;
            return null;
        });
        await renderSheet({ onClose, onDelete, withGoogle: true });
        await confirmWithGoogle();
        expect(google.signOut).not.toHaveBeenCalled();

        await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
        await waitFor(() => expect(google.revokeAccess).toHaveBeenCalledTimes(1));
        expect(deleted).toBe(true);
        expect(onClose).toHaveBeenCalledTimes(1);
        // Then signed out too (the picker shows again next time).
        await waitFor(() => expect(google.signOut).toHaveBeenCalled());
        expect(google.revokeAccess.mock.invocationCallOrder[0]).toBeLessThan(google.signOut.mock.invocationCallOrder[0]);
    });

    it('a failed revoke changes nothing: the account is deleted and the sheet closes', async () => {
        google.revokeAccess.mockRejectedValue(Object.assign(new Error('network'), { code: '7' }));
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const onClose = jest.fn();
        const onDelete = jest.fn(async () => null);
        await renderSheet({ onClose, onDelete, withGoogle: true });
        await confirmWithGoogle();
        await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(google.signOut).toHaveBeenCalled());
        expect(onDelete).toHaveBeenCalledWith({ idToken: 'fresh-token' });
        expect(warn).toHaveBeenCalledWith('Google revoke failed: 7');
        warn.mockRestore();
    });

    it('refused, or closed without deleting: nothing is revoked, the Google session just ends', async () => {
        const onDelete = jest.fn(async () => 'Confirm with the Google account you sign in with.');
        const onClose = jest.fn();
        await renderSheet({ onClose, onDelete, withGoogle: true });
        await confirmWithGoogle();
        await fireEvent.press(screen.getByRole('button', { name: 'Delete my account' }));
        expect(await screen.findByText('Confirm with the Google account you sign in with.')).toBeTruthy();
        expect(google.signOut).toHaveBeenCalledTimes(1);

        await confirmWithGoogle();
        await fireEvent.press(screen.getByRole('button', { name: 'Keep my account' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(google.signOut).toHaveBeenCalledTimes(2);
        expect(google.revokeAccess).not.toHaveBeenCalled();
    });

    const deleteWithPassword = async () => {
        await renderSheet({ onDelete: jest.fn(async () => null), email: 'anna@example.com' });
        await fireEvent.changeText(screen.getByLabelText('Password'), 'right');
        await fireEvent.press(screen.getByText('Delete my account'));
        await waitFor(() => expect(google.hasPreviousSignIn).toHaveBeenCalled());
    };

    it('deleted with a password while the app is not signed in to Google: nothing to revoke', async () => {
        await deleteWithPassword();
        expect(google.revokeAccess).not.toHaveBeenCalled();
    });

    it('deleted with a password while the app is signed in to Google: revoked too', async () => {
        signedIn = true;
        await deleteWithPassword();
        await waitFor(() => expect(google.revokeAccess).toHaveBeenCalledTimes(1));
    });
});
