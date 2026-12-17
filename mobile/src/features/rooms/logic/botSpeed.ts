import { BOT_SPEEDS, type BotSpeed } from '@dutch-pub/shared';
import { i18n } from '@/i18n';

/**
 * The speeds' names, as keys under `roomSettings.*` in src/i18n/locales. The one list, so the table
 * menu, the room settings and the room card's badge agree.
 */
export const BOT_SPEED_LABEL_KEYS = {
    slow: 'botSlow',
    normal: 'botNormal',
    fast: 'botFast',
} as const satisfies Record<BotSpeed, string>;

/** A bot speed's name in the app's language ("Fast"). */
export const botSpeedLabel = (speed: BotSpeed) => i18n.t(`roomSettings.${BOT_SPEED_LABEL_KEYS[speed]}`);

/** The choices for a segmented control, slowest first (read when shown: the language may change). */
export const botSpeedOptions = () => BOT_SPEEDS.map(speed => ({ value: speed, label: botSpeedLabel(speed) }));

/** The notice everyone at the table gets when the owner changes it during the game ("Bot speed: Fast"). */
/** With the owner's name ("Anna set the bots to Fast"); without it (an older server) just the speed. */
export const botSpeedNotice = (speed: BotSpeed, owner?: string) =>
    owner ? i18n.t('game.menu.botSpeedChangedBy', { owner, speed: botSpeedLabel(speed) }) : i18n.t('game.menu.botSpeedChanged', { speed: botSpeedLabel(speed) });
