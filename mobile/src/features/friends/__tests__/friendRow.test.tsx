import { render, screen } from '@testing-library/react-native';

import { FriendRow } from '../FriendRow';

describe('FriendRow', () => {
    // Testers read a red number on the Friends tab and a blue one by a friend's name as two
    // different counts: every unread count is the same red badge.
    it('shows unread messages in the red count badge', async () => {
        await render(<FriendRow username="Julcsi" avatar={null} unread={3} />);
        const badge = screen.getByTestId('count-badge');
        expect(badge.props.className).toContain('bg-red-600');
        expect(badge.props.className).not.toContain('bg-blue');
        expect(screen.getByLabelText('Unread messages: 3')).toBeTruthy();
        expect(screen.getByText('3')).toBeTruthy();
    });
});
