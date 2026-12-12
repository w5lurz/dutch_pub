import { render, screen } from '@testing-library/react-native';

import { FriendRow } from '@/components/friends/FriendRow';

import { CountBadge } from '../CountBadge';

describe('CountBadge', () => {
    it('shows nothing without a count', async () => {
        await render(<CountBadge count={0} />);
        expect(screen.queryByTestId('count-badge')).toBeNull();
    });

    it('caps big counts at 99+', async () => {
        await render(<CountBadge count={140} />);
        expect(screen.getByText('99+')).toBeTruthy();
    });

    // Testers read a red number on the Friends tab and a blue one by a friend's name as two
    // different counts: every unread count is the same red badge.
    it('is red, also by a friend in the friends list', async () => {
        await render(<FriendRow username="Julcsi" avatar={null} unread={3} />);
        const badge = screen.getByTestId('count-badge');
        expect(badge.props.className).toContain('bg-red-600');
        expect(badge.props.className).not.toContain('bg-blue');
        expect(screen.getByLabelText('Unread messages: 3')).toBeTruthy();
        expect(screen.getByText('3')).toBeTruthy();
    });
});
