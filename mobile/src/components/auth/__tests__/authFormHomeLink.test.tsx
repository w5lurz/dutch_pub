import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { AuthForm } from '@/components/auth';
import { HomeLink } from '@/components/ui';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn(), navigate: jest.fn(), canDismiss: jest.fn(() => true) } }));
// Not inside a navigator here: no header to measure.
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));

describe('Home link', () => {
    beforeEach(() => jest.clearAllMocks());

    it('on the login / registration screens, the logo and the app name close them and open the Home tab', async () => {
        jest.mocked(router.canDismiss).mockReturnValue(true);
        await render(
            <AuthForm title="Registration">
                <Text>fields</Text>
            </AuthForm>,
        );
        await fireEvent.press(screen.getByRole('link', { name: 'Home' }));
        expect(router.dismissTo).toHaveBeenCalledWith('/');

        // One link around both: tapping the name goes home too.
        jest.mocked(router.dismissTo).mockClear();
        await fireEvent.press(screen.getByText('Holland Pub'));
        expect(router.dismissTo).toHaveBeenCalledWith('/');
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('within the tabs (nothing to close), it switches to the Home tab', async () => {
        jest.mocked(router.canDismiss).mockReturnValue(false);
        await render(
            <HomeLink>
                <Text>logo</Text>
            </HomeLink>,
        );
        await fireEvent.press(screen.getByRole('link', { name: 'Home' }));
        expect(router.navigate).toHaveBeenCalledWith('/');
        expect(router.dismissTo).not.toHaveBeenCalled();
    });
});
