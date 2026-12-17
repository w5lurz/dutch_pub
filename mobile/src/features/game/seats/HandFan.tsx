import { StyleSheet, Text, View } from 'react-native';

import { i18n } from '@/i18n';
import { Rotated } from '@/components/ui';

import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { PlayingCard } from '../cards/PlayingCard';
import { useTableTheme } from '../theme/tableTheme';

/** Share of a card back that the next one leaves visible in a normal fan. */
const STEP = 0.4;
/** A compressed fan still draws at most this many backs (the "×N" says the real count). */
const MAX_DRAWN = 20;

/** Default number of backs that fit before the fan compresses (top seats). */
export const FAN_FIT = 10;

/**
 * Layout of a fan of `count` backs `cardWidth` wide that fits `fit` backs: how many backs
 * are drawn, the distance between them, its total width, and whether it is compressed
 * (more cards than fit: drawn squeezed into the width of `fit` backs, plus "×N").
 */
export function handFanLayout(count: number, cardWidth: number, fit = FAN_FIT) {
    const step = Math.max(2, Math.round(cardWidth * STEP));
    const compressed = count > fit;
    if (count <= 0) return { drawn: 0, step, width: 0, compressed: false };
    if (!compressed) return { drawn: count, step, width: cardWidth + (count - 1) * step, compressed };
    const width = cardWidth + (fit - 1) * step;
    const drawn = Math.min(count, MAX_DRAWN);
    return { drawn, step: (width - cardWidth) / (drawn - 1), width, compressed };
}

type HandFanProps = {
    count: number;
    size?: CardSize;
    /** Backs that fit before the fan compresses to a fixed width and shows "×N". */
    fit?: number;
    /** Turns the backs (a side seat's hand faces the centre); the count stays upright. */
    rotate?: 0 | 90 | -90;
};

/** Total tilt of an opponent's fan, first to last back (degrees), and per back. */
const FAN_SPREAD = 28;
const FAN_DEG_PER_CARD = 4;

/**
 * An opponent's hand: a fan of overlapping card backs, one per card and without a number,
 * like at a real table. With more cards than fit (`fit`), the fan is squeezed to a fixed
 * width and "×N" on a label pill over it says the count (upright when the fan is turned). The
 * backs are tilted on a small arc, mirrored compared to your own hand: the opponent holds them
 * facing themselves, so the middle of the fan is nearest the table centre. No cards: "No cards"
 * on a label pill like the names', so it reads on the night table too.
 */
export function HandFan({ count, size = 'xxs', fit = FAN_FIT, rotate = 0 }: HandFanProps) {
    const { width: cardWidth, height: cardHeight } = useCardSize(size);
    const fan = handFanLayout(count, cardWidth, fit);
    const label = i18n.t('game.cardsInHand', { count });
    const { labelStyle, nameColors } = useTableTheme();
    const radius = cardHeight * 2.2;
    const dropAt = (degrees: number) => radius * (1 - Math.cos((degrees * Math.PI) / 180));
    // As tall as the widest fan for any count, even none: a top seat keeps its height as the hand
    // shrinks, so the piles below don't move.
    const height = Math.ceil(cardHeight + dropAt(FAN_SPREAD / 2));

    if (fan.drawn === 0) {
        return (
            <View style={rotate === 0 ? { height, justifyContent: 'center' } : undefined}>
                {/* gray-700: dark by day, light at night (the table's palette); gray-500 was the same mid-grey on both. */}
                <Text accessibilityLabel={label} className="text-xs text-gray-700" style={labelStyle}>
                    {i18n.t('game.noCards')}
                </Text>
            </View>
        );
    }

    const spread = Math.min(FAN_SPREAD, (fan.drawn - 1) * FAN_DEG_PER_CARD);
    const maxDrop = dropAt(spread / 2);

    return (
        <View accessible accessibilityLabel={label}>
            <Rotated degrees={rotate} width={fan.width} height={height}>
                <View style={{ width: fan.width, height }}>
                    {Array.from({ length: fan.drawn }, (_, i) => {
                        const t = fan.drawn > 1 ? i / (fan.drawn - 1) - 0.5 : 0;
                        const tilt = -spread * t;
                        return (
                            <PlayingCard
                                key={i}
                                faceDown
                                size={size}
                                style={{
                                    position: 'absolute',
                                    // Ends higher than the middle (an arc opening toward the opponent).
                                    top: Math.round(maxDrop - dropAt(tilt)),
                                    left: Math.round(i * fan.step),
                                    transform: [{ rotate: `${tilt}deg` }],
                                }}
                            />
                        );
                    })}
                </View>
            </Rotated>
            {fan.compressed ? (
                // Over the middle of the fan, on the names' pill: beside it in plain grey, a long fan's
                // count reached past the table's edge onto the floor and hardly read on a busy cloth.
                <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center">
                    <Text className="text-xs font-bold" style={[labelStyle, { color: nameColors.other }]}>
                        ×{count}
                    </Text>
                </View>
            ) : null}
        </View>
    );
}
