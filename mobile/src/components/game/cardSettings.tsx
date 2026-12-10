import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { DEFAULT_ROOM_SETTINGS, isCardBackId, type CardBackId, type RoomSettings } from '@dutch-pub/shared';

/**
 * How cards look at this table: the room's special-card stamps, and the back to draw. The back
 * is the room's (deck, piles), or inside a seat the seat owner's own (`SeatCardBack`).
 */
export type CardSettings = Pick<RoomSettings, 'showCardPowers'> & { cardBack: CardBackId };

const DEFAULTS: CardSettings = { showCardPowers: DEFAULT_ROOM_SETTINGS.showCardPowers, cardBack: DEFAULT_ROOM_SETTINGS.cardBack };

const CardSettingsContext = createContext<CardSettings>(DEFAULTS);

/** Provides the room's card settings to every `PlayingCard` below (the game table). */
export function CardSettingsProvider({ settings, children }: { settings?: Partial<CardSettings>; children: ReactNode }) {
    const showCardPowers = settings?.showCardPowers ?? DEFAULTS.showCardPowers;
    // An unknown back (a newer server's room setting): the default.
    const cardBack = isCardBackId(settings?.cardBack) ? settings.cardBack : DEFAULTS.cardBack;
    const value = useMemo(() => ({ showCardPowers, cardBack }), [showCardPowers, cardBack]);
    return <CardSettingsContext.Provider value={value}>{children}</CardSettingsContext.Provider>;
}

/**
 * A player's own card back for everything below (their seat: hand fan and face-down table
 * cards), shown to everyone. Drawn by seat, never by card: a card that changes hands takes its
 * new holder's back, so a back never tells which card it is. Without a known back of their own
 * (none chosen, a guest, a bot, an older server or app) the room's back stays.
 */
export function SeatCardBack({ back, children }: { back?: string | null; children: ReactNode }) {
    const room = useContext(CardSettingsContext);
    const own = isCardBackId(back) ? back : null;
    const value = useMemo(() => (own && own !== room.cardBack ? { ...room, cardBack: own } : room), [own, room]);
    return <CardSettingsContext.Provider value={value}>{children}</CardSettingsContext.Provider>;
}

/** The current card settings (the room defaults outside a provider, e.g. in component tests). */
export function useCardSettings(): CardSettings {
    return useContext(CardSettingsContext);
}
