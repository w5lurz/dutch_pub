import { memo } from 'react';
import { Image } from 'react-native';
import type { CardBackId } from '@dutch-pub/shared';

import { cardBackFor } from '@/components/cards/cardBacks';

import type { CardBackColor } from './palette';

export type CardBackArtProps = {
    width: number;
    height: number;
    /** Which back (the looks registry); unknown: the default red. Wins over `color`. */
    back?: CardBackId | null;
    /** A lattice colour (red, blue, ...): the same as `back` for those. Default red. */
    color?: CardBackColor;
    /** Pale grey, "used up" (the burnt heap): the back's grey picture. */
    burnt?: boolean;
    /** Exposes the art as an image with this label. Without it the art is hidden from screen readers. */
    accessibilityLabel?: string;
};

/**
 * A card back from the looks registry (`cardBackFor`): a picture of the whole card, its white
 * border and thin grey edge included (scripts/generate-looks.mjs). A bitmap rather than SVG:
 * an 8-player table draws up to ~100 backs, and one shared image is cheap on slow phones.
 * Same 240 x 336 card as `CardFaceArt`.
 * Kept in `memo`: drawn once per card in hands and piles (and in .map() lists), where the compiler can't cache each item.
 */
export const CardBackArt = memo(function CardBackArt({ width, height, back, color, burnt = false, accessibilityLabel }: CardBackArtProps) {
    const look = cardBackFor(back ?? color);
    return (
        <Image
            source={burnt ? look.art.burnt : look.art.source}
            resizeMode="stretch"
            style={{ width, height }}
            testID={burnt ? `card-back-${look.id}-burnt` : `card-back-${look.id}`}
            {...(accessibilityLabel
                ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
                : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const, 'aria-hidden': true })}
        />
    );
});

export default CardBackArt;
