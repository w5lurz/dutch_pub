import { useEffect, useRef } from 'react';

import i18n from '@/i18n';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { inviteLinkHandled, promptInvite } from '@/store/friendsSlice';
import { setToast } from '@/store/generalSlice';

/** The server's answer when the socket has no user yet (socketAuth.js): the link is tried again after the reconnect. */
const NOT_IDENTIFIED = 'You need to log in or join as a guest first.';

/** A logged-in socket reconnects right after a login: wait that long before sending. */
const SETTLE_MS = 400;

/**
 * Sends an opened invitation link (`openInviteLink`, the /join route) to the server once there is a
 * user (an account or a guest) and a connection: the server puts them on the table's invitation list,
 * and the invitation sheet (InvitedSheet) asks to join. Without a user it asks to log in first.
 * A refused link (gone, started, full) is dropped; the server's reason shows as a toast.
 */
export function InviteLinks() {
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const link = useAppSelector(state => state.friends.inviteLink);
    const username = useAppSelector(state => state.user?.username);
    const asked = useRef(false);

    useEffect(() => {
        const onOpened = ({ roomId }: { roomId: number }) => {
            asked.current = false;
            dispatch(inviteLinkHandled());
            dispatch(promptInvite(roomId));
        };
        const onRejected = (reason: string) => {
            if (!asked.current) return;
            asked.current = false;
            if (reason !== NOT_IDENTIFIED) dispatch(inviteLinkHandled());
        };
        socket.on('invite-link-opened', onOpened);
        socket.on('action-rejected', onRejected);
        return () => {
            socket.off('invite-link-opened', onOpened);
            socket.off('action-rejected', onRejected);
        };
    }, [socket, dispatch]);

    // No user yet: said once per link.
    useEffect(() => {
        if (link && !username) {
            dispatch(setToast({ id: `invite-link-login-${link.roomId}`, type: 'info', message: i18n.t('play.inviteLinkLogin'), duration: 5000 }));
        }
    }, [link, username, dispatch]);

    useEffect(() => {
        if (!link || !username || !connected) return;
        const timer = setTimeout(() => {
            asked.current = true;
            socket.emit('open-invite-link', link);
        }, SETTLE_MS);
        return () => clearTimeout(timer);
    }, [link, username, connected, socket]);

    return null;
}

export default InviteLinks;
