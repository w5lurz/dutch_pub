import type { PickedUp } from '@dutch-pub/shared';

import i18n from '@/i18n';

import { faceUpLine } from '../logic/faceUpPick';
import { NameLine, TableBanner } from './TableBanner';

type PickUpBannerProps = {
    pickedUp: PickedUp;
    /** Your username: your own pick-up says "You". */
    username?: string;
};

/**
 * Shown to everyone during the pause of a pick-up (`game.pickedUp`, a few seconds; the pile is still
 * on the table, it goes to the hand when the banner goes): who picks up the pile and how many cards,
 * big over the upper part of the table, and the face-up cards taken along. Big pick-ups get the
 * librarian instead (`Librarian`).
 */
export function PickUpBanner({ pickedUp, username }: PickUpBannerProps) {
    const you = pickedUp.username === username;
    const faceUp = faceUpLine(pickedUp.faceUp);
    const cards = i18n.t('game.pickUp.cards', { count: pickedUp.count });
    const plain = you ? i18n.t('game.pickUp.you') : i18n.t('game.pickUp.title', { name: pickedUp.username }).replace(/<\/?n>/g, '');
    return (
        <TableBanner
            title={you ? plain : <NameLine i18nKey="game.pickUp.title" name={pickedUp.username} />}
            subtitle={cards}
            note={faceUp}
            label={[plain, cards, faceUp].filter(Boolean).join(' ')}
        />
    );
}

export default PickUpBanner;
