import { useState } from 'react';
import type { DeleteConfirmation } from '@dutch-pub/shared';
import { Linking, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AppearanceSetting } from '@/components/account/AppearanceSetting';
import { AvatarSection } from '@/components/account/AvatarSection';
import { useMyStats } from '@/components/account/useMyStats';
import { LanguageSetting } from '@/components/account/LanguageSetting';
import { DeleteAccountSheet } from '@/components/account/DeleteAccountSheet';
import { GoogleConnect } from '@/components/account/GoogleConnect';
import { GuestBadge } from '@/components/auth';
import { AppLogo } from '@/components/icons';
import { Button, HomeLink, Screen, SettingRow, TextLink } from '@/components/ui';
import { useSession } from '@/hooks/useSession';
import { PRIVACY_URL } from '@/lib/config';
import { setNotificationsOn, useNotificationsOn } from '@/lib/notifications';
import { setLampFlickerOn, useLampFlickerOn } from '@/lib/lampFlicker';
import { setSoundsOn, useSoundsOn } from '@/lib/sounds';
import { useAppDispatch, useAppSelector } from '@/store';
import { setToast } from '@/store/generalSlice';

function SignedOut() {
    const { t } = useTranslation();
    return (
        <View className="w-full max-w-md items-center gap-4">
            {/* As on the login / registration screens, the logo leads home. */}
            <HomeLink>
                <AppLogo size={64} accessibilityLabel="" />
            </HomeLink>
            <Text accessibilityRole="header" className="text-2xl font-bold text-gray-900">
                {t('account.notLoggedIn')}
            </Text>
            <Text className="text-center text-base text-gray-600">
                {t('account.notLoggedInText')}
            </Text>
            <View className="w-full gap-3">
                <Button label={t('common.logIn')} variant="blue" onPress={() => router.push('/login')} className="w-full" />
                <Button label={t('common.register')} variant="green" onPress={() => router.push('/registration')} className="w-full" />
            </View>
            <View className="mt-4 w-full items-center gap-2 border-t border-gray-200 pt-4">
                <Text className="text-center text-sm text-gray-500">
                    {t('account.guestHint')}
                </Text>
                <Button label={t('account.playAsGuest')} variant="gray" size="sm" onPress={() => router.navigate('/play')} />
            </View>
        </View>
    );
}

export default function AccountScreen() {
    const { t } = useTranslation();
    const user = useAppSelector((state) => state.user);
    const dispatch = useAppDispatch();
    const { logOut, deleteAccount } = useSession();
    const [loggingOut, setLoggingOut] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const soundsOn = useSoundsOn();
    const lampFlickerOn = useLampFlickerOn();
    const notificationsOn = useNotificationsOn();
    const { stats, loaded: statsLoaded } = useMyStats(user && !user.isGuest ? user.username : undefined);

    const handleDelete = async (confirmation: DeleteConfirmation) => {
        const result = await deleteAccount(confirmation);
        if (!result.ok) return result.message;
        dispatch(
            setToast({ id: `account-deleted-${Date.now()}`, type: 'info', message: t('account.deleted'), duration: 4000 }),
        );
        return null;
    };

    const handleLogout = async () => {
        setLoggingOut(true);
        try {
            await logOut();
            dispatch(
                setToast({
                    id: `logout-success-${Date.now()}`,
                    type: 'success',
                    message: t('account.loggedOut'),
                    duration: 3000,
                }),
            );
        } catch (e) {
            dispatch(setToast({ id: `logout-failed-${Date.now()}`, type: 'error', message: String(e), duration: 3000 }));
        } finally {
            setLoggingOut(false);
        }
    };

    return (
        <Screen scroll background="gray" contentClassName="items-center justify-center">
            {user ? (
                <View className="w-full max-w-md items-center gap-3 rounded-lg border border-gray-200 bg-white p-6 shadow">
                    <Text accessibilityRole="header" className="text-2xl font-bold text-gray-900">
                        {user.username}
                    </Text>
                    <AvatarSection user={user} />
                    {user.isGuest ? <GuestBadge /> : null}
                    {!user.isGuest && user.email ? <Text className="text-base text-gray-600">{user.email}</Text> : null}
                    {!user.isGuest && statsLoaded ? (
                        <Text className="text-base font-semibold text-gray-900">
                            {stats ? t('account.stats', { count: stats.wins, rank: stats.rank }) : t('account.noWins')}
                        </Text>
                    ) : null}
                    {/* Older servers don't say (and can't connect one): nothing then. */}
                    {!user.isGuest && user.hasGoogle !== undefined ? <GoogleConnect connected={user.hasGoogle} /> : null}
                    {user.isGuest ? (
                        <Text className="text-center text-sm text-gray-500">{t('account.guestRooms')}</Text>
                    ) : null}
                    {/* No logging out in the middle of a game. */}
                    {user.inGame !== undefined ? (
                        <Text className="mt-2 text-center text-sm text-gray-500">{t('account.logOutAfterGame')}</Text>
                    ) : (
                        <Button label={t('account.logOut')} variant="outline" onPress={handleLogout} loading={loggingOut} className="mt-2 w-full" />
                    )}
                    {!user.isGuest ? (
                        <>
                            <TextLink label={t('account.deleteAccount')} tone="danger" role="button" onPress={() => setDeleting(true)} className="mt-3" />
                            <DeleteAccountSheet
                                visible={deleting}
                                onClose={() => setDeleting(false)}
                                onDelete={handleDelete}
                                withGoogle={user.hasPassword === false}
                                email={user.email}
                            />
                        </>
                    ) : null}
                </View>
            ) : (
                <SignedOut />
            )}
            {/* Settings of this phone only (not of the account). */}
            <View className="mt-4 w-full max-w-md rounded-lg border border-gray-200 bg-white px-4 py-2 shadow">
                <Text accessibilityRole="header" className="pt-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {t('account.thisPhone')}
                </Text>
                <SettingRow
                    label={t('account.sounds')}
                    description={t('account.soundsDescription')}
                    value={soundsOn}
                    onValueChange={setSoundsOn}
                />
                <AppearanceSetting />
                <SettingRow
                    label={t('account.lampFlicker')}
                    description={t('account.lampFlickerDescription')}
                    value={lampFlickerOn}
                    onValueChange={setLampFlickerOn}
                />
                <SettingRow
                    label={t('account.notifications')}
                    description={t('account.notificationsDescription')}
                    value={notificationsOn}
                    onValueChange={setNotificationsOn}
                />
                <LanguageSetting />
            </View>
            <TextLink
                label={t('common.privacyPolicy')}
                hint={t('common.opensInBrowser')}
                onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})}
                className="mt-4"
            />
            {__DEV__ ? (
                <View className="mt-6 flex-row flex-wrap justify-center gap-2">
                    <Button label="Table preview (dev)" variant="gray" size="sm" onPress={() => router.push('/dev/table')} />
                    <Button label="Card preview (dev)" variant="gray" size="sm" onPress={() => router.push('/dev/cards')} />
                    <Button label="Avatars (dev)" variant="gray" size="sm" onPress={() => router.push('/dev/avatars')} />
                    <Button label="Room cards (dev)" variant="gray" size="sm" onPress={() => router.push('/dev/rooms')} />
                </View>
            ) : null}
        </Screen>
    );
}
