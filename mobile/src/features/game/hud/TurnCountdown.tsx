import { Text, View } from 'react-native';
import i18n from '@/i18n';

// Still imported from here by `GameTable`, which is being split at the same time: switch it to
// `../hooks/useTurnSecondsLeft` and drop this line.
export { useTurnSecondsLeft } from '../hooks/useTurnSecondsLeft';

/** From this many seconds left the countdown turns red. */
export const TURN_HURRY_SECONDS = 5;

/**
 * The seconds left of a turn (`useTurnSecondsLeft`) as a small pill (next to the name of whoever
 * is on turn): dark, red for the last few seconds. Literal colours: the table's palette doesn't
 * follow the app's.
 */
export function TurnCountdown({ seconds, mine = false }: { seconds: number; mine?: boolean }) {
    const hurry = seconds <= TURN_HURRY_SECONDS;
    return (
        <View
            accessible
            accessibilityLabel={i18n.t(mine ? 'game.countdownMine' : 'game.countdown', { count: seconds })}
            accessibilityLiveRegion={hurry ? 'polite' : 'none'}
            testID="turn-countdown"
            style={{
                backgroundColor: hurry ? '#dc2626' : 'rgba(17, 24, 39, 0.75)',
                borderRadius: 999,
                paddingHorizontal: 6,
                paddingVertical: 1,
                minWidth: 30,
                alignItems: 'center',
            }}
        >
            <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{seconds}s</Text>
        </View>
    );
}

export default TurnCountdown;
