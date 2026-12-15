import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Avatar, BottomSheet, Button } from '@/components/ui';

import { AddFriendButton } from './AddFriendButton';

export type PlayerSheetProps = {
    /** The player shown; null: closed. */
    username: string | null;
    avatar?: string | null;
    onClose: () => void;
};

/** A player met elsewhere (e.g. on the leaderboard): their avatar and name, and "Add as friend". */
export function PlayerSheet({ username, avatar, onClose }: PlayerSheetProps) {
    const { t } = useTranslation();
    return (
        <BottomSheet visible={username !== null} title={username ?? ''} onClose={onClose}>
            {username ? (
                <>
                    <View className="items-center">
                        <Avatar username={username} avatar={avatar} size={72} />
                    </View>
                    <AddFriendButton username={username} />
                    <Text className="text-center text-sm text-gray-600">{t('friends.addFromElsewhere')}</Text>
                    <Button label={t('common.close')} variant="gray" onPress={onClose} className="w-full" />
                </>
            ) : null}
        </BottomSheet>
    );
}

export default PlayerSheet;
