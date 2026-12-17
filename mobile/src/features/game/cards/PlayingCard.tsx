import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { TCard } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
import { cardName, suitName } from '@/i18n/cards';
import { CardBackArt, CardFaceArt } from '@/components/cards';
import { Pill } from '@/components/ui';

import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { useCardSettings } from './cardSettings';
import { useTableTheme } from '../theme/tableTheme';

export type PlayingCardProps = {
    /** The card to show face up. Omit (or pass `faceDown`) for the back side. */
    card?: TCard | null;
    /** Show the back side even if `card` is set. */
    faceDown?: boolean;
    size?: CardSize;
    /** Makes the card pressable. Without it the card is a plain, non-interactive image. */
    onPress?: () => void;
    /** Pressable but not pressable right now (no feedback, `disabled` for screen readers). */
    disabled?: boolean;
    /** Strongly faded, e.g. a card that cannot be laid on the current pile. */
    dimmed?: boolean;
    /** Lightly faded, e.g. table cards that cannot be played yet. */
    faded?: boolean;
    /** A back drawn pale grey, "used up" (the burnt heap). */
    burnt?: boolean;
    /** Blue outline (e.g. the top card of a pile). */
    selected?: boolean;
    /** "+N" overlay for a stack of face-down cards (shown when > 0). */
    plusCount?: number;
    accessibilityLabel?: string;
    accessibilityHint?: string;
    /** Only decoration (cards under a pile's top card, the deck's edges): hidden from screen readers. */
    decorative?: boolean;
    style?: StyleProp<ViewStyle>;
    testID?: string;
};

/** Room around the drawn card on each side, where the selection outline goes. */
const RING = 2;
/** Corner radius of the drawn face: its art's rx 12 on a 239-wide card (CardFaceArt). */
const faceRadius = (faceWidth: number) => (faceWidth * 12) / 239;
/** Corner radius of the back (its `rounded-md` clip). */
const BACK_RADIUS = 6;
/**
 * The selection outline's width: the ring plus half a dp over the card's own edge, so the card's
 * antialiased corners can't leave a light seam between the card and the outline.
 */
const OUTLINE_WIDTH = RING + 0.5;

/** "7 of hearts", "Mirror (0) of clubs". */
export function cardLabel(card: TCard): string {
    const name = card.name === String(card.value) ? cardName(card) : `${cardName(card)} (${card.value})`;
    return i18n.t('cards.label', { name, suit: suitName(card.color) });
}

/** The French-suited face (RevK deck): full face on big cards, a compact index on small ones. */
function CardFace({ card, width, height }: { card: TCard; width: number; height: number }) {
    const { showCardPowers } = useCardSettings();
    return <CardFaceArt card={card} width={width} height={height} showStamp={showCardPowers} />;
}

/** The back (this player's own, else the room's: `useTableCardBack`), with an optional "+N" overlay. */
function CardBack({ width, height, plusCount, burnt }: { width: number; height: number; plusCount: number; burnt: boolean }) {
    const { cardBack } = useCardSettings();
    return (
        <View className="flex-1 overflow-hidden rounded-md">
            <CardBackArt width={width} height={height} back={cardBack} burnt={burnt} />
            {plusCount > 0 ? (
                <View className="absolute inset-0 items-center justify-center">
                    <Pill
                        className="rounded-full bg-gray-900/75 px-2 py-0.5"
                        textClassName="font-bold text-white"
                        textStyle={{ fontSize: Math.max(11, Math.round(width * 0.22)) }}
                    >
                        {`+${plusCount}`}
                    </Pill>
                </View>
            ) : null}
        </View>
    );
}

/**
 * A playing card: a French-suited face (`CardFaceArt`, with a stamp on special cards when
 * the room shows card powers) or the table's back (`CardBackArt`, `useTableCardBack`, with an
 * optional "+N" overlay); see `CardSettingsProvider`. Its size is scaled from the
 * window (see `useCardSize`). Pressable cards lift and get a blue outline while pressed.
 */
