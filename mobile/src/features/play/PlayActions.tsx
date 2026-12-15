import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';

export type PlayActionsProps = {
    /** Practice with bots: anyone signed in (guests too) who is not in a room. */
    canPractice: boolean;
    /** Create table: accounts only (`canCreateRoom`). */
    canCreate: boolean;
    disabled: boolean;
    onPractice: () => void;
    onCreate: () => void;
};

/**
 * The buttons below the rooms list, not in it: always in reach, however many rooms there are.
 * Practice with bots (one tap, a game at once) and Create table; nothing when neither applies.
 */
export function PlayActions({ canPractice, canCreate, disabled, onPractice, onCreate }: PlayActionsProps) {
    const { t } = useTranslation();
    if (!canCreate && !canPractice) return null;
    return (
        <View className="flex-row gap-3 border-t border-gray-200 bg-gray-50 px-4 py-3">
            {canPractice ? (
                <Button
                    label={t('play.practice')}
                    variant="outline"
                    disabled={disabled}
                    onPress={onPractice}
                    accessibilityHint={t('play.practiceHint')}
                    testID="start-practice"
                    className="flex-1"
                />
            ) : null}
            {canCreate ? (
                <Button label={t('play.createRoom')} variant="green" disabled={disabled} onPress={onCreate} className="flex-1" />
            ) : null}
        </View>
    );
}
