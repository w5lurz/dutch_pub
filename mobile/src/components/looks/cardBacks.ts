import type { ImageSourcePropType } from 'react-native';
import { CARD_BACK_IDS, isCardBackId, type CardBackId } from '@dutch-pub/shared';

import { BACK_COLORS } from '@/components/cards/palette';

/** The back every card falls back to (also the room's default deck colour). */
export const DEFAULT_CARD_BACK: CardBackId = 'red';

export type CardBackLook = {
    id: CardBackId;
    /** i18n key of its name. */
    nameKey: `looks.backs.${CardBackId}`;
    /**
     * How it is drawn (`CardBackArt`): a picture with the whole card in it, border included
     * (scripts/generate-looks.mjs). One bitmap shared by every card: an 8-player table draws up
     * to ~100 backs, and an SVG pattern per card was slow on low-end phones. `burnt`: the same
     * back pale grey, for the burnt heap (made by the same script from this one).
     */
    art: { kind: 'image'; source: ImageSourcePropType; burnt: ImageSourcePropType };
    /** Its main colour (a swatch, the contrast checks). */
    swatch: string;
};

/** A classic diamond-lattice back, drawn in `BACK_COLORS[id]` by the script (back-<id>.png, back-<id>-burnt.png). */
const lattice = (id: keyof typeof BACK_COLORS, source: ImageSourcePropType, burnt: ImageSourcePropType): CardBackLook => ({
    id,
    nameKey: `looks.backs.${id}`,
    art: { kind: 'image', source, burnt },
    swatch: BACK_COLORS[id].field,
});

// Metro needs each require() with a literal path.
export const CARD_BACKS: Record<CardBackId, CardBackLook> = {
    red: lattice('red', require('../../../assets/images/looks/back-red.png'), require('../../../assets/images/looks/back-red-burnt.png')),
    blue: lattice('blue', require('../../../assets/images/looks/back-blue.png'), require('../../../assets/images/looks/back-blue-burnt.png')),
    green: lattice('green', require('../../../assets/images/looks/back-green.png'), require('../../../assets/images/looks/back-green-burnt.png')),
    charcoal: lattice('charcoal', require('../../../assets/images/looks/back-charcoal.png'), require('../../../assets/images/looks/back-charcoal-burnt.png')),
    // The app's lettering in an oval on slate (scripts/generate-looks.mjs).
    hollandPub: {
        id: 'hollandPub',
        nameKey: 'looks.backs.hollandPub',
        art: {
            kind: 'image',
            source: require('../../../assets/images/looks/back-holland-pub.png'),
            burnt: require('../../../assets/images/looks/back-holland-pub-burnt.png'),
        },
        swatch: '#374151',
    },
};

/** The back for `id`; an unknown id (a newer app's, a removed one) or none: the default (red). */
export function cardBackFor(id: unknown): CardBackLook {
    return CARD_BACKS[isCardBackId(id) ? id : DEFAULT_CARD_BACK];
}

/** Every back, in the registry's order (the store's order). */
export const CARD_BACK_LIST: readonly CardBackLook[] = CARD_BACK_IDS.map(id => CARD_BACKS[id]);
