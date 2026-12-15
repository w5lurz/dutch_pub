import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { REPORT_REASONS, type ReportReason } from '@dutch-pub/shared';

import { BottomSheet } from './BottomSheet';
import { Button } from './Button';
import { TextField } from './TextField';

export type ReportSheetProps = {
    /** Whom (null: closed). */
    username: string | null;
    /** Sends the report (`report-player`, with the chat it came from). */
    onReport: (username: string, reason: ReportReason, note?: string) => void;
    /** Disables Send (e.g. while disconnected). */
    disabled?: boolean;
    onClose: () => void;
};

/**
 * Reporting a player for breaking the chat rules: a reason, an optional note, Send. The server
 * keeps the latest messages of that chat with it and tells the moderator (backend/src/reports.js);
 * a toast thanks the user (`report-received`, GameSync).
 */
export function ReportSheet({ username, onReport, disabled = false, onClose }: ReportSheetProps) {
    const { t } = useTranslation();
    const [reason, setReason] = useState<ReportReason | null>(null);
    const [note, setNote] = useState('');

    const close = () => {
        setReason(null);
        setNote('');
        onClose();
    };
    const send = () => {
        if (!username || !reason) return;
        onReport(username, reason, note.trim() || undefined);
        close();
    };

    return (
        <BottomSheet visible={username !== null} title={t('report.title', { name: username ?? '' })} onClose={close}>
            <ScrollView className="shrink" contentContainerClassName="gap-3" keyboardShouldPersistTaps="handled">
                <Text className="text-base text-gray-700">{t('report.intro')}</Text>
                <View accessibilityRole="radiogroup" className="gap-2">
                    {REPORT_REASONS.map(option => {
                        const selected = option === reason;
                        return (
                            <Pressable
                                key={option}
                                accessibilityRole="radio"
                                accessibilityState={{ selected }}
                                onPress={() => setReason(option)}
                                className={`rounded-lg border-2 px-4 py-2.5 active:opacity-70 ${selected ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-white'}`}
                            >
                                <View className="flex-row items-center justify-between">
                                    <Text className="text-base text-gray-900">{t(`report.reasons.${option}`)}</Text>
                                    {selected ? <Text className="text-lg font-bold text-blue-600">✓</Text> : null}
                                </View>
                            </Pressable>
                        );
                    })}
                </View>
                <TextField label={t('report.note')} value={note} onChangeText={setNote} maxLength={500} multiline />
                <Button label={t('report.send')} variant="red" disabled={!reason || disabled} onPress={send} className="w-full" />
            </ScrollView>
        </BottomSheet>
    );
}

export default ReportSheet;
