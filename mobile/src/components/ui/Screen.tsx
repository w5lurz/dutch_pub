import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

export type ScreenProps = {
    children: ReactNode;
    /** Wrap the content in a ScrollView. Default false. */
    scroll?: boolean;
    /**
     * Safe-area edges to pad. Default `['left', 'right']`, which suits screens under a
     * navigator header and above the tab bar (they already cover top / bottom). Pass
     * e.g. `['top', 'left', 'right', 'bottom']` for a headerless screen.
     */
    edges?: readonly Edge[];
    /** Adds `p-4` around the content. Default true. */
    padded?: boolean;
    /** 'none': transparent, for screens that draw their own background. */
    background?: 'white' | 'gray' | 'none';
    /** Classes for the outer container. */
    className?: string;
    /** Styles for the outer container, for values a class can't take (e.g. a shared constant: Tailwind only sees literal classes). */
    style?: StyleProp<ViewStyle>;
    /** Classes for the content (the ScrollView content container, or the inner View). */
    contentClassName?: string;
};

export function Screen({
    children,
    scroll = false,
    edges = ['left', 'right'],
    padded = true,
    background = 'white',
    className = '',
    style,
    contentClassName = '',
}: ScreenProps) {
    const insets = useSafeAreaInsets();
    const safeArea = {
        paddingTop: edges.includes('top') ? insets.top : 0,
        paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
        paddingLeft: edges.includes('left') ? insets.left : 0,
        paddingRight: edges.includes('right') ? insets.right : 0,
    };
    const bg = { white: 'bg-white', gray: 'bg-gray-50', none: '' }[background];
    const padding = padded ? 'p-4' : '';

    return (
        <View className={`flex-1 ${bg} ${className}`} style={[safeArea, style]}>
            {scroll ? (
                <ScrollView
                    className="flex-1"
                    contentContainerClassName={`grow ${padding} ${contentClassName}`}
                    keyboardShouldPersistTaps="handled"
                >
                    {children}
                </ScrollView>
            ) : (
                <View className={`flex-1 ${padding} ${contentClassName}`}>{children}</View>
            )}
        </View>
    );
}

export default Screen;
