import { useEffect, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { RoomSettings } from '@dutch-pub/shared';

import { BottomSheet, Button, ChoiceRow } from '@/components/ui';

import type { RoomVisibility } from './logic/rooms';
import { useVisibilityOptions } from './hooks/useVisibilityOptions';
import { ReadOnlySetting, RoomSettingsFields } from './RoomSettingsFields';

/** How long a toggle shows its new value while waiting for the server's broadcast. */
const PENDING_TIMEOUT_MS = 3000;

export type RoomSettingsSheetProps = {
    visible: boolean;
    onClose: () => void;
    roomName: string;
    /** The room's current settings, as broadcast by the server. */
    settings: RoomSettings;
    /** The owner, before the game started. Everyone else sees the settings read-only. */
    canEdit: boolean;
    /** Sends the change to the server (`update-room-settings`). */
    onChange: (change: Partial<RoomSettings>) => void;
    disabled?: boolean;
    /** The room's visibility; with `onVisibilityChange` the sheet shows it (the owner can switch it). */
    visibility?: RoomVisibility;
    /** Sends the new visibility to the server (`update-room-settings`). */
    onVisibilityChange?: (visibility: RoomVisibility) => void;
    /** The number of seats; with `onSlotsChange` the owner can change it (not below `minSlots`, the players seated). */
    slots?: number;
    minSlots?: number;
    /** Sends the new number of seats to the server (`update-room-settings`). */
    onSlotsChange?: (slots: number) => void;
    /** Bots sit at the table: the bot speed shows too. */
    hasBots?: boolean;
    /** Only bots and one person sit at the table: the turn timer holds only for the bots. */
    onlyBots?: boolean;
};

/** A table seats 2 to 8 players (the server checks the same). */
const MIN_SEATS = 2;
const MAX_SEATS = 8;

/** Waiting-room sheet with the room's settings: switches for the owner, read-only for the others. */
export function RoomSettingsSheet({
    visible,
    onClose,
    roomName,
    settings,
    canEdit,
    onChange,
    disabled = false,
    visibility,
    onVisibilityChange,
    slots,
    minSlots = MIN_SEATS,
    onSlotsChange,
    hasBots = false,
    onlyBots = false,
}: RoomSettingsSheetProps) {
    const { t } = useTranslation();
    const visibilityOptions = useVisibilityOptions();
    // A toggle shows right away. It is dropped as soon as the server's settings change (its
    // broadcast arrived) or after a timeout (e.g. the change was rejected).
    const settingsKey = JSON.stringify(settings);
    const [pending, setPending] = useState<{ base: string; values: Partial<RoomSettings> } | null>(null);
    const shown = pending?.base === settingsKey ? { ...settings, ...pending.values } : settings;
    // The same for the visibility (`base`: the room's visibility when it was switched).
    const [pendingVisibility, setPendingVisibility] = useState<{ base?: RoomVisibility; value: RoomVisibility } | null>(null);
    const shownVisibility = pendingVisibility && pendingVisibility.base === visibility ? pendingVisibility.value : visibility;
    // The same for the number of seats.
    const [pendingSlots, setPendingSlots] = useState<{ base?: number; value: number } | null>(null);
    const shownSlots = pendingSlots && pendingSlots.base === slots ? pendingSlots.value : slots;
    // Not fewer seats than players seated (bots included).
    const slotOptions = Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, i) => MIN_SEATS + i)
        .filter(value => value >= minSlots || value === shownSlots)
        .map(value => ({ label: String(value), value }));

    useEffect(() => {
        if (!pending) return;
        const timer = setTimeout(() => setPending(null), PENDING_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [pending]);
    useEffect(() => {
        if (!pendingVisibility) return;
        const timer = setTimeout(() => setPendingVisibility(null), PENDING_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [pendingVisibility]);
    useEffect(() => {
        if (!pendingSlots) return;
        const timer = setTimeout(() => setPendingSlots(null), PENDING_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [pendingSlots]);

    const changeVisibility = (next: RoomVisibility) => {
        setPendingVisibility({ base: visibility, value: next });
        onVisibilityChange?.(next);
    };

    const change = (next: Partial<RoomSettings>) => {
        setPending(current => ({ base: settingsKey, values: { ...(current?.base === settingsKey ? current.values : {}), ...next } }));
        onChange(next);
    };

    const changeSlots = (next: number) => {
        setPendingSlots({ base: slots, value: next });
        onSlotsChange?.(next);
    };

    const close = () => {
        setPending(null);
        setPendingVisibility(null);
        setPendingSlots(null);
        onClose();
    };

    return (
        <BottomSheet visible={visible} title={t('rooms.settings')} onClose={close} closeLabel={t('rooms.closeSettings')}>
            <Text className="text-sm text-gray-700">
                {canEdit ? t('rooms.settingsIntroOwner', { room: roomName }) : t('rooms.settingsIntroPlayer', { room: roomName })}
            </Text>
            {/* Scrolls on small phones (the settings plus the house rules are taller than the sheet). */}
            <ScrollView className="shrink">
                {shownVisibility && !canEdit ? (
                    <ReadOnlySetting
                        label={t('rooms.visibility')}
                        value={visibilityOptions.find(option => option.value === shownVisibility)?.label ?? shownVisibility}
                    />
                ) : shownVisibility && onVisibilityChange ? (
                    <ChoiceRow
                        label={t('rooms.visibility')}
                        description={t('rooms.visibilityDescription')}
                        options={visibilityOptions}
                        value={shownVisibility}
                        onChange={changeVisibility}
                        disabled={!canEdit || disabled}
                    />
                ) : null}
                {shownSlots !== undefined && !canEdit ? (
                    <ReadOnlySetting label={t('rooms.slots')} value={String(shownSlots)} />
                ) : shownSlots !== undefined && onSlotsChange ? (
                    <ChoiceRow
                        label={t('rooms.slots')}
                        description={t('rooms.slotsDescription')}
                        options={slotOptions}
                        value={shownSlots}
                        onChange={changeSlots}
                        disabled={!canEdit || disabled}
                    />
                ) : null}
                <RoomSettingsFields value={shown} onChange={change} disabled={!canEdit || disabled} hasBots={hasBots} onlyBots={onlyBots} />
            </ScrollView>
            <Button label={t('common.done')} variant="gray" onPress={close} />
        </BottomSheet>
    );
}

export default RoomSettingsSheet;
