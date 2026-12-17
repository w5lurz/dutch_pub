import { initChatRules } from '@/features/chat';
import { initLooks } from '@/features/looks';
import { initLanguage } from '@/i18n';
import { initAppearance } from '@/lib/appearance';
import { initCrashReporting } from '@/lib/crashReporting';
import { initLampFlicker } from '@/lib/lampFlicker';
import { initNotifications } from '@/lib/notifications';
import { lockPortrait } from '@/lib/orientation';
import { initSounds } from '@/lib/sounds';

/**
 * One-time app setup, called by the root layout at module load (not inside a component), so it
 * all runs before the first render and before any screen's effects. The order matters for the
 * first two (see their comments); the rest keeps the order it always had.
 */
export function bootstrap() {
    // The app is portrait; only the game screen unlocks the orientation while focused
    // (`useAnyOrientationWhileFocused`). app.json allows both (`"orientation": "default"`), so this
    // lock is what keeps the other screens upright. Done at module load, before any screen's
    // effects run, so it can never override the game screen's unlock on a cold start
    // straight into a running game.
    lockPortrait();

    // The Account tab's Appearance (System / Light / Dark), read synchronously and applied before
    // the first render, so the app doesn't flash the phone's colours first.
    initAppearance();

    // Crash and error reports (Sentry), in release builds with a DSN only.
    initCrashReporting();
    initLanguage();
    initSounds();
    initLampFlicker();
    initLooks();
    initNotifications();
    initChatRules();
}
