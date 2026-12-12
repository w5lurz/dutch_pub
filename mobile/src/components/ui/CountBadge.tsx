import { Text, View } from 'react-native';

export type CountBadgeProps = {
    /** The number shown; nothing is drawn at 0 or below. Above 99 it shows "99+". */
    count: number;
    /** What a screen reader says, e.g. "3 unread messages", where the parent's label doesn't say it already. */
    accessibilityLabel?: string;
    /** Placement, e.g. `absolute -right-1 -top-1` over an icon. */
    className?: string;
};

/**
 * The red count of unread messages (the friend rows, the table's chat button), the same red as
 * the Friends tab's badge (`badge` / `badgeText` in `@/lib/theme`), so every unread count looks
 * like the same thing. Testers took a red number next to a blue one for two different counts.
 * `bg-red-600 text-white` flips with the colour scheme like the rest of the palette (light red
 * with dark text in dark mode), which stays readable on both light and dark surfaces.
 */
export function CountBadge({ count, accessibilityLabel, className = '' }: CountBadgeProps) {
    if (count <= 0) return null;
    return (
        <View
            testID="count-badge"
            accessibilityLabel={accessibilityLabel}
            className={`h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 ${className}`}
        >
            <Text className="text-xs font-bold text-white">{count > 99 ? '99+' : count}</Text>
        </View>
    );
}

export default CountBadge;
