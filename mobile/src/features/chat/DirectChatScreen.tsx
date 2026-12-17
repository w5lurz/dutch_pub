import { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { containsLink, DIRECT_MESSAGE_MAX_LENGTH, stickerText, type Emote } from '@dutch-pub/shared';

import { FriendMenu } from '@/features/friends';
import { Toast } from '@/components/shell/Toast';
import { Button, IconButton, Screen, ScreenHeader } from '@/components/ui';
import { i18n } from '@/i18n';
import { DESKTOP_WIDTH } from '@/lib/theme';
import { useAppSelector } from '@/store';

import { ChatRulesSheet } from './ChatRulesSheet';
import { ChatShell } from './ChatShell';
import { chatRulesAccepted } from './chatRules';
import { MessageBubble } from './MessageBubble';
import { useDirectMessages } from './hooks/useDirectMessages';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/play'));

/** "14:05" today, else "27 Nov 14:05" (in the app's language). */
function when(at: string): string {
    const date = new Date(at);
    const time = date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' });
    if (date.toDateString() === new Date().toDateString()) return time;
    return `${date.toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' })} ${time}`;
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
export function DirectChatScreen() {
    const { t } = useTranslation();
    const { username: param } = useLocalSearchParams<{ username: string }>();
    const name = typeof param === 'string' ? param : '';
    const { thread, messages, connected, sendMessage, loadEarlier } = useDirectMessages(name);
    const me = useAppSelector(state => state.user?.username);
    const myAvatar = useAppSelector(state => state.user?.avatar);
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    const friend = useAppSelector(state => state.friends.friends.find(each => each.username === name));
    const isFriend = !!friend;
    const [text, setText] = useState('');
    const [rulesOpen, setRulesOpen] = useState(false);
    // A sticker tapped before the chat rules were accepted: sent once they are.
    const [pendingSticker, setPendingSticker] = useState<Emote | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);

    const canWrite = isFriend && connected;
    // Links can't be sent (ChatShell says so at once, under the input).
    const hasLink = containsLink(text);

    if (!registered) return <Redirect href="/account" />;

    const send = () => {
        const clean = text.trim();
        if (!clean || !canWrite || hasLink) return;
        if (!chatRulesAccepted()) {
            setRulesOpen(true);
            return;
        }
        sendMessage(clean);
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
        sendMessage(stickerText(emote));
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
                <ChatShell
                    messages={messages}
                    renderMessage={item => (
                        <MessageBubble
                            variant="direct"
                            sender={item.from}
                            text={item.text}
                            time={when(item.at)}
                            own={item.from === me}
                            avatar={item.from === me ? myAvatar : friend?.avatar}
                        />
                    )}
                    empty={
                        thread?.loaded && messages.length === 0 ? (
                            // Not inside the inverted list: Android flips that one differently than the web.
                            <View className="flex-1 px-4 py-3">
                                <Text className="text-center text-xs text-gray-500">{t('chat.kept')}</Text>
                                <View className="flex-1 items-center justify-center">
                                    <Text className="text-center text-base text-gray-500">{t('chat.empty', { name })}</Text>
                                </View>
                            </View>
                        ) : null
                    }
                    listContentClassName="grow px-4 py-3"
                    // The top of an inverted list: earlier messages, and how long they are kept.
                    listFooter={
                        <View className="items-center gap-2 pb-3">
                            {thread?.more ? <Button label={t('chat.earlier')} variant="outline" size="sm" onPress={loadEarlier} disabled={!connected} /> : null}
                            <Text className="text-xs text-gray-500">{t('chat.kept')}</Text>
                        </View>
                    }
                    note={isFriend ? null : t('chat.notFriends', { name })}
                    input={{
                        text,
                        setText,
                        maxLength: DIRECT_MESSAGE_MAX_LENGTH,
                        inputLabel: t('chat.inputLabel', { name }),
                        placeholder: t('chat.placeholder'),
                        multiline: true,
                        sendLabel: t('chat.send'),
                        sendDisabled: !canWrite || hasLink || text.trim().length === 0,
                        onSend: send,
                        emojiDisabled: !canWrite,
                        stickers: me ? { username: me, avatar: myAvatar, onSticker: sendSticker } : undefined,
                    }}
                />

                <ChatRulesSheet
                    visible={rulesOpen}
                    onClose={() => {
                        setRulesOpen(false);
                        setPendingSticker(null);
                    }}
                    onAccept={() => {
                        setRulesOpen(false);
                        if (pendingSticker) {
                            if (canWrite) sendMessage(stickerText(pendingSticker));
                            setPendingSticker(null);
                            return;
                        }
                        const clean = text.trim();
                        if (clean && canWrite) {
                            sendMessage(clean);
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
