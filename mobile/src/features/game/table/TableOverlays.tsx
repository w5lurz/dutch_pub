import type { Ref } from 'react';
import type { Emote, Game } from '@dutch-pub/shared';

import { useEmotes } from '@/lib/emotes';

import type { ViewRef } from '../cards/CardDrag';
import { useBigPickUp } from '../hooks/useBigPickUp';
import { BIG_PICK_UP } from '../logic/bigPickUp';
import { faceUpLine } from '../logic/faceUpPick';
import { ThinkingBubble } from '../seats/ThinkingBubble';
import { EmoteFace } from '../shows/EmoteFace';
import { EmotePicker } from '../shows/EmotePicker';
import { Librarian } from '../shows/Librarian';
import { PickUpBanner } from '../shows/PickUpBanner';
import { WinBanner } from '../shows/WinBanner';

type TableOverlaysProps = {
    game: Game;
    username?: string;
    winner?: string | null;
    /** The win banner's view (measured for the winner's shot glass). */
    winBannerRef?: Ref<ViewRef | null>;
    avatars?: Readonly<Record<string, string | null | undefined>>;
    /** The bot thinking about its move (a bubble at its avatar). */
    thinking: string | null;
    /** A player's avatar view (null: the table): where the shows over the avatars go. */
    viewOf: (name: string | null) => ViewRef | null;
    /** The emotion picker above your avatar is open. */
    emotePicker: boolean;
    onCloseEmotePicker: () => void;
    /** Shows an emotion to everyone at the table; missing: no emotions. */
    onSendEmote?: (emote: Emote) => void;
};

/**
 * The shows over the whole table, drawn above everything else: the pick-up and win banners, the
 * librarian after a big pick-up, a bot's "thinking" bubble, the players' emotions and your picker.
 */
export function TableOverlays({ game, username, winner, winBannerRef, avatars, thinking, viewOf, emotePicker, onCloseEmotePicker, onSendEmote }: TableOverlaysProps) {
    // Emotions: a big copy of the player's avatar acts them out over their seat (`EmoteFace`); yours
    // come from a picker above your avatar.
    const emotes = useEmotes();
    // A big pick-up (more than six cards) calls the librarian, on every device.
    const [bigPickUp, hideLibrarian] = useBigPickUp(game);
    return (
        <>
            {/* Right after a pick-up (the pause before the next turn): who it was, big, for everyone. */}
            {game.pickedUp && game.pickedUp.count <= BIG_PICK_UP && !winner ? <PickUpBanner pickedUp={game.pickedUp} username={username} /> : null}
            {/* Who won: in the middle of the table until the game closes. */}
            {winner ? <WinBanner winner={winner} username={username} viewRef={winBannerRef} /> : null}
            {/* A big pick-up: the librarian comes up and shelves a book, with the player's name. */}
            {bigPickUp ? <Librarian key={bigPickUp.key} name={bigPickUp.name} count={bigPickUp.count} faceUp={faceUpLine(bigPickUp.faceUp)} onDone={hideLibrarian} /> : null}
            {/* A bot on turn: three dots in a bubble at its avatar until it moves. */}
            {thinking ? <ThinkingBubble key={thinking} name={thinking} viewOf={viewOf} /> : null}
            {/* Emotions, big over the players' avatars. */}
            {Object.entries(emotes)
                .filter(([name]) => name === username || name in game.opponents)
                .map(([name, shown]) => (
                    <EmoteFace key={`${name}-${shown.key}`} name={name} avatarId={avatars?.[name]} shown={shown} viewOf={viewOf} />
                ))}
            {emotePicker && onSendEmote ? (
                <EmotePicker
                    username={username}
                    avatarId={username ? avatars?.[username] : undefined}
                    viewOf={viewOf}
                    onPick={emote => {
                        onCloseEmotePicker();
                        onSendEmote(emote);
                    }}
                    onClose={onCloseEmotePicker}
                />
            ) : null}
        </>
    );
}
