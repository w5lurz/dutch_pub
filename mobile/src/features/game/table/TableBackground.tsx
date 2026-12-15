import { Image, StyleSheet } from 'react-native';

import type { TableLayout } from '../hooks/useCardSize';
import { useTableTheme } from '../theme/tableTheme';

/**
 * The game's background: the player's table skin (`TableThemeProvider`; the white garden table
 * on grass by default), its landscape picture for the wide layout and the upright one for
 * portrait. A table with an edge is stretched to the screen, so the table always fills it; an
 * even pattern covers it instead (cut, never out of shape). Fills its parent; put it first,
 * behind the game content.
 */
export function TableBackground({ layout = 'wide' }: { layout?: TableLayout }) {
    const { background } = useTableTheme().skin;
    return (
        <Image
            source={background[layout]}
            resizeMode={background.fit}
            // Explicit 100% size: on web and native the image otherwise keeps the photo's own size.
            style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
        />
    );
}

export default TableBackground;
