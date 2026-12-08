import { ScrollView, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { DEFAULT_ROOM_SETTINGS, type BotSpeed, type TRoom } from '@dutch-pub/shared';

import { BotSpeedIcon } from '@/components/icons';
import { RoomCard } from '@/components/rooms/RoomCard';
import type { RoomPermissions } from '@/hooks/useRooms';
import { useTheme } from '@/lib/theme';

/**
 * Dev-only preview of the lobby's room cards with mock rooms: your own table with bots, other
 * people's tables (with and without bots, one in game) and the bot speed icons at the sizes
 * the app uses, to check the card's badges on a narrow phone without a server. Open it from
 * the Account tab (dev builds only) or at /dev/rooms in the browser. Buttons do nothing.
 */

const SPEEDS: readonly BotSpeed[] = ['slow', 'normal', 'fast'];
const ICON_SIZES = [16, 18, 20, 24];

const bot = (username: string) => ({ username, socketId: null, bot: true });
const player = (username: string) => ({ username, socketId: username });

const room = (extra: Partial<TRoom>, botSpeed: BotSpeed = 'normal'): TRoom => ({
    name: 'Pub',
    owner: 'Tamás',
    players: [player('Tamás')],
    slots: 4,
    visibility: 'public',
    settings: { ...DEFAULT_ROOM_SETTINGS, botSpeed },
    ...extra,
});

const NONE: RoomPermissions = {
    canJoin: false,
    canInvite: false,
    invitedYou: false,
    canLeave: false,
    canDelete: false,
    canStart: false,
    canViewSettings: true,
    canEditSettings: false,
};
const OWNER: RoomPermissions = { ...NONE, canDelete: true, canStart: true, canEditSettings: true, canInvite: true };
const VISITOR: RoomPermissions = { ...NONE, canJoin: true };

const SAMPLES: { key: string; room: TRoom; isCurrent: boolean; permissions: RoomPermissions }[] = [
    {
        key: 'mine',
        // A long name, so the badges have to wrap beside it on a 360 dp phone.
        room: room({ name: 'Tamás asztala a teraszon', players: [player('Tamás'), bot('🤖 Lady Luck'), bot('🤖 Card Shark')], visibility: 'private' }, 'fast'),
        isCurrent: true,
        permissions: OWNER,
    },
    { key: 'slow', room: room({ name: 'Julcsi', owner: 'Julcsi', players: [player('Julcsi'), bot('🤖 Lady Luck')] }, 'slow'), isCurrent: false, permissions: VISITOR },
    { key: 'in-game', room: room({ name: 'Bence', owner: 'Bence', players: [player('Bence'), bot('🤖 Card Shark')], slots: 2, inGame: true }), isCurrent: false, permissions: NONE },
    { key: 'no-bots', room: room({ name: 'Csilla', owner: 'Csilla', players: [player('Csilla'), player('Dani')] }, 'fast'), isCurrent: false, permissions: VISITOR },
];

const noop = () => {};

export default function RoomsPreview() {
    const { text } = useTheme();
    if (!__DEV__) return <Redirect href="/" />;

    return (
        <ScrollView className="flex-1 bg-gray-50" contentContainerClassName="gap-4 p-4">
            <View className="flex-row flex-wrap items-end justify-center gap-4">
                {SPEEDS.map(speed => (
                    <View key={speed} className="items-center gap-1">
                        <View className="flex-row items-end gap-2">
                            {ICON_SIZES.map(size => (
                                <BotSpeedIcon key={size} speed={speed} size={size} color={text} strokeWidth={size < 20 ? 2 : 1.5} />
                            ))}
                        </View>
                        <Text className="text-xs text-gray-600">{speed}</Text>
                    </View>
                ))}
            </View>
            {SAMPLES.map(sample => (
                <RoomCard
                    key={sample.key}
                    room={sample.room}
                    isCurrent={sample.isCurrent}
                    permissions={sample.permissions}
                    onJoin={noop}
                    onLeave={noop}
                    onDelete={noop}
                    onStart={noop}
                    onSettings={noop}
                    onAddBot={noop}
                    onRemoveBot={noop}
                    onInvite={noop}
                />
            ))}
        </ScrollView>
    );
}
