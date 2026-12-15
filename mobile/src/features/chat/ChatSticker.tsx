import { View } from 'react-native';
import type { Emote } from '@dutch-pub/shared';

import { Avatar } from '@/components/ui';

/** How big a sticker is in a chat. */
export const STICKER_SIZE = 76;

type ChatStickerProps = {
    emote: Emote;
    /** Whose sticker it is: drawn as their avatar making the face. */
    username: string;
    avatar?: string | null;
};

/**
 * A sticker in a chat: the sender's own avatar making one of the table's emotions (hello, angry,
 * relieved, thumbs up), big and without a bubble, not animated. The message row around it says
 * what it is for screen readers.
 */
export function ChatSticker({ emote, username, avatar }: ChatStickerProps) {
    return (
        <View testID={`sticker-${emote}`} className="rounded-full bg-white p-1 shadow-sm">
            <Avatar username={username} avatar={avatar} size={STICKER_SIZE} mood={emote} />
        </View>
    );
}

export default ChatSticker;
