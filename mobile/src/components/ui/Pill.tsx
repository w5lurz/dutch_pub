import type { ComponentProps, ReactNode } from 'react';
import { Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

type AnimatedViewProps = ComponentProps<typeof Animated.View>;

/** A pill's literal colours: its background, its text and, if set, a border (2dp unless `style` sets `borderWidth`). */
export type PillColors = { background: string; text: string; border?: string };

export type PillProps = {
    /**
     * Literal colours (e.g. on the game table, where they must look the same on the day and the
     * night table). Leave out to colour the pill with palette classes in `className` and
     * `textClassName` instead, so it follows the app's light / dark colours.
     */
    colors?: PillColors;
    /** The text (a string, or text nodes). */
    children: ReactNode;
    /** Shown before a string text, with a space (e.g. an emoji). */
    icon?: string;
    /** An element before the text (e.g. an SVG icon), centred beside it; set the gap in `className`. */
    leading?: ReactNode;
    /** The pill's shape and room: padding, corner radius, maxWidth, shadow, placement. */
    style?: StyleProp<ViewStyle>;
    /** Text size, weight and alignment (a pill that may wrap centres its lines here). */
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
    /** Classes for the text (size, weight, colour, case). */
    textClassName?: string;
    /** Cut the text to this many lines (with an ellipsis). */
    numberOfLines?: number;
    testID?: string;
    /** Read out instead of the text, the pill being one element (e.g. "Bot speed: Fast"). */
    accessibilityLabel?: string;
    /** Hidden from screen readers (something else says it already). */
    hidden?: boolean;
    /** For the text: how a screen reader announces a change (none by default: most pills don't change while shown). */
    accessibilityLiveRegion?: TextProps['accessibilityLiveRegion'];
    accessibilityRole?: TextProps['accessibilityRole'];
};

/**
 * A rounded label: a turn pill on the table, a tag on a seat, a badge on a room card. Colours
 * either literal (`colors`) or from the app's palette (classes).
 */
export function Pill({
    colors,
    children,
    icon,
    leading,
    style,
    textStyle,
    animatedStyle,
    entering,
    className,
    textClassName,
    numberOfLines,
    testID,
    accessibilityLabel,
    hidden = false,
    accessibilityLiveRegion,
    accessibilityRole,
}: PillProps) {
    // Only what is set: an undefined colour here would override the one from `className`.
    const fill = colors ? { backgroundColor: colors.background } : null;
    const border = colors?.border ? { borderColor: colors.border, borderWidth: 2 } : null;
    const row: ViewStyle | null = leading != null ? { flexDirection: 'row', alignItems: 'center' } : null;
    const a11y = hidden
        ? ({ importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const)
        : accessibilityLabel != null
          ? { accessible: true, accessibilityLabel }
          : null;
    const text = (
        <Text
            numberOfLines={numberOfLines}
            accessibilityRole={accessibilityRole}
            accessibilityLiveRegion={accessibilityLiveRegion}
            className={textClassName}
            style={[colors ? { color: colors.text } : null, textStyle]}
        >
            {/* One string where it can be (screen readers and tests read it whole). */}
            {icon == null ? children : typeof children === 'string' ? `${icon} ${children}` : <>{`${icon} `}{children}</>}
        </Text>
    );
    if (animatedStyle || entering) {
        return (
            <Animated.View testID={testID} {...a11y} entering={entering} style={[fill, border, row, style, animatedStyle]}>
                {leading}
                {text}
            </Animated.View>
        );
    }
    return (
        <View testID={testID} {...a11y} className={className} style={[fill, border, row, style]}>
            {leading}
            {text}
        </View>
    );
}

export default Pill;
