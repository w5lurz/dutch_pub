import { clearToken } from '@/lib/authToken';
import { forgetPush } from '@/lib/notifications';
import { endSession } from '@/lib/session';
import { setUser } from '@/store/userSlice';
import { endLocalSession } from '@/providers/endLocalSession';

jest.mock('@/lib/authToken', () => ({ clearToken: jest.fn(async () => {}) }));
jest.mock('@/lib/notifications', () => ({ forgetPush: jest.fn(async () => {}) }));
jest.mock('@/lib/session', () => ({ endSession: jest.fn(async () => {}) }));

describe('endLocalSession', () => {
    // Every step in the order it happened.
    let steps: string[];
    const dispatch = jest.fn((action: { type: string }) => void steps.push(action.type));
    const reconnect = jest.fn(() => void steps.push('reconnect'));

    beforeEach(() => {
        steps = [];
        jest.mocked(forgetPush).mockImplementation(async () => void steps.push('forgetPush'));
        jest.mocked(clearToken).mockImplementation(async () => void steps.push('clearToken'));
        jest.mocked(endSession).mockImplementation(async () => void steps.push('endSession'));
    });

    it('forgets push and the tokens, then the user, then reconnects', async () => {
        await endLocalSession(dispatch as never, reconnect);
        expect(steps).toEqual(['forgetPush', 'clearToken', setUser.type, 'reconnect']);
        expect(dispatch).toHaveBeenCalledWith(setUser(null));
    });

    it('revokes the refresh token on the server when logging out', async () => {
        await endLocalSession(dispatch as never, reconnect, { revoke: true });
        expect(steps).toEqual(['forgetPush', 'endSession', setUser.type, 'reconnect']);
    });
});
