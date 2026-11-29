import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { FriendRequest } from '@dutch-pub/shared';

import { FriendRow } from './FriendRow';

export type PlayerSuggestionsProps = {
    players: FriendRequest[];
    /** The players answer the current text: with none, "No players found". */
    settled: boolean;
    /** A player tapped: their name goes into the field. */
    onPick: (username: string) => void;
};

/** Under the Add friend field while it is in use: players to add (`usePlayerSearch`), tap one to fill in the name. */
export function PlayerSuggestions({ players, settled, onPick }: PlayerSuggestionsProps) {
    const { t } = useTranslation();
    if (players.length === 0 && !settled) return null;
    return (
        <View testID="player-suggestions" className="rounded-md border border-gray-300 bg-gray-50 px-3 py-1">
            {players.length === 0 ? (
                <Text className="py-2 text-base text-gray-600">{t('friends.noMatches')}</Text>
            ) : (
                players.map(player => (
                    <FriendRow
                        key={player.username}
                        username={player.username}
                        avatar={player.avatar}
                        onPress={() => onPick(player.username)}
                        pressLabel={t('friends.pick', { name: player.username })}
                    />
                ))
            )}
        </View>
    );
}

export default PlayerSuggestions;
