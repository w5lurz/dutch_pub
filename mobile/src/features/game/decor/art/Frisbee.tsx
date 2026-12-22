import { useId } from 'react';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';

/** The frisbee's drawing size (dp). */
export const FRISBEE_SIZE = 54;

/** Frisbee seen from above: a disc with raised rings and a shine. */
export function FrisbeeArt({ color }: { color: string }) {
    const id = useId().replace(/:/g, '');
    return (
        <Svg width={FRISBEE_SIZE} height={FRISBEE_SIZE} viewBox="0 0 60 60">
            <Defs>
                <RadialGradient id={`${id}-disc`} cx="40%" cy="38%" r="65%">
                    <Stop offset={0} stopColor="#ffffff" stopOpacity={0.35} />
                    <Stop offset={0.5} stopColor="#ffffff" stopOpacity={0} />
                    <Stop offset={1} stopColor="#000000" stopOpacity={0.25} />
                </RadialGradient>
            </Defs>
            <Circle cx={30} cy={30} r={28} fill={color} />
            <Circle cx={30} cy={30} r={28} fill={`url(#${id}-disc)`} />
            <Circle cx={30} cy={30} r={24} fill="none" stroke="#000000" strokeOpacity={0.18} strokeWidth={1.5} />
            <Circle cx={30} cy={30} r={15} fill="none" stroke="#ffffff" strokeOpacity={0.3} strokeWidth={1.2} />
            <Circle cx={30} cy={30} r={8} fill="none" stroke="#000000" strokeOpacity={0.15} strokeWidth={1} />
            {/* A mark, so the spin shows. */}
            <Path d="M 22 14 A 17 17 0 0 1 44 18" stroke="#ffffff" strokeOpacity={0.55} strokeWidth={2.5} strokeLinecap="round" fill="none" />
        </Svg>
    );
}
