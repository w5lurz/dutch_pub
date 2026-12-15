import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { DEFAULT_ROOM_SETTINGS, isCardBackId, type CardBackId, type RoomSettings } from '@dutch-pub/shared';

import { useChosenCardBack } from '@/features/looks';

/**
 * How cards look at this table: the room's special-card stamps, and the back drawn on every
 * face-down card on this device (`tableCardBack`).
 */
export type CardSettings = Pick<RoomSettings, 'showCardPowers'> & { cardBack: CardBackId };

const DEFAULTS: CardSettings = { showCardPowers: DEFAULT_ROOM_SETTINGS.showCardPowers, cardBack: DEFAULT_ROOM_SETTINGS.cardBack };

const CardSettingsContext = createContext<CardSettings>(DEFAULTS);

/**
 * The back for every face-down card on this device: everyone's hands and table cards, the deck,
 * the piles. A purely local preference (each player sees their own choice on every card, so a back
 * never tells whose card it is): the back chosen in the Looks store, or without one the room's
 * colour (the owner's choice for players who haven't picked a back). An unknown id (a newer app's
 * or server's) is skipped the same way, down to the default red.
 */
export function tableCardBack(chosen: unknown, room: unknown): CardBackId {
    if (isCardBackId(chosen)) return chosen;
    return isCardBackId(room) ? room : DEFAULTS.cardBack;
}

/**
 * `tableCardBack` with this player's choice from the Looks store. `chosen` replaces that choice
 * (previews: the dev table); undefined keeps it.
 */
export function useTableCardBack(room: unknown, chosen?: CardBackId | null): CardBackId {
    const own = useChosenCardBack();
    return tableCardBack(chosen === undefined ? own : chosen, room);
}

/**
 * Provides the card settings to every `PlayingCard` below (the game table): the room's
 * (`settings`, its `cardBack` the room colour) with this player's own back over it.
 * `chosenBack`: see `useTableCardBack`.
 */
export function CardSettingsProvider({
    settings,
    chosenBack,
    children,
}: {
    settings?: Partial<CardSettings>;
    chosenBack?: CardBackId | null;
    children: ReactNode;
}) {
    const showCardPowers = settings?.showCardPowers ?? DEFAULTS.showCardPowers;
    const cardBack = useTableCardBack(settings?.cardBack, chosenBack);
    const value = useMemo(() => ({ showCardPowers, cardBack }), [showCardPowers, cardBack]);
    return <CardSettingsContext.Provider value={value}>{children}</CardSettingsContext.Provider>;
}

/** The current card settings (the room defaults outside a provider, e.g. in component tests). */
export function useCardSettings(): CardSettings {
    return useContext(CardSettingsContext);
}
