import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ModerationWarning } from '@dutch-pub/shared';

import { BottomSheet, Button, TextLink } from '@/components/ui';
import { RULES_URL } from '@/lib/config';
import { useSocket } from '@/providers/SocketProvider';

/**
 * A moderator's warning for breaking the chat rules (backend/src/moderation.js), over any screen:
 * the reason, the moderator's note, what happens next time. "I understand" tells the server it
 * was read (`warning-seen`); closing it otherwise shows it again at the next start. Several wait
 * in line. Rendered once, in the root layout.
 */
export function WarningSheet() {
    const { t } = useTranslation();
    const { socket } = useSocket();
    const [waiting, setWaiting] = useState<ModerationWarning[]>([]);
    const warning = waiting[0] ?? null;

    useEffect(() => {
        const onWarning = (incoming: ModerationWarning) =>
            setWaiting(current => (current.some(each => each.id === incoming.id) ? current : [...current, incoming]));
        socket.on('moderation-warning', onWarning);
        return () => {
            socket.off('moderation-warning', onWarning);
        };
    }, [socket]);

    const next = () => setWaiting(current => current.slice(1));

    return (
        <BottomSheet visible={warning !== null} title={t('moderation.title')} onClose={next}>
            {warning ? (
                <View className="gap-3">
                    <Text className="text-base text-gray-900">{t('moderation.text')}</Text>
                    <Text className="text-base font-semibold text-gray-900">{t('moderation.reason', { reason: t(`report.reasons.${warning.reason}`) })}</Text>
                    {warning.note ? (
                        <View className="gap-1 rounded-lg bg-gray-100 p-3">
                            <Text className="text-sm text-gray-600">{t('moderation.note')}</Text>
                            <Text className="text-base text-gray-900">{warning.note}</Text>
                        </View>
                    ) : null}
                    <Text className="text-sm text-gray-600">{t('moderation.next')}</Text>
                    <TextLink label={t('rules.full')} hint={t('common.opensInBrowser')} onPress={() => Linking.openURL(RULES_URL).catch(() => {})} className="self-start" />
                    <Button
                        label={t('moderation.understood')}
                        variant="blue"
                        onPress={() => {
                            socket.emit('warning-seen', warning.id);
                            next();
                        }}
                        className="w-full"
                    />
                </View>
            ) : null}
        </BottomSheet>
    );
}

export default WarningSheet;
