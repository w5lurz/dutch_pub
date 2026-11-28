import { useState } from 'react';
import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ReportSheet } from '@/components/chat';
import { BottomSheet, Button } from '@/components/ui';
import { blockPlayer } from '@/lib/blockedPlayers';
import { useSocket } from '@/providers/SocketProvider';

export type FriendMenuProps = {
    /** Whose menu (null: closed). */
    username: string | null;
    onClose: () => void;
    /** Still friends: Mute and Remove are offered (Report and Block always). */
    isFriend: boolean;
    /** Their notifications are off (Unmute instead of Mute). */
    muted: boolean;
    /** After removing or blocking them (e.g. the chat screen goes back). */
    onGone?: () => void;
};

/**
 * What can be done about a friend, from the chat's ⋯ and the Friends sheet's ⋯: mute their
 * notifications (or unmute), report them (the latest messages of your chat go with it), remove
 * them from your friends, block them. Removing and blocking ask first.
 */
export function FriendMenu({ username, onClose, isFriend, muted, onGone }: FriendMenuProps) {
    const { t } = useTranslation();
    const { socket, connected } = useSocket();
    // The name stays while a confirmation or the report sheet is open (the menu itself is closed then).
    const [target, setTarget] = useState<string | null>(null);
    const [confirm, setConfirm] = useState<'block' | 'remove' | null>(null);
    const [reporting, setReporting] = useState(false);
    const name = username ?? target ?? '';

    const then = (next: () => void) => {
        setTarget(username);
        onClose();
        next();
    };

    return (
        <>
            <BottomSheet visible={username !== null} title={name} onClose={onClose}>
                {isFriend ? (
                    <Button
                        label={muted ? t('friends.unmute') : t('friends.mute')}
                        variant="outline"
                        disabled={!connected}
                        onPress={() => {
                            if (username) socket.emit(muted ? 'unmute-friend' : 'mute-friend', username);
                            onClose();
                        }}
                        className="w-full"
                    />
                ) : null}
                <Button label={t('chat.report', { name })} variant="outline" onPress={() => then(() => setReporting(true))} className="w-full" />
                {isFriend ? <Button label={t('chat.remove')} variant="outline" onPress={() => then(() => setConfirm('remove'))} className="w-full" /> : null}
                <Button label={t('chat.block', { name })} variant="red" onPress={() => then(() => setConfirm('block'))} className="w-full" />
            </BottomSheet>

            <BottomSheet visible={confirm !== null} title={confirm === 'block' ? t('chat.block', { name }) : t('chat.remove')} onClose={() => setConfirm(null)}>
                <Text className="text-base text-gray-700">{confirm === 'block' ? t('chat.blockText', { name }) : t('chat.removeText', { name })}</Text>
                <Button
                    label={confirm === 'block' ? t('chat.blockYes') : t('chat.removeYes')}
                    variant="red"
                    disabled={!connected}
                    onPress={() => {
                        if (confirm === 'block') {
                            socket.emit('block-player', name);
                            // Their messages and emotions at a table are hidden on this phone too.
                            blockPlayer(name);
                        } else {
                            socket.emit('remove-friend', name);
                        }
                        setConfirm(null);
                        onGone?.();
                    }}
                    className="w-full"
                />
                <Button label={t('common.cancel')} variant="gray" onPress={() => setConfirm(null)} className="w-full" />
            </BottomSheet>

            <ReportSheet
                username={reporting ? name : null}
                onReport={(reported, reason, note) => socket.emit('report-player', { username: reported, context: 'chat', reason, ...(note && { note }) })}
                disabled={!connected}
                onClose={() => setReporting(false)}
            />
        </>
    );
}

export default FriendMenu;
