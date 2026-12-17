import { act } from '@testing-library/react-native';

import { shareLink } from '@/lib/shareLink';
import { createMockSocket } from '@/test/mockSocket';
import { renderHookWithStore } from '@/test/renderWithStore';

import { useShareInviteLink } from '../hooks/useShareInviteLink';

const mockSocket = createMockSocket();
jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));
jest.mock('@/lib/shareLink', () => ({ shareLink: jest.fn(() => Promise.resolve('shared')) }));

const ROOM = 4;
const link = (roomId: number, url: string | null) =>
    act(() => {
        mockSocket.serverEmit('invite-link', { roomId, url });
    });

async function share() {
    const { result } = await renderHookWithStore(() => useShareInviteLink());
    return (roomId = ROOM) =>
        act(() => {
            result.current(roomId, 'Kocsma');
        });
}

beforeEach(() => {
    mockSocket.reset();
    jest.mocked(shareLink).mockClear();
});

describe('sharing a table link', () => {
    it('shares once, even after two taps before the link arrived', async () => {
        const tap = await share();
        await tap();
        await tap();
        expect(mockSocket.emit).toHaveBeenCalledTimes(2);
        await link(ROOM, 'https://example.test/join/4');
        expect(shareLink).toHaveBeenCalledTimes(1);
        expect(mockSocket.listens('invite-link')).toBe(false);
    });

    it('leaves other invite-link listeners alone', async () => {
        const other = jest.fn();
        mockSocket.on('invite-link', other);
        const tap = await share();
        await tap();
        await tap();
        await link(ROOM, 'https://example.test/join/4');
        expect(other).toHaveBeenCalledTimes(1);
        expect(mockSocket.listens('invite-link')).toBe(true);
    });

    it('waits for its own room, and stops waiting when the server sends no link', async () => {
        const tap = await share();
        await tap();
        await link(ROOM + 1, 'https://example.test/join/5');
        expect(shareLink).not.toHaveBeenCalled();
        expect(mockSocket.listens('invite-link')).toBe(true);
        await link(ROOM, null);
        expect(shareLink).not.toHaveBeenCalled();
        expect(mockSocket.listens('invite-link')).toBe(false);
    });
});
