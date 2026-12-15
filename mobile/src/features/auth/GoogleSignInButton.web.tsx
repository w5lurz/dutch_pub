// "Continue with Google" in the web version: Google Identity Services (GIS) draws its own button
// (Google's rules: a web page shows Google's button, not a look-alike) and hands over an ID token
// for our server. The script loads only when a button is shown. The Android / iOS version:
// GoogleSignInButton.tsx.

import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GOOGLE_WEB_CLIENT_ID } from '@/lib/config';
import { useTheme } from '@/lib/theme';

import type { GoogleAccountHint, GoogleSignInButtonProps } from './GoogleSignInButton';

export type { GoogleAccountHint, GoogleSignInButtonProps };

/** Whether this build can sign in with Google (its client ID was set at build time). */
export const googleSignInAvailable = () => Boolean(GOOGLE_WEB_CLIENT_ID);

/** The parts of GIS used here (https://developers.google.com/identity/gsi/web/reference/js-reference). */
type Gis = {
    initialize: (config: { client_id: string; callback: (response: { credential?: string }) => void; auto_select?: boolean; ux_mode?: 'popup' }) => void;
    renderButton: (
        parent: HTMLElement,
        options: { type: 'standard'; theme: 'outline' | 'filled_black'; size: 'large'; text: 'continue_with'; shape: 'rectangular'; width: number; locale: string; click_listener?: () => void },
    ) => void;
    /** `hint`: the Google account's id (`sub`) or email. */
    revoke: (hint: string, done: (response: { successful: boolean; error?: string }) => void) => void;
};

const gis = () => (globalThis as { google?: { accounts?: { id?: Gis } } }).google?.accounts?.id;

let loading: Promise<Gis> | null = null;

/** Loads Google's script once (again after a failure, e.g. offline). */
const loadGis = () =>
    (loading ??= new Promise<Gis>((resolve, reject) => {
        const ready = gis();
        if (ready) return resolve(ready);
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.onload = () => {
            const loaded = gis();
            if (loaded) resolve(loaded);
            else reject(new Error('Google Identity Services did not start'));
        };
        script.onerror = () => {
            script.remove();
            loading = null;
            reject(new Error('Google Identity Services could not be loaded'));
        };
        document.head.appendChild(script);
    }));

// GIS has one callback for the whole page. Several buttons can be mounted at once (the login and
// the registration screen in the stack), so the token goes to the button that was clicked last.
let activeHandler: ((idToken: string) => void) | null = null;
let initializedFor: string | null = null;

const initialize = (google: Gis, clientId: string) => {
    if (initializedFor === clientId) return;
    google.initialize({
        client_id: clientId,
        callback: ({ credential }) => {
            if (credential) activeHandler?.(credential);
        },
        auto_select: false,
        ux_mode: 'popup',
    });
    initializedFor = clientId;
};

/** The Google account id (`sub`) in an ID token (not checked: only a hint for `revoke`), or null. */
const subjectOf = (idToken: string): string | null => {
    try {
        const payload = JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: unknown };
        return typeof payload.sub === 'string' ? payload.sub : null;
    } catch {
        return null;
    }
};

/** The browser keeps no Google session for the app (GIS hands over a token and that's it): nothing to end. */
export const endGoogleSession = async () => {};

/**
 * After an account was deleted: asks Google to remove the app's access to the Google account (the
 * account in the confirming ID token, else the email: a linked account has the Google account's)
 * so it disappears from its connected apps. Only where Google's script is already on the page (it
 * confirmed the deletion, or signed in): it isn't loaded just for an account that never used it.
 * Never fails, and gives up after 5 seconds.
 */
export async function revokeGoogleAccess({ idToken, email }: GoogleAccountHint = {}): Promise<void> {
    const hint = (idToken && subjectOf(idToken)) || email;
    if (!GOOGLE_WEB_CLIENT_ID || !hint || !loading) return;
    try {
        const google = await loadGis();
        initialize(google, GOOGLE_WEB_CLIENT_ID);
        await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, 5000);
            google.revoke(hint, () => {
                clearTimeout(timer);
                resolve();
            });
        });
    } catch {
        // Google's script is gone (offline): the account is deleted all the same.
    }
}

export function GoogleSignInButton({ onIdToken, disabled = false, loading: busy = false }: GoogleSignInButtonProps) {
    const { t, i18n } = useTranslation();
    const { accent, dark } = useTheme();
    const container = useRef<ComponentRef<typeof View>>(null);
    const handler = useRef(onIdToken);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        handler.current = onIdToken;
    }, [onIdToken]);

    useEffect(() => {
        if (!GOOGLE_WEB_CLIENT_ID) return;
        let gone = false;
        loadGis()
            .then(google => {
                // On the web a View's ref is its <div>.
                const element = container.current as unknown as HTMLElement | null;
                if (gone || !element) return;
                initialize(google, GOOGLE_WEB_CLIENT_ID!);
                element.innerHTML = '';
                google.renderButton(element, {
                    type: 'standard',
                    theme: dark ? 'filled_black' : 'outline',
                    size: 'large',
                    text: 'continue_with',
                    shape: 'rectangular',
                    width: Math.min(400, Math.max(200, element.clientWidth || 300)),
                    locale: i18n.language,
                    click_listener: () => {
                        activeHandler = token => handler.current(token);
                    },
                });
            })
            .catch(() => !gone && setFailed(true));
        return () => {
            gone = true;
        };
    }, [dark, i18n.language]);

    if (!GOOGLE_WEB_CLIENT_ID) return null;
    if (failed) return <Text className="text-center text-sm text-gray-600">{t('google.failed')}</Text>;

    return (
        <View className="w-full items-center" style={{ minHeight: 44 }}>
            {/* Google's iframe goes in here; covered (and not clickable) while disabled or busy. */}
            <View ref={container} className="w-full items-center" />
            {disabled || busy ? (
                <View className="absolute inset-0 items-center justify-center bg-white/70">{busy ? <ActivityIndicator color={accent} /> : null}</View>
            ) : null}
        </View>
    );
}

export default GoogleSignInButton;
