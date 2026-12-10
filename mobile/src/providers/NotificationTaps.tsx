import { useEffect, useRef, useState } from 'react';
import { useRootNavigationState, useRouter } from 'expo-router';

import { onNotificationTap } from '@/lib/notifications';
import { useAppDispatch, useAppSelector } from '@/store';
import { openFriends, promptInvite } from '@/store/friendsSlice';

/**
 * Tapping a notification: a chat message opens that chat, an invitation the Play tab with the
 * invitation sheet (InvitedSheet), a friend request the Friends sheet.
 *
 * The tap is kept until the navigator is ready and the app start's session restore is done
 * (`sessionRestored`). The tap that opened a closed app comes long before that: the chat screen
 * would find no user yet and send the player to the Account tab, and the user's arrival would
 * clear the sheets' state (GameSync's `clearFriends`). Mounted after GameSync, so that clearing
 * runs before these effects when both happen in one render.
 *
 * Without a user (logged out, or the server out of reach on start) a tap just opens the app.
 * In a running game it opens the app too: the game always shows (InGameRedirect would replace any
 * other screen at once), and "your turn" / "game started" taps belong there anyway. On a cold start
 * the running game is only known after the socket's re-sync: the opened chat or Play tab then
 * gives way to the game, as any screen does.
 */
export function NotificationTaps() {
    const router = useRouter();
    const dispatch = useAppDispatch();
    const navigationReady = !!useRootNavigationState()?.key;
    const sessionRestored = useAppSelector(state => state.general.sessionRestored);
    const user = useAppSelector(state => state.user);
    const openChat = useAppSelector(state => state.dm.open);
    // The newest tap not acted on yet; `taps` re-runs the effect below when one comes.
    const pending = useRef<Record<string, unknown> | null>(null);
    const [taps, setTaps] = useState(0);

    // Subscribed at once (not waiting for the navigator), so the tap that opened the app is kept.
    useEffect(
        () =>
            onNotificationTap(data => {
                pending.current = data;
                setTaps(count => count + 1);
            }),
        [],
    );

    useEffect(() => {
        const data = pending.current;
        if (!data || !navigationReady || !sessionRestored) return;
        pending.current = null;
        if (!user || user.inGame !== undefined) return;
        const registered = !user.isGuest;
        if (typeof data.chatWith === 'string') {
            if (registered && openChat !== data.chatWith) router.push({ pathname: '/chat/[username]', params: { username: data.chatWith } });
        } else if (data.roomId !== undefined) {
            router.navigate('/play');
            if (typeof data.roomId === 'number') dispatch(promptInvite(data.roomId));
        } else if (typeof data.friendRequest === 'string' && registered) {
            router.navigate('/play');
            dispatch(openFriends());
        }
    }, [taps, navigationReady, sessionRestored, user, openChat, router, dispatch]);

    return null;
}

export default NotificationTaps;
