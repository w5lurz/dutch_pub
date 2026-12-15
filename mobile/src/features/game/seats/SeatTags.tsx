import { Text, View } from 'react-native';

import i18n from '@/i18n';

import { CALLED_RISE } from './seatConstants';

/**
 * Over a called player's avatar row, centred: everyone waits for them (a magic card or a pick-up).
 * Laid over the seat rather than under the name: the tag shows only while they are on turn, and a
 * seat must keep its size, or the seats around it move. The last child of the row, so it is drawn
 * over the name. Literal colours, the same on the day and the night table, like the called player's
 * own banner, with a light edge that sets it off from the amber glow. The seat's accessibility
 * label says it already.
 */
export function CalledTag() {
    return (
        // Wider than the row (left / right below 0), so a long label ("📣 Aufgerufen") stays on one line, centred.
        <View testID="called-tag-spot" pointerEvents="none" style={{ position: 'absolute', top: -CALLED_RISE, left: -60, right: -60, alignItems: 'center' }}>
            <Text
                testID="called-tag"
                numberOfLines={1}
                importantForAccessibility="no"
                accessibilityElementsHidden
                style={{ backgroundColor: '#f59e0b', borderColor: '#fef3c7', borderWidth: 1, color: '#451a03', fontSize: 11, fontWeight: '800', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6 }}
            >
                {`📣 ${i18n.t('game.seat.called')}`}
            </Text>
        </View>
    );
}

/** Under the name of a player whose app isn't connected (`Opponent.away`): not at the table now. */
export function AwayTag() {
    return (
        <Text
            testID="away-tag"
            importantForAccessibility="no"
            accessibilityElementsHidden
            style={{ backgroundColor: '#4b5563', color: '#ffffff', fontSize: 11, fontWeight: '800', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 1 }}
        >
            {`📴 ${i18n.t('game.seat.away')}`}
        </Text>
    );
}
