import { Image, Text, View } from 'react-native';
import type { CardBackId, TCard } from '@dutch-pub/shared';

import { CARD_ASPECT, CardBackArt, CardFaceArt } from '@/components/cards';

import type { TableSkin } from './data/tableSkins';

/** The store's preview size (a phone held upright, small). */
export const PREVIEW_WIDTH = 132;
export const PREVIEW_HEIGHT = 176;
const CARD_WIDTH = 34;
const CARD_HEIGHT = Math.round(CARD_WIDTH * CARD_ASPECT);

const SEVEN: TCard = { name: '7', value: 7, color: 'hearts' };

/**
 * A small table in a skin, by day, with cards on it (two backs, a face) and a name on its label
 * pill: how the table will look, text included. The backs are `back`, the one chosen in the store,
 * as at the table; without one a red and a blue (the room's colours, either may be on the table).
 * Decoration: hidden from screen readers (the tile says what it is).
 */
export function TablePreview({ skin, name, back }: { skin: TableSkin; name: string; back?: CardBackId | null }) {
    const day = skin.modes.day;
    return (
        <View
            style={{ width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT, backgroundColor: skin.tones[0] }}
            className="items-center justify-between overflow-hidden rounded-lg pb-3 pt-10"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            <Image
                source={skin.background.portrait}
                resizeMode={skin.background.fit}
                style={{ position: 'absolute', left: 0, top: 0, width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT }}
            />
            {/* A name on the table's label pill, in its name colour (light text on a dark table); below the
                tile's chosen/locked badge, which would cover it. */}
            <Text numberOfLines={1} className="text-xs font-semibold" style={[day.labelStyle, { color: day.nameColors.other }]}>
                {name}
            </Text>
            <View className="flex-row gap-1.5">
                <View style={{ boxShadow: day.cardShadow, borderRadius: 4 }}>
                    <CardBackArt width={CARD_WIDTH} height={CARD_HEIGHT} back={back ?? 'red'} />
                </View>
                <View style={{ boxShadow: day.cardShadow, borderRadius: 4 }}>
                    <CardFaceArt card={SEVEN} width={CARD_WIDTH} height={CARD_HEIGHT} showStamp={false} />
                </View>
                <View style={{ boxShadow: day.cardShadow, borderRadius: 4 }}>
                    <CardBackArt width={CARD_WIDTH} height={CARD_HEIGHT} back={back ?? 'blue'} />
                </View>
            </View>
        </View>
    );
}

/** A card back, big enough to see its pattern; with `second`, a second back behind it (e.g. "same as the table"). */
export function BackPreview({ back, second }: { back: CardBackId; second?: CardBackId }) {
    const width = 62;
    const height = Math.round(width * CARD_ASPECT);
    return (
        <View
            style={{ width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT }}
            className="items-center justify-center rounded-lg bg-gray-100"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
        >
            {second ? (
                <View style={{ position: 'absolute', transform: [{ translateX: 14 }, { translateY: -8 }, { rotate: '10deg' }] }}>
                    <CardBackArt width={width} height={height} back={second} />
                </View>
            ) : null}
            <View style={{ transform: second ? [{ translateX: -10 }, { rotate: '-6deg' }] : undefined }}>
                <CardBackArt width={width} height={height} back={back} />
            </View>
        </View>
    );
}
