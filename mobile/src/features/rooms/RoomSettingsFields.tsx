import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BOT_SPEEDS, type RoomSettings } from '@dutch-pub/shared';

import { ExpandIcon } from '@/components/icons';
import { ChoiceRow, SettingRow, type SegmentedOption } from '@/components/ui';
import i18n from '@/i18n';
import type en from '@/i18n/locales/en';

import { BOT_SPEED_LABEL_KEYS } from './logic/botSpeed';
import type { RoomVisibility } from './hooks/useRooms';

type SettingKey = keyof RoomSettings;
type BooleanSettingKey = { [K in SettingKey]: RoomSettings[K] extends boolean ? K : never }[SettingKey];
type ChoiceSettingKey = { [K in SettingKey]: RoomSettings[K] extends string | number ? K : never }[SettingKey];

/** A text of the room settings (`roomSettings.*` in src/i18n/locales). */
type TextKey = keyof (typeof en)['roomSettings'];
/** An option with the key of its label instead of the label (translated when shown). */
type Option<T extends string | number> = Omit<SegmentedOption<T>, 'label'> & { label: TextKey };

/** Settings are shown in groups: how the cards look, the bots (only with bots at the table), and the house rules. */
type Group = 'look' | 'bots' | 'rules';
type SwitchField = { kind: 'switch'; key: BooleanSettingKey; label: TextKey; description: TextKey; group: Group };
type ChoiceField<K extends ChoiceSettingKey = ChoiceSettingKey> = {
    kind: 'choice';
    group: Group;
    key: K;
    label: TextKey;
    description: TextKey;
    options: readonly Option<RoomSettings[K]>[];
};
export type RoomSettingField = SwitchField | ChoiceField;

const text = (key: TextKey) => i18n.t(`roomSettings.${key}`);
const translated = <T extends string | number>(options: readonly Option<T>[]): SegmentedOption<T>[] => options.map(option => ({ ...option, label: text(option.label) }));

/** The card back colours as shown in the swatches (the red and blue of the card back art). */
const CARD_BACK_OPTIONS: ChoiceField<'cardBack'>['options'] = [
    { value: 'red', label: 'red', swatch: '#b91c1c' },
    { value: 'blue', label: 'blue', swatch: '#1d4ed8' },
];

/** Who can join a room: guests can't join private rooms. */
const VISIBILITY_OPTIONS: readonly Option<RoomVisibility>[] = [
    { label: 'private', value: 'private' },
    { label: 'public', value: 'public' },
];

/** The visibility choices in the app's language. */
export function useVisibilityOptions(): SegmentedOption<RoomVisibility>[] {
    useTranslation();
    return translated(VISIBILITY_OPTIONS);
}

/** Seconds per turn before it is skipped (0: no timer). */
const TURN_TIMER_OPTIONS: ChoiceField<'turnTimer'>['options'] = [
    { value: 0, label: 'off' },
    { value: 15, label: 'seconds15' },
    { value: 30, label: 'seconds30' },
    { value: 60, label: 'minute1' },
];

/** Decks in the game (0: auto, 2 decks with 4 players). */
const DECK_OPTIONS: ChoiceField<'decks'>['options'] = [
    { value: 0, label: 'auto' },
    { value: 1, label: 'one' },
    { value: 2, label: 'two' },
];

/** A player whose app is gone: wait (the turn timer decides) or skip them after a few seconds. */
const AWAY_OPTIONS: ChoiceField<'awayPlayers'>['options'] = [
    { value: 'wait', label: 'awayWait' },
    { value: 'skip', label: 'awaySkip' },
];

/** With no card that fits: pick up the pile at once, or by tapping it. */
const PICK_UP_OPTIONS: ChoiceField<'pickUp'>['options'] = [
    { value: 'auto', label: 'pickUpAuto' },
    { value: 'manual', label: 'pickUpManual' },
];

/** How long the bots think before a move: x1.6, as is, x0.6 (backend/src/bots.js). */
const BOT_SPEED_OPTIONS: ChoiceField<'botSpeed'>['options'] = BOT_SPEEDS.map(value => ({ value, label: BOT_SPEED_LABEL_KEYS[value] }));

/** Every room setting with its copy. A new setting is one line here (a switch, or a choice of a few options). */
export const ROOM_SETTING_FIELDS: readonly RoomSettingField[] = [
    { kind: 'switch', group: 'look', key: 'showCardPowers', label: 'showCardPowers', description: 'showCardPowersDescription' },
    { kind: 'choice', group: 'look', key: 'cardBack', label: 'cardBacks', description: 'cardBacksDescription', options: CARD_BACK_OPTIONS },
    { kind: 'choice', group: 'bots', key: 'botSpeed', label: 'botSpeed', description: 'botSpeedDescription', options: BOT_SPEED_OPTIONS },
    { kind: 'choice', group: 'rules', key: 'turnTimer', label: 'turnTimer', description: 'turnTimerDescription', options: TURN_TIMER_OPTIONS },
    { kind: 'choice', group: 'rules', key: 'awayPlayers', label: 'awayPlayers', description: 'awayPlayersDescription', options: AWAY_OPTIONS },
    { kind: 'choice', group: 'rules', key: 'pickUp', label: 'pickUp', description: 'pickUpDescription', options: PICK_UP_OPTIONS },
    { kind: 'switch', group: 'rules', key: 'nineOnMagic', label: 'nineOnMagic', description: 'nineOnMagicDescription' },
    { kind: 'switch', group: 'rules', key: 'sixReverses', label: 'sixReverses', description: 'sixReversesDescription' },
    { kind: 'choice', group: 'rules', key: 'decks', label: 'decks', description: 'decksDescription', options: DECK_OPTIONS },
];

