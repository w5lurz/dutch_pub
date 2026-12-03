import { useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { useAppDispatch } from '@/store';
import { openInviteLink } from '@/store/friendsSlice';

/**
 * An invitation link (`dutchpub://join/<roomId>?c=<code>` from the server's /join page, or the web
 * version's `/join/...`): remembered, then on to the Play tab. InviteLinks sends it to the server once
 * the user is logged in or a guest, and the invitation sheet asks to join.
 */
export default function JoinLink() {
    const { roomId, c } = useLocalSearchParams<{ roomId: string; c?: string }>();
    const dispatch = useAppDispatch();
    const router = useRouter();

    useEffect(() => {
        const id = Number(roomId);
        if (Number.isInteger(id) && id >= 0 && typeof c === 'string' && c.length > 0) dispatch(openInviteLink({ roomId: id, code: c }));
        router.replace('/play');
    }, [roomId, c, dispatch, router]);

    return null;
}
