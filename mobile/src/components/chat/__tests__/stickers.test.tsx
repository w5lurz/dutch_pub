import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { ChatModal } from '@/components/game/ChatModal';
import { acceptChatRules } from '@/lib/chatRules';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));

describe('stickers', () => {
    it("shows a sticker as the sender's avatar making the face, and sends one at once", async () => {
        await act(async () => acceptChatRules());
        const onSend = jest.fn(() => true);
        const messages = [
            { id: 1, senderName: 'Julcsi', message: '[sticker:thumbsUp]', time: '10:00' },
            { id: 2, senderName: 'Julcsi', message: 'hi', time: '10:01' },
        ];
        await render(<ChatModal visible onClose={jest.fn()} messages={messages} username="me" onSend={onSend} canSend />);
        expect(screen.getByLabelText('Julcsi at 10:00: Sticker: Thumbs up')).toBeTruthy();
        expect(screen.getByLabelText('Julcsi at 10:01: hi')).toBeTruthy();

        await fireEvent.changeText(screen.getByLabelText('Send a message'), 'half written');
        await fireEvent.press(screen.getByRole('button', { name: 'Send sticker: Angry' }));
        expect(onSend).toHaveBeenCalledWith('[sticker:angry]');
        // The text being written stays.
        expect(screen.getByDisplayValue('half written')).toBeTruthy();
    });
});
