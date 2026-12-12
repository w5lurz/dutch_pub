import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/lib/theme';

import { PREVIEW_WIDTH } from './LookPreviews';

export type LookTileProps = {
    name: string;
    /** The look's picture (`TablePreview`, `BackPreview`). */
    preview: ReactNode;
    /** The player's current choice. */
    chosen: boolean;
    /** Why it is locked (e.g. "Play 10 games to unlock · 3/10"); missing: unlocked. */
    locked?: string;
    /** A paid look: `free` while paid looks cost nothing (the closed test). */
    paid?: { free: boolean };
    /** A look that is normally earned (games), free now because every look is (the closed test). */
    testFree?: boolean;
    /** Missing, or `disabled`: nothing happens on a tap (guests, an older server, while saving). */
    onPress?: () => void;
    disabled?: boolean;
    testID?: string;
};

/**
 * One look in the store: its preview, its name and its state (chosen, locked with the progress
 * toward unlocking, paid, free during the test). A radio button for screen readers; only the
 * border colour changes with the choice (AGENTS.md).
 */
export function LookTile({ name, preview, chosen, locked, paid, testFree = false, onPress, disabled = false, testID }: LookTileProps) {
    const { t } = useTranslation();
    const colors = useTheme();
    const inactive = disabled || !onPress || !!locked;
    const label = chosen ? t('looks.describeChosen', { name }) : locked ? t('looks.describeLocked', { name, reason: locked }) : name;
    // The price note under the name (also read out): "Paid", "Paid · Free during the test", "Free during the test".
    const note = paid ? `${t('looks.paid')}${paid.free ? ` · ${t('looks.freeDuringTest')}` : ''}` : testFree ? t('looks.freeDuringTest') : undefined;
    return (
        <Pressable
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityHint={note}
            accessibilityState={{ checked: chosen, disabled: inactive }}
            disabled={inactive}
            onPress={onPress}
            testID={testID}
            style={{ width: PREVIEW_WIDTH + 12 }}
            className={`items-center gap-1.5 rounded-xl border-2 bg-white p-1.5 active:opacity-70 ${chosen ? 'border-blue-600' : 'border-gray-200'}`}
        >
            <View>
                {/* A locked look is shown dimmed, with a lock on it. */}
                <View style={{ opacity: locked ? 0.55 : 1 }}>{preview}</View>
                {locked ? (
                    <View className="absolute right-1.5 top-1.5 h-7 w-7 items-center justify-center rounded-full bg-gray-900/75">
                        <Ionicons name="lock-closed" size={15} color="#ffffff" />
                    </View>
                ) : chosen ? (
                    <View className="absolute right-1.5 top-1.5 h-7 w-7 items-center justify-center rounded-full bg-blue-600">
                        <Ionicons name="checkmark" size={18} color="#ffffff" />
                    </View>
                ) : null}
            </View>
            <Text numberOfLines={2} className="text-center text-sm font-semibold text-gray-900">
                {name}
            </Text>
            {chosen ? (
                <Text className="text-xs font-semibold text-blue-700">{t('looks.chosen')}</Text>
            ) : locked ? (
                <View className="flex-row items-start gap-1">
                    <Ionicons name="lock-closed-outline" size={12} color={colors.textMuted} style={{ marginTop: 2 }} />
                    <Text className="flex-shrink text-center text-xs text-gray-600">{locked}</Text>
                </View>
            ) : null}
            {note ? <Text className="text-center text-xs text-orange-700">{note}</Text> : null}
        </Pressable>
    );
}

export default LookTile;
