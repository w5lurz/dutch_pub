import { StyleSheet } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

/** The butterfly's drawing size (dp). */
export const BUTTERFLY_SIZE = 32;

/** Butterfly seen from above, head toward +x: big forewings, smaller hindwings, thin body. */
export function ButterflyWings({ color }: { color: string }) {
    const edge = color === '#f9fafb' ? '#9ca3af' : '#2b1d14';
    const half = (
        <G>
            <Path d="M 15 13 C 17 7 21 2.5 25 3 C 26.5 6 23 11 15 13.4 Z" fill={color} stroke={edge} strokeWidth={0.9} />
            <Path d="M 13 13.2 C 10 8 5.5 6 3.5 8 C 3.5 11 7 13.4 13 13.6 Z" fill={color} stroke={edge} strokeWidth={0.9} />
            <Circle cx={22.5} cy={5.2} r={0.9} fill="#ffffff" />
            <Circle cx={6} cy={9.3} r={0.8} fill="#ffffff" opacity={0.8} />
        </G>
    );
    return (
        <Svg width={BUTTERFLY_SIZE} height={BUTTERFLY_SIZE} viewBox="0 0 28 28">
            {half}
            <G transform="translate(0 28) scale(1 -1)">{half}</G>
        </Svg>
    );
}

export function ButterflyBody() {
    return (
        <Svg width={BUTTERFLY_SIZE} height={BUTTERFLY_SIZE} viewBox="0 0 28 28" style={StyleSheet.absoluteFill}>
            <Ellipse cx={14} cy={14} rx={7} ry={1.2} fill="#2b1d14" />
            <Circle cx={21.2} cy={14} r={1.3} fill="#2b1d14" />
            <Path d="M 22 13.4 Q 24.5 11 26 10.4 M 22 14.6 Q 24.5 17 26 17.6" stroke="#2b1d14" strokeWidth={0.5} fill="none" />
        </Svg>
    );
}
