import { Pressable, ScrollView, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

/** The quick emojis: the pub's (beer, cards, laughs, luck), the keyboard has the rest. */
export const QUICK_EMOJIS = ['🍻', '🍺', '🃏', '😂', '😅', '👍', '🔥', '😎', '🙈', '🤞', '😡', '🎉'] as const;

export type EmojiRowProps = {
    /** An emoji tapped: the chat adds it to the message. */
    onPick: (emoji: string) => void;
    disabled?: boolean;
};

/**
 * A row of quick emojis above a chat's input (scrolls sideways on narrow screens). Tapping one
 * adds it to the message being written; the keyboard stays open (the chats keep taps).
 */
export function EmojiRow({ onPick, disabled = false }: EmojiRowProps) {
    const { t } = useTranslation();
    return (
        <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1">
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
