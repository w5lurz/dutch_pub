import * as Haptics from 'expo-haptics';

// One place for the game's vibrations, so every site asks for a kind rather than repeating the
// expo-haptics call and its error handling.
export type HapticKind = 'selection' | 'light' | 'success' | 'warning' | 'error';

const NOTIFICATION: Record<'success' | 'warning' | 'error', Haptics.NotificationFeedbackType> = {
    success: Haptics.NotificationFeedbackType.Success,
    warning: Haptics.NotificationFeedbackType.Warning,
    error: Haptics.NotificationFeedbackType.Error,
};

const run = (kind: HapticKind): Promise<void> => {
    if (kind === 'selection') return Haptics.selectionAsync();
    if (kind === 'light') return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    return Haptics.notificationAsync(NOTIFICATION[kind]);
};

/** Fire and forget: haptics are unsupported on some platforms (web), and a missed buzz is harmless. */
export const haptic = (kind: HapticKind): void => {
    try {
        run(kind).catch(() => {});
    } catch {
        // Thrown synchronously where the native module is missing; same as a rejection.
    }
};
