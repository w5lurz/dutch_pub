import { useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { containsLink, DIRECT_MESSAGE_MAX_LENGTH, NO_LINKS, stickerOf, stickerText, type DirectMessage, type Emote } from '@dutch-pub/shared';

import { FriendMenu } from '@/features/friends';
import Toast from '@/components/shell/Toast';
import { Avatar, Button, IconButton, KeyboardSpacer, Screen, ScreenHeader, TextField, useBottomBarPadding } from '@/components/ui';
import i18n, { serverMessage } from '@/i18n';
import { DESKTOP_WIDTH } from '@/lib/theme';
import { useSocket } from '@/providers/SocketProvider';
import { useAppDispatch, useAppSelector } from '@/store';
import { setOpenChat } from '@/store/dmSlice';
import { chatClosed, clearUnread } from '@/store/friendsSlice';

import { ChatRulesSheet } from './ChatRulesSheet';
import { ChatSticker } from './ChatSticker';
import { EmojiRow } from './EmojiRow';
import { chatRulesAccepted } from './chatRules';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/play'));

/** "14:05" today, else "27 Nov 14:05" (in the app's language). */
function when(at: string): string {
    const date = new Date(at);
    const time = date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === new Date().toDateString()) return time;
    return `${date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' })} ${time}`;
}

/** The sender's avatar beside the bubble (as in the table's chat): on the left for the friend, on the right for you. */
const CHAT_AVATAR = 28;

function Bubble({ message, own, avatar }: { message: DirectMessage; own: boolean; avatar: string | null | undefined }) {
    const time = when(message.at);
    const sticker = stickerOf(message.text);
    const shown = sticker ? i18n.t('chat.sticker', { name: i18n.t(`game.emote.${sticker}`) }) : message.text;
    return (
        <View
            accessible
            accessibilityLabel={i18n.t('chat.messageLabel', { name: message.from, time, message: shown })}
            className={`mb-2 max-w-[85%] flex-row items-end gap-2 ${own ? 'flex-row-reverse self-end' : 'self-start'}`}
        >
            {sticker ? (
                // A sticker: the sender's avatar making the face, big, without a bubble.
                <View className={own ? 'items-end' : 'items-start'}>
                    <ChatSticker emote={sticker} username={message.from} avatar={avatar} />
                    <Text className="mt-0.5 text-xs text-gray-500">{time}</Text>
                </View>
            ) : (
                <>
                    <Avatar username={message.from} avatar={avatar} size={CHAT_AVATAR} />
                    <View className={`shrink rounded-2xl px-3 py-2 ${own ? 'rounded-br-sm bg-blue-100' : 'rounded-bl-sm bg-gray-200'}`}>
                        <Text className="text-base text-gray-900">{message.text}</Text>
                        <Text className={`mt-0.5 text-xs text-gray-500 ${own ? 'text-right' : ''}`}>{time}</Text>
                    </View>
                </>
            )}
        </View>
    );
}

/**
 * The chat with one friend (registered users): messages newest at the bottom, earlier ones on
 * request, input and Send above the keyboard. Opening it marks their messages read. The ⋯ menu
 * (FriendMenu) mutes, reports, removes or blocks them. The chat rules are accepted once before the
 * first message; a message with a link can't be sent (the server refuses it too).
 * Only friends can write to each other; the history stays readable (30 days).
 *
 * It is shown in its own full-screen Modal window, as the table's chat: in the app's main window
 * (system navigation bar hidden) Android reported the keyboard lower than it is, so it covered
 * half of the input; in a Modal window the measurements hold (KeyboardSpacer, as the sheets).
 */
