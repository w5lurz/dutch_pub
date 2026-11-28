import { Linking, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MIN_AGE } from '@dutch-pub/shared';

import { BottomSheet, Button, TextLink } from '@/components/ui';
import { acceptChatRules } from '@/lib/chatRules';
import { RULES_URL } from '@/lib/config';

export type ChatRulesSheetProps = {
    visible: boolean;
    onClose: () => void;
    /** After "I agree" (the rules are remembered on this phone): e.g. send the waiting message. */
    onAccept: () => void;
};

const RULES = ['kind', 'noHate', 'noSpam', 'private'] as const;

/**
 * The chat rules, shown once before the first chat message (between friends or at a table):
 * what is not allowed, that players can be reported and blocked, and that we suspend those who
 * break them. The Play Store asks apps with chat between users to have users agree to such rules.
 */
export function ChatRulesSheet({ visible, onClose, onAccept }: ChatRulesSheetProps) {
    const { t } = useTranslation();
    return (
        <BottomSheet visible={visible} title={t('rules.title')} onClose={onClose}>
            <Text className="text-base text-gray-700">{t('rules.intro')}</Text>
            <View className="gap-2">
                {RULES.map(rule => (
                    <View key={rule} className="flex-row gap-2">
                        <Text className="text-base text-gray-900">•</Text>
                        <Text className="flex-1 text-base text-gray-900">{t(`rules.${rule}`)}</Text>
                    </View>
                ))}
            </View>
            <Text className="text-sm text-gray-600">{t('rules.enforcement')}</Text>
            <Text className="text-sm text-gray-600">{t('rules.age', { age: MIN_AGE })}</Text>
            <TextLink label={t('rules.full')} hint={t('common.opensInBrowser')} onPress={() => Linking.openURL(RULES_URL).catch(() => {})} className="self-start" />
            <Button
                label={t('rules.agree')}
                variant="blue"
                onPress={() => {
                    acceptChatRules();
                    onAccept();
                }}
                className="w-full"
            />
        </BottomSheet>
    );
}

export default ChatRulesSheet;
