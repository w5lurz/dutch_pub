import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { BottomSheet, Button } from '@/components/ui';
import { useRooms } from '@/hooks/useRooms';
import { useAppDispatch, useAppSelector } from '@/store';
import { invitePromptClosed } from '@/store/friendsSlice';

/**
 * A friend invited you to their table (`room-invited` while the app is open, or a tap on the
 * invitation's notification): who, which table, and Join / Decline / Not now, over any screen.
 * It stays until answered. Shown only while the invitation still stands (the table exists, hasn't
 * started, you aren't at it): otherwise nothing. "Not now" keeps the invitation on the table's
 * card on the Play tab. Rendered once, in the root layout.
 */
export function InvitedSheet() {
    const { t } = useTranslation();
    const router = useRouter();
    const dispatch = useAppDispatch();
    const roomId = useAppSelector(state => state.friends.invitePrompt);
    const { rooms, permissionsFor, joinRoom, declineInvite } = useRooms();
    const room = roomId === null ? undefined : rooms[roomId];
    const permissions = roomId !== null && room ? permissionsFor(roomId, room) : null;
    const visible = !!permissions?.invitedYou;

    const close = () => dispatch(invitePromptClosed());

    return (
        <BottomSheet visible={visible} title={room ? t('friends.invitedSheet.title', { name: room.owner }) : ''} onClose={close}>
            {room && roomId !== null && permissions ? (
                <View className="gap-3">
                    <Text className="text-base text-gray-900">{t('friends.invitedSheet.text', { room: room.name })}</Text>
                    <Text className="text-sm text-gray-600">{t('rooms.card.players', { count: room.players.length, slots: room.slots })}</Text>
                    <Button
                        label={t('rooms.card.join')}
                        accessibilityLabel={t('rooms.card.joinLabel', { name: room.name })}
                        variant="green"
                        disabled={!permissions.canJoin}
                        onPress={() => {
                            joinRoom(roomId, room.name);
                            close();
                            router.navigate('/play');
                        }}
                        className="w-full"
                    />
                    <View className="flex-row gap-3">
                        <Button
                            label={t('rooms.card.decline')}
                            accessibilityLabel={t('rooms.card.declineLabel', { name: room.name })}
                            variant="outline"
                            onPress={() => {
                                declineInvite(roomId);
                                close();
                            }}
                            className="flex-1"
                        />
                        <Button label={t('friends.invitedSheet.later')} variant="gray" onPress={close} className="flex-1" />
                    </View>
                </View>
            ) : null}
        </BottomSheet>
    );
}

export default InvitedSheet;
