import { memo, useId } from 'react';
import { Image } from 'react-native';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import type { CardBackId } from '@dutch-pub/shared';

import { iconA11y } from '@/components/icons/types';
import { cardBackFor } from '@/components/looks/cardBacks';

import { CARD_COLORS, CARD_VIEWBOX, type CardBackColor } from './palette';

export type CardBackArtProps = {
    width: number;
    height: number;
    /** Which back (the looks registry); unknown: the default red. Wins over `color`. */
    back?: CardBackId | null;
    /** A lattice colour (red, blue, ...): the same as `back` for those. Default red. */
    color?: CardBackColor;
    /** Thin grey edge line around the card. Default true (the picture backs always have it). */
    edge?: boolean;
    /** Exposes the art as an image with this label. Without it the art is hidden from screen readers. */
    accessibilityLabel?: string;
};

/**
 * A card back from the looks registry (`cardBackFor`): the classic diamond lattice in a coloured
 * field, framed by a white border and a thin inner line (an SVG), or a back drawn as a picture
 * (the whole card, its border included). Same 240 x 336 card as `CardFaceArt`.
 */
export const CardBackArt = memo(function CardBackArt({ width, height, back, color, edge = true, accessibilityLabel }: CardBackArtProps) {
    const look = cardBackFor(back ?? color);
    if (look.art.kind === 'image') {
        return (
            <Image
                source={look.art.source}
                resizeMode="stretch"
                style={{ width, height }}
                testID={`card-back-${look.id}`}
                {...(accessibilityLabel
                    ? { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel }
                    : { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const, 'aria-hidden': true })}
            />
        );
    }
    return (
        <LatticeBack
            width={width}
            height={height}
            field={look.art.field}
            line={look.art.line}
            edge={edge}
            accessibilityLabel={accessibilityLabel}
            testID={`card-back-${look.id}`}
        />
    );
});

type LatticeBackProps = { width: number; height: number; field: string; line: string; edge: boolean; accessibilityLabel?: string; testID?: string };

/** The classic back: a fine diamond lattice in `field` / `line`, white border, a thin inner line. */
function LatticeBack({ width, height, field, line, edge, accessibilityLabel, testID }: LatticeBackProps) {
    // Pattern ids are global on web: unique per instance.
    const patternId = `cardback${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    return (
        <Svg width={width} height={height} viewBox={CARD_VIEWBOX} preserveAspectRatio="none" testID={testID} {...iconA11y(accessibilityLabel)}>
            <Defs>
                <Pattern id={patternId} x={0} y={0} width={12} height={12} patternUnits="userSpaceOnUse">
                    <Rect width={12} height={12} fill={field} />
                    {/* Lattice: diagonals both ways, a small diamond on each crossing. */}
                    <Path d="M0 0L12 12M12 0L0 12" stroke={line} strokeWidth={1.1} strokeOpacity={0.7} />
                    <Path d="M6 3.6L8.4 6L6 8.4L3.6 6Z" fill={line} fillOpacity={0.8} />
                </Pattern>
            </Defs>
            <Rect
                x={-119.5}
                y={-167.5}
                width={239}
                height={335}
                rx={12}
                fill={CARD_COLORS.face}
                stroke={edge ? CARD_COLORS.edge : 'none'}
                strokeWidth={edge ? 1.5 : 0}
            />
            <Rect x={-106} y={-154} width={212} height={308} rx={7} fill={`url(#${patternId})`} />
            <Rect x={-99} y={-147} width={198} height={294} rx={4} fill="none" stroke={line} strokeWidth={2} strokeOpacity={0.9} />
            <Rect x={-106} y={-154} width={212} height={308} rx={7} fill="none" stroke={field} strokeWidth={2.5} />
        </Svg>
    );
}

export default CardBackArt;
