import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { IconButton } from '@/components/ui';

/**
 * Opens the looks store (/looks: table skins and card backs). An icon only, for a bar's corner
 * (the tab screens' top-right corner); white by default, for the dark bar.
 */
export function LooksButton({ color = '#ffffff' }: { color?: string }) {
    const { t } = useTranslation();
    return (
        <IconButton
            icon="color-palette-outline"
            size={24}
            color={color}
            accessibilityLabel={t('looks.open')}
            onPress={() => router.push('/looks')}
            className="active:opacity-60"
            testID="open-looks"
        />
    );
}

export default LooksButton;
