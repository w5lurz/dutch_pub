import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
    backItem,
    CARD_BACK_UNLOCKS,
    inSeason,
    isUnlocked,
    TABLE_SKIN_UNLOCKS,
    tableItem,
    unlockProgress,
    type LookItemId,
    type LooksState,
    type LooksUpdate,
    type UnlockRule,
} from '@dutch-pub/shared';

import { Button } from '@/components/ui';
import { useTheme } from '@/lib/theme';
import { useAppDispatch, useAppSelector } from '@/store';
import { showToast } from '@/lib/toast';
import { CARD_BACK_LIST } from '@/components/cards/cardBacks';

import { chooseLooks, loadLooks } from './hooks/useLooks';
import { previewLooks, unlockedOf, useLooksSnapshot } from './looksState';
import { BackPreview, TablePreview } from './LookPreviews';
import { LookTile } from './LookTile';
import { TABLE_SKIN_LIST } from './data/tableSkins';
import { lookGroup, sortLooks } from './logic/lookOrder';

/** Who is looking: a player with an account, a guest, or anyone while the server can't tell. */
export type LooksViewer = 'account' | 'guest' | 'unsupported' | 'unknown';

type Access = {
    /** Shown in the store (a seasonal look out of its season is only shown once earned). */
    shown: boolean;
    unlocked: boolean;
    /** Why it is locked, in words (with the progress toward it). */
    reason?: string;
    /** A paid look that is free now, only because every look is (the closed test). */
    paidFree?: boolean;
    /** The same for a look that needs games. */
    testFree?: boolean;
};

/** What the store says about the look `item` with `rule` for this viewer. */
function useAccess(viewer: LooksViewer, state: LooksState | null) {
    const { t } = useTranslation();
    return (item: LookItemId, rule: UnlockRule, unlocked: boolean): Access => {
        if (rule === 'default') return { shown: true, unlocked: true };
        // An older server has no looks: only the defaults, nothing about unlocking.
        if (viewer === 'unsupported') return { shown: false, unlocked: false };
        // The player's for good: a normal look, whatever its rule, also out of its season.
        if (viewer === 'account' && unlocked && state?.owned?.includes(item)) return { shown: true, unlocked: true };
        const paidFree = rule === 'paid' && !!state?.paidFree;
        // `allFree` is missing from a server older than the switch (then only paid looks can be free).
        // A look already earned by its own rule is the player's for good: no "free during the test" on it.
        const testFree = rule !== 'paid' && state?.allFree === true && !isUnlocked(item, rule, { ...state, allFree: false });
        const seasonal = typeof rule === 'object' && 'season' in rule;
        // Nothing is for sale yet. Only once the server has answered: before that, the look may be theirs.
        const lockedText = rule === 'paid' && state && !paidFree ? t('looks.comingSoon') : t('looks.locked');
        if (viewer !== 'account' || !state) {
            return { shown: !seasonal || inSeason(rule.season), unlocked: false, reason: lockedText, paidFree, testFree };
        }
        if (unlocked) return { shown: true, unlocked: true, paidFree, testFree };
        if (seasonal && !inSeason(rule.season)) return { shown: false, unlocked: false };
        const progress = unlockProgress(item, rule, state);
        if (rule === 'paid' || !progress) return { shown: true, unlocked: false, reason: lockedText };
        const reason = t('games' in rule ? 'looks.unlockGames' : 'looks.unlockFriendGames', { count: progress.needed, done: progress.done });
        // A newer look counts from its release: fewer games than "Games finished" says, so tell why.
        return { shown: true, unlocked: false, reason: rule.released ? t('looks.sinceRelease', { reason }) : reason };
    };
}

/**
 * The looks store: the table skins and card backs (both only for the player's own screen: the back
 * on every card at the table, `useTableCardBack`), each with a preview, the current choice, and the locked ones with
 * their progress ("Play 10 games to unlock · 3/10") or, for the paid ones, "Coming soon". A tap on
 * an unlocked look chooses it (saved on the account). Each section lists the player's own looks
 * first, then those to earn by playing, then the paid ones (`lookGroup`). Guests see the looks and a note to log in; an older server shows the defaults only.
 * `preview` (the dev preview, /dev/looks): a made-up viewer and server answer; choices are only shown.
 */
