import { useMemo, useState } from 'react';
import type { ChatMessage } from '@dutch-pub/shared';

import { useBlockedPlayers } from '@/lib/blockedPlayers';

/**
 * The table's chat: whether it is open, and how many messages arrived while it was closed (the
 * chat button's badge). Messages from players blocked on this phone are left out (also from the
 * unread count); `messages` is the list to show.
 */
export function useChatUnread(allMessages: ChatMessage[]) {
    const [chatOpen, setChatOpen] = useState(false);
    const blocked = useBlockedPlayers();
    const messages = useMemo(() => allMessages.filter(message => !blocked.includes(message.senderName)), [allMessages, blocked]);
    const [seenCount, setSeenCount] = useState(messages.length);
    if (messages.length < seenCount) {
        // History was replaced by a shorter one (new room / re-sync): adjust during render.
        setSeenCount(messages.length);
    }
    const unread = chatOpen ? 0 : messages.length - seenCount;
    const toggleChat = (open: boolean) => {
        setSeenCount(messages.length);
        setChatOpen(open);
    };
    return { messages, chatOpen, unread, toggleChat };
}

export type ChatUnread = ReturnType<typeof useChatUnread>;