export default function ChatScreen() {
    const { t } = useTranslation();
    const { username: param } = useLocalSearchParams<{ username: string }>();
    const name = typeof param === 'string' ? param : '';
    const { socket, connected } = useSocket();
    const dispatch = useAppDispatch();
    const me = useAppSelector(state => state.user?.username);
    const myAvatar = useAppSelector(state => state.user?.avatar);
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    const friend = useAppSelector(state => state.friends.friends.find(each => each.username === name));
    const isFriend = !!friend;
    const thread = useAppSelector(state => state.dm.threads[name]);
    const [text, setText] = useState('');
    const [rulesOpen, setRulesOpen] = useState(false);
    // A sticker tapped before the chat rules were accepted: sent once they are.
    const [pendingSticker, setPendingSticker] = useState<Emote | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const barPadding = useBottomBarPadding();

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
    // Inverted list: newest first in the data, shown at the bottom.
    const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
    const canWrite = isFriend && connected;
    // Links can't be sent: said at once, under the input.
    const hasLink = containsLink(text);

    if (!registered) return <Redirect href="/account" />;

    const send = () => {
        const clean = text.trim();
        if (!clean || !canWrite || hasLink) return;
        if (!chatRulesAccepted()) {
            setRulesOpen(true);
            return;
        }
        socket.emit('dm-send', { to: name, text: clean });
        setText('');
    };

    // A sticker goes at once, as a message of its own.
    const sendSticker = (emote: Emote) => {
        if (!canWrite) return;
        if (!chatRulesAccepted()) {
            setPendingSticker(emote);
            setRulesOpen(true);
            return;
        }
        socket.emit('dm-send', { to: name, text: stickerText(emote) });
    };

    const loadEarlier = () => {
        const oldest = messages[0];
        if (oldest) socket.emit('dm-history', { with: name, before: oldest.id });
    };

    return (
        <Modal visible animationType="fade" onRequestClose={goBack} statusBarTranslucent navigationBarTranslucent>
            {/* A browser on a wide screen: phone-wide, centred (as the tabs). */}
            {/* No bottom edge: the input bar pads it, only while the keyboard is down (useBottomBarPadding). */}
            <Screen padded={false} edges={['left', 'right']} className="w-full self-center" style={{ maxWidth: DESKTOP_WIDTH }}>
                <ScreenHeader
                    onBack={goBack}
                    title={name}
                    right={<IconButton icon="ellipsis-horizontal" color="#ffffff" accessibilityLabel={t('chat.more')} onPress={() => setMenuOpen(true)} className="active:opacity-60" />}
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
                            renderItem={({ item }) => <Bubble message={item} own={item.from === me} avatar={item.from === me ? myAvatar : friend?.avatar} />}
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
                        <View className="gap-1 border-t border-gray-200 bg-gray-50 px-4 pt-3" style={barPadding}>
                            {hasLink ? (
                                <Text accessibilityLiveRegion="polite" className="text-sm text-red-600">
                                    {serverMessage(NO_LINKS)}
                                </Text>
                            ) : null}
                            <EmojiRow onPick={emoji => setText(current => (current.length + emoji.length <= DIRECT_MESSAGE_MAX_LENGTH ? current + emoji : current))} disabled={!canWrite} stickers={me ? { username: me, avatar: myAvatar, onSticker: sendSticker } : undefined} />
                            <View className="flex-row items-end gap-2">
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
                                <Button label={t('chat.send')} variant="blue" disabled={!canWrite || hasLink || text.trim().length === 0} onPress={send} />
                            </View>
                        </View>
                    ) : (
                        <View className="border-t border-gray-200 bg-gray-50 px-4 pt-3" style={barPadding}>
                            <Text className="text-center text-sm text-gray-600">{t('chat.notFriends', { name })}</Text>
                        </View>
                    )}
                </KeyboardSpacer>

                <ChatRulesSheet
                    visible={rulesOpen}
                    onClose={() => {
                        setRulesOpen(false);
                        setPendingSticker(null);
                    }}
                    onAccept={() => {
                        setRulesOpen(false);
                        if (pendingSticker) {
                            if (canWrite) socket.emit('dm-send', { to: name, text: stickerText(pendingSticker) });
                            setPendingSticker(null);
                            return;
                        }
                        const clean = text.trim();
                        if (clean && canWrite) {
                            socket.emit('dm-send', { to: name, text: clean });
                            setText('');
                        }
                    }}
                />

                <FriendMenu
                    username={menuOpen ? name : null}
                    onClose={() => setMenuOpen(false)}
                    isFriend={isFriend}
                    muted={!!friend?.muted}
                    onGone={goBack}
                />
                {/* The app's toasts are under this window: shown here too (e.g. "thank you" for a report). */}
                <Toast />
            </Screen>
        </Modal>
    );
}
