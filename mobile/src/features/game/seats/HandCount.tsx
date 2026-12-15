import { StyleSheet, Text, View } from 'react-native';

import i18n from '@/i18n';

import { useCardSize, type CardSize } from '../hooks/useCardSize';
import { PlayingCard } from '../cards/PlayingCard';

/**
 * A small seat's hand (5+ players): one card back with the number of cards on it, instead of a
 * fan (there is no room for one). Faded with no cards.
 */
export function HandCount({ count, size }: { count: number; size: CardSize }) {
    const { height } = useCardSize(size);
    return (
        <View accessible accessibilityLabel={i18n.t('game.cardsInHand', { count })} style={{ opacity: count === 0 ? 0.45 : 1 }}>
            <PlayingCard faceDown size={size} decorative />
            <View pointerEvents="none" style={StyleSheet.absoluteFill} className="items-center justify-center">
                <Text
                    testID="hand-count"
                    style={{
                        color: '#ffffff',
                        fontWeight: '800',
                        fontSize: Math.max(11, Math.round(height * 0.38)),
                        textShadowColor: 'rgba(0, 0, 0, 0.8)',
                        textShadowRadius: 3,
                    }}
                >
                    {count}
                </Text>
            </View>
        </View>
    );
}

export default HandCount;
