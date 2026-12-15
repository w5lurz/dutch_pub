import { useState, type ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { containsLink, stickerText, type ChatMessage, type Emote, type ReportReason } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { CloseIcon } from '@/components/icons';
import { Avatar, BottomSheet, Button, ReportSheet, Screen } from '@/components/ui';
import { blockPlayer, unblockPlayer, useBlockedPlayers } from '@/lib/blockedPlayers';
import { useTheme } from '@/lib/theme';

import { ChatRulesSheet } from './ChatRulesSheet';
import { ChatShell } from './ChatShell';
import { chatRulesAccepted } from './chatRules';
import { CHAT_AVATAR, MessageBubble } from './MessageBubble';

type TableChatProps = {
    visible: boolean;
    onClose: () => void;
    messages: ChatMessage[];
    /** Your username, to mark your own messages. */
    username?: string;
    /** Returns whether the message was sent (the input is cleared then). */
    onSend: (message: string) => boolean;
    /** False during the 3 s cooldown after sending. */
    canSend: boolean;
    /** Chosen avatars by username (null / missing: generated from the name), shown by each message. */
    avatars?: Readonly<Record<string, string | null | undefined>>;
    /** Reports a player (from their message); without it there is no Report. */
    onReport?: (username: string, reason: ReportReason, note?: string) => void;
    /** A guest reads the chat but doesn't write in it (only accounts can be suspended for abuse). */
    guest?: boolean;
    /** More for a player whose message was tapped, above Block (e.g. "Add as friend": the game screen's). */
    playerActions?: (username: string) => ReactNode;
};

/** iOS presents a Modal in portrait only unless told otherwise; the game screen is landscape. */
const MODAL_ORIENTATIONS = ['portrait', 'landscape', 'landscape-left', 'landscape-right'] as const;

/**
 * Full-screen chat of the game's room: messages (newest at the bottom), input and Send.
 * Kept compact for landscape, where the keyboard takes most of the height: a slim header,
 * no visible input label, the list shrinking above the input (KeyboardSpacer), and
 * no Android full-screen keyboard ("extract") mode, so the messages stay visible.
 *
 * Tapping someone else's message offers to block them: their messages and emotions are hidden
 * on this phone (`blockedPlayers`; the game table leaves their messages out of `messages`). The
 * header then lists the blocked players, to unblock them. It also offers to report them
 * (ReportSheet). The chat rules are accepted once before the first message (ChatRulesSheet).
 */
export function TableChat({ visible, onClose, messages, username, onSend, canSend, avatars, onReport, guest = false, playerActions }: TableChatProps) {
    const colors = useTheme();
    const [text, setText] = useState('');
    const blocked = useBlockedPlayers();
    const [blocking, setBlocking] = useState<string | null>(null);
    const [blockedList, setBlockedList] = useState(false);
    const [reporting, setReporting] = useState<string | null>(null);
    const [rulesOpen, setRulesOpen] = useState(false);
    // Links can't be sent (the server refuses them too): ChatShell says so at once, under the input.
    const hasLink = containsLink(text);
    const sendDisabled = !canSend || hasLink || text.trim().length === 0;

    const send = () => {
        if (!chatRulesAccepted()) {
            setRulesOpen(true);
            return;
        }
        if (onSend(text)) setText('');
    };
    // A sticker tapped before the chat rules were accepted: sent once they are.
    const [pendingSticker, setPendingSticker] = useState<Emote | null>(null);
    // A sticker goes at once, as a message of its own (the text being written stays).
    const sendSticker = (emote: Emote) => {
        if (!canSend) return;
        if (!chatRulesAccepted()) {
            setPendingSticker(emote);
            setRulesOpen(true);
            return;
        }
        onSend(stickerText(emote));
    };

    return (
        <Modal
            visible={visible}
            animationType="slide"
            onRequestClose={onClose}
            statusBarTranslucent
            navigationBarTranslucent
            supportedOrientations={[...MODAL_ORIENTATIONS]}
        >
            {/* No bottom edge: the input bar pads it, only while the keyboard is down (useBottomBarPadding). */}
            <Screen edges={['top', 'left', 'right']} padded={false}>
                {/* Keeps the input and Send right above the keyboard (measured, see KeyboardSpacer). */}
                <ChatShell
                    header={
                        <View className="flex-row items-center justify-between border-b border-gray-200 px-4 py-1">
                            <Text accessibilityRole="header" className="text-lg font-bold text-gray-900">
                                {i18n.t('game.chat.title')}
                            </Text>
                            {blocked.length > 0 ? (
                                <Pressable
                                    accessibilityRole="button"
                                    onPress={() => setBlockedList(true)}
                                    hitSlop={8}
                                    className="ml-auto mr-3 rounded-md px-2 py-1 active:bg-gray-200"
                                >
                                    <Text className="text-sm font-semibold text-gray-600">{i18n.t('game.chat.blockedCount', { count: blocked.length })}</Text>
                                </Pressable>
                            ) : null}
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={i18n.t('game.chat.hide')}
                                onPress={onClose}
                                hitSlop={8}
                                className="rounded-md p-1 active:bg-gray-200"
                            >
                                <CloseIcon size={24} color={colors.placeholder} />
                            </Pressable>
                        </View>
                    }
                    messages={messages}
                    renderMessage={item => (
                        <MessageBubble
                            variant="table"
                            sender={item.senderName}
                            text={item.message}
                            time={item.time}
                            own={item.senderName === username}
                            avatar={avatars?.[item.senderName]}
                            // Someone else's message: tapping it offers to block them.
                            onPress={item.senderName === username ? undefined : () => setBlocking(item.senderName)}
                            accessibilityHint={item.senderName === username ? undefined : i18n.t('game.chat.blockHint', { name: item.senderName })}
                        />
                    )}
                    empty={
                        messages.length === 0 ? (
                            <View className="flex-1 items-center justify-center">
                                <Text className="text-gray-500">{i18n.t('game.chat.empty')}</Text>
                            </View>
                        ) : null
                    }
                    listContentClassName="px-4 py-2"
                    note={guest ? i18n.t('game.chat.guestNote') : null}
                    input={{
                        text,
                        setText,
                        maxLength: 256,
                        inputLabel: i18n.t('game.chat.sendAMessage'),
                        placeholder: i18n.t('game.chat.placeholder'),
                        onSubmit: () => !sendDisabled && send(),
                        sendLabel: i18n.t('game.chat.send'),
                        sendAccessibilityLabel: canSend ? i18n.t('game.chat.send') : i18n.t('game.chat.sendWait'),
                        sendDisabled,
                        onSend: send,
                        stickers: username ? { username, avatar: avatars?.[username], onSticker: sendSticker } : undefined,
                    }}
                />
            </Screen>

            <BottomSheet visible={blocking !== null} title={i18n.t('game.chat.blockTitle', { name: blocking ?? '' })} onClose={() => setBlocking(null)}>
                {blocking && playerActions ? playerActions(blocking) : null}
                <Text className="text-base text-gray-700">{i18n.t('game.chat.blockText', { name: blocking ?? '' })}</Text>
                <Button
                    label={i18n.t('game.chat.block')}
                    variant="red"
                    onPress={() => {
                        if (blocking) blockPlayer(blocking);
                        setBlocking(null);
                    }}
                    className="w-full"
                />
                {onReport ? (
                    <Button
                        label={i18n.t('chat.report', { name: blocking ?? '' })}
                        variant="outline"
                        onPress={() => {
                            setReporting(blocking);
                            setBlocking(null);
                        }}
                        className="w-full"
                    />
                ) : null}
                <Button label={i18n.t('common.cancel')} variant="gray" onPress={() => setBlocking(null)} className="w-full" />
            </BottomSheet>

            {onReport ? <ReportSheet username={reporting} onReport={onReport} onClose={() => setReporting(null)} /> : null}
            <ChatRulesSheet
                visible={rulesOpen}
                onClose={() => {
                    setRulesOpen(false);
                    setPendingSticker(null);
                }}
                onAccept={() => {
                    setRulesOpen(false);
                    if (pendingSticker) {
                        onSend(stickerText(pendingSticker));
                        setPendingSticker(null);
                    } else if (onSend(text)) setText('');
                }}
            />

            <BottomSheet visible={blockedList} title={i18n.t('game.chat.blockedTitle')} onClose={() => setBlockedList(false)}>
                {blocked.length === 0 ? <Text className="text-base text-gray-700">{i18n.t('game.chat.blockedNone')}</Text> : null}
                {blocked.map((name) => (
                    <View key={name} className="flex-row items-center justify-between gap-3">
                        <View className="flex-1 flex-row items-center gap-2">
                            <Avatar username={name} avatar={avatars?.[name]} size={CHAT_AVATAR} />
                            <Text numberOfLines={1} className="shrink text-base font-semibold text-gray-900">
                                {name}
                            </Text>
                        </View>
                        <Button
                            label={i18n.t('game.chat.unblock')}
                            variant="gray"
                            onPress={() => unblockPlayer(name)}
                            accessibilityLabel={i18n.t('game.chat.unblockLabel', { name })}
                        />
                    </View>
                ))}
            </BottomSheet>
        </Modal>
    );
}

export default TableChat;