export function PlayingCard({
    card,
    faceDown = false,
    size = 'md',
    onPress,
    disabled = false,
    dimmed = false,
    faded = false,
    burnt = false,
    selected = false,
    plusCount = 0,
    accessibilityLabel,
    accessibilityHint,
    decorative = false,
    style,
    testID,
}: PlayingCardProps) {
    const { width, height } = useCardSize(size);
    const { fadeColor, fadeAlpha: fadeAlphas, cardShadow } = useTableTheme();
    const [pressed, setPressed] = useState(false);
    const showFace = !!card && !faceDown;
    const label =
        accessibilityLabel ??
        (showFace ? cardLabel(card) : plusCount > 0 ? i18n.t('cards.faceDownMore', { count: plusCount }) : i18n.t('cards.faceDown'));

    const face = showFace ? (
        // Both inside the outline's ring on each side.
        <CardFace card={card} width={width - 2 * RING} height={height - 2 * RING} />
    ) : (
        <CardBack width={width - 2 * RING} height={height - 2 * RING} plusCount={plusCount} burnt={burnt} />
    );
    // The drawn card's corner (the face art's own; for a back its clip, the rounder one at every card
    // size): the shadow, the fade and the outline follow it.
    const corner = showFace ? faceRadius(width - 2 * RING) : Math.max(BACK_RADIUS, faceRadius(width - 2 * RING));
    // blue-500 while pressed, blue-600 when selected.
    const outlineColor = pressed && onPress && !disabled ? '#3b82f6' : selected ? '#2563eb' : null;
    // Fading is an overlay in the table theme's fade colour, not `opacity`: a see-through card would show the card
    // below it (table stacks, overlapping hand), and Android applies a parent's opacity to
    // each child separately.
    const fadeAlpha = dimmed ? fadeAlphas.dimmed : faded ? fadeAlphas.faded : 0;
    const content = (
        // The table theme's shadow (longer at night, away from the lamp) sits on the card itself (inside the selection outline).
        <View style={{ flex: 1, borderRadius: corner, boxShadow: cardShadow }}>
            {face}
            {fadeAlpha > 0 ? (
                <View
                    pointerEvents="none"
                    // Same corners as the face / back below it, or their corners would show unfaded.
                    style={[StyleSheet.absoluteFill, { borderRadius: corner, backgroundColor: fadeColor, opacity: fadeAlpha }]}
                />
            ) : null}
            {outlineColor ? (
                <View
                    pointerEvents="none"
                    // Drawn over the card, around its own corners. As the card's border it sat under
                    // the card, whose squarer corners covered it: the outline looked cut at each corner.
                    style={{
                        position: 'absolute',
                        top: -RING,
                        left: -RING,
                        right: -RING,
                        bottom: -RING,
                        borderRadius: corner + RING,
                        borderWidth: OUTLINE_WIDTH,
                        borderColor: outlineColor,
                    }}
                />
            ) : null}
        </View>
    );
    const baseStyle: ViewStyle = { width, height, padding: RING };

    if (decorative) {
        return (
            <View
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={[baseStyle, style]}
                testID={testID}
            >
                {content}
            </View>
        );
    }

    if (!onPress) {
        return (
            <View
                accessible
                accessibilityRole="image"
                accessibilityLabel={label}
                style={[baseStyle, style]}
                testID={testID}
            >
                {content}
            </View>
        );
    }

    // Pressed state is tracked manually: NativeWind wraps Pressable and drops a *function*
    // `style` (`({ pressed }) => ...`), which lost the card's width/height and collapsed it.
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={accessibilityHint}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onPress}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            hitSlop={4}
            testID={testID}
            style={[
                baseStyle,
                pressed && !disabled && { transform: [{ translateY: -6 }] },
                style,
            ]}
        >
            {content}
        </Pressable>
    );
}

/** A dashed outline where a card would go (empty deck / pile). */
export function EmptyCardSlot({ size = 'md', label }: { size?: CardSize; label: string }) {
    const { width, height } = useCardSize(size);
    return (
        <View
            accessible
            accessibilityLabel={label}
            style={{ width, height }}
            className="items-center justify-center rounded-md border-2 border-dashed border-gray-300"
        >
            <Text className="text-xs text-gray-400">{i18n.t('cards.empty')}</Text>
        </View>
    );
}
