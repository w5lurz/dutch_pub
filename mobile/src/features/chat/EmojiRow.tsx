import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { EMOTES, type Emote } from '@dutch-pub/shared';

import { Avatar } from '@/components/ui';

/** The quick emojis: the pub's (beer, cards, laughs, luck), the keyboard has the rest. */
export const QUICK_EMOJIS = ['🍻', '🍺', '🃏', '😂', '😅', '👍', '🔥', '😎', '🙈', '🤞', '😡', '🎉'] as const;

/** The size of a sticker button in the row. */
const STICKER_BUTTON = 32;

export type EmojiRowProps = {
    /** An emoji tapped: the chat adds it to the message. */
    onPick: (emoji: string) => void;
    disabled?: boolean;
    /**
     * Stickers first in the row: the table's emotions on your own avatar (`username`, `avatar`).
     * Tapping one sends it at once (`onSticker`). Missing: emojis only.
     */
    stickers?: { username: string; avatar?: string | null; onSticker: (emote: Emote) => void };
};

/**
 * A row of stickers and quick emojis above a chat's input (scrolls sideways on narrow screens).
 * A sticker is sent at once; an emoji is added to the message being written. The keyboard stays
 * open (the chats keep taps).
 */
export function EmojiRow({ onPick, disabled = false, stickers }: EmojiRowProps) {
    const { t } = useTranslation();
    return (
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerClassName="items-center gap-1">
            {stickers
                ? EMOTES.map(emote => (
                      <Pressable
                          key={emote}
                          accessibilityRole="button"
                          accessibilityLabel={t('chat.sendSticker', { name: t(`game.emote.${emote}`) })}
                          disabled={disabled}
                          onPress={() => stickers.onSticker(emote)}
                          hitSlop={4}
                          testID={`send-sticker-${emote}`}
                          className={`h-9 w-9 items-center justify-center rounded-full active:bg-gray-200 ${disabled ? 'opacity-40' : ''}`}
                      >
                          <Avatar username={stickers.username} avatar={stickers.avatar} size={STICKER_BUTTON} mood={emote} />
                      </Pressable>
                  ))
                : null}
            {stickers ? <View className="mx-1 h-6 w-px bg-gray-300" /> : null}
            {QUICK_EMOJIS.map(emoji => (
                <Pressable
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={t('chat.addEmoji', { emoji })}
                    disabled={disabled}
                    onPress={() => onPick(emoji)}
                    hitSlop={4}
                    className="h-9 w-9 items-center justify-center rounded-full active:bg-gray-200"
                >
                    <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </Pressable>
            ))}
        </ScrollView>
    );
}

export default EmojiRow;
