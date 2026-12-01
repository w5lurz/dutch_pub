import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, LayoutAnimation, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type KeyboardSpacerProps = {
    children: ReactNode;
    style?: StyleProp<ViewStyle>;
};

/**
 * Keeps its content above the on-screen keyboard: while the keyboard is up, it pads its bottom
 * by exactly the part of it the keyboard covers, measured on screen (its own bottom edge vs. the
 * keyboard's top). If the system already made room (Android resizing the window), that is 0, so
 * the room is never added twice. Used instead of KeyboardAvoidingView, which inside the chat
 * Modal gave too little or too much room depending on where it sat.
 */
export function KeyboardSpacer({ children, style }: KeyboardSpacerProps) {
    const ref = useRef<ComponentRef<typeof View> | null>(null);
    /** The keyboard's top edge on screen, or null while it is hidden. */
    const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
    /** This view's bottom edge on screen (the padding is inside, so it does not move it). */
    const [bottom, setBottom] = useState(0);

    const measure = () => ref.current?.measureInWindow((_x, y, _width, height) => setBottom(y + height));

    useEffect(() => {
        const ios = Platform.OS === 'ios';
        const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', event => {
            setKeyboardTop(event.endCoordinates.screenY);
            measure();
        });
        const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => {
            // Android only says so once the keyboard is gone: the content glides down instead of jumping.
            if (!ios) LayoutAnimation.configureNext(LayoutAnimation.create(180, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity));
            setKeyboardTop(null);
        });
        return () => {
            show.remove();
            hide.remove();
        };
    }, []);

    const covered = keyboardTop === null ? 0 : Math.max(0, Math.round(bottom - keyboardTop));
    return (
        <View ref={ref} collapsable={false} onLayout={measure} style={[{ flex: 1, paddingBottom: covered }, style]}>
            {children}
        </View>
    );
}

/** Whether the on-screen keyboard is up (re-renders when it comes and goes). */
export function useKeyboardShown(): boolean {
    const [shown, setShown] = useState(false);
    useEffect(() => {
        const ios = Platform.OS === 'ios';
        const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
        const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
        return () => {
            show.remove();
            hide.remove();
        };
    }, []);
    return shown;
}

/**
 * The bottom padding of a bar at the screen's bottom edge inside a KeyboardSpacer (a chat's input):
 * `base`, plus the safe area below (the navigation bar) only while the keyboard is down. With the
 * keyboard up the bar sits on the keyboard, and the safe area must not count: Android shows its
 * hidden navigation bar with the keyboard and hides it again, so the inset came and went a moment
 * apart from the keyboard's own room, and the screen jumped up and back down. (The spacer itself
 * reaches the screen's bottom: the Screen around it pads no bottom edge.)
 */
export function useBottomBarPadding(base = 12): { paddingBottom: number } {
    const insets = useSafeAreaInsets();
    const keyboardShown = useKeyboardShown();
    // Android: the app hides the navigation bar, so its inset is only there around the keyboard's
    // coming and going, and made the bar jump as the keyboard closed. Not counted there at all.
    if (Platform.OS === 'android') return { paddingBottom: base };
    return { paddingBottom: base + (keyboardShown ? 0 : insets.bottom) };
}

export default KeyboardSpacer;
