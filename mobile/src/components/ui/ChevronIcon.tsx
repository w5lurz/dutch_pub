import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { useTheme } from '@/lib/theme';

/**
 * The "opens something" marker at the end of a row (a sheet, more details): a right chevron
 * big enough to see (a "›" character was too small). Decorative: the row itself is the button.
 */
export function ChevronIcon({ size = 22 }: { size?: number }) {
    const { textMuted } = useTheme();
    return (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <Ionicons name="chevron-forward" size={size} color={textMuted} />
        </View>
    );
}

export default ChevronIcon;
