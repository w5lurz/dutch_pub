import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import i18n from '@/i18n';

import { Button } from '@/components/ui';
import { getDeviceSetting, setDeviceSetting } from '@/lib/deviceSettings';

import { TurnCountdown } from './TurnCountdown';

type SwapPanelProps = {
    /** You are done swapping. */
    ready: boolean;
    /** Players done swapping, of all players (you included). */
    readyCount: number;
    playerCount: number;
    onReady: () => void;
    /** A short window (a phone turned sideways): the text on the left, the count and Ready on the right. */
    compact?: boolean;
    /** At most this wide (dp): the room between the side seats, so it never covers or pushes them. */
    maxWidth?: number;
    /** The swap time left (the room's turn timer), by the ready count; null / missing: not timed. */
    secondsLeft?: number | null;
};

/** Device setting: this phone has shown the full swap instructions once (a swap phase ended). */
const SEEN_SETTING = 'swapHowToSeen';

/**
 * Whether to give the swap instructions in one short line: after the first swap phase on this
 * phone (the full text was read once). Remembered when the panel goes (the swap phase is over).
 * To show the full text every time again: return false here (decided 2026-12-03, may change).
 */
function useBriefHowTo(): boolean {
    const [brief, setBrief] = useState(false);
    useEffect(() => {
        let cancelled = false;
        getDeviceSetting(SEEN_SETTING).then(value => {
            if (!cancelled && value === '1') setBrief(true);
        });
        return () => {
            cancelled = true;
            void setDeviceSetting(SEEN_SETTING, '1');
        };
    }, []);
    return brief;
}

/**
 * The swap phase, in the middle of the table instead of the piles (a full deck, nothing laid
 * yet): how to swap a hand card with a face-up card, and the Ready button; once you are
 * ready, how many players are. Literal colours (the table has its own palette). After the first
 * swap phase on this phone the instructions shrink to one line (`useBriefHowTo`).
 */
export function SwapPanel({ ready, readyCount, playerCount, onReady, compact = false, maxWidth, secondsLeft }: SwapPanelProps) {
    const howTo = i18n.t(useBriefHowTo() ? 'game.swap.howToShort' : 'game.swap.howTo');
    const count = (
        <View className="flex-row items-center gap-1.5">
            <Text style={{ color: '#d1d5db', fontSize: 12, fontWeight: '600' }}>
                {i18n.t('game.swap.readyCount', { ready: readyCount, players: playerCount })}
            </Text>
            {secondsLeft != null ? <TurnCountdown seconds={secondsLeft} mine /> : null}
        </View>
    );
    if (compact) {
        return (
            <View
                accessibilityLiveRegion="polite"
                className="mx-4 max-w-xl flex-row items-center gap-3 rounded-2xl px-3 py-2"
                style={{ backgroundColor: 'rgba(17, 24, 39, 0.82)', maxWidth, flexShrink: 1 }}
            >
                <View className="flex-1 gap-0.5">
                    <Text style={{ color: '#fde68a', fontSize: 14, fontWeight: '800' }}>{i18n.t('game.swap.title')}</Text>
                    <Text style={{ color: '#ffffff', fontSize: 12 }}>{ready ? i18n.t('game.swap.waiting') : howTo}</Text>
                </View>
                <View className="items-center gap-1">
                    {count}
                    {ready ? null : <Button label={i18n.t('game.swap.ready')} variant="green" size="sm" onPress={onReady} testID="swap-ready" />}
                </View>
            </View>
        );
    }
    return (
        <View
            accessibilityLiveRegion="polite"
            className="mx-2 max-w-sm items-center gap-2 rounded-2xl px-4 py-3"
            style={{ backgroundColor: 'rgba(17, 24, 39, 0.82)', maxWidth, flexShrink: 1 }}
        >
            <Text style={{ color: '#fde68a', fontSize: 16, fontWeight: '800' }}>{i18n.t('game.swap.title')}</Text>
            <Text style={{ color: '#ffffff', fontSize: 13, textAlign: 'center' }}>
                {ready ? i18n.t('game.swap.waiting') : howTo}
            </Text>
            {count}
            {ready ? null : <Button label={i18n.t('game.swap.ready')} variant="green" size="sm" onPress={onReady} testID="swap-ready" />}
        </View>
    );
}

export default SwapPanel;
