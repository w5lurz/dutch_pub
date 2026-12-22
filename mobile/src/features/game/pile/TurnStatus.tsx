import { View } from 'react-native';

import { Pill } from '@/components/ui';
import { i18n } from '@/i18n';

import { activeCall, turnMessage, type TurnState } from '../logic/turnMessage';
import { CalledBanner, CallPill, PickUpPill, YourTurnPill } from './TurnPills';

/** Height kept for the turn message: one line of the tallest pill (the call banner). */
const STATUS_HEIGHT = 36;

type TurnStatusProps = TurnState & {
    /** The turn order is reversed (a 6, with the "6 reverses" house rule): a tag beside the turn text. */
    reversed?: boolean;
};

/**
 * Whose turn it is, above the piles (`turnMessage`): a quiet pill, or a louder one for the
 * moments that matter (your turn, an Ace's call, picking up by tap), and a tag while the turn
 * order is reversed.
 */
export function TurnStatus({ reversed = false, ...state }: TurnStatusProps) {
    const { pickedUp, blindMiss, addOn, username, pickUp, turnOf } = state;
    const call = activeCall(state);
    const text = turnMessage(state);
    const calledYou = !!call && call.target === username && call.by !== username;
    const [fill, ink] = blindMiss || pickedUp ? ['bg-red-200', 'text-red-900'] : addOn ? ['bg-green-200', 'text-green-900'] : call ? ['bg-orange-200', 'text-orange-900'] : turnOf === null ? ['bg-green-200', 'text-green-900'] : ['bg-gray-200', 'text-gray-800'];
    // Picking up by tap and your turn have their own pills, unless something more pressing is said.
    const plainTurn = !pickedUp && !blindMiss && !addOn;

    return (
        // One fixed height, whatever is said, so the piles below never move: the messages sit on its
        // bottom edge, and a taller one (a call on two lines) reaches up over the table instead.
        // zIndex: the call banner (pulsing bigger) and the turn pill are drawn over the piles' titles.
        <View style={{ height: STATUS_HEIGHT, justifyContent: 'flex-end', zIndex: 1 }}>
            <View className="flex-row flex-wrap items-center justify-center gap-1.5">
                {calledYou ? (
                    <CalledBanner text={text} />
                ) : call ? (
                    <CallPill text={text} />
                ) : pickUp && plainTurn ? (
                    <PickUpPill text={text} />
                ) : turnOf === null && plainTurn ? (
                    <YourTurnPill text={text} />
                ) : (
                    <Pill
                        testID="turn-pill"
                        accessibilityLiveRegion="polite"
                        className={`rounded-full px-3 py-0.5 ${fill}`}
                        textClassName={`text-sm font-semibold ${ink}`}
                        // A pick-up: the big banner over the table (or the librarian) says it already, so
                        // the pill only keeps its place (the piles don't jump).
                        {...(pickedUp ? { style: { opacity: 0 }, hidden: true } : {})}
                    >
                        {text}
                    </Pill>
                )}
                {reversed ? (
                    <Pill
                        testID="turn-reversed"
                        accessibilityLabel={i18n.t('game.pile.reversedLabel')}
                        icon="↺"
                        className="rounded-full bg-purple-200 px-2 py-0.5"
                        textClassName="text-sm font-semibold text-purple-900"
                    >
                        {i18n.t('game.pile.reversed')}
                    </Pill>
                ) : null}
            </View>
        </View>
    );
}
