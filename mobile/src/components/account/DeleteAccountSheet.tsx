import { useState } from 'react';
import { Linking, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DeleteConfirmation } from '@dutch-pub/shared';

import { endGoogleSession, GoogleSignInButton, googleSignInAvailable, revokeGoogleAccess } from '@/components/auth/GoogleSignInButton';
import { BottomSheet, Button, TextField, TextLink } from '@/components/ui';
import { ACCOUNT_DELETE_URL } from '@/lib/config';

export type DeleteAccountSheetProps = {
    visible: boolean;
    onClose: () => void;
    /** Deletes the account (`useSession().deleteAccount`); resolves with an error message, or null once deleted. */
    onDelete: (confirmation: DeleteConfirmation) => Promise<string | null>;
    /** The account was made with Google (no password): it is confirmed with that Google account instead. */
    withGoogle?: boolean;
    /** The account's email (an account linked to Google has the Google account's: the web version revokes by it). */
    email?: string | null;
};

/**
 * Asks for the password (or Google), then deletes the logged-in user's account for good. Once it
 * is deleted, the app's access to the Google account goes too (`revokeGoogleAccess`): the one that
 * confirmed it, or, for an account linked to Google but deleted with its password, the one the app
 * is signed in to right then (if any).
 */
export function DeleteAccountSheet({ visible, onClose, onDelete, withGoogle = false, email }: DeleteAccountSheetProps) {
    const { t, i18n } = useTranslation();
    const [password, setPassword] = useState('');
    // A fresh Google ID token: the Google account confirmed it is them (the server checks it is this account's).
    const [idToken, setIdToken] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const reset = () => {
        setPassword('');
        setIdToken(null);
        setError(null);
        onClose();
    };

    // Not deleted: the Google session kept for revoking isn't needed any more.
    const close = () => {
        if (idToken) void endGoogleSession();
        reset();
    };

    const handleDelete = async () => {
        setDeleting(true);
        const message = await onDelete(withGoogle ? { idToken: idToken ?? '' } : { password });
        setDeleting(false);
        if (message) {
            setError(message);
            // A refused token (another Google account) is no use again: choose once more.
            if (idToken) void endGoogleSession();
            setIdToken(null);
            return;
        }
        // Not awaited: the account is gone whatever Google answers (it signs out of Google afterwards itself).
        void revokeGoogleAccess(idToken ? { idToken } : { email: email ?? undefined });
        reset();
    };

    const confirmed = withGoogle ? idToken !== null : password !== '';

    return (
        <BottomSheet visible={visible} title={t('account.deleteAccount')} onClose={close}>
            <Text className="text-base text-gray-700">{t('account.deleteExplanation')}</Text>
            {withGoogle ? (
                googleSignInAvailable() ? (
                    <>
                        <Text className="text-sm text-gray-600">{idToken ? t('google.deleteConfirmed') : t('google.deleteText')}</Text>
                        {idToken ? null : (
                            <GoogleSignInButton
                                label={t('google.confirm')}
                                staySignedIn
                                onIdToken={token => {
                                    setIdToken(token);
                                    setError(null);
                                }}
                                disabled={deleting}
                            />
                        )}
                        {error ? <Text className="text-sm text-red-600">{error}</Text> : null}
                    </>
                ) : (
                    <>
                        <Text className="text-sm text-gray-600">{t('google.deleteUnavailable')}</Text>
                        <TextLink
                            label={t('google.deleteOnWebsite')}
                            hint={t('common.opensInBrowser')}
                            // In the app's language: the page would follow the browser's otherwise.
                            onPress={() => Linking.openURL(`${ACCOUNT_DELETE_URL}?lang=${encodeURIComponent(i18n.language)}`).catch(() => {})}
                            className="self-start"
                        />
                    </>
                )
            ) : (
                <TextField
                    label={t('auth.password')}
                    placeholder={t('account.deletePasswordPlaceholder')}
                    value={password}
                    onChangeText={text => {
                        setPassword(text);
                        setError(null);
                    }}
                    secureTextEntry
                    revealable
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    error={error}
                    editable={!deleting}
                />
            )}
            <Button label={t('account.deleteMyAccount')} variant="red" onPress={handleDelete} disabled={!confirmed} loading={deleting} className="w-full" />
            <Button label={t('account.keepMyAccount')} variant="gray" onPress={close} disabled={deleting} className="w-full" />
        </BottomSheet>
    );
}

export default DeleteAccountSheet;
