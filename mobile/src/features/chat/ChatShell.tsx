import { useMemo, type Dispatch, type ReactElement, type ReactNode, type SetStateAction } from 'react';
import { FlatList, Platform, Text, View } from 'react-native';
import { containsLink, NO_LINKS } from '@dutch-pub/shared';

import { serverMessage } from '@/i18n';
import { Button, KeyboardSpacer, TextField, useBottomBarPadding } from '@/components/ui';

import { EmojiRow, type EmojiRowProps } from './EmojiRow';

type ChatInputProps = {
    text: string;
    setText: Dispatch<SetStateAction<string>>;
    maxLength: number;
    inputLabel: string;
    placeholder: string;
    /**
     * A message of several lines, Send beside its bottom line (a friend's chat). Otherwise one line,
     * sent with the keyboard's Send key as well (`onSubmit`: the table's chat, kept low for landscape).
     */
    multiline?: boolean;
    onSubmit?: () => void;
    sendLabel: string;
    sendAccessibilityLabel?: string;
    sendDisabled: boolean;
    onSend: () => void;
    /** The emojis and stickers can't be tapped. */
    emojiDisabled?: boolean;
    stickers?: EmojiRowProps['stickers'];
};

type ChatShellProps<Message extends { id: number }> = {
    /** Above the messages, inside the keyboard spacer (the table chat's header). */
    header?: ReactNode;
    /** Oldest first. */
    messages: Message[];
    renderMessage: (message: Message) => ReactElement;
    /** Shown instead of the list when given (no messages yet). */
    empty?: ReactNode;
    listContentClassName: string;
    /** The top of the (inverted) list. */
    listFooter?: ReactElement;
    /** Shown instead of the input when you can't write here (a guest at a table; no longer friends). */
    note?: string | null;
    input: ChatInputProps;
};

/**
 * The frame both chats share, kept above the keyboard (KeyboardSpacer): the messages (newest at
 * the bottom), then the input bar: a message with a link said at once (the server refuses links
 * too), stickers and emojis, input and Send. Or a note instead of the bar when you can't write.
 */
export function ChatShell<Message extends { id: number }>({ header, messages, renderMessage, empty, listContentClassName, listFooter, note, input }: ChatShellProps<Message>) {
    const barPadding = useBottomBarPadding();
    // Inverted list: newest first in the data, shown at the bottom and kept in view.
    const newestFirst = useMemo(() => [...messages].reverse(), [messages]);
    const { text, setText, maxLength, multiline = false } = input;
    const hasLink = containsLink(text);

    return (
        <KeyboardSpacer>
            {header}
            {empty ?? (
                <FlatList
                    inverted
                    data={newestFirst}
                    keyExtractor={message => String(message.id)}
                    renderItem={({ item }) => renderMessage(item)}
                    className="flex-1"
                    contentContainerClassName={listContentClassName}
                    keyboardShouldPersistTaps="handled"
                    {...(listFooter && { ListFooterComponent: listFooter })}
                />
            )}
            {note != null ? (
                <View className="border-t border-gray-200 bg-gray-50 px-4 pt-3" style={barPadding}>
                    <Text className="text-center text-sm text-gray-600">{note}</Text>
                </View>
            ) : (
                <View className="gap-1 border-t border-gray-200 bg-gray-50 px-4 pt-3" style={barPadding}>
                    {hasLink ? (
                        <Text accessibilityLiveRegion="polite" className="text-sm text-red-600">
                            {serverMessage(NO_LINKS)}
                        </Text>
                    ) : null}
                    <EmojiRow
                        onPick={emoji => setText(current => (current.length + emoji.length <= maxLength ? current + emoji : current))}
                        disabled={input.emojiDisabled}
                        stickers={input.stickers}
                    />
                    <View className={`flex-row ${multiline ? 'items-end' : 'items-center'} gap-2`}>
                        <TextField
                            accessibilityLabel={input.inputLabel}
                            placeholder={input.placeholder}
                            disableFullscreenUI
                            value={text}
                            onChangeText={setText}
                            maxLength={maxLength}
                            {...(multiline
                                ? {
                                      multiline: true,
                                      // The web's text area is two lines tall by default; it scrolls instead.
                                      ...(Platform.OS === 'web' && { numberOfLines: 1 }),
                                      className: 'max-h-32',
                                  }
                                : { onSubmitEditing: input.onSubmit, returnKeyType: 'send' as const, submitBehavior: 'submit' as const })}
                            containerClassName="flex-1 w-auto"
                        />
                        <Button
                            label={input.sendLabel}
                            variant="blue"
                            disabled={input.sendDisabled}
                            onPress={input.onSend}
                            accessibilityLabel={input.sendAccessibilityLabel}
                        />
                    </View>
                </View>
            )}
        </KeyboardSpacer>
    );
}
