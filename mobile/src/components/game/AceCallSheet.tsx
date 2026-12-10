import { Pressable, ScrollView, Text, useWindowDimensions } from 'react-native';
import i18n from '@/i18n';

import { Avatar, BottomSheet, Button } from '@/components/ui';

export type AceCallSheetProps = {
    visible: boolean;
    /** The other players, in seat order. */
    players: readonly string[];
    /** Chosen avatars by name (null / missing: generated from the name). */
    avatars?: Record<string, string | null | undefined>;
    /** The player who must lay a magic card next. */
    onCall: (player: string) => void;
    /** Closed without choosing: the Ace isn't laid (it goes back to your hand); `blind`: the next player is called. */
    onCancel: () => void;
    /** The Ace was a face-down card, already on the pile: it can't go back, so no "Keep the Ace". */
    blind?: boolean;
};

/** From this many other players (5+ at the table) the names stand in two columns. */
const TWO_COLUMNS_FROM = 4;

/**
 * After an Ace ("Call Next") is dropped on the pile, or turned up from a face-down card (`blind`):
 * pick the player who must lay a magic card (or pick up the pile). Play then goes on from them. With many players the names stand in two
 * columns and scroll when the window is short (a phone turned sideways).
 */
export function AceCallSheet({ visible, players, avatars, onCall, onCancel, blind = false }: AceCallSheetProps) {
    const { height } = useWindowDimensions();
    const twoColumns = players.length >= TWO_COLUMNS_FROM;
    const cancelLabel = i18n.t(blind ? 'game.ace.callNext' : 'game.ace.keep');
    return (
        <BottomSheet visible={visible} title={i18n.t(blind ? 'game.ace.blindTitle' : 'game.ace.title')} onClose={onCancel} closeLabel={cancelLabel}>
            <Text className="text-sm text-gray-700">{i18n.t('game.ace.text')}</Text>
            <ScrollView
                style={{ maxHeight: Math.round(height * 0.45), flexGrow: 0 }}
                contentContainerClassName={twoColumns ? 'flex-row flex-wrap justify-between gap-y-2' : 'gap-2'}
            >
                {players.map(player => (
                    <Pressable
                        key={player}
                        accessibilityRole="button"
                        accessibilityLabel={i18n.t('game.ace.callLabel', { name: player })}
                        testID={`call-${player}`}
                        onPress={() => onCall(player)}
                        className="min-h-12 flex-row items-center gap-3 rounded-md border border-gray-300 bg-gray-50 px-3 py-2 active:bg-gray-200"
                        style={twoColumns ? { width: '48.5%' } : undefined}
                    >
                        <Avatar username={player} avatar={avatars?.[player]} size={32} />
                        <Text numberOfLines={1} className="flex-1 text-base font-semibold text-gray-900">
                            {player}
                        </Text>
                    </Pressable>
                ))}
            </ScrollView>
            <Button label={cancelLabel} variant="gray" onPress={onCancel} />
        </BottomSheet>
    );
}

export default AceCallSheet;
