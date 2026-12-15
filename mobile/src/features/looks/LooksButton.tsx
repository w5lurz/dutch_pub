import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { IconButton } from '@/components/ui';

/**
 * Opens the looks store (/looks: table skins and card backs). An icon only, for the tab screens'
 * top-right corner. It sits on the screen's own background, so by default it takes IconButton's
 * theme colour (readable in light and dark mode).
 */
export function LooksButton({ color }: { color?: string }) {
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
