import { useCallback, useRef } from 'react';
import type { Emote } from '@dutch-pub/shared';

import { useSocket } from '@/providers/SocketProvider';
import { useAppSelector } from '@/store';

/** The server takes one emotion per 2 seconds per player (more often is ignored there). */
export const EMOTE_COOLDOWN_MS = 2000;

/**
 * Emotions in the running game (a bubble above your name on every phone at the table):
 * `sendEmote(emote)`. Too soon again (within 2 s) does nothing.
 */
export function useSendEmote() {
    const { socket } = useSocket();
    const username = useAppSelector(state => state.user?.username);
    const roomId = useAppSelector(state => state.user?.inGame);

    const lastEmote = useRef(0);
    return useCallback(
        (emote: Emote) => {
            if (roomId === undefined || Date.now() - lastEmote.current < EMOTE_COOLDOWN_MS) return;
            lastEmote.current = Date.now();
            socket.emit('send-emote', { roomId, username, emote });
        },
        [roomId, username, socket],
    );
}
