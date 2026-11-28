import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { DirectMessage } from '@dutch-pub/shared';

import { ChatModal } from '@/components/game/ChatModal';
import { acceptChatRules, chatRulesAccepted } from '@/lib/chatRules';
import dmReducer, { addMessage, addPage, clearChats, setOpenChat } from '@/store/dmSlice';

import { ReportSheet } from '../ReportSheet';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@/lib/deviceSettings', () => ({ getDeviceSetting: jest.fn(async () => null), setDeviceSetting: jest.fn(async () => {}) }));

const message = (id: number, from: string, to: string): DirectMessage => ({ id, from, to, text: `m${id}`, at: '2026-11-28T10:00:00.000Z' });

describe('chats between friends in the store', () => {
    it('a message goes to the chat with the other one, sent or received, without doubles', () => {
        let state = dmReducer(undefined, addMessage({ message: message(1, 'Julcsi', 'me'), me: 'me' }));
        state = dmReducer(state, addMessage({ message: message(2, 'me', 'Julcsi'), me: 'me' }));
        state = dmReducer(state, addMessage({ message: message(2, 'me', 'Julcsi'), me: 'me' }));
        expect(state.threads.Julcsi.messages.map(each => each.id)).toEqual([1, 2]);
    });

    it('pages: the latest, then earlier ones before them; only the oldest page tells if there is more', () => {
        let state = dmReducer(undefined, addPage({ with: 'Julcsi', messages: [message(5, 'Julcsi', 'me'), message(6, 'me', 'Julcsi')], more: true, before: null }));
        expect(state.threads.Julcsi).toMatchObject({ loaded: true, more: true });
        state = dmReducer(state, addPage({ with: 'Julcsi', messages: [message(3, 'Julcsi', 'me')], more: false, before: 5 }));
        expect(state.threads.Julcsi.messages.map(each => each.id)).toEqual([3, 5, 6]);
        expect(state.threads.Julcsi.more).toBe(false);
        // Opening the chat again (the latest page) doesn't bring "more" back.
        state = dmReducer(state, addPage({ with: 'Julcsi', messages: [message(5, 'Julcsi', 'me'), message(6, 'me', 'Julcsi')], more: true, before: null }));
        expect(state.threads.Julcsi.more).toBe(false);
    });

    it('remembers the open chat; a new user starts empty', () => {
        let state = dmReducer(undefined, setOpenChat('Julcsi'));
        expect(state.open).toBe('Julcsi');
        state = dmReducer(dmReducer(state, addMessage({ message: message(1, 'Julcsi', 'me'), me: 'me' })), clearChats());
        expect(state).toEqual({ threads: {}, open: null });
    });
});

describe('reporting', () => {
    it('needs a reason; sends it with the optional note', async () => {
        const onReport = jest.fn();
        const onClose = jest.fn();
        await render(<ReportSheet username="Julcsi" onReport={onReport} onClose={onClose} />);
        expect(screen.getByText('Send report')).toBeTruthy();
        await fireEvent.press(screen.getByText('Send report'));
        expect(onReport).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByRole('radio', { name: 'Spam or scam' }));
        await fireEvent.changeText(screen.getByLabelText('Anything to add? (optional)'), '  ads all the time  ');
        await fireEvent.press(screen.getByText('Send report'));
        expect(onReport).toHaveBeenCalledWith('Julcsi', 'spam', 'ads all the time');
        expect(onClose).toHaveBeenCalled();
    });

    it("at a table: from a player's message", async () => {
        const onReport = jest.fn();
        const messages = [{ id: 1, senderName: 'Julcsi', message: 'hi', time: '10:00' }];
        await render(<ChatModal visible onClose={jest.fn()} messages={messages} username="me" onSend={() => true} canSend onReport={onReport} />);
        await fireEvent.press(screen.getByLabelText('Julcsi at 10:00: hi'));
        await fireEvent.press(screen.getByText('Report Julcsi'));
        await fireEvent.press(screen.getByRole('radio', { name: 'Insults or harassment' }));
        await fireEvent.press(screen.getByText('Send report'));
        expect(onReport).toHaveBeenCalledWith('Julcsi', 'harassment', undefined);
    });
});

describe('chat rules', () => {
    it('the first message waits for "I agree", then goes; later ones go at once', async () => {
        expect(chatRulesAccepted()).toBe(false);
        const onSend = jest.fn(() => true);
        await render(<ChatModal visible onClose={jest.fn()} messages={[]} username="me" onSend={onSend} canSend />);
        await fireEvent.changeText(screen.getByLabelText('Send a message'), 'hello');
        await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
        expect(onSend).not.toHaveBeenCalled();
        expect(screen.getByText('Chat rules')).toBeTruthy();
        await fireEvent.press(screen.getByText('I agree'));
        expect(onSend).toHaveBeenCalledWith('hello');
        expect(chatRulesAccepted()).toBe(true);

        await fireEvent.changeText(screen.getByLabelText('Send a message'), 'again');
        await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
        expect(onSend).toHaveBeenLastCalledWith('again');
    });

    it('a guest reads the table chat but has no input (only accounts can be suspended)', async () => {
        const messages = [{ id: 1, senderName: 'Julcsi', message: 'hi', time: '10:00' }];
        await render(<ChatModal visible onClose={jest.fn()} messages={messages} username="guest" onSend={jest.fn()} canSend guest />);
        expect(screen.getByLabelText('Julcsi at 10:00: hi')).toBeTruthy();
        expect(screen.getByText('Log in to write in the chat.')).toBeTruthy();
        expect(screen.queryByLabelText('Send a message')).toBeNull();
    });

    it('stays accepted', () => {
        act(() => acceptChatRules());
        expect(chatRulesAccepted()).toBe(true);
    });
});
