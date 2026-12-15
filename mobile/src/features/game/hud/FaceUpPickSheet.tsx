import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import type { Cards } from '@dutch-pub/shared';

import i18n from '@/i18n';
import { cardName } from '@/i18n/cards';
import { BottomSheet, Button } from '@/components/ui';

import { useCardSize } from '../hooks/useCardSize';
import { PlayingCard } from '../cards/PlayingCard';

export type FaceUpPickSheetProps = {
    visible: boolean;
    /** Your face-up cards by value, the weakest first (`faceUpChoice`). */
    groups: readonly Cards[];
    /** The face-up cards you take along with the pile: one or more of one value. */
    onPick: (cards: Cards) => void;
    /** Closed without choosing: back to the table (a tap on the pile opens it again; the turn timer takes the default). */
    onClose: () => void;
};

/** Copies of one value overlap by this share of a card's width. */
const OVERLAP = 0.55;

/**
 * Your hand is empty and none of your face-up cards fits: with the pile you take the face-up card
 * you would have played. Tap it; a value you have several of is chosen first, then "Take one" or
 * "Take both / all". With a single value (e.g. two Queens) it is chosen already.
 */
export function FaceUpPickSheet({ visible, groups, onPick, onClose }: FaceUpPickSheetProps) {
    const { height } = useWindowDimensions();
    const { width: cardWidth } = useCardSize('sm');
    const [chosenValue, setChosenValue] = useState<number | null>(null);
    // A single value has nothing to choose between: only how many.
    const chosen = groups.length === 1 ? groups[0] : (groups.find(group => group[0].value === chosenValue) ?? null);
    const tapGroup = (group: Cards) => {
        if (group.length === 1) onPick(group);
        else setChosenValue(group[0].value);
    };
    return (
        <BottomSheet visible={visible} title={i18n.t('game.faceUpPick.title')} onClose={onClose}>
            <Text className="text-sm text-gray-700">{i18n.t('game.faceUpPick.text')}</Text>
            <ScrollView style={{ maxHeight: Math.round(height * 0.4), flexGrow: 0 }} contentContainerClassName="flex-row flex-wrap justify-center gap-3 py-2">
                {groups.map(group => {
                    const selected = chosen === group;
                    const card = cardName(group[0]);
                    return (
                        <Pressable
                            key={group[0].value}
                            accessibilityRole="button"
                            accessibilityLabel={group.length === 1 ? i18n.t('game.faceUpPick.pickLabel', { card }) : i18n.t('game.faceUpPick.groupLabel', { count: group.length, card })}
                            accessibilityState={{ selected }}
                            testID={`face-up-pick-${group[0].value}`}
                            onPress={() => tapGroup(group)}
                            className={`flex-row rounded-lg border-2 p-1 active:opacity-70 ${selected ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}
                        >
                            {group.map((own, i) => (
                                <PlayingCard
                                    key={`${own.value}-${own.color}-${i}`}
                                    card={own}
                                    size="sm"
                                    decorative
                                    style={i > 0 ? { marginLeft: -Math.round(cardWidth * OVERLAP) } : undefined}
                                />
                            ))}
                        </Pressable>
                    );
                })}
            </ScrollView>
            {chosen && chosen.length > 1 ? (
                <View className="flex-row gap-3">
                    <Button label={i18n.t('game.faceUpPick.takeOne')} variant="gray" className="flex-1" testID="face-up-take-one" onPress={() => onPick([chosen[0]])} />
                    <Button
                        label={chosen.length === 2 ? i18n.t('game.faceUpPick.takeBoth') : i18n.t('game.faceUpPick.takeAll', { count: chosen.length })}
                        className="flex-1"
                        testID="face-up-take-all"
                        onPress={() => onPick(chosen)}
                    />
                </View>
            ) : null}
        </BottomSheet>
    );
}

export default FaceUpPickSheet;
