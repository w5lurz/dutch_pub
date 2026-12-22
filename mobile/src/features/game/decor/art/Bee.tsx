import { useId } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, Rect } from 'react-native-svg';

/** The bee's drawing size (dp). */
export const BEE_SIZE = 22;

/** Bee seen from above, head toward +x: striped body, dark head, see-through wings (flutter separately). */
export function BeeBody() {
    const id = useId().replace(/:/g, '');
    return (
        <Svg width={BEE_SIZE} height={BEE_SIZE} viewBox="0 0 20 20" style={StyleSheet.absoluteFill}>
            <Defs>
                <ClipPath id={`${id}-body`}>
                    <Ellipse cx={9.5} cy={10} rx={6} ry={3.6} />
                </ClipPath>
            </Defs>
            <Path d="M 3.2 10 L 1.4 10" stroke="#2b2118" strokeWidth={0.9} strokeLinecap="round" />
            <Ellipse cx={9.5} cy={10} rx={6} ry={3.6} fill="#f5c518" />
            <G clipPath={`url(#${id}-body)`}>
                <Rect x={5.2} y={5} width={1.8} height={10} fill="#2b2118" />
                <Rect x={8.6} y={5} width={1.8} height={10} fill="#2b2118" />
                <Rect x={12} y={5} width={1.5} height={10} fill="#2b2118" />
            </G>
            <Circle cx={16.3} cy={10} r={2.3} fill="#2b2118" />
        </Svg>
    );
}

export function BeeWings() {
    return (
        <Svg width={BEE_SIZE} height={BEE_SIZE} viewBox="0 0 20 20">
            <Ellipse cx={10.5} cy={4.6} rx={3.4} ry={2.8} fill="#e0f2fe" opacity={0.75} stroke="#94a3b8" strokeWidth={0.3} />
            <Ellipse cx={10.5} cy={15.4} rx={3.4} ry={2.8} fill="#e0f2fe" opacity={0.75} stroke="#94a3b8" strokeWidth={0.3} />
        </Svg>
    );
}
