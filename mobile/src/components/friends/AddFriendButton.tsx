import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui';
import { useFriends } from '@/hooks/useFriends';
import { useAppDispatch, useAppSelector } from '@/store';
import { setToast } from '@/store/generalSlice';

/** Names that are no account to add: bots, and deleted accounts on the leaderboard. */
const notAPlayer = (username: string) => username.startsWith('🤖 ') || username === '[deleted]';

export type AddFriendButtonProps = {
    username: string;
    className?: string;
};

/**
 * "Add as friend" for a player met elsewhere (the leaderboard, a table's chat), by where you stand
 * with them: a request (asks them), their request (accepts it), sent already or friends (shown,
 * nothing to tap). Nothing for guests, yourself, bots and deleted accounts. A guest at a table
 * can't be added: the server says so (a toast).
 */
export function AddFriendButton({ username, className = 'w-full' }: AddFriendButtonProps) {
    const { t } = useTranslation();
    const dispatch = useAppDispatch();
    const me = useAppSelector(state => state.user);
    const { friends, incoming, outgoing, connected, addFriend, acceptFriend } = useFriends();
    if (!me || me.isGuest || me.username === username || notAPlayer(username)) return null;

    if (friends.some(friend => friend.username === username)) {
        return <Button label={t('friends.alreadyFriends')} variant="outline" disabled onPress={() => {}} className={className} />;
    }
    if (outgoing.some(request => request.username === username)) {
        return <Button label={t('friends.requestSent')} variant="outline" disabled onPress={() => {}} className={className} />;
    }
    if (incoming.some(request => request.username === username)) {
        return (
            <Button
                label={t('friends.accept')}
                variant="green"
                disabled={!connected}
                onPress={() => acceptFriend(username)}
                accessibilityLabel={t('friends.acceptLabel', { name: username })}
                className={className}
            />
        );
    }
    return (
        <Button
            label={t('friends.addAsFriend')}
            variant="green"
            disabled={!connected}
            onPress={() => {
                addFriend(username);
                dispatch(setToast({ id: `friend-request-${Date.now()}`, type: 'success', message: t('friends.toast.requestSent', { name: username }), duration: 3000 }));
            }}
            accessibilityLabel={t('friends.addAsFriendLabel', { name: username })}
            className={className}
        />
    );
}

export default AddFriendButton;
