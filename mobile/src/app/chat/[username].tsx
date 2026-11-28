import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { DIRECT_MESSAGE_MAX_LENGTH, type DirectMessage } from '@dutch-pub/shared';

import { ChatRulesSheet, ReportSheet } from '@/components/chat';
import { BottomSheet, Button, IconButton, KeyboardSpacer, Screen, ScreenHeader, TextField } from '@/components/ui';
import i18n from '@/i18n';
import { blockPlayer } from '@/lib/blockedPlayers';
import { chatRulesAccepted } from '@/lib/chatRules';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { setOpenChat } from '@/store/dmSlice';
import { clearUnread } from '@/store/friendsSlice';

/** "14:05" today, else "27 Nov 14:05" (in the app's language). */
function when(at: string): string {
    const date = new Date(at);
    const time = date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === new Date().toDateString()) return time;
    return `${date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' })} ${time}`;
}

function Bubble({ message, own }: { message: DirectMessage; own: boolean }) {
    const time = when(message.at);
    return (
        <View
            accessible
            accessibilityLabel={i18n.t('chat.messageLabel', { name: message.from, time, message: message.text })}
            className={`mb-2 max-w-[85%] rounded-2xl px-3 py-2 ${own ? 'self-end rounded-br-sm bg-blue-100' : 'self-start rounded-bl-sm bg-gray-200'}`}
        >
            <Text className="text-base text-gray-900">{message.text}</Text>
            <Text className={`mt-0.5 text-xs text-gray-500 ${own ? 'text-right' : ''}`}>{time}</Text>
        </View>
    );
}

/**
 * The chat with one friend (registered users): messages newest at the bottom, earlier ones on
 * request, input and Send above the keyboard. Opening it marks their messages read. The ⋯ menu
 * reports, removes or blocks them. The chat rules are accepted once before the first message.
 * Only friends can write to each other; the history stays readable (30 days).
 */
