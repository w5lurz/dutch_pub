import { useCallback, useRef } from 'react';

import i18n from '@/i18n';
import { shareLink } from '@/lib/shareLink';
import { showToast } from '@/lib/toast';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch } from '@/store';

type InviteLink = { roomId: number; url: string | null };

/**
 * The owner shares the table's invitation link (the server signs it: `invite-link`); whoever
 * opens it goes on the invitation list. Errors (no PUBLIC_URL, the game started) come as a toast.
 * Returns `shareInviteLink(roomId, roomName)`.
 */
export function useShareInviteLink() {
    const { socket } = useSocket();
    const dispatch = useAppDispatch();
    const pendingLink = useRef<((link: InviteLink) => void) | null>(null);

    return useCallback(
        (roomId: number, name: string) => {
            const onLink = ({ roomId: linkRoom, url }: InviteLink) => {
                if (linkRoom !== roomId) return;
                socket.off('invite-link', onLink);
                pendingLink.current = null;
                if (!url) return;
                void shareLink(i18n.t('friends.shareLinkMessage', { room: name, url }), url).then(result => {
                    if (result === 'copied') showToast(dispatch, 'success', i18n.t('friends.linkCopied'), { id: `invite-link-${roomId}` });
                });
            };
            // A second tap before the link arrived replaces the first one's listener, and only that
            // one: a bare `off('invite-link')` would also remove anyone else's.
            if (pendingLink.current) socket.off('invite-link', pendingLink.current);
            pendingLink.current = onLink;
            socket.on('invite-link', onLink);
            socket.emit('get-invite-link', roomId);
        },
        [socket, dispatch],
    );
}
