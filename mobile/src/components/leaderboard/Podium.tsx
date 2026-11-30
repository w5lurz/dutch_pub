import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Avatar } from '@/components/ui';
import type { LeaderBoardEntry } from './LeaderBoardRow';

/**
 * Each place's step: medal, how much taller than the lowest step it is, and colour. The steps grow
 * with their text (large font settings), so it never touches the bottom. Literal gold / silver /
 * bronze (not the palette, which flips in dark mode and turned silver into dark gray), with dark
 * text on them.
 */
const STEPS: Record<1 | 2 | 3, { medal: string; extra: number; fill: string; edge: string }> = {
    1: { medal: '🥇', extra: 34, fill: '#facc15', edge: '#ca8a04' },
    2: { medal: '🥈', extra: 14, fill: '#d1d5db', edge: '#9ca3af' },
    3: { medal: '🥉', extra: 0, fill: '#fdba74', edge: '#ea580c' },
};

function Place({ entry, place, isYou, onPress }: { entry: LeaderBoardEntry; place: 1 | 2 | 3; isYou: boolean; onPress?: (entry: LeaderBoardEntry) => void }) {
    const { t } = useTranslation();
    const step = STEPS[place];
    const size = place === 1 ? 64 : 52;
    const tappable = !!onPress && !isYou;
    return (
        <Pressable
            accessible
            disabled={!tappable}
            onPress={() => onPress?.(entry)}
            accessibilityRole={tappable ? 'button' : undefined}
            accessibilityHint={tappable ? t('leaderboard.rowHint') : undefined}
            accessibilityLabel={t('leaderboard.rowLabel', { rank: place, name: entry.winner, count: entry.wins, friend: entry.favouriteFriend || '-', latest: '' })}
            className="flex-1 items-center justify-end active:opacity-70"
        >
            <Text className="text-2xl">{step.medal}</Text>
            <View className={`rounded-full border-4 ${isYou ? 'border-green-500' : 'border-transparent'}`}>
                <Avatar username={entry.winner} avatar={entry.winnerAvatar} size={size} />
            </View>
            <Text numberOfLines={1} className="mt-1 max-w-full px-1 text-sm font-bold text-gray-900">
                {entry.winner}
            </Text>
            {isYou ? (
                <View className="rounded-full bg-green-200 px-1.5">
                    <Text className="text-xs font-semibold text-green-900">{t('leaderboard.you')}</Text>
                </View>
            ) : null}
            <View
                style={{ paddingTop: 5 + step.extra / 2, paddingBottom: 5 + step.extra / 2, backgroundColor: step.fill, borderColor: step.edge }}
                className="mt-1 w-full items-center justify-center rounded-t-md border-2 border-b-0"
            >
                <Text style={{ color: '#111827', fontSize: 18, fontWeight: '700' }}>{entry.wins}</Text>
                <Text style={{ color: '#1f2937', fontSize: 12 }}>{t('leaderboard.wins')}</Text>
            </View>
        </Pressable>
    );
}

/**
 * The top three on a podium above the list: first in the middle on the tallest step, second
 * on the left, third on the right (fewer steps with fewer players). Tapping someone else: `onPress`.
 */
export function Podium({ top, username, onPress }: { top: readonly LeaderBoardEntry[]; username?: string; onPress?: (entry: LeaderBoardEntry) => void }) {
    const [first, second, third] = top;
    if (!first) return null;
    return (
        <View testID="podium" className="mb-4 flex-row items-end gap-2 px-2 pt-2">
            {second ? <Place entry={second} place={2} isYou={second.winner === username} onPress={onPress} /> : <View className="flex-1" />}
            <Place entry={first} place={1} isYou={first.winner === username} onPress={onPress} />
            {third ? <Place entry={third} place={3} isYou={third.winner === username} onPress={onPress} /> : <View className="flex-1" />}
        </View>
    );
}

export default Podium;
