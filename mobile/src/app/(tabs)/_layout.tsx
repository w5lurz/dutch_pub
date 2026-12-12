import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { Platform, useWindowDimensions, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTranslation } from 'react-i18next';

import { FriendsHost } from '@/components/friends';
import { LooksButton } from '@/components/looks';
import { UpdateBanner } from '@/components/UpdateBanner';
import { useTheme } from '@/lib/theme';
import { useAppDispatch, useAppSelector } from '@/store';
import { unreadCount } from '@/hooks/useFriends';
import { openFriends } from '@/store/friendsSlice';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

type TabIconArgs = { focused: boolean; color: ColorValue; size: number };

/** `tabBarIcon` renderer: outline icon, filled when the tab is focused. */
const tabIcon = (name: IoniconName, focusedName: IoniconName) =>
    function TabBarIcon({ focused, color, size }: TabIconArgs) {
        return <Ionicons name={focused ? focusedName : name} color={typeof color === 'string' ? color : undefined} size={size} />;
    };

/** A browser on a wide screen: the screens stay this wide, centred (phone-sized buttons). */
const DESKTOP_WIDTH = 720;

/**
 * The looks store's icon in the top-right corner, on a row of the screens' own background
 * (`bg-gray-50`, as every tab screen's `Screen background="gray"`: no bar). A row in the header
 * rather than floating over the screen: the tab screens start with full-width cards right under
 * their top padding (offline hint, guest form, friends bar, the account card), which a floating
 * icon would cover, and scrolled content would slide under it. On a desktop browser the row is
 * as wide as the centred column, so the icon sits at its corner.
 */
function LooksCorner({ maxWidth }: { maxWidth?: number }) {
    const insets = useSafeAreaInsets();
    return (
        <View
            className="flex-row justify-end bg-gray-50"
            style={{ width: '100%', maxWidth, alignSelf: 'center', paddingLeft: insets.left, paddingRight: insets.right + 4 }}
        >
            <LooksButton />
        </View>
    );
}

/**
 * Bottom tabs. No title bar: the highlighted tab already says where you are. A dark strip behind
 * the status bar (gray-700, as the root Stack's header), so its light icons stay readable, and
 * under it only the looks store's icon in the top-right corner (`LooksCorner`). Friends
 * (registered users) is no screen: it opens the friends sheet over the current tab, with the
 * number of new requests and unread messages on it.
 */
export default function TabsLayout() {
    const colors = useTheme();
    const { t } = useTranslation();
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    // Desktop browsers only: full-width rows and buttons look stretched there.
    const desktop = Platform.OS === 'web' && width > DESKTOP_WIDTH + 48;
    const dispatch = useAppDispatch();
    const registered = useAppSelector(state => !!state.user && !state.user.isGuest);
    // New requests and unread chat messages: both wait for you in the sheet (requests at its top,
    // unread counts by the friends' names, in the same red as this badge).
    const waiting = useAppSelector(state => state.friends.incoming.length + unreadCount(state.friends.friends));
    return (
        <>
        <Tabs
            screenOptions={{
                // The status bar's strip, "a new version is ready" when there is one, and the looks corner.
                header: () => (
                    <View>
                        <View style={{ height: insets.top, backgroundColor: '#374151' }} />
                        <UpdateBanner />
                        <LooksCorner maxWidth={desktop ? DESKTOP_WIDTH : undefined} />
                    </View>
                ),
                tabBarActiveTintColor: colors.accent,
                tabBarInactiveTintColor: '#6b7280', // gray-500, the middle of the scale: readable in both schemes
                tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
                sceneStyle: desktop
                    ? { backgroundColor: colors.surface, width: '100%', maxWidth: DESKTOP_WIDTH, alignSelf: 'center' }
                    : { backgroundColor: colors.surface },
            }}
        >
            <Tabs.Screen
                name="index"
                options={{ title: t('tabs.home'), tabBarIcon: tabIcon('home-outline', 'home') }}
            />
            <Tabs.Screen name="play" options={{ title: t('tabs.play'), tabBarIcon: tabIcon('game-controller-outline', 'game-controller') }} />
            <Tabs.Screen
                name="friends"
                options={{
                    title: t('friends.title'),
                    tabBarIcon: tabIcon('people-outline', 'people'),
                    tabBarBadge: waiting > 0 ? waiting : undefined,
                    // The theme's red (as `CountBadge` in the sheet), not the navigation's own iOS red.
                    tabBarBadgeStyle: { backgroundColor: colors.badge, color: colors.badgeText },
                    href: registered ? undefined : null,
                }}
                listeners={{
                    tabPress: event => {
                        event.preventDefault();
                        dispatch(openFriends());
                    },
                }}
            />
            <Tabs.Screen
                name="leaderboard"
                options={{ title: t('tabs.leaderboard'), tabBarIcon: tabIcon('trophy-outline', 'trophy') }}
            />
            <Tabs.Screen
                name="account"
                options={{ title: t('tabs.account'), tabBarIcon: tabIcon('person-circle-outline', 'person-circle') }}
            />
        </Tabs>
        <FriendsHost />
        </>
    );
}
