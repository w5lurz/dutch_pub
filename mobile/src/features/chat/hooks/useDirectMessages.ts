import { useEffect, useMemo } from 'react';

import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { setOpenChat } from '@/store/dmSlice';
import { chatClosed, clearUnread } from '@/store/friendsSlice';

/**
 * The chat with one friend (`name`), while its screen is open: the latest messages are fetched
 * (registered users, once connected) and everything they send counts as read. The messages come
 * back through GameSync into the store (`thread`, oldest first); `sendMessage` and `loadEarlier`
 * only ask the server.
 */
export function useDirectMessages(name: string) {
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    const thread = useAppSelector(state => state.dm.threads[name]);

    // This chat is open: its messages count as read, now and as they come.
    useEffect(() => {
        dispatch(setOpenChat(name));
        dispatch(clearUnread(name));
        return () => {
            dispatch(setOpenChat(null));
            // Opened from the friends sheet: the sheet again.
            dispatch(chatClosed());
        };
    }, [name, dispatch]);

    useEffect(() => {
        if (!connected || !registered || !name) return;
        socket.emit('dm-history', { with: name });
        socket.emit('dm-read', name);
    }, [socket, connected, registered, name]);

    const messages = useMemo(() => thread?.messages ?? [], [thread]);

    const sendMessage = (text: string) => {
        socket.emit('dm-send', { to: name, text });
    };

    const loadEarlier = () => {
        const oldest = messages[0];
        if (oldest) socket.emit('dm-history', { with: name, before: oldest.id });
    };

    return { thread, messages, connected, sendMessage, loadEarlier };
}
