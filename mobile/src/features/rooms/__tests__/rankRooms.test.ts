import { DEFAULT_ROOM_SETTINGS, type TRoom, type TRooms, type User } from '@dutch-pub/shared';

import { rankRooms } from '../logic/rooms';

const room = (extra: Partial<TRoom> = {}): TRoom => ({
    name: 'Pub',
    owner: 'owner',
    players: [{ username: 'owner', socketId: 's1' }],
    slots: 3,
    visibility: 'public',
    settings: DEFAULT_ROOM_SETTINGS,
    invited: [],
    ...extra,
});

const me: NonNullable<User> = { id: 2, username: 'me', email: 'me@example.test', isGuest: false } as NonNullable<User>;
const ids = (rooms: TRooms, user: User) => rankRooms(rooms, user).map(item => item.id);

describe('rankRooms', () => {
    it('puts invitations first, then joinable rooms, full ones, running games last', () => {
        const rooms: TRooms = {
            1: room({ inGame: true }),
            2: room({ slots: 1 }),
            3: room(),
            4: room({ visibility: 'private', invited: ['me'] }),
        };
        expect(ids(rooms, me)).toEqual([4, 3, 2, 1]);
    });

    it('sorts rooms of the same rank by id', () => {
        expect(ids({ 7: room(), 2: room(), 5: room() }, me)).toEqual([2, 5, 7]);
    });

    it('leaves out private rooms you are not invited to', () => {
        expect(ids({ 1: room({ visibility: 'private' }), 2: room() }, me)).toEqual([2]);
    });

    it('signed out: public rooms only, none joinable', () => {
        const rooms: TRooms = { 1: room({ slots: 1 }), 2: room(), 3: room({ visibility: 'private', invited: ['me'] }) };
        expect(ids(rooms, null)).toEqual([1, 2]);
    });

    it('puts your room first; the others are no longer joinable then (they rank with the full ones)', () => {
        const rooms: TRooms = {
            1: room({ slots: 1 }),
            2: room(),
            3: room({ players: [{ username: 'me', socketId: 's2' }], owner: 'me' }),
        };
        expect(ids(rooms, me)).toEqual([3, 1, 2]);
    });

    it('keeps each room with its id', () => {
        const theRoom = room({ name: 'Kocsma' });
        expect(rankRooms({ 9: theRoom }, me)).toEqual([{ id: 9, room: theRoom }]);
    });
});
