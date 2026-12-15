import { fireEvent, render, screen } from '@testing-library/react-native';
import { DEFAULT_ROOM_SETTINGS, type TRoom, type User } from '@dutch-pub/shared';

import { RoomCard } from '@/components/rooms/RoomCard';
import { friendStatus, sortFriends } from '@/features/friends/useFriends';
import { deriveRooms, isRoomVisible, roomPermissions, type RoomPermissions } from '@/hooks/useRooms';
import friendsReducer, { clearFriends, clearInviteAfterCreate, createRequestHandled, createTableFor, openFriends, setFriendOnline, setFriends } from '@/store/friendsSlice';

const room = (extra: Partial<TRoom> = {}): TRoom => ({
    name: 'Pub',
    owner: 'owner',
    players: [{ username: 'owner', socketId: 's1' }],
    slots: 3,
    visibility: 'private',
    settings: DEFAULT_ROOM_SETTINGS,
    invited: [],
    ...extra,
});

const me: NonNullable<User> = { id: 2, username: 'me', email: 'me@example.test', isGuest: false } as NonNullable<User>;
const guest: NonNullable<User> = { id: 3, username: 'me', isGuest: true } as NonNullable<User>;
const owner: NonNullable<User> = { id: 1, username: 'owner', email: 'o@example.test', isGuest: false } as NonNullable<User>;
const permissionsOf = (user: NonNullable<User>, theRoom: TRoom) => roomPermissions(1, theRoom, user, deriveRooms({ 1: theRoom }, user));

describe('private rooms: by invitation only', () => {
    it('show only for their players and the invited', () => {
        expect(isRoomVisible(room(), me)).toBe(false);
        expect(isRoomVisible(room(), null)).toBe(false);
        expect(isRoomVisible(room({ invited: ['me'] }), me)).toBe(true);
        expect(isRoomVisible(room(), owner)).toBe(true);
        expect(isRoomVisible(room({ players: [{ username: 'owner', socketId: 's1' }, { username: 'me', socketId: 's2' }] }), me)).toBe(true);
        expect(isRoomVisible(room({ visibility: 'public' }), null)).toBe(true);
    });

    it('can be joined (or declined) only with an invitation; public rooms by anyone', () => {
        expect(permissionsOf(me, room())).toMatchObject({ canJoin: false, invitedYou: false });
        expect(permissionsOf(me, room({ invited: ['me'] }))).toMatchObject({ canJoin: true, invitedYou: true });
        // A guest gets on the list only through an invitation link.
        expect(permissionsOf(guest, room({ invited: ['me'] }))).toMatchObject({ canJoin: true, invitedYou: true });
        expect(permissionsOf(guest, room())).toMatchObject({ canJoin: false, invitedYou: false });
        expect(permissionsOf(me, room({ invited: ['me'], inGame: true }))).toMatchObject({ canJoin: false, invitedYou: false });
        expect(permissionsOf(me, room({ visibility: 'public' }))).toMatchObject({ canJoin: true, invitedYou: false });
    });

    it('the owner invites while a seat is free, before the game', () => {
        expect(permissionsOf(owner, room()).canInvite).toBe(true);
        expect(permissionsOf(owner, room({ visibility: 'public' })).canInvite).toBe(true);
        expect(permissionsOf(owner, room({ slots: 1 })).canInvite).toBe(false);
        expect(permissionsOf(owner, room({ inGame: true })).canInvite).toBe(false);
        expect(permissionsOf(me, room({ invited: ['me'] })).canInvite).toBe(false);
    });
});

describe('friends', () => {
    const rooms = {
        1: room({ players: [{ username: 'owner', socketId: 's1' }, { username: 'waiting', socketId: 's2' }] }),
        2: room({ owner: 'x', players: [{ username: 'playing', socketId: 's3' }], inGame: true }),
    };

    it('a status from the room list (in a room, playing) or the server (online, offline)', () => {
        expect(friendStatus({ username: 'waiting', avatar: null, online: true }, rooms)).toMatchObject({ status: 'inRoom', roomId: 1 });
        expect(friendStatus({ username: 'playing', avatar: null, online: false }, rooms)).toMatchObject({ status: 'playing', roomId: 2 });
        expect(friendStatus({ username: 'here', avatar: null, online: true }, rooms)).toMatchObject({ status: 'online', roomId: null });
        expect(friendStatus({ username: 'gone', avatar: null, online: false }, rooms)).toMatchObject({ status: 'offline', roomId: null });
    });

    it('the ones who can come and play first', () => {
        const friends = ['gone', 'playing', 'waiting', 'here', 'also here']
            .map(username => friendStatus({ username, avatar: null, online: username.includes('here') }, rooms));
        expect(sortFriends(friends).map(friend => friend.username)).toEqual(['also here', 'here', 'waiting', 'playing', 'gone']);
    });

    it('the store follows the server: the list, who comes and goes, a new user', () => {
        let state = friendsReducer(undefined, setFriends({ friends: [{ username: 'a', avatar: null, online: false }], incoming: [], outgoing: [] }));
        expect(state.loaded).toBe(true);
        state = friendsReducer(state, setFriendOnline({ username: 'a', online: true }));
        expect(state.friends[0].online).toBe(true);
        state = friendsReducer(state, setFriendOnline({ username: 'stranger', online: true }));
        expect(state.friends).toHaveLength(1);
        expect(friendsReducer(state, clearFriends())).toMatchObject({ friends: [], incoming: [], outgoing: [], loaded: false });
    });

    it('Invite without a table of your own: the Play tab opens Create table, the friend waits for it', () => {
        let state = friendsReducer(friendsReducer(undefined, openFriends()), createTableFor('Julcsi'));
        expect(state).toMatchObject({ sheetOpen: false, createRequested: true, inviteAfterCreate: 'Julcsi' });
        state = friendsReducer(state, createRequestHandled());
        expect(state).toMatchObject({ createRequested: false, inviteAfterCreate: 'Julcsi' });
        expect(friendsReducer(state, clearInviteAfterCreate()).inviteAfterCreate).toBeNull();
    });
});

describe('RoomCard invitations', () => {
    const none: RoomPermissions = {
        canJoin: false,
        canLeave: false,
        canDelete: false,
        canStart: false,
        canViewSettings: false,
        canEditSettings: false,
        canInvite: false,
        invitedYou: false,
    };
    const handlers = { onJoin: jest.fn(), onLeave: jest.fn(), onDelete: jest.fn(), onStart: jest.fn(), onSettings: jest.fn() };

    it('the invited player sees who invited them, and can join or decline', async () => {
        const onDecline = jest.fn();
        await render(
            <RoomCard room={room({ invited: ['me'] })} isCurrent={false} permissions={{ ...none, canJoin: true, invitedYou: true }} {...handlers} onDecline={onDecline} />,
        );
        expect(screen.getByText('owner invited you')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Join table Pub' })).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: 'Decline the invitation to Pub' }));
        expect(onDecline).toHaveBeenCalled();
    });

    it('the owner invites friends and sees whom they invited (not the ones already in)', async () => {
        const onInvite = jest.fn();
        const players = [
            { username: 'owner', socketId: 's1' },
            { username: 'came', socketId: 's2' },
        ];
        await render(
            <RoomCard
                room={room({ players, invited: ['came', 'Julcsi'] })}
                isCurrent
                permissions={{ ...none, canDelete: true, canInvite: true }}
                {...handlers}
                onInvite={onInvite}
            />,
        );
        expect(screen.getByText('Invited: Julcsi')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: '+ Invite friends' }));
        expect(onInvite).toHaveBeenCalled();
    });
});
