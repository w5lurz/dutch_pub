import type { ReactNode } from 'react';
import type { CardBackId, Cards, ChatMessage, ReportReason } from '@dutch-pub/shared';

import { ChatModal } from '@/features/chat';

import { CardSettingsProvider, type CardSettings } from '../cards/cardSettings';
import type { AceCall } from '../hooks/useAceCall';
import type { ChatUnread } from '../hooks/useChatUnread';
import type { FaceUpChoice } from '../hooks/useFaceUpChoice';
import { AceCallSheet } from '../hud/AceCallSheet';
import { FaceUpPickSheet } from '../hud/FaceUpPickSheet';

/** The table's chat: its messages and what you can do in it. */
export type GameTableChat = {
    messages: ChatMessage[];
    /** Returns whether the message was sent. */
    onSend: (message: string) => boolean;
    canSend: boolean;
    /** Reports a player from the chat. */
    onReport?: (username: string, reason: ReportReason, note?: string) => void;
    /** The extra actions for a player whose message was tapped (e.g. "Add as friend"). */
    playerActions?: (username: string) => ReactNode;
    /** A guest: reads the chat, can't write in it (only accounts can be suspended). */
    guest?: boolean;
};

type TableSheetsProps = {
    username?: string;
    avatars?: Readonly<Record<string, string | null | undefined>>;
    /** The other players, in turn order: the ones an Ace can call. */
    others: readonly string[];
    ace: AceCall;
    faceUp: FaceUpChoice;
    /** Your face-up cards by value, to choose from (`GameTableProps.faceUpChoice`). */
    faceUpGroups: Cards[];
    cardSettings?: Partial<CardSettings>;
    chosenCardBack?: CardBackId | null;
    chat: GameTableChat;
    chatUnread: ChatUnread;
};

/** The table's bottom sheets: calling a player with an Ace, the face-up cards to pick up, the chat. */
export function TableSheets({ username, avatars, others, ace, faceUp, faceUpGroups, cardSettings, chosenCardBack, chat, chatUnread }: TableSheetsProps) {
    return (
        <>
            <AceCallSheet visible={ace.aceCall} players={others} avatars={avatars} onCancel={ace.cancelAceCall} onCall={ace.callAce} />
            {/* The face-down Ace can't go back to the hand: closing the sheet calls the next player. */}
            <AceCallSheet
                visible={ace.blindAceCall}
                blind
                players={others}
                avatars={avatars}
                onCancel={() => ace.callFromBlindAce()}
                onCall={ace.callFromBlindAce}
            />
            {/* The room's card stamps on the face-up cards to choose from, as on the table. */}
            <CardSettingsProvider settings={cardSettings} chosenBack={chosenCardBack}>
                <FaceUpPickSheet
                    key={faceUp.choiceKey ?? 'none'}
                    visible={faceUp.faceUpSheet}
                    groups={faceUpGroups}
                    onClose={faceUp.closeFaceUpSheet}
                    onPick={faceUp.pickFaceUp}
                />
            </CardSettingsProvider>
            <ChatModal
                visible={chatUnread.chatOpen}
                onClose={() => chatUnread.toggleChat(false)}
                messages={chatUnread.messages}
                username={username}
                onSend={chat.onSend}
                canSend={chat.canSend}
                avatars={avatars}
                onReport={chat.onReport}
                guest={chat.guest}
                playerActions={chat.playerActions}
            />
        </>
    );
}
