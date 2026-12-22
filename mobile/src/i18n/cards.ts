import { t } from 'i18next';
import { specialCardId, type TCard } from '@dutch-pub/shared';

// Card names come from the server in English ("Clear all", "J", "7"). The special cards
// (`SPECIAL_CARDS` in packages/shared) get a name in the app's language, under their id;
// numbers and J / Q / K stay as printed on the card. The 9 is still "You lose" on the wire,
// but players see it as "Gotcha" ("Szívatós"): it is a nasty card, not a magic one.

/** The card's name in the app's language ("Clear all", "Alles weg", "7"). */
export function cardName(card: Pick<TCard, 'name'>): string {
    const key = specialCardId(card.name);
    return key ? t(`cards.names.${key}`) : card.name;
}

/** The short form of a special card's name for small card stamps ("CLEAR"), or undefined. */
export function shortCardName(card: Pick<TCard, 'name'>): string | undefined {
    const key = specialCardId(card.name);
    return key ? t(`cards.short.${key}`) : undefined;
}

/** The suit's name in the app's language. */
export function suitName(color: string): string {
    return ['clubs', 'diamonds', 'hearts', 'spades'].includes(color) ? t(`cards.suits.${color as 'clubs'}`) : color;
}