export type RoomSettingsFieldsProps = {
    value: RoomSettings;
    /** Called with the one setting that changed. */
    onChange: (change: Partial<RoomSettings>) => void;
    /** Read-only (for players who don't own the room, or once the game started). */
    disabled?: boolean;
    /** Bots sit at the table: their settings show too (a new room has none yet). */
    hasBots?: boolean;
    /**
     * Only bots and one person sit at the table: the turn timer says it holds only for the bots
     * (the server doesn't time someone alone with bots, `timerAppliesTo` in backend/src/game.js).
     */
    onlyBots?: boolean;
};

/** A setting shown read-only: its label, and its value as text (players who don't own the room). */
export function ReadOnlySetting({ label, value }: { label: string; value: string }) {
    return (
        <View accessible accessibilityLabel={`${label}: ${value}`} className="min-h-10 flex-row items-center justify-between gap-3 py-1">
            <Text className="flex-1 text-base text-gray-900">{label}</Text>
            <Text className="text-base font-semibold text-gray-900">{value}</Text>
        </View>
    );
}

const GROUP_TITLES: Record<Group, TextKey> = { look: 'groupLook', bots: 'groupBots', rules: 'groupRules' };

/**
 * The room settings in two groups (look, house rules): switches and choices for the owner
 * (create-room modal, room settings sheet), plain "label: value" rows when `disabled`. The bots' group
 * only `hasBots` (nobody asks how fast the bots are at a table without any).
 */
export function RoomSettingsFields({ value, onChange, disabled = false, hasBots = false, onlyBots = false }: RoomSettingsFieldsProps) {
    const { t } = useTranslation(); // also re-renders when the language changes
    // The house rules are closed until opened (most games use the defaults); read-only, all show.
    const [rulesOpen, setRulesOpen] = useState(false);
    const fields = hasBots ? ROOM_SETTING_FIELDS : ROOM_SETTING_FIELDS.filter(field => field.group !== 'bots');
    return (
        <View className="gap-1">
            {fields.map((field, i) => {
                const firstOfGroup = i === 0 || fields[i - 1].group !== field.group;
                const collapsible = !disabled && field.group === 'rules';
                const title = text(GROUP_TITLES[field.group]);
                return (
                <View key={field.key}>
                    {firstOfGroup && collapsible ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ expanded: rulesOpen }}
                            accessibilityLabel={title}
                            accessibilityHint={t('home.toggleHint')}
                            onPress={() => setRulesOpen(open => !open)}
                            testID="house-rules-toggle"
                            className="mt-3 flex-row items-center justify-between rounded-md py-1 active:opacity-60"
                        >
                            <Text className="text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</Text>
                            <ExpandIcon open={rulesOpen} />
                        </Pressable>
                    ) : firstOfGroup ? (
                        <Text accessibilityRole="header" className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                            {title}
                        </Text>
                    ) : null}
                    {collapsible && !rulesOpen ? null : disabled ? (
                        <ReadOnlySetting
                            label={text(field.label)}
                            value={field.kind === 'switch' ? text(value[field.key] ? 'on' : 'off') : optionLabel(field.key, value[field.key])}
                        />
                    ) : field.kind === 'switch' ? (
                    <SettingRow
                        key={field.key}
                        label={text(field.label)}
                        description={text(field.description)}
                        value={value[field.key]}
                        onValueChange={next => onChange({ [field.key]: next })}
                        disabled={disabled}
                    />
                ) : (
                    <ChoiceRow
                        key={field.key}
                        label={text(field.label)}
                        description={text(onlyBots && field.key === 'turnTimer' ? 'turnTimerOnlyBots' : field.description)}
                        options={translated<string | number>(field.options)}
                        value={value[field.key]}
                        onChange={next => onChange({ [field.key]: next })}
                        disabled={disabled}
                    />
                    )}
                </View>
                );
            })}
        </View>
    );
}

const optionLabel = (key: ChoiceSettingKey, value: string | number) => {
    const field = ROOM_SETTING_FIELDS.find(candidate => candidate.key === key);
    const option = field?.kind === 'choice' ? field.options.find(candidate => candidate.value === value) : undefined;
    return option ? text(option.label) : String(value);
};

/** Short read-only summary, e.g. "Card powers shown · Red backs · 30s turns". */
export const describeRoomSettings = (settings: RoomSettings) =>
    [
        text(settings.showCardPowers ? 'summaryPowersShown' : 'summaryPowersHidden'),
        i18n.t('roomSettings.summaryBacks', { colour: optionLabel('cardBack', settings.cardBack) }),
        settings.turnTimer > 0 ? i18n.t('roomSettings.summaryTurns', { time: optionLabel('turnTimer', settings.turnTimer) }) : text('summaryNoTimer'),
        // House rules only when they differ from the base game.
        ...(settings.nineOnMagic ? [] : [text('summaryNoNineOnMagic')]),
        ...(settings.sixReverses ? [text('sixReverses')] : []),
        ...(settings.decks ? [i18n.t('roomSettings.summaryDecks', { count: settings.decks })] : []),
        ...(settings.awayPlayers === 'skip' ? [text('summaryAwaySkip')] : []),
        ...(settings.pickUp === 'auto' ? [text('summaryPickUpAuto')] : []),
    ].join(' · ');

export default RoomSettingsFields;
