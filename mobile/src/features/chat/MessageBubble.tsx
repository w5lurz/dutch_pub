import { Pressable, Text, View } from 'react-native';
import { stickerOf } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
import { Avatar } from '@/components/ui';

import { ChatSticker } from './ChatSticker';

/** The sender's avatar beside the bubble: on the left for others, on the right for you. */
export const CHAT_AVATAR = 28;

type MessageBubbleProps = {
    sender: string;
    /** As sent: a sticker's text shows the sticker. */
    text: string;
    /** Already formatted for showing. */
    time: string;
    own: boolean;
    avatar?: string | null;
} & (
    | {
          /**
           * The table's chat (several players): name and time above the text. The row can be
           * tapped (`onPress`, someone else's message: to block them); without it, disabled.
           */
          variant: 'table';
          onPress?: () => void;
          accessibilityHint?: string;
      }
    | {
          /** A friend's chat (the name is the screen's title): a rounded bubble with the time under the text. */
          variant: 'direct';
      }
);

/** A chat message: a bubble beside the sender's avatar, or a sticker (the avatar making the face). */
export function MessageBubble(props: MessageBubbleProps) {
    const { sender, text, time, own, avatar } = props;
    const sticker = stickerOf(text);
    const shown = sticker ? i18n.t('chat.sticker', { name: i18n.t(`game.emote.${sticker}`) }) : text;
    const side = own ? 'flex-row-reverse self-end' : 'self-start';

    const content = sticker ? (
        // A sticker: the sender's avatar making the face, big, without a bubble; the time under it (with the name at a table).
        <View className={own ? 'items-end' : 'items-start'}>
            <ChatSticker emote={sticker} username={sender} avatar={avatar} />
            <Text className="mt-0.5 text-xs text-gray-500">{props.variant === 'table' ? `${sender} · ${time}` : time}</Text>
        </View>
    ) : (
        <>
            <Avatar username={sender} avatar={avatar} size={CHAT_AVATAR} />
            {props.variant === 'table' ? (
                <View className={`shrink rounded-lg px-3 py-2 ${own ? 'bg-blue-100' : 'bg-gray-200'}`}>
                    <View className="flex-row items-center justify-between gap-3">
                        <Text className="font-semibold text-gray-900">{sender}</Text>
                        <Text className="text-xs text-gray-500">{time}</Text>
                    </View>
                    <Text className="text-gray-900">{text}</Text>
                </View>
            ) : (
                <View className={`shrink rounded-2xl px-3 py-2 ${own ? 'rounded-br-sm bg-blue-100' : 'rounded-bl-sm bg-gray-200'}`}>
                    <Text className="text-base text-gray-900">{text}</Text>
                    <Text className={`mt-0.5 text-xs text-gray-500 ${own ? 'text-right' : ''}`}>{time}</Text>
                </View>
            )}
        </>
    );

    if (props.variant === 'table') {
        return (
            <Pressable
                accessible
                accessibilityLabel={i18n.t('game.chat.messageLabel', { name: sender, time, message: shown })}
                accessibilityHint={props.accessibilityHint}
                disabled={!props.onPress}
                onPress={props.onPress}
                className={`mb-2 max-w-[85%] flex-row items-end gap-2 active:opacity-70 ${side}`}
            >
                {content}
            </Pressable>
        );
    }
    return (
        <View accessible accessibilityLabel={i18n.t('chat.messageLabel', { name: sender, time, message: shown })} className={`mb-2 max-w-[85%] flex-row items-end gap-2 ${side}`}>
            {content}
        </View>
    );
}
