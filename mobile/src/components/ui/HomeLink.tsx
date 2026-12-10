import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

export type HomeLinkProps = {
    /** What is tappable, e.g. the logo and the app name. */
    children: ReactNode;
    className?: string;
};

/** Goes to the Home tab from a stack screen (login, registration...) or from another tab. */
function goHome() {
    // Above the tabs: `dismissTo` closes those screens (back won't return to them) and selects
    // the Home tab; `navigate` there would stack a second copy of the tabs. Inside the tabs
    // (or on a web page opened straight at e.g. /registration) nothing can be dismissed, and
    // `dismissTo` does nothing within the tabs, while `navigate` switches tab.
    if (router.canDismiss()) router.dismissTo('/');
    else router.navigate('/');
}

/**
 * Goes to the Home tab, as a website's logo does. Home is the welcome page for everyone, logged
 * in or not, so no auth check is needed. The Home screen itself doesn't use this: there it
 * would go nowhere.
 */
export function HomeLink({ children, className = '' }: HomeLinkProps) {
    const { t } = useTranslation();
    return (
        <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('tabs.home')}
            onPress={goHome}
            hitSlop={8}
            // cursor-pointer: the hand cursor on web, so the logo reads as a link there.
            className={`cursor-pointer active:opacity-60 ${className}`}
        >
            {children}
        </Pressable>
    );
}

export default HomeLink;
