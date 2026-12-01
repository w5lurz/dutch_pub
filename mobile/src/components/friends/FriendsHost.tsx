import { useEffect } from 'react';

import i18n from '@/i18n';
import { useRooms } from '@/hooks/useRooms';
import { useAppDispatch, useAppSelector } from '@/store';
import { clearInviteAfterCreate, closeFriends } from '@/store/friendsSlice';
import { setToast } from '@/store/generalSlice';

import { FriendsSheet } from './FriendsSheet';

/**
 * The friends sheet for every tab (mounted once, in the tabs layout; the game screen has none),
 * opened from the Friends tab or the Play tab's friends bar. Also sends the invitation that
 * waited for the user's new table (Invite in the sheet without a table of your own).
 */
export function FriendsHost() {
    const dispatch = useAppDispatch();
    const { sheetOpen, inviteAfterCreate } = useAppSelector(state => state.friends);
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    const { user, currentRoomId, currentRoom, inviteToRoom } = useRooms();

    // The new table is there: invite the friend into it.
    useEffect(() => {
        if (!inviteAfterCreate || currentRoomId === null || !currentRoom || currentRoom.owner !== user?.username || currentRoom.inGame) return;
        inviteToRoom(currentRoomId, inviteAfterCreate);
        dispatch(setToast({ id: `invite-sent-${Date.now()}`, type: 'success', message: i18n.t('friends.toast.inviteSent', { name: inviteAfterCreate }), duration: 3000 }));
        dispatch(clearInviteAfterCreate());
    }, [inviteAfterCreate, currentRoomId, currentRoom, user, inviteToRoom, dispatch]);

    if (!registered) return null;
    return <FriendsSheet visible={sheetOpen} onClose={() => dispatch(closeFriends())} />;
}

export default FriendsHost;
