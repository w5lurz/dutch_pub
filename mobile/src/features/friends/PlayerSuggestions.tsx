import { Pressable, Text, View, type StyleProp, type ViewStyle, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FriendRequest } from '@dutch-pub/shared';

import { Avatar } from '@/components/ui';

export type PlayerSuggestionsProps = {
    players: FriendRequest[];
    /** The players answer the current text: with none, "No players found". */
    settled: boolean;
    /** What was typed: its part of each name is bold. */
    query: string;
    /** A player tapped: their name goes into the field. */
    onPick: (username: string) => void;
    /** Where it floats (absolute, under the field), and its size for the caller. */
    style?: StyleProp<ViewStyle>;
    onLayout?: (event: LayoutChangeEvent) => void;
};

/** `name` with the first match of `query` (any case) bold. */
function Highlighted({ name, query }: { name: string; query: string }) {
    const at = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
    if (at < 0) return <Text className="text-base text-gray-900">{name}</Text>;
    return (
        <Text numberOfLines={1} className="shrink text-base text-gray-900">
            {name.slice(0, at)}
            <Text className="font-bold">{name.slice(at, at + query.length)}</Text>
            {name.slice(at + query.length)}
        </Text>
    );
}

/**
 * The Add friend field's dropdown (`usePlayerSearch`): floats over what is below it (the caller
 * places it, absolute), with a shadow; tap a player to fill in the name. Rows are 48dp high (a
 * comfortable touch target), the typed part of each name bold. Nothing until the first answer.
 */
export function PlayerSuggestions({ players, settled, query, onPick, style, onLayout }: PlayerSuggestionsProps) {
    const { t } = useTranslation();
    if (players.length === 0 && !settled) return null;
    return (
        <View
            testID="player-suggestions"
            accessibilityRole="list"
            onLayout={onLayout}
            className="overflow-hidden rounded-lg border border-gray-300 bg-white"
            style={[{ elevation: 8, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }, style]}
        >
            {players.length === 0 ? (
                <Text className="px-3 py-3 text-base text-gray-600">{t('friends.noMatches')}</Text>
            ) : (
                players.map((player, i) => (
                    <Pressable
                        key={player.username}
                        accessibilityRole="button"
                        accessibilityLabel={t('friends.pick', { name: player.username })}
                        onPress={() => onPick(player.username)}
                        className={`min-h-12 flex-row items-center gap-3 px-3 py-1.5 active:bg-gray-100 ${i > 0 ? 'border-t border-gray-200' : ''}`}
                    >
                        <Avatar username={player.username} avatar={player.avatar} size={32} />
                        <Highlighted name={player.username} query={query.trim()} />
                    </Pressable>
                ))
            )}
        </View>
    );
}

export default PlayerSuggestions;
