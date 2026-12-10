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
     * How it is drawn (`CardBackArt`): the diamond lattice in two colours (a small SVG), or a
     * picture with the whole card in it (one bitmap shared by every card: detail without cost).
     */
    art: { kind: 'lattice'; field: string; line: string } | { kind: 'image'; source: ImageSourcePropType };
    /** Its main colour (a swatch, the contrast checks). */
    swatch: string;
};

const lattice = (id: keyof typeof BACK_COLORS): CardBackLook => ({
    id,
    nameKey: `looks.backs.${id}`,
    art: { kind: 'lattice', ...BACK_COLORS[id] },
    swatch: BACK_COLORS[id].field,
});

export const CARD_BACKS: Record<CardBackId, CardBackLook> = {
    red: lattice('red'),
    blue: lattice('blue'),
    green: lattice('green'),
    charcoal: lattice('charcoal'),
    // The app's lettering in an oval on slate (scripts/generate-looks.mjs).
    hollandPub: {
        id: 'hollandPub',
        nameKey: 'looks.backs.hollandPub',
        art: { kind: 'image', source: require('../../../assets/images/looks/back-holland-pub.png') },
        swatch: '#374151',
    },
};

/** The back for `id`; an unknown id (a newer app's, a removed one) or none: the default (red). */
export function cardBackFor(id: unknown): CardBackLook {
    return CARD_BACKS[isCardBackId(id) ? id : DEFAULT_CARD_BACK];
}

/** Every back, in the registry's order (the store's order). */
export const CARD_BACK_LIST: readonly CardBackLook[] = CARD_BACK_IDS.map(id => CARD_BACKS[id]);
