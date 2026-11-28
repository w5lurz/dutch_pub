import { Redirect } from 'expo-router';

/**
 * The Friends tab opens the friends sheet over the current tab instead (tabs layout). A link
 * straight to /friends lands on Play, where the friends bar opens the same sheet.
 */
export default function FriendsTab() {
    return <Redirect href="/play" />;
}
