import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { BottomSheet } from '../BottomSheet';
import { ModalToastSlotProvider } from '../ModalToastSlot';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

function FakeToast() {
    return <Text>Toast in the sheet</Text>;
}

describe('BottomSheet toast slot', () => {
    it("draws the provided toast inside the sheet's Modal", async () => {
        await render(
            <ModalToastSlotProvider toast={<FakeToast />}>
                <BottomSheet visible title="Sheet" onClose={jest.fn()}>
                    <Text>Body</Text>
                </BottomSheet>
            </ModalToastSlotProvider>,
        );
        expect(screen.getByText('Body')).toBeOnTheScreen();
        expect(screen.getByText('Toast in the sheet')).toBeOnTheScreen();
    });

    it('draws no toast without a provider (component tests)', async () => {
        await render(
            <BottomSheet visible title="Sheet" onClose={jest.fn()}>
                <Text>Body</Text>
            </BottomSheet>,
        );
        expect(screen.getByText('Body')).toBeOnTheScreen();
        expect(screen.queryByText('Toast in the sheet')).toBeNull();
    });
});
