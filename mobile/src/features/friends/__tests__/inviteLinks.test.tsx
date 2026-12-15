import { Share } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { DEFAULT_ROOM_SETTINGS, type TRoom } from '@dutch-pub/shared';

import { shareLink } from '@/lib/shareLink';
import friendsReducer, { clearFriends, inviteLinkHandled, openInviteLink } from '@/store/friendsSlice';

import { InviteSheet } from '../InviteSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('../hooks/useFriends', () => ({ useFriends: () => ({ friends: [], loaded: true }) }));

const room: TRoom = {
    name: 'Pub',
    owner: 'owner',
    players: [{ username: 'owner', socketId: 's1' }],
    slots: 3,
    visibility: 'private',
    settings: DEFAULT_ROOM_SETTINGS,
    invited: [],
};

describe('invitation links', () => {
    it('an opened link waits for the login: it outlives the change of user, until the server took it', () => {
        let state = friendsReducer(undefined, openInviteLink({ roomId: 7, code: 'abcdefghij' }));
        state = friendsReducer(state, clearFriends());
        expect(state.inviteLink).toEqual({ roomId: 7, code: 'abcdefghij' });
        expect(friendsReducer(state, inviteLinkHandled()).inviteLink).toBeNull();
    });

    it('the owner shares the link from the invite sheet, also with no friends', async () => {
        const onShareLink = jest.fn();
        await render(<InviteSheet visible room={room} onInvite={jest.fn()} onWithdraw={jest.fn()} onShareLink={onShareLink} onClose={jest.fn()} />);
        await fireEvent.press(screen.getByRole('button', { name: 'Share invitation link' }));
        expect(onShareLink).toHaveBeenCalled();
        expect(screen.getByText(/No friends yet/)).toBeTruthy();
    });

    it('no button without onShareLink', async () => {
        await render(<InviteSheet visible room={room} onInvite={jest.fn()} onWithdraw={jest.fn()} onClose={jest.fn()} />);
        expect(screen.queryByRole('button', { name: 'Share invitation link' })).toBeNull();
    });

    it('the phone shares the message with the system sheet', async () => {
        const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
        await expect(shareLink('Come: https://x.example/join/7?c=abc', 'https://x.example/join/7?c=abc')).resolves.toBe('shared');
        expect(share).toHaveBeenCalledWith({ message: 'Come: https://x.example/join/7?c=abc' });
        share.mockRejectedValueOnce(new Error('no'));
        await expect(shareLink('m', 'u')).resolves.toBe('failed');
    });
});
