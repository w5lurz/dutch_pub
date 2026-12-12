import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { DEFAULT_ROOM_SETTINGS, type RoomSettings } from '@dutch-pub/shared';

import { RoomSettingsSheet } from '@/components/rooms/RoomSettingsSheet';
import type { RoomVisibility } from '@/hooks/useRooms';
import i18n, { LANGUAGES } from '@/i18n';

/**
 * Dev-only preview of the owner's table settings sheet without a server, to check that every
 * setting fits on a narrow phone in each language (screenshots): `lang=hu` shows it in that
 * language for this visit only (not saved), `player=1` read-only as another player.
 * Changes apply locally.
 */
export default function SettingsPreview() {
    const params = useLocalSearchParams<{ lang?: string; player?: string }>();
    const [settings, setSettings] = useState<RoomSettings>({ ...DEFAULT_ROOM_SETTINGS });
    const [visibility, setVisibility] = useState<RoomVisibility>('private');
    const [slots, setSlots] = useState(4);
    const lang = LANGUAGES.find(language => language.code === params.lang)?.code;
    useEffect(() => {
        if (lang) i18n.changeLanguage(lang);
    }, [lang]);
    if (!__DEV__) return <Redirect href="/" />;

    return (
        <RoomSettingsSheet
            visible
            onClose={() => {}}
            roomName="Pub"
            settings={settings}
            canEdit={params.player !== '1'}
            onChange={change => setSettings(current => ({ ...current, ...change }))}
            visibility={visibility}
            onVisibilityChange={setVisibility}
            slots={slots}
            onSlotsChange={setSlots}
            hasBots
        />
    );
}
