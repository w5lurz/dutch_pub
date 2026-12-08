import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MIN_AGE, usernameError as usernameRule } from '@dutch-pub/shared';

import { BottomSheet, Button, Checkbox, TextField, TextLink } from '@/components/ui';
import { useSession, type GoogleResult } from '@/hooks/useSession';
import { serverMessage } from '@/i18n';
import { useAppDispatch } from '@/store';
import { setToast } from '@/store/generalSlice';

import { AgreePrivacy } from './AgreePrivacy';
import { GoogleSignInButton, googleSignInAvailable } from './GoogleSignInButton';

/** What the server asked for after the Google account was chosen. */
type Step = { kind: 'register'; email: string } | { kind: 'link'; email: string; username: string };

export type GoogleSignInProps = {
    /** Where the "or" line goes: under the button (registration: Google first), or above it (login). */
    divider: 'above' | 'below';
};

/** A thin line with "or" in the middle, between two ways in. */
function OrDivider() {
    const { t } = useTranslation();
    return (
        <View className="flex-row items-center gap-3">
            <View className="h-px flex-1 bg-gray-200" />
            <Text className="text-sm text-gray-500">{t('google.or')}</Text>
            <View className="h-px flex-1 bg-gray-200" />
        </View>
    );
}

/**
 * "Continue with Google" on the login and registration screens, with the steps the server may ask
 * for: a username for a new account, or the password of the account that already uses the Google
 * account's email (once: it connects them). Logged in, it leaves the auth screens. Nothing when this
 * build has no Google client ID.
 */
export function GoogleSignIn({ divider }: GoogleSignInProps) {
    const { t } = useTranslation();
    const dispatch = useAppDispatch();
    const { googleSignIn, googleRegister, googleLink } = useSession();

    const [idToken, setIdToken] = useState<string | null>(null);
    const [step, setStep] = useState<Step | null>(null);
    const [busy, setBusy] = useState(false);
    const [username, setUsername] = useState('');
    const [ageConfirmed, setAgeConfirmed] = useState(false);
    const [login, setLogin] = useState('');
    const [password, setPassword] = useState('');

    if (!googleSignInAvailable()) return null;

    const toast = (type: 'success' | 'error', message: string) =>
        dispatch(setToast({ id: `google-${type}-${Date.now()}`, type, message, duration: 3000 }));

    const close = () => {
        setStep(null);
        setIdToken(null);
        setPassword('');
    };

    /** Logged in: welcome, and back to where the player came from; or the next step; or why not. */
    const handle = (result: GoogleResult, newAccount = false) => {
        if (result.ok) {
            close();
            toast('success', newAccount ? t('auth.welcome', { name: result.username }) : t('auth.loggedIn'));
            if (router.canDismiss()) router.dismissAll();
            else router.replace('/');
        } else if (result.next === 'register') {
            setStep({ kind: 'register', email: result.email });
        } else if (result.next === 'link') {
            setLogin(result.username || result.email);
            setStep({ kind: 'link', email: result.email, username: result.username });
        } else {
            toast('error', result.message);
        }
    };

    const run = async (request: () => Promise<GoogleResult>, newAccount = false) => {
        setBusy(true);
        const result = await request();
        setBusy(false);
        handle(result, newAccount);
    };

    const handleIdToken = (token: string) => {
        setIdToken(token);
        void run(() => googleSignIn(token));
    };

    // The server's rules (packages/shared), shown as soon as something is typed.
    const usernameError = username.trim() !== '' ? serverMessage(usernameRule(username)) : null;
    const canRegister = username.trim() !== '' && !usernameError && ageConfirmed;
    const register = () => {
        if (!idToken || !canRegister || busy) return;
        void run(() => googleRegister(idToken, username.trim(), ageConfirmed), true);
    };

    const canLink = login.trim() !== '' && password !== '';
    const link = () => {
        if (!idToken || !canLink || busy) return;
        void run(() => googleLink(idToken, login.trim(), password));
    };

    return (
        <>
            {divider === 'above' ? <OrDivider /> : null}
            <GoogleSignInButton onIdToken={handleIdToken} loading={busy && step === null} disabled={busy} />
            {divider === 'below' ? <OrDivider /> : null}

            <BottomSheet visible={step?.kind === 'register'} title={t('google.newTitle')} onClose={close}>
                <Text className="text-base text-gray-700">{t('google.newText', { email: step?.email ?? '' })}</Text>
                <TextField
                    label={t('auth.preferredUsername')}
                    helper={t('auth.usernameRules')}
                    value={username}
                    onChangeText={setUsername}
                    error={usernameError}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="username-new"
                    textContentType="username"
                    returnKeyType="go"
                    onSubmitEditing={register}
                    editable={!busy}
                />
                <Checkbox label={t('auth.ageConfirm', { age: MIN_AGE })} checked={ageConfirmed} onChange={setAgeConfirmed} disabled={busy} />
                <Button label={t('google.create')} variant="blue" onPress={register} disabled={!canRegister} loading={busy} className="w-full" />
                <AgreePrivacy />
            </BottomSheet>

            <BottomSheet visible={step?.kind === 'link'} title={t('google.linkTitle')} onClose={close}>
                <Text className="text-base text-gray-700">{t('google.linkText', { email: step?.email ?? '' })}</Text>
                <TextField
                    label={t('auth.usernameOrEmail')}
                    value={login}
                    onChangeText={setLogin}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="username"
                    textContentType="username"
                    editable={!busy}
                />
                <TextField
                    label={t('auth.password')}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    revealable
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="go"
                    onSubmitEditing={link}
                    editable={!busy}
                />
                <Button label={t('google.linkButton')} variant="blue" onPress={link} disabled={!canLink} loading={busy} className="w-full" />
                <TextLink
                    label={t('auth.forgotPassword')}
                    onPress={() => {
                        const email = step?.email;
                        close();
                        router.push(email ? { pathname: '/forgot-password', params: { email } } : '/forgot-password');
                    }}
                    className="self-center"
                />
            </BottomSheet>
        </>
    );
}

export default GoogleSignIn;
