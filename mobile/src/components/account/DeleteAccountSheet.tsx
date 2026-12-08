import { useState } from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { DeleteConfirmation } from '@dutch-pub/shared';

import { GoogleSignInButton, googleSignInAvailable } from '@/components/auth/GoogleSignInButton';
import { BottomSheet, Button, TextField } from '@/components/ui';

export type DeleteAccountSheetProps = {
    visible: boolean;
    onClose: () => void;
    /** Deletes the account (`useSession().deleteAccount`); resolves with an error message, or null once deleted. */
    onDelete: (confirmation: DeleteConfirmation) => Promise<string | null>;
    /** The account was made with Google (no password): it is confirmed with that Google account instead. */
    withGoogle?: boolean;
};

/** Asks for the password (or Google), then deletes the logged-in user's account for good. */
export function DeleteAccountSheet({ visible, onClose, onDelete, withGoogle = false }: DeleteAccountSheetProps) {
    const { t } = useTranslation();
    const [password, setPassword] = useState('');
    // A fresh Google ID token: the Google account confirmed it is them (the server checks it is this account's).
    const [idToken, setIdToken] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [deleting, setDeleting] = useState(false);

    const close = () => {
        setPassword('');
        setIdToken(null);
        setError(null);
        onClose();
    };

    const handleDelete = async () => {
        setDeleting(true);
        const message = await onDelete(withGoogle ? { idToken: idToken ?? '' } : { password });
        setDeleting(false);
        if (message) {
            setError(message);
            // A refused token (another Google account) is no use again: choose once more.
            setIdToken(null);
        } else close();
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
                    <Text className="text-sm text-gray-600">{t('google.deleteUnavailable')}</Text>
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
