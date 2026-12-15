import { Pressable } from 'react-native';

import i18n from '@/i18n';
import { ChatIcon } from '@/components/icons';
import { CountBadge } from '@/components/ui';

import { useTableTheme } from '../theme/tableTheme';

type ChatButtonProps = {
    onPress: () => void;
    /** Messages received while the chat was closed. */
    unread: number;
    className?: string;
};

/** Literal colours (by the table's day / night, not the phone's theme): dark blue on white by day, for contrast. */
const COLORS = {
    day: { background: '#ffffff', line: '#1e40af' }, // blue-800
    night: { background: '#1f2937', line: '#93c5fd' }, // gray-800, blue-300
};

/** Round "Open chat" button with the red unread badge (the same one as the friend rows). */
export function ChatButton({ onPress, unread, className = '' }: ChatButtonProps) {
    const { background, line } = COLORS[useTableTheme().mode];
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={unread > 0 ? i18n.t('game.chat.openUnread', { count: unread }) : i18n.t('game.chat.open')}
            onPress={onPress}
            hitSlop={8}
            style={{ backgroundColor: background, borderColor: line }}
            className={`h-12 w-12 items-center justify-center rounded-full border-2 shadow-md ${className}`}
        >
            <ChatIcon size={26} color={line} strokeWidth={1.8} />
            {/* The button's label already says how many: no label of its own. */}
            <CountBadge count={unread} className="absolute -right-1 -top-1" />
        </Pressable>
    );
}

export default ChatButton;
