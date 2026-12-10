import { Text, useWindowDimensions, View } from 'react-native';
import i18n from '@/i18n';

import { Button } from '@/components/ui';

import { TurnCountdown } from './TurnCountdown';

/** The panel's width: the window's less this margin on each side (dp), up to MAX_WIDTH... */
const SIDE_MARGIN = 12;
const MAX_WIDTH = 440;
/** ...or, as one strip (a phone turned sideways), this share of the window's width, up to COMPACT_MAX_WIDTH. */
const COMPACT_SHARE = 0.86;
const COMPACT_MAX_WIDTH = 680;

/** Nearly opaque: at a crowded table the panel lies over other players' cards, and its text must stay easy to read. */
const PANEL_COLOR = 'rgba(17, 24, 39, 0.92)';

type SwapPanelProps = {
    /** You are done swapping. */
    ready: boolean;
    /** Players done swapping, of all players (you included). */
    readyCount: number;
    playerCount: number;
    onReady: () => void;
    /** A short window (a phone turned sideways): the text on the left, the count and Ready on the right. */
    compact?: boolean;
    /** The swap time left (the room's turn timer), by the ready count; null / missing: not timed. */
    secondsLeft?: number | null;
};

/**
 * The swap phase, in the middle of the table instead of the piles (a full deck, nothing laid
 * yet): how to swap a hand card with a face-up card, and the Ready button; once you are
 * ready, how many players are. Literal colours (the table has its own palette).
 * Always the full instructions, and as wide as the window allows whatever the table's size: at a
 * crowded table it reaches over the side seats (drawn above them), which is fine while nobody
 * plays yet; it stays in the middle, clear of your own cards (you tap those to swap).
 */
export function SwapPanel({ ready, readyCount, playerCount, onReady, compact = false, secondsLeft }: SwapPanelProps) {
    const window = useWindowDimensions();
    const text = ready ? i18n.t('game.swap.waiting') : i18n.t('game.swap.howTo');
    const count = (
        <View className="flex-row items-center gap-1.5">
            <Text style={{ color: '#d1d5db', fontSize: compact ? 13 : 14, fontWeight: '600' }}>
                {i18n.t('game.swap.readyCount', { ready: readyCount, players: playerCount })}
            </Text>
            {secondsLeft != null ? <TurnCountdown seconds={secondsLeft} mine /> : null}
        </View>
    );
    const readyButton = ready ? null : <Button label={i18n.t('game.swap.ready')} variant="green" onPress={onReady} testID="swap-ready" />;
    if (compact) {
        return (
            <View
                accessibilityLiveRegion="polite"
                className="flex-row items-center gap-4 rounded-2xl px-4 py-1.5"
                style={{
                    backgroundColor: PANEL_COLOR,
                    width: Math.min(Math.round(window.width * COMPACT_SHARE), COMPACT_MAX_WIDTH, window.width - 2 * SIDE_MARGIN),
                }}
            >
                <View className="flex-1 gap-0.5">
                    {/* The count beside the title: the strip stays low, clear of your face-up cards below it. */}
                    <View className="flex-row items-center justify-between gap-3">
                        <Text style={{ color: '#fde68a', fontSize: 17, fontWeight: '800', flexShrink: 1 }}>{i18n.t('game.swap.title')}</Text>
                        {count}
                    </View>
                    <Text style={{ color: '#ffffff', fontSize: 14, lineHeight: 19 }}>{text}</Text>
                </View>
                {readyButton}
            </View>
        );
    }
    return (
        <View
            accessibilityLiveRegion="polite"
            className="items-center gap-2 rounded-2xl px-5 py-4"
            style={{ backgroundColor: PANEL_COLOR, width: Math.min(window.width - 2 * SIDE_MARGIN, MAX_WIDTH), flexShrink: 1 }}
        >
            <Text style={{ color: '#fde68a', fontSize: 20, fontWeight: '800', textAlign: 'center' }}>{i18n.t('game.swap.title')}</Text>
            <Text style={{ color: '#ffffff', fontSize: 16, lineHeight: 22, textAlign: 'center' }}>{text}</Text>
            {count}
            {readyButton}
        </View>
    );
}

export default SwapPanel;
