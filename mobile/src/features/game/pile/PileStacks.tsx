import { View } from 'react-native';
import type { Cards, TCard } from '@dutch-pub/shared';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { i18n } from '@/i18n';

import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { cardJitter } from '../logic/jitter';
import { mirrorRun } from '../logic/mirror';
import { MirrorPeek } from './MirrorPeek';
import { PlayingCard } from '../cards/PlayingCard';

/** Cards shown under the laid pile's top card (peeking out, as on a real messy pile). */
const LAID_BELOW = 3;
/** Most cards drawn for the deck's thickness, and cards per drawn edge. */
const DECK_EDGES = 4;
const CARDS_PER_EDGE = 8;
/** Most backs drawn for the burnt heap, and burnt cards per drawn back. */
const BURNT_BACKS = 5;
const CARDS_PER_BACK = 4;
/** The burnt heap's backs: tilted up to this many degrees, shifted up to this part of the card's width. */
const BURNT_TILT = 18;
const BURNT_SHIFT = 0.08;

/**
 * How far the burnt heap's tilted backs and their shadows can reach out of its card-sized box, on
 * any side (dp). A tilted card is wider by up to ~0.2 of its width (18 deg, 1.4 times as tall as
 * wide), plus its shift and a shadow of up to ~8 dp: 0.3 of the width plus 10 dp covers all.
 */
export const burntHeapOverhang = (width: number) => Math.ceil(width * 0.3 + 10);

/** A card's key on a pile: the card plus its place counted from the bottom (stable while the pile grows). */
const pileKey = (card: TCard, fromBottom: number) => `${card.color}-${card.value}-${fromBottom}`;

/**
 * The laid pile: the top card and the few below it, each lying a little crooked (fixed per
 * card, see `cardJitter`), so it looks like a real pile. The newest card lands with a zoom.
 * 8s on top can be dragged aside to see what they mirror (`MirrorPeek`).
 */
export function LaidPile({ cards, size }: { cards: Cards; size: CardSize }) {
    const { width } = useCardSize(size);
    // The card the 8s on top mirror is always drawn, however many 8s lie on it.
    const shown = cards.slice(0, Math.max(LAID_BELOW, mirrorRun(cards)) + 1);
    return (
        <MirrorPeek
            cards={cards}
            size={size}
            drawn={shown.map((card, i) => {
                const fromBottom = cards.length - i;
                const { rotation, dx, dy } = cardJitter(pileKey(card, fromBottom), 7, Math.round(width * 0.06));
                const style = { position: 'absolute' as const, left: dx, top: dy, transform: [{ rotate: `${rotation}deg` }] };
                return i === 0 ? (
                    // Keyed by the pile size: every newly laid card lands with a short zoom. (The
                    // zoom animates its own transform, so the tilt sits on the card inside.)
                    <Animated.View
                        key={`laid-${cards.length}`}
                        entering={ZoomIn.duration(200)}
                        style={{ position: 'absolute', left: dx, top: dy }}
                    >
                        <PlayingCard card={card} size={size} style={{ transform: [{ rotate: `${rotation}deg` }] }} />
                    </Animated.View>
                ) : (
                    <PlayingCard key={pileKey(card, fromBottom)} card={card} size={size} style={style} decorative />
                );
            })}
        />
    );
}

/** The deck: a neat stack of backs whose visible edge gets thinner as it runs out. */
export function Deck({ count, size }: { count: number; size: CardSize }) {
    const { width, height } = useCardSize(size);
    const edges = Math.min(DECK_EDGES, Math.ceil(count / CARDS_PER_EDGE));
    return (
        <View accessible accessibilityLabel={i18n.t('game.pile.deckLabel', { count })} style={{ width, height }}>
            {Array.from({ length: edges }, (_, i) => {
                // Lower cards sit a little lower-right, so the stack shows its thickness.
                const depth = edges - 1 - i;
                return (
                    <PlayingCard
                        key={i}
                        faceDown
                        size={size}
                        decorative
                        style={{ position: 'absolute', left: depth * 1.5, top: depth * 1.5 }}
                    />
                );
            })}
        </View>
    );
}

/** The burnt pile: a messy heap of backs only (like in real life, nobody sees what was burnt). */
export function BurntHeap({ count, size }: { count: number; size: CardSize }) {
    const { width, height } = useCardSize(size);
    const backs = Math.min(BURNT_BACKS, Math.ceil(count / CARDS_PER_BACK));
    return (
        <View accessible accessibilityLabel={i18n.t('game.pile.burntLabel', { count })} style={{ width, height }}>
            {Array.from({ length: backs }, (_, i) => {
                const { rotation, dx, dy } = cardJitter(`burnt-${i}`, BURNT_TILT, Math.round(width * BURNT_SHIFT));
                return (
                    <PlayingCard
                        key={i}
                        faceDown
                        burnt
                        size={size}
                        decorative
                        style={{ position: 'absolute', left: dx, top: dy, transform: [{ rotate: `${rotation}deg` }] }}
                    />
                );
            })}
        </View>
    );
}
