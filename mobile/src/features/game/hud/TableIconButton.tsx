import type { ReactNode } from 'react';
import { Pressable, type PressableProps } from 'react-native';

import { useTableTheme } from '../theme/tableTheme';

/** The line colour of a table button: blue (chat), gray (menu) or the lamp's (yellow when on). */
export type TableIconButtonTone = 'blue' | 'gray' | 'lamp';

/**
 * Literal colours by the table's day / night, not the phone's theme: the table's palette is
 * inverted at night, these buttons should not be. By day a white face with a dark line for
 * contrast; at night a dark face with a light line. `line` is the border and, for the chat and
 * menu buttons, the icon colour too.
 */
const COLORS = {
    day: {
        background: '#ffffff',
        line: { blue: '#1e40af', gray: '#374151', lamp: '#9ca3af' }, // blue-800, gray-700, gray-400
    },
    night: {
        background: '#1f2937', // gray-800
        line: { blue: '#93c5fd', gray: '#d1d5db', lamp: '#facc15' }, // blue-300, gray-300, yellow-400 (the lamp is on)
    },
} as const;

// Literal class strings (not built from the size), so NativeWind finds them.
const SIZES = {
    /** 48dp: the chat and lamp buttons on the table's bottom corners. */
    large: 'h-12 w-12',
    /** 40dp: the table menu in the top-left corner (`MENU_ROOM` in useTableGeometry counts on it). */
    small: 'h-10 w-10',
};

type TableIconButtonProps = Omit<PressableProps, 'children' | 'style' | 'hitSlop'> & {
    tone: TableIconButtonTone;
    /** Default large (48dp). */
    size?: keyof typeof SIZES;
    className?: string;
    /** The icon and an optional corner badge; a function gets the line colour, for an icon drawn in it. */
    children: ReactNode | ((line: string) => ReactNode);
};

/**
 * A round button on the table (chat, lamp, table menu): a 2dp line around the icon and a shadow
 * so it stands out on any table skin. The caller sets the role and label (the lamp is a switch).
 */
export function TableIconButton({ tone, size = 'large', className = '', children, ...pressableProps }: TableIconButtonProps) {
    const { background, line } = COLORS[useTableTheme().mode];
    const lineColor = line[tone];
    return (
        <Pressable
            hitSlop={8}
            style={{ backgroundColor: background, borderColor: lineColor }}
            className={`${SIZES[size]} items-center justify-center rounded-full border-2 shadow-md ${className}`}
            {...pressableProps}
        >
            {typeof children === 'function' ? children(lineColor) : children}
        </Pressable>
    );
}