export default function ChatScreen() {
    const { t } = useTranslation();
    const { username: param } = useLocalSearchParams<{ username: string }>();
    const name = typeof param === 'string' ? param : '';
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const me = useAppSelector(state => state.user?.username);
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    const isFriend = useAppSelector(state => state.friends.friends.some(friend => friend.username === name));
    const thread = useAppSelector(state => state.dm.threads[name]);
    const [text, setText] = useState('');
    const [rulesOpen, setRulesOpen] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [confirm, setConfirm] = useState<'block' | 'remove' | null>(null);
    const [reporting, setReporting] = useState(false);

    // This chat is open: its messages count as read, now and as they come.
    useEffect(() => {
        dispatch(setOpenChat(name));
        dispatch(clearUnread(name));
        return () => {
            dispatch(setOpenChat(null));
        };
    }, [name, dispatch]);

    useEffect(() => {
        if (!connected || !registered || !name) return;
        socket.emit('dm-history', { with: name });
        socket.emit('dm-read', name);
    }, [socket, connected, registered, name]);

    const messages = useMemo(() => thread?.messages ?? [], [thread]);
    // Inverted list: newest first in the data, shown at the bottom.
    const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
    const canWrite = isFriend && connected;

    if (!registered) return <Redirect href="/account" />;

    const send = () => {
        const clean = text.trim();
        if (!clean || !canWrite) return;
        if (!chatRulesAccepted()) {
            setRulesOpen(true);
            return;
        }
        socket.emit('dm-send', { to: name, text: clean });
        setText('');
    };

    const loadEarlier = () => {
        const oldest = messages[0];
        if (oldest) socket.emit('dm-history', { with: name, before: oldest.id });
    };

    return (
        // A browser on a wide screen: phone-wide, centred (as the tabs).
        <Screen padded={false} edges={['bottom', 'left', 'right']} className="w-full max-w-[720px] self-center">
            <ScreenHeader
                title={name}
                right={<IconButton icon="ellipsis-horizontal" color="#ffffff" accessibilityLabel={t('chat.more')} onPress={() => setMenuOpen(true)} className="active:bg-gray-600" />}
            />
            <KeyboardSpacer>
                {thread?.loaded && messages.length === 0 ? (
                    // Not inside the inverted list: Android flips that one differently than the web.
                    <View className="flex-1 px-4 py-3">
                        <Text className="text-center text-xs text-gray-500">{t('chat.kept')}</Text>
                        <View className="flex-1 items-center justify-center">
                            <Text className="text-center text-base text-gray-500">{t('chat.empty', { name })}</Text>
                        </View>
                    </View>
                ) : (
                    <FlatList
                        inverted
                        data={newestFirst}
                        keyExtractor={message => String(message.id)}
                        renderItem={({ item }) => <Bubble message={item} own={item.from === me} />}
                        className="flex-1"
                        contentContainerClassName="grow px-4 py-3"
                        keyboardShouldPersistTaps="handled"
                        // The top of an inverted list: earlier messages, and how long they are kept.
                        ListFooterComponent={
                            <View className="items-center gap-2 pb-3">
                                {thread?.more ? <Button label={t('chat.earlier')} variant="outline" size="sm" onPress={loadEarlier} disabled={!connected} /> : null}
                                <Text className="text-xs text-gray-500">{t('chat.kept')}</Text>
                            </View>
                        }
                    />
                )}
                {isFriend ? (
                    <View className="flex-row items-end gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3">
                        <TextField
                            accessibilityLabel={t('chat.inputLabel', { name })}
                            placeholder={t('chat.placeholder')}
                            value={text}
                            onChangeText={setText}
                            maxLength={DIRECT_MESSAGE_MAX_LENGTH}
                            multiline
                            // The web's text area is two lines tall by default; it scrolls instead.
                            {...(Platform.OS === 'web' && { numberOfLines: 1 })}
                            disableFullscreenUI
                            className="max-h-32"
                            containerClassName="flex-1 w-auto"
                        />
                        <Button label={t('chat.send')} variant="blue" disabled={!canWrite || text.trim().length === 0} onPress={send} />
                    </View>
                ) : (
                    <View className="border-t border-gray-200 bg-gray-50 px-4 py-3">
                        <Text className="text-center text-sm text-gray-600">{t('chat.notFriends', { name })}</Text>
                    </View>
                )}
            </KeyboardSpacer>

            <ChatRulesSheet
                visible={rulesOpen}
                onClose={() => setRulesOpen(false)}
                onAccept={() => {
                    setRulesOpen(false);
                    const clean = text.trim();
                    if (clean && canWrite) {
                        socket.emit('dm-send', { to: name, text: clean });
                        setText('');
                    }
                }}
            />

            <BottomSheet visible={menuOpen} title={name} onClose={() => setMenuOpen(false)}>
                <Button
                    label={t('chat.report', { name })}
                    variant="outline"
                    onPress={() => {
                        setMenuOpen(false);
                        setReporting(true);
                    }}
                    className="w-full"
                />
                {isFriend ? (
                    <Button
                        label={t('chat.remove')}
                        variant="outline"
                        onPress={() => {
                            setMenuOpen(false);
                            setConfirm('remove');
                        }}
                        className="w-full"
                    />
                ) : null}
                <Button
                    label={t('chat.block', { name })}
                    variant="red"
                    onPress={() => {
                        setMenuOpen(false);
                        setConfirm('block');
                    }}
                    className="w-full"
                />
            </BottomSheet>

            <BottomSheet
                visible={confirm !== null}
                title={confirm === 'block' ? t('chat.block', { name }) : t('chat.remove')}
                onClose={() => setConfirm(null)}
            >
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
                        if (router.canGoBack()) router.back();
                        else router.replace('/play');
                    }}
                    className="w-full"
                />
                <Button label={t('common.cancel')} variant="gray" onPress={() => setConfirm(null)} className="w-full" />
            </BottomSheet>

            <ReportSheet
                username={reporting ? name : null}
                onReport={(username, reason, note) => socket.emit('report-player', { username, context: 'chat', reason, ...(note && { note }) })}
                disabled={!connected}
                onClose={() => setReporting(false)}
            />
        </Screen>
    );
}
