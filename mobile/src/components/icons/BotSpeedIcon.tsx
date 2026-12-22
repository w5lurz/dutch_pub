import Svg, { Circle, Path } from 'react-native-svg';
import type { BotSpeed } from '@dutch-pub/shared';

import { iconA11y, iconSize, type IconProps } from './types';

export type BotSpeedIconProps = IconProps & { speed: BotSpeed; strokeWidth?: number };

// Needle tips for each speed. The needle turns about the hub at (12, 14.5) and is 7 long:
// low on the left for slow, straight up for normal, low on the right for fast. Left and
// right sit well apart so the three tell apart at 16 dp, where the dial itself is tiny.
const NEEDLE_TIPS: Record<BotSpeed, readonly [number, number]> = {
    slow: [5.4, 12.1],
    normal: [12, 7.5],
    fast: [18.6, 12.1],
};

/**
 * A speedometer in the outline icons' style (24 grid, round caps, `color` is the stroke) for a
 * room's bot speed: a 240° dial, a hub and a needle that points left (slow), up
 * (normal) or right (fast). Decorative unless `accessibilityLabel` is given.
 */
export function BotSpeedIcon({ speed, color = '#000000', strokeWidth = 1.5, accessibilityLabel, ...props }: BotSpeedIconProps) {
    const [tipX, tipY] = NEEDLE_TIPS[speed] ?? NEEDLE_TIPS.normal;
    return (
        <Svg viewBox="0 0 24 24" fill="none" {...iconSize(props, 24)} {...iconA11y(accessibilityLabel)} testID={`bot-speed-icon-${speed}`}>
            {/* The dial: from 210° over the top to -30° around the hub, radius 10 (the box is filled top to bottom, so it reads at 16 dp). */}
            <Path stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" d="M3.34 19.5A10 10 0 1120.66 19.5" />
            <Path stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" d={`M12 14.5L${tipX} ${tipY}`} />
            <Circle cx={12} cy={14.5} r={0.9 + strokeWidth * 0.4} fill={color} />
        </Svg>
    );
}
