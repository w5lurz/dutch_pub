import { render, screen } from '@testing-library/react-native';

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

    it('is red', async () => {
        await render(<CountBadge count={3} />);
        expect(screen.getByTestId('count-badge').props.className).toContain('bg-red-600');
    });
});
