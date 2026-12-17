import { Text, View } from 'react-native';

import i18n from '@/i18n';
import { LampIcon } from '@/components/icons';

import { useLampSwitch } from '../theme/tableTheme';
import { TableIconButton } from './TableIconButton';

/**
 * The lamp switch on the table edge (UI-PLAN U5): tap to switch the lamp on (night) or off
 * (day), long press to follow the app's appearance again (shown by a small "A"; the Account
 * tab's Appearance, System being the phone's dark mode). Only for
 * this player, remembered on the device.
 */
export function LampButton() {
    const lamp = useLampSwitch();
    return (
        <TableIconButton
            tone="lamp"
            accessibilityRole="switch"
            accessibilityState={{ checked: lamp.on }}
            accessibilityLabel={i18n.t(lamp.on ? (lamp.auto ? 'game.lamp.onAuto' : 'game.lamp.on') : lamp.auto ? 'game.lamp.offAuto' : 'game.lamp.off')}
            accessibilityHint={i18n.t('game.lamp.hint')}
            accessibilityActions={[{ name: 'longpress', label: i18n.t('game.lamp.followAppearance') }]}
            onAccessibilityAction={event => event.nativeEvent.actionName === 'longpress' && lamp.followApp()}
            onPress={lamp.toggle}
            onLongPress={lamp.followApp}
        >
            {/* Literal colours like the button's, but the lamp's own: a lit bulb, not the line colour. */}
            <LampIcon size={26} color={lamp.on ? '#fde68a' : '#4b5563'} glow={lamp.on ? '#facc15' : undefined} />
            {lamp.auto ? (
                <View
                    style={{ backgroundColor: lamp.on ? '#facc15' : '#4b5563' }}
                    className="absolute -right-1 -top-1 h-5 w-5 items-center justify-center rounded-full"
                >
                    <Text style={{ color: lamp.on ? '#1f2937' : '#ffffff' }} className="text-xs font-bold">
                        A
                    </Text>
                </View>
            ) : null}
        </TableIconButton>
    );
}

export default LampButton;
