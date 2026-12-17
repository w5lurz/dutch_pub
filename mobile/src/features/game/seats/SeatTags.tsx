import { View } from 'react-native';

import { Pill } from '@/components/ui';
import { i18n } from '@/i18n';

import { CALLED_RISE } from './seatConstants';

/** The seat tags' shape and text: small and bold, a slightly rounded box. */
const TAG_STYLE = { borderRadius: 8, paddingHorizontal: 6 } as const;
const TAG_TEXT = { fontSize: 11, fontWeight: '800' } as const;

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
            <Pill
                testID="called-tag"
                hidden
                numberOfLines={1}
                icon="📣"
                colors={{ background: '#f59e0b', border: '#fef3c7', text: '#451a03' }}
                // A thin edge (the pill's default border is 2dp).
                style={[TAG_STYLE, { borderWidth: 1 }]}
                textStyle={TAG_TEXT}
            >
                {i18n.t('game.seat.called')}
            </Pill>
        </View>
    );
}

/** Under the name of a player whose app isn't connected (`Opponent.away`): not at the table now. */
export function AwayTag() {
    return (
        <Pill
            testID="away-tag"
            hidden
            icon="📴"
            colors={{ background: '#4b5563', text: '#ffffff' }}
            style={[TAG_STYLE, { paddingVertical: 1 }]}
            textStyle={TAG_TEXT}
        >
            {i18n.t('game.seat.away')}
        </Pill>
    );
}
