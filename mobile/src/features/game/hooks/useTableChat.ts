import { useCallback, useEffect, useRef, useState } from 'react';

import { useSocket } from '@/providers/SocketProvider';
import { useAppSelector } from '@/store';

/** Minimum time between two chat messages. */
export const CHAT_COOLDOWN_MS = 3000;

/**
 * The running game's table chat: `sendMessage(text)` sends a message to the room, at most one per
 * 3 s (`canSend`). Returns whether it was sent (false: empty, too soon, or not in a game).
 */
export function useTableChat() {
    const { socket } = useSocket();
    const username = useAppSelector(state => state.user?.username);
    const roomId = useAppSelector(state => state.user?.inGame);

    const [canSend, setCanSend] = useState(true);
    const cooldownTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(cooldownTimer.current), []);

    const sendMessage = useCallback(
        (text: string): boolean => {
            const message = text.trim();
            if (!message || !canSend || roomId === undefined) return false;
            socket.emit('send-message', { roomId, username, message });
            setCanSend(false);
            clearTimeout(cooldownTimer.current);
            cooldownTimer.current = setTimeout(() => setCanSend(true), CHAT_COOLDOWN_MS);
            return true;
        },
        [canSend, roomId, username, socket],
    );

    return { sendMessage, canSend };
}
