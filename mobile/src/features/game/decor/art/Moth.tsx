import { StyleSheet } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

/** The moth's drawing size (dp). */
export const MOTH_SIZE = 18;

/** Moth seen from above, head toward +x: body, head and feelers (the wings flutter separately). */
export function MothBody() {
    return (
        <Svg width={MOTH_SIZE} height={MOTH_SIZE} viewBox="0 0 18 18" style={StyleSheet.absoluteFill}>
            <Ellipse cx={9.5} cy={9} rx={5} ry={1.6} fill="#4a3f35" />
            <Circle cx={14.6} cy={9} r={1.4} fill="#3b322a" />
            <Path d="M 15.6 8.3 Q 16.8 6.6 17.8 5.8 M 15.6 9.7 Q 16.8 11.4 17.8 12.2" stroke="#3b322a" strokeWidth={0.5} fill="none" />
        </Svg>
    );
}

/** One wing pair's upper half: forewing and hindwing, swept back. */
function WingHalf() {
    return (
        <G>
            <Path d="M 11 8.6 C 9.5 4.5 6.5 1.6 4 1.2 C 2.4 2.6 2.8 6 7 8.8 Z" fill="#8c7c67" />
            <Path d="M 8 8.9 C 5.5 6.8 2.8 6.6 1.4 8 C 3 9 5.5 9.2 8 9 Z" fill="#6e6151" />
            <Circle cx={6.2} cy={4.6} r={0.9} fill="#5a4e41" />
        </G>
    );
}

/** Both wing pairs: the upper half and its mirror image. */
export function MothWings() {
    return (
        <Svg width={MOTH_SIZE} height={MOTH_SIZE} viewBox="0 0 18 18">
            <WingHalf />
            <G transform="translate(0 18) scale(1 -1)">
                <WingHalf />
            </G>
        </Svg>
    );
}
