import i18n from '@/i18n';
import { ChatIcon } from '@/components/icons';
import { CountBadge } from '@/components/ui';

import { TableIconButton } from './TableIconButton';

type ChatButtonProps = {
    onPress: () => void;
    /** Messages received while the chat was closed. */
    unread: number;
    className?: string;
};

/** Round "Open chat" button, blue for contrast, with the red unread badge (the same one as the friend rows). */
export function ChatButton({ onPress, unread, className }: ChatButtonProps) {
    return (
        <TableIconButton
            tone="blue"
            accessibilityRole="button"
            accessibilityLabel={unread > 0 ? i18n.t('game.chat.openUnread', { count: unread }) : i18n.t('game.chat.open')}
            onPress={onPress}
            className={className}
        >
            {line => (
                <>
                    <ChatIcon size={26} color={line} strokeWidth={1.8} />
                    {/* The button's label already says how many: no label of its own. */}
                    <CountBadge count={unread} className="absolute -right-1 -top-1" />
                </>
            )}
        </TableIconButton>
    );
}

export default ChatButton;
