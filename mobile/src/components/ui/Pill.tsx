import type { ComponentProps, ReactNode } from 'react';
import { Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

type AnimatedViewProps = ComponentProps<typeof Animated.View>;

/** A pill's literal colours: its background, its text and, if set, a 2dp border. */
export type PillColors = { background: string; text: string; border?: string };

export type PillProps = {
    colors: PillColors;
    /** The text (a string, or text nodes). */
    children: ReactNode;
    /** Shown before a string text, with a space (e.g. an emoji). */
    icon?: string;
    /** The pill's shape and room: padding, corner radius, maxWidth, shadow, placement. */
    style?: StyleProp<ViewStyle>;
    /** Text size and weight (the colour comes from `colors`; the text is centred). */
    textStyle?: StyleProp<TextStyle>;
    /**
     * A Reanimated style (a pulse, a pop) and an entering animation: the pill is then drawn as an
     * `Animated.View`, otherwise as a plain `View`.
     */
    animatedStyle?: AnimatedViewProps['style'];
    entering?: AnimatedViewProps['entering'];
    /**
     * Classes for a still pill. NativeWind doesn't style Reanimated's views, so with `animatedStyle`
     * or `entering` use `style` instead.
     */
    className?: string;
    testID?: string;
    /** For the text: how a screen reader announces a change (polite by default). */
    accessibilityLiveRegion?: TextProps['accessibilityLiveRegion'];
    accessibilityRole?: TextProps['accessibilityRole'];
};

/**
 * A rounded label with literal colours (they don't follow the app's palette, e.g. on the game
 * table, where they must look the same on the day and the night table).
 */
export function Pill({
    colors,
    children,
    icon,
    style,
    textStyle,
    animatedStyle,
    entering,
    className,
    testID,
    accessibilityLiveRegion = 'polite',
    accessibilityRole,
}: PillProps) {
    const fill = { backgroundColor: colors.background };
    const border = colors.border ? { borderColor: colors.border, borderWidth: 2 } : null;
    const text = (
        <Text
            accessibilityRole={accessibilityRole}
            accessibilityLiveRegion={accessibilityLiveRegion}
            style={[{ color: colors.text, textAlign: 'center' }, textStyle]}
        >
            {/* One string where it can be (screen readers and tests read it whole). */}
            {icon == null ? children : typeof children === 'string' ? `${icon} ${children}` : <>{`${icon} `}{children}</>}
        </Text>
    );
    if (animatedStyle || entering) {
        return (
            <Animated.View testID={testID} entering={entering} style={[fill, border, style, animatedStyle]}>
                {text}
            </Animated.View>
        );
    }
    return (
        <View testID={testID} className={className} style={[fill, border, style]}>
            {text}
        </View>
    );
}

export default Pill;