export function LooksStore({ preview }: { preview?: { viewer: LooksViewer; state: LooksState | null } }) {
    const { t } = useTranslation();
    const colors = useTheme();
    const dispatch = useAppDispatch();
    const user = useAppSelector(state => state.user);
    const snapshot = useLooksSnapshot();
    const looks = preview ? { ...snapshot, state: preview.state } : snapshot;
    const [saving, setSaving] = useState(false);

    // Fresh numbers each time (a game may just have ended).
    useFocusEffect(() => {
        if (user && !preview) void loadLooks();
    });

    const viewer: LooksViewer =
        preview?.viewer ??
        (looks.status === 'unsupported' ? 'unsupported' : !user || user.isGuest || looks.state?.guest ? 'guest' : looks.state ? 'account' : 'unknown');
    const access = useAccess(viewer, looks.state);
    const unlocked = unlockedOf(looks.state);
    const canChoose = viewer === 'account' && !saving;

    // Each look with what the store says about it, the hidden ones left out, in the store's order (`lookGroup`).
    const tables = sortLooks(
        TABLE_SKIN_LIST.map(skin => {
            const rule = TABLE_SKIN_UNLOCKS[skin.id];
            const { unlocked: open, ...rest } = access(tableItem(skin.id), rule, unlocked.tables.includes(skin.id));
            return { skin, rule, open, ...rest };
        }).filter(entry => entry.shown),
        entry => lookGroup(entry.open, entry.rule),
    );
    const backs = sortLooks(
        CARD_BACK_LIST.map(back => {
            const rule = CARD_BACK_UNLOCKS[back.id];
            const { unlocked: open, ...rest } = access(backItem(back.id), rule, unlocked.backs.includes(back.id));
            return { back, rule, open, ...rest };
        }).filter(entry => entry.shown),
        entry => lookGroup(entry.open, entry.rule),
    );

    const choose = async (update: LooksUpdate) => {
        if (preview) {
            previewLooks(update);
            return;
        }
        setSaving(true);
        const result = await chooseLooks(update);
        setSaving(false);
        if (!result.ok) showToast(dispatch, 'error', result.message, 4000);
    };

    return (
        <View className="w-full max-w-2xl gap-5 self-center">
            <Text className="text-base text-gray-700">{t('looks.intro')}</Text>

            {viewer === 'guest' ? (
                <View className="items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4" testID="looks-guest">
                    <Text className="text-base text-gray-800">{t('looks.guestNote')}</Text>
                    <Button label={t('common.logIn')} variant="blue" size="sm" onPress={() => router.push('/login')} />
                </View>
            ) : viewer === 'unsupported' ? (
                <Text className="rounded-xl bg-gray-100 p-4 text-base text-gray-700" testID="looks-unsupported">
                    {t('looks.unsupported')}
                </Text>
            ) : looks.status === 'error' && !preview ? (
                <Text className="rounded-xl bg-gray-100 p-4 text-base text-gray-700">{t('looks.offline')}</Text>
            ) : viewer === 'unknown' ? (
                <View className="flex-row items-center gap-3">
                    <ActivityIndicator color={colors.accent} />
                    <Text className="text-base text-gray-600">{t('looks.loading')}</Text>
                </View>
            ) : null}

            {/* Games since the account was made (the server's count), as the progress on the tiles. */}
            {viewer === 'account' && looks.state ? (
                <Text className="text-sm font-semibold text-gray-700" testID="looks-games">
                    {t('looks.gamesPlayed', { games: looks.state.games })}
                </Text>
            ) : null}

            <View className="gap-2">
                <Text accessibilityRole="header" className="text-lg font-bold text-gray-900">
                    {t('looks.tablesTitle')}
                </Text>
                <Text className="text-sm text-gray-600">{t('looks.tablesHint')}</Text>
                <View className="flex-row flex-wrap gap-3" accessibilityRole="radiogroup" accessibilityLabel={t('looks.tablesTitle')}>
                    {tables.map(({ skin, open, reason, paidFree, testFree }) => {
                        const name = t(skin.nameKey);
                        const chosen = looks.tableSkin === skin.id;
                        return (
                            <LookTile
                                key={skin.id}
                                name={name}
                                preview={<TablePreview skin={skin} name={user?.username ?? t('app.name')} back={looks.cardBack} />}
                                chosen={chosen}
                                locked={open ? undefined : reason}
                                paidFree={paidFree}
                                testFree={testFree}
                                disabled={!canChoose || chosen}
                                onPress={() => choose({ tableSkin: skin.id })}
                                testID={`look-table-${skin.id}`}
                            />
                        );
                    })}
                </View>
            </View>

            <View className="gap-2">
                <Text accessibilityRole="header" className="text-lg font-bold text-gray-900">
                    {t('looks.backsTitle')}
                </Text>
                <Text className="text-sm text-gray-600">{t('looks.backsHint')}</Text>
                <View className="flex-row flex-wrap gap-3" accessibilityRole="radiogroup" accessibilityLabel={t('looks.backsTitle')}>
                    {/* No back of your own: every card shows the room's colour (red or blue, the owner's choice). */}
                    <LookTile
                        name={t('looks.roomBack')}
                        preview={<BackPreview back="red" second="blue" />}
                        chosen={looks.cardBack === null}
                        disabled={!canChoose || looks.cardBack === null}
                        onPress={() => choose({ cardBack: null })}
                        testID="look-back-room"
                    />
                    {backs.map(({ back, open, reason, paidFree, testFree }) => {
                        const chosen = looks.cardBack === back.id;
                        return (
                            <LookTile
                                key={back.id}
                                name={t(back.nameKey)}
                                preview={<BackPreview back={back.id} />}
                                chosen={chosen}
                                locked={open ? undefined : reason}
                                paidFree={paidFree}
                                testFree={testFree}
                                disabled={!canChoose || chosen}
                                onPress={() => choose({ cardBack: back.id })}
                                testID={`look-back-${back.id}`}
                            />
                        );
                    })}
                </View>
            </View>
        </View>
    );
}
